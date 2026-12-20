import { assert, test } from 'orca/testing'
import { cleanBaseUrl, cleanModel, DEFAULTS, planLaunch, readConfig } from './launch'

const KEY = 'sk-test-0000000000'

test('Claude Code gets the OceanToken address, key and models', () => {
  const out = planLaunch({ agent: 'claude', command: 'claude', env: { FOO: '1' } }, DEFAULTS, KEY)
  assert.equal(out?.command, 'claude')
  assert.equal(out?.env.FOO, '1')
  assert.equal(out?.env.ANTHROPIC_BASE_URL, 'https://api.oceantoken.ai')
  assert.equal(out?.env.ANTHROPIC_AUTH_TOKEN, KEY)
  assert.equal(out?.env.ANTHROPIC_MODEL, 'anthropic/claude-sonnet-5')
  assert.equal(out?.env.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'anthropic/claude-haiku-4.5')
})

test('Claude Code already pointed elsewhere is left alone', () => {
  assert.equal(planLaunch({ agent: 'claude', command: 'claude', env: { ANTHROPIC_BASE_URL: 'https://x.dev' } }, DEFAULTS, KEY), null)
})

test('Codex gets a provider on the command line and the key in env', () => {
  const out = planLaunch({ agent: 'codex', command: 'codex "fix the bug"', env: {} }, DEFAULTS, KEY)
  assert.equal(
    out?.command,
    'codex -c model_provider=oceantoken -c model_providers.oceantoken.name=OceanToken -c model_providers.oceantoken.base_url=https://api.oceantoken.ai/v1 -c model_providers.oceantoken.env_key=OCEANTOKEN_API_KEY -c model_providers.oceantoken.wire_api=responses -m openai/gpt-5.5 "fix the bug"'
  )
  assert.equal(out?.env.OCEANTOKEN_API_KEY, KEY)
})

test('Codex keeps a model the person chose and skips a custom provider', () => {
  const out = planLaunch({ agent: 'codex', command: 'codex --model openai/gpt-5.4', env: {} }, DEFAULTS, KEY)
  assert.ok(out && !out.command.includes('-m openai/gpt-5.5'))
  assert.equal(planLaunch({ agent: 'codex', command: 'codex -c model_provider=ollama', env: {} }, DEFAULTS, KEY), null)
})

test('nothing changes without a key, when switched off, or for other agents', () => {
  assert.equal(planLaunch({ agent: 'claude', command: 'claude', env: {} }, DEFAULTS, null), null)
  assert.equal(planLaunch({ agent: 'claude', command: 'claude', env: {} }, { ...DEFAULTS, claudeEnabled: false }, KEY), null)
  assert.equal(planLaunch({ agent: 'gemini', command: 'gemini', env: {} }, DEFAULTS, KEY), null)
})

test('settings are cleaned before they reach a command line', () => {
  assert.equal(cleanBaseUrl('https://api.oceantoken.ai/v1/'), 'https://api.oceantoken.ai')
  assert.equal(cleanBaseUrl('http://api.oceantoken.ai'), null)
  assert.equal(cleanBaseUrl('https://x.ai; rm -rf ~'), null)
  assert.equal(cleanModel('openai/gpt-5.5'), 'openai/gpt-5.5')
  assert.equal(cleanModel('gpt $(id)'), null)
  assert.equal(readConfig({ codexModel: 'bad model', claudeEnabled: false }).codexModel, DEFAULTS.codexModel)
  assert.equal(readConfig({ claudeEnabled: false }).claudeEnabled, false)
})
