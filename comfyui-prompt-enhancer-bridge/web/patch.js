// Pure graph-patching logic, split out from pe_bridge.js so it has zero
// dependency on ComfyUI's `app`/`api` modules (which only exist in a real
// ComfyUI browser session) and can be unit-tested with plain Node — see
// ../tests/test_patch.mjs.

export const PROMPT_NODE = "PEClipPrompt";
export const IMAGE_NODE = "PEClipImage";
export const GUIDE_IMAGE_NODE = "PEClipGuideImage";
export const DURATION_NODE = "PEClipDuration";
export const AUDIO_NODE = "PEClipAudio";
export const VIDEO_NODE = "PEClipVideo";
export const LORA_NODE = "PEClipLora";
export const REFMOD_NODE = "PEClipRefMod";

export function hasDurationNode(promptOutput) {
  return Object.values(promptOutput).some((n) => n.class_type === DURATION_NODE);
}

// How many slots (highest `index` widget + 1) the loaded template graph
// offers for a given node class_type — shared by PEClipImage (`references`)
// and PEClipGuideImage (`guides`), which are separate slot pools.
function countSlots(promptOutput, classType) {
  let max = -1;
  for (const node of Object.values(promptOutput)) {
    if (node.class_type === classType) {
      const idx = Number(node.inputs?.index ?? 0);
      if (idx > max) max = idx;
    }
  }
  return max + 1;
}

export function countImageSlots(promptOutput) {
  return countSlots(promptOutput, IMAGE_NODE);
}

// How many PEClipGuideImage (Add-Guide timeline-anchor) slots the loaded
// template graph offers. 0 for a template that doesn't use the multiframe
// Add-Guide workflow at all — that's the normal, expected case for a plain
// Reference-to-Video template.
export function countGuideSlots(promptOutput) {
  return countSlots(promptOutput, GUIDE_IMAGE_NODE);
}

// How many PEClipLora nodes the template chains (= LoRAs one clip can load).
export function countLoraSlots(promptOutput) {
  return Object.values(promptOutput).filter((n) => n.class_type === LORA_NODE).length;
}

// How many PEClipRefMod nodes the template wires into MiniMaxH3RefModsLoader
// (= RefMods one clip can load). Same plain-count shape as countLoraSlots —
// each node is an independent slot, not a chain.
export function countRefModSlots(promptOutput) {
  return Object.values(promptOutput).filter((n) => n.class_type === REFMOD_NODE).length;
}

export function hasPromptNode(promptOutput) {
  return Object.values(promptOutput).some((n) => n.class_type === PROMPT_NODE);
}

// Nodes carrying a `filename_prefix` widget (SaveImage/SaveVideo/most
// video-combine nodes use this exact name). Only stamped when there's
// exactly one such node in the whole graph — with two or more we can't tell
// which one is "the" output without guessing, and guessing wrong means
// silently overwriting a value the user set deliberately on some other node
// (an intermediate preview save, say). Ambiguous → skip entirely, untouched.
function outputNameNodeIds(promptOutput) {
  return Object.keys(promptOutput).filter((id) =>
    Object.prototype.hasOwnProperty.call(promptOutput[id].inputs || {}, "filename_prefix")
  );
}

