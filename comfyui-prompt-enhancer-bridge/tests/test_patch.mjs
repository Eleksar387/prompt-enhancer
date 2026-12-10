// Offline test for web/patch.js — no ComfyUI, no browser. Run with:
//   node comfyui-prompt-enhancer-bridge/tests/test_patch.mjs
import assert from "node:assert/strict";
import { countImageSlots, countGuideSlots, hasPromptNode, hasDurationNode, countLoraSlots, countRefModSlots, patchForClip, patchWorkflowForClip, findDirectorNode, directorWidgetValues, patchStockForClip, framesForSeconds } from "../web/patch.js";

// A minimal stand-in for what app.graphToPrompt().output looks like for a
// template with one PEClipPrompt, three PEClipImage slots (0,1,2), two
// PEClipGuideImage slots (0,1), one PEClipDuration, one unrelated node with a
// filename_prefix widget (stands in for a Save node), and one unrelated node
// with neither (a sampler).
const template = {
  "1": { class_type: "PEClipPrompt", inputs: { text: "" } },
  "2": { class_type: "PEClipImage", inputs: { index: 0, image_path: "" } },
  "3": { class_type: "PEClipImage", inputs: { index: 1, image_path: "" } },
  "4": { class_type: "PEClipImage", inputs: { index: 2, image_path: "" } },
  "5": { class_type: "SaveVideo", inputs: { filename_prefix: "old", images: ["4", 0] } },
  "6": { class_type: "SomeSampler", inputs: { seed: 1 } },
  "8": { class_type: "PEClipDuration", inputs: { seconds: 15 } },
  "9": { class_type: "PEClipGuideImage", inputs: { index: 0, image_path: "", frame_idx: 0 } },
  "10": { class_type: "PEClipGuideImage", inputs: { index: 1, image_path: "", frame_idx: 0 } },
};

let n = 0;
function test(name, fn) { fn(); n++; console.log(`ok - ${name}`); }

test("countImageSlots counts by highest index + 1", () => {
  assert.equal(countImageSlots(template), 3);
});

test("countImageSlots on a template with no PEClipImage nodes is 0", () => {
  assert.equal(countImageSlots({ "1": { class_type: "PEClipPrompt", inputs: {} } }), 0);
});

test("countGuideSlots counts PEClipGuideImage by highest index + 1, independent of PEClipImage's own count", () => {
  assert.equal(countGuideSlots(template), 2);
});

test("countGuideSlots on a template with no PEClipGuideImage nodes is 0 (the normal, non-multiframe case)", () => {
  assert.equal(countGuideSlots({ "1": { class_type: "PEClipPrompt", inputs: {} } }), 0);
});

test("hasPromptNode detects PEClipPrompt presence", () => {
  assert.equal(hasPromptNode(template), true);
  assert.equal(hasPromptNode({ "1": { class_type: "PEClipImage", inputs: { index: 0 } } }), false);
});

test("hasDurationNode detects PEClipDuration presence", () => {
  assert.equal(hasDurationNode(template), true);
  assert.equal(hasDurationNode({ "1": { class_type: "PEClipPrompt", inputs: {} } }), false);
});

test("patchForClip sets prompt text, fills image slots in order, stamps output name, leaves unrelated nodes alone", () => {
  const clip = {
    clipNumber: 1, sceneTitle: "Opening", mode: "Ref2VA", durationSec: 7,
    outputName: "clip-01", promptText: "subject_definitions:\n<Subject 1> is ...",
    references: [
      { file: "references/c1-mara.jpg", absPath: "/staged/references/c1-mara.jpg", role: "subject_identity", preserve: "exact" },
      { file: "references/l1-dome.jpg", absPath: "/staged/references/l1-dome.jpg", role: "environment", preserve: "guide" },
    ],
  };
  const patched = patchForClip(template, clip);

  assert.equal(patched["1"].inputs.text, clip.promptText);
  assert.equal(patched["2"].inputs.image_path, "/staged/references/c1-mara.jpg"); // index 0
  assert.equal(patched["3"].inputs.image_path, "/staged/references/l1-dome.jpg"); // index 1
  assert.equal(patched["4"].inputs.image_path, ""); // index 2 — clip only has 2 refs, must stay empty, not reuse/shift
  assert.equal(patched["5"].inputs.filename_prefix, "clip-01");
  assert.equal(patched["6"].inputs.seed, 1); // untouched
  assert.equal(patched["8"].inputs.seconds, 7); // this clip's own durationSec, not the template's placeholder 15
  // no `guides` on this clip at all — PEClipGuideImage slots stay empty/zero, same as an unused PEClipImage slot
  assert.equal(patched["9"].inputs.image_path, "");
  assert.equal(patched["9"].inputs.frame_idx, 0);
  assert.equal(patched["10"].inputs.image_path, "");

  // original template must be unmodified (patchForClip must clone, not mutate)
  assert.equal(template["1"].inputs.text, "");
  assert.equal(template["2"].inputs.image_path, "");
});

