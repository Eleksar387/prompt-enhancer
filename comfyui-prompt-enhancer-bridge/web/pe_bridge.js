// Prompt Enhancer Bridge — drop a Scriptwriter export .zip, review the
// patched prompt/reference mapping for every clip, then Run to queue them
// all as separate ComfyUI executions of your own currently-loaded workflow.
//
// Deliberately framework-free (plain DOM) and defensive about ComfyUI's own
// internals — `app`/`api` are the two stable, public entry points this
// relies on; everything else here is our own markup.

import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { PROMPT_NODE, IMAGE_NODE, GUIDE_IMAGE_NODE, DURATION_NODE, LORA_NODE, REFMOD_NODE, countImageSlots, countGuideSlots, hasPromptNode, hasDurationNode, countLoraSlots, countRefModSlots, patchForClip, patchWorkflowForClip, findDirectorNode, directorWidgetValues, findGenerators, patchStockForClip, VIDEO_PATH_NODE } from "./patch.js";

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "style") Object.assign(node.style, v);
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children || []) node.append(c);
  return node;
}

// --- drag-to-reposition ------------------------------------------------------
//
// Both the button and the review panel are `position: fixed` at a guessed
// spot — which on at least one real ComfyUI theme landed right on top of the
// native Queue/Run button, blocking it entirely. Rather than guess a better
// fixed spot (any fixed spot can collide with some theme/resolution), make
// both draggable and remember wherever the user actually puts them.

function loadPos(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}
function savePos(key, pos) {
  try { localStorage.setItem(key, JSON.stringify(pos)); } catch {}
}

// Makes `el` draggable by mouse, dragging via `handle` (defaults to `el`
// itself). Position persists in localStorage under `key` and is restored on
// the next load/setup. Returns `wasDragged()` — true only in the brief
// window right after a real drag — so a caller whose handle also has its own
// click behavior (the button's "open file picker", the panel header's
// "collapse/expand") can skip that click instead of firing it right after a
// drag release (a native click still fires on mouseup over the same element
// even after real pointer movement in between).
function makeDraggable(el, handle, key) {
  handle = handle || el;
  const saved = loadPos(key);
  if (saved) {
    el.style.left = saved.left + "px";
    el.style.top = saved.top + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
  }
  handle.style.cursor = "move";
  let dragging = false, moved = false, startX, startY, startLeft, startTop, suppressUntil = 0;

  handle.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    const r = el.getBoundingClientRect();
    startX = e.clientX; startY = e.clientY; startLeft = r.left; startTop = r.top;
    e.preventDefault();
  });
  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (!moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
    moved = true;
    const left = Math.max(0, Math.min(window.innerWidth - el.offsetWidth, startLeft + dx));
    const top = Math.max(0, Math.min(window.innerHeight - el.offsetHeight, startTop + dy));
    el.style.left = left + "px";
    el.style.top = top + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
  });
  window.addEventListener("mouseup", () => {
    if (!dragging) return;
    dragging = false;
    if (moved) {
      const r = el.getBoundingClientRect();
      savePos(key, { left: r.left, top: r.top });
      suppressUntil = Date.now() + 50; // covers the click event that fires right after this mouseup
    }
  });
  return { wasDragged: () => Date.now() < suppressUntil };
}

// --- networking --------------------------------------------------------------

