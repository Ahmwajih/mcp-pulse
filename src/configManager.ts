import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { MCP_PRESETS, McpServerPreset, McpTransportType } from './presets';

export type ClientTargetId =
  | 'codex-global'
  | 'codex-workspace'
  | 'claude-global'
  | 'claude-workspace'
  | 'gemini-global'
  | 'gemini-workspace'
  | 'vscode-workspace'
  | 'cursor-workspace';

export interface ClientTargetDescriptor {
  id: ClientTargetId;
  label: string;
  shortLabel: string;
  family: 'codex' | 'claude' | 'gemini' | 'vscode' | 'cursor';
  scope: 'global' | 'workspace';
  format: 'toml' | 'json';
  filePath: string | null;
  available: boolean;
  exists: boolean;
}

export interface RawServerConfig {
  name: string;
  transport: McpTransportType;
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
  headers?: Record<string, string>;
  enabledTools?: string[];
  disabledTools?: string[];
  disabled?: boolean;
}

export interface UnifiedMcpServer {
  name: string;
  transport: McpTransportType;
  command?: string;
  args: string[];
  url?: string;
  env: Record<string, string>;
  headers: Record<string, string>;
  enabledTools?: string[];
  disabledTools?: string[];
  disabled: boolean;
  clients: ClientTargetId[];
  clientPaths: Record<string, string>;
}

export interface MaskedEnvEntry {
  key: string;
  value: string;
  isSecret: boolean;
  maskedPreview: string;
}

export interface ServerEnvHealth {
  status: 'ok' | 'missing' | 'none';
  configuredCount: number;
  requiredCount: number;
  missingKeys: string[];
}

export interface McpProfile {
  id: string;
  name: string;
  enabledServers: string[];
  enabledToolsByServer?: Record<string, string[]>;
  createdAt: number;
}

export interface McpPulseLocalState {
  activeProfileId: string | null;
  profiles: McpProfile[];
  enabledSince: Record<string, number>;
  dismissedNudges: Record<string, number>;
}

export interface SanitizedServerBundleItem {
  name: string;
  transport: McpTransportType;
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
  headers?: Record<string, string>;
  enabledTools?: string[];
  disabledTools?: string[];
}

export interface SanitizedConfigBundle {
  schema: 'mcp-pulse-bundle/v1';
  exportedAt: string;
  servers: SanitizedServerBundleItem[];
  profiles?: McpProfile[];
}

export interface UiSafeServer {
  name: string;
  transport: McpTransportType;
  command?: string;
  args: string[];
  url?: string;
  env: MaskedEnvEntry[];
  headers: MaskedEnvEntry[];
  enabledTools?: string[];
  disabledTools?: string[];
  disabled: boolean;
  clients: ClientTargetId[];
  clientPaths: Record<string, string>;
  binaryCheck?: PathBinaryCheck;
  envHealth: ServerEnvHealth;
  enabledDays: number;
}

export interface PathBinaryCheck {
  binary: string;
  found: boolean;
  resolvedPath: string | null;
  warning?: string;
}

export const SECRET_MASK_SENTINEL = '••••••••';

export const STANDARD_RUNTIMES = ['npx', 'uvx', 'docker', 'node', 'python'] as const;
export type StandardRuntime = (typeof STANDARD_RUNTIMES)[number];

const SECRET_KEY_PATTERN =
  /(token|key|secret|password|passwd|pwd|auth|credential|pat|bearer|cookie|session|dsn|postgres_url|database_url|connection_string|private)/i;

const SECRET_VALUE_PATTERN =
  /^(ghp_|github_pat_|glsa_|sbp_|sntryu_|sk-|xoxb-|xoxp-|ntn_|secret_|lin_api_|fc-|ctx7sk_|exa-|Bearer\s+|postgres(ql)?:\/\/[^/\s]+:[^@\s]+@)/i;

export function isSecretKeyOrValue(key: string, value: string = ''): boolean {
  if (SECRET_KEY_PATTERN.test(key)) {
    return true;
  }
  if (value && SECRET_VALUE_PATTERN.test(value.trim())) {
    return true;
  }
  return false;
}

export function formatMaskedPreview(value: string): string {
  if (!value) {
    return '';
  }
  if (value.length <= 6) {
    return SECRET_MASK_SENTINEL;
  }
  return `${value.slice(0, 3)}••••${value.slice(-3)}`;
}

export function resolveExecutableOnPath(binary: string): string | null {
  if (!binary || !binary.trim()) {
    return null;
  }
  const trimmed = binary.trim();

  // Direct or relative path
  if (trimmed.includes('/') || trimmed.includes('\\')) {
    try {
      fs.accessSync(trimmed, fs.constants.X_OK);
      return path.resolve(trimmed);
    } catch {
      return null;
    }
  }

  const home = os.homedir();
  const envPath = process.env.PATH || '';
  const extraDirs = [
    path.join(home, '.local', 'bin'),
    path.join(home, '.cargo', 'bin'),
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
  ];
  const searchDirs = [...envPath.split(path.delimiter).filter(Boolean), ...extraDirs];
  const isWin = process.platform === 'win32';
  const extensions = isWin
    ? (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';')
    : [''];

  const candidates = trimmed === 'python' && !isWin ? ['python', 'python3'] : [trimmed];

  for (const candidateName of candidates) {
    for (const dir of searchDirs) {
      for (const ext of extensions) {
        const fullPath = path.join(dir, isWin ? `${candidateName}${ext}` : candidateName);
        try {
          const stat = fs.statSync(fullPath);
          if (stat.isFile()) {
            fs.accessSync(fullPath, isWin ? fs.constants.F_OK : fs.constants.X_OK);
            return fullPath;
          }
        } catch {
          // continue searching
        }
      }
    }
  }

  return null;
}

export function checkStandardRuntimes(): Record<StandardRuntime, PathBinaryCheck> {
  const result = {} as Record<StandardRuntime, PathBinaryCheck>;
  for (const bin of STANDARD_RUNTIMES) {
    result[bin] = checkBinaryOnPath(bin);
  }
  return result;
}

export function checkBinaryOnPath(command: string): PathBinaryCheck {
  const binary = (command || '').trim().split(/\s+/)[0] || '';
  if (!binary) {
    return {
      binary: '',
      found: false,
      resolvedPath: null,
      warning: 'No command binary specified.',
    };
  }
  const resolvedPath = resolveExecutableOnPath(binary);
  if (resolvedPath) {
    return {
      binary,
      found: true,
      resolvedPath,
    };
  }
  return {
    binary,
    found: false,
    resolvedPath: null,
    warning: `"${binary}" was not found on your local PATH. Install it or specify an absolute executable path.`,
  };
}

