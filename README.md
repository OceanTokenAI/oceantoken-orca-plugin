# OceanToken for Orca

Run Claude Code and Codex inside [Orca](https://orca.dev) on [OceanToken](https://oceantoken.ai): one API key for Claude, GPT, Gemini, DeepSeek, Qwen and more, with your balance in the status bar.

## What it does

- **Claude Code on OceanToken.** When Orca starts Claude Code in a terminal, the plugin sets `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN` and the model variables, so Claude Code talks to OceanToken's Anthropic-compatible endpoint.
- **Codex on OceanToken.** When Orca starts Codex, the plugin adds an `oceantoken` model provider (Responses API) and the model you picked, using `-c` overrides only. Your `~/.codex/config.toml` is not edited.
- **Balance in the status bar.** Shows your available balance, refreshed every 10 minutes and from the command palette (`OceanToken: Refresh balance`). It turns into a warning under $1 and tells you when the key is rejected.
- **Panel.** Save or remove your key, see today's spend, pick models for each agent, and browse chat model prices per 1M tokens.
- **OceanToken MCP server.** Adds `https://mcp.oceantoken.ai/mcp` to Orca's MCP servers. It signs in with Orca's own OAuth flow, separately from the API key.

Your launch is left alone when:

- the agent is turned off in the panel,
- no key is saved,
- you already set `ANTHROPIC_BASE_URL` (Claude Code) or a `model_provider` / `--oss` (Codex) yourself.

## Install

1. Install from Orca's plugin directory, or from a terminal:

   ```sh
   orca plugin install OceanTokenAI/oceantoken-orca-plugin
   ```

   Orca shows what the plugin needs (its own worker, its own encrypted secret and settings) and asks you to approve it.

2. Get an API key at [oceantoken.ai](https://app.oceantoken.ai/ui/signup/?return_to=%2Fui%2F%3Fsection%3Dkeys%26new%3D1&utm_source=orca&utm_medium=plugin&utm_campaign=oceantoken-plugin) (API keys page in the console).
3. Open the **OceanToken** panel, paste the key and press **Save key**. The plugin checks the key against your balance before storing it.
4. Start Claude Code or Codex from Orca's new-tab menu as usual.

## Settings

| Setting | Default |
| --- | --- |
| Claude Code on OceanToken | on |
| Claude Code model | `anthropic/claude-sonnet-5` |
| Claude Code fast model | `anthropic/claude-haiku-4.5` |
| Codex on OceanToken | on |
| Codex model | `openai/gpt-5.5` |
| API base URL | `https://api.oceantoken.ai` |

Any chat model from the Models tab works; use the full name such as `anthropic/claude-opus-4.7` or `openai/gpt-5.5`.

## Limits

- Only terminal launches go through Orca's `agent.launch.before` hook. Orca's built-in Chat view and resumed sessions are not covered. For those, add the variables under **Settings → Agents → Claude → Environment** yourself:

  ```
  ANTHROPIC_BASE_URL=https://api.oceantoken.ai
  ANTHROPIC_AUTH_TOKEN=<your OceanToken key>
  ANTHROPIC_MODEL=anthropic/claude-sonnet-5
  ```

- The status bar item is shown in the Orca desktop app, not in the web client.
- If Codex reports `Rejected Request: ... (nested too deep)`, a connector app in your Codex setup sends a very deep tool schema. Add `-c features.apps=false` to Codex's arguments in **Settings → Agents → Codex** until this is handled on the API side.

## Privacy

- Your key is stored with Orca's per-plugin secret storage and never leaves your machine except as the `Authorization` header to the base URL you set.
- The plugin calls only the OceanToken API: balance, today's usage and the public model list.
- No analytics, no tracking, no telemetry.

## Development

```sh
orca plugin validate .
orca plugin test .
orca plugin check .
orca plugin dev load .
```

## License

MIT