async function uploadZip(file) {
  const res = await fetch("/prompt_enhancer/run_film", {
    method: "POST",
    headers: { "Content-Type": "application/zip" },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data; // { runId, manifest }
}

async function pollHistory(promptId, { intervalMs = 2000, timeoutMs = 600000 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await fetch(`/history/${promptId}`);
    if (res.ok) {
      const hist = await res.json();
      const run = hist[promptId];
      if (run) {
        const status = run.status?.status_str;
        if (status === "success") return { ok: true, outputs: run.outputs || {} };
        if (status === "error") return { ok: false, error: "ComfyUI reported an error — check its console." };
      }
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return { ok: false, error: "Timed out waiting for this clip." };
}

// The video file a clip's save node wrote (its filename starts with the stamped output name).
function savedVideo(outputs, outputName) {
  for (const node of Object.values(outputs || {})) {
    for (const f of [...(node.images || []), ...(node.videos || []), ...(node.gifs || [])]) {
      if (f.type === "output" && f.filename?.startsWith(outputName) && /\.(mp4|webm|mkv|mov)$/i.test(f.filename)) return f;
    }
  }
  return null;
}

// Join a chained film's clips on the server into one new video.
async function joinFilm(title, files) {
  const res = await fetch("/prompt_enhancer/join_film", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, files }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}` + (res.status === 404 ? " — restart ComfyUI to load the new route" : ""));
  return data; // { filename, subfolder }
}

// Ask ComfyUI to drop its loaded models and free cached memory (POST /free) — the bridge's
// counterpart of the Prompt Enhancer's "unload Ollama model after generation". Best-effort;
// ComfyUI only acts on it once its queue is idle.
const FREE_PREF_KEY = "pe-bridge-free-after";
async function freeComfyMemory() {
  try {
    const res = await fetch("/free", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unload_models: true, free_memory: true }),
    });
    return res.ok;
  } catch { return false; }
}

// Model lists and optional nodes the stock-node path needs, from ComfyUI itself.
async function fetchStockInfo() {
  const info = async (cls) => {
    try {
      const res = await fetch(`/object_info/${cls}`);
      return res.ok ? (await res.json())[cls] : undefined;
    } catch { return undefined; }
  };
  // COMBO specs are `[[...names], {}]` or `["COMBO", { options }]`
  const options = (spec) => (Array.isArray(spec?.[0]) ? spec[0] : spec?.[1]?.options || []);
  const [lora, mods, video] = await Promise.all([info("LoraLoaderModelOnly"), info("MiniMaxH3RefModsLoader"), info(VIDEO_PATH_NODE)]);
  return {
    loraNames: options(lora?.input?.required?.lora_name),
    refModNames: options(mods?.input?.required?.mod_1).filter((n) => n !== "(none)"),
    hasVideoPathNode: !!video,
  };
}

// --- UI ------------------------------------------------------------------

function buildReviewPanel(manifest, promptOutput, workflow, stock, onClose, autoRun = false) {
  // Docked to a corner, NOT a full-screen modal with a dark backdrop — a
  // modal blocked the whole canvas, including any preview node's live output
  // while clips were actually rendering, which defeats a big part of the
  // point of watching a run. This never covers the canvas at all, and a
  // minimize toggle shrinks it to a thin strip for while a run is going.
  document.getElementById("pe-bridge-panel")?.remove();
  const panel = el("div", {
    id: "pe-bridge-panel",
    style: {
      position: "fixed", top: "50px", right: "8px", zIndex: "9998",
      background: "#1e1e1e", color: "#ddd", width: "360px", maxHeight: "calc(100vh - 70px)",
      overflow: "auto", borderRadius: "8px", padding: "12px", fontFamily: "system-ui, sans-serif", fontSize: "13px",
      boxShadow: "0 4px 24px rgba(0,0,0,0.5)", border: "1px solid #444",
    },
  });
  const body = el("div", {}, []);

  const slots = countImageSlots(promptOutput);
  const maxNeeded = Math.max(0, ...manifest.clips.map((c) => c.references.length));
  // `guides` (Add-Guide timeline anchors) only exists on a Scriptwriter
  // export that actually used them — 0 for every normal, non-multiframe
  // export, in which case guideSlots being 0 too (no PEClipGuideImage in the
  // template) is expected and silent, not a warning.
  const guideSlots = countGuideSlots(promptOutput);
  const maxGuidesNeeded = Math.max(0, ...manifest.clips.map((c) => (c.guides || []).length));
  // No PEClipPrompt node → fill the stock nodes around the H3 generator instead.
  const stockMode = !hasPromptNode(promptOutput) && !!stock;
  const generators = stockMode ? findGenerators(promptOutput) : [];
  const patchStock = (clip, i) => patchStockForClip(promptOutput, clip, { ...stock, clipIndex: i });
  const plans = stockMode ? manifest.clips.map(patchStock) : [];
  const blockers = [...new Set(plans.flatMap((p) => p.blockers))];
  const promptOk = stockMode ? blockers.length === 0 : hasPromptNode(promptOutput);

  const minBtn = el("span", { title: "Minimize / expand" }, [document.createTextNode("▁")]);
  // Stays visible even while `body` is minimized, so a glance at the header
  // is enough to see progress without re-opening the panel over the canvas.
  const headerStatus = el("span", { style: { fontSize: "11px", color: "#8ab" } }, []);
  const header = el("div", {
    title: "Drag to move, click to collapse/expand",
    style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px", gap: "8px" },
    onclick: () => {
      if (panelDrag.wasDragged()) return; // this click is the tail end of a drag, not a real click
      body.hidden = !body.hidden;
      minBtn.textContent = body.hidden ? "▢" : "▁";
    },
  }, [
    el("h3", { style: { margin: "0", fontSize: "13px" } }, [
      document.createTextNode(`📦 ${manifest.title || "Untitled"} — ${manifest.clips.length} clip(s)`),
    ]),
    headerStatus,
    minBtn,
  ]);
  panel.append(header, body);
  const panelDrag = makeDraggable(panel, header, "pe-bridge-panel-pos");

  const problems = [...blockers];
  if (!stockMode && !promptOk) problems.push(`Your loaded workflow has no ${PROMPT_NODE} node — add one before running.`);
  if (!stockMode && maxNeeded > slots) {
    problems.push(
      `A clip needs ${maxNeeded} reference image(s), but your loaded workflow only has ${slots} ${IMAGE_NODE} node(s) (by highest index+1). Add more, or this clip's extra references will be skipped.`
    );
  }
  if (!stockMode && maxGuidesNeeded > guideSlots) {
    problems.push(
      `A clip needs ${maxGuidesNeeded} Add-Guide timeline anchor(s), but your loaded workflow only has ${guideSlots} ${GUIDE_IMAGE_NODE} node(s) (by highest index+1). Add more, or this clip's extra guides will be skipped.`
    );
  }
  const loraSlots = countLoraSlots(promptOutput);
  const maxLorasNeeded = Math.max(0, ...manifest.clips.map((c) => (c.loras || []).length));
  // The zero-slot case (loraSlots === 0) gets its own louder, must-acknowledge
  // block below instead of appearing here too — no point saying the same
  // thing twice.
  if (!stockMode && maxLorasNeeded > loraSlots && loraSlots > 0) {
    problems.push(
      `A clip needs ${maxLorasNeeded} LoRA(s), but your loaded workflow only has ${loraSlots} PEClipLora node(s). Add more, or the extra LoRAs will be skipped.`
    );
  }
  const refModSlots = countRefModSlots(promptOutput);
  const maxRefModsNeeded = Math.max(0, ...manifest.clips.map((c) => (c.refMods || []).length));
  if (!stockMode && maxRefModsNeeded > refModSlots && refModSlots > 0) {
    problems.push(
      `A clip needs ${maxRefModsNeeded} RefMod(s), but your loaded workflow only has ${refModSlots} PEClipRefMod node(s). Add more, or the extra RefMods will be skipped.`
    );
  }
  if (problems.length) {
    body.append(el("div", {
      style: { background: "#4a2a2a", border: "1px solid #a55", borderRadius: "6px", padding: "8px", marginBottom: "12px" },
    }, problems.map((p) => el("div", {}, [document.createTextNode("⚠ " + p)]))));
  }

  // A "needs N, have 0" case is qualitatively worse than "needs N, have M<N"
  // (partial truncation): the whole reference/LoRA is silently dropped, and
  // in practice this means the deployed bridge pack is behind the workflow
  // file that was exported for it (exactly today's reported bug — the
  // RefMod never showed up because the installed nodes.py predated RefMod
  // support entirely). This gets its own loud, must-acknowledge block rather
  // than folding into the skimmable `problems` list above, and disables
  // Run until acknowledged.
  const criticalProblems = stockMode
    ? plans.flatMap((p, i) => p.critical.map((c) => `Clip ${manifest.clips[i].clipNumber}: ${c}`))
    : [];
  if (!stockMode && maxLorasNeeded > 0 && loraSlots === 0) {
    criticalProblems.push(
      `This film needs LoRA(s), but your loaded workflow has ZERO ${LORA_NODE} node(s) — every clip's LoRA will be silently skipped. This usually means the loaded workflow or the installed bridge pack is out of date, not a one-off: double-check you reopened the right workflow file fresh, and that ComfyUI's custom_nodes/comfyui-prompt-enhancer-bridge was actually redeployed and ComfyUI restarted.`
    );
  }
  if (!stockMode && maxRefModsNeeded > 0 && refModSlots === 0) {
    criticalProblems.push(
      `This film needs RefMod(s), but your loaded workflow has ZERO ${REFMOD_NODE} node(s) — every clip's RefMod will be silently skipped and the character/subject it carries will NOT appear in the render. This usually means the loaded workflow or the installed bridge pack is out of date, not a one-off: double-check you reopened the right workflow file fresh, and that ComfyUI's custom_nodes/comfyui-prompt-enhancer-bridge was actually redeployed and ComfyUI restarted.`
    );
  }
  if (!stockMode && manifest.clips.some((c) => c.chain)) {
    criticalProblems.push(`This is a chained film, which only works with the stock chain workflow (no ${PROMPT_NODE} node).`);
  }
  let ackBox = null;
  if (criticalProblems.length) {
    ackBox = el("input", { type: "checkbox" }, []);
    body.append(el("div", {
      style: { background: "#5a1a1a", border: "2px solid #e55", borderRadius: "6px", padding: "10px", marginBottom: "12px" },
    }, [
      ...criticalProblems.map((p) => el("div", { style: { marginBottom: "6px", fontWeight: "bold" } }, [document.createTextNode("🛑 " + p)])),
      el("label", { style: { display: "flex", alignItems: "center", gap: "6px", fontWeight: "normal", cursor: "pointer" } }, [
        ackBox, document.createTextNode("I understand — run anyway"),
      ]),
    ]));
  }

  // Non-blocking, distinct from `problems` above: a missing PEClipDuration
  // node doesn't stop anything from running, it just means every clip
  // renders at whatever fixed length the template already had — worth
  // knowing before a run, not worth refusing to run over.
  if (stockMode) {
    body.append(el("div", {
      style: { background: "#2a2f3a", border: "1px solid #57a", borderRadius: "6px", padding: "8px", marginBottom: "12px" },
    }, [document.createTextNode(`ℹ No ${PROMPT_NODE} node — filling the stock nodes of a queued copy. Your canvas is not changed.`)]));
  }
  // Several generator nodes: let the user choose, then rebuild the panel for that one.
  if (generators.length > 1) {
    const select = el("select", { style: { marginBottom: "12px", width: "100%" } }, [
      el("option", { value: "" }, [document.createTextNode("Pick the generator node…")]),
      ...generators.map((id) => el("option", { value: id, selected: stock.generatorId === id }, [document.createTextNode(`Generator #${id}`)])),
    ]);
    select.addEventListener("change", () =>
      buildReviewPanel(manifest, promptOutput, workflow, { ...stock, generatorId: select.value || undefined }, onClose));
    body.append(select);
  }
  if (!stockMode && !hasDurationNode(promptOutput)) {
    body.append(el("div", {
      style: { background: "#3a3a2a", border: "1px solid #aa5", borderRadius: "6px", padding: "8px", marginBottom: "12px" },
    }, [document.createTextNode(
      `ℹ No ${DURATION_NODE} node found — every clip will use your template's fixed duration, not its own authored length. Add one and wire it into whatever controls clip length if you want per-clip durations.`
    )]));
  }

  const list = el("div", { style: { display: "flex", flexDirection: "column", gap: "10px" } });
  manifest.clips.forEach((clip, index) => {
    const refLine = clip.references.length
      ? clip.references.map((r, i) => `#${i}: ${r.file.split("/").pop()}`).join("  ·  ")
      : "(no references — T2VA)";
    const guides = clip.guides || [];
    const guideLine = guides.length
      ? guides.map((g, i) => `#${i}: ${g.file.split("/").pop()} @ ${g.atSeconds}s (frame ${g.frameIdx})`).join("  ·  ")
      : null;
    const loraLine = (clip.loras || []).length
      ? (clip.loras || []).map((l) => `${l.file.split(/[\\/]/).pop()} (${l.strength})`).join("  ·  ")
      : null;
    const refModLine = (clip.refMods || []).length
      ? (clip.refMods || []).map((m) => `${m.file.split(/[\\/]/).pop()} (${m.strength})`).join("  ·  ")
      : null;
    const preview = (clip.promptText || "").slice(0, 220).replace(/\s+/g, " ");
    list.append(el("div", {
      style: { border: "1px solid #444", borderRadius: "6px", padding: "8px" },
    }, [
      el("div", { style: { fontWeight: "bold" } }, [document.createTextNode(
        `Clip ${clip.clipNumber} — ${clip.sceneTitle || ""} · ${clip.mode} · ${clip.durationSec}s` +
        (clip.chain ? (clip.chain.continues ? " · ↪ continues" : " · ✂ new chain") : "") +
        (clip.chain?.index ? ` · take, film slot ${clip.chain.index}` : "")
      )]),
      el("div", { style: { color: "#aaa", margin: "4px 0" } }, [document.createTextNode(refLine)]),
      ...(guideLine ? [el("div", { style: { color: "#8ab", margin: "0 0 4px" } }, [document.createTextNode("Add Guide: " + guideLine)])] : []),
      ...(loraLine ? [el("div", { style: { color: "#b9a", margin: "0 0 4px" } }, [document.createTextNode("LoRAs: " + loraLine)])] : []),
      ...(refModLine ? [el("div", { style: { color: "#9bb", margin: "0 0 4px" } }, [document.createTextNode("RefMods: " + refModLine)])] : []),
      ...(plans[index]?.changes || []).map((c) => el("div", { style: { color: "#9a9", fontSize: "11px" } }, [document.createTextNode(c)])),
      el("div", { style: { color: "#ccc", fontStyle: "italic" } }, [document.createTextNode(preview + "…")]),
      el("div", { class: "pe-status", style: { marginTop: "4px", color: "#7ab" } }, []),
    ]));
  });
  body.append(list);

  const status = el("div", { style: { marginTop: "12px", minHeight: "18px" } }, []);
  const runBtn = el("button", {
    style: { marginTop: "12px", marginRight: "8px", padding: "6px 14px" },
    // A missing PEClipPrompt node, or an unacknowledged critical (zero-slot)
    // LoRA/RefMod mismatch, hard-blocks Run. A too-small (but non-zero)
    // PEClipImage count is a per-clip warning (that clip's extra references
    // get skipped, everything else still runs), not a reason to block all of it.
    disabled: !promptOk || criticalProblems.length > 0,
  }, [document.createTextNode("▶ Run all clips")]);
  if (ackBox) {
    ackBox.addEventListener("change", () => {
      runBtn.disabled = !promptOk || (criticalProblems.length > 0 && !ackBox.checked);
    });
  }
  const freeBox = el("input", { type: "checkbox" }, []);
  freeBox.checked = loadPos(FREE_PREF_KEY) === true;
  freeBox.addEventListener("change", () => savePos(FREE_PREF_KEY, freeBox.checked));
  const freeLabel = el("label", {
    title: "After the last clip finishes, asks ComfyUI to unload its models and free cached memory (POST /free). The next run has to reload them, so it starts slower.",
    style: { display: "flex", alignItems: "center", gap: "6px", marginTop: "12px", color: "#aaa", cursor: "pointer" },
  }, [freeBox, document.createTextNode("🧹 Unload ComfyUI models after the last clip (frees RAM/VRAM)")]);
  const closeBtn = el("button", { style: { marginTop: "12px", padding: "6px 14px" }, onclick: () => { panel.remove(); onClose?.(); } }, [
    document.createTextNode("Close"),
  ]);

  runBtn.addEventListener("click", async () => {
    runBtn.setAttribute("disabled", "true");
    // Auto-minimize once a run starts — this is the actual point of the
    // panel-not-modal change: leave the canvas (and any preview node) fully
    // visible for watching the run, not just clickable underneath.
    body.hidden = true;
    minBtn.textContent = "▢";
    const rows = list.querySelectorAll(".pe-status");
    let stopped = false;
    const films = []; // one saved video per clip, in film order
    for (let i = 0; i < manifest.clips.length; i++) {
      const clip = manifest.clips[i];
      const row = rows[i];
      headerStatus.textContent = `clip ${i + 1}/${manifest.clips.length} — queuing…`;
      row.textContent = "queuing…";
      let plan = null;
      try {
        plan = stockMode ? patchStock(clip, i) : null;
        const patched = plan ? plan.prompt : patchForClip(promptOutput, clip);
        // `workflow` is the real captured graph, cloned and patched per clip
        // (patchWorkflowForClip mirrors patched's own literal values into
        // each PEClip* node's widgets_values) rather than {}: an empty
        // workflow object would still render fine but strips this run's
        // provenance from ComfyUI's own history and breaks "drag the output
        // back in to recover the graph" — and an UNpatched workflow used to
        // make that recovered graph show the template's placeholder
        // text/paths instead of this clip's real ones.
        const patchedWorkflow = patchWorkflowForClip(workflow, patched);
        const resp = await api.queuePrompt(0, { output: patched, workflow: patchedWorkflow });
        const promptId = resp?.prompt_id;
        if (!promptId) throw new Error("ComfyUI didn't return a prompt_id.");
        row.textContent = `queued (${promptId.slice(0, 8)}…) — rendering…`;
        headerStatus.textContent = `clip ${i + 1}/${manifest.clips.length} — rendering…`;
        // Takes of one film clip don't depend on each other: leave them all in ComfyUI's
        // queue (the app reads the results), so this tab may be closed.
        if (clip.chain?.index) {
          row.textContent = `queued (${promptId.slice(0, 8)}…)`;
          continue;
        }
        // a chain clip may take long, and giving up early would stop the chain
        const result = await pollHistory(promptId, plan?.chain ? { timeoutMs: 4 * 3600 * 1000 } : {});
        films[i] = result.ok ? savedVideo(result.outputs, clip.outputName) : null;
        row.textContent = result.ok ? "✓ done" : `✗ ${result.error}`;
        row.style.color = result.ok ? "#8c8" : "#c88";
        if (!result.ok && plan?.chain) { stopped = true; break; }
      } catch (e) {
        row.textContent = `✗ ${e.message || e}`;
        row.style.color = "#c88";
        if (plan?.chain) { stopped = true; break; }
      }
    }
    status.textContent = stopped ? "Chain stopped: a clip failed, so the following ones were not queued." : "All clips submitted.";
    headerStatus.textContent = stopped ? "✗ chain stopped" : "✓ all submitted";
    // takes are still rendering at this point — nothing to unload yet
    if (freeBox.checked && !stopped && !manifest.clips.some((c) => c.chain?.index)) {
      // Once, after the whole film — never between clips, which would reload the models each time.
      const freed = await freeComfyMemory();
      status.textContent = freed ? "All clips done — ComfyUI models unloaded." : "All clips done — couldn't ask ComfyUI to unload (POST /free failed).";
    }
    if (manifest.joinFilm && !stopped) await runJoin(films);
  });

  // Joining reads the finished clips only, so it can be retried; the clips stay as they are.
  const joinStatus = el("div", { style: { marginTop: "8px" } }, []);
  async function runJoin(films) {
    const missing = manifest.clips.filter((_, i) => !films[i]).map((c) => c.clipNumber);
    if (missing.length) {
      joinStatus.textContent = `Film not joined: no saved video for clip ${missing.join(", ")}.`;
      headerStatus.textContent = "✗ not joined";
      return;
    }
    joinStatus.textContent = headerStatus.textContent = "joining the film…";
    try {
      const film = await joinFilm(manifest.runLabel || manifest.title, films.map(({ filename, subfolder }) => ({ filename, subfolder })));
      joinStatus.textContent = `🎬 Film: output/${film.subfolder ? film.subfolder + "/" : ""}${film.filename}`;
      headerStatus.textContent = "✓ film joined";
    } catch (e) {
      joinStatus.textContent = `Joining failed: ${e.message || e} `;
      joinStatus.append(el("button", { onclick: () => runJoin(films) }, [document.createTextNode("Retry join")]));
      headerStatus.textContent = "✗ join failed";
    }
  }

  body.append(freeLabel, runBtn, closeBtn, status, joinStatus);
  document.body.append(panel);

  // Sent from the app: queue without a click, unless something would not be applied as asked.
  if (autoRun) {
    if (!problems.length && !criticalProblems.length && !runBtn.disabled) runBtn.click();
    else status.textContent = "Not queued automatically — check the warnings above, then press Run.";
  }
}

// Director path: put the film into the MiniMax H3 Director node and STOP. Nothing is queued —
// the user edits the timeline in the Director and presses Run themselves.
async function loadIntoDirector(director) {
  const node = findDirectorNode(app.graph?._nodes);
  const values = directorWidgetValues(director);
  for (const [name, value] of Object.entries(values)) {
    const w = node.widgets?.find((x) => x.name === name);
    if (w) w.value = value;
  }
  // The Director's editor reads its widgets when the node is configured, so re-load the graph
  // the same way opening a saved workflow does (a plain widget write is not re-read live).
  // serialize() output can hold values structuredClone rejects (loadGraphData clones its
  // argument), so hand it a plain-JSON copy. A failed reload must not hide that the
  // widgets were already written — the Director may well show the film regardless.
  let reloadNote = "";
  try {
    await app.loadGraphData(JSON.parse(JSON.stringify(app.graph.serialize())));
  } catch (e) {
    console.warn("[PE bridge] Director reload failed:", e);
    reloadNote = `\n\n(Reloading the canvas failed: ${e.message || e}. If the Director looks empty or stale, reload the page.)`;
  }
  const warn = (director.warnings || []).map((w) => `• ${w}`).join("\n");
  alert(`Loaded into the Director: ${director.timeline.segments.length} clips, ${director.totalSeconds.toFixed(1)} s.\nNothing was run — edit the timeline, then press Run.` + (warn ? `\n\n${warn}` : "") + reloadNote);
}

async function handleZipFile(file) {
  let data;
  try {
    data = await uploadZip(file);
  } catch (e) {
    alert(`Prompt Enhancer Bridge: couldn't stage that zip.\n\n${e.message || e}`);
    return;
  }
  await handleStaged(data);
}

// Tell the server which tab was used last — that is where the app's "→ ComfyUI" lands.
function reportFocus() {
  if (!api.clientId) return;
  fetch("/prompt_enhancer/focus", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: api.clientId }),
  }).catch(() => {});
}

