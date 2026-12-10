# Prompt Enhancer Bridge — auto-run a Scriptwriter export in ComfyUI

Drop a Scriptwriter "⬇ Export ZIP" onto a running ComfyUI, review what it's
about to do, and queue every clip — prompt text and reference images patched
into your own workflow automatically instead of by hand, one clip at a time.

Built for the case where ComfyUI runs on a machine the Prompt Enhancer app
can't reach directly (no network path between them) — the zip is your only
carrier, and everything below happens entirely on the ComfyUI side once it
arrives there. No connection back to the Prompt Enhancer app is ever needed.

## Install

Copy this whole folder into `ComfyUI/custom_nodes/`, then restart ComfyUI.
Pure Python stdlib on the server side (`zipfile`/`shutil`/`json`/`os`) — no
`pip install` step, so this works even with no outbound package access.

## Sending straight from the app (same PC)

"→ ComfyUI" in Prompt Enhancer sends the film to the ComfyUI tab you used last; it fills the workflow open there and queues it. No ZIP to download or load. The panel only waits for you when something can't be applied as asked. The tab must stay open until the last clip is queued. Needs ComfyUI started with `--enable-cors-header`; after updating the pack, restart ComfyUI and reload the tab. A Director-node workflow is filled but not queued, as with Load Film.

## Without any PE nodes (stock workflows)

If the loaded workflow has no `PEClipPrompt` node, Load Film fills the stock nodes around its **MiniMax H3 Reference to Video** node instead. Only the queued copy changes, never your canvas.

