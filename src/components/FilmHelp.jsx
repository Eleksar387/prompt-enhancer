// Step-by-step guide for the iterative film (German; button names stay as in the UI).
const SECTIONS = [
  ['Vorbereitung (jedes Mal)', [
    'ComfyUI läuft mit dem Workflow „H3_chain_boudoir_ref2va_MemOpt_v2-mc093“. Dieser Tab bleibt offen und war zuletzt der aktive.',
    'In der App ist das Ziel MiniMax H3 gewählt.',
    'Referenzen lädst du in der App, nicht in ComfyUI: Modus Reference mit deinen Bildern (je mit Rolle) und optional einer Stimme. Reiner Text geht auch.',
    'Aspect Ratio und Megapixel jetzt einstellen: Sie werden mit dem ersten Senden für den ganzen Film festgelegt.',
  ]],
  ['Clip 1', [
    '„🎞 Start an iterative film“ klicken.',
    'Optional Titel und Ziel („Where is the film heading?“) eintragen. Das Ziel verhindert ziellose Fortsetzungen.',
    'In „Scene“ die Idee für Clip 1 schreiben (gesprochene Sätze direkt dort, z. B. Mara sagt „…“), Style, Soundscape und LoRAs wie gewohnt einstellen. Die Duration-Buttons werden im Film ignoriert, die Länge steht im Film-Panel (Standard 7 s).',
    'Unten „✦ Write clip 1“ klicken: schreibt einen neuen Prompt. Prompt lesen und bei Bedarf direkt im Ergebnisfeld ändern, oder mit „✦ Refine“ den vorhandenen Prompt per Anweisung ändern lassen.',
    'Im Panel „takes“ (1–3) wählen: gleiches Prompt, jeweils anderer Seed. Mehr Takes kosten mehr GPU-Zeit.',
    'Am Ergebnis „→ ComfyUI“ klicken. Das Video erscheint nach ca. 4–8 Minuten im Panel.',
  ]],
  ['Takes prüfen', [
    'Nicht zufrieden: Prompt ändern und erneut „→ ComfyUI“. Es kommen neue Takes dazu, nichts geht verloren.',
    '„🎲 New seed“ an einem Take rendert genau dessen Prompt mit neuem Seed noch einmal. Referenzen, Stimmen und LoRAs sind die gerade geladenen.',
    '„⇆ Compare takes“ (ab zwei fertigen Takes) zeigt sie nebeneinander, mit gemeinsamem Start und den Unterschieden im Prompt. Gleicher Buchstabe („Prompt A“) heißt: gleicher Prompt-Text. Referenzen, Stimmen oder LoRAs können trotzdem andere gewesen sein.',
    'Zufrieden: beim besten Take „Keep this take“. Die App kopiert dessen Zwischenstand für den Anschluss und lässt das Video vom Vision-Modell beschreiben.',
    'Unter „What the kept clip shows“ kannst du die Beschreibung korrigieren; „👁 Look again“ erzeugt sie neu.',
  ]],
  ['Weitere Clips', [
    '„Next clip ↪ seamless“ bei nahtlosem Weiterlaufen, „Next clip ✂ new scene“ bei hartem Schnitt (anderer Ort, Zeitsprung).',
    'Jeder Clip ist eine durchgehende Einstellung. Kleine Änderungen des Bildausschnitts als Kamerabewegung in „seamless“-Clips; „✂ new scene“ nur für echte Sprünge (Ort, Zeit, Blickwinkel), denn jede Szene wird einzeln hochskaliert und von Hand zusammengefügt. Es dürfen ruhig viele Clips werden.',
    'Bei „What happens next?“ eintragen, was passieren soll. Leer = die KI entscheidet.',
    'Unten „✦ Write clip N“, prüfen, Takes wählen, „→ ComfyUI“, einen Take behalten.',
    'Nach drei bis vier nahtlosen Clips besser eine neue Szene beginnen: Lange Ketten driften in Gesicht und Farbe weg.',
    'Über den Filmstreifen kannst du zu früheren Clips zurück. Spätere Clips derselben Szene werden als veraltet markiert, nicht gelöscht.',
    '„🗑 Delete clip N“ entfernt den letzten Clip samt seinen Takes.',
  ]],
  ['Vorschau', [
    '„🎬 Preview the film so far“ klebt die behaltenen Takes in Testauflösung zu einer neuen Datei zusammen (nichts wird überschrieben). Das ist nur eine Vorschau, nicht der fertige Film.',
  ]],
  ['Abschließen und hochskalieren (in ComfyUI)', [
    'Workflow „H3_chain_boudoir_ref2va (Copy)_v3-mc093.json“ öffnen.',
    'Referenzen, Stimme und LoRAs stecken in jedem Clip, du musst nichts nachladen. Nur bei Clips von vor Motion Context 0.9: dieselben Bilder und Stimme in die Load-Nodes laden, LoRAs/RefMods einschalten und „Apply H3 RefMod“ (conditioning) mit H3 Chain Upscale verbinden.',
    'Im Panel „H3 Chain Upscale“ unter Chain den Ordner h3_context_pe/film-<id>/scene-N wählen. Die Film-ID steckt im Ordnernamen unter output\\h3_context_pe\\.',
    '„Upscale“ klicken. Wenn alle Clips fertig sind, steht auf dem Knopf „Create movie“: einmal klicken.',
    'Bei mehreren Szenen für jede Szene wiederholen. Die Szenen-Filme musst du dann selbst zusammenfügen (dafür gibt es in der App noch keinen Knopf).',
    'Fertige Filme liegen standardmäßig in h3_chain_upscale/… . Bei Speicherproblemen „Tokens“ unter Refine, Advanced senken (ca. 60 000 bei 8 GB, 70 000 ab 12 GB); CRF 16–18 für den finalen Film.',
  ]],
  ['Gut zu wissen', [
    '„Open a saved film…“ öffnet frühere Filme; „Close film“ schließt den aktuellen, löscht aber nichts.',
    'Jeder Take hat einen eigenen Ordner, was du behältst, wird nur kopiert: nichts wird überschrieben.',
    'Referenzen mitten im Film zu ändern wird angemerkt; sie sollten für den ganzen Film gleich bleiben.',
    'Nach jeder Änderung an der Bridge: ComfyUI neu starten und den ComfyUI-Tab mit Strg+F5 neu laden.',
    'Meldung „Could not reach the Prompt Enhancer Bridge“: ComfyUI wurde vor dem Bridge-Update gestartet und muss neu gestartet werden.',
  ]],
]

