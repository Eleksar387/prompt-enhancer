// Every file of a Scriptwriter export ZIP, as data. The panel zips, downloads or
// sends them. The clip resolvers (which references / voices / LoRAs a clip gets)
// come from the panel, so the manifest agrees with the prompt text.
import { loraManifestEntries } from '../../loras'
import { refModManifestEntries } from '../../refmods'
import { resolutionFields } from '../../comfy'
import { buildDirectorTimeline } from '../../directorExport'
import { clampChainSeconds } from '../../chainTiming'
import {
  refKey, refEntityName, linkTypeDef, roleLabel, preserveLabel, preserveMarker, aspectRes, aspectToken, FRAME_KEYS,
} from './shared'

const fileSafe = (s) => String(s || '').trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').slice(0, 60) || 'untitled'
const imgExt = (mt) => ((mt || 'image/jpeg').split('/')[1] || 'jpg').replace('jpeg', 'jpg')
const audioExt = (mt) => ((mt || 'audio/mpeg').split('/')[1] || 'mp3').replace('mpeg', 'mp3').replace('x-', '')

export function buildExportFiles({
  script, directorsCut, finalPrompts, framePrompts, refImages, voiceRefs, promptTarget, aspectRatio,
  chainOn, megapixels, loras, refMods, activeRefModIds, timestamp,
  clipHeader, clipRefsFor, voicesForShot, shotDialogues, voiceName, shotAnchors, loraIdsForShot,
  loraOverridesForShot,
}) {
  const files = []
  const zip = { file: (path, data, options) => files.push({ path, data, options }) }
  const isH3now = promptTarget === 'minimax_h3'
  const shots = directorsCut?.shots || []
  // `at` keeps each prompt paired with its own clip when an earlier one is empty.
  const done = finalPrompts.map((p, at) => ({ ...p, at })).filter(p => p.text)

  // Identifies this export run — same string the zip itself is named
  // after (computed once here so the two can never drift apart) — so a
  // rendered clip's own output filename (outputName below, fed into
  // patch.js's filename_prefix stamp) traces back to the exact ZIP that
  // produced its prompt, even after several re-exports of the same film.
  const runLabel = `${fileSafe(script?.title || 'scriptwriter')}-video-${isH3now ? 'minimax' : 'ltx'}-${timestamp}`

  // per-clip prompt files + combined markdown
  const pad = (n) => String(n).padStart(2, '0')
  const allMd = []
  done.forEach((p, i) => {
    const header = clipHeader(p, shots[p.at], clipRefsFor(p.at))
    zip.file(`prompts/clip-${pad(p.shotNumber || i + 1)}.txt`, `${header}\n\n${p.text}\n`)
    allMd.push(`## Clip ${p.shotNumber} — ${p.sceneTitle}\n\n${header}\n\n\`\`\`\n${p.text}\n\`\`\``)
  })
  zip.file('prompts.md', `# ${script?.title || 'Untitled'} — ${isH3now ? 'MiniMax H3' : 'LTX'} prompts\n\n${allMd.join('\n\n---\n\n')}\n`)

  // reference image pack. `refFileByKey` records the exact filename each
  // image was given here, keyed by refKey() — manifest.json (below) looks
  // filenames up through this map rather than recomputing the naming
  // logic, so it can never point at a file that doesn't actually exist.
  const refMd = ['# Reference images\n']
  const refFileByKey = new Map()
  ;(refImages || []).forEach((im, i) => {
    const name = refEntityName(im, script) || im.note || im.fileName || `ref-${i + 1}`
    const base = `${im.linkId ? im.linkId + '-' : ''}${fileSafe(name)}`
    const fname = `references/${base || 'ref-' + (i + 1)}.${imgExt(im.mediaType)}`
    if (im.base64) {
      zip.file(fname, im.base64, { base64: true })
      refFileByKey.set(refKey(im), fname)
    }
    refMd.push(`## ${name}${im.linkType ? ` — ${linkTypeDef(im.linkType)?.label || im.linkType}` : ''}`)
    refMd.push(`role: ${roleLabel(im.role || '—')} · preservation: ${preserveLabel(im.preserve || 'strong')}${im.generated ? ' · generated' : ''}`)
    refMd.push(`\n${im.caption?.trim() || '(not described)'}\n`)
  })
  if ((refImages || []).length) zip.file('references.md', refMd.join('\n'))

  // voice-reference pack, named by the character each sample belongs to.
  // `voiceFileById` is the same trick as refFileByKey above: the manifest
  // looks filenames up here rather than recomputing them, so it can never
  // point at a file that was skipped for having no bytes.
  const voiceFileById = new Map()
  ;(voiceRefs || []).forEach((v, i) => {
    if (!v.base64) return
    const who = voiceName(v.characterId) || 'any-speaker'
    const fname = `voices/${fileSafe(who)}-${i + 1}.${audioExt(v.mediaType)}`
    zip.file(fname, v.base64, { base64: true })
    voiceFileById.set(v.id, fname)
  })

  // manifest.json — the machine-readable index for automation (e.g. the
  // comfyui-prompt-enhancer-bridge node pack): per clip, its prompt file,
  // duration, and its reference images IN THE EXACT ORDER their "Image N"
  // labels appear inside that clip's prompt text (clipRefsFor(i) is the
  // same shotRefs() call buildH3ShotMessage used to generate that text,
  // against the same refImages array, so the order matches by construction).
  const manifest = {
    title: script?.title || 'Untitled',
    runLabel,
    target: promptTarget,
    aspectRatio: aspectToken(aspectRatio),
    ...(chainOn ? { joinFilm: true } : {}),
    clips: done.map((p, i) => {
      const shot = shots[p.at]
      const chain = chainOn ? p.chain : null
      // Keep refs/file lookups paired by index (not two independently
      // filtered arrays) so a reference with a caption but no saved file
      // (shouldn't happen, but don't let it silently shift every
      // subsequent "Image N" mapping if it ever does) drops cleanly
      // instead of desyncing the rest of the list.
      // Same clip, same resolution the prompt text was built from, so the
      // manifest never disagrees with what the prompt actually asked for.
      const vScene = script?.scenes?.find(s => String(s.id) === String(shot?.scene_id))
      const vv = (isH3now && shot) ? voicesForShot(shot, vScene, shotDialogues(shot, vScene)) : []
      const voices = vv
        .map(v => voiceFileById.get(v.id) ? { file: voiceFileById.get(v.id), speaker: v.speaker || '' } : null)
        .filter(Boolean)
      // Timeline anchors (Add Guide): additive `anchor` field on the
      // matching references[] entry — that array's order/meaning (Image
      // N numbering, matches the prompt text by construction) is
      // otherwise untouched. `guides` is a SEPARATE, chronologically
      // sorted view for the comfyui-prompt-enhancer-bridge's
      // PEClipGuideImage nodes, which need "1st guide in time, 2nd guide
      // in time, …", not "1st Image N, 2nd Image N, …".
      const references = (isH3now ? clipRefsFor(p.at) : [])
        .map(im => {
          const file = refFileByKey.get(refKey(im))
          if (!file) return null
          const authored = shot ? shotAnchors(shot).find(a => a.refKey === refKey(im))?.atSeconds : undefined
          const atSeconds = authored != null ? authored + (chain?.startSec || 0) : undefined
          const anchor = atSeconds != null ? { atSeconds, frameIdx: Math.round(atSeconds * 24) } : null
          return { file, role: im.role || '', preserve: im.preserve || '', ...(anchor ? { anchor } : {}) }
        })
        .filter(Boolean)
      const guides = references
        .filter(r => r.anchor)
        .map(r => ({ file: r.file, atSeconds: r.anchor.atSeconds, frameIdx: r.anchor.frameIdx }))
        .sort((a, b) => a.atSeconds - b.atSeconds)
      return {
        clipNumber: p.shotNumber || i + 1,
        sceneTitle: p.sceneTitle || '',
        // promptFile points at the human-readable .txt (header + text);
        // promptText is the raw generated text alone (no header) so a
        // consumer never has to parse clipHeader()'s prose back out.
        promptFile: `prompts/clip-${pad(p.shotNumber || i + 1)}.txt`,
        promptText: p.text || '',
        mode: (references.length || (isH3now && refModManifestEntries(refMods, activeRefModIds).length)) ? 'Ref2VA' : 'T2VA',
        durationSec: chain ? clampChainSeconds(shot?.duration) : (shot?.duration || (isH3now ? 7 : 4)),
        // The bridge generates `lengthFrames` and loads the previous latent only
        // when `continues`; context/drop are what the open workflow must be set to.
        ...(chain ? { chain: { continues: chain.continues, lengthFrames: chain.lengthFrames, contextFrames: chain.contextFrames, dropFrames: chain.dropFrames } } : {}),
        ...(isH3now ? resolutionFields(aspectRes(aspectRatio), megapixels) : {}),
        voices,
        loras: shot ? loraManifestEntries(loras, loraIdsForShot(shot), loraOverridesForShot(shot)) : [],
        refMods: (shot && isH3now) ? refModManifestEntries(refMods, activeRefModIds) : [],
        outputName: `${runLabel}-clip-${pad(p.shotNumber || i + 1)}`,
        references,
        guides,
      }
    }),
  }
  // Director timeline (MiniMax H3 Director node) — one timeline for the whole
  // film, loaded into the node by the bridge's Load Film without running it.
  if (isH3now && done.length) {
    const built = buildDirectorTimeline({
      script, directorsCut, refImages, voiceRefs,
      voiceFile: (v) => voiceFileById.get(v.id),
      entityName: (im) => refEntityName(im, script),
      preserveMarker,
      // only anchors for a reference actually attached to that clip (a stale one is inert)
      anchorsForShot: (shot) => {
        const attached = new Set(clipRefsFor(shots.indexOf(shot)).map(refKey))
        return shotAnchors(shot).filter(a => attached.has(a.refKey))
          .map(a => ({ im: (refImages || []).find(x => refKey(x) === a.refKey), atSeconds: a.atSeconds }))
          .filter(a => a.im)
      },
    })
    zip.file('director/timeline.json', JSON.stringify(built.timeline))
    const res = aspectRes(aspectRatio)
    manifest.director = {
      file: 'director/timeline.json', fps: built.fps, totalFrames: built.totalFrames,
      totalSeconds: built.totalSeconds, width: res.w, height: res.h, warnings: built.warnings,
    }
  }
  zip.file('manifest.json', JSON.stringify(manifest, null, 2))

  // LTX attached frame images
  ;(framePrompts || []).forEach((fp, si) => FRAME_KEYS.forEach(k => {
    const img = fp?.frames?.[k]?.image
    if (img?.b64) zip.file(`frames/shot-${pad((shots[si]?.shot_number) || si + 1)}-${k}.${imgExt(img.mediaType)}`, img.b64, { base64: true })
  }))

  // machine-readable + a human README
  zip.file('script.json', JSON.stringify(script, null, 2))
  if (directorsCut) zip.file('directors-cut.json', JSON.stringify(directorsCut, null, 2))
  zip.file('README.md', [
    `# ${script?.title || 'Untitled'}`,
    script?.logline ? `\n_${script.logline}_\n` : '',
    `- Output: ${isH3now ? 'MiniMax H3' : 'LTX-2.3'} · ${aspectToken(aspectRatio)}`,
    script?.look ? `- Look: ${script.look}` : '',
    script?.language ? `- Language: ${script.language}` : '',
    script?.soundscape ? `- Soundscape: ${script.soundscape}` : '',
    script?.music ? `- Music: ${script.music}` : '',
    manifest.director ? '- `director/timeline.json` — whole film as one MiniMax H3 Director timeline; drop the ZIP on ComfyUI (Load Film) to fill the Director node without running it' : '',
    `- ${done.length} clip${done.length === 1 ? '' : 's'}, ${(refImages || []).filter(im => im.base64).length} reference image${(refImages || []).filter(im => im.base64).length === 1 ? '' : 's'}`,
    (voiceRefs || []).filter(v => v.base64).length
      ? `- ${(voiceRefs || []).filter(v => v.base64).length} voice reference${(voiceRefs || []).filter(v => v.base64).length === 1 ? '' : 's'} in \`voices/\` — timbre only; each clip's header names the one to load`
      : '',
    `\n## Cast\n${(script?.characters || []).map(c => `- **${c.name}** — ${c.appearance || ''}${c.wardrobe ? ` · wardrobe: ${c.wardrobe}` : ''}`).join('\n')}`,
    `\n## Locations\n${(script?.locations || []).map(l => `- **${l.name}** — ${l.description || ''}`).join('\n')}`,
  ].filter(Boolean).join('\n'))

  return { files, manifest, runLabel }
}
