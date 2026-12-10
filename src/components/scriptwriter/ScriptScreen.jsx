import { SPOKEN_LANGUAGES, MINIMAX_H3_RESOLUTIONS, aspectParts } from '../../constants'
import { btn } from '../../utils'
import { CHAIN_MAX_SECONDS } from '../../chainTiming'
import MegapixelsPicker from '../MegapixelsPicker'
import LoraPanel from '../LoraPanel'
import AdminReview from './AdminReview'
import PortraitBlock from './PortraitBlock'
import { PROMPT_TARGETS, PROMPT_TARGET_LABEL, PACING_OPTIONS, aspectRes } from './shared'

// Phase 'script' / 'directing': the editable script with its cast and location bible.
export default function ScriptScreen({
  refModPanel,
  portrait,
  view: {
    phase, script, idea, initialState, autoJob, directorsCut, finalPrompts, isLoading, isH3, sceneBusy,
  },
  settings: {
    promptTarget, setPromptTarget, aspectRatio, setAspectRatio, pacing, setPacing, chained, setChained,
    chainOn, setSpokenLangId, comfyCfg, setComfyCfg,
  },
  lora: {
    loras, activeLoraIds, toggleLora, onSaveLoras, loraStrengths, setLoraStrength, loraById,
  },
  edit: {
    updateFilmField, dismissFormatNote, updateCharacter, addCharacter, removeCharacter, updateLocation,
    addLocation, removeLocation, updateScene, toggleSceneCharacter, updateDialogue, addDialogue,
    removeDialogue, regenerateScene,
  },
  actions: {
    runPhase2, sendPhase2, reviewPhase2, setReviewPhase2, navigateTo, navBusy,
  },
}) {
  return (
    <div>
      {script.format_note && script.format_note.trim() && (
        <div style={{
          marginBottom: 16, padding: '11px 14px', display: 'flex', gap: 10, alignItems: 'flex-start',
          background: 'var(--pe-warn-bg)', border: '1px solid var(--pe-warn-line)',
          borderRadius: 8, fontSize: 12.5, lineHeight: 1.55, color: 'var(--pe-warn)',
        }}>
          <span style={{ flexShrink: 0 }}>⚠</span>
          <div className="grow">
            <strong>The idea is bigger than a very short film.</strong> {script.format_note.trim()}
            {' '}This script is a narrowed-down slice of it — if you meant the whole story, it needs a longer format.
          </div>
          <button onClick={dismissFormatNote} title="Dismiss"
            style={{ flexShrink: 0, background: 'none', border: 'none', color: 'inherit', fontSize: 14, cursor: 'pointer', padding: 0, lineHeight: 1 }}>
            ✕
          </button>
        </div>
      )}
      {/* The idea/hint that produced this script — otherwise invisible once the
          input screen (phase 'input'/'scripting') is behind you. Restoring a
          past entry, or just moving forward in the same session, both hide that
          screen; this is the one place to check what was actually submitted. */}
      <div className="mb-14">
        <label className="label-field">Story Idea <span className="no-caps">(as submitted)</span></label>
        <div style={{ fontSize: 13.5, color: 'var(--pe-ink-2)', lineHeight: 1.5, whiteSpace: 'pre-wrap', background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 8, padding: '10px 12px' }}>
          {(autoJob || initialState?.fullAuto)
            ? ((autoJob?.hint ?? initialState?.fullAutoHint)?.trim() || '(Full Auto — AI invented freely, no hint given)')
            : (idea.trim() || '—')}
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <label className="label-field">Film Title</label>
        <input value={script.title || ''} onChange={e => updateFilmField('title', e.target.value)}
          className="field" style={{ fontWeight: 600 }}
 />
      </div>
      {'logline' in script && (
        <div className="mb-10">
          <label className="label-field">Logline</label>
          <input value={script.logline || ''} onChange={e => updateFilmField('logline', e.target.value)}
            className="field" />
        </div>
      )}
      <div className="row-roomy-mb">
        <div style={{ flex: '1 1 320px' }}>
          <label className="label-field">Look <span className="label-field" style={{ textTransform: 'none', letterSpacing: 0, display: 'inline' }}>(applied to every shot)</span></label>
          <textarea value={script.look || ''} onChange={e => updateFilmField('look', e.target.value)} rows={2}
            className="field" />
        </div>
        <div style={{ width: 160 }}>
          <label className="label-field">Language <span className="no-caps">(spoken)</span></label>
          <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
            {SPOKEN_LANGUAGES.map(l => (
              <button key={l.id} type="button" title={l.label}
                onClick={() => { setSpokenLangId(l.id); updateFilmField('language', l.label) }}
                style={{ ...btn((script.language || '').trim().toLowerCase() === l.label.toLowerCase()), padding: '4px 10px' }}>{l.short}</button>
            ))}
          </div>
          {/* Free text stays the authority — type any language the three
              buttons don't cover and none of them highlights. */}
          <input value={script.language || ''} onChange={e => updateFilmField('language', e.target.value)}
            className="field" />
        </div>
      </div>
      <div className="row-roomy-mb">
        <div className="col-wide">
          <label className="label-field">Soundscape <span className="no-caps">(ambient / diegetic — every clip)</span></label>
          <input value={script.soundscape || ''} onChange={e => updateFilmField('soundscape', e.target.value)}
            placeholder="e.g. faint cassette hiss, burning incense, wooden floorboards"
            className="field" />
        </div>
        <div className="col-wide">
          <label className="label-field">Music <span className="no-caps">(score approach, or “none”)</span></label>
          <input value={script.music || ''} onChange={e => updateFilmField('music', e.target.value)}
            placeholder="e.g. 1980s dark-wave synth, reverb guitar, slow swell"
            className="field" />
        </div>
      </div>

      {/* Output model — chosen here so the Director specialises for it */}
      <div className="panel" style={{ marginBottom: 16 }}>
        <label className="label-field">Output Model</label>
        {phase === 'script' ? (
          <div className="row-wrap">
            {PROMPT_TARGETS.map(pt => (
              <button key={pt.id} onClick={() => setPromptTarget(pt.id)} style={btn(promptTarget === pt.id)}>{pt.label}</button>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 13.5, color: 'var(--pe-accent-ink)', fontWeight: 600 }}>{PROMPT_TARGET_LABEL[promptTarget] || promptTarget}</div>
        )}
        <div className="mt-12">
          <label className="label-field">Aspect Ratio</label>
          <div className="row-wrap">
            {MINIMAX_H3_RESOLUTIONS.map(r => {
              const editable = phase === 'input' || phase === 'script'
              return (
                <button key={r.id} onClick={() => editable && setAspectRatio(r.id)} title={r.note}
                  disabled={!editable} style={btn(aspectRatio === r.id)}>{aspectParts(r).token}</button>
              )
            })}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--pe-ink-3)', marginTop: 8 }}>
            Steers scene scale, the Director's framing, and the clip prompts. 16:9 for cinema / landscape,
            9:16 for short-form &amp; social.
          </div>
          {promptTarget === 'minimax_h3' && (
            <MegapixelsPicker value={comfyCfg.megapixels} onChange={v => setComfyCfg({ ...comfyCfg, megapixels: v })} preset={aspectRes(aspectRatio)} />
          )}
          {promptTarget === 'minimax_h3' && (
            <div className="mt-12">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--pe-ink)', cursor: phase === 'script' ? 'pointer' : 'default' }}>
                <input type="checkbox" checked={chained} disabled={phase !== 'script'} onChange={e => setChained(e.target.checked)} />
                Chain clips into one continuous video
              </label>
              <div className="note-sm-below">
                For a ComfyUI workflow with H3 Motion Context (e.g. H3_chain_boudoir_ref2va). Clips of one scene continue
                each other, a new scene or location cuts, and the bridge joins them into one film. Clips are
                capped at {CHAIN_MAX_SECONDS} s.
              </div>
            </div>
          )}
          {promptTarget === 'minimax_h3' && (
            <div className="mt-12">
              <label className="label-field">Pacing <span className="no-caps">(how long clips run)</span></label>
              {phase === 'script' ? (
                <div className="row-wrap">
                  {PACING_OPTIONS.map(p => (
                    <button key={p.id} onClick={() => setPacing(p.id)} style={btn(pacing === p.id)}>{p.label}</button>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 13.5, color: 'var(--pe-accent-ink)', fontWeight: 600 }}>{PACING_OPTIONS.find(p => p.id === pacing)?.label || 'Standard'}</div>
              )}
              <div className="note-sm-below">
                Tight = longest clips (up to {chainOn ? CHAIN_MAX_SECONDS : 15} s) within H3's two-beat limit. Standard = up to 12 s. Loose = no merging, more reaction &amp; insert clips.
                You can still insert or remove clips on the next screen.
              </div>
            </div>
          )}
        </div>
      </div>

      <LoraPanel
        loras={loras} activeIds={activeLoraIds} kinds={['style']} editable={!isLoading}
        onToggle={toggleLora} onSaveLoras={onSaveLoras}
        strengths={loraStrengths} onStrengthChange={setLoraStrength}
        hint={'(style LoRAs for every clip — bind a character LoRA to its character below)'}
        comfyUrl={comfyCfg.url} />
        {refModPanel}

      {/* Cast bible */}
      {Array.isArray(script.characters) && (
        <div className="mb-16">
          <label className="label-field">Cast</label>
          {script.characters.map((c, ci) => (
            <div key={c.id || ci} className="panel">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <input value={c.name} onChange={e => updateCharacter(ci, 'name', e.target.value)}
                  className="field field-title" />
                <input value={c.role_in_story || ''} onChange={e => updateCharacter(ci, 'role_in_story', e.target.value)}
                  className="field" style={{ width: 130 }} />
                <button onClick={() => removeCharacter(ci)} className="btn btn-sm btn-danger">✕</button>
              </div>
              <label className="label-field">Appearance</label>
              <textarea value={c.appearance || ''} onChange={e => updateCharacter(ci, 'appearance', e.target.value)} rows={2}
                className="field" style={{ marginBottom: 6 }} />
              <label className="label-field">Wardrobe</label>
              <input value={c.wardrobe || ''} onChange={e => updateCharacter(ci, 'wardrobe', e.target.value)}
                className="field" style={{ marginBottom: 6 }} />
              <label className="label-field">Voice</label>
              <input value={c.voice || ''} onChange={e => updateCharacter(ci, 'voice', e.target.value)}
                className="field" />
              {(loras || []).some(l => l.kind === 'character' && l.trigger.trim()) && (
                <>
                  <label className="label-field" style={{ marginTop: 6 }}>Character LoRA <span className="no-caps">(its trigger rides only the clips this character is in)</span></label>
                  <select value={c.lora || ''} onChange={e => updateCharacter(ci, 'lora', e.target.value)} className="field">
                    <option value="">— none —</option>
                    {(loras || []).filter(l => l.kind === 'character' && l.trigger.trim()).map(l => (
                      <option key={l.id} value={l.id}>{l.name.trim() || l.trigger.trim()}</option>
                    ))}
                  </select>
                  {c.lora && (
                    <>
                      <label className="label-field" style={{ marginTop: 6 }}>Strength <span className="no-caps">(override for this film only — blank uses the library default)</span></label>
                      <input
                        type="number" step="0.05" min="-2" max="2"
                        value={c.loraStrength ?? ''}
                        placeholder={`${loraById(c.lora)?.strength ?? 1}`}
                        onChange={e => updateCharacter(ci, 'loraStrength', e.target.value === '' ? null : Number(e.target.value))}
                        className="field" style={{ width: 100 }}
                      />
                    </>
                  )}
                </>
              )}
              <PortraitBlock entityKey={c.id} {...portrait} />
            </div>
          ))}
          <button onClick={addCharacter} style={{ fontSize: 13, color: 'var(--pe-accent)', background: 'none', border: '1px solid var(--pe-accent-line)', borderRadius: 5, padding: '3px 10px', cursor: 'pointer' }}>+ Add character</button>
        </div>
      )}

      {/* Location bible */}
      {Array.isArray(script.locations) && (
        <div className="mb-16">
          <label className="label-field">Locations</label>
          {script.locations.map((l, li) => (
            <div key={l.id || li} className="panel">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <input value={l.name} onChange={e => updateLocation(li, 'name', e.target.value)}
                  className="field field-title" />
                <button onClick={() => removeLocation(li)} className="btn btn-sm btn-danger">✕</button>
              </div>
              <textarea value={l.description || ''} onChange={e => updateLocation(li, 'description', e.target.value)} rows={2}
                className="field" />
              <PortraitBlock entityKey={l.id} {...portrait} />
            </div>
          ))}
          <button onClick={addLocation} style={{ fontSize: 13, color: 'var(--pe-accent)', background: 'none', border: '1px solid var(--pe-accent-line)', borderRadius: 5, padding: '3px 10px', cursor: 'pointer' }}>+ Add location</button>
        </div>
      )}

      <label className="label-field">Scenes</label>
      {script.scenes.map((scene, si) => (
        <div key={si} className="panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span style={{ fontSize: 13.5, color: 'var(--pe-accent)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', flexShrink: 0 }}>
              Scene {scene.id}
            </span>
            <input value={scene.title} onChange={e => updateScene(si, 'title', e.target.value)}
              className="field field-title"
 />
            {phase === 'script' && (
              <button onClick={() => regenerateScene(si)} disabled={sceneBusy !== null}
                title="Have the AI write a fresh version of this scene"
                className="btn btn-sm btn-accent btn-tinted" style={{ flexShrink: 0, cursor: sceneBusy !== null ? 'wait' : 'pointer' }}>
                {sceneBusy === si ? '✦ Rewriting…' : '✦ Rewrite'}
              </button>
            )}
          </div>
          <div className="row-roomy-mb">
            <div className="col-mid">
              <label className="label-field">Setting</label>
              <input value={scene.setting} onChange={e => updateScene(si, 'setting', e.target.value)}
                className="field field-mono"
 />
            </div>
            {Array.isArray(script.locations) && script.locations.length > 0 && (
              <div style={{ width: 170 }}>
                <label className="label-field">Location</label>
                <select value={scene.location_id || ''} onChange={e => updateScene(si, 'location_id', e.target.value)}
                  className="field">
                  <option value="">—</option>
                  {script.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
            )}
          </div>
          {Array.isArray(script.characters) && script.characters.length > 0 && (
            <div className="mb-10">
              <label className="label-field">Characters present</label>
              <div className="row-wrap">
                {script.characters.map(c => (
                  <button key={c.id} onClick={() => toggleSceneCharacter(si, c.id)}
                    style={btn(Array.isArray(scene.characters) && scene.characters.includes(c.id))}>
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mb-10">
            <label className="label-field">Description</label>
            <textarea value={scene.description} onChange={e => updateScene(si, 'description', e.target.value)} rows={3}
              className="field"
 />
          </div>
          {'emotional_turn' in scene && (
            <div className="mb-10">
              <label className="label-field">Emotional turn <span className="no-caps">(observable change, or leave empty)</span></label>
              <input value={scene.emotional_turn || ''} onChange={e => updateScene(si, 'emotional_turn', e.target.value || null)}
                className="field" />
            </div>
          )}
          {isH3 && (
            <div className="mb-10">
              <label className="label-field">Sound / music for this scene <span className="no-caps">(optional — overrides the film default)</span></label>
              <input value={scene.sound_mood || ''} onChange={e => updateScene(si, 'sound_mood', e.target.value || null)}
                className="field" />
            </div>
          )}
          <div>
            <label className="label-field">Dialogue</label>
            {scene.dialogues.map((line, di) => (
              <div key={di} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                <input value={line} onChange={e => updateDialogue(si, di, e.target.value)}
                  className="field field-mono" style={{ flex: 1 }}
 />
                <button onClick={() => removeDialogue(si, di)}
                  style={{ padding: '4px 9px', borderRadius: 5, border: '1px solid var(--pe-line)', background: 'none', color: 'var(--pe-ink-3)', fontSize: 13, cursor: 'pointer', flexShrink: 0 }}>
                  ✕
                </button>
              </div>
            ))}
            <button onClick={() => addDialogue(si)}
              style={{ fontSize: 13, color: 'var(--pe-accent)', background: 'none', border: '1px solid var(--pe-accent-line)', borderRadius: 5, padding: '3px 10px', cursor: 'pointer', marginTop: 2 }}>
              + Add line
            </button>
          </div>
        </div>
      ))}
      <button onClick={runPhase2} disabled={phase === 'directing' || sceneBusy !== null} className="btn-primary" style={{ marginTop: 6 }}>
        {phase === 'directing' ? "✦ Writing director's cut…"
          : sceneBusy !== null ? '✦ Rewriting a scene…'
          : directorsCut ? "↻ Re-run Director's Cut" : "→ Director's Cut"}
      </button>
      <AdminReview label="Phase 2 (Director's Cut)" review={reviewPhase2} setReview={setReviewPhase2} send={(r) => sendPhase2(r.system, r.user, r.refs, r.isH3)} />
      {directorsCut && phase === 'script' && (
        <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
          <button onClick={() => navigateTo('dircut')} disabled={navBusy()} className="btn btn-lg">→ Director's Cut (keep current)</button>
          {finalPrompts.length > 0 && (
            <button onClick={() => navigateTo('done')} disabled={navBusy()} className="btn btn-lg">→ Video Prompts (keep current)</button>
          )}
        </div>
      )}
    </div>
  )
}
