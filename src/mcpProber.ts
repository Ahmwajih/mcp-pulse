import { spawn, ChildProcess } from 'child_process';
import * as http from 'http';
import * as https from 'https';
import * as os from 'os';
import { performance } from 'perf_hooks';
import { resolveExecutableOnPath, UnifiedMcpServer } from './configManager';

export const MAX_CONCURRENT_PROBES = 3;
const MAX_STDERR_BYTES = 4096;
const MAX_STDOUT_BUFFER_BYTES = 4 * 1024 * 1024; // 4 MB safety cap per ephemeral probe

export interface RawMcpTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
  annotations?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface InspectedMcpTool {
  name: string;
  description: string;
  tokens: number;
  sharePct: number;
  isTopHog?: boolean;
  enabled: boolean;
  readOnlyHint?: boolean;
}

export type ProbeStatus = 'ok' | 'error' | 'timeout' | 'disabled' | 'probing' | 'idle';

export interface ServerProbeResult {
  serverName: string;
  status: ProbeStatus;
  startupMs: number | null;
  totalMs: number | null;
  serverInfo?: { name?: string; version?: string };
  tools: InspectedMcpTool[];
  rawTools: RawMcpTool[];
  totalTokens: number;
  activeTokens: number;
  top3SharePct: number;
  activeToolCount: number;
  totalToolCount: number;
  errorMessage?: string;
  stderr?: string;
  probedAt: number;
}

export function calculateToolSchemaTokens(tool: RawMcpTool): number {
  return Math.ceil(JSON.stringify(tool).length / 3.7);
}

export function isToolEnabledForServer(
  toolName: string,
  enabledTools?: string[],
  disabledTools?: string[]
): boolean {
  if (enabledTools && enabledTools.length > 0) {
    if (!enabledTools.includes(toolName)) {
      return false;
    }
  }
  if (disabledTools && disabledTools.length > 0) {
    if (disabledTools.includes(toolName)) {
      return false;
    }
  }
  return true;
}

export function buildInspectedTools(
  rawTools: RawMcpTool[],
  server: Pick<UnifiedMcpServer, 'disabled' | 'enabledTools' | 'disabledTools'>
): {
  tools: InspectedMcpTool[];
  totalTokens: number;
  activeTokens: number;
  top3SharePct: number;
  activeToolCount: number;
} {
  let totalTokens = 0;
  let activeTokens = 0;
  let activeToolCount = 0;

  const prelim = rawTools.map((raw) => {
    const tokens = calculateToolSchemaTokens(raw);
    totalTokens += tokens;
    const enabled =
      !server.disabled &&
      isToolEnabledForServer(raw.name, server.enabledTools, server.disabledTools);
    if (enabled) {
      activeTokens += tokens;
      activeToolCount++;
    }
    const readOnlyHint =
      raw.annotations && typeof raw.annotations === 'object'
        ? Boolean((raw.annotations as Record<string, unknown>).readOnlyHint)
        : undefined;

    return {
      name: String(raw.name || 'unnamed_tool'),
      description: typeof raw.description === 'string' ? raw.description : '',
      tokens,
      enabled,
      readOnlyHint,
    };
  });

  // Identify Top 3 token hogs when server has >= 4 tools (or top 1 when >= 2 tools)
  const sortedByTokens = [...prelim].sort((a, b) => b.tokens - a.tokens);
  const hogCount = prelim.length >= 4 ? 3 : prelim.length >= 2 ? 1 : 0;
  const topHogNames = new Set(
    sortedByTokens
      .slice(0, hogCount)
      .filter((t) => t.tokens >= 220)
      .map((t) => t.name)
  );
  const top3Tokens = sortedByTokens.slice(0, Math.min(3, sortedByTokens.length)).reduce((s, t) => s + t.tokens, 0);
  const top3SharePct = totalTokens > 0 ? Math.min(100, Math.round((top3Tokens / totalTokens) * 100)) : 0;

  const tools: InspectedMcpTool[] = prelim.map((item) => ({
    ...item,
    sharePct: totalTokens > 0 ? Math.round((item.tokens / totalTokens) * 100) : 0,
    isTopHog: topHogNames.has(item.name),
  }));

  return {
    tools,
    totalTokens,
    activeTokens: server.disabled ? 0 : activeTokens,
    top3SharePct,
    activeToolCount: server.disabled ? 0 : activeToolCount,
  };
}

