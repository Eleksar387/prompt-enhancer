// The Scriptwriter, loaded the first time it is opened: it is by far the biggest
// component and most sessions never need it. Takes the same props as
// ScriptwriterPanel. The panel fills grid columns 2 and 3, so the loading and
// failure notes name their column too.
import { Component, Suspense, lazy } from 'react'

const ScriptwriterPanel = lazy(() => import('./ScriptwriterPanel'))

const Note = ({ children }) => <div className="empty-note" style={{ gridColumn: '2' }}>{children}</div>

class LoadBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  // A queued Full Auto job waits for the panel to report back; without this it
  // would wait forever when the panel never arrives.
  componentDidCatch(error) {
    const { autoJob, onAutoJobDone } = this.props
    if (autoJob) onAutoJobDone?.({ ok: false, error: error.message })
  }

  render() {
    const { error } = this.state
    if (error) return <Note>The Scriptwriter could not run: {error.message}. Reload the page to try again.</Note>
    return this.props.children
  }
}

export default function LazyScriptwriter(props) {
  return (
    <LoadBoundary autoJob={props.autoJob} onAutoJobDone={props.onAutoJobDone}>
      <Suspense fallback={<Note>Loading the Scriptwriter…</Note>}>
        <ScriptwriterPanel {...props} />
      </Suspense>
    </LoadBoundary>
  )
}
