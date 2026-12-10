import { useState, memo } from 'react'
import { isAnthropic, isGrok, isOpenRouter, isOpenUncensored, isLlamaCpp, isLangdock, providerOf } from '../api'
import { notifySupported, notifyEnabled, setNotifyEnabled, requestNotifyPermission } from '../notify'

const OLLAMA_BASE = 'http://localhost:11434/v1'
const ANTHROPIC_BASE = 'https://api.anthropic.com/v1'
const GROK_BASE = 'https://api.x.ai/v1'
const OPENROUTER_BASE = 'https://openrouter.ai/api/v1'
const OPENUNCENSORED_BASE = 'https://api.openuncensored.com/v1'
const LLAMACPP_BASE = 'http://localhost:8080/v1'
// Langdock has no browser CORS support — this must stay the relative, proxied path
// (vite.config.js's /langdock entry), never the absolute api.langdock.com URL.
const LANGDOCK_BASE = '/langdock/openai/eu/v1'

function ConfigBar({ cfg, setCfg, models, modelStatus, reloadModels, onClearCaptionCache }) {
  const [open, setOpen] = useState(false)
  const [cacheCleared, setCacheCleared] = useState(false)
  const [notifyOn, setNotifyOn] = useState(() => notifyEnabled() && notifySupported() && Notification.permission === 'granted')
  const [notifyHint, setNotifyHint] = useState('')
  const toggleNotify = async (on) => {
    setNotifyHint('')
    if (!on) { setNotifyEnabled(false); setNotifyOn(false); return }
    const perm = await requestNotifyPermission()
    if (perm === 'granted') { setNotifyEnabled(true); setNotifyOn(true) }
    else { setNotifyEnabled(false); setNotifyOn(false); setNotifyHint(perm === 'unsupported' ? 'This browser has no notifications.' : 'Blocked — allow notifications for this site in the browser settings.') }
  }

  const presetBtn = (active) => ({
    padding: '4px 12px', borderRadius: 5, border: '1px solid',
    borderColor: active ? 'var(--pe-accent)' : 'var(--pe-line)',
    background: active ? 'var(--pe-accent-bg)' : 'var(--pe-surface)',
    color: active ? 'var(--pe-accent-ink)' : 'var(--pe-ink-3)',
    fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap',
  })

  // One API key field serves every provider, so switching presets used to leave the previous
  // provider's key in place (a Langdock key sent to Claude/Grok = auth failure). Keep a key
  // per provider in cfg.apiKeys and swap it in/out with the preset.
  const switchProvider = (base) => {
    const from = providerOf(cfg.base), to = providerOf(base)
    const apiKeys = { ...(cfg.apiKeys || {}), ...(cfg.apiKey ? { [from]: cfg.apiKey } : {}) }
    setCfg({ ...cfg, base, apiKeys, apiKey: from === to ? cfg.apiKey : (apiKeys[to] || '') })
  }
  const setKey = (apiKey) => setCfg({ ...cfg, apiKey, apiKeys: { ...(cfg.apiKeys || {}), [providerOf(cfg.base)]: apiKey } })

  const statusColor = modelStatus.ok ? 'var(--pe-ok)' : modelStatus.loading ? 'var(--pe-accent-ink)' : 'var(--pe-danger)'
  const anthropic = isAnthropic(cfg.base)
  const grok = isGrok(cfg.base)
  const openrouter = isOpenRouter(cfg.base)
  const openuncensored = isOpenUncensored(cfg.base)
  const llamacpp = isLlamaCpp(cfg.base)
  const langdock = isLangdock(cfg.base)
  const cloud = anthropic || grok || openrouter || openuncensored || langdock
  const providerLabel = anthropic ? 'Anthropic API' : grok ? 'Grok API' : openrouter ? 'OpenRouter' : openuncensored ? 'OpenUncensored' : langdock ? 'Langdock' : llamacpp ? 'llama.cpp' : cfg.base

  const statusText = modelStatus.loading
    ? 'connecting…'
    : modelStatus.ok
      ? `${models.length} model${models.length === 1 ? '' : 's'} · ${providerLabel}`
      : `not connected · ${modelStatus.error || ''}`

  return (
    <div style={{ marginBottom: 20, background: 'var(--pe-rail)', border: '1px solid var(--pe-line)', borderRadius: 10, padding: '10px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <button
          onClick={() => setOpen(v => !v)}
          style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--pe-ink-3)', fontSize: 13.5 }}
        >
          <span style={{ display: 'inline-block', transition: 'transform 0.2s', transform: open ? 'rotate(90deg)' : 'rotate(0deg)' }}>▶</span>
          ⚙ Backend
        </button>
        <span style={{ fontSize: 13, color: statusColor }}>{statusText}</span>
      </div>

      {open && (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>

          {/* Provider presets */}
          <div>
            <label className="label-field">Provider</label>
            <div className="row-wrap">
              <button style={presetBtn(llamacpp)} onClick={() => switchProvider(LLAMACPP_BASE)}>
                llama.cpp (local)
              </button>
              <button style={presetBtn(anthropic)} onClick={() => switchProvider(ANTHROPIC_BASE)}>
                Claude API
              </button>
              <button style={presetBtn(grok)} onClick={() => switchProvider(GROK_BASE)}>
                Grok API
              </button>
              <button style={presetBtn(openrouter)} onClick={() => switchProvider(OPENROUTER_BASE)}>
                OpenRouter
              </button>
              <button style={presetBtn(openuncensored)} onClick={() => switchProvider(OPENUNCENSORED_BASE)}>
                OpenUncensored
              </button>
              <button style={presetBtn(langdock)} onClick={() => switchProvider(LANGDOCK_BASE)}>
                Langdock
              </button>
            </div>
          </div>

          {/* Base URL */}
          <div>
            <label className="label-field">Base URL (OpenAI-compatible)</label>
            <input
              className="input-line" value={cfg.base}
              onChange={e => setCfg({ ...cfg, base: e.target.value })}
              placeholder={OLLAMA_BASE} spellCheck={false}
            />
            <div style={{ fontSize: 13, color: 'var(--pe-ink-3)', marginTop: 5, lineHeight: 1.5 }}>
              {anthropic ? (
                <>
                  Anthropic's OpenAI-compatible endpoint — use your{' '}
                  <span className="text-accent">Anthropic API key</span> below.
                  Works with <span className="text-accent">claude-sonnet-4-6</span>,{' '}
                  <span className="text-accent">claude-haiku-4-5-20251001</span>, etc.
                </>
              ) : grok ? (
                <>
                  xAI's OpenAI-compatible endpoint — use your{' '}
                  <span className="text-accent">xAI API key</span> below.
                  Works with <span className="text-accent">grok-4</span>,{' '}
                  <span className="text-accent">grok-3</span>, etc.
                </>
              ) : openrouter ? (
                <>
                  OpenRouter's OpenAI-compatible endpoint — use your{' '}
                  <span className="text-accent">OpenRouter API key</span> below.
                  Model ids are provider-prefixed, e.g.{' '}
                  <span className="text-accent">anthropic/claude-sonnet-4-6</span>,{' '}
                  <span className="text-accent">openai/gpt-4o</span>,{' '}
                  <span className="text-accent">google/gemini-2.5-flash</span>.
                </>
              ) : openuncensored ? (
                <>
                  OpenUncensored's OpenAI-compatible endpoint — use your{' '}
                  <span className="text-accent">OpenUncensored API key</span> below.
                  Model ids are plain, e.g.{' '}
                  <span className="text-accent">deepseek-v4.1-flash-1017-uncensored</span>.
                  Not every model reads images; pick one that does as the Vision model.
                </>
              ) : llamacpp ? (
                <>
                  llama.cpp's <span className="text-accent">llama-server</span> at{' '}
                  <span className="text-accent">{LLAMACPP_BASE}</span>, e.g.{' '}
                  <span className="text-accent">llama-server -m model.gguf -c 16384 --port 8080</span>.
                  The MiniMax H3 prompt needs about 16k context. Image inputs need a multimodal model
                  (<span className="text-accent">--mmproj</span>, or{' '}
                  <span className="text-accent">-hf</span> with a multimodal repo).
                </>
              ) : langdock ? (
                <>
                  Langdock's OpenAI-compatible endpoint, reached through this app's local dev-server
                  proxy — Langdock's own API has no browser CORS support, so it can't be called with
                  an absolute URL. Use your{' '}
                  <span className="text-accent">Langdock API key</span> below. The path
                  segment after <span className="text-accent">/openai/</span> picks the
                  region — <span className="text-accent">eu</span> (default) or{' '}
                  <span className="text-accent">us</span>, editable above. Model ids are
                  plain, e.g. <span className="text-accent">claude-sonnet-4-6</span>,{' '}
                  <span className="text-accent">gpt-4o-mini</span> — not provider-prefixed
                  like OpenRouter's.
                </>
              ) : (
                <>
                  Ollama direct: <span className="text-accent">{OLLAMA_BASE}</span> (needs{' '}
                  <span className="text-accent">OLLAMA_ORIGINS=*</span>).
                  Also works with Open WebUI or any OpenAI-compatible proxy.
                </>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div className="col-mid">
              <label className="label-field">{anthropic ? 'Anthropic API key' : grok ? 'xAI API key' : openrouter ? 'OpenRouter API key' : openuncensored ? 'OpenUncensored API key' : langdock ? 'Langdock API key' : llamacpp ? 'API key (only if started with --api-key)' : 'API key (Open WebUI / remote only)'}</label>
              <input
                className="input-line" value={cfg.apiKey}
                onChange={e => setKey(e.target.value)}
                placeholder={anthropic ? 'sk-ant-…' : grok ? 'xai-…' : openrouter ? 'sk-or-v1-…' : openuncensored ? 'ou-cus_…' : langdock ? 'your Langdock API key' : 'leave blank for a local server'}
                type="password" spellCheck={false}
                // a browser password manager must not put a saved password in here
                autoComplete="new-password"
              />
              {/* The field is masked, so show enough to compare with the key you meant to paste. */}
              {(cfg.apiKey || '').length >= 12 && (
                <div style={{ fontSize: 12.5, color: 'var(--pe-ink-3)', marginTop: 4 }}>
                  In use: {cfg.apiKey.slice(0, 7)}…{cfg.apiKey.slice(-4)} · {cfg.apiKey.length} characters
                </div>
              )}
              {openuncensored && cfg.apiKey && !cfg.apiKey.trim().startsWith('ou-') && (
                <div style={{ fontSize: 12.5, color: 'var(--pe-warn)', marginTop: 4 }}>
                  This is not an OpenUncensored key (they start with ou-).
                </div>
              )}
            </div>
            <div style={{ width: 130 }}>
              <label className="label-field">Writer temp</label>
              <input
                className="input-line" type="number" min={0} max={2} step={0.05} value={cfg.temperature}
                onChange={e => setCfg({ ...cfg, temperature: parseFloat(e.target.value) || 0 })}
              />
            </div>
            <div style={{ width: 130 }}>
              <label className="label-field">Writer top_p</label>
              <input
                className="input-line" type="number" min={0} max={1} step={0.05}
                value={cfg.topP ?? ''} placeholder="default"
                title="Blank = provider default. Some Claude models reject temperature and top_p together (the app then retries without top_p)."
                onChange={e => {
                  const v = parseFloat(e.target.value)
                  setCfg({ ...cfg, topP: Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined })
                }}
              />
            </div>
            <div style={{ width: 150 }}>
              <label className="label-field">Max output tokens</label>
              <input
                className="input-line" type="number" min={256} step={256} value={cfg.maxTokens}
                onChange={e => setCfg({ ...cfg, maxTokens: parseInt(e.target.value, 10) || 4096 })}
              />
            </div>
          </div>
          {grok && (
            <>
              <div className="col-wide">
                <label className="label-field">Grok image model <span className="text-muted-regular">· used by the 🎨 Render button on each result</span></label>
                <input
                  className="input-line" value={cfg.imageModel || ''}
                  onChange={e => setCfg({ ...cfg, imageModel: e.target.value })}
                  placeholder="grok-imagine-image-2.0" spellCheck={false}
                />
              </div>
              <div className="col-wide">
                <label className="label-field">Grok video model <span className="text-muted-regular">· used by the 🎬 Render video button on each result</span></label>
                <input
                  className="input-line" value={cfg.videoModel || ''}
                  onChange={e => setCfg({ ...cfg, videoModel: e.target.value })}
                  placeholder="grok-imagine-video-1.5" spellCheck={false}
                />
              </div>
            </>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div className="col-mid">
              <label className="label-field">Gemini API key <span className="text-muted-regular">· optional · enables 🎨 Render via Google on any backend</span></label>
              <input
                className="input-line" value={cfg.geminiKey || ''}
                onChange={e => setCfg({ ...cfg, geminiKey: e.target.value })}
                placeholder="AIza…" type="password" spellCheck={false}
              />
            </div>
            <div style={{ width: 220 }}>
              <label className="label-field">Gemini image model</label>
              <input
                className="input-line" value={cfg.geminiImageModel || ''}
                onChange={e => setCfg({ ...cfg, geminiImageModel: e.target.value })}
                placeholder="gemini-2.5-flash-image" spellCheck={false}
              />
            </div>
          </div>
          <div style={{ fontSize: 13, color: 'var(--pe-ink-3)', lineHeight: 1.5, marginTop: -4 }}>
            With a key set, the <span className="text-accent">🎨 Render</span> button on each result can generate or
            edit images with Google's Gemini (<span className="text-accent">gemini-2.5-flash-image</span>) — independent
            of the backend above. The key is stored only in your browser and sent only to{' '}
            <span className="text-accent">generativelanguage.googleapis.com</span>.
          </div>

          {!cloud && (
            <div style={{ fontSize: 13, color: 'var(--pe-ink-3)', lineHeight: 1.5, marginTop: -4 }}>
              Reasoning models (Qwen3, DeepSeek-R1, etc.) spend part of this budget on hidden "thinking" before
              writing the answer — raise this if you see a "ran out of output length while thinking" error.
              If raising it doesn't help, the model's own Ollama context window (num_ctx) is likely the real
              ceiling — that's set server-side, not here.
            </div>
          )}

          <div className="row-center">
            <button
              onClick={reloadModels}
              style={{ padding: '7px 16px', borderRadius: 7, border: '1px solid var(--pe-accent-line)', background: 'var(--pe-accent-bg)', color: 'var(--pe-accent-ink)', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}
            >
              ↻ Reload models
            </button>
            {onClearCaptionCache && (
              <button
                onClick={() => { onClearCaptionCache(); setCacheCleared(true); setTimeout(() => setCacheCleared(false), 1800) }}
                title="Forget every saved vision-model image description. They're re-fetched on the next generation."
                style={{ fontSize: 13, color: cacheCleared ? 'var(--pe-ok)' : 'var(--pe-ink-3)', background: 'none', border: '1px solid var(--pe-line)', borderRadius: 6, padding: '6px 10px', cursor: 'pointer' }}
              >
                {cacheCleared ? '✓ Cleared' : 'Clear caption cache'}
              </button>
            )}
          </div>

          <label className="toggle-label"
            title="MiniMax H3 only: adds a creative-direction block to the writer prompt (one visible turn, one concrete detail, a motivated camera, dialogue that does work, sound as a beat). Off = the previous prompt, unchanged. Edit the rules in src/craft.js.">
            <input type="checkbox" checked={cfg.craftRules !== false} onChange={e => setCfg({ ...cfg, craftRules: e.target.checked })} />
            🎬 Creative craft rules for MiniMax H3 prompts
          </label>

          {!cloud && !llamacpp && (
            <label className="toggle-label"
              title="After a generation finishes, asks Ollama to evict every model it has loaded (keep_alive 0) so the RAM/VRAM is free for other work. Evicts all loaded Ollama models, not just this app's; the next generation has to reload the model, so it starts slower.">
              <input type="checkbox" checked={!!cfg.unloadAfter} onChange={e => setCfg({ ...cfg, unloadAfter: e.target.checked })} />
              🧹 Unload local Ollama model(s) after generation (frees RAM)
            </label>
          )}

          {notifySupported() && (
            <label className="toggle-label"
              title="Shows a desktop notification when a prompt, script or queue run finishes while this tab is in the background.">
              <input type="checkbox" checked={notifyOn} onChange={e => toggleNotify(e.target.checked)} />
              🔔 Notify when a prompt is finished (while this tab is in the background)
              {notifyHint && <span className="text-warn">{notifyHint}</span>}
            </label>
          )}

          {!modelStatus.ok && !modelStatus.loading && (
            <div style={{ fontSize: 13, color: 'var(--pe-warn)', background: 'var(--pe-warn-bg)', border: '1px solid var(--pe-warn-line)', borderRadius: 6, padding: '8px 11px', lineHeight: 1.5 }}>
              {cloud
                ? 'Could not connect. Check your API key and that the base URL is correct.'
                : llamacpp
                ? 'Couldn\'t reach llama-server at this URL. Is it running? Start it with e.g. `llama-server -m model.gguf -c 16384 --port 8080` (if you used another port, set it in the Base URL above). You can still type model names manually below.'
                : 'Couldn\'t list models. Most common cause: CORS. Set OLLAMA_ORIGINS=* and restart Ollama. You can still type model names manually below.'}
              {modelStatus.error && <div style={{ marginTop: 4, overflowWrap: 'anywhere' }}>Error: {modelStatus.error}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Memoized — see the `configActions` bundle in App.jsx for the stable callbacks.
export default memo(ConfigBar)
