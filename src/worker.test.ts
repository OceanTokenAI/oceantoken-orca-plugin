import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

type Call = { url: string; method: string; auth: string | null }
function stubFetch(status = 200): Call[] {
  const calls: Call[] = []
  ;(globalThis as any).fetch = async (url: string, init: any) => {
    calls.push({ url, method: init?.method ?? 'GET', auth: init?.headers?.Authorization ?? null })
    const json = (body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (status !== 200) return json({ error: { message: 'Invalid API key' } })
    if (url.endsWith('/oceantoken/billing/summary')) return json({ available: 9, payer: { available: 12.5 } })
    if (url.includes('/oceantoken/activity/daily')) {
      const day = new URL(url).searchParams.get('start_date')
      return json({ results: [{ date: day, metrics: { spend: 0.42 } }] })
    }
    if (url.endsWith('/public/model_hub'))
      return json({ data: [
        { model_group: 'openai/gpt-5.5', mode: 'chat', input_cost_per_token: 1.25e-6, output_cost_per_token: 1e-5, max_input_tokens: 400000 },
        { model_group: 'openai/gpt-image-2', mode: 'image_generation' }
      ] })
    return json({})
  }
  return calls
}

test('saves a key OceanToken accepts, shows the balance and routes Claude Code', async () => {
  const calls = stubFetch()
  const host = mockHost()
  const worker = await mountWorker(main, { host })
  assert.deepEqual(await worker.request('key.save', { key: 'sk-good-12345678' }), { ok: true, error: null })
  assert.equal(host.data().secrets.apiKey, 'sk-good-12345678')
  assert.ok(calls.every((c) => c.url.startsWith('https://api.oceantoken.ai/')))
  const state = await worker.request('state.get')
  assert.equal(state.hasKey, true)
  assert.equal(state.keyHint, '…5678')
  assert.deepEqual(state.balance, { available: 12.5, spendToday: 0.42 })
  assert.equal((state as any).key, undefined)
  const bar = host.callsOf('statusBar.update').at(-1) as any
  assert.equal(bar.text, 'OceanToken $12.50')

  const decision = await worker.hooks.fire('agent.launch.before', {
    agent: 'claude', workspaceId: 'w1', workspaceKind: 'worktree', command: 'claude', env: {}
  })
  assert.equal(decision.kind, 'continue')
  if (decision.kind === 'continue') assert.equal(decision.event.env.ANTHROPIC_AUTH_TOKEN, 'sk-good-12345678')
  assert.deepEqual(worker.refusals, [])
  await worker.request('key.clear')
  await worker.deactivate()
})

test('refuses a key OceanToken rejects and keeps nothing', async () => {
  stubFetch(401)
  const host = mockHost()
  const worker = await mountWorker(main, { host })
  const answer = await worker.request('key.save', { key: 'sk-bad-12345678' })
  assert.equal(answer.ok, false)
  assert.equal(host.data().secrets.apiKey, undefined)
  const decision = await worker.hooks.fire('agent.launch.before', {
    agent: 'claude', workspaceId: null, workspaceKind: null, command: 'claude', env: {}
  })
  assert.ok(decision.kind === 'continue' && !decision.event.env.ANTHROPIC_AUTH_TOKEN)
  await worker.deactivate()
})

test('lists chat models with prices per million tokens', async () => {
  stubFetch()
  const worker = await mountWorker(main, { host: mockHost() })
  const { models, error } = await worker.request('models.list')
  assert.equal(error, null)
  assert.deepEqual(models, [{ id: 'openai/gpt-5.5', input: 1.25, output: 10, context: 400000 }])
  await worker.deactivate()
})
