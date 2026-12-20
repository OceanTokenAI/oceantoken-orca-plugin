// The panel <-> worker contract, read by src/panel.tsx and src/worker.ts.
export {}

type Settings = {
  baseUrl: string
  claudeEnabled: boolean
  claudeModel: string
  claudeFastModel: string
  codexEnabled: boolean
  codexModel: string
}

declare module 'orca' {
  interface PluginRequests {
    /** Whether a key is saved (never the key itself), the balance and the launch settings. */
    'state.get': {
      output: {
        hasKey: boolean
        keyHint: string | null
        balance: { available: number; spendToday: number | null } | null
        error: string | null
        settings: Settings
      }
    }
    /** Checks the key against OceanToken, then keeps it in Orca's encrypted secrets. */
    'key.save': { input: { key: string }; output: { ok: boolean; error: string | null } }
    'key.clear': { output: { ok: boolean } }
    'settings.set': { input: { key: string; value: string | boolean }; output: { ok: boolean } }
    /** Public chat models with prices in USD per million tokens. */
    'models.list': {
      output: { models: { id: string; input: number | null; output: number | null; context: number | null }[]; error: string | null }
    }
  }
  interface PluginPanelEvents {
    'state.changed': {}
  }
}
