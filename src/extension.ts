import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  checkStandardRuntimes,
  ClientTargetId,
  ConfigManager,
  McpPulseLocalState,
  RawServerConfig,
  UnifiedMcpServer,
} from './configManager';
import { McpProber, recomputeProbeMetrics, ServerProbeResult } from './mcpProber';
import { MCP_PRESETS } from './presets';
import {
  buildDashboardWebviewHtml,
  DashboardWebviewPayload,
  IdleServerNudge,
} from './webviewHtml';

const VIEW_ID = 'mcp-pulse.dashboard';
const CMD_PROBE_ALL = 'mcp-pulse.probeAll';
const CMD_ADD_SERVER = 'mcp-pulse.addServer';
const CMD_OPEN_DASHBOARD = 'mcp-pulse.openDashboard';
const CMD_SWITCH_PROFILE = 'mcp-pulse.switchProfile';
const CMD_EXPORT_BUNDLE = 'mcp-pulse.exportBundle';
const CMD_IMPORT_BUNDLE = 'mcp-pulse.importBundle';

interface WebviewInboundMessage {
  type:
    | 'ready'
    | 'probeAll'
    | 'probeServer'
    | 'toggleServerEnabled'
    | 'saveProfile'
    | 'deleteProfile'
    | 'applyProfile'
    | 'dismissNudge'
    | 'exportBundle'
    | 'importBundle'
    | 'saveServer'
    | 'syncClients'
    | 'updateToolsFilter'
    | 'deleteServer';
  serverName?: string;
  previousName?: string;
  enabled?: boolean;
  profileName?: string;
  profileId?: string;
  clients?: ClientTargetId[];
  config?: RawServerConfig;
  enabledTools?: string[];
  disabledTools?: string[];
}

function formatTokenCount(tokens: number): string {
  if (tokens >= 1000) {
    const k = (tokens / 1000).toFixed(1).replace(/\.0$/, '');
    return `${k}k`;
  }
  return String(tokens);
}

function escapeMarkdownTableCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

class McpPulseController implements vscode.WebviewViewProvider, vscode.Disposable {
  private readonly configManager: ConfigManager;
  private readonly prober = new McpProber();
  private readonly statusBarItem: vscode.StatusBarItem;
  private readonly disposables: vscode.Disposable[] = [];

  private servers: UnifiedMcpServer[] = [];
  private localState: McpPulseLocalState;
  private probeResults = new Map<string, ServerProbeResult>();
  private webviewView?: vscode.WebviewView;
  private isProbingAll = false;
  private pendingOpenWizard = false;
  private suppressWatcherUntil = 0;
  private reloadDebounceTimer?: NodeJS.Timeout;

  constructor() {
    this.configManager = new ConfigManager(this.getWorkspaceRoot());
    this.localState = this.configManager.loadLocalState();

    this.statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 95);
    this.statusBarItem.name = 'MCP Pulse';
    this.statusBarItem.command = CMD_OPEN_DASHBOARD;
    this.statusBarItem.show();

