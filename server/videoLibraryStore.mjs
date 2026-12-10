import { join } from 'node:path'
import { readdirSync, readFileSync, existsSync, renameSync } from 'node:fs'
import { DIRS, atomicWrite } from './paths.mjs'
import { ingestEntry, stripEntry } from './ingest.mjs'
import { trashDir } from './store.mjs'

// ── video library ─────────────────────────────────────────────────────────
// Reference clips kept for reuse ("Reuse video"), same on-disk shape and blob
// machinery as the voice library. Items: { id, ts, fileName, mediaType, base64,
// duration, take, preserve, note }. Descriptions are NOT stored here: they live
// in the per-hash record (imageMetaStore.mjs), shared with history clips. So
// there is nothing to patch.

const index = new Map() // id → stored item

const itemFile = (id) => join(DIRS.videoLibrary, `${encodeURIComponent(id)}.json`)

export function loadVideoLibraryIndex() {
  index.clear()
  let files = []
  try { files = readdirSync(DIRS.videoLibrary).filter((f) => f.endsWith('.json')) } catch { return }
  for (const f of files) {
    try {
      const e = JSON.parse(readFileSync(join(DIRS.videoLibrary, f), 'utf8'))
      if (!e || !e.id) continue
      index.set(e.id, e)
    } catch (err) {
      console.error(`[videoLibraryStore] skipping unreadable item ${f}: ${err.message}`)
    }
  }
  console.log(`[videoLibraryStore] ${index.size} video library items loaded from ${DIRS.videoLibrary}`)
}

export function listVideoLibrary() {
  return [...index.values()].sort((a, b) => (b.ts || 0) - (a.ts || 0)).map(stripEntry)
}

export function putVideoLibrary(full) {
  if (!full || !full.id) throw new Error('video library item needs an id')
  const stored = ingestEntry(full)
  atomicWrite(itemFile(full.id), JSON.stringify(stored, null, 2))
  index.set(full.id, stored)
  return full.id
}

// Soft delete — the item file moves to trash/, the shared blob stays.
export function deleteVideoLibrary(id) {
  const src = itemFile(id)
  index.delete(id)
  if (existsSync(src)) {
    renameSync(src, join(trashDir(`video-library-${new Date().toISOString().replace(/[:.]/g, '-')}`), `${encodeURIComponent(id)}.json`))
  }
  return true
}
