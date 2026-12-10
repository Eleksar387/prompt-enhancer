// Admin mode (the header's "⚙ Admin" switch, App.jsx): renders right under
// the button that would otherwise have sent straight to the AI, not up at
// the top of the screen — the point is to review the message you're about
// to send without losing your place in the workflow.
export default function AdminReview({ label, review, setReview, send }) {
  if (!review) return null
  return (

    <div style={{ marginTop: 10, padding: '14px 16px', background: 'var(--pe-accent-bg)', border: '1px solid var(--pe-accent-line)', borderRadius: 10 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--pe-accent-ink)', marginBottom: 10 }}>
        ⚙ Admin — review before {label} sends
      </div>
      <label className="label-field">System prompt</label>
      <textarea value={review.system} onChange={e => setReview(r => ({ ...r, system: e.target.value }))}
        rows={8} spellCheck={false}
        className="field field-mono" style={{ marginBottom: 10 }} />
      <label className="label-field">User message</label>
      <textarea value={review.user} onChange={e => setReview(r => ({ ...r, user: e.target.value }))}
        rows={10} spellCheck={false}
        className="field field-mono" style={{ marginBottom: 10 }} />
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={() => { const r = review; setReview(null); send(r) }}
          className="btn btn-sm btn-accent">✦ Send to AI</button>
        <button onClick={() => setReview(null)} className="btn btn-sm">Cancel</button>
      </div>
    </div>
  )
}
