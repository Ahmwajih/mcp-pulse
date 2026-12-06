<div align="center">
  <img src="https://raw.githubusercontent.com/Ahmwajih/mcp-pulse/main/media/icon.png" alt="MCP Pulse" width="96" height="96" />

  <h1>MCP Pulse</h1>

  <p>
    <strong>One place to configure, health-check, and trim token bloat across all your local MCP servers.</strong><br />
    Works with <strong>OpenAI Codex</strong>, <strong>Claude Code</strong>, <strong>Gemini CLI</strong>, <strong>VS Code</strong>, and <strong>Cursor</strong> — 100% locally, with zero runtime dependencies.
  </p>
</div>

---

## The Problem

If you use Model Context Protocol (MCP) servers across more than one AI coding tool, two things happen fast:

1. **Silent context bloat.** Every enabled tool injects its full JSON schema into your prompt on *every single turn*. A couple of chatty servers can quietly eat 10,000+ tokens before you even ask a question.
2. **Config drift & silent failures.** Keeping `.toml` and `.json` files in sync across Codex, Claude Code, Gemini CLI, VS Code, and Cursor is tedious—and when a local `stdio` server crashes on startup, you rarely get to see its `stderr`.

**MCP Pulse** gives you a single, lightweight sidebar and status bar indicator inside VS Code to see what is healthy, what is costing tokens, and what needs fixing.

---

## See It in Action

### Health Monitoring, Per-Tool Token Inspection & Multi-Client Sync

![MCP Pulse Dashboard — Health, Per-Tool Token Inspector & Sync](https://raw.githubusercontent.com/Ahmwajih/mcp-pulse/main/media/dashboard-preview.png)

### Add Servers in Seconds with 15 Built-In Presets

![MCP Pulse Wizard — 15 Built-In Presets & Multi-Client Setup](https://raw.githubusercontent.com/Ahmwajih/mcp-pulse/main/media/wizard-preview.png)

---

## What It Does

- **Per-tool token breakdown**: Runs an ephemeral `tools/list` check and shows how many tokens each individual tool adds per turn. Uncheck tools you don't need—or switch a server to **Read-Only** in one click—to write `enabled_tools` back to your config files and cut prompt overhead immediately.
- **Fast, clean health checks**: Probes `stdio` and `http`/`sse` servers on demand (up to 3 at a time), measures startup latency, captures `stderr` if a process exits or times out, and kills every spawned child process as soon as the check finishes.
- **Sync once across every AI client**: Add or edit a server once and write it to any combination of Codex, Claude Code, Gemini CLI, VS Code, and Cursor. Existing Codex `config.toml` files are updated surgically and backed up to `.bak` first.
- **Local safety checks**: Verifies that `npx`, `uvx`, `docker`, `node`, or `python` exist on your `PATH` before saving, and masks secret environment variables (`••••••••`) in the UI while keeping the real credentials intact on disk.
- **Stays out of your way**: Zero npm runtime dependencies, no background polling loops, and a lazy Webview that unloads when hidden so memory stays under 15 MB.

---

## Quick Start

1. Click the **MCP Pulse** icon in the VS Code Activity Bar (or click the `MCP:` pill in the bottom status bar).
2. Existing servers from your global and workspace configs are detected and probed automatically.
3. Click **+ Add MCP** to pick from 15 ready-to-use presets or add a custom `stdio` / `http` server.
4. Expand **Tools** on any server card to inspect per-tool token costs and uncheck tools you don't want sent to your model.

---

## Supported Config Files

| AI Client | Global | Workspace | Notes |
| :--- | :--- | :--- | :--- |
| **OpenAI Codex** | `~/.codex/config.toml` | `.codex/config.toml` | Updates `[mcp_servers.*]` sections in place; creates a `.bak` backup before writing |
| **Claude Code** | `~/.claude.json` | `.mcp.json` | Reads/writes `mcpServers` (including per-project entries in `~/.claude.json`) |
| **Gemini CLI** | `~/.gemini/settings.json` | `.gemini/settings.json` | Maps `httpUrl`, `includeTools`, and `excludeTools` automatically |
| **VS Code** | — | `.vscode/mcp.json` | Uses VS Code's `servers` schema (`stdio` / `http`) |
| **Cursor** | — | `.cursor/mcp.json` | Reads/writes `mcpServers` |

---

## Built-In Server Presets

All 15 presets come with default transport settings, required env var prompts, and curated read-only tool allowlists:

- **Observability:** Grafana, Sentry
- **Developer:** GitHub, Filesystem, Git
- **Browser:** Playwright, Chrome DevTools
- **Databases:** PostgreSQL, Supabase
- **Search & Docs:** Context7, Exa, Firecrawl
- **Productivity:** Linear, Notion, Slack

---

## Commands & Settings

| Command | Description |
| :--- | :--- |
| `MCP Pulse: Probe All Servers` | Re-run health and schema token checks across all enabled servers |
| `MCP Pulse: Add / Configure MCP Server` | Open the preset catalog and custom server wizard |
| `MCP Pulse: Open Manager` | Focus the MCP Pulse sidebar |

| Setting | Default | Description |
| :--- | :--- | :--- |
| `mcpPulse.probeTimeoutMs` | `5000` | Timeout in milliseconds for each ephemeral server probe |
| `mcpPulse.schemaTokenWarning` | `4000` | Token threshold per server before showing a `High Context` warning |

---

## Privacy & Trust

- **No telemetry, no cloud sync.** Everything runs locally; network requests only go to `http` MCP URLs that you explicitly configure and probe.
- **Secrets stay masked.** Tokens, keys, passwords, and connection strings are replaced with `••••••••` in Webview messages while preserving the real values on disk.
- **Workspace Trust.** In untrusted workspaces, workspace-local configs are skipped while your global MCP configs remain available.

## License

MIT