- Prompt and length go into the primitive feeding the node (`PrimitiveString(Multiline)`, `PrimitiveInt`, `easy int`), else directly into the node.
- Aspect ratio and megapixels (H3 exports) go into the `ResolutionSelector` feeding the node's width and height. Megapixels is the app's "Megapixels" setting (default 0.25). A workflow without that node gets a note in the review panel.
- References and voices: the template's `ref_*` inputs are replaced by `LoadImage` / `LoadAudio` nodes for exactly the clip's files. A clip with a reference video needs VideoHelperSuite.
- LoRAs: yours stay; the clip's are added in front of `MiniMaxH3SigmaShift`. RefMods replace all slots of an existing RefMods loader.
- Add-Guide anchors are **not** applied on this path (the panel makes you acknowledge that).
- Motion Context chains (one Load Latent + one Save Latent): clips are chained in `output/h3_context_pe/<run-id>`, and the run stops at the first failed clip. Chain Upscale is not run for you.
- **Chained film** (the Scriptwriter's "Chain clips into one continuous video"): each clip carries `chain` (its frame count, longer than the visible duration, and whether it continues the previous clip). A new scene loads index 0, a clean cut. The panel warns if the open workflow's `context_length` or Geiru drop differ from what the prompts expect. After the last clip the clips are joined with ComfyUI's bundled ffmpeg (`join.py`) into a new `<run>-film.mp4` next to them; clips are never changed or overwritten. Restart ComfyUI after updating the pack.
- The workflow embedded in the output files keeps the template's values; the embedded API prompt is correct.

The review panel lists, per clip, what goes where and what was removed.

## One-time setup: build a template workflow

This pack doesn't know anything about MiniMax/H3 specifically — it patches
**your** existing workflow, whatever generates a clip from a prompt +
reference images. Build it once in ComfyUI, using the node types this pack
adds:

- **PE Clip Prompt** — outputs a `STRING`. Wire it into whatever your
  clip-generating node uses as its prompt/text input. Its own `text` widget
  is just a placeholder; every real run overwrites it per clip.
- **PE Clip Reference Image** — outputs an `IMAGE`. Add one per reference
  image slot your graph needs (up to 6, matching the app's own reference
  cap), and set each one's `index` widget to 0, 1, 2, … — this is how a run
  knows "this node is the 1st/2nd/3rd reference for this clip," independent
  of when you created the node or what you titled it. Wire each into your
  generating node's reference-image inputs.
- **PE Clip Duration** *(optional)* — outputs a `FLOAT` (seconds). Wire it
  into whatever your template uses to control clip length (often a
  `PrimitiveFloat`/`PrimitiveInt` feeding a frame-count formula — replace
  that node's link with this one, same idea as the image slots above).
  Without it, every clip renders at whatever fixed length your template
  already had, instead of its own authored duration — the review panel
  flags this (as a notice, not a blocker) when it's missing.

Add a Save node as usual. If it has a `filename_prefix` widget (most
`SaveImage`/`SaveVideo`/video-combine nodes do) **and it's the only node in
the graph with one**, it gets stamped with each clip's output name
(`<export-zip-name>-clip-01`, `<export-zip-name>-clip-02`, …) automatically —
a convenience, not something any clip depends on. The `<export-zip-name>`
prefix is the exported zip's own filename (title + target + export
timestamp, `manifest.json`'s `runLabel`), so the rendered file traces back to
the exact export that produced its prompt even after several re-exports of
the same film. With more than one `filename_prefix` node (an intermediate
preview save, say) neither is touched — there's no reliable way to tell
which one is "the" output, so it's left to you rather than guessed.

Leave this workflow loaded in the ComfyUI editor — a run always patches
**whatever graph is currently open**, so build it once and reuse it.

### Optional: the multiframe "Reference-to-Video + Add Guide" template

A Scriptwriter export can carry **Timeline anchors** (Add Guide) — one or
more reference images the user hand-pinned to a specific second inside a
clip, for a MiniMax H3 workflow built around a Reference-to-Video node plus a
**chain of Add Guide nodes**, each anchoring a target composition at a
specific point in the timeline. This is a separate, optional workflow shape
from the plain flat-reference template above; a normal, non-multiframe
export has zero anchors and needs none of the below.

- **PE Clip Guide Image (Add Guide)** — outputs an `IMAGE` and an `INT`
  `frame_idx`. Add one per Add-Guide chain position, set each one's `index`
  widget to 0, 1, 2, … **in chronological order** (0 = the earliest anchor in
  the clip), and wire its `image` output into that chain position's Add
  Guide node, and its `frame_idx` output into that same node's frame-position
  input if it exposes one. This is a **separate slot pool from PE Clip
  Reference Image** — `index` 0 on a guide node has nothing to do with
  `index` 0 on a reference node, because the manifest indexes them from two
  different arrays (see "How it works" below).
- Same empty-slot behavior as PE Clip Reference Image: a clip with fewer
  anchors than your template has guide slots gets a 1×1 black placeholder
  image and `frame_idx = 0` for the unused slot(s).

If your template has no `PE Clip Guide Image` nodes at all, the review panel
silently proceeds without them — most exports don't use anchors, and this
pack never requires the multiframe shape.

**A T2VA clip, or a clip with fewer references than your template has
`PE Clip Reference Image` slots, leaves the unused slot(s) empty** — the
node returns a 1×1 black placeholder image rather than erroring, so the
graph still runs. What your generating node *does* with that placeholder
(ignore it, error, or quietly treat it as a real reference) depends on that
node, not on this pack. Check the very first T2VA/fewer-references clip's
result closely — a generation that looks like it "ignored the prompt" is
the symptom to watch for if that node doesn't tolerate an empty slot well.

## Running a film

1. **📦 Load Film** button (top-right by default — **drag it anywhere**;
   its position is remembered across reloads, in case the default spot
   collides with your ComfyUI theme's own Queue button), or drag a `.zip`
   straight onto the page.
2. A small panel docks to the top-right corner (also draggable, by its
   header — position remembered too) — it never covers the canvas (it's not
   a modal), so your graph and any preview node stay visible the whole time.
   It lists every clip — prompt (truncated), which staged reference file
   lands in which slot, any Add-Guide timeline anchors, duration, mode
   (Ref2VA/T2VA) — and flags, before anything runs: no `PE Clip Prompt` node
   found, or a clip needing more reference or guide slots than your template
   has. Click the header to collapse/expand it.
3. **▶ Run all clips** submits each clip as its own ComfyUI queue entry
   (`POST /prompt`, the same public endpoint every other tool uses), then
   auto-collapses the panel so the canvas is fully visible, leaving just a
   one-line "clip N/M — rendering…" status in the header. Polls until each
   clip finishes, showing per-clip progress/done/error if you expand it
   again. ComfyUI's own queue serializes execution, so submitting all of
   them at once is safe.

Finished clips land wherever your Save node writes them, named by
`filename_prefix` if it's wired up as above. **v1 does not stitch the clips
into one file** — that's a deliberate scope cut, left for later.

## How it works

- The Scriptwriter's "⬇ Export ZIP" includes a `manifest.json` — one entry
  per clip with its raw prompt text and its reference images **in the exact
  order** their `Image 1 / Image 2 / …` numbering appears inside that clip's
  actual generated prompt (this matters: MiniMax reads Ref2VA reference
  images positionally, so the wrong order silently attaches the wrong
  identity to the wrong clip).
- A clip with Timeline anchors additionally carries a **separate `guides`
  array**, `{ file, atSeconds, frameIdx }` per entry, sorted
  **chronologically** (not by `Image N` order — a different ordering,
  deliberately not the same array as `references`, which stays Image-N order
  because that's load-bearing for the prompt text). `frameIdx` is
  `round(atSeconds * 24)`, computed once by the app — this pack never does
  its own time math.
- Dropping the zip POSTs it to this pack's own route
  (`/prompt_enhancer/run_film`), which extracts it into
  `ComfyUI/input/prompt_enhancer_runs/<run-id>/` and hands the manifest back
  with every reference rewritten to its absolute staged path.
- The browser side reads your **currently loaded** workflow via ComfyUI's
  own `app.graphToPrompt()`, clones it once per clip, sets every `PE Clip
  Prompt`/`PE Clip Reference Image`/`PE Clip Guide Image` node by
  `class_type` (not by node title — titles are rename-sensitive and live in
  a different JSON than the one `/prompt` actually consumes), and submits
  each clone.

## Tests (no ComfyUI required)

```bash
python3 tests/test_staging.py     # zip → manifest → staged files, stdlib only
node tests/test_patch.mjs         # graph-patching logic, pure JS
```

Both are offline unit tests against synthetic fixtures. Neither exercises a
real ComfyUI queue/execution — there's no way to do that without ComfyUI
actually running, which this pack was written without access to. The first
real run against a live template workflow is the thing to watch closely.

## Director mode (MiniMax H3 Director node)

If the export ZIP contains `director/timeline.json` and the open workflow has a **MiniMax H3 Director** node, **Load Film** fills that node (timeline, subjects, voices, render window, size) and stops. Nothing is queued; edit the timeline in the Director, then press Run yourself. Voice samples are staged under `input/prompt_enhancer_runs/<run-id>/voices/`. If the workflow has no Director node, Load Film behaves as before (PEClip* templates).

## Voice and video nodes

- **PE Clip Voice (Audio)** (`PEClipAudio`) outputs one voice sample as `AUDIO` for `ref_audios.ref_audio_N`. Voice 1 of a clip goes to the PEClipAudio node with the lowest node id, voice 2 to the next (or pin it with the optional `index`: 0 = first voice, 1 = second). A clip with no voice there outputs nothing, so that slot isn't sent.
- **PE Clip Reference Video** (`PEClipVideo`) outputs a reference video as 24 fps `IMAGE` frames for `ref_videos.ref_video_N`. The export ZIP has no video; set `video_path` on the node (absolute, or a file in ComfyUI's `input/`). Empty = no reference video.

## LoRAs (`PEClipLora`)

A manifest clip may carry `loras: [{ file, strength }]` (set per LoRA in the Prompt Enhancer's LoRA library: "ComfyUI file" + "Strength"). Put one or more `PEClipLora` nodes in the model chain (model in → model out, e.g. between a fixed LoRA and the sampler). Load Film fills them per clip: LoRA 1 goes to the lowest node id (or the node whose `index` is 0), and so on. A slot the clip doesn't use passes the model through unchanged — no bypassing. `file` is relative to ComfyUI's `models/loras` (e.g. `MinimaxH3\foo.safetensors`). The review panel warns if a clip needs more LoRAs than there are `PEClipLora` nodes.

## Unload models after the film

The review panel has a **🧹 Unload ComfyUI models after the last clip** checkbox (remembered in `localStorage` as `pe-bridge-free-after`). When ticked, once every clip has finished the panel sends `POST /free {unload_models: true, free_memory: true}` to ComfyUI, which drops its loaded models and cached memory. It fires once for the whole film, not between clips, so models aren't reloaded for each clip. Best-effort: a failure only changes the status line. Only the Run flow uses it — the Director path queues nothing.

## Iterative films

The app's film mode sends 1-3 takes of one clip (`clips[].chain.index/from/seed`).
They are all queued at once, each saving its latent to
`output/h3_context_pe/<run>/t<k>/`. Keeping a take (`POST /prompt_enhancer/approve_take`,
`takes.py`) copies that latent to `h3_context_pe/film-<id>/scene-N/`, which the next
clip continues from and H3 Chain Upscale reads. Restart ComfyUI after updating.

Deleting a take or clip in the app (`POST /prompt_enhancer/delete_take`) removes that
take's video, preview copy and latent for good, and the scene copy of a kept take.
