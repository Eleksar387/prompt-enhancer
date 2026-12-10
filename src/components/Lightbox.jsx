import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// A full-size view of one image or video over the page. A video is shown at its
// own pixel size and only shrunk when the window is too small for it.
// The test id is what Modal looks for to leave Escape to the lightbox.
export default function Lightbox({ src, alt, video = false, caption, onClose }) {
  const [size, setSize] = useState('')
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const media = { maxWidth: '92vw', maxHeight: '88vh', objectFit: 'contain', borderRadius: 6 }
  const keep = (e) => e.stopPropagation()
  return createPortal(
    <div
      role="dialog" aria-label={video ? 'Full-size video' : 'Full-size image'} data-testid="image-lightbox"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.85)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16, fontFamily: 'var(--pe-font)' }}
    >
      <button
        onClick={onClose} aria-label="Close"
        style={{ position: 'absolute', top: 12, right: 16, fontSize: 22, color: '#fff', background: 'none', border: 'none', cursor: 'pointer' }}
      >✕</button>
      {video
        ? <video src={src} controls autoPlay loop onClick={keep} style={media}
            onLoadedMetadata={(e) => setSize(`${e.currentTarget.videoWidth}×${e.currentTarget.videoHeight}`)} />
        : <img src={src} alt={alt} onClick={keep} style={media} />}
      <div style={{ color: '#ddd', fontSize: 13 }} onClick={keep}>
        {[caption, size].filter(Boolean).join(' · ')}
      </div>
    </div>,
    document.body,
  )
}
