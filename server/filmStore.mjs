import { join } from 'node:path'
import { readdirSync, readFileSync, existsSync, renameSync } from 'node:fs'
import { DIRS, atomicWrite } from './paths.mjs'
import { trashDir } from './store.mjs'

// ── films ─────────────────────────────────────────────────────────────────
// Iterative films (src/filmChain.js): one JSON file per film, text only — the
// videos and latents live in ComfyUI's output folder.

const index = new Map() // id → film

const filmFile = (id) => join(DIRS.films, `${encodeURIComponent(id)}.json`)

export function loadFilmIndex() {
  index.clear()
  let files = []
  try { files = readdirSync(DIRS.films).filter((f) => f.endsWith('.json')) } catch { return }
  for (const f of files) {
    try {
      const e = JSON.parse(readFileSync(join(DIRS.films, f), 'utf8'))
      if (e && e.id) index.set(e.id, e)
    } catch (err) {
      console.error(`[filmStore] skipping unreadable film ${f}: ${err.message}`)
    }
  }
}

export function listFilms() {
  return [...index.values()].sort((a, b) => (b.ts || 0) - (a.ts || 0))
}

export function putFilm(film) {
  if (!film || !film.id) throw new Error('film needs an id')
  atomicWrite(filmFile(film.id), JSON.stringify(film, null, 2))
  index.set(film.id, film)
  return film.id
}

// Soft delete — the file moves to trash/.
export function deleteFilm(id) {
  const src = filmFile(id)
  index.delete(id)
  if (existsSync(src)) {
    renameSync(src, join(trashDir(`film-${new Date().toISOString().replace(/[:.]/g, '-')}`), `${encodeURIComponent(id)}.json`))
  }
  return true
}
