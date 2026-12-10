// Hands work off to a locally-running ComfyUI instance:
//
//  - `uploadImage` copies the app's currently-loaded input image(s) into
//    ComfyUI's input/ folder via its own /upload/image endpoint, so they're
//    already there ready to pick from a LoadImage node's dropdown.
//  - `sendFilm` posts an export ZIP to the Prompt Enhancer Bridge custom node
//    pack, which fills the open workflow and queues it.

import { makeLocalStore } from './localStore'
import { aspectParts } from './constants'

export const COMFY_CFG_KEY = 'prompt-enhancer-comfy-config'
// `megapixels`: '' means DEFAULT_MEGAPIXELS.
export const DEFAULT_COMFY_CFG = { url: 'http://127.0.0.1:8188', megapixels: '' }

const comfyStore = makeLocalStore(COMFY_CFG_KEY, { defaults: DEFAULT_COMFY_CFG })
export const loadComfyCfg = comfyStore.load
export const saveComfyCfg = comfyStore.save

// Small by default: renders are first of all evaluation runs.
export const DEFAULT_MEGAPIXELS = 0.25
export const MEGAPIXEL_PRESETS = [0.25, 0.4, 0.56, 1]

// The typed value ('0,4' too) within the node's 0.1–16 range, else the default.
export function megapixelsValue(raw) {
  const mp = Number(String(raw ?? '').replace(',', '.'))
  return mp > 0 ? Math.min(16, Math.max(0.1, mp)) : DEFAULT_MEGAPIXELS
}

// Same arithmetic as ComfyUI's ResolutionSelector. `multiple` is the node's own
// setting, which stays the workflow's; 32 is what the H3 chain workflow uses.
export function selectorSize(preset, megapixels, multiple = 32) {
  const [w, h] = aspectParts(preset).token.split(':').map(Number)
  const scale = Math.sqrt(megapixels * 1024 * 1024 / (w * h))
  return { width: Math.round(w * scale / multiple) * multiple, height: Math.round(h * scale / multiple) * multiple }
}

// The manifest's per-clip resolution fields, read by the bridge pack. `preset` is
// a MINIMAX_H3_RESOLUTIONS entry, or null when an input image sets the ratio.
export function resolutionFields(preset, megapixels) {
  return {
    ...(preset ? { aspectRatio: aspectParts(preset).token } : {}),
    megapixels: megapixelsValue(megapixels),
  }
}

export async function uploadImage(base64, fileName, mediaType, comfyUrl) {
  const base = (comfyUrl || '').replace(/\/+$/, '')
  const byteChars = atob(base64)
  const bytes = new Uint8Array(byteChars.length)
  for (let i = 0; i < byteChars.length; i++) bytes[i] = byteChars.charCodeAt(i)
  const blob = new Blob([bytes], { type: mediaType || 'image/jpeg' })

  const form = new FormData()
  form.append('image', blob, fileName)
  form.append('overwrite', 'true')

  let res
  try {
    res = await fetch(`${base}/upload/image`, { method: 'POST', body: form })
  } catch (e) {
    throw new Error(`Network error reaching ComfyUI at ${base}. Is it running, and started with --enable-cors-header? (${e.message})`)
  }
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try { const j = await res.json(); msg = j.error?.message || j.error || msg } catch {}
    throw new Error(`ComfyUI upload failed: ${msg}`)
  }
  const data = await res.json()
  // `name` is the filename ComfyUI assigned in its input/ folder. ComfyUI may
  // also return a non-empty `subfolder` for some upload configurations — not
  // handled here (flat input/ uploads are the default and common case).
  return data.name
}

// Sends a whole export ZIP to the bridge pack, which hands it to the open ComfyUI
// tab; that tab fills its loaded workflow and queues it.
export async function sendFilm(zipBlob, comfyUrl) {
  const base = (comfyUrl || '').replace(/\/+$/, '')
  let res
  try {
    res = await fetch(`${base}/prompt_enhancer/run_film?send=1`, {
      method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: zipBlob,
    })
  } catch (e) {
    throw new Error(`Network error reaching ComfyUI at ${base}. Is it running, and started with --enable-cors-header? (${e.message})`)
  }
  if (res.status === 403) throw new Error('ComfyUI refused the request — start it with --enable-cors-header.')
  if (res.status === 404 || res.status === 405) throw new Error('ComfyUI has no Prompt Enhancer Bridge route — install the comfyui-prompt-enhancer-bridge pack and restart ComfyUI.')
  if (res.status === 413) throw new Error('Too large for ComfyUI’s upload limit (--max-upload-size).')
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `ComfyUI send failed: HTTP ${res.status}`)
  if (!data.delivered) throw new Error('The installed bridge pack is too old to receive a film — update it and restart ComfyUI.')
  return data
}

// --- reading generated images back out of ComfyUI ---------------------------
//
// ComfyUI has no notion of "the image for shot 3, first frame" — the user renders
// a copied prompt themselves, and these helpers let the user pick
// the result out of ComfyUI's own recent-output history and attach it by hand.