// ---------------------------------------------------------------------------
// Zero-Dependency Codex TOML Parser & Surgical Updater for [mcp_servers.*]
// ---------------------------------------------------------------------------

function stripTomlComments(line: string): string {
  let inDouble = false;
  let inSingle = false;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inDouble && ch === '\\') {
      escaped = true;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inDouble && !inSingle && ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function unescapeTomlString(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    const inner = trimmed.slice(1, -1);
    let out = '';
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === '\\' && i + 1 < inner.length) {
        const next = inner[i + 1];
        i++;
        switch (next) {
          case 'n': out += '\n'; break;
          case 'r': out += '\r'; break;
          case 't': out += '\t'; break;
          case '"': out += '"'; break;
          case '\\': out += '\\'; break;
          default: out += next; break;
        }
      } else {
        out += inner[i];
      }
    }
    return out;
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inDouble = false;
  let inSingle = false;
  let escaped = false;
  let bracketDepth = 0;
  let braceDepth = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (inDouble && ch === '\\') {
      current += ch;
      escaped = true;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (!inDouble && !inSingle) {
      if (ch === '[') bracketDepth++;
      else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === ',' && bracketDepth === 0 && braceDepth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) {
    parts.push(current.trim());
  }
  return parts;
}

function parseTomlKeySegments(headerInner: string): string[] {
  const segments: string[] = [];
  let current = '';
  let inDouble = false;
  let inSingle = false;
  let escaped = false;

  for (let i = 0; i < headerInner.length; i++) {
    const ch = headerInner[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (inDouble && ch === '\\') {
      current += ch;
      escaped = true;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (!inDouble && !inSingle && ch === '.') {
      segments.push(unescapeTomlString(current));
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) {
    segments.push(unescapeTomlString(current));
  }
  return segments;
}

function parseTomlValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return unescapeTomlString(trimmed);
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevelCommas(inner).map((item) => String(parseTomlValue(item)));
  }
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const inner = trimmed.slice(1, -1).trim();
    const obj: Record<string, string> = {};
    if (!inner) return obj;
    for (const pair of splitTopLevelCommas(inner)) {
      const eqIdx = pair.indexOf('=');
      if (eqIdx !== -1) {
        const k = unescapeTomlString(pair.slice(0, eqIdx));
        const v = parseTomlValue(pair.slice(eqIdx + 1));
        obj[k] = String(v ?? '');
      }
    }
    return obj;
  }
  return trimmed;
}

function countBracketDelta(line: string): number {
  let delta = 0;
  let inDouble = false;
  let inSingle = false;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inDouble && ch === '\\') {
      escaped = true;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inDouble && !inSingle) {
      if (ch === '[' || ch === '{') delta++;
      else if (ch === ']' || ch === '}') delta--;
    }
  }
  return delta;
}

export function parseCodexTomlMcpServers(content: string): Record<string, RawServerConfig> {
  const servers: Record<string, RawServerConfig> = {};
  const lines = content.split(/\r?\n/);

  let currentSection: string[] = [];
  let pendingSection: string[] = [];
  let pendingKey: string | null = null;
  let pendingValueBuffer = '';
  let openBracketBalance = 0;

  const applyKeyValue = (section: string[], key: string, value: unknown) => {
    if (section[0] !== 'mcp_servers' || !section[1]) {
      return;
    }
    const serverName = section[1];
    if (!servers[serverName]) {
      servers[serverName] = {
        name: serverName,
        transport: 'stdio',
        args: [],
        env: {},
        headers: {},
      };
    }
    const target = servers[serverName];

    if (section.length === 2) {
      if (key === 'command' && typeof value === 'string') {
        target.command = value;
      } else if (key === 'args' && Array.isArray(value)) {
        target.args = value.map(String);
      } else if ((key === 'url' || key === 'http_url') && typeof value === 'string') {
        target.url = value;
        target.transport = 'http';
      } else if (key === 'type' && (value === 'http' || value === 'sse')) {
        target.transport = 'http';
      } else if (key === 'enabled' && typeof value === 'boolean') {
        target.disabled = !value;
      } else if (key === 'disabled' && typeof value === 'boolean') {
        target.disabled = value;
      } else if (key === 'enabled_tools' && Array.isArray(value)) {
        target.enabledTools = value.map(String);
      } else if (key === 'disabled_tools' && Array.isArray(value)) {
        target.disabledTools = value.map(String);
      } else if (key === 'env' && value && typeof value === 'object' && !Array.isArray(value)) {
        target.env = { ...(target.env || {}), ...(value as Record<string, string>) };
      } else if (
        (key === 'http_headers' || key === 'headers') &&
        value &&
        typeof value === 'object' &&
        !Array.isArray(value)
      ) {
        target.headers = { ...(target.headers || {}), ...(value as Record<string, string>) };
      }
    } else if (section.length === 3 && section[2] === 'env') {
      target.env = target.env || {};
      target.env[key] = String(value ?? '');
    } else if (section.length === 3 && (section[2] === 'http_headers' || section[2] === 'headers')) {
      target.headers = target.headers || {};
      target.headers[key] = String(value ?? '');
    }
  };

  for (const rawLine of lines) {
    const cleaned = stripTomlComments(rawLine).trim();
    if (!cleaned) {
      continue;
    }

    if (pendingKey !== null) {
      pendingValueBuffer += ' ' + cleaned;
      openBracketBalance += countBracketDelta(cleaned);
      if (openBracketBalance <= 0) {
        applyKeyValue(pendingSection, pendingKey, parseTomlValue(pendingValueBuffer));
        pendingKey = null;
        pendingValueBuffer = '';
        openBracketBalance = 0;
      }
      continue;
    }

    // Table header [foo.bar] (ignoring [[array_of_tables]] gracefully)
    if (cleaned.startsWith('[') && cleaned.endsWith(']')) {
      const isArrayTable = cleaned.startsWith('[[') && cleaned.endsWith(']]');
      const inner = isArrayTable ? cleaned.slice(2, -2).trim() : cleaned.slice(1, -1).trim();
      currentSection = parseTomlKeySegments(inner);
      if (currentSection[0] === 'mcp_servers' && currentSection[1] && !servers[currentSection[1]]) {
        servers[currentSection[1]] = {
          name: currentSection[1],
          transport: 'stdio',
          args: [],
          env: {},
          headers: {},
        };
      }
      continue;
    }

    const eqIdx = findTopLevelEquals(cleaned);
    if (eqIdx !== -1) {
      const rawKey = cleaned.slice(0, eqIdx).trim();
      const rawVal = cleaned.slice(eqIdx + 1).trim();
      const keySegments = parseTomlKeySegments(rawKey);
      const delta = countBracketDelta(rawVal);

      const effectiveSection =
        keySegments.length > 1
          ? [...currentSection, ...keySegments.slice(0, -1)]
          : currentSection;
      const leafKey = keySegments[keySegments.length - 1] || rawKey;

      if (delta > 0) {
        pendingSection = effectiveSection;
        pendingKey = leafKey;
        pendingValueBuffer = rawVal;
        openBracketBalance = delta;
      } else {
        applyKeyValue(effectiveSection, leafKey, parseTomlValue(rawVal));
      }
    }
  }

  for (const srv of Object.values(servers)) {
    if (srv.url && !srv.command) {
      srv.transport = 'http';
    }
  }

  return servers;
}

