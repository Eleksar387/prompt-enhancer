import { useEffect, useRef, useState } from 'react'
import { listFilms, putFilm, deleteFilm } from '../db'
import { fetchTakeResults, approveTake, joinVideos, previewVideo, deleteTake, comfyViewUrl, fetchComfyImageBlob } from '../comfy'
import { newFilm, addClip, removeLastClip, removeTake, canDeleteTake, canDeleteClip, chooseTake, updateClip, chosenVideos } from '../filmChain'
import { notifyDone } from '../notify'

const OPEN_KEY = 'prompt-enhancer-film'
const POLL_MS = 10000
// A film the sidecar refused to save is kept in the browser, so a reload cannot lose it.
const UNSAVED_KEY = 'prompt-enhancer-film-unsaved'
const keepUnsaved = (text) => { try { localStorage.setItem(UNSAVED_KEY, text) } catch { /* private window */ } }
const unsaved = () => { try { return JSON.parse(localStorage.getItem(UNSAVED_KEY)) } catch { return null } }
const forgetUnsaved = (id) => { try { if (unsaved()?.id === id) localStorage.removeItem(UNSAVED_KEY) } catch { /* private window */ } }

const remember = (id) => {
  try { id ? localStorage.setItem(OPEN_KEY, id) : localStorage.removeItem(OPEN_KEY) } catch { /* private window */ }
}
const remembered = () => { try { return localStorage.getItem(OPEN_KEY) } catch { return null } }

const blobBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1] || '')
  r.onerror = () => reject(new Error('The video could not be read.'))
  r.readAsDataURL(blob)
})