const h = { margin: '14px 0 6px', fontSize: 14, fontWeight: 600, color: 'var(--pe-ink-2)' }
const li = { fontSize: 13, lineHeight: 1.55, color: 'var(--pe-ink-2)', marginBottom: 3 }

// "? Help" button and the guide it opens; the panel keeps `open` so it can place the guide itself.
export function FilmHelpButton({ open, onToggle }) {
  return (
    <button onClick={onToggle} aria-expanded={open}
      style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--pe-line)', background: 'var(--pe-surface)', color: 'var(--pe-ink-2)', fontSize: 13, cursor: 'pointer' }}>
      {open ? '✕ Close help' : '? Help'}
    </button>
  )
}

export function FilmHelpBody() {
  return (
    <div style={{ padding: '4px 16px 12px', border: '1px solid var(--pe-line)', borderRadius: 10, background: 'var(--pe-surface)', maxHeight: 460, overflowY: 'auto' }}>
      <h3 style={{ margin: '12px 0 0', fontSize: 15, color: 'var(--pe-ink)' }}>Anleitung: iterativer Film</h3>
      {SECTIONS.map(([title, steps]) => (
        <div key={title}>
          <div style={h}>{title}</div>
          <ol style={{ margin: 0, paddingLeft: 20 }}>{steps.map((s) => <li key={s} style={li}>{s}</li>)}</ol>
        </div>
      ))}
    </div>
  )
}