// Build a /view URL for one output-image descriptor from a /history entry.
export function comfyViewUrl(comfyUrl, { filename, subfolder = '', type = 'output' }) {
  const base = (comfyUrl || '').replace(/\/+$/, '')
  const qs = new URLSearchParams({ filename, subfolder: subfolder || '', type: type || 'output' })
  return `${base}/view?${qs.toString()}`
}

// GET /history → a newest-first flat list of the images each run produced:
//   [{ filename, subfolder, type, promptId, nodeId, ts, viewUrl }]
// `type` is 'output' (SaveImage) or 'temp' (PreviewImage — purged on restart).
// Runs that errored are skipped unless `onlySuccess` is false.
export async function fetchComfyOutputs(comfyUrl, { max = 24, onlySuccess = true } = {}) {
  const base = (comfyUrl || '').replace(/\/+$/, '')
  let res
  try {
    res = await fetch(`${base}/history?max_items=${max}`)
  } catch (e) {
    throw new Error(`Network error reaching ComfyUI at ${base}. Is it running, and started with --enable-cors-header? (${e.message})`)
  }
  if (!res.ok) throw new Error(`ComfyUI history fetch failed: HTTP ${res.status}`)
  const hist = await res.json()

  // /history returns runs in execution order (oldest first). Prefer the real
  // timestamp off status.messages when present, fall back to position.
  const rows = Object.entries(hist).map(([promptId, run], idx) => {
    let ts = idx
    for (const m of run?.status?.messages || []) {
      if (Array.isArray(m) && m[1] && typeof m[1].timestamp === 'number') ts = m[1].timestamp
    }
    return { promptId, run, ts }
  })
  rows.sort((a, b) => b.ts - a.ts)

  const out = []
  for (const { promptId, run, ts } of rows) {
    if (onlySuccess && run?.status?.status_str && run.status.status_str !== 'success') continue
    for (const [nodeId, node] of Object.entries(run?.outputs || {})) {
      for (const img of node?.images || []) {
        if (img.type !== 'output' && img.type !== 'temp') continue
        out.push({
          filename: img.filename, subfolder: img.subfolder || '', type: img.type,
          promptId, nodeId, ts, viewUrl: comfyViewUrl(base, img),
        })
      }
    }
  }
  return out.slice(0, max)
}

// Fetch one output image as a Blob so the caller can re-encode it. Needs
// --enable-cors-header (a bare <img src> for previews does not).
export async function fetchComfyImageBlob(viewUrl) {
  let res
  try {
    res = await fetch(viewUrl)
  } catch (e) {
    throw new Error(`Network error fetching the image from ComfyUI (${e.message}). Started with --enable-cors-header?`)
  }
  if (res.status === 404) throw new Error('ComfyUI returned 404 for that image — it may have been cleared. Refresh the list.')
  if (!res.ok) throw new Error(`ComfyUI image fetch failed: HTTP ${res.status}`)
  return res.blob()
}

// --- iterative films (src/filmChain.js) --------------------------------------

// → { [outputName]: { video, latent, error } } for the takes ComfyUI has finished.
// A take is recognised by its video's filename (or, if it failed, by the save
// node's filename_prefix in the queued prompt).
export async function fetchTakeResults(comfyUrl, outputNames) {
  const base = (comfyUrl || '').replace(/\/+$/, '')
  let res
  try {
    res = await fetch(`${base}/history?max_items=200`)
  } catch (e) {
    throw new Error(`Network error reaching ComfyUI at ${base}. (${e.message})`)
  }
  if (!res.ok) throw new Error(`ComfyUI history fetch failed: HTTP ${res.status}`)
  const out = {}
  for (const run of Object.values(await res.json())) {
    const prefixes = Object.values(run?.prompt?.[2] || {}).map((n) => String(n?.inputs?.filename_prefix || ''))
    const name = outputNames.find((n) => prefixes.some((p) => p.endsWith(n)))
    if (!name) continue
    const files = Object.values(run.outputs || {})
    const video = files.flatMap((o) => [...(o.images || []), ...(o.videos || []), ...(o.gifs || [])])
      .find((f) => f.type === 'output' && f.filename?.startsWith(name) && /\.(mp4|webm|mkv|mov)$/i.test(f.filename))
    const latent = files.flatMap((o) => o.latents || [])[0]
    const failed = run.status?.status_str === 'error'
    if (video && !failed) {
      out[name] = {
        video: { filename: video.filename, subfolder: video.subfolder || '' },
        latent: latent ? { filename: latent.filename, subfolder: latent.subfolder || '' } : null,
        error: '',
      }
    } else {
      const err = (run.status?.messages || []).find((m) => m[0] === 'execution_error')?.[1]?.exception_message
      out[name] = { video: null, latent: null, error: String(err || (failed ? 'The render failed in ComfyUI.' : 'No video was saved.')).trim() }
    }
  }
  return out
}