test("patchForClip on a T2VA clip (no references) leaves every image slot empty", () => {
  const clip = { outputName: "clip-02", promptText: "integrated_multimodal_description:\n...", references: [] };
  const patched = patchForClip(template, clip);
  assert.equal(patched["2"].inputs.image_path, "");
  assert.equal(patched["3"].inputs.image_path, "");
  assert.equal(patched["4"].inputs.image_path, "");
});

test("patchForClip fills PEClipGuideImage slots from clip.guides, in guides' own (chronological) order — a SEPARATE index space from clip.references", () => {
  const clip = {
    outputName: "clip-04", promptText: "subject_definitions:\n<Subject 1> is ...",
    references: [
      { file: "references/c1-mara.jpg", absPath: "/staged/references/c1-mara.jpg", role: "subject_identity", preserve: "exact",
        anchor: { atSeconds: 1.5, frameIdx: 36 } },
    ],
    guides: [
      { file: "references/c1-mara.jpg", absPath: "/staged/references/c1-mara.jpg", atSeconds: 1.5, frameIdx: 36 },
    ],
  };
  const patched = patchForClip(template, clip);
  assert.equal(patched["2"].inputs.image_path, "/staged/references/c1-mara.jpg"); // PEClipImage index 0, from references[0]
  assert.equal(patched["9"].inputs.image_path, "/staged/references/c1-mara.jpg"); // PEClipGuideImage index 0, from guides[0]
  assert.equal(patched["9"].inputs.frame_idx, 36);
  assert.equal(patched["10"].inputs.image_path, ""); // guide index 1 — clip only has 1 guide
  assert.equal(patched["10"].inputs.frame_idx, 0);
});

test("patchForClip leaves EVERY filename_prefix node untouched when there's more than one — ambiguous, don't guess", () => {
  const twoOutputs = {
    "1": { class_type: "PEClipPrompt", inputs: { text: "" } },
    "5": { class_type: "SaveVideo", inputs: { filename_prefix: "keep-a" } },
    "7": { class_type: "PreviewSave", inputs: { filename_prefix: "keep-b" } },
  };
  const clip = { outputName: "clip-03", promptText: "x", references: [] };
  const patched = patchForClip(twoOutputs, clip);
  assert.equal(patched["5"].inputs.filename_prefix, "keep-a");
  assert.equal(patched["7"].inputs.filename_prefix, "keep-b");
});


test("findDirectorNode matches by node type only", () => {
  assert.equal(findDirectorNode([{ type: "KSampler" }, { type: "MiniMaxH3DirectorCS", id: 5 }]).id, 5);
  assert.equal(findDirectorNode([{ type: "KSampler" }]), null);
});

test("directorWidgetValues mirrors the render window and serialises the timeline", () => {
  const v = directorWidgetValues({ fps: 24, totalFrames: 288, width: 1366, height: 768, timeline: { segments: [] } });
  assert.equal(v.timeline_data, '{"segments":[]}');
  assert.equal(v.duration_frames, 288);
  assert.equal(v.duration_seconds, 12);
  assert.equal(v.end_second, 12);
  assert.equal(v.custom_width, 1366);
});

