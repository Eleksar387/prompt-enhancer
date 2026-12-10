import MegapixelsPicker from '../MegapixelsPicker'
import PromptCard from './PromptCard'
import { PROMPT_TARGET_LABEL } from './shared'

// Phases 'prompting' / 'done': the finished clip prompts and their export actions.
export default function PromptsScreen({ view, card, screen }) {
  const { phase } = view
  const {
    promptTarget, finalPrompts, setExpandedPrompts, copyAll, copiedAll, comfyCfg, setComfyCfg,
    exportBundle, exporting, filmSend, navigateTo, navBusy, reset,
  } = screen
  return (
    <div style={{ marginTop: 28 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <label className="label-caps-inline">{PROMPT_TARGET_LABEL[promptTarget] || 'Video'} Prompts</label>
        <div style={{ display: 'flex', gap: 8 }}>
          {finalPrompts.length > 1 && (
            <>
              <button onClick={() => setExpandedPrompts(new Set(finalPrompts.map((_, i) => i)))} className="btn btn-sm">Expand all</button>
              <button onClick={() => setExpandedPrompts(new Set())} className="btn btn-sm">Collapse all</button>
            </>
          )}
          {phase === 'done' && (
            <>
              <button onClick={copyAll}
                style={{ padding: '5px 14px', borderRadius: 6, border: '1px solid var(--pe-line)', background: copiedAll ? 'var(--pe-ok-bg)' : 'var(--pe-surface)', color: copiedAll ? 'var(--pe-ok)' : 'var(--pe-ink-3)', fontSize: 13, cursor: 'pointer' }}>
                {copiedAll ? '✓ Copied all' : 'Copy all'}
              </button>
              {promptTarget === 'minimax_h3' && (
                <MegapixelsPicker value={comfyCfg.megapixels} onChange={v => setComfyCfg({ ...comfyCfg, megapixels: v })} compact />
              )}
              <button onClick={() => exportBundle()} disabled={exporting}
                style={{ padding: '5px 14px', borderRadius: 6, border: '1px solid var(--pe-accent-line)', background: 'var(--pe-accent-bg)', color: 'var(--pe-accent-ink)', fontSize: 13, fontWeight: 600, cursor: exporting ? 'wait' : 'pointer' }}>
                {exporting ? 'Zipping…' : '⬇ Export ZIP'}
              </button>
              <button onClick={() => exportBundle({ send: true })} disabled={exporting}
                title={filmSend.state === 'error' ? filmSend.error : 'Sends all clips to your open ComfyUI tab, which fills the loaded workflow and queues them.'}
                style={{ padding: '5px 14px', borderRadius: 6, border: '1px solid var(--pe-accent-line)', background: 'var(--pe-surface)', color: filmSend.state === 'error' ? 'var(--pe-danger)' : 'var(--pe-accent-ink)', fontSize: 13, fontWeight: 600, cursor: exporting ? 'wait' : 'pointer' }}>
                {filmSend.state === 'sending' ? 'Sending…' : filmSend.state === 'done' ? '✓ Sent to ComfyUI' : filmSend.state === 'error' ? '✕ Failed' : '→ ComfyUI (all clips)'}
              </button>
            </>
          )}
        </div>
      </div>
      {filmSend.state === 'error' && (
        <div style={{ fontSize: 13, color: 'var(--pe-danger)', textAlign: 'right', marginBottom: 12 }}>→ ComfyUI: {filmSend.error}</div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {finalPrompts.map((p, i) => (
          <PromptCard key={i} p={p} i={i} view={view} card={card} />
        ))}
      </div>
      {phase === 'done' && (
        <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
          <button onClick={() => navigateTo('script')} disabled={navBusy()} className="btn btn-lg">← Back to Script</button>
          <button onClick={() => navigateTo('dircut')} disabled={navBusy()} className="btn btn-lg">← Back to Director's Cut</button>
          <button onClick={reset} className="btn btn-lg" style={{ padding: '8px 18px' }}>← Start over</button>
        </div>
      )}
    </div>
  )
}