function findTopLevelEquals(line: string): number {
  let inDouble = false;
  let inSingle = false;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inDouble && ch === '\\') {
      escaped = true;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (!inDouble && !inSingle && ch === '=') {
      return i;
    }
  }
  return -1;
}

function formatTomlKey(key: string): string {
  if (/^[A-Za-z0-9_-]+$/.test(key)) {
    return key;
  }
  return escapeTomlString(key);
}

function escapeTomlString(val: string): string {
  const escaped = val
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

function formatTomlStringArray(items: string[]): string {
  return `[${items.map((item) => escapeTomlString(item)).join(', ')}]`;
}

function removeServerFromCodexToml(content: string, serverName: string): string {
  const lines = content.split(/\r?\n/);
  const keptLines: string[] = [];
  let skippingTargetSection = false;
  let multilineBracketBalance = 0;

  for (const rawLine of lines) {
    const cleaned = stripTomlComments(rawLine).trim();

    if (multilineBracketBalance > 0) {
      multilineBracketBalance = Math.max(0, multilineBracketBalance + countBracketDelta(cleaned));
      if (!skippingTargetSection) {
        keptLines.push(rawLine);
      }
      continue;
    }

    if (cleaned.startsWith('[') && cleaned.endsWith(']')) {
      const isArrayTable = cleaned.startsWith('[[') && cleaned.endsWith(']]');
      const inner = isArrayTable ? cleaned.slice(2, -2).trim() : cleaned.slice(1, -1).trim();
      const segs = parseTomlKeySegments(inner);
      if (segs[0] === 'mcp_servers' && segs[1] === serverName) {
        skippingTargetSection = true;
        continue;
      } else {
        skippingTargetSection = false;
      }
    } else if (cleaned) {
      const eqIdx = findTopLevelEquals(cleaned);
      if (eqIdx !== -1) {
        const rhs = cleaned.slice(eqIdx + 1).trim();
        const delta = countBracketDelta(rhs);
        if (delta > 0) {
          multilineBracketBalance = delta;
        }
      }
    }

    if (!skippingTargetSection) {
      keptLines.push(rawLine);
    }
  }

  // Collapse 3+ consecutive blank lines
  return keptLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
}

function serializeServerToCodexToml(server: RawServerConfig): string {
  const key = formatTomlKey(server.name);
  const out: string[] = [`[mcp_servers.${key}]`];

  if (server.transport === 'http' && server.url) {
    out.push(`url = ${escapeTomlString(server.url)}`);
  } else if (server.command) {
    out.push(`command = ${escapeTomlString(server.command)}`);
    if (server.args && server.args.length > 0) {
      out.push(`args = ${formatTomlStringArray(server.args)}`);
    }
  }

  if (server.disabled) {
    out.push(`enabled = false`);
  }

  if (server.enabledTools && server.enabledTools.length > 0) {
    out.push(`enabled_tools = ${formatTomlStringArray(server.enabledTools)}`);
  }
  if (server.disabledTools && server.disabledTools.length > 0) {
    out.push(`disabled_tools = ${formatTomlStringArray(server.disabledTools)}`);
  }

  const envEntries = Object.entries(server.env || {}).filter(([k, v]) => k.trim() && v !== '');
  if (envEntries.length > 0) {
    out.push('');
    out.push(`[mcp_servers.${key}.env]`);
    for (const [k, v] of envEntries) {
      out.push(`${formatTomlKey(k)} = ${escapeTomlString(v)}`);
    }
  }

  const headerEntries = Object.entries(server.headers || {}).filter(([k, v]) => k.trim() && v !== '');
  if (headerEntries.length > 0) {
    out.push('');
    out.push(`[mcp_servers.${key}.http_headers]`);
    for (const [k, v] of headerEntries) {
      out.push(`${formatTomlKey(k)} = ${escapeTomlString(v)}`);
    }
  }

  return out.join('\n');
}

export function upsertCodexTomlServer(existingContent: string, server: RawServerConfig): string {
  const base = removeServerFromCodexToml(existingContent, server.name);
  const block = serializeServerToCodexToml(server);
  if (!base.trim()) {
    return `${block}\n`;
  }
  return `${base}\n\n${block}\n`;
}

export function deleteCodexTomlServer(existingContent: string, serverName: string): string {
  const base = removeServerFromCodexToml(existingContent, serverName);
  return base ? `${base}\n` : '';
}

// ---------------------------------------------------------------------------
// Multi-Client Config Manager
// ---------------------------------------------------------------------------

export class ConfigManager {
  private workspaceRoot: string | null;
  private homeDir: string;

  constructor(workspaceRoot: string | null, homeDir: string = os.homedir()) {
    this.workspaceRoot = workspaceRoot;
    this.homeDir = homeDir;
  }

  public setWorkspaceRoot(workspaceRoot: string | null): void {
    this.workspaceRoot = workspaceRoot;
  }

  public getClientTargets(): ClientTargetDescriptor[] {
    const ws = this.workspaceRoot;
    const mkTarget = (
      id: ClientTargetId,
      label: string,
      shortLabel: string,
      family: ClientTargetDescriptor['family'],
      scope: 'global' | 'workspace',
      format: 'toml' | 'json',
      filePath: string | null
    ): ClientTargetDescriptor => ({
      id,
      label,
      shortLabel,
      family,
      scope,
      format,
      filePath,
      available: filePath !== null,
      exists: filePath !== null && fs.existsSync(filePath),
    });

    return [
      mkTarget(
        'codex-global',
        'Codex (~/.codex/config.toml)',
        'Codex Global',
        'codex',
        'global',
        'toml',
        path.join(this.homeDir, '.codex', 'config.toml')
      ),
      mkTarget(
        'codex-workspace',
        'Codex (.codex/config.toml)',
        'Codex Project',
        'codex',
        'workspace',
        'toml',
        ws ? path.join(ws, '.codex', 'config.toml') : null
      ),
      mkTarget(
        'claude-global',
        'Claude Code (~/.claude.json)',
        'Claude Global',
        'claude',
        'global',
        'json',
        path.join(this.homeDir, '.claude.json')
      ),
      mkTarget(
        'claude-workspace',
        'Claude Code (.mcp.json)',
        'Claude Project',
        'claude',
        'workspace',
        'json',
        ws ? path.join(ws, '.mcp.json') : null
      ),
      mkTarget(
        'gemini-global',
        'Gemini CLI (~/.gemini/settings.json)',
        'Gemini Global',
        'gemini',
        'global',
        'json',
        path.join(this.homeDir, '.gemini', 'settings.json')
      ),
      mkTarget(
        'gemini-workspace',
        'Gemini CLI (.gemini/settings.json)',
        'Gemini Project',
        'gemini',
        'workspace',
        'json',
        ws ? path.join(ws, '.gemini', 'settings.json') : null
      ),
      mkTarget(
        'vscode-workspace',
        'VS Code (.vscode/mcp.json)',
        'VS Code',
        'vscode',
        'workspace',
        'json',
        ws ? path.join(ws, '.vscode', 'mcp.json') : null
      ),
      mkTarget(
        'cursor-workspace',
        'Cursor (.cursor/mcp.json)',
        'Cursor',
        'cursor',
        'workspace',
        'json',
        ws ? path.join(ws, '.cursor', 'mcp.json') : null
      ),
    ];
  }

  public getWatchPaths(): string[] {
    return this.getClientTargets()
      .map((t) => t.filePath)
      .filter((p): p is string => Boolean(p));
  }

  public loadAllServers(includeWorkspace: boolean = true): UnifiedMcpServer[] {
    const merged = new Map<string, UnifiedMcpServer>();
    const targets = this.getClientTargets();

    for (const target of targets) {
      if (!target.available || !target.filePath || !target.exists) {
        continue;
      }
      if (!includeWorkspace && target.scope === 'workspace') {
        continue;
      }

      const rawMap = this.readTargetServers(target);
      for (const [name, raw] of Object.entries(rawMap)) {
        const existing = merged.get(name);
        if (!existing) {
          merged.set(name, {
            name,
            transport: raw.transport,
            command: raw.command,
            args: [...(raw.args || [])],
            url: raw.url,
            env: { ...(raw.env || {}) },
            headers: { ...(raw.headers || {}) },
            enabledTools: raw.enabledTools ? [...raw.enabledTools] : undefined,
            disabledTools: raw.disabledTools ? [...raw.disabledTools] : undefined,
            disabled: Boolean(raw.disabled),
            clients: [target.id],
            clientPaths: { [target.id]: target.filePath },
          });
        } else {
          if (!existing.clients.includes(target.id)) {
            existing.clients.push(target.id);
          }
          existing.clientPaths[target.id] = target.filePath;
          // Workspace overrides global fields when present
          if (target.scope === 'workspace') {
            if (raw.command) existing.command = raw.command;
            if (raw.args && raw.args.length > 0) existing.args = [...raw.args];
            if (raw.url) {
              existing.url = raw.url;
              existing.transport = 'http';
            }
          } else {
            if (!existing.command && raw.command) existing.command = raw.command;
            if (existing.args.length === 0 && raw.args?.length) existing.args = [...raw.args];
            if (!existing.url && raw.url) existing.url = raw.url;
          }
          existing.env = { ...existing.env, ...(raw.env || {}) };
          existing.headers = { ...existing.headers, ...(raw.headers || {}) };
          if (raw.enabledTools && raw.enabledTools.length > 0) {
            existing.enabledTools = [...raw.enabledTools];
          }
          if (raw.disabledTools && raw.disabledTools.length > 0) {
            existing.disabledTools = [...raw.disabledTools];
          }
        }
      }
    }

    return Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  public toUiSafeServer(server: UnifiedMcpServer, localState?: McpPulseLocalState): UiSafeServer {
    const state = localState || this.loadLocalState();
    const maskRecord = (rec: Record<string, string>): MaskedEnvEntry[] =>
      Object.entries(rec).map(([key, val]) => {
        const secret = isSecretKeyOrValue(key, val);
        return {
          key,
          value: secret && val ? SECRET_MASK_SENTINEL : val,
          isSecret: secret,
          maskedPreview: secret ? formatMaskedPreview(val) : val,
        };
      });

    const sinceTs = state.enabledSince[server.name];
    const enabledDays =
      !server.disabled && sinceTs
        ? Math.max(0, Math.floor((Date.now() - sinceTs) / (24 * 60 * 60 * 1000)))
        : 0;

    return {
      name: server.name,
      transport: server.transport,
      command: server.command,
      args: [...server.args],
      url: server.url,
      env: maskRecord(server.env),
      headers: maskRecord(server.headers),
      enabledTools: server.enabledTools ? [...server.enabledTools] : undefined,
      disabledTools: server.disabledTools ? [...server.disabledTools] : undefined,
      disabled: server.disabled,
      clients: [...server.clients],
      clientPaths: { ...server.clientPaths },
      binaryCheck:
        server.transport === 'stdio' && server.command
          ? checkBinaryOnPath(server.command)
          : undefined,
      envHealth: this.computeServerEnvHealth(server),
      enabledDays,
    };
  }

  public matchPresetForServer(server: UnifiedMcpServer): McpServerPreset | undefined {
    const lowerName = server.name.toLowerCase();
    const byId = MCP_PRESETS.find(
      (p) => p.id.toLowerCase() === lowerName || p.serverKey.toLowerCase() === lowerName
    );
    if (byId) return byId;

    const joinedArgs = (server.args || []).join(' ').toLowerCase();
    for (const p of MCP_PRESETS) {
      if (p.transport === 'http' && p.url && server.url && server.url.includes(new URL(p.url).hostname)) {
        return p;
      }
      if (p.args && p.args.length > 0) {
        const pkgArg = p.args.find((a) => !a.startsWith('-') && a !== '.');
        if (pkgArg) {
          const cleanPkg = pkgArg.replace(/@latest$/i, '').toLowerCase();
          if (cleanPkg && joinedArgs.includes(cleanPkg)) {
            return p;
          }
        }
      }
    }
    return undefined;
  }

  public computeServerEnvHealth(server: UnifiedMcpServer): ServerEnvHealth {
    const preset = this.matchPresetForServer(server);
    const requiredSet = new Set<string>();
    if (preset) {
      for (const req of preset.requiredEnv) {
        if (!req.optional) {
          requiredSet.add(req.name);
        }
      }
    }
    for (const k of Object.keys(server.env || {})) {
      if (k.trim()) {
        requiredSet.add(k.trim());
      }
    }

    if (requiredSet.size === 0) {
      return { status: 'none', configuredCount: 0, requiredCount: 0, missingKeys: [] };
    }

    const missingKeys: string[] = [];
    let configuredCount = 0;

    const hasBearerHeader = Boolean(
      server.headers?.Authorization || server.headers?.authorization
    );

    for (const key of requiredSet) {
      const rawVal = (server.env?.[key] ?? '').trim();
      const placeholderMatch = /^\$\{([A-Za-z0-9_]+)\}$/.exec(rawVal);
      const effectiveVal = placeholderMatch
        ? (process.env[placeholderMatch[1]] ?? '').trim()
        : rawVal || (process.env[key] ?? '').trim();

      if (effectiveVal) {
        configuredCount++;
      } else if (server.transport === 'http' && hasBearerHeader && /(api_key|token|auth)/i.test(key)) {
        configuredCount++;
      } else {
        missingKeys.push(key);
      }
    }

    return {
      status: missingKeys.length > 0 ? 'missing' : 'ok',
      configuredCount,
      requiredCount: requiredSet.size,
      missingKeys,
    };
  }

  // -------------------------------------------------------------------------
  // Context Profiles, Idle Tracking & Sanitized Team Bundles
  // -------------------------------------------------------------------------

  private getStateFilePath(): string {
    return path.join(this.homeDir, '.mcp-pulse', 'state.json');
  }

  public loadLocalState(): McpPulseLocalState {
    const statePath = this.getStateFilePath();
    const fallback: McpPulseLocalState = {
      activeProfileId: null,
      profiles: [],
      enabledSince: {},
      dismissedNudges: {},
    };
    if (!fs.existsSync(statePath)) {
      return fallback;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8')) as Partial<McpPulseLocalState>;
      return {
        activeProfileId: typeof parsed.activeProfileId === 'string' ? parsed.activeProfileId : null,
        profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
        enabledSince:
          parsed.enabledSince && typeof parsed.enabledSince === 'object' ? parsed.enabledSince : {},
        dismissedNudges:
          parsed.dismissedNudges && typeof parsed.dismissedNudges === 'object'
            ? parsed.dismissedNudges
            : {},
      };
    } catch {
      return fallback;
    }
  }

  public saveLocalState(state: McpPulseLocalState): void {
    const statePath = this.getStateFilePath();
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  }

  public syncEnabledTimestamps(servers: UnifiedMcpServer[]): McpPulseLocalState {
    const state = this.loadLocalState();
    let changed = false;
    const now = Date.now();
    const currentNames = new Set(servers.map((s) => s.name));

    for (const srv of servers) {
      if (!srv.disabled) {
        if (!state.enabledSince[srv.name]) {
          state.enabledSince[srv.name] = now;
          changed = true;
        }
      } else if (state.enabledSince[srv.name]) {
        delete state.enabledSince[srv.name];
        changed = true;
      }
    }

    for (const key of Object.keys(state.enabledSince)) {
      if (!currentNames.has(key)) {
        delete state.enabledSince[key];
        changed = true;
      }
    }

    if (changed) {
      this.saveLocalState(state);
    }
    return state;
  }

  public dismissIdleNudge(serverName: string): McpPulseLocalState {
    const state = this.loadLocalState();
    state.dismissedNudges[serverName] = Date.now();
    this.saveLocalState(state);
    return state;
  }

  public saveCurrentProfile(profileName: string, servers: UnifiedMcpServer[]): McpProfile {
    const cleanName = profileName.trim();
    if (!cleanName) {
      throw new Error('Profile name cannot be empty.');
    }
    const state = this.loadLocalState();
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'profile';
    const existingIdx = state.profiles.findIndex(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase() || p.id === slug
    );

    const enabledServers = servers.filter((s) => !s.disabled).map((s) => s.name);
    const enabledToolsByServer: Record<string, string[]> = {};
    for (const srv of servers) {
      if (srv.enabledTools && srv.enabledTools.length > 0) {
        enabledToolsByServer[srv.name] = [...srv.enabledTools];
      }
    }

    const profile: McpProfile = {
      id: existingIdx >= 0 ? state.profiles[existingIdx].id : `${slug}-${Date.now().toString(36).slice(-4)}`,
      name: cleanName,
      enabledServers,
      enabledToolsByServer:
        Object.keys(enabledToolsByServer).length > 0 ? enabledToolsByServer : undefined,
      createdAt: Date.now(),
    };

    if (existingIdx >= 0) {
      state.profiles[existingIdx] = profile;
    } else {
      state.profiles.push(profile);
    }
    state.activeProfileId = profile.id;
    this.saveLocalState(state);
    return profile;
  }

  public deleteProfile(profileId: string): void {
    const state = this.loadLocalState();
    state.profiles = state.profiles.filter((p) => p.id !== profileId);
    if (state.activeProfileId === profileId) {
      state.activeProfileId = null;
    }
    this.saveLocalState(state);
  }

  public applyProfile(profileId: string): { enabledNames: string[]; pausedNames: string[] } {
    const servers = this.loadAllServers(true);
    const state = this.loadLocalState();

    let targetEnabledSet: Set<string>;
    let toolsOverride: Record<string, string[]> | undefined;

    if (profileId === '__all__') {
      targetEnabledSet = new Set(servers.map((s) => s.name));
    } else if (profileId === '__minimal__') {
      targetEnabledSet = new Set();
    } else {
      const found = state.profiles.find((p) => p.id === profileId);
      if (!found) {
        throw new Error(`Profile "${profileId}" not found.`);
      }
      targetEnabledSet = new Set(found.enabledServers);
      toolsOverride = found.enabledToolsByServer;
    }

    const enabledNames: string[] = [];
    const pausedNames: string[] = [];

    for (const srv of servers) {
      const shouldEnable = targetEnabledSet.has(srv.name);
      const nextDisabled = !shouldEnable;
      const nextTools =
        toolsOverride && toolsOverride[srv.name] ? toolsOverride[srv.name] : srv.enabledTools;

      if (srv.disabled !== nextDisabled || nextTools !== srv.enabledTools) {
        this.saveServer(
          {
            name: srv.name,
            transport: srv.transport,
            command: srv.command,
            args: srv.args,
            url: srv.url,
            env: srv.env,
            headers: srv.headers,
            enabledTools: nextTools,
            disabledTools: srv.disabledTools,
            disabled: nextDisabled,
          },
          srv.clients
        );
      }

      if (shouldEnable) enabledNames.push(srv.name);
      else pausedNames.push(srv.name);
    }

    state.activeProfileId = profileId;
    this.saveLocalState(state);
    return { enabledNames, pausedNames };
  }

  public exportSanitizedBundle(includeWorkspace: boolean = true): SanitizedConfigBundle {
    const servers = this.loadAllServers(includeWorkspace);
    const state = this.loadLocalState();

    const sanitizedServers: SanitizedServerBundleItem[] = servers.map((srv) => {
      const cleanEnv: Record<string, string> = {};
      for (const [k, v] of Object.entries(srv.env || {})) {
        cleanEnv[k] = isSecretKeyOrValue(k, v) ? `\${${k}}` : v;
      }

      const cleanHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(srv.headers || {})) {
        const envPlaceholder = k.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
        cleanHeaders[k] = isSecretKeyOrValue(k, v) ? `\${${envPlaceholder}}` : v;
      }

      const item: SanitizedServerBundleItem = {
        name: srv.name,
        transport: srv.transport,
      };
      if (srv.transport === 'stdio') {
        item.command = srv.command;
        if (srv.args.length > 0) item.args = [...srv.args];
      } else if (srv.url) {
        item.url = srv.url;
      }
      if (Object.keys(cleanEnv).length > 0) item.env = cleanEnv;
      if (Object.keys(cleanHeaders).length > 0) item.headers = cleanHeaders;
      if (srv.enabledTools && srv.enabledTools.length > 0) item.enabledTools = [...srv.enabledTools];
      if (srv.disabledTools && srv.disabledTools.length > 0) item.disabledTools = [...srv.disabledTools];
      return item;
    });

    return {
      schema: 'mcp-pulse-bundle/v1',
      exportedAt: new Date().toISOString(),
      servers: sanitizedServers,
      profiles: state.profiles.length > 0 ? state.profiles : undefined,
    };
  }

  public importSanitizedBundle(
    jsonText: string,
    targetClients: ClientTargetId[]
  ): { importedServers: string[]; importedProfiles: number } {
    const parsed = JSON.parse(jsonText) as Partial<SanitizedConfigBundle>;
    if (!parsed || !Array.isArray(parsed.servers)) {
      throw new Error('Invalid MCP Pulse bundle: expected a "servers" array.');
    }

    const existingMap = new Map(this.loadAllServers(true).map((s) => [s.name, s]));
    const importedServers: string[] = [];

    for (const item of parsed.servers) {
      if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
      const existing = existingMap.get(item.name.trim());

      const mergedEnv: Record<string, string> = {};
      for (const [k, v] of Object.entries(item.env || {})) {
        const isPlaceholder = typeof v === 'string' && /^\$\{[A-Za-z0-9_]+\}$/.test(v.trim());
        if (isPlaceholder) {
          // Preserve real secret on disk if user already configured it locally; else leave empty so envHealth flags Missing KEY
          mergedEnv[k] = existing?.env?.[k] || '';
        } else {
          mergedEnv[k] = String(v ?? '');
        }
      }

      const mergedHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(item.headers || {})) {
        const isPlaceholder = typeof v === 'string' && /^\$\{[A-Za-z0-9_]+\}$/.test(v.trim());
        if (isPlaceholder) {
          if (existing?.headers?.[k]) {
            mergedHeaders[k] = existing.headers[k];
          }
        } else {
          mergedHeaders[k] = String(v ?? '');
        }
      }

      const clientsToWrite =
        existing && existing.clients.length > 0
          ? Array.from(new Set([...existing.clients, ...targetClients]))
          : targetClients;

      this.saveServer(
        {
          name: item.name.trim(),
          transport: item.transport === 'http' ? 'http' : 'stdio',
          command: item.command,
          args: Array.isArray(item.args) ? item.args.map(String) : [],
          url: item.url,
          env: mergedEnv,
          headers: mergedHeaders,
          enabledTools: Array.isArray(item.enabledTools) ? item.enabledTools.map(String) : undefined,
          disabledTools: Array.isArray(item.disabledTools) ? item.disabledTools.map(String) : undefined,
          disabled: existing ? existing.disabled : false,
        },
        clientsToWrite
      );
      importedServers.push(item.name.trim());
    }

    let importedProfiles = 0;
    if (Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
      const state = this.loadLocalState();
      for (const incomingProf of parsed.profiles) {
        if (!incomingProf || !incomingProf.name || !Array.isArray(incomingProf.enabledServers)) continue;
        const idx = state.profiles.findIndex(
          (p) => p.name.toLowerCase() === incomingProf.name.toLowerCase()
        );
        if (idx >= 0) {
          state.profiles[idx] = incomingProf;
        } else {
          state.profiles.push(incomingProf);
        }
        importedProfiles++;
      }
      this.saveLocalState(state);
    }

    return { importedServers, importedProfiles };
  }

  public saveServer(
    config: RawServerConfig,
    selectedClients: ClientTargetId[],
    previousName?: string
  ): { binaryCheck?: PathBinaryCheck; updatedFiles: string[] } {
    const existingAll = this.loadAllServers(true);
    const prevRecord =
      existingAll.find((s) => s.name === (previousName || config.name)) ||
      existingAll.find((s) => s.name === config.name);

    // Unmask preserved secrets from existing config on disk
    const resolvedEnv: Record<string, string> = {};
    for (const [k, v] of Object.entries(config.env || {})) {
      if (!k.trim()) continue;
      if (v === SECRET_MASK_SENTINEL && prevRecord?.env[k]) {
        resolvedEnv[k.trim()] = prevRecord.env[k];
      } else if (v !== SECRET_MASK_SENTINEL) {
        resolvedEnv[k.trim()] = v;
      }
    }

    const resolvedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(config.headers || {})) {
      if (!k.trim()) continue;
      if (v === SECRET_MASK_SENTINEL && prevRecord?.headers[k]) {
        resolvedHeaders[k.trim()] = prevRecord.headers[k];
      } else if (v !== SECRET_MASK_SENTINEL) {
        resolvedHeaders[k.trim()] = v;
      }
    }

    // Auto-populate Authorization Bearer header for HTTP servers with API key env vars if no Authorization header is set
    if (config.transport === 'http' && !resolvedHeaders['Authorization'] && !resolvedHeaders['authorization']) {
      for (const [envKey, envVal] of Object.entries(resolvedEnv)) {
        if (envVal && /(api_key|access_token|auth_token|bearer)/i.test(envKey)) {
          resolvedHeaders['Authorization'] = envVal.startsWith('Bearer ') ? envVal : `Bearer ${envVal}`;
          break;
        }
      }
    }

    const normalized: RawServerConfig = {
      name: config.name.trim(),
      transport: config.transport,
      command: config.transport === 'stdio' ? (config.command || '').trim() : undefined,
      args: config.transport === 'stdio' ? (config.args || []).filter((a) => a.length > 0) : undefined,
      url: config.transport === 'http' ? (config.url || '').trim() : undefined,
      env: resolvedEnv,
      headers: resolvedHeaders,
      enabledTools: config.enabledTools && config.enabledTools.length > 0 ? [...config.enabledTools] : undefined,
      disabledTools: config.disabledTools && config.disabledTools.length > 0 ? [...config.disabledTools] : undefined,
      disabled: Boolean(config.disabled),
    };

    const binaryCheck =
      normalized.transport === 'stdio' && normalized.command
        ? checkBinaryOnPath(normalized.command)
        : undefined;

    const targetsById = new Map(this.getClientTargets().map((t) => [t.id, t]));
    const updatedFiles: string[] = [];

    // If renamed or deselected from previously owned clients, clean up old entries
    if (prevRecord) {
      for (const oldClientId of prevRecord.clients) {
        const target = targetsById.get(oldClientId);
        if (!target || !target.available || !target.filePath) continue;
        if (previousName && previousName !== normalized.name) {
          this.removeServerFromTarget(target, previousName);
          if (!updatedFiles.includes(target.filePath)) updatedFiles.push(target.filePath);
        } else if (!selectedClients.includes(oldClientId)) {
          this.removeServerFromTarget(target, prevRecord.name);
          if (!updatedFiles.includes(target.filePath)) updatedFiles.push(target.filePath);
        }
      }
    }

    // Write to all selected clients
    for (const clientId of selectedClients) {
      const target = targetsById.get(clientId);
      if (!target || !target.available || !target.filePath) {
        continue;
      }
      this.writeServerToTarget(target, normalized);
      if (!updatedFiles.includes(target.filePath)) {
        updatedFiles.push(target.filePath);
      }
    }

    return { binaryCheck, updatedFiles };
  }

  public syncServerAcrossClients(serverName: string, targetClients: ClientTargetId[]): string[] {
    const existing = this.loadAllServers(true).find((s) => s.name === serverName);
    if (!existing) {
      throw new Error(`Server "${serverName}" not found.`);
    }
    const { updatedFiles } = this.saveServer(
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
        disabled: existing.disabled,
      },
      targetClients
    );
    return updatedFiles;
  }

  public updateServerToolsFilter(
    serverName: string,
    enabledTools: string[] | undefined,
    disabledTools?: string[] | undefined
  ): string[] {
    const existing = this.loadAllServers(true).find((s) => s.name === serverName);
    if (!existing) {
      throw new Error(`Server "${serverName}" not found.`);
    }
    const { updatedFiles } = this.saveServer(
      {
        name: existing.name,
        transport: existing.transport,
        command: existing.command,
        args: existing.args,
        url: existing.url,
        env: existing.env,
        headers: existing.headers,
        enabledTools: enabledTools && enabledTools.length > 0 ? enabledTools : undefined,
        disabledTools: disabledTools && disabledTools.length > 0 ? disabledTools : undefined,
        disabled: existing.disabled,
      },
      existing.clients
    );
    return updatedFiles;
  }

  public deleteServer(serverName: string, clientsToRemove?: ClientTargetId[]): string[] {
    const existing = this.loadAllServers(true).find((s) => s.name === serverName);
    if (!existing) {
      return [];
    }
    const targetsById = new Map(this.getClientTargets().map((t) => [t.id, t]));
    const removeIds = clientsToRemove || existing.clients;
    const updatedFiles: string[] = [];

    for (const clientId of removeIds) {
      const target = targetsById.get(clientId);
      if (!target || !target.available || !target.filePath || !target.exists) {
        continue;
      }
      this.removeServerFromTarget(target, serverName);
      updatedFiles.push(target.filePath);
    }

    return updatedFiles;
  }

  // -------------------------------------------------------------------------
  // Per-Format Readers & Writers
  // -------------------------------------------------------------------------

  private readTargetServers(target: ClientTargetDescriptor): Record<string, RawServerConfig> {
    if (!target.filePath || !fs.existsSync(target.filePath)) {
      return {};
    }
    try {
      const rawText = fs.readFileSync(target.filePath, 'utf8');
      if (!rawText.trim()) {
        return {};
      }
      if (target.format === 'toml') {
        return parseCodexTomlMcpServers(rawText);
      }
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const rootKey = target.family === 'vscode' ? 'servers' : 'mcpServers';
      const mergedEntries: Record<string, unknown> = {};
      const topContainer = parsed[rootKey];
      if (topContainer && typeof topContainer !== 'string' && typeof topContainer === 'object' && !Array.isArray(topContainer)) {
        Object.assign(mergedEntries, topContainer as Record<string, unknown>);
      }
      // Claude Code also stores workspace-local servers under ~/.claude.json -> projects[workspaceRoot].mcpServers
      if (
        target.id === 'claude-global' &&
        this.workspaceRoot &&
        parsed.projects &&
        typeof parsed.projects === 'object' &&
        !Array.isArray(parsed.projects)
      ) {
        const projEntry = (parsed.projects as Record<string, unknown>)[this.workspaceRoot];
        if (projEntry && typeof projEntry === 'object' && !Array.isArray(projEntry)) {
          const projMcp = (projEntry as Record<string, unknown>).mcpServers;
          if (projMcp && typeof projMcp === 'object' && !Array.isArray(projMcp)) {
            Object.assign(mergedEntries, projMcp as Record<string, unknown>);
          }
        }
      }
      if (Object.keys(mergedEntries).length === 0) {
        return {};
      }
      const out: Record<string, RawServerConfig> = {};
      for (const [name, entry] of Object.entries(mergedEntries)) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const obj = entry as Record<string, unknown>;

        const urlVal =
          typeof obj.httpUrl === 'string'
            ? obj.httpUrl
            : typeof obj.url === 'string'
              ? obj.url
              : typeof obj.serverUrl === 'string'
                ? obj.serverUrl
                : undefined;
        const commandVal = typeof obj.command === 'string' ? obj.command : undefined;
        const transport: McpTransportType =
          urlVal && !commandVal
            ? 'http'
            : obj.type === 'http' || obj.type === 'sse'
              ? 'http'
              : 'stdio';

        const argsVal = Array.isArray(obj.args) ? obj.args.map(String) : [];
        const envVal = this.toStringRecord(obj.env);
        const headersVal = this.toStringRecord(obj.headers ?? obj.httpHeaders);

        const enabledToolsRaw = obj.enabled_tools ?? obj.enabledTools ?? obj.includeTools;
        const disabledToolsRaw = obj.disabled_tools ?? obj.disabledTools ?? obj.excludeTools;

        out[name] = {
          name,
          transport,
          command: commandVal,
          args: argsVal,
          url: urlVal,
          env: envVal,
          headers: headersVal,
          enabledTools: Array.isArray(enabledToolsRaw) ? enabledToolsRaw.map(String) : undefined,
          disabledTools: Array.isArray(disabledToolsRaw) ? disabledToolsRaw.map(String) : undefined,
          disabled: obj.disabled === true || obj.enabled === false,
        };
      }
      return out;
    } catch {
      return {};
    }
  }

  private writeServerToTarget(target: ClientTargetDescriptor, server: RawServerConfig): void {
    if (!target.filePath) return;
    const dir = path.dirname(target.filePath);
    fs.mkdirSync(dir, { recursive: true });

    if (target.format === 'toml') {
      let existing = '';
      if (fs.existsSync(target.filePath)) {
        existing = fs.readFileSync(target.filePath, 'utf8');
        fs.copyFileSync(target.filePath, `${target.filePath}.bak`);
      }
      const updated = upsertCodexTomlServer(existing, server);
      fs.writeFileSync(target.filePath, updated, 'utf8');
      return;
    }

    const doc = this.readJsonDocument(target.filePath);
    const rootKey = target.family === 'vscode' ? 'servers' : 'mcpServers';
    const currentServers =
      doc[rootKey] && typeof doc[rootKey] === 'object' && !Array.isArray(doc[rootKey])
        ? (doc[rootKey] as Record<string, unknown>)
        : {};

    currentServers[server.name] = this.serializeJsonEntry(target.family, server);
    doc[rootKey] = currentServers;
    fs.writeFileSync(target.filePath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  }

  private removeServerFromTarget(target: ClientTargetDescriptor, serverName: string): void {
    if (!target.filePath || !fs.existsSync(target.filePath)) return;

    if (target.format === 'toml') {
      const existing = fs.readFileSync(target.filePath, 'utf8');
      fs.copyFileSync(target.filePath, `${target.filePath}.bak`);
      const updated = deleteCodexTomlServer(existing, serverName);
      fs.writeFileSync(target.filePath, updated, 'utf8');
      return;
    }

    const doc = this.readJsonDocument(target.filePath);
    const rootKey = target.family === 'vscode' ? 'servers' : 'mcpServers';
    if (doc[rootKey] && typeof doc[rootKey] === 'object' && !Array.isArray(doc[rootKey])) {
      const map = doc[rootKey] as Record<string, unknown>;
      delete map[serverName];
      doc[rootKey] = map;
      fs.writeFileSync(target.filePath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
    }
  }

  private serializeJsonEntry(
    family: ClientTargetDescriptor['family'],
    server: RawServerConfig
  ): Record<string, unknown> {
    const entry: Record<string, unknown> = {};

    if (server.transport === 'http') {
      if (family === 'gemini') {
        entry.httpUrl = server.url || '';
      } else if (family === 'vscode') {
        entry.type = 'http';
        entry.url = server.url || '';
      } else if (family === 'claude') {
        entry.type = 'http';
        entry.url = server.url || '';
      } else {
        entry.url = server.url || '';
      }

      if (server.headers && Object.keys(server.headers).length > 0) {
        entry.headers = { ...server.headers };
      }
      if (server.env && Object.keys(server.env).length > 0) {
        entry.env = { ...server.env };
      }
    } else {
      if (family === 'vscode' || family === 'claude') {
        entry.type = 'stdio';
      }
      entry.command = server.command || '';
      entry.args = server.args || [];
      if (server.env && Object.keys(server.env).length > 0) {
        entry.env = { ...server.env };
      }
    }

    if (server.disabled) {
      entry.disabled = true;
    }

    if (server.enabledTools && server.enabledTools.length > 0) {
      entry.enabled_tools = [...server.enabledTools];
      if (family === 'gemini') {
        entry.includeTools = [...server.enabledTools];
      }
    }

    if (server.disabledTools && server.disabledTools.length > 0) {
      entry.disabled_tools = [...server.disabledTools];
      if (family === 'gemini') {
        entry.excludeTools = [...server.disabledTools];
      }
    }

    return entry;
  }

  private readJsonDocument(filePath: string): Record<string, unknown> {
    if (!fs.existsSync(filePath)) {
      return {};
    }
    try {
      const text = fs.readFileSync(filePath, 'utf8');
      if (!text.trim()) return {};
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private toStringRecord(input: unknown): Record<string, string> {
    const out: Record<string, string> = {};
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return out;
    }
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (v !== undefined && v !== null) {
        out[k] = String(v);
      }
    }
    return out;
  }
}