test("PEClipAudio nodes take voices in node-id order (or pinned by index); empty when the clip has fewer", () => {
  const tpl = {
    "20": { class_type: "PEClipAudio", inputs: { audio_path: "", index: -1 } },
    "10": { class_type: "PEClipAudio", inputs: { audio_path: "", index: -1 } },
    "30": { class_type: "PEClipVideo", inputs: { video_path: "keep.mp4" } },
  };
  const clip = { promptText: "", references: [], voices: [{ absPath: "/v/a.mp3" }], durationSec: 5, outputName: "x" };
  const out = patchForClip(tpl, clip);
  assert.equal(out["10"].inputs.audio_path, "/v/a.mp3");   // lower id = voice 1
  assert.equal(out["20"].inputs.audio_path, "");           // no second voice
  assert.equal(out["30"].inputs.video_path, "keep.mp4");   // untouched
  const pinned = patchForClip({ "5": { class_type: "PEClipAudio", inputs: { audio_path: "", index: 1 } } },
    { ...clip, voices: [{ absPath: "/v/a.mp3" }, { absPath: "/v/b.mp3" }] });
  assert.equal(pinned["5"].inputs.audio_path, "/v/b.mp3");
});

test("PEClipLora nodes take clip.loras in node-id order (or pinned); unused slots are cleared", () => {
  const tpl = {
    "20": { class_type: "PEClipLora", inputs: { lora_name: "stale.safetensors", strength: 1, index: -1 } },
    "10": { class_type: "PEClipLora", inputs: { lora_name: "", strength: 1, index: -1 } },
  };
  const clip = { promptText: "", references: [], loras: [{ file: "MinimaxH3\\a.safetensors", strength: 0.5 }], durationSec: 5, outputName: "x" };
  const out = patchForClip(tpl, clip);
  assert.equal(out["10"].inputs.lora_name, "MinimaxH3\\a.safetensors");
  assert.equal(out["10"].inputs.strength, 0.5);
  assert.equal(out["20"].inputs.lora_name, "");
  assert.equal(out["20"].inputs.strength, 0);
  assert.equal(countLoraSlots(tpl), 2);
  const pinned = patchForClip({ "5": { class_type: "PEClipLora", inputs: { lora_name: "", strength: 1, index: 1 } } },
    { ...clip, loras: [{ file: "a", strength: 1 }, { file: "b", strength: 0.8 }] });
  assert.equal(pinned["5"].inputs.lora_name, "b");
  // a clip without a loras field (older export) clears every slot
  assert.equal(patchForClip(tpl, { promptText: "", references: [] })["10"].inputs.lora_name, "");
});

test("PEClipRefMod nodes take clip.refMods in node-id order (or pinned); unused slots are cleared", () => {
  const tpl = {
    "20": { class_type: "PEClipRefMod", inputs: { mod_name: "stale", strength: 1, index: -1 } },
    "10": { class_type: "PEClipRefMod", inputs: { mod_name: "", strength: 1, index: -1 } },
  };
  const clip = { promptText: "", references: [], refMods: [{ file: "armor/chromevisor", strength: 0.5 }], durationSec: 5, outputName: "x" };
  const out = patchForClip(tpl, clip);
  assert.equal(out["10"].inputs.mod_name, "armor/chromevisor");
  assert.equal(out["10"].inputs.strength, 0.5);
  assert.equal(out["20"].inputs.mod_name, "");
  assert.equal(out["20"].inputs.strength, 0);
  assert.equal(countRefModSlots(tpl), 2);
  const pinned = patchForClip({ "5": { class_type: "PEClipRefMod", inputs: { mod_name: "", strength: 1, index: 1 } } },
    { ...clip, refMods: [{ file: "a", strength: 1 }, { file: "b", strength: 0.8 }] });
  assert.equal(pinned["5"].inputs.mod_name, "b");
  // a clip without a refMods field (older export) clears every slot
  assert.equal(patchForClip(tpl, { promptText: "", references: [] })["10"].inputs.mod_name, "");
});

