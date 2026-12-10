// Slim dashed "insert a clip here" bar shown between / around clip cards.
export default function InsertBar({ idx, insertShot, shotBusy, promptBusy }) {
  return (
    <button onClick={() => insertShot(idx)}
      disabled={shotBusy !== null || promptBusy !== null}
      title="Insert a blank clip here — the AI writes a beat that bridges the neighbours"
      style={{
        width: '100%', border: '1px dashed var(--pe-accent-line)', background: 'transparent',
        color: 'var(--pe-accent-ink)', borderRadius: 8, padding: '5px 0', margin: '0 0 10px',
        fontSize: 12.5, cursor: (shotBusy !== null || promptBusy !== null) ? 'wait' : 'pointer',
      }}>
      + Insert clip{shotBusy !== null || promptBusy !== null ? '' : ' (AI writes it)'}
    </button>
  )
}
