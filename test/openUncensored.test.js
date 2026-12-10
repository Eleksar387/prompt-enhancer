import { describe, it, expect, vi, afterEach } from 'vitest'
import { authHeaders, isOpenUncensored, isCloud, providerOf, callOllama, fetchModels, pickWriter, pickVision } from '../src/api'
import { modelProvider } from '../src/history'

const base = 'https://api.openuncensored.com/v1'
const MODEL = 'deepseek-v4.1-flash-1017-uncensored'

describe('OpenUncensored backend', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is a cloud provider with its own key slot', () => {
    expect(isOpenUncensored(base)).toBe(true)
    expect(isCloud(base)).toBe(true)
    expect(providerOf(base)).toBe('openuncensored')
  })

  it('uses bearer auth and no Ollama/llama.cpp JSON fields', async () => {
    let url, init
    vi.stubGlobal('fetch', vi.fn(async (u, i) => {
      url = u; init = i
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{"a":1}' }, finish_reason: 'stop' }] }) }
    }))
    await callOllama(MODEL, 'hi', 'sys', { base, apiKey: 'k', maxTokens: 100 }, 0.5, { format: 'json' })
    const body = JSON.parse(init.body)
    expect(url).toBe(`${base}/chat/completions`)
    expect(init.headers.Authorization).toBe('Bearer k')
    expect(body.format).toBeUndefined()
    expect(body.response_format).toBeUndefined()
  })

  it('strips invisible characters from a pasted key and names a shortened one', () => {
    expect(authHeaders({ base, apiKey: ' ou-cus_abc\u200B\n' }).Authorization).toBe('Bearer ou-cus_abc')
    expect(() => authHeaders({ base, apiKey: 'ou-cus_…' })).toThrow(/full key/)
  })

  it('maps any address on their domain to the API one', async () => {
    const seen = []
    vi.stubGlobal('fetch', vi.fn(async (u) => { seen.push(u); return { ok: true, json: async () => ({ data: [] }) } }))
    for (const typed of ['https://api.openuncensored.com', `${base}/chat/completions`, 'https://openuncensored.com/v1/'])
      await fetchModels({ base: typed })
    expect(seen).toEqual(Array(3).fill(`${base}/models`))
  })

  it('hides unavailable models and defaults to one that reads images', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ data: [{ id: 'abliterated-large-flash' }, { id: 'ergo-uncensored', available: false }, { id: MODEL, available: true }] }),
    })))
    const ids = await fetchModels({ base })
    expect(ids).toEqual(['abliterated-large-flash', MODEL])
    expect(pickWriter(ids)).toBe(MODEL)
    expect(pickVision(ids)).toBe(MODEL)
  })

  it('labels its ids in History without claiming tagged Ollama ones', () => {
    expect(modelProvider(MODEL)).toBe('OpenUncensored')
    expect(modelProvider('llama2-uncensored:latest')).toBe('Ollama')
  })
})
