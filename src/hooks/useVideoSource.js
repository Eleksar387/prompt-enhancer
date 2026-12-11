import { useEffect } from 'react'

// Let go of the file when the player goes away: ComfyUI cannot delete a video
// on Windows while it is still streaming it.
export function useVideoSource(ref, src) {
  useEffect(() => {
    const video = ref.current
    if (video.getAttribute('src') !== src) video.src = src
    return () => { video.removeAttribute('src'); video.load() }
  }, [ref, src])
}