test("patchWorkflowForClip mirrors patchForClip's literal values into widgets_values, by declared field order", () => {
  // Shapes match the real ComfyUI frontend's workflow JSON (verified against
  // an actual exported _fixed.json): EVERY widget-capable field is listed in
  // `inputs` with a `widget: {name}` marker and `link: null` when unconnected
  // — only a real socket (e.g. PEClipLora's `model`) has a non-null `link`.
  const workflow = {
    nodes: [
      { id: 1, type: "PEClipPrompt", widgets_values: [""], inputs: [{ name: "text", widget: { name: "text" }, link: null }] },
      { id: 2, type: "PEClipImage", widgets_values: [0, ""], inputs: [
        { name: "index", widget: { name: "index" }, link: null },
        { name: "image_path", widget: { name: "image_path" }, link: null },
      ] },
      { id: 5, type: "SaveVideo", widgets_values: ["old"], inputs: [{ name: "images", link: 1 }] },
      { id: 8, type: "PEClipDuration", widgets_values: [15], inputs: [{ name: "seconds", widget: { name: "seconds" }, link: null }] },
      { id: 10, type: "PEClipLora", widgets_values: ["", 1, -1], inputs: [
        { name: "model", type: "MODEL", link: 2 },
        { name: "lora_name", widget: { name: "lora_name" }, link: null },
        { name: "strength", widget: { name: "strength" }, link: null },
        { name: "index", widget: { name: "index" }, link: null },
      ] },
      { id: 20, type: "PEClipRefMod", widgets_values: ["", 1, -1], inputs: [
        { name: "mod_name", widget: { name: "mod_name" }, link: null },
        { name: "strength", widget: { name: "strength" }, link: null },
        { name: "index", widget: { name: "index" }, link: null },
      ] },
    ],
  };
  const promptOutput = {
    "1": { class_type: "PEClipPrompt", inputs: { text: "" } },
    "2": { class_type: "PEClipImage", inputs: { index: 0, image_path: "" } },
    "5": { class_type: "SaveVideo", inputs: { filename_prefix: "old", images: ["4", 0] } },
    "8": { class_type: "PEClipDuration", inputs: { seconds: 15 } },
    "10": { class_type: "PEClipLora", inputs: { lora_name: "", strength: 1, index: -1 } },
    "20": { class_type: "PEClipRefMod", inputs: { mod_name: "", strength: 1, index: -1 } },
  };
  const clip = {
    outputName: "clip-01", promptText: "subject_definitions:\n<Subject 1> is ...", durationSec: 7,
    references: [{ file: "r.jpg", absPath: "/staged/r.jpg", role: "subject_identity", preserve: "exact" }],
    loras: [{ file: "MinimaxH3\\a.safetensors", strength: 0.5 }],
    refMods: [{ file: "armor/chromevisor", strength: 0.8 }],
  };
  const patched = patchForClip(promptOutput, clip);
  const patchedWorkflow = patchWorkflowForClip(workflow, patched);

  const byId = (id) => patchedWorkflow.nodes.find((n) => n.id === id);
  assert.equal(byId(1).widgets_values[0], clip.promptText);
  assert.deepEqual(byId(2).widgets_values, [0, "/staged/r.jpg"]);
  assert.equal(byId(8).widgets_values[0], 7);
  // PEClipLora's `model` is a socket (in node.inputs), so only [lora_name, strength, index] get set
  assert.deepEqual(byId(10).widgets_values, ["MinimaxH3\\a.safetensors", 0.5, -1]);
  assert.deepEqual(byId(20).widgets_values, ["armor/chromevisor", 0.8, -1]);
  // a third-party node (SaveVideo) is never touched here, even though patchForClip stamped its API-format input
  assert.deepEqual(byId(5).widgets_values, ["old"]);

  // original workflow must be unmodified (patchWorkflowForClip must clone, not mutate)
  assert.equal(workflow.nodes[0].widgets_values[0], "");
  assert.equal(workflow.nodes[1].widgets_values[1], "");
});