export function recomputeProbeMetrics(
  previous: ServerProbeResult,
  server: Pick<UnifiedMcpServer, 'disabled' | 'enabledTools' | 'disabledTools'>
): ServerProbeResult {
  const computed = buildInspectedTools(previous.rawTools, server);
  return {
    ...previous,
    status: server.disabled ? 'disabled' : previous.status === 'disabled' ? 'idle' : previous.status,
    tools: computed.tools,
    totalTokens: computed.totalTokens,
    activeTokens: computed.activeTokens,
    top3SharePct: computed.top3SharePct,
    activeToolCount: computed.activeToolCount,
    totalToolCount: previous.rawTools.length,
  };
}

class Semaphore {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly maxConcurrency: number) {}

  public async acquire(): Promise<void> {
    if (this.active < this.maxConcurrency) {
      this.active++;
      return;
    }
    await new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
  }

  public release(): void {
    const next = this.queue.shift();
    if (next) {
      next();
    } else {
      this.active = Math.max(0, this.active - 1);
    }
  }
}

interface JsonRpcMessage {
  jsonrpc?: string;
  id?: number | string;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string; data?: unknown };
}

export class McpProber {
  private readonly semaphore = new Semaphore(MAX_CONCURRENT_PROBES);

  public async probeAll(
    servers: UnifiedMcpServer[],
    timeoutMs: number,
    workspaceRoot: string | null,
    onServerUpdate?: (result: ServerProbeResult) => void
  ): Promise<Map<string, ServerProbeResult>> {
    const results = new Map<string, ServerProbeResult>();

    await Promise.all(
      servers.map(async (server) => {
        const res = await this.probeServer(server, timeoutMs, workspaceRoot);
        results.set(server.name, res);
        if (onServerUpdate) {
          onServerUpdate(res);
        }
      })
    );

    return results;
  }

  public async probeServer(
    server: UnifiedMcpServer,
    timeoutMs: number = 5000,
    workspaceRoot: string | null = null
  ): Promise<ServerProbeResult> {
    if (server.disabled) {
      return {
        serverName: server.name,
        status: 'disabled',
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
      };
    }

    await this.semaphore.acquire();
    try {
      if (server.transport === 'http') {
        return await this.probeHttpServer(server, timeoutMs);
      }
      return await this.probeStdioServer(server, timeoutMs, workspaceRoot);
    } finally {
      this.semaphore.release();
    }
  }

  // -------------------------------------------------------------------------
  // Ephemeral STDIO JSON-RPC 2.0 Probe
  // -------------------------------------------------------------------------