// Clone `promptOutput` (a ComfyUI API-format prompt: { [nodeId]: { class_type, inputs } })
// and set every PEClipPrompt's text, every PEClipImage's image_path, every
// PEClipGuideImage's image_path + frame_idx, for one clip.
export function patchForClip(promptOutput, clip) {
  const patched = JSON.parse(JSON.stringify(promptOutput));
  const outputIds = outputNameNodeIds(promptOutput);
  const soleOutputId = outputIds.length === 1 ? outputIds[0] : null;
  const guides = clip.guides || [];
  const voices = clip.voices || [];
  // PEClipAudio: voice N goes to the node whose `index` is N; nodes left at the default (-1)
  // take the remaining positions in ascending node-id order ("Stimme 1", "Stimme 2", ...).
  const audioIds = Object.keys(patched).filter((id) => patched[id].class_type === AUDIO_NODE)
    .sort((a, b) => Number(a) - Number(b));
  const pinned = new Set(audioIds.map((id) => Number(patched[id].inputs?.index ?? -1)).filter((i) => i >= 0));
  const free = [];
  for (let i = 0; free.length < audioIds.length; i++) if (!pinned.has(i)) free.push(i);
  const audioPos = {};
  let nextFree = 0;
  for (const id of audioIds) {
    const explicit = Number(patched[id].inputs?.index ?? -1);
    audioPos[id] = explicit >= 0 ? explicit : free[nextFree++];
  }

  // PEClipLora: same slot rule as audio — pinned `index` first, the rest in ascending node-id order.
  const loras = clip.loras || [];
  const loraIds = Object.keys(patched).filter((id) => patched[id].class_type === LORA_NODE)
    .sort((a, b) => Number(a) - Number(b));
  const loraPinned = new Set(loraIds.map((id) => Number(patched[id].inputs?.index ?? -1)).filter((i) => i >= 0));
  const loraFree = [];
  for (let i = 0; loraFree.length < loraIds.length; i++) if (!loraPinned.has(i)) loraFree.push(i);
  const loraPos = {};
  let nextLora = 0;
  for (const id of loraIds) {
    const explicit = Number(patched[id].inputs?.index ?? -1);
    loraPos[id] = explicit >= 0 ? explicit : loraFree[nextLora++];
  }

  // PEClipRefMod: same slot rule as LoRA/audio — pinned `index` first, the rest ascending.
  const refMods = clip.refMods || [];
  const refModIds = Object.keys(patched).filter((id) => patched[id].class_type === REFMOD_NODE)
    .sort((a, b) => Number(a) - Number(b));
  const refModPinned = new Set(refModIds.map((id) => Number(patched[id].inputs?.index ?? -1)).filter((i) => i >= 0));
  const refModFree = [];
  for (let i = 0; refModFree.length < refModIds.length; i++) if (!refModPinned.has(i)) refModFree.push(i);
  const refModPos = {};
  let nextRefMod = 0;
  for (const id of refModIds) {
    const explicit = Number(patched[id].inputs?.index ?? -1);
    refModPos[id] = explicit >= 0 ? explicit : refModFree[nextRefMod++];
  }

  for (const [id, node] of Object.entries(patched)) {
    if (node.class_type === PROMPT_NODE) {
      node.inputs.text = clip.promptText || "";
    } else if (node.class_type === IMAGE_NODE) {
      const idx = Number(node.inputs?.index ?? 0);
      const ref = clip.references[idx];
      node.inputs.image_path = ref ? ref.absPath : "";
    } else if (node.class_type === GUIDE_IMAGE_NODE) {
      const idx = Number(node.inputs?.index ?? 0);
      const guide = guides[idx];
      node.inputs.image_path = guide ? guide.absPath : "";
      node.inputs.frame_idx = guide ? guide.frameIdx : 0;
    } else if (node.class_type === AUDIO_NODE) {
      const v = voices[audioPos[id]];
      node.inputs.audio_path = v ? v.absPath : "";
    } else if (node.class_type === LORA_NODE) {
      const l = loras[loraPos[id]];
      node.inputs.lora_name = l ? l.file : "";
      node.inputs.strength = l ? l.strength : 0;
    } else if (node.class_type === REFMOD_NODE) {
      const m = refMods[refModPos[id]];
      node.inputs.mod_name = m ? m.file : "";
      node.inputs.strength = m ? m.strength : 0;
    } else if (node.class_type === VIDEO_NODE) {
      // the export carries no reference video; only overwrite when a clip names one
      if (clip.video && clip.video.absPath) node.inputs.video_path = clip.video.absPath;
    } else if (node.class_type === DURATION_NODE) {
      node.inputs.seconds = clip.durationSec;
    } else if (id === soleOutputId) {
      node.inputs.filename_prefix = clip.outputName;
    }
  }
  return patched;
}