// The open iterative film: its state, persistence, take polling, take choice and
// the preview join. Writing and sending stay in App (they need the workspace).
// `describe(video)` → what the rendered clip shows (App's vision model).
export function useFilm({ comfyUrl, describe }) {
  const [film, setFilm] = useState(null)
  const [films, setFilms] = useState([])
  const [at, setAt] = useState(null)       // clip being worked on; null = the last one
  const [busy, setBusy] = useState('')     // 'choose' | 'seen' | 'join' | 'delete'
  const [error, setError] = useState('')
  const [joined, setJoined] = useState(null)
  const savedRef = useRef('')

  useEffect(() => {
    listFilms().catch(() => []).then((list) => {
      const kept = unsaved()
      const all = kept ? [kept, ...list.filter((f) => f.id !== kept.id)] : list
      setFilms(all)
      const open = all.find((f) => f.id === remembered())
      // an unsaved copy leaves savedRef empty, so it is saved again right away
      if (open) { savedRef.current = open === kept ? '' : JSON.stringify(open); setFilm(open) }
    })
  }, [])

  // Every change is saved; an untouched new film is not (nothing in it yet). A film
  // saved before is saved even when emptied, or deleted takes would come back.
  useEffect(() => {
    if (!film) return undefined
    const text = JSON.stringify(film)
    const worthSaving = film.clips.some((c) => c.takes.length) || films.some((f) => f.id === film.id)
    if (text === savedRef.current || !worthSaving) return undefined
    const timer = setTimeout(() => {
      savedRef.current = text
      setFilms((list) => [film, ...list.filter((f) => f.id !== film.id)])
      putFilm(film).then(() => forgetUnsaved(film.id)).catch((e) => {
        savedRef.current = ''
        keepUnsaved(text)
        setError(`Film not saved (${e.message}). It is kept in this browser; restart \`npm run dev\`.`)
      })
    }, 400)
    return () => clearTimeout(timer)
  }, [film])

  const index = film ? Math.min(at ?? film.clips.length - 1, film.clips.length - 1) : 0
  const pending = film ? film.clips.flatMap((c) => c.takes).filter((t) => !t.video && !t.error).map((t) => t.outputName) : []
  const pendingKey = pending.join(',')

  const collect = async () => {
    if (!pendingKey) return
    const results = await fetchTakeResults(comfyUrl, pendingKey.split(','))
    if (!Object.keys(results).length) return
    // without a preview (older bridge) the original is shown, if the browser can play it
    await Promise.all(Object.values(results).filter((r) => r.video).map(async (r) => {
      r.preview = await previewVideo(comfyUrl, r.video).catch(() => null)
    }))
    setFilm((f) => f && ({
      ...f,
      clips: f.clips.map((c) => ({ ...c, takes: c.takes.map((t) => (results[t.outputName] ? { ...t, ...results[t.outputName] } : t)) })),
    }))
    if (Object.keys(results).length === pendingKey.split(',').length) notifyDone('Takes rendered', 'Pick the one to keep.')
  }

  useEffect(() => {
    if (!pendingKey) return undefined
    const run = () => collect().catch(() => {}) // ComfyUI busy or closed: try again later
    run()
    const timer = setInterval(run, POLL_MS)
    return () => clearInterval(timer)
  }, [pendingKey, comfyUrl])

  const reset = () => { setAt(null); setError(''); setJoined(null) }
  const show = (f) => { reset(); setFilm(f); remember(f?.id) }

  const look = async (i, take) => {
    setBusy('seen')
    try {
      const blob = await fetchComfyImageBlob(comfyViewUrl(comfyUrl, take.preview || take.video))
      const seen = await describe({ base64: await blobBase64(blob), mediaType: 'video/mp4' })
      setFilm((f) => (f && f.clips[i]?.chosen === take.id ? updateClip(f, i, { seen }) : f))
    } catch (e) {
      setError(`Could not describe the clip (${e.message}). The next prompt is written from the previous prompt alone.`)
    } finally {
      setBusy('')
    }
  }

  const choose = async (i, takeId) => {
    const clip = film.clips[i]
    const take = clip.takes.find((t) => t.id === takeId)
    setError(''); setJoined(null); setBusy('choose')
    try {
      if (!take.latent) throw new Error('This take saved no latent, so nothing can continue from it.')
      await approveTake(comfyUrl, { latent: take.latent, film: film.id, scene: clip.scene, index: clip.pos })
    } catch (e) {
      setBusy(''); setError(e.message); return
    }
    setFilm((f) => chooseTake(f, i, takeId))
    await look(i, take)
  }

  // Files first, then the film: a take ComfyUI could not delete stays listed.
  const eraseTake = async (i, take) => {
    const clip = film.clips[i]
    if (take.video || take.latent) {
      const slot = clip.chosen === take.id ? { scene: clip.scene, index: clip.pos } : null
      await deleteTake(comfyUrl, { film: film.id, take: take.id, video: take.video, latent: take.latent, slot })
    }
    setFilm((f) => (f?.id === film.id ? removeTake(f, i, take.id) : f))
  }

  const erasing = async (work) => {
    setError(''); setJoined(null); setBusy('delete')
    try {
      await work()
    } catch (e) {
      setError(`Not deleted: ${e.message}`)
    } finally {
      setBusy('')
    }
  }

  const removeOneTake = (i, takeId) => {
    if (!canDeleteTake(film, i, takeId)) return undefined
    return erasing(() => eraseTake(i, film.clips[i].takes.find((t) => t.id === takeId)))
  }

  const removeClip = () => {
    if (!canDeleteClip(film)) return undefined
    const i = film.clips.length - 1
    return erasing(async () => {
      for (const take of film.clips[i].takes) await eraseTake(i, take)
      setAt(null)
      setFilm((f) => (f?.id === film.id ? removeLastClip(f) : f))
    })
  }

  const join = async () => {
    setError(''); setBusy('join')
    try {
      setJoined(await joinVideos(comfyUrl, film.title || `film-${film.id}`, chosenVideos(film)))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  return {
    film, films, index, busy, error, joined,
    setFilm, setError,
    start: (id) => show(newFilm(id)),
    close: () => show(null),
    open: (id) => { const f = films.find((x) => x.id === id); if (f) { savedRef.current = JSON.stringify(f); show(f) } },
    remove: (id) => {
      forgetUnsaved(id)
      deleteFilm(id).catch((e) => setError(e.message))
      setFilms((list) => list.filter((f) => f.id !== id))
      show(null)
    },
    remember,
    select: (i) => { setAt(i); setError('') },
    next: (continues) => { reset(); setFilm((f) => addClip(f, { continues })) },
    deleteTake: removeOneTake,
    deleteClip: removeClip,
    patchClip: (i, patch) => setFilm((f) => updateClip(f, i, patch)),
    patchFilm: (patch) => setFilm((f) => ({ ...f, ...patch })),
    choose,
    // only for a take with no video (never started, or failed) — nothing rendered is lost
    dropTake: (i, takeId) => setFilm((f) => updateClip(f, i, { takes: f.clips[i].takes.filter((t) => t.id !== takeId || t.video) })),
    lookAgain: (i) => look(i, film.clips[i].takes.find((t) => t.id === film.clips[i].chosen)),
    collect: () => collect().catch((e) => setError(e.message)),
    join,
  }
}
