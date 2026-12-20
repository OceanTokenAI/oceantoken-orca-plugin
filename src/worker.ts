// The plugin worker: keeps the key in Orca's encrypted secrets, points Claude Code and Codex at
// OceanToken when Orca launches them, and shows the balance in the status bar.
// No analytics: the only network calls go to the OceanToken API address in Settings.
import type { OrcaWorkerApi } from 'orca/worker'
import { ApiError, fetchBalance, fetchModels, formatUsd, type Balance, type ModelRow } from './api'
import { cleanBaseUrl, cleanModel, planLaunch, readConfig, type LaunchConfig } from './launch'

const KEY = 'apiKey'
const POLL_MS = 10 * 60 * 1000
const SETTING_KEYS = ['baseUrl', 'claudeEnabled', 'claudeModel', 'claudeFastModel', 'codexEnabled', 'codexModel']

let config: LaunchConfig = readConfig({})
let apiKey: string | null = null
let balance: Balance | null = null
let lastError: string | null = null
let models: { at: number; rows: ModelRow[] } | null = null
let timer: ReturnType<typeof setInterval> | null = null

const hint = (key: string | null) => (key ? `…${key.slice(-4)}` : null)

async function loadState(orca: OrcaWorkerApi): Promise<void> {
  config = readConfig((await orca.settings.get()) as Record<string, unknown>)
  apiKey = (await orca.secrets.get(KEY)) || null
}

async function updateStatusBar(orca: OrcaWorkerApi): Promise<void> {
  if (!orca.host.has('statusBar.update')) return
  let item: { text: string; tone: 'neutral' | 'warning' | 'danger'; tooltip: string }
  if (!apiKey) {
    item = { text: 'OceanToken: add key', tone: 'neutral', tooltip: 'Open the OceanToken panel in the right sidebar to add your API key' }
  } else if (lastError) {
    item = { text: 'OceanToken: check key', tone: 'danger', tooltip: lastError }
  } else if (balance) {
    const today = balance.spendToday === null ? '' : ` · today ${formatUsd(balance.spendToday)}`
    item = {
      text: `OceanToken ${formatUsd(balance.available)}`,
      tone: balance.available < 1 ? 'warning' : 'neutral',
      tooltip: `OceanToken balance available${today}. Click to refresh.`
    }
  } else {
    item = { text: 'OceanToken', tone: 'neutral', tooltip: 'Click to refresh the balance' }
  }
  try {
    await orca.host.call('statusBar.update', { id: 'balance', ...item })
  } catch (error) {
    orca.log(`status bar: ${(error as Error).message}`)
  }
}

async function refresh(orca: OrcaWorkerApi): Promise<void> {
  if (!apiKey) {
    balance = null
    lastError = null
  } else {
    try {
      balance = await fetchBalance(config.baseUrl, apiKey)
      lastError = null
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        lastError = 'OceanToken did not accept the saved key. Open the OceanToken panel to replace it.'
      } else {
        // A network blip keeps the last balance instead of alarming the person.
        orca.log(`balance: ${(error as Error).message}`)
      }
    }
  }
  await updateStatusBar(orca)
  orca.panels.post('state.changed', {})
}

export default async function activate(orca: OrcaWorkerApi): Promise<void> {
  await loadState(orca)

  orca.hooks.on('agent.launch.before', (event, next) => {
    const planned = planLaunch(event, config, apiKey)
    if (!planned) return next(event)
    orca.log(`launch: ${event.agent} uses OceanToken (${planned.command.length > 200 ? planned.command.slice(0, 200) + "…" : planned.command})`)
    return next({ ...event, command: planned.command, env: planned.env })
  })

  orca.settings.onDidChange(async () => {
    config = readConfig((await orca.settings.get()) as Record<string, unknown>)
    models = null
    await refresh(orca)
  })

  orca.commands.register('refresh', async () => {
    await refresh(orca)
    if (!apiKey) return 'Add your OceanToken API key in the OceanToken panel.'
    return lastError ?? (balance ? `OceanToken balance: ${formatUsd(balance.available)}` : 'Balance not available right now.')
  })

  orca.panels.handle('state.get', async () => ({
    hasKey: Boolean(apiKey),
    keyHint: hint(apiKey),
    balance,
    error: lastError,
    settings: { ...config }
  }))

  orca.panels.handle('key.save', async ({ key }) => {
    const value = String(key || '').trim()
    if (!/^[\x21-\x7e]{8,256}$/.test(value)) return { ok: false, error: 'That does not look like an API key.' }
    try {
      balance = await fetchBalance(config.baseUrl, value)
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0
      return {
        ok: false,
        error: status === 401 || status === 403 ? 'OceanToken did not accept this key.' : (error as Error).message
      }
    }
    await orca.secrets.set(KEY, value)
    apiKey = value
    lastError = null
    await updateStatusBar(orca)
    orca.panels.post('state.changed', {})
    return { ok: true, error: null }
  })

  orca.panels.handle('key.clear', async () => {
    await orca.secrets.delete(KEY)
    apiKey = null
    balance = null
    lastError = null
    await updateStatusBar(orca)
    orca.panels.post('state.changed', {})
    return { ok: true }
  })

  orca.panels.handle('settings.set', async ({ key, value }) => {
    if (!SETTING_KEYS.includes(key)) return { ok: false }
    if (typeof value === 'string') {
      const clean = key === 'baseUrl' ? cleanBaseUrl(value) : cleanModel(value)
      if (!clean) return { ok: false }
      value = clean
    }
    await orca.settings.set(key, value)
    config = readConfig((await orca.settings.get()) as Record<string, unknown>)
    return { ok: true }
  })

  orca.panels.handle('models.list', async () => {
    if (models && Date.now() - models.at < 60 * 60 * 1000) return { models: models.rows, error: null }
    try {
      models = { at: Date.now(), rows: await fetchModels(config.baseUrl) }
      return { models: models.rows, error: null }
    } catch (error) {
      return { models: models?.rows ?? [], error: (error as Error).message }
    }
  })

  void refresh(orca).catch(() => {})
  timer = setInterval(() => void refresh(orca).catch(() => {}), POLL_MS)
}

export function deactivate(): void {
  if (timer) clearInterval(timer)
  timer = null
}