// Declared widget order (INPUT_TYPES: required then optional) for each PEClip*
// class, per nodes.py — excludes any non-primitive (socket-only) input, i.e.
// PEClipLora's `model`. A field converted to an input socket in the live
// workflow is removed from `widgets_values` and appears in the node's own
// `inputs` list instead, so patchWorkflowForClip filters those out before
// mapping positionally.
const WIDGET_FIELDS = {
  [PROMPT_NODE]: ["text"],
  [IMAGE_NODE]: ["index", "image_path"],
  [GUIDE_IMAGE_NODE]: ["index", "image_path", "frame_idx"],
  [DURATION_NODE]: ["seconds"],
  [AUDIO_NODE]: ["audio_path", "index"],
  [VIDEO_NODE]: ["video_path"],
  [LORA_NODE]: ["lora_name", "strength", "index"],
  [REFMOD_NODE]: ["mod_name", "strength", "index"],
};

// Clone the UI-format `workflow` (the embedded graph `app.graphToPrompt()`
// also returns, kept for provenance / "drag the output back in") and patch
// every PEClip* node's `widgets_values` to the SAME literal values
// `patchForClip` just wrote into the API-format prompt for this clip — so the
// metadata embedded in the rendered output actually matches what ran, instead
// of showing the template's pre-patch placeholders (empty LoRA/RefMod/text
// fields) on every single clip regardless of success.
//
// `patchedPromptOutput` must be `patchForClip(promptOutput, clip)`'s result —
// this function reads the already-resolved literal values back off it by
// node id, rather than re-deriving slot assignments a second time, so the two
// patched representations can never drift apart from each other.
//
// Only PEClip* nodes are touched. A node whose `widgets_values` length
// doesn't match its filtered widget-field count (an unexpected graph edit, a
// nodes.py version mismatch) is left alone rather than guessed at, and a
// third-party node (e.g. the Save node `patchForClip` stamps via
// `filename_prefix`) is never touched here — its own widget order isn't ours
// to know.
export function patchWorkflowForClip(workflow, patchedPromptOutput) {
  const cloned = JSON.parse(JSON.stringify(workflow || {}));
  for (const node of cloned.nodes || []) {
    const apiNode = patchedPromptOutput[String(node.id)];
    if (!apiNode) continue;
    const fields = WIDGET_FIELDS[apiNode.class_type];
    if (!fields) continue;
    // A current ComfyUI frontend lists EVERY widget-capable field in
    // node.inputs (each carrying its own `widget: {name}` marker) whether or
    // not it's actually wired up — so "present in node.inputs" is not "is a
    // socket". Only a `link` that's actually set (non-null) means the field
    // is driven by a connection and has no slot in widgets_values; an
    // unlinked widget-capable entry still occupies one. An older frontend
    // that never lists an unconverted widget in `inputs` at all also reads
    // correctly here, since such a field is simply absent from `linkedNames`.
    const linkedNames = new Set((node.inputs || []).filter((i) => i.link != null).map((i) => i.name));
    const widgetFields = fields.filter((f) => !linkedNames.has(f));
    if (!Array.isArray(node.widgets_values) || node.widgets_values.length !== widgetFields.length) {
      console.warn(
        `Prompt Enhancer Bridge: skipping embedded-workflow patch for ${apiNode.class_type} node ${node.id} ` +
        `(expected ${widgetFields.length} widget value(s), found ${node.widgets_values?.length ?? "none"}).`
      );
      continue;
    }
    widgetFields.forEach((f, i) => { node.widgets_values[i] = apiNode.inputs[f]; });
  }
  return cloned;
}

// --- MiniMax H3 Director (Load Film's "fill it in, don't run it" path) ----------
//
// The Director keeps its whole state in one JSON widget (`timeline_data`) plus a few
// plain widgets mirroring the render window. This returns widget-name -> value for a
// manifest.director block (staged by staging.py, which attaches `timeline`); the UI shell
// applies them by NAME to the live node (never by position — the Director's widget order
// has already changed between its own releases).
export const DIRECTOR_NODE = "MiniMaxH3DirectorCS";