test("patchWorkflowForClip skips a node whose widgets_values length doesn't match its filtered field count", () => {
  const workflow = { nodes: [{ id: 1, type: "PEClipPrompt", widgets_values: ["", "unexpected-extra"] }] };
  const promptOutput = { "1": { class_type: "PEClipPrompt", inputs: { text: "new text" } } };
  const patchedWorkflow = patchWorkflowForClip(workflow, promptOutput);
  assert.deepEqual(patchedWorkflow.nodes[0].widgets_values, ["", "unexpected-extra"]);
});

// --- stock-node path (no PEClip* nodes), modelled on a Motion Context chain workflow ---
const stockTemplate = {
  "675": { class_type: "MiniMaxH3MotionContextLoadLatent", inputs: { latent_path: "h3_context", clip_index: 0, folder: "output" } },
  "684": { class_type: "MiniMaxH3MotionContextSaveLatent", inputs: { filename_prefix: "h3_context/clip", clip_index: 1, latent: ["963", 1], prompt: ["698", 0] } },
  "698": { class_type: "PrimitiveStringMultiline", inputs: { value: "old prompt" } },
  "700": { class_type: "easy int", inputs: { value: 192 } },
  "702": { class_type: "LoadImage", inputs: { image: "template.jpg" } },
  "842": { class_type: "SaveVideo", inputs: { filename_prefix: "video/ComfyUI", video: ["963", 0] } },
  "873": { class_type: "MiniMaxH3MotionContext", inputs: { context_length: "22", geiru_drop: ["932", 0] } },
  "932": { class_type: "PrimitiveBoolean", inputs: { value: true } },
  "900": { class_type: "LoraLoaderModelOnly", inputs: { model: ["703", 0], lora_name: "MinimaxH3\\turbo.safetensors", strength_model: 1 } },
  "966": { class_type: "ComfySwitchNode", inputs: { on_false: ["703", 0], on_true: ["900", 0], switch: true } },
  "968": { class_type: "MiniMaxH3SigmaShift", inputs: { model: ["966", 0] } },
  "963": { class_type: "MiniMaxH3ReferenceToVideo", inputs: { prompt: ["698", 0], length: ["700", 0], "ref_images.ref_image_0": ["702", 0], "ref_videos.ref_video_0": ["971", 0] } },
  "1086": { class_type: "MiniMaxH3RefModsLoader", inputs: { mod_1: "leftover", strength_1: 1 } },
};
const stockClip = {
  outputName: "film-clip-02", promptText: "new prompt", durationSec: 8,
  references: [{ file: "references/a.jpg" }, { file: "references/b.jpg" }],
  voices: [{ file: "voices/v.mp3" }],
  loras: [{ file: "char", strength: 0.7 }, { file: "turbo", strength: 1 }],
};
const stockCtx = { runId: "run1", clipIndex: 1, loraNames: ["MinimaxH3\\char.safetensors", "MinimaxH3\\turbo.safetensors"], refModNames: [] };

test("patchStockForClip fills a workflow with no PEClip nodes and leaves the template untouched", () => {
  const before = JSON.stringify(stockTemplate);
  const { prompt, critical, blockers, chain } = patchStockForClip(stockTemplate, stockClip, stockCtx);
  assert.deepEqual([critical, blockers, chain], [[], [], true]);
  const gen = prompt["963"].inputs;
  assert.equal(prompt["698"].inputs.value, "new prompt");
  assert.equal(prompt["700"].inputs.value, 192);
  assert.deepEqual(gen.prompt, ["698", 0]);
  assert.equal(prompt[gen["ref_images.ref_image_1"][0]].inputs.image, "prompt_enhancer_runs/run1/references/b.jpg");
  assert.equal(prompt[gen["ref_audios.ref_audio_0"][0]].class_type, "LoadAudio");
  assert.equal("ref_videos.ref_video_0" in gen, false);
  // the new LoRA sits in front of sigma shift; the already-active turbo one is not doubled
  assert.deepEqual(prompt["968"].inputs.model, ["pe_lora_0", 0]);
  assert.deepEqual(prompt.pe_lora_0.inputs.model, ["966", 0]);
  assert.equal(prompt.pe_lora_1, undefined);
  assert.equal(prompt["1086"].inputs.mod_1, "(none)");
  assert.equal(prompt["842"].inputs.filename_prefix, "video/film-clip-02");
  assert.deepEqual([prompt["675"].inputs.latent_path, prompt["675"].inputs.clip_index], ["h3_context_pe/run1", 1]);
  assert.deepEqual([prompt["684"].inputs.filename_prefix, prompt["684"].inputs.clip_index], ["h3_context_pe/run1/clip", 2]);
  assert.deepEqual(prompt["684"].inputs.prompt, ["698", 0]);
  for (const node of Object.values(prompt))
    for (const v of Object.values(node.inputs))
      if (Array.isArray(v) && String(v[0]).startsWith("pe_")) assert.ok(prompt[v[0]], `dangling link ${v[0]}`);
  assert.equal(JSON.stringify(stockTemplate), before);
});

