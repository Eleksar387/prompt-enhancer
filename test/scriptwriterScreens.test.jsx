// Markup snapshots of every Scriptwriter screen, rendered from a saved-entry
// fixture. They pin the markup while the screens are split into their own files.
// Static rendering only: folded clip / prompt card bodies are not reached.

import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import ScriptwriterPanel from '../src/components/ScriptwriterPanel.jsx'

const PROMPT = [
  'integrated_multimodal_description: [Shot 1] Mara leans toward the radio.',
  'overall_soundscape: quiet room tone.',
  'non_diegetic_music: N/A',
].join('\n')

const shot = (n, extra = {}) => ({
  shot_number: n, scene_id: 's1', scene_title: 'The Message',
  shot_type: 'performance', characters: ['c1'], location_id: 'l1',
  camera_framing: 'medium shot', camera_movement: 'static', eyeline: 'toward the radio',
  primary_beat: `Beat ${n}`, visual_action: `Action ${n}`, dialogue: ['Mara: Hello?'],
  lighting_mood: 'warm', duration: 7, ...extra,
})

const base = {
  id: 'screens-entry', idea: 'A radio speaks back.', genre: 'drama', aspectRatio: 'land169', pacing: 'standard',
  story: 'Option one line.', storyOptions: ['Option one line.', 'Option two line.', 'Option three line.'],
  script: {
    title: 'Static', logline: 'A voice on the radio.', format_note: 'The backstory was left out.',
    look: 'Low-key', language: 'English', soundscape: 'room tone', music: 'none',
    characters: [{ id: 'c1', name: 'Mara', role_in_story: 'lead', appearance: 'dark hair', wardrobe: 'blazer', voice: 'low', lora: 'lc' }],
    locations: [{ id: 'l1', name: 'Living Room', description: 'dim room' }],
    scenes: [{ id: 's1', title: 'The Message', setting: 'INT. ROOM - NIGHT', location_id: 'l1', characters: ['c1'], description: 'Mara listens.', dialogues: ['Mara: Hello?'], emotional_turn: 'calm to afraid', sound_mood: 'static hiss' }],
  },
  directorsCut: { shots: [shot(1, { anchors: [{ refKey: 'h1', atSeconds: 1.5 }] }), shot(2)] },
  finalPrompts: [
    { shotNumber: 1, sceneTitle: 'The Message', h3Mode: 'Ref2VA', text: PROMPT, usage: { input_tokens: 10, output_tokens: 20 } },
    { shotNumber: 2, sceneTitle: 'The Message', text: PROMPT },
  ],
  framePrompts: [{ frames: { first: { target: 'flux', text: 'A still.', image: null } } }],
  refImages: [{ base64: 'AAAA', mediaType: 'image/jpeg', fileName: 'mara.jpg', note: '', caption: 'A woman.', linkType: 'character', linkId: 'c1', role: 'subject_identity', preserve: 'exact', hash: 'h1' }],
  voiceRefs: [{ base64: 'AAAA', mediaType: 'audio/mpeg', fileName: 'mara.mp3', characterId: 'c1' }],
}

const loras = [
  { id: 'lc', name: 'Mara face', trigger: 'mr4', kind: 'character', note: '' },
  { id: 'ls', name: 'Film grain', trigger: 'grain', kind: 'style', note: '' },
]

// Voice references get a fresh generated id on every mount.
const render = (initialState) => renderToStaticMarkup(
  <ScriptwriterPanel cfg={{ base: '', key: '' }} writerModel="test-model" initialState={initialState} loras={loras} />
).replace(/\d{13}-[a-z0-9]+/g, 'ID')

describe('ScriptwriterPanel screens', () => {
  it('input', () => {
    expect(render({ id: 'screens-input', phase: 'input' })).toMatchSnapshot()
  })
  for (const phase of ['story', 'script', 'directing', 'dircut', 'done']) {
    for (const promptTarget of ['minimax_h3', 'ltx']) {
      it(`${phase} (${promptTarget})`, () => {
        expect(render({ ...base, phase, promptTarget })).toMatchSnapshot()
      })
    }
  }
})