export function findDirectorNode(nodes) {
  return (nodes || []).find((n) => n && n.type === DIRECTOR_NODE) || null;
}

export function directorWidgetValues(director) {
  const fps = director.fps || 24;
  const frames = director.totalFrames || 0;
  const seconds = frames / fps;
  const values = {
    timeline_data: JSON.stringify(director.timeline),
    start_frame: 0, end_frame: frames, duration_frames: frames,
    start_second: 0, end_second: seconds, duration_seconds: seconds,
    frame_rate: fps,
  };
  if (director.width) values.custom_width = director.width;
  if (director.height) values.custom_height = director.height;
  return values;
}

// --- Stock-node path: a workflow with no PEClip* nodes ------------------------
//
// Anchored on the generator node: its own input names (`ref_images.ref_image_0`,
// `ref_audios.ref_audio_0`, `prompt`, `length`) say where everything goes, so the
// template needs no marker nodes. Only the QUEUED copy is changed, never the canvas;
// missing loaders are added to that copy. The export decides what a clip carries:
// per-subject inputs left in the template are removed (and listed in `changes`).

export const GENERATOR_NODE = "MiniMaxH3ReferenceToVideo";
const SIGMA_SHIFT_NODE = "MiniMaxH3SigmaShift";
const LOAD_LATENT_NODE = "MiniMaxH3MotionContextLoadLatent";
const SAVE_LATENT_NODE = "MiniMaxH3MotionContextSaveLatent";
const MOTION_CONTEXT_NODE = "MiniMaxH3MotionContext";
const REFMODS_LOADER_NODE = "MiniMaxH3RefModsLoader";
const NOISE_NODE = "RandomNoise";
// Where the app's chosen take of the previous clip was copied to (takes.py).
const SCENE_LATENT_RE = /^h3_context_pe\/film-[a-z0-9]+\/scene-\d+\/clip_\d{5}\.safetensors$/;
const CHAIN_UPSCALE_NODE = "MiniMaxH3ChainUpscale";
export const VIDEO_PATH_NODE = "VHS_LoadVideoPath";
const STRING_PRIMITIVES = ["PrimitiveString", "PrimitiveStringMultiline"];
const INT_PRIMITIVES = ["PrimitiveInt", "easy int"];
const MAX_IMAGES = 9, MAX_AUDIOS = 3, REFMOD_SLOTS = 8, REFMOD_NONE = "(none)";

const isLink = (v) => Array.isArray(v) && v.length === 2;
const idsOfClass = (prompt, cls) => Object.keys(prompt).filter((id) => prompt[id].class_type === cls);
const baseName = (s) => String(s || "").split(/[\\/]/).pop();

export function findGenerators(promptOutput) {
  return idsOfClass(promptOutput, GENERATOR_NODE);
}

// H3 frame counts are 5 + 17n (24 fps).
export function framesForSeconds(seconds) {
  const frames = 5 + 17 * Math.round((seconds * 24 - 5) / 17);
  return Math.max(5, Math.min(3592, frames));
}

