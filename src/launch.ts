// Pure launch logic: given the agent Orca is about to start, the plugin's settings and the
// person's key, answer the env and command the agent should start with, or null to leave it.
// No host calls here, so it is easy to test and fast inside the 2 s hook budget.

export type LaunchConfig = {
  baseUrl: string
  claudeEnabled: boolean
  claudeModel: string
  claudeFastModel: string
  codexEnabled: boolean
  codexModel: string
}

export type LaunchEvent = {
  agent: string
  command: string
  env: Record<string, string>
}

export const DEFAULTS: LaunchConfig = {
  baseUrl: 'https://api.oceantoken.ai',
  claudeEnabled: true,
  claudeModel: 'anthropic/claude-sonnet-5',
  claudeFastModel: 'anthropic/claude-haiku-4.5',
  codexEnabled: true,
  codexModel: 'openai/gpt-5.5'
}

/** An https address with no spaces or shell metacharacters; trailing slashes and /v1 dropped. */
export function cleanBaseUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  let url = value.trim().replace(/\/+$/, '')
  if (url.endsWith('/v1')) url = url.slice(0, -3)
  return /^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~/-]*)?$/.test(url) ? url.replace(/\/+$/, '') : null
}

/** A model id safe to put on a command line unquoted, such as openai/gpt-5.5. */
export function cleanModel(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const model = value.trim()
  return /^[A-Za-z0-9][A-Za-z0-9._/:-]{0,119}$/.test(model) ? model : null
}

export function readConfig(settings: Record<string, unknown>): LaunchConfig {
  const bool = (key: keyof LaunchConfig) =>
    typeof settings[key] === 'boolean' ? (settings[key] as boolean) : (DEFAULTS[key] as boolean)
  return {
    baseUrl: cleanBaseUrl(settings.baseUrl) ?? DEFAULTS.baseUrl,
    claudeEnabled: bool('claudeEnabled'),
    claudeModel: cleanModel(settings.claudeModel) ?? DEFAULTS.claudeModel,
    claudeFastModel: cleanModel(settings.claudeFastModel) ?? DEFAULTS.claudeFastModel,
    codexEnabled: bool('codexEnabled'),
    codexModel: cleanModel(settings.codexModel) ?? DEFAULTS.codexModel
  }
}

/** The agent's executable name from its launch command, lowercased, without path or .exe. */
function programOf(command: string): string {
  const first = command.trim().split(/\s+/)[0] ?? ''
  return first.replace(/^["']|["']$/g, '').split(/[\\/]/).pop()!.replace(/\.(exe|cmd)$/i, '').toLowerCase()
}

/** True when the person already pointed this agent somewhere else themselves. */
function alreadyConfigured(event: LaunchEvent, kind: 'claude' | 'codex'): boolean {
  if (kind === 'claude') return Boolean(event.env.ANTHROPIC_BASE_URL)
  return /(^|\s)(-c|--config)\s+["']?model_provider\s*=/.test(event.command) || /(^|\s)--oss(\s|$)/.test(event.command)
}

export function planLaunch(event: LaunchEvent, config: LaunchConfig, key: string | null): LaunchEvent | null {
  if (!key) return null
  const agent = (event.agent || '').toLowerCase()
  const program = programOf(event.command)
  const base = config.baseUrl

  if (config.claudeEnabled && (agent === 'claude' || program === 'claude')) {
    if (alreadyConfigured(event, 'claude')) return null
    return {
      ...event,
      env: {
        ...event.env,
        ANTHROPIC_BASE_URL: base,
        ANTHROPIC_AUTH_TOKEN: key,
        ANTHROPIC_MODEL: config.claudeModel,
        ANTHROPIC_DEFAULT_OPUS_MODEL: config.claudeModel,
        ANTHROPIC_DEFAULT_SONNET_MODEL: config.claudeModel,
        ANTHROPIC_DEFAULT_HAIKU_MODEL: config.claudeFastModel,
        ANTHROPIC_SMALL_FAST_MODEL: config.claudeFastModel
      }
    }
  }

  if (config.codexEnabled && (agent === 'codex' || program === 'codex')) {
    if (alreadyConfigured(event, 'codex')) return null
    const flags = [
      '-c model_provider=oceantoken',
      '-c model_providers.oceantoken.name=OceanToken',
      `-c model_providers.oceantoken.base_url=${base}/v1`,
      '-c model_providers.oceantoken.env_key=OCEANTOKEN_API_KEY',
      '-c model_providers.oceantoken.wire_api=responses'
    ]
    if (!/(^|\s)(-m|--model)(\s|=)/.test(event.command)) flags.push(`-m ${config.codexModel}`)
    const command = insertAfterProgram(event.command, flags.join(' '))
    return { ...event, command, env: { ...event.env, OCEANTOKEN_API_KEY: key } }
  }

  return null
}

/** Puts flags right after the executable, so they land before any prompt argument. */
function insertAfterProgram(command: string, flags: string): string {
  const match = /^(\s*(?:"[^"]*"|'[^']*'|\S+))(.*)$/s.exec(command)
  if (!match) return `${command} ${flags}`
  return `${match[1]} ${flags}${match[2]}`
}
