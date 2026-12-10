// Megapixels for the ComfyUI workflow's Resolution Selector node, with the size
// that node will produce for the picked aspect ratio.
import { btn } from '../utils'
import { DEFAULT_MEGAPIXELS, MEGAPIXEL_PRESETS, megapixelsValue, selectorSize } from '../comfy'

export default function MegapixelsPicker({ value, onChange, preset = null, compact = false }) {
  const mp = megapixelsValue(value)
  const size = preset ? selectorSize(preset, mp) : null
  return (
    <div style={{ marginBottom: compact ? 0 : 14, marginTop: compact ? 0 : 8 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: 'var(--pe-ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Megapixels</span>
        {!compact && MEGAPIXEL_PRESETS.map(p => (
          <button key={p} type="button" onClick={() => onChange(String(p))} style={btn(mp === p)}>{p}</button>
        ))}
        <input
          value={value ?? ''} onChange={e => onChange(e.target.value)}
          placeholder={String(DEFAULT_MEGAPIXELS)} aria-label="Megapixels" inputMode="decimal" spellCheck={false}
          title="Sent to the workflow's Resolution Selector node (0.1–16). Blank uses the default."
          style={{ width: 70, boxSizing: 'border-box', background: 'var(--pe-surface)', border: '1px solid var(--pe-line)', borderRadius: 7, padding: '6px 10px', color: 'var(--pe-ink)', fontSize: 13.5, outline: 'none' }}
        />
        {size && <span style={{ fontSize: 13, color: 'var(--pe-ink-3)' }}>→ {size.width}×{size.height}</span>}
      </div>
    </div>
  )
}
