// The OceanToken sidebar panel. It never sees the saved key: the worker keeps it and answers.
import {
  atom,
  Button,
  Callout,
  Heading,
  Input,
  KeyValue,
  Link,
  plugin,
  read,
  Row,
  Select,
  Separator,
  set,
  Stack,
  Switch,
  Tab,
  Table,
  Tabs,
  Text,
  type PanelContext
} from 'orca'

// utm tags, not ?ref=: the console records utm_source with the new account (where it came from); ?ref= is read only
// for reseller partners and is dropped for everyone else.
const SIGNUP = 'https://app.oceantoken.ai/ui/signup/?return_to=%2Fui%2F%3Fsection%3Dkeys%26new%3D1&utm_source=orca&utm_medium=plugin&utm_campaign=oceantoken-plugin'
const KEYS_PAGE = 'https://app.oceantoken.ai/ui/api-keys'
const DOCS = 'https://docs.oceantoken.ai'

type State = Awaited<ReturnType<typeof loadState>>
type Model = { id: string; input: number | null; output: number | null; context: number | null }

const state = atom<State | null>(null)
const draft = atom('')
const saving = atom(false)
const message = atom<{ tone: 'success' | 'danger'; text: string } | null>(null)
const modelList = atom<Model[]>([])
const modelError = atom<string | null>(null)
const filter = atom('')

function loadState() {
  return plugin.request('state.get')
}

async function reload(): Promise<void> {
  set(state, await loadState())
}

async function loadModels(): Promise<void> {
  const answer = await plugin.request('models.list', undefined, { timeoutMs: 30000 })
  set(modelList, answer.models)
  set(modelError, answer.error)
}

async function saveKey(): Promise<void> {
  const key = read(draft).trim()
  if (!key) return
  set(saving, true)
  set(message, null)
  try {
    const answer = await plugin.request('key.save', { key }, { timeoutMs: 30000 })
    if (answer.ok) {
      set(draft, '')
      set(message, { tone: 'success', text: 'Key saved. New Claude Code and Codex agents will use OceanToken.' })
    } else {
      set(message, { tone: 'danger', text: answer.error ?? 'The key was not saved.' })
    }
  } finally {
    set(saving, false)
    await reload()
  }
}

async function clearKey(): Promise<void> {
  await plugin.request('key.clear')
  set(message, null)
  await reload()
}

async function change(key: string, value: string | boolean): Promise<void> {
  await plugin.request('settings.set', { key, value })
  await reload()
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(plugin.on('state.changed', () => void reload()))
  void reload()
  void loadModels()
}

const usd = (n: number) => `$${n.toFixed(2)}`
const price = (n: number | null) => (n === null ? '-' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`)
const ctx = (n: number | null) => (n === null ? '-' : n >= 1e6 ? `${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : `${Math.round(n / 1000)}K`)

function modelOptions(prefix: string, current: string) {
  const ids = read(modelList).map((m) => m.id).filter((id) => id.startsWith(prefix))
  if (!ids.includes(current)) ids.unshift(current)
  return ids.map((id) => ({ value: id, label: id }))
}

function Account({ s }: { s: State }) {
  if (!s.hasKey) {
    return (
      <Stack gap="sm">
        <Text>
          Paste an OceanToken API key. Orca keeps it in its encrypted secrets; it is sent only to OceanToken.
        </Text>
        <Input
          label="API key"
          type="password"
          placeholder="sk-..."
          value={read(draft)}
          onChange={(v) => set(draft, v)}
          onSubmit={() => void saveKey()}
        />
        <Row gap="xs">
          <Button onPress={() => void saveKey()} disabled={read(saving) || !read(draft).trim()}>
            {read(saving) ? 'Checking…' : 'Save key'}
          </Button>
        </Row>
        <Text muted size="sm">
          No account yet? <Link href={SIGNUP}>Create one</Link>, then copy a key from the{' '}
          <Link href={KEYS_PAGE}>API Keys page</Link>.
        </Text>
      </Stack>
    )
  }
  const items = [
    { label: 'Key', value: s.keyHint ?? '', code: true },
    { label: 'Available', value: s.balance ? usd(s.balance.available) : '-' },
    { label: 'Spent today (UTC)', value: s.balance?.spendToday == null ? '-' : usd(s.balance.spendToday) }
  ]
  return (
    <Stack gap="sm">
      {s.error ? <Callout tone="danger">{s.error}</Callout> : null}
      <KeyValue items={items} />
      <Row gap="xs">
        <Button variant="outline" onPress={() => void reload()}>
          Refresh
        </Button>
        <Button variant="ghost" tone="danger" onPress={() => void clearKey()}>
          Remove key
        </Button>
      </Row>
    </Stack>
  )
}

function Agents({ s }: { s: State }) {
  const cfg = s.settings
  return (
    <Stack gap="sm">
      <Switch label="Claude Code uses OceanToken" checked={cfg.claudeEnabled} onChange={(v) => void change('claudeEnabled', v)} />
      <Select
        label="Claude Code model"
        value={cfg.claudeModel}
        options={modelOptions('anthropic/', cfg.claudeModel)}
        disabled={!cfg.claudeEnabled}
        onChange={(v) => void change('claudeModel', v)}
      />
      <Separator />
      <Switch label="Codex uses OceanToken" checked={cfg.codexEnabled} onChange={(v) => void change('codexEnabled', v)} />
      <Select
        label="Codex model"
        value={cfg.codexModel}
        options={modelOptions('openai/', cfg.codexModel)}
        disabled={!cfg.codexEnabled}
        onChange={(v) => void change('codexModel', v)}
      />
      <Text muted size="xs">
        Applies to agents started after a change. Agents with their own ANTHROPIC_BASE_URL or Codex model_provider are left
        as they are. More options are under Settings, Plugins, OceanToken.
      </Text>
    </Stack>
  )
}

function Models() {
  const q = read(filter).trim().toLowerCase()
  const rows = read(modelList)
    .filter((m) => !q || m.id.toLowerCase().includes(q))
    .map((m) => ({ key: m.id, cells: { id: m.id, input: price(m.input), output: price(m.output), context: ctx(m.context) } }))
  return (
    <Stack gap="sm">
      <Input label="Search models" labelHidden type="search" placeholder="Search models" value={read(filter)} onChange={(v) => set(filter, v)} />
      {read(modelError) ? <Callout tone="warning">{read(modelError)}</Callout> : null}
      <Table
        label="Models and prices"
        columns={[
          { key: 'id', label: 'Model' },
          { key: 'input', label: 'In $/1M', align: 'end' },
          { key: 'output', label: 'Out $/1M', align: 'end' },
          { key: 'context', label: 'Context', align: 'end', hideBelow: 'md' }
        ]}
        rows={rows}
        emptyText="No models match"
        maxHeight="lg"
      />
      <Text muted size="xs">
        Prices per million tokens from OceanToken's public model list. <Link href={DOCS}>Docs</Link>
      </Text>
    </Stack>
  )
}

export default function Panel() {
  const s = read(state)
  const note = read(message)
  return (
    <Stack gap="md">
      <Heading>OceanToken</Heading>
      {note ? <Callout tone={note.tone}>{note.text}</Callout> : null}
      {s === null ? (
        <Text muted>Loading…</Text>
      ) : (
        <Tabs label="OceanToken" defaultValue="account">
          <Tab value="account" label="Account">
            <Account s={s} />
          </Tab>
          <Tab value="agents" label="Agents">
            <Agents s={s} />
          </Tab>
          <Tab value="models" label="Models">
            <Models />
          </Tab>
        </Tabs>
      )}
    </Stack>
  )
}