async function postBridge(comfyUrl, route, body) {
  const base = (comfyUrl || '').replace(/\/+$/, '')
  let res
  try {
    res = await fetch(`${base}/prompt_enhancer/${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
  } catch (e) {
    // an unknown route lands here too: ComfyUI's 405 carries no CORS header
    throw new Error(`Could not reach the Prompt Enhancer Bridge at ${base}. If ComfyUI is running, restart it: it was probably started before the bridge pack was updated. (${e.message})`)
  }
  if (res.status === 404 || res.status === 405) throw new Error('ComfyUI has no such Bridge route — update the bridge pack and restart ComfyUI.')
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}

// Copies a chosen take's latent into the film's scene folder.
export const approveTake = (comfyUrl, { latent, film, scene, index }) =>
  postBridge(comfyUrl, 'approve_take', { latent, film, scene, index })

// A browser-playable copy of a take (the chain workflow saves 4:4:4 H.264).
export const previewVideo = (comfyUrl, file) => postBridge(comfyUrl, 'preview_clip', { file })

// Permanently deletes one take's video, preview and latent (and, with `slot`, the
// copy the film chain continues from).
export const deleteTake = (comfyUrl, { film, take, video, latent, slot }) =>
  postBridge(comfyUrl, 'delete_take', { film, take, video, latent, slot })

// Joins finished videos into a new one (never overwrites).
export const joinVideos = (comfyUrl, title, files) => postBridge(comfyUrl, 'join_film', { title, files })

// --- discovering lora files -------------------------------------------------
//
// ComfyUI has no dedicated "list loras" endpoint; the standard way to get the
// list is to read it off a lora-loader node's COMBO input via /object_info.
// Tries LoraLoader first, then LoraLoaderModelOnly (a stripped/custom install
// may keep only one, or neither).

const LORA_LOADER_CLASSES = ['LoraLoader', 'LoraLoaderModelOnly']

// COMBO inputs can be reported as either `[[...files], {...}]` (legacy) or
// `['COMBO', { options: [...] }]` (newer schema) — accept both.
function comboOptions(spec) {
  if (!Array.isArray(spec)) return null
  if (Array.isArray(spec[0])) return spec[0]
  if (spec[0] === 'COMBO' && Array.isArray(spec[1]?.options)) return spec[1].options
  return null
}

// Every lora filename ComfyUI reports under models/loras, relative paths with
// whatever separator the ComfyUI host OS uses (e.g. Windows:
// `MinimaxH3\foo.safetensors`). `[]` means ComfyUI has the node but no files;
// throws only when neither node class is present or the network fails.
export async function fetchComfyLoraFiles(comfyUrl) {
  const base = (comfyUrl || '').replace(/\/+$/, '')
  let lastDetail = 'no lora_name input found'
  for (const cls of LORA_LOADER_CLASSES) {
    let res
    try {
      res = await fetch(`${base}/object_info/${cls}`)
    } catch (e) {
      throw new Error(`Network error reaching ComfyUI at ${base}. Is it running, and started with --enable-cors-header? (${e.message})`)
    }
    if (!res.ok) { lastDetail = `HTTP ${res.status}`; continue }
    let data
    try { data = await res.json() } catch { lastDetail = 'bad JSON from /object_info'; continue }
    const names = comboOptions(data?.[cls]?.input?.required?.lora_name)
    if (names) return names
  }
  throw new Error(`ComfyUI has neither a LoraLoader nor a LoraLoaderModelOnly node — is this a stripped/custom install missing the stock lora loader nodes? (${lastDetail})`)
}

// --- discovering RefMod files ------------------------------------------------
//
// RefMods are loaded by a single custom node, MiniMaxH3RefModsLoader (from the
// ComfyUI-MiniMaxH3Mod pack) — no fallback class exists. Its mod_1..mod_8 COMBO
// inputs all share one options list, read here off mod_1; the list is prefixed
// with a "(none)" sentinel that must be filtered out before it reaches the UI.

const REF_MOD_NONE = '(none)'

export async function fetchComfyRefModFiles(comfyUrl) {
  const base = (comfyUrl || '').replace(/\/+$/, '')
  let res
  try {
    res = await fetch(`${base}/object_info/MiniMaxH3RefModsLoader`)
  } catch (e) {
    throw new Error(`Network error reaching ComfyUI at ${base}. Is it running, and started with --enable-cors-header? (${e.message})`)
  }
  if (!res.ok) throw new Error(`ComfyUI RefMod lookup failed: HTTP ${res.status}`)
  let data
  try { data = await res.json() } catch { throw new Error('ComfyUI returned bad JSON for /object_info/MiniMaxH3RefModsLoader') }
  const names = comboOptions(data?.MiniMaxH3RefModsLoader?.input?.required?.mod_1)
  if (!names) {
    throw new Error('ComfyUI has no MiniMaxH3RefModsLoader node — is the MiniMax H3 RefMod custom node pack (ComfyUI-MiniMaxH3Mod) installed, and ComfyUI restarted since?')
  }
  return names.filter(n => n !== REF_MOD_NONE)
}