// A staged film, from a dropped zip or (autoRun) sent by the app.
async function handleStaged(data, { autoRun = false } = {}) {
  // A workflow with a Director node gets the Director path; one without (a PEClip* template)
  // falls through to the original review-and-run flow, so older setups keep working.
  if (data.manifest?.director && !data.manifest.director.timeline) {
    alert("Prompt Enhancer Bridge: the zip has a Director timeline, but the ComfyUI side did not load it — staging.py in custom_nodes/comfyui-prompt-enhancer-bridge is the OLD version. Copy the updated folder over it and restart ComfyUI (not just the browser).");
    return;
  }
  // Director node open → Director path. No Director node → the PEClip* review-and-run flow below,
  // so both workflows work with the same zip.
  if (data.manifest?.director?.timeline && findDirectorNode(app.graph?._nodes)) {
    try { await loadIntoDirector(data.manifest.director); }
    catch (e) { alert(`Prompt Enhancer Bridge: couldn't fill the Director.\n\n${e.message || e}`); }
    return;
  }
  let promptOutput, workflow;
  try {
    const g = await app.graphToPrompt();
    promptOutput = g.output;
    workflow = g.workflow;
  } catch (e) {
    alert(`Prompt Enhancer Bridge: couldn't read the currently loaded workflow.\n\n${e.message || e}`);
    return;
  }
  const stock = hasPromptNode(promptOutput) ? null : { ...(await fetchStockInfo()), runId: data.runId };
  buildReviewPanel(data.manifest, promptOutput, workflow, stock, undefined, autoRun);
}

