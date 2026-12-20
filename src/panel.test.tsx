import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'

const settings = { baseUrl: 'https://api.oceantoken.ai', claudeEnabled: true, claudeModel: 'anthropic/claude-sonnet-5', claudeFastModel: 'anthropic/claude-haiku-4.5', codexEnabled: true, codexModel: 'openai/gpt-5.5' }

test('asks for a key and links to sign-up tagged utm_source=orca', async () => {
  let saved = ''
  const host = mockHost({
    requests: {
      'state.get': () => ({ hasKey: Boolean(saved), keyHint: saved ? '…5678' : null, balance: saved ? { available: 3, spendToday: 0.1 } : null, error: null, settings }),
      'models.list': { models: [], error: null },
      'key.save': ({ key }) => ((saved = key), { ok: true, error: null })
    }
  })
  const view = await mount(panel, { host })
  const signup = view.find({ text: 'Create one' }) as any
  assert.ok(signup)
  assert.ok(String(signup.props?.href ?? '').includes('utm_source=orca&utm_medium=plugin'))
  assert.ok(!/[?&]ref=/.test(String(signup.props?.href ?? '')))
  await view.type({ label: 'API key' }, 'sk-good-12345678')
  await view.press({ text: 'Save key' })
  assert.equal(saved, 'sk-good-12345678')
  assert.ok(JSON.stringify(view.tree()).includes('$3.00'))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