  private async probeStdioServer(
    server: UnifiedMcpServer,
    timeoutMs: number,
    workspaceRoot: string | null
  ): Promise<ServerProbeResult> {
    const cmdRaw = (server.command || '').trim();
    if (!cmdRaw) {
      return this.makeErrorResult(server.name, 'error', 'Missing command for stdio MCP server.');
    }

    const resolvedCmd = resolveExecutableOnPath(cmdRaw) || cmdRaw;
    const cmdBase = cmdRaw.split(/[\\/]/).pop()?.toLowerCase() || '';
    const isPackageRunner = cmdBase === 'npx' || cmdBase === 'uvx' || cmdBase === 'docker';
    const effectiveTimeoutMs =
      isPackageRunner && timeoutMs >= 5000 ? Math.max(timeoutMs, 15000) : timeoutMs;
    const cwd = workspaceRoot || os.homedir();
    const mergedEnv: NodeJS.ProcessEnv = {
      ...process.env,
      ...server.env,
    };

    const startTime = performance.now();
    let startupMs: number | null = null;
    let stderrCapture = '';
    let child: ChildProcess | null = null;
    let timer: NodeJS.Timeout | null = null;

    const appendStderr = (chunk: Buffer | string) => {
      if (stderrCapture.length >= MAX_STDERR_BYTES) return;
      const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      stderrCapture = (stderrCapture + text).slice(0, MAX_STDERR_BYTES);
    };

    const killChildSafely = (proc: ChildProcess | null) => {
      if (!proc) return;
      try {
        proc.stdin?.end();
        proc.stdin?.destroy();
        proc.stdout?.destroy();
        proc.stderr?.destroy();
      } catch {
        // ignore stream close errors
      }
      const pid = proc.pid;
      const isPosix = process.platform !== 'win32';
      try {
        if (pid && isPosix) {
          process.kill(-pid, 'SIGTERM');
        } else {
          proc.kill('SIGTERM');
        }
      } catch {
        try {
          proc.kill('SIGTERM');
        } catch {
          // already exited
        }
      }

      const forceKillTimer = setTimeout(() => {
        try {
          if (pid && isPosix) {
            process.kill(-pid, 'SIGKILL');
          } else {
            proc.kill('SIGKILL');
          }
        } catch {
          try {
            proc.kill('SIGKILL');
          } catch {
            // already exited
          }
        }
      }, 200);
      forceKillTimer.unref();
    };

    try {
      const outcome = await new Promise<{
        startupMs: number;
        serverInfo?: { name?: string; version?: string };
        rawTools: RawMcpTool[];
      }>((resolve, reject) => {
        let settled = false;
        const finishResolve = (val: {
          startupMs: number;
          serverInfo?: { name?: string; version?: string };
          rawTools: RawMcpTool[];
        }) => {
          if (settled) return;
          settled = true;
          resolve(val);
        };
        const finishReject = (err: Error & { isTimeout?: boolean }) => {
          if (settled) return;
          settled = true;
          reject(err);
        };

        timer = setTimeout(() => {
          const err = new Error(`Timed out after ${effectiveTimeoutMs}ms waiting for MCP response.`) as Error & {
            isTimeout?: boolean;
          };
          err.isTimeout = true;
          finishReject(err);
        }, effectiveTimeoutMs);

        try {
          child = spawn(resolvedCmd, server.args || [], {
            cwd,
            env: mergedEnv,
            stdio: ['pipe', 'pipe', 'pipe'],
            windowsHide: true,
            detached: process.platform !== 'win32',
          });
        } catch (spawnErr) {
          finishReject(spawnErr instanceof Error ? spawnErr : new Error(String(spawnErr)));
          return;
        }

        const pendingTools: RawMcpTool[] = [];
        let serverInfo: { name?: string; version?: string } | undefined;
        let nextRpcId = 2;
        let pageCount = 0;
        let stdoutBuffer = '';

        const sendRpc = (payload: Record<string, unknown>) => {
          if (!child || !child.stdin || child.stdin.destroyed) return;
          try {
            child.stdin.write(JSON.stringify(payload) + '\n', 'utf8');
          } catch {
            // handled by error/close events
          }
        };

        const handleRpcMessage = (msg: JsonRpcMessage) => {
          if (!msg || typeof msg !== 'object') return;

          if (msg.id === 1) {
            if (msg.error) {
              finishReject(
                new Error(`initialize failed: ${msg.error.message || JSON.stringify(msg.error)}`)
              );
              return;
            }
            startupMs = Math.max(1, Math.round(performance.now() - startTime));
            if (msg.result && typeof msg.result.serverInfo === 'object' && msg.result.serverInfo) {
              const info = msg.result.serverInfo as Record<string, unknown>;
              serverInfo = {
                name: typeof info.name === 'string' ? info.name : undefined,
                version: typeof info.version === 'string' ? info.version : undefined,
              };
            }
            // Complete MCP handshake and request tools/list immediately
            sendRpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
            sendRpc({ jsonrpc: '2.0', id: nextRpcId, method: 'tools/list', params: {} });
            return;
          }

          if (typeof msg.id === 'number' && msg.id >= 2) {
            if (msg.error) {
              // If server declared no tools capability (-32601 Method not found), treat as 0 tools OK
              if (msg.error.code === -32601) {
                finishResolve({
                  startupMs: startupMs ?? Math.max(1, Math.round(performance.now() - startTime)),
                  serverInfo,
                  rawTools: pendingTools,
                });
                return;
              }
              finishReject(
                new Error(`tools/list failed: ${msg.error.message || JSON.stringify(msg.error)}`)
              );
              return;
            }

            const resultObj = msg.result || {};
            if (Array.isArray(resultObj.tools)) {
              for (const t of resultObj.tools) {
                if (t && typeof t === 'object') {
                  pendingTools.push(t as RawMcpTool);
                }
              }
            }

            const nextCursor =
              typeof resultObj.nextCursor === 'string' && resultObj.nextCursor
                ? resultObj.nextCursor
                : null;
            pageCount++;

            if (nextCursor && pageCount < 5) {
              nextRpcId++;
              sendRpc({
                jsonrpc: '2.0',
                id: nextRpcId,
                method: 'tools/list',
                params: { cursor: nextCursor },
              });
            } else {
              finishResolve({
                startupMs: startupMs ?? Math.max(1, Math.round(performance.now() - startTime)),
                serverInfo,
                rawTools: pendingTools,
              });
            }
          }
        };

        const drainStdoutBuffer = () => {
          while (stdoutBuffer.length > 0) {
            // Check Content-Length framing first
            const headerMatch = /^Content-Length:\s*(\d+)\r?\n\r?\n/i.exec(stdoutBuffer);
            if (headerMatch) {
              const byteLen = Number(headerMatch[1]);
              const headerChars = headerMatch[0].length;
              const remainingBuf = Buffer.from(stdoutBuffer.slice(headerChars), 'utf8');
              if (remainingBuf.length < byteLen) {
                break; // Wait for full body
              }
              const bodyStr = remainingBuf.subarray(0, byteLen).toString('utf8');
              stdoutBuffer = remainingBuf.subarray(byteLen).toString('utf8');
              try {
                handleRpcMessage(JSON.parse(bodyStr) as JsonRpcMessage);
              } catch {
                // ignore malformed frame
              }
              continue;
            }

            const newlineIdx = stdoutBuffer.indexOf('\n');
            if (newlineIdx === -1) {
              break;
            }
            const line = stdoutBuffer.slice(0, newlineIdx).trim();
            stdoutBuffer = stdoutBuffer.slice(newlineIdx + 1);
            if (!line || (!line.startsWith('{') && !line.startsWith('['))) {
              continue;
            }
            try {
              const parsed = JSON.parse(line);
              if (Array.isArray(parsed)) {
                for (const item of parsed) {
                  handleRpcMessage(item as JsonRpcMessage);
                }
              } else {
                handleRpcMessage(parsed as JsonRpcMessage);
              }
            } catch {
              // Non-JSON log line emitted to stdout; skip safely
            }
          }
        };

        child.stdout?.on('data', (chunk: Buffer) => {
          if (stdoutBuffer.length > MAX_STDOUT_BUFFER_BYTES) {
            finishReject(new Error('MCP server stdout exceeded 4 MB safety limit.'));
            return;
          }
          stdoutBuffer += chunk.toString('utf8');
          drainStdoutBuffer();
        });

        child.stderr?.on('data', (chunk: Buffer) => {
          appendStderr(chunk);
        });

        child.on('error', (err: NodeJS.ErrnoException) => {
          const msg =
            err.code === 'ENOENT'
              ? `Executable "${cmdRaw}" not found on PATH.`
              : `Failed to spawn "${cmdRaw}": ${err.message}`;
          finishReject(new Error(msg));
        });

        child.on('close', (code, signal) => {
          if (!settled) {
            const reason = signal
              ? `terminated by signal ${signal}`
              : `exited prematurely with code ${code ?? 'unknown'}`;
            finishReject(new Error(`Server process ${reason}.`));
          }
        });

        // Kick off MCP JSON-RPC 2.0 initialize
        sendRpc({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: {
              name: 'mcp-pulse',
              version: '1.0.0',
            },
          },
        });
      });

      const totalMs = Math.max(1, Math.round(performance.now() - startTime));
      const metrics = buildInspectedTools(outcome.rawTools, server);

      return {
        serverName: server.name,
        status: 'ok',
        startupMs: outcome.startupMs,
        totalMs,
        serverInfo: outcome.serverInfo,
        tools: metrics.tools,
        rawTools: outcome.rawTools,
        totalTokens: metrics.totalTokens,
        activeTokens: metrics.activeTokens,
        top3SharePct: metrics.top3SharePct,
        activeToolCount: metrics.activeToolCount,
        totalToolCount: outcome.rawTools.length,
        probedAt: Date.now(),
      };
    } catch (err) {
      const isTimeout = Boolean((err as { isTimeout?: boolean })?.isTimeout);
      const message = err instanceof Error ? err.message : String(err);
      return {
        serverName: server.name,
        status: isTimeout ? 'timeout' : 'error',
        startupMs,
        totalMs: Math.max(1, Math.round(performance.now() - startTime)),
        tools: [],
        rawTools: [],
        totalTokens: 0,
        activeTokens: 0,
        top3SharePct: 0,
        activeToolCount: 0,
        totalToolCount: 0,
        errorMessage: message,
        stderr: stderrCapture.trim() || undefined,
        probedAt: Date.now(),
      };
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
      killChildSafely(child);
    }
  }

  // -------------------------------------------------------------------------
  // Ephemeral HTTP / Streamable-HTTP (SSE) JSON-RPC 2.0 Probe
  // -------------------------------------------------------------------------

  private async probeHttpServer(
    server: UnifiedMcpServer,
    timeoutMs: number
  ): Promise<ServerProbeResult> {
    const rawUrl = (server.url || '').trim();
    if (!rawUrl) {
      return this.makeErrorResult(server.name, 'error', 'Missing URL for HTTP MCP server.');
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return this.makeErrorResult(server.name, 'error', `Invalid URL "${rawUrl}".`);
    }

    const startTime = performance.now();
    const deadline = Date.now() + timeoutMs;

    const customHeaders: Record<string, string> = { ...server.headers };
    if (!customHeaders['Authorization'] && !customHeaders['authorization']) {
      for (const [k, v] of Object.entries(server.env || {})) {
        if (v && /(api_key|access_token|auth_token|bearer)/i.test(k)) {
          customHeaders['Authorization'] = v.startsWith('Bearer ') ? v : `Bearer ${v}`;
          break;
        }
      }
    }

    let sessionId: string | undefined;

    const remainingMs = () => Math.max(250, deadline - Date.now());

    try {
      const initRes = await this.sendHttpJsonRpc(
        parsedUrl,
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'mcp-pulse', version: '1.0.0' },
          },
        },
        customHeaders,
        sessionId,
        remainingMs()
      );

      if (initRes.sessionId) {
        sessionId = initRes.sessionId;
      }

      if (initRes.message?.error) {
        throw new Error(
          `initialize error: ${initRes.message.error.message || JSON.stringify(initRes.message.error)}`
        );
      }

      const startupMs = Math.max(1, Math.round(performance.now() - startTime));
      let serverInfo: { name?: string; version?: string } | undefined;
      if (
        initRes.message?.result &&
        typeof initRes.message.result.serverInfo === 'object' &&
        initRes.message.result.serverInfo
      ) {
        const info = initRes.message.result.serverInfo as Record<string, unknown>;
        serverInfo = {
          name: typeof info.name === 'string' ? info.name : undefined,
          version: typeof info.version === 'string' ? info.version : undefined,
        };
      }

      if (Date.now() >= deadline) {
        const timeoutErr = new Error(`Timed out after ${timeoutMs}ms.`) as Error & {
          isTimeout?: boolean;
        };
        timeoutErr.isTimeout = true;
        throw timeoutErr;
      }

      // Best-effort notifications/initialized (some stateless HTTP MCP endpoints return 202/204)
      await this.sendHttpJsonRpc(
        parsedUrl,
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        customHeaders,
        sessionId,
        remainingMs(),
        true
      ).catch(() => undefined);

      const toolsRes = await this.sendHttpJsonRpc(
        parsedUrl,
        { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
        customHeaders,
        sessionId,
        remainingMs()
      );

      if (toolsRes.message?.error && toolsRes.message.error.code !== -32601) {
        throw new Error(
          `tools/list error: ${toolsRes.message.error.message || JSON.stringify(toolsRes.message.error)}`
        );
      }

      const rawTools: RawMcpTool[] = Array.isArray(toolsRes.message?.result?.tools)
        ? (toolsRes.message!.result!.tools as RawMcpTool[])
        : [];
      const totalMs = Math.max(1, Math.round(performance.now() - startTime));
      const metrics = buildInspectedTools(rawTools, server);

      return {
        serverName: server.name,
        status: 'ok',
        startupMs,
        totalMs,
        serverInfo,
        tools: metrics.tools,
        rawTools,
        totalTokens: metrics.totalTokens,
        activeTokens: metrics.activeTokens,
        top3SharePct: metrics.top3SharePct,
        activeToolCount: metrics.activeToolCount,
        totalToolCount: rawTools.length,
        probedAt: Date.now(),
      };
    } catch (err) {
      const isTimeout = Boolean((err as { isTimeout?: boolean })?.isTimeout);
      return {
        serverName: server.name,
        status: isTimeout ? 'timeout' : 'error',
        startupMs: null,
        totalMs: Math.max(1, Math.round(performance.now() - startTime)),
        tools: [],
        rawTools: [],
        totalTokens: 0,
        activeTokens: 0,
        top3SharePct: 0,
        activeToolCount: 0,
        totalToolCount: 0,
        errorMessage: err instanceof Error ? err.message : String(err),
        probedAt: Date.now(),
      };
    }
  }

  private sendHttpJsonRpc(
    url: URL,
    payload: Record<string, unknown>,
    customHeaders: Record<string, string>,
    sessionId: string | undefined,
    timeoutMs: number,
    isNotification: boolean = false
  ): Promise<{ message?: JsonRpcMessage; sessionId?: string }> {
    return new Promise((resolve, reject) => {
      const body = JSON.stringify(payload);
      const isHttps = url.protocol === 'https:';
      const transport = isHttps ? https : http;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'Content-Length': String(Buffer.byteLength(body, 'utf8')),
        ...customHeaders,
      };
      if (sessionId) {
        headers['Mcp-Session-Id'] = sessionId;
      }

      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutHandle);
        fn();
      };

      const req = transport.request(
        url,
        {
          method: 'POST',
          headers,
        },
        (res) => {
          const status = res.statusCode || 0;
          const respSessionHeader = res.headers['mcp-session-id'];
          const nextSessionId = Array.isArray(respSessionHeader)
            ? respSessionHeader[0]
            : respSessionHeader || sessionId;

          const contentType = String(res.headers['content-type'] || '').toLowerCase();
          let rawData = '';

          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            if (rawData.length < MAX_STDOUT_BUFFER_BYTES) {
              rawData += chunk;
            }
            // For SSE streams, resolve early as soon as we receive a JSON-RPC response event!
            if (!isNotification && contentType.includes('text/event-stream')) {
              const sseMsg = extractJsonRpcFromSse(rawData, payload.id);
              if (sseMsg) {
                res.destroy();
                done(() => resolve({ message: sseMsg, sessionId: nextSessionId }));
              }
            }
          });

          res.on('end', () => {
            if (status >= 400) {
              const snippet = rawData.trim().slice(0, 240);
              done(() =>
                reject(
                  new Error(
                    `HTTP ${status}${snippet ? `: ${snippet}` : ''}`
                  )
                )
              );
              return;
            }

            if (isNotification || status === 202 || status === 204 || !rawData.trim()) {
              done(() => resolve({ sessionId: nextSessionId }));
              return;
            }

            if (contentType.includes('text/event-stream')) {
              const sseMsg = extractJsonRpcFromSse(rawData, payload.id);
              if (sseMsg) {
                done(() => resolve({ message: sseMsg, sessionId: nextSessionId }));
                return;
              }
            }

            try {
              const parsed = JSON.parse(rawData) as JsonRpcMessage;
              done(() => resolve({ message: parsed, sessionId: nextSessionId }));
            } catch {
              const sseFallback = extractJsonRpcFromSse(rawData, payload.id);
              if (sseFallback) {
                done(() => resolve({ message: sseFallback, sessionId: nextSessionId }));
              } else {
                done(() =>
                  reject(new Error(`Invalid JSON-RPC response from ${url.origin}`))
                );
              }
            }
          });

          res.on('error', (err) => {
            done(() => reject(err));
          });
        }
      );

      const timeoutHandle = setTimeout(() => {
        req.destroy();
        const err = new Error(`HTTP request timed out after ${timeoutMs}ms.`) as Error & {
          isTimeout?: boolean;
        };
        err.isTimeout = true;
        done(() => reject(err));
      }, timeoutMs);

      req.on('error', (err) => {
        done(() => reject(err));
      });

      req.write(body);
      req.end();
    });
  }

  private makeErrorResult(
    serverName: string,
    status: 'error' | 'timeout',
    errorMessage: string
  ): ServerProbeResult {
    return {
      serverName,
      status,
      startupMs: null,
      totalMs: 0,
      tools: [],
      rawTools: [],
      totalTokens: 0,
      activeTokens: 0,
      top3SharePct: 0,
      activeToolCount: 0,
      totalToolCount: 0,
      errorMessage,
      probedAt: Date.now(),
    };
  }
}

function extractJsonRpcFromSse(raw: string, expectedId?: unknown): JsonRpcMessage | null {
  const lines = raw.split(/\r?\n/);
  let lastCandidate: JsonRpcMessage | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const jsonPart = trimmed.slice(5).trim();
    if (!jsonPart || !jsonPart.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(jsonPart) as JsonRpcMessage;
      if (expectedId !== undefined && parsed.id === expectedId) {
        return parsed;
      }
      if (parsed.jsonrpc === '2.0') {
        lastCandidate = parsed;
      }
    } catch {
      // ignore partial SSE line
    }
  }

  return lastCandidate;
}