test("patchStockForClip reports what it cannot apply", () => {
  const clip = { ...stockClip, guides: [{}], loras: [{ file: "nope", strength: 1 }], refMods: [{ file: "ghost", strength: 1 }], video: { file: "v.mp4", absPath: "/v.mp4" } };
  assert.equal(patchStockForClip(stockTemplate, clip, stockCtx).critical.length, 4);
  assert.equal(patchStockForClip({}, stockClip, stockCtx).blockers.length, 1);
  const twoLoads = { ...stockTemplate, "999": stockTemplate["675"] };
  assert.equal(patchStockForClip(twoLoads, stockClip, stockCtx).blockers.length, 1);
});

test("patchStockForClip warns about first/last frames on a reference-to-video node", () => {
  const frames = { ...stockClip, loras: [], frameMode: "firstlast" };
  assert.equal(patchStockForClip(stockTemplate, frames, stockCtx).critical.length, 1);
  assert.equal(patchStockForClip(stockTemplate, { ...frames, frameMode: "ref" }, stockCtx).critical.length, 0);
});

test("patchStockForClip sets aspect ratio and megapixels on the Resolution Selector", () => {
  const template = JSON.parse(JSON.stringify(stockTemplate));
  template["961"] = { class_type: "ResolutionSelector", inputs: { aspect_ratio: "1:1 (Square)", megapixels: 0.56, multiple: 32 } };
  Object.assign(template["963"].inputs, { width: ["961", 0], height: ["961", 1] });
  const run = (extra, t = template) => patchStockForClip(t, { ...stockClip, loras: [], ...extra }, stockCtx);
  const both = run({ aspectRatio: "9:16", megapixels: 1 });
  assert.deepEqual(both.prompt["961"].inputs, { aspect_ratio: "9:16 (Portrait Widescreen)", megapixels: 1, multiple: 32 });
  assert.deepEqual(both.critical, []);
  assert.equal(run({ aspectRatio: "16:9" }).prompt["961"].inputs.megapixels, 0.56);
  assert.deepEqual(run({}).prompt["961"].inputs, template["961"].inputs);
  assert.equal(run({ aspectRatio: "5:4" }).critical.length, 1);
  // no selector: noted, never blocking
  const none = run({ aspectRatio: "16:9", megapixels: 1 }, stockTemplate);
  assert.deepEqual(none.critical, []);
  assert.ok(none.changes.some((c) => c.includes("not applied")));
});