    this.registerWatchers();
  }

  public async initialize(): Promise<void> {
    this.reloadConfigsFromDisk();
    this.updateStatusBar();
    await this.probeAllServers();
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this.webviewView = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [],
    };

    const nonce = crypto.randomBytes(16).toString('base64');
    webviewView.webview.html = buildDashboardWebviewHtml(nonce);

    const msgSub = webviewView.webview.onDidReceiveMessage((msg: WebviewInboundMessage) => {
      void this.handleWebviewMessage(msg);
    });

    const visSub = webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible) {
        this.pushStateToWebview();
      }
    });

    const closeSub = webviewView.onDidDispose(() => {
      msgSub.dispose();
      visSub.dispose();
      closeSub.dispose();
      if (this.webviewView === webviewView) {
        this.webviewView = undefined;
      }
    });
  }

  public async openDashboard(openAddWizard: boolean = false): Promise<void> {
    if (openAddWizard) {
      this.pendingOpenWizard = true;
    }
    await vscode.commands.executeCommand(`${VIEW_ID}.focus`);
    if (this.webviewView) {
      this.pushStateToWebview();
      if (this.pendingOpenWizard) {
        this.pendingOpenWizard = false;
        void this.webviewView.webview.postMessage({ type: 'openWizard' });
      }
    }
  }

  public async probeAllServers(): Promise<void> {
    if (this.isProbingAll) {
      return;
    }
    this.reloadConfigsFromDisk();
    if (this.servers.length === 0) {
      this.probeResults.clear();
      this.updateStatusBar();
      this.pushStateToWebview();
      return;
    }

    this.isProbingAll = true;
    for (const srv of this.servers) {
      if (!srv.disabled) {
        this.probeResults.set(srv.name, {
          serverName: srv.name,
          status: 'probing',
          startupMs: null,
          totalMs: null,
          tools: [],
          rawTools: [],
          totalTokens: 0,
          activeTokens: 0,
          top3SharePct: 0,
          activeToolCount: 0,
          totalToolCount: 0,
          probedAt: Date.now(),
        });
      }
    }
    this.updateStatusBar();
    this.pushStateToWebview();

    const timeoutMs = this.getProbeTimeoutMs();
    const wsRoot = vscode.workspace.isTrusted ? this.getWorkspaceRoot() : null;

    try {
      await this.prober.probeAll(this.servers, timeoutMs, wsRoot, (result) => {
        this.probeResults.set(result.serverName, result);
        this.updateStatusBar();
        this.pushStateToWebview();
      });
    } finally {
      this.isProbingAll = false;
      this.updateStatusBar();
      this.pushStateToWebview();
    }
  }

  public async probeSingleServer(serverName: string): Promise<void> {
    this.reloadConfigsFromDisk();
    const target = this.servers.find((s) => s.name === serverName);
    if (!target) {
      return;
    }

    this.probeResults.set(serverName, {
      serverName,
      status: target.disabled ? 'disabled' : 'probing',
      startupMs: null,
      totalMs: null,
      tools: [],
      rawTools: [],
      totalTokens: 0,
      activeTokens: 0,
      top3SharePct: 0,
      activeToolCount: 0,
      totalToolCount: 0,
      probedAt: Date.now(),
    });
    this.updateStatusBar();
    this.pushStateToWebview();

    const timeoutMs = this.getProbeTimeoutMs();
    const wsRoot = vscode.workspace.isTrusted ? this.getWorkspaceRoot() : null;
    const res = await this.prober.probeServer(target, timeoutMs, wsRoot);
    this.probeResults.set(serverName, res);
    this.updateStatusBar();
    this.pushStateToWebview();
  }

  private async handleWebviewMessage(msg: WebviewInboundMessage): Promise<void> {
    switch (msg.type) {
      case 'ready': {
        this.pushStateToWebview();
        if (this.pendingOpenWizard && this.webviewView) {
          this.pendingOpenWizard = false;
          void this.webviewView.webview.postMessage({ type: 'openWizard' });
        }
        break;
      }

      case 'probeAll': {
        await this.probeAllServers();
        break;
      }

      case 'probeServer': {
        if (msg.serverName) {
          await this.probeSingleServer(msg.serverName);
        }
        break;
      }

      case 'toggleServerEnabled': {
        if (!msg.serverName || typeof msg.enabled !== 'boolean') {
          return;
        }
        const existing = this.servers.find((s) => s.name === msg.serverName);
        if (!existing) {
          return;
        }
        this.suppressWatcherUntil = Date.now() + 800;
        try {
          this.configManager.saveServer(
            {
              name: existing.name,
              transport: existing.transport,
              command: existing.command,
              args: existing.args,
              url: existing.url,
              env: existing.env,
              headers: existing.headers,
              enabledTools: existing.enabledTools,
              disabledTools: existing.disabledTools,
              disabled: !msg.enabled,
            },
            existing.clients
          );
          this.reloadConfigsFromDisk();
          this.updateStatusBar();
          this.pushStateToWebview();

          if (msg.enabled) {
            await this.probeSingleServer(existing.name);
          }
        } catch (err) {
          void vscode.window.showErrorMessage(
            `MCP Pulse failed to toggle server: ${err instanceof Error ? err.message : String(err)}`
          );
        }
        break;
      }

      case 'saveServer': {
        if (!msg.config || !msg.config.name) {
          return;
        }
        const selectedClients =
          msg.clients && msg.clients.length > 0 ? msg.clients : (['claude-global'] as ClientTargetId[]);

        // Check local PATH runtimes before saving
        const runtimes = checkStandardRuntimes();
        this.suppressWatcherUntil = Date.now() + 800;

        try {
          const { binaryCheck, updatedFiles } = this.configManager.saveServer(
            msg.config,
            selectedClients,
            msg.previousName
          );

          if (msg.previousName && msg.previousName !== msg.config.name) {
            this.probeResults.delete(msg.previousName);
          }

          if (binaryCheck && !binaryCheck.found && binaryCheck.warning) {
            const missingStd = Object.entries(runtimes)
              .filter(([, v]) => !v.found)
              .map(([k]) => k);
            const suffix = missingStd.length > 0 ? ` (Missing runtimes: ${missingStd.join(', ')})` : '';
            void vscode.window.showWarningMessage(`MCP Pulse: ${binaryCheck.warning}${suffix}`);
          } else if (updatedFiles.length > 0) {
            void vscode.window.setStatusBarMessage(
              `MCP Pulse: Saved "${msg.config.name}" to ${updatedFiles.length} config file(s).`,
              3500
            );
          }

          this.reloadConfigsFromDisk();
          this.updateStatusBar();
          this.pushStateToWebview();
          await this.probeSingleServer(msg.config.name.trim());
        } catch (err) {
          void vscode.window.showErrorMessage(
            `MCP Pulse failed to save server: ${err instanceof Error ? err.message : String(err)}`
          );
        }
        break;
      }

      case 'syncClients': {
        if (!msg.serverName || !msg.clients || msg.clients.length === 0) {
          return;
        }
        this.suppressWatcherUntil = Date.now() + 800;
        try {
          const updated = this.configManager.syncServerAcrossClients(msg.serverName, msg.clients);
          this.reloadConfigsFromDisk();
          this.updateStatusBar();
          this.pushStateToWebview();
          void vscode.window.setStatusBarMessage(
            `MCP Pulse: Synced "${msg.serverName}" across ${updated.length} client file(s).`,
            3500
          );
        } catch (err) {
          void vscode.window.showErrorMessage(
            `MCP Pulse sync error: ${err instanceof Error ? err.message : String(err)}`
          );
        }
        break;
      }

      case 'updateToolsFilter': {
        if (!msg.serverName) {
          return;
        }
        this.suppressWatcherUntil = Date.now() + 800;
        try {
          this.configManager.updateServerToolsFilter(
            msg.serverName,
            msg.enabledTools,
            msg.disabledTools
          );
          this.reloadConfigsFromDisk();
          const updatedServer = this.servers.find((s) => s.name === msg.serverName);
          const prevProbe = this.probeResults.get(msg.serverName);
          if (updatedServer && prevProbe) {
            this.probeResults.set(
              msg.serverName,
              recomputeProbeMetrics(prevProbe, updatedServer)
            );
          }
          this.updateStatusBar();
          this.pushStateToWebview();
        } catch (err) {
          void vscode.window.showErrorMessage(
            `MCP Pulse failed to update tool filter: ${err instanceof Error ? err.message : String(err)}`
          );
        }
        break;
      }

      case 'deleteServer': {
        if (!msg.serverName) {
          return;
        }
        this.suppressWatcherUntil = Date.now() + 800;
        try {
          this.configManager.deleteServer(msg.serverName);
          this.probeResults.delete(msg.serverName);
          this.reloadConfigsFromDisk();
          this.updateStatusBar();
          this.pushStateToWebview();
          void vscode.window.setStatusBarMessage(
            `MCP Pulse: Removed "${msg.serverName}" from local configs.`,
            3000
          );
        } catch (err) {
          void vscode.window.showErrorMessage(
            `MCP Pulse failed to delete server: ${err instanceof Error ? err.message : String(err)}`
          );
        }
        break;
      }

      case 'saveProfile': {
        if (!msg.profileName?.trim()) return;
        try {
          const prof = this.configManager.saveCurrentProfile(msg.profileName, this.servers);
          this.localState = this.configManager.loadLocalState();
          this.pushStateToWebview();
          void vscode.window.setStatusBarMessage(
            `MCP Pulse: Saved profile "${prof.name}" (${prof.enabledServers.length} active servers).`,
            3500
          );
        } catch (err) {
          void vscode.window.showErrorMessage(
            `MCP Pulse profile error: ${err instanceof Error ? err.message : String(err)}`
          );
        }
        break;
      }

      case 'deleteProfile': {
        if (!msg.profileId) return;
        this.configManager.deleteProfile(msg.profileId);
        this.localState = this.configManager.loadLocalState();
        this.pushStateToWebview();
        break;
      }

      case 'applyProfile': {
        if (msg.profileId) {
          await this.applyContextProfile(msg.profileId);
        }
        break;
      }

      case 'dismissNudge': {
        if (msg.serverName) {
          this.localState = this.configManager.dismissIdleNudge(msg.serverName);
          this.pushStateToWebview();
        }
        break;
      }

      case 'exportBundle': {
        await this.exportTeamBundleInteractive();
        break;
      }

      case 'importBundle': {
        await this.importTeamBundleInteractive();
        break;
      }
    }
  }

  public async applyContextProfile(profileId: string): Promise<void> {
    this.suppressWatcherUntil = Date.now() + 1000;
    try {
      const { enabledNames, pausedNames } = this.configManager.applyProfile(profileId);
      this.reloadConfigsFromDisk();
      this.updateStatusBar();
      this.pushStateToWebview();

      void vscode.window.setStatusBarMessage(
        `MCP Pulse: Profile applied (${enabledNames.length} active, ${pausedNames.length} paused).`,
        3500
      );

      // Probe newly enabled servers that have not been probed yet
      const needsProbe = this.servers.filter(
        (s) => !s.disabled && (!this.probeResults.has(s.name) || this.probeResults.get(s.name)?.status === 'disabled')
      );
      if (needsProbe.length > 0) {
        await this.probeAllServers();
      }
    } catch (err) {
      void vscode.window.showErrorMessage(
        `MCP Pulse failed to apply profile: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  public async switchProfileQuickPick(): Promise<void> {
    this.reloadConfigsFromDisk();
    const items: Array<vscode.QuickPickItem & { profileId: string }> = [
      {
        label: '$(check-all) All Active',
        description: `Enable all ${this.servers.length} configured MCP servers`,
        profileId: '__all__',
      },
      {
        label: '$(circle-slash) Minimal (0 MCP)',
        description: 'Pause all MCP servers for 0 tok/turn overhead',
        profileId: '__minimal__',
      },
      ...this.localState.profiles.map((p) => ({
        label: `$(layers) ${p.name}`,
        description: `${p.enabledServers.length} active server(s): ${p.enabledServers.join(', ') || 'none'}`,
        profileId: p.id,
      })),
    ];

    const picked = await vscode.window.showQuickPick(items, {
      placeHolder: 'Select an MCP Context Profile to switch active servers in 1 click',
    });
    if (picked) {
      await this.applyContextProfile(picked.profileId);
    }
  }

  public async exportTeamBundleInteractive(): Promise<void> {
    const bundle = this.configManager.exportSanitizedBundle(vscode.workspace.isTrusted);
    const defaultDir = this.getWorkspaceRoot() || os.homedir();
    const defaultUri = vscode.Uri.file(path.join(defaultDir, 'mcp-pulse.bundle.json'));

    const saveUri = await vscode.window.showSaveDialog({
      defaultUri,
      filters: { 'MCP Pulse Bundle': ['json'] },
      saveLabel: 'Export Sanitized Bundle',
    });
    if (!saveUri) return;

    fs.writeFileSync(saveUri.fsPath, JSON.stringify(bundle, null, 2) + '\n', 'utf8');
    void vscode.window.showInformationMessage(
      `MCP Pulse: Exported ${bundle.servers.length} server(s) with secrets sanitized to \${ENV_VAR} placeholders.`
    );
  }

  public async importTeamBundleInteractive(): Promise<void> {
    const uris = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { 'MCP Pulse Bundle': ['json'] },
      openLabel: 'Import MCP Bundle',
    });
    if (!uris || uris.length === 0) return;

    try {
      const rawText = fs.readFileSync(uris[0].fsPath, 'utf8');
      const availableTargets = this.configManager
        .getClientTargets()
        .filter((t) => t.available && (t.exists || t.id === 'claude-global' || t.id === 'codex-global'))
        .map((t) => t.id);
      const targetClients: ClientTargetId[] =
        availableTargets.length > 0 ? availableTargets : ['claude-global'];

      this.suppressWatcherUntil = Date.now() + 1000;
      const { importedServers, importedProfiles } = this.configManager.importSanitizedBundle(
        rawText,
        targetClients
      );

      this.reloadConfigsFromDisk();
      this.updateStatusBar();
      this.pushStateToWebview();
      void vscode.window.showInformationMessage(
        `MCP Pulse: Imported ${importedServers.length} server(s)${importedProfiles > 0 ? ` and ${importedProfiles} profile(s)` : ''}.`
      );
      await this.probeAllServers();
    } catch (err) {
      void vscode.window.showErrorMessage(
        `MCP Pulse failed to import bundle: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  private reloadConfigsFromDisk(): void {
    this.configManager.setWorkspaceRoot(this.getWorkspaceRoot());
    const includeWorkspace = vscode.workspace.isTrusted;
    this.servers = this.configManager.loadAllServers(includeWorkspace);
    this.localState = this.configManager.syncEnabledTimestamps(this.servers);

    // Prune stale probe results and recompute token filters for existing probes
    const validNames = new Set(this.servers.map((s) => s.name));
    for (const key of Array.from(this.probeResults.keys())) {
      if (!validNames.has(key)) {
        this.probeResults.delete(key);
      }
    }
    for (const srv of this.servers) {
      const existingProbe = this.probeResults.get(srv.name);
      if (existingProbe && existingProbe.rawTools.length > 0) {
        this.probeResults.set(srv.name, recomputeProbeMetrics(existingProbe, srv));
      }
    }
  }

  private computeIdleNudges(uiServers: DashboardWebviewPayload['servers']): IdleServerNudge[] {
    const warnThreshold = this.getSchemaTokenWarning();
    const idleDaysTarget = this.getIdleHeavyDays();
    const now = Date.now();
    const nudges: IdleServerNudge[] = [];

    for (const srv of uiServers) {
      if (srv.disabled) continue;
      const probe = this.probeResults.get(srv.name);
      if (!probe || probe.activeTokens < warnThreshold) continue;

      const dismissedAt = this.localState.dismissedNudges[srv.name] || 0;
      if (now - dismissedAt < 24 * 60 * 60 * 1000) {
        continue;
      }

      if (srv.enabledDays >= idleDaysTarget) {
        nudges.push({
          serverName: srv.name,
          activeTokens: probe.activeTokens,
          enabledDays: srv.enabledDays,
          reason: `Enabled for ${srv.enabledDays}d adding ${formatTokenCount(probe.activeTokens)} tok/turn. Pause until needed?`,
        });
      }
    }
    return nudges;
  }

  private pushStateToWebview(): void {
    if (!this.webviewView || !this.webviewView.visible) {
      return;
    }

    const probesObj: Record<string, ServerProbeResult> = {};
    for (const [k, v] of this.probeResults.entries()) {
      probesObj[k] = v;
    }

    const uiServers = this.servers.map((s) =>
      this.configManager.toUiSafeServer(s, this.localState)
    );

    const payload: DashboardWebviewPayload = {
      servers: uiServers,
      probes: probesObj,
      presets: MCP_PRESETS,
      targets: this.configManager.getClientTargets(),
      runtimes: checkStandardRuntimes(),
      profiles: this.localState.profiles,
      activeProfileId: this.localState.activeProfileId,
      idleNudges: this.computeIdleNudges(uiServers),
      schemaTokenWarning: this.getSchemaTokenWarning(),
      contextWindowTokens: this.getContextWindowTokens(),
      probeTimeoutMs: this.getProbeTimeoutMs(),
      isProbingAll: this.isProbingAll,
      workspaceTrusted: vscode.workspace.isTrusted,
    };

    void this.webviewView.webview.postMessage({
      type: 'state',
      payload,
    });
  }

  private updateStatusBar(): void {
    const warnThreshold = this.getSchemaTokenWarning();
    const activeServers = this.servers.filter((s) => !s.disabled);

    let okCount = 0;
    let errorCount = 0;
    let probingCount = 0;
    let totalActiveTokens = 0;
    let totalUnfilteredTokens = 0;

    for (const srv of activeServers) {
      const p = this.probeResults.get(srv.name);
      if (!p) continue;
      if (p.status === 'ok') okCount++;
      else if (p.status === 'error' || p.status === 'timeout') errorCount++;
      else if (p.status === 'probing') probingCount++;
      totalActiveTokens += p.activeTokens;
      totalUnfilteredTokens += p.totalTokens;
    }

    if (this.isProbingAll || probingCount > 0) {
      this.statusBarItem.text = `$(sync~spin) MCP: ${okCount}/${activeServers.length} OK • ${formatTokenCount(totalActiveTokens)} tok/turn`;
      this.statusBarItem.backgroundColor = undefined;
    } else {
      this.statusBarItem.text = `$(plug) MCP: ${okCount}/${activeServers.length} OK • ${formatTokenCount(totalActiveTokens)} tok/turn`;
      if (errorCount > 0) {
        this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
      } else if (
        Array.from(this.probeResults.values()).some((p) => p.activeTokens >= warnThreshold)
      ) {
        this.statusBarItem.backgroundColor = new vscode.ThemeColor(
          'statusBarItem.warningBackground'
        );
      } else {
        this.statusBarItem.backgroundColor = undefined;
      }
    }

    this.statusBarItem.tooltip = this.buildRichHoverMarkdown(
      okCount,
      activeServers.length,
      totalActiveTokens,
      totalUnfilteredTokens,
      warnThreshold
    );
  }

  private buildRichHoverMarkdown(
    okCount: number,
    activeTotal: number,
    totalActiveTokens: number,
    totalUnfilteredTokens: number,
    warnThreshold: number
  ): vscode.MarkdownString {
    const md = new vscode.MarkdownString('', true);
    md.isTrusted = true;
    md.supportThemeIcons = true;

    const ctxWin = this.getContextWindowTokens();
    const ctxPct = ((totalActiveTokens / Math.max(8000, ctxWin)) * 100).toFixed(1);
    md.appendMarkdown(
      `### $(plug) MCP Pulse — ${okCount}/${activeTotal} Healthy • ${formatTokenCount(totalActiveTokens)} tok/turn (${ctxPct}% of ${formatTokenCount(ctxWin)})\n\n`
    );

    if (this.servers.length === 0) {
      md.appendMarkdown(`_No local MCP servers detected in Codex, Claude Code, Gemini CLI, VS Code, or Cursor._\n\n`);
    } else {
      md.appendMarkdown(`| Server | Status | Startup | Tools | Tokens/Turn |\n`);
      md.appendMarkdown(`| :--- | :--- | ---: | ---: | ---: |\n`);

      const crashedDetails: Array<{ name: string; detail: string }> = [];

      for (const srv of this.servers) {
        const p = this.probeResults.get(srv.name);
        const nameCell = `**${escapeMarkdownTableCell(srv.name)}** \`${srv.transport}\``;

        let statusCell = '$(circle-outline) Idle';
        if (srv.disabled) {
          statusCell = '$(circle-slash) Off';
        } else if (p) {
          if (p.status === 'ok') statusCell = '$(pass) OK';
          else if (p.status === 'probing') statusCell = '$(sync~spin) Probing';
          else if (p.status === 'timeout') statusCell = '$(watch) Timeout';
          else if (p.status === 'error') statusCell = '$(error) Error';
        }

        const startupCell = p && p.startupMs !== null ? `${p.startupMs} ms` : '—';
        const toolsCell = p && p.status === 'ok' ? `${p.activeToolCount}/${p.totalToolCount}` : '—';
        const warnIcon = p && p.activeTokens >= warnThreshold ? ' $(warning)' : '';
        const tokCell =
          p && p.status === 'ok' ? `${formatTokenCount(p.activeTokens)} tok${warnIcon}` : '—';

        md.appendMarkdown(
          `| ${nameCell} | ${statusCell} | ${startupCell} | ${toolsCell} | ${tokCell} |\n`
        );

        if (p && (p.status === 'error' || p.status === 'timeout')) {
          const snippet = (p.stderr || p.errorMessage || 'Unknown probe failure')
            .trim()
            .slice(0, 260);
          crashedDetails.push({ name: srv.name, detail: snippet });
        }
      }

      const saved = Math.max(0, totalUnfilteredTokens - totalActiveTokens);
      if (saved > 0) {
        md.appendMarkdown(
          `\n$(sparkle) Tool filters saving **${formatTokenCount(saved)} tok/turn** across active servers.\n`
        );
      }

      if (crashedDetails.length > 0) {
        md.appendMarkdown(`\n---\n**Diagnostics (\`stderr\` / error):**\n\n`);
        for (const item of crashedDetails.slice(0, 3)) {
          const safeCode = item.detail.replace(/```/g, "'''");
          md.appendMarkdown(`\`${escapeMarkdownTableCell(item.name)}\`:\n\`\`\`text\n${safeCode}\n\`\`\`\n`);
        }
      }
    }

    md.appendMarkdown(
      `\n---\n[$(sync) Re-Probe](command:${CMD_PROBE_ALL}) &nbsp;&nbsp;•&nbsp;&nbsp; [$(layers) Switch Profile](command:${CMD_SWITCH_PROFILE}) &nbsp;&nbsp;•&nbsp;&nbsp; [$(add) Add MCP](command:${CMD_ADD_SERVER}) &nbsp;&nbsp;•&nbsp;&nbsp; [$(settings-gear) Manager](command:${CMD_OPEN_DASHBOARD})\n`
    );

    return md;
  }

  private registerWatchers(): void {
    const patterns = [
      '**/.mcp.json',
      '**/.vscode/mcp.json',
      '**/.cursor/mcp.json',
      '**/.codex/config.toml',
      '**/.gemini/settings.json',
    ];

    for (const glob of patterns) {
      const watcher = vscode.workspace.createFileSystemWatcher(glob);
      const onChange = () => this.scheduleExternalConfigReload();
      watcher.onDidCreate(onChange, null, this.disposables);
      watcher.onDidChange(onChange, null, this.disposables);
      watcher.onDidDelete(onChange, null, this.disposables);
      this.disposables.push(watcher);
    }

    this.disposables.push(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('mcpPulse')) {
          this.updateStatusBar();
          this.pushStateToWebview();
        }
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        this.scheduleExternalConfigReload(true);
      }),
      vscode.workspace.onDidGrantWorkspaceTrust(() => {
        this.scheduleExternalConfigReload(true);
      })
    );
  }

  private scheduleExternalConfigReload(reprobe: boolean = false): void {
    if (Date.now() < this.suppressWatcherUntil) {
      return;
    }
    if (this.reloadDebounceTimer) {
      clearTimeout(this.reloadDebounceTimer);
    }
    this.reloadDebounceTimer = setTimeout(() => {
      this.reloadConfigsFromDisk();
      this.updateStatusBar();
      this.pushStateToWebview();
      if (reprobe) {
        void this.probeAllServers();
      }
    }, 400);
  }

  private getWorkspaceRoot(): string | null {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      return null;
    }
    return folders[0].uri.fsPath;
  }

  private getProbeTimeoutMs(): number {
    return vscode.workspace
      .getConfiguration('mcpPulse')
      .get<number>('probeTimeoutMs', 5000);
  }

  private getSchemaTokenWarning(): number {
    return vscode.workspace
      .getConfiguration('mcpPulse')
      .get<number>('schemaTokenWarning', 4000);
  }

  private getContextWindowTokens(): number {
    return vscode.workspace
      .getConfiguration('mcpPulse')
      .get<number>('contextWindowTokens', 200000);
  }

  private getIdleHeavyDays(): number {
    return vscode.workspace
      .getConfiguration('mcpPulse')
      .get<number>('idleHeavyDays', 3);
  }

  public dispose(): void {
    if (this.reloadDebounceTimer) {
      clearTimeout(this.reloadDebounceTimer);
    }
    this.statusBarItem.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

let controller: McpPulseController | undefined;

export function activate(context: vscode.ExtensionContext): void {
  controller = new McpPulseController();

  context.subscriptions.push(
    controller,
    vscode.window.registerWebviewViewProvider(VIEW_ID, controller, {
      webviewOptions: { retainContextWhenHidden: false },
    }),
    vscode.commands.registerCommand(CMD_PROBE_ALL, async () => {
      await controller?.probeAllServers();
    }),
    vscode.commands.registerCommand(CMD_ADD_SERVER, async () => {
      await controller?.openDashboard(true);
    }),
    vscode.commands.registerCommand(CMD_OPEN_DASHBOARD, async () => {
      await controller?.openDashboard(false);
    }),
    vscode.commands.registerCommand(CMD_SWITCH_PROFILE, async () => {
      await controller?.switchProfileQuickPick();
    }),
    vscode.commands.registerCommand(CMD_EXPORT_BUNDLE, async () => {
      await controller?.exportTeamBundleInteractive();
    }),
    vscode.commands.registerCommand(CMD_IMPORT_BUNDLE, async () => {
      await controller?.importTeamBundleInteractive();
    })
  );

  void controller.initialize();
}

export function deactivate(): void {
  controller?.dispose();
  controller = undefined;
}