// Same rules as ../lora_resolve.py: as typed, extension appended, default MinimaxH3
// subfolder, case-insensitive, then a unique basename.
export function resolveModelName(name, available) {
  const norm = (s) => String(s).trim().replace(/\//g, "\\");
  const want = norm(name || "");
  if (!want) return null;
  const candidates = [want];
  if (!/\.(safetensors|pt|ckpt)$/i.test(want)) candidates.push(want + ".safetensors");
  if (!want.includes("\\")) candidates.push(...candidates.map((c) => `MinimaxH3\\${c}`));
  for (const c of candidates) {
    const hits = available.filter((a) => norm(a).toLowerCase() === c.toLowerCase());
    if (hits.length === 1) return hits[0];
  }
  const base = baseName(want).toLowerCase();
  const hits = available.filter((a) => [base, base + ".safetensors"].includes(baseName(norm(a)).toLowerCase()));
  return hits.length === 1 ? hits[0] : null;
}

// ComfyUI's ResolutionSelector combo values, keyed by the manifest's `aspectRatio`.
const RESOLUTION_NODE = "ResolutionSelector";
const ASPECT_OPTIONS = {
  "1:1": "1:1 (Square)", "2:3": "2:3 (Portrait Photo)", "3:2": "3:2 (Photo)",
  "3:4": "3:4 (Portrait Standard)", "4:3": "4:3 (Standard)",
  "9:16": "9:16 (Portrait Widescreen)", "16:9": "16:9 (Widescreen)", "21:9": "21:9 (Ultrawide)",
};

// Aspect ratio / megapixels go into the Resolution Selector feeding the generator.
// A value the clip doesn't carry keeps the template's.
function applyResolution(prompt, genId, clip, changes, critical) {
  const mp = Number(clip.megapixels) > 0 ? Math.min(16, Math.max(0.1, Number(clip.megapixels))) : null;
  if (!clip.aspectRatio && !mp) return;
  const { width, height } = prompt[genId].inputs;
  const id = isLink(width) && isLink(height) && width[0] === height[0] ? width[0] : null;
  if (!id || prompt[id]?.class_type !== RESOLUTION_NODE) {
    const note = `no ${RESOLUTION_NODE} node feeds the generator's width/height`;
    // a note only: every H3 export carries these, and other workflows size themselves
    changes.push(`resolution (${[clip.aspectRatio, mp && `${mp} MP`].filter(Boolean).join(", ")}) not applied: ${note}`);
    return;
  }
  const inp = prompt[id].inputs;
  if (clip.aspectRatio) {
    const option = ASPECT_OPTIONS[clip.aspectRatio];
    if (option) {
      inp.aspect_ratio = option;
      changes.push(`aspect ratio ${option} → ${RESOLUTION_NODE} #${id}`);
    } else {
      critical.push(`Aspect ratio ${clip.aspectRatio} is not one the ${RESOLUTION_NODE} node offers.`);
    }
  }
  if (mp) {
    inp.megapixels = mp;
    changes.push(`${mp} megapixels → ${RESOLUTION_NODE} #${id}`);
  }
}

// A literal input value, or the `value` of the primitive node it is linked to.
function literal(prompt, v) {
  return isLink(v) ? prompt[v[0]]?.inputs?.value : v;
}

// LoRAs applied upstream of a model link. A switch node follows its chosen branch; when the
// choice can't be read from the graph, both branches count (better than missing one).
function activeLoras(prompt, link) {
  const names = [];
  const seen = new Set();
  const walk = (cur) => {
    if (!isLink(cur) || seen.has(cur[0])) return;
    seen.add(cur[0]);
    const node = prompt[cur[0]];
    if (!node) return;
    const inp = node.inputs || {};
    if (typeof inp.lora_name === "string" && inp.strength_model !== 0) names.push(inp.lora_name);
    if (node.class_type === "ComfySwitchNode") {
      const on = literal(prompt, inp.switch);
      if (on !== false) walk(inp.on_true);
      if (on !== true) walk(inp.on_false);
    } else {
      walk(inp.model);
    }
  };
  walk(link);
  return names;
}

// Set a generator input: through the primitive that feeds it when that is a known one
// (so other consumers of the primitive get the same value), else as a literal.
function setThroughPrimitive(prompt, genId, input, value, primitives) {
  const cur = prompt[genId].inputs[input];
  if (isLink(cur) && primitives.includes(prompt[cur[0]]?.class_type)) {
    prompt[cur[0]].inputs.value = value;
    return `${prompt[cur[0]].class_type} #${cur[0]}`;
  }
  prompt[genId].inputs[input] = value;
  return `generator ${input}`;
}

// ctx: { runId, clipIndex (0-based), generatorId?, loraNames, refModNames, hasVideoPathNode }
// Returns { prompt, changes, critical, blockers }. `blockers` stop Run, `critical` need
// an explicit acknowledgement (something the clip asks for will not be applied).
export function patchStockForClip(promptOutput, clip, ctx) {
  const prompt = JSON.parse(JSON.stringify(promptOutput));
  const changes = [], critical = [], blockers = [];
  const result = { prompt, changes, critical, blockers };

  const generators = findGenerators(prompt);
  const genId = ctx.generatorId || (generators.length === 1 ? generators[0] : null);
  if (!genId || !prompt[genId]) {
    blockers.push(generators.length
      ? `Several ${GENERATOR_NODE} nodes — pick one.`
      : `No ${PROMPT_NODE} node and no ${GENERATOR_NODE} node in the loaded workflow (or it is bypassed).`);
    return result;
  }
  const gen = prompt[genId].inputs;
  const staged = (file) => `prompt_enhancer_runs/${ctx.runId}/${file}`;

  // prompt + length
  changes.push(`prompt → ${setThroughPrimitive(prompt, genId, "prompt", clip.promptText || "", STRING_PRIMITIVES)}`);
  // A chained film carries its own frame count: longer than durationSec, to cover the trimmed frames.
  const chained = clip.chain || null;
  if (clip.durationSec > 0) {
    const frames = chained?.lengthFrames || framesForSeconds(clip.durationSec);
    changes.push(`${clip.durationSec}s = ${frames} frames → ${setThroughPrimitive(prompt, genId, "length", frames, INT_PRIMITIVES)}`);
  }

  applyResolution(prompt, genId, clip, changes, critical);

  // per-subject inputs: drop everything the template wired, then add the clip's own
  const dropped = Object.keys(gen).filter((k) => /^ref_(images|audios|videos|video_audios)\./.test(k));
  for (const k of dropped) delete gen[k];
  if (dropped.length) changes.push(`template inputs replaced/removed: ${dropped.map((k) => k.split(".")[1]).join(", ")}`);

  const addSlots = (items, max, group, prefix, cls, field, label) => {
    if (items.length > max) critical.push(`${items.length} ${label}s, the node takes ${max} — the rest are skipped.`);
    items.slice(0, max).forEach((item, i) => {
      const id = `pe_${prefix}${i}`;
      prompt[id] = { class_type: cls, inputs: { [field]: staged(item.file) } };
      gen[`${group}.${prefix}${i}`] = [id, 0];
      changes.push(`${prefix}${i} ← ${baseName(item.file)}`);
    });
  };
  addSlots(clip.references || [], MAX_IMAGES, "ref_images", "ref_image_", "LoadImage", "image", "reference image");
  addSlots(clip.voices || [], MAX_AUDIOS, "ref_audios", "ref_audio_", "LoadAudio", "audio", "voice sample");

  if (clip.video?.absPath) {
    if (ctx.hasVideoPathNode) {
      prompt.pe_video = {
        class_type: VIDEO_PATH_NODE,
        inputs: { video: clip.video.absPath, force_rate: 24, custom_width: 0, custom_height: 0, frame_load_cap: 360, skip_first_frames: 0, select_every_nth: 1 },
      };
      gen["ref_videos.ref_video_0"] = ["pe_video", 0];
      changes.push(`ref_video_0 ← ${baseName(clip.video.file || clip.video.absPath)}`);
    } else {
      critical.push(`The clip has a reference video, but ${VIDEO_PATH_NODE} (VideoHelperSuite) is not installed.`);
    }
  }

  if (clip.frameMode && clip.frameMode !== "ref" && (clip.references || []).length) {
    critical.push("First/last-frame images would be used as plain reference images by this node.");
  }

  if ((clip.guides || []).length) {
    critical.push(`${clip.guides.length} Add-Guide timeline anchor(s) are not applied without PEClipGuideImage nodes.`);
  }

  // LoRAs: the template's stay; the clip's go in front of the sigma-shift node
  const loras = clip.loras || [];
  const shifts = idsOfClass(prompt, SIGMA_SHIFT_NODE);
  const active = shifts.length === 1 ? activeLoras(prompt, prompt[shifts[0]].inputs.model) : [];
  if (active.length) changes.push(`template LoRAs staying active: ${active.map(baseName).join(", ")}`);
  if (loras.length && shifts.length !== 1) {
    critical.push(`LoRAs not applied: expected one ${SIGMA_SHIFT_NODE} node to put them in front of, found ${shifts.length}.`);
  } else {
    let added = 0;
    for (const l of loras) {
      if (l.strength === 0) continue;
      const name = resolveModelName(l.file, ctx.loraNames || []);
      if (!name) { critical.push(`LoRA not found in ComfyUI: ${l.file}`); continue; }
      if (active.includes(name)) { changes.push(`LoRA ${baseName(name)} is already active — not added twice`); continue; }
      const id = `pe_lora_${added++}`;
      const shift = prompt[shifts[0]].inputs;
      prompt[id] = { class_type: "LoraLoaderModelOnly", inputs: { model: shift.model, lora_name: name, strength_model: l.strength } };
      shift.model = [id, 0];
      changes.push(`LoRA + ${baseName(name)} (${l.strength})`);
    }
  }

  // RefMods replace every slot of an existing loader
  const mods = [];
  for (const m of clip.refMods || []) {
    const name = resolveModelName(m.file, ctx.refModNames || []);
    if (name) mods.push({ name, strength: m.strength });
    else critical.push(`RefMod not found in ComfyUI: ${m.file}`);
  }
  const loaders = idsOfClass(prompt, REFMODS_LOADER_NODE);
  if (mods.length && loaders.length !== 1) {
    critical.push(`RefMods not applied: expected one ${REFMODS_LOADER_NODE} node, found ${loaders.length}.`);
  } else {
    if (mods.length > REFMOD_SLOTS) critical.push(`Only ${REFMOD_SLOTS} RefMods fit — the rest are skipped.`);
    for (const id of loaders) {
      const inp = prompt[id].inputs;
      const removed = [];
      for (let i = 1; i <= REFMOD_SLOTS; i++) {
        const old = inp[`mod_${i}`];
        if (typeof old === "string" && old !== REFMOD_NONE && !mods.some((m) => m.name === old)) removed.push(old);
        inp[`mod_${i}`] = mods[i - 1]?.name || REFMOD_NONE;
        if (mods[i - 1]) inp[`strength_${i}`] = mods[i - 1].strength;
      }
      if (removed.length) changes.push(`template RefMods removed: ${removed.join(", ")}`);
      if (mods.length) changes.push(`RefMods: ${mods.map((m) => `${m.name} (${m.strength})`).join(", ")}`);
    }
  }

  // output name: only when exactly one save node, keeping its folder
  const saves = outputNameNodeIds(prompt).filter((id) => /save|videocombine/i.test(prompt[id].class_type) && prompt[id].class_type !== SAVE_LATENT_NODE);
  if (saves.length === 1 && clip.outputName) {
    const inp = prompt[saves[0]].inputs;
    const folder = typeof inp.filename_prefix === "string" ? inp.filename_prefix.replace(/[^\\/]*$/, "") : "";
    inp.filename_prefix = folder + clip.outputName;
    changes.push(`output → ${inp.filename_prefix}`);
  }

  // Motion Context chain: own folder per run, so an older chain is neither read nor overwritten
  const loads = idsOfClass(prompt, LOAD_LATENT_NODE);
  const latentSaves = idsOfClass(prompt, SAVE_LATENT_NODE);
  if (latentSaves.length === 1) {
    const save = prompt[latentSaves[0]].inputs;
    if ("prompt" in save) {
      const same = isLink(save.prompt) && prompt[save.prompt[0]]?.inputs?.value === clip.promptText;
      if (!same) save.prompt = clip.promptText || "";
    }
  }
  if (latentSaves.length > 1 || (loads.length && (loads.length !== 1 || latentSaves.length !== 1))) {
    blockers.push(`Motion Context chain: need exactly one Load Latent and one Save Latent node, found ${loads.length} and ${latentSaves.length}.`);
  } else if (latentSaves.length === 1) {
    // A take of an iterative film (chain.index set): the manifest's clips are takes of ONE
    // film clip, so each saves into its own folder at that clip's slot — nothing is overwritten.
    const take = chained?.index > 0 ? chained.index : 0;
    const i = take ? take - 1 : ctx.clipIndex || 0;
    const folder = take ? `h3_context_pe/${ctx.runId}/t${(ctx.clipIndex || 0) + 1}` : `h3_context_pe/${ctx.runId}`;
    Object.assign(prompt[latentSaves[0]].inputs, { filename_prefix: `${folder}/clip`, clip_index: i + 1 });
    // other chain nodes (refine blend, Chain Upscale) keep their own index — only the canvas Chain node moves those
    for (const [id, node] of Object.entries(prompt)) {
      if (id === loads[0] || id === latentSaves[0] || typeof node.inputs?.clip_index !== "number") continue;
      // Chain Upscale wired to Save Latent ignores its own index: it follows the saved clip, or does nothing.
      const wired = node.inputs.latent_path;
      if (node.class_type === CHAIN_UPSCALE_NODE && isLink(wired) && String(wired[0]) === latentSaves[0]) {
        const follow = literal(prompt, node.inputs.follow_save_latent) !== false;
        if (follow) changes.push(`Chain Upscale #${id} follows Save Latent: every clip is upscaled during the run`);
        // Make Movie reads the widgets' chain folder, not the saved clip, so it still needs the warning
        if (!follow || !literal(prompt, node.inputs.make_movie)) continue;
      }
      critical.push(`${node.class_type} #${id} has its own clip_index, which is not advanced per clip — bypass it or expect wrong results.`);
    }
    if (loads.length) {
      // Load 0 reads no file: that is how a new scene restarts the chain with a clean cut.
      const loadIndex = chained && !chained.continues ? 0 : i;
      let loadPath = folder;
      if (take && chained.continues) {
        if (SCENE_LATENT_RE.test(chained.from || "")) loadPath = chained.from;
        else blockers.push("This take continues a film, but the export names no valid scene latent to continue from.");
      }
      Object.assign(prompt[loads[0]].inputs, { latent_path: loadPath, clip_index: loadIndex, folder: "output" });
      result.chain = true;
      const mc = prompt[idsOfClass(prompt, MOTION_CONTEXT_NODE)[0]]?.inputs || {};
      const context = Number(literal(prompt, mc.context_length)) || 0;
      const geiru = literal(prompt, mc.geiru_drop);
      const trimmed = (geiru ? 17 : 0) + (loadIndex > 0 ? context : 0);
      changes.push(`chain ${folder}: load ${loadIndex}${loadPath !== folder ? ` from ${loadPath}` : ""}, save ${i + 1}` + (trimmed ? ` — delivers ${trimmed} frames less than generated` : ""));
      if (chained && (context !== chained.contextFrames || (geiru ? 17 : 0) !== chained.dropFrames)) {
        critical.push(`The film's prompts expect context_length ${chained.contextFrames} and Geiru drop ${chained.dropFrames ? "on" : "off"}; the open workflow has context_length ${context || "?"} and Geiru drop ${geiru ? "on" : "off"}.`);
      }
    }
  }
  // A queued prompt ignores "randomize after generate", so each take brings its own seed.
  if (Number.isFinite(chained?.seed)) {
    const noises = idsOfClass(prompt, NOISE_NODE);
    for (const id of noises) prompt[id].inputs.noise_seed = chained.seed;
    if (noises.length) changes.push(`seed ${chained.seed}`);
    else critical.push(`No ${NOISE_NODE} node — every take would render with the workflow's own seed.`);
  }

  if (chained && !result.chain) {
    critical.push("This is a chained film, but the open workflow has no Motion Context Load Latent + Save Latent pair — open the chain workflow.");
  }
  return result;
}