test("patchStockForClip: takes of a film clip save apart, load the chosen predecessor and get their seed", () => {
  const template = JSON.parse(JSON.stringify(stockTemplate));
  template["743"] = { class_type: "RandomNoise", inputs: { noise_seed: 42 } };
  template["921"] = { class_type: "MiniMaxH3ChainUpscale", inputs: { latent_path: ["684", 0], clip_index: 1, follow_save_latent: false, make_movie: false } };
  const from = "h3_context_pe/film-ab1/scene-1/clip_00001.safetensors";
  const chain = { continues: true, lengthFrames: 192, contextFrames: 22, dropFrames: 17, index: 2, seed: 99, from };
  const run = (extra, i, t = template) => patchStockForClip(t, { ...stockClip, loras: [], chain: { ...chain, ...extra } }, { ...stockCtx, clipIndex: i });
  for (const i of [0, 2]) {
    const { prompt, critical, blockers } = run({}, i);
    assert.deepEqual([critical, blockers], [[], []]);
    assert.deepEqual([prompt["684"].inputs.filename_prefix, prompt["684"].inputs.clip_index], [`h3_context_pe/run1/t${i + 1}/clip`, 2]);
    assert.deepEqual([prompt["675"].inputs.latent_path, prompt["675"].inputs.clip_index], [from, 1]);
    assert.equal(prompt["743"].inputs.noise_seed, 99);
  }
  // first clip of a scene: loads nothing
  const first = run({ continues: false, index: 1, from: undefined }, 0);
  assert.equal(first.prompt["675"].inputs.clip_index, 0);
  assert.equal(first.prompt["684"].inputs.clip_index, 1);
  assert.equal(run({ from: "../other.safetensors" }, 0).blockers.length, 1);
  assert.equal(run({}, 0, stockTemplate).critical.length, 1); // no RandomNoise
});

test("patchStockForClip: a chained film sets its own length, restarts at load 0 and checks the trim settings", () => {
  const template = JSON.parse(JSON.stringify(stockTemplate));
  const mcId = Object.keys(template).find((id) => template[id].class_type === "MiniMaxH3MotionContext");
  const loadId = Object.keys(template).find((id) => template[id].class_type === "MiniMaxH3MotionContextLoadLatent");
  const saveId = Object.keys(template).find((id) => template[id].class_type === "MiniMaxH3MotionContextSaveLatent");
  Object.assign(template[mcId].inputs, { context_length: "22", geiru_drop: true });
  const chain = { continues: true, lengthFrames: 209, contextFrames: 22, dropFrames: 17 };
  const run = (extra, i, t = template) => patchStockForClip(t, { ...stockClip, loras: [], ...extra }, { ...stockCtx, clipIndex: i });

  const next = run({ chain }, 2);
  assert.deepEqual([next.critical, next.prompt[loadId].inputs.clip_index, next.prompt[saveId].inputs.clip_index], [[], 2, 3]);
  assert.ok(next.changes.some((c) => c.includes("209 frames")));
  const restart = run({ chain: { ...chain, continues: false } }, 2);
  assert.deepEqual([restart.prompt[loadId].inputs.clip_index, restart.prompt[saveId].inputs.clip_index], [0, 3]);
  // no chain block (older zip): consecutive chaining as before
  assert.equal(run({}, 2).prompt[loadId].inputs.clip_index, 2);

  template[mcId].inputs.geiru_drop = false;
  assert.equal(run({ chain }, 1).critical.length, 1);
  const plain = JSON.parse(JSON.stringify(template));
  delete plain[loadId];
  delete plain[saveId];
  assert.ok(run({ chain }, 1, plain).critical.some((c) => c.includes("chained film")));
});

test("patchStockForClip: Chain Upscale wired to Save Latent is not flagged for its own clip_index", () => {
  const run = (inputs) => patchStockForClip(
    { ...stockTemplate, "921": { class_type: "MiniMaxH3ChainUpscale", inputs: { clip_index: 1, make_movie: false, ...inputs } } },
    { ...stockClip, loras: [] }, stockCtx);
  const flagged = (r) => r.critical.some((c) => c.includes("#921"));

  const off = run({ latent_path: ["684", 0], follow_save_latent: false });
  assert.ok(!flagged(off) && !off.changes.some((c) => c.includes("#921")));
  const on = run({ latent_path: ["684", 0], follow_save_latent: true });
  assert.ok(!flagged(on) && on.changes.some((c) => c.includes("#921")));
  assert.ok(flagged(run({ latent_path: ["684", 0], follow_save_latent: true, make_movie: true })));
  assert.ok(flagged(run({ follow_save_latent: false })));
});

test("framesForSeconds snaps to 5 + 17n", () => {
  assert.deepEqual([5, 8, 15, 0.1].map(framesForSeconds), [124, 192, 362, 5]);
});

console.log(`\n${n} passed`);
