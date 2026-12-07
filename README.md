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

### Context Budget Meter, 1-Click Profiles, Top Token Hogs & Multi-Client Sync

![MCP Pulse Dashboard — Context Budget, Profiles, Top Token Hogs & Sync](https://raw.githubusercontent.com/Ahmwajih/mcp-pulse/main/media/dashboard-preview.png)

### Add Servers in Seconds with 15 Built-In Presets

![MCP Pulse Wizard — 15 Built-In Presets & Multi-Client Setup](https://raw.githubusercontent.com/Ahmwajih/mcp-pulse/main/media/wizard-preview.png)

---

## What It Does

- **1-Click Enable/Disable & Context Profiles (`v1.1`):** Toggle individual servers on/off right from their card, or switch between saved **Context Profiles** (like *Frontend*, *Backend/Ops*, or *Minimal 0-MCP*) in one click from the sidebar or status bar.
- **Prompt Context % Meter & Idle Nudge (`v1.1`):** Visualizes exact `tok/turn` as a percentage of your model's context window (e.g. `3.4% of 200k per message`), and gently nudges you to pause heavy servers that have been left enabled for days.
- **Top Token Hogs & Per-Tool Filtering (`v1.1`):** Sorts tools by highest token cost first (`HOG` badges + `%` share), so you can uncheck the 2–3 tools causing 60% of a server's bloat—or switch a server to **Read-Only** in one click.
- **Pre-Probe Env Health & `stderr` Diagnostics (`v1.1`):** Highlights missing credentials (`Missing POSTGRES_URL` vs `1/1 env set`) *before* probing, measures JSON-RPC startup latency, captures `stderr` on crashes, and terminates spawned processes immediately.
- **Sync Once + Shareable Team Bundles (`v1.1`):** Sync any server across Codex, Claude Code, Gemini CLI, VS Code, and Cursor, or **Export / Import** a sanitized `mcp-pulse.bundle.json` (with secrets stripped to `${ENV_VAR}` placeholders) to share with teammates.
- **Stays Out of Your Way:** Zero npm runtime dependencies, no background daemons, and a lazy Webview that unloads when hidden (`< 15 MB` RAM).

---

## Quick Start

1. Click the **MCP Pulse** icon in the VS Code Activity Bar (or click the `MCP:` pill in the bottom status bar).
2. Flip any server's top-right switch to enable or pause it, or save your active setup as a **Context Profile**.
3. Click **+ Add** to pick from 15 ready-to-use presets or add a custom `stdio` / `http` server.
4. Expand **Tools** on any server card (sorted by **Hogs ↓**) to uncheck heavy tools you don't need sent to your model.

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
| `MCP Pulse: Switch Context Profile` | Switch between `All Active`, `Minimal (0 MCP)`, or custom saved profiles |
| `MCP Pulse: Add / Configure MCP Server` | Open the preset catalog and custom server wizard |
| `MCP Pulse: Export Sanitized Team Config` | Export servers & profiles to JSON with secrets replaced by `${ENV_VAR}` |
| `MCP Pulse: Import Team Config Bundle` | Import a shared team JSON bundle without overwriting local secrets |
| `MCP Pulse: Open Manager` | Focus the MCP Pulse sidebar |

| Setting | Default | Description |
| :--- | :--- | :--- |
| `mcpPulse.probeTimeoutMs` | `5000` | Timeout in milliseconds for each ephemeral server probe |
| `mcpPulse.schemaTokenWarning` | `4000` | Token threshold per server before showing a `High Context` warning |
| `mcpPulse.contextWindowTokens` | `200000` | Context window size used to compute per-message MCP percentage |
| `mcpPulse.idleHeavyDays` | `3` | Days after which an enabled high-context server triggers a pause reminder |

---

## Privacy & Trust

- **No telemetry, no cloud sync.** Everything runs locally; network requests only go to `http` MCP URLs that you explicitly configure and probe.
- **Secrets stay masked.** Tokens, keys, passwords, and connection strings are replaced with `••••••••` in Webview messages and `${ENV_VAR}` in exported bundles while preserving real values on disk.
- **Workspace Trust.** In untrusted workspaces, workspace-local configs are skipped while your global MCP configs remain available.

## License

MIT
