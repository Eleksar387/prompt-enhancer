// Word-level difference between two prompts, for comparing film takes. Pure.

import { parseH3Sections } from './directorShots'

const words = (text) => String(text || '').trim().split(/\s+/).filter(Boolean)

// [{ type: 'same'|'del'|'add', text }] — "del" is only in `before`, "add" only in `after`.
export function wordDiff(before, after) {
  const a = words(before)
  const b = words(after)
  // len[i][j] = longest common subsequence of a[i..] and b[j..]
  const len = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      len[i][j] = a[i] === b[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1])
    }
  }
  // a change is collected whole, so it reads "old words, new words" rather than alternating
  const out = []
  let del = []
  let add = []
  let same = []
  const push = (type, list) => { if (list.length) out.push({ type, text: list.join(' ') }) }
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push('del', del); push('add', add); del = []; add = []
      same.push(a[i]); i++; j++
    } else {
      push('same', same); same = []
      if (j >= b.length || (i < a.length && len[i + 1][j] >= len[i][j + 1])) del.push(a[i++])
      else add.push(b[j++])
    }
  }
  push('same', same); push('del', del); push('add', add)
  return out
}

// Shortens long unchanged stretches so the changes are easy to find.
export function foldSame(parts, context = 8) {
  return parts.map((p, i) => {
    if (p.type !== 'same') return p
    const w = p.text.split(' ')
    const head = i === 0 ? 0 : context
    const tail = i === parts.length - 1 ? 0 : context
    if (w.length <= head + tail + 4) return p
    return { type: 'same', text: [...w.slice(0, head), '…', ...w.slice(w.length - tail)].join(' ') }
  })
}

const SECTIONS = [['definitions', 'Subjects'], ['detailed', 'Description'], ['soundscape', 'Soundscape'], ['music', 'Music']]

// The changed sections of an H3 prompt: [{ label, parts }]. Empty = same prompt.
// A change outside the known sections is shown on the whole text.
export function promptDiff(before, after) {
  if (words(before).join(' ') === words(after).join(' ')) return []
  const a = parseH3Sections(before)
  const b = parseH3Sections(after)
  const changed = SECTIONS
    .filter(([key]) => words(a[key]).join(' ') !== words(b[key]).join(' '))
    .map(([key, label]) => ({ label, parts: foldSame(wordDiff(a[key], b[key])) }))
  return changed.length ? changed : [{ label: 'Prompt', parts: foldSame(wordDiff(before, after)) }]
}