app.registerExtension({
  name: "PromptEnhancer.Bridge",
  async setup() {
    api.addEventListener("pe_bridge.film", (e) => handleStaged(e.detail, { autoRun: true }));
    api.addEventListener("status", reportFocus, { once: true });
    api.addEventListener("reconnected", reportFocus);
    window.addEventListener("focus", reportFocus);
    reportFocus();

    const input = el("input", { type: "file", accept: ".zip", style: { display: "none" } });
    input.addEventListener("change", () => {
      if (input.files[0]) handleZipFile(input.files[0]);
      input.value = "";
    });
    document.body.append(input);

    const button = el("button", {
      id: "pe-bridge-button",
      title: "Load a Prompt Enhancer Scriptwriter export .zip — drag to move",
      style: {
        position: "fixed", top: "8px", right: "180px", zIndex: "9999",
        padding: "6px 10px", borderRadius: "6px",
      },
    }, [document.createTextNode("📦 Load Film")]);
    document.body.append(button);
    const buttonDrag = makeDraggable(button, button, "pe-bridge-btn-pos");
    button.addEventListener("click", () => {
      if (buttonDrag.wasDragged()) return; // tail end of a drag, not a real click
      input.click();
    });

    // Also accept a direct drag-and-drop of the .zip anywhere on the page,
    // mirroring how ComfyUI already accepts a workflow-bearing PNG dropped
    // on the canvas.
    document.addEventListener("dragover", (e) => {
      if ([...(e.dataTransfer?.items || [])].some((it) => it.kind === "file")) e.preventDefault();
    });
    document.addEventListener("drop", (e) => {
      const file = [...(e.dataTransfer?.files || [])].find((f) => f.name.endsWith(".zip"));
      if (!file) return;
      e.preventDefault();
      handleZipFile(file);
    });
  },
});
