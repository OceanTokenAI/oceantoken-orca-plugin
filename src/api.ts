// OceanToken HTTP calls made by the worker (panels have no network). Reading balance and usage
// costs nothing; the model list is public and needs no key. Nothing is sent anywhere else.

export type Balance = { available: number; spendToday: number | null }
export type ModelRow = { id: string; input: number | null; output: number | null; context: number | null }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

async function call(base: string, path: string, key: string | null, method = 'GET'): Promise<any> {
  const headers: Record<string, string> = { Accept: 'application/json', 'User-Agent': 'oceantoken-orca-plugin/0.1.0' }
  if (key) headers.Authorization = `Bearer ${key}`
  let response: Response
  try {
    response = await fetch(base + path, { method, headers, signal: AbortSignal.timeout(15000) })
  } catch (error) {
    throw new ApiError(0, `Could not reach ${base}: ${(error as Error).message}`)
  }
  if (!response.ok) {
    let message = `HTTP ${response.status}`
    try {
      const body = (await response.json()) as any
      message = body?.error?.message || body?.detail || message
    } catch {}
    throw new ApiError(response.status, String(message))
  }
  return response.json()
}

export async function fetchBalance(base: string, key: string, now = new Date()): Promise<Balance> {
  const summary = await call(base, '/oceantoken/billing/summary', key, 'POST')
  const available = Number(summary?.payer?.available ?? summary?.available ?? summary?.balance)
  let spendToday: number | null = null
  try {
    const day = now.toISOString().slice(0, 10)
    const daily = await call(base, `/oceantoken/activity/daily?start_date=${day}&end_date=${day}`, key)
    const row = (daily?.results ?? []).find((r: any) => r?.date === day)
    spendToday = row ? Number(row.metrics?.spend ?? 0) : 0
  } catch {
    // Keys limited to model calls cannot read activity; the balance is still useful.
  }
  return { available: Number.isFinite(available) ? available : 0, spendToday }
}

const perMillion = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 1e6 * 10000) / 10000 : null

export async function fetchModels(base: string): Promise<ModelRow[]> {
  const body = await call(base, '/public/model_hub', null)
  const list: any[] = Array.isArray(body) ? body : body?.data ?? []
  return list
    .filter((m) => m && typeof m.model_group === 'string' && m.mode === 'chat' && !m.catalog_only)
    .map((m) => ({
      id: m.model_group as string,
      input: perMillion(m.input_cost_per_token),
      output: perMillion(m.output_cost_per_token),
      context: typeof m.max_input_tokens === 'number' ? m.max_input_tokens : null
    }))
    .sort((a, b) => a.id.localeCompare(b.id))
}

export function formatUsd(value: number): string {
  return value >= 100 ? `$${value.toFixed(0)}` : `$${value.toFixed(2)}`
}
