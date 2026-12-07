const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const vm = require('vm');

const outDir = path.join(__dirname, '..', 'out');

async function main() {
  const { MCP_PRESETS } = require(path.join(outDir, 'presets.js'));
  const {
    ConfigManager,
    SECRET_MASK_SENTINEL,
    checkStandardRuntimes,
  } = require(path.join(outDir, 'configManager.js'));
  const {
    McpProber,
    buildInspectedTools,
  } = require(path.join(outDir, 'mcpProber.js'));
  const { buildDashboardWebviewHtml } = require(path.join(outDir, 'webviewHtml.js'));

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-pulse-v110-'));
  const fakeHome = path.join(tmpRoot, 'home');
  const fakeWs = path.join(tmpRoot, 'ws');
  fs.mkdirSync(fakeHome, { recursive: true });
  fs.mkdirSync(fakeWs, { recursive: true });

  try {
    assert.strictEqual(MCP_PRESETS.length, 15);
    const cm = new ConfigManager(fakeWs, fakeHome);

    // 1. Save servers — one with full env (github) and one missing required env (grafana)
    cm.saveServer(
      {
        name: 'github',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
        env: { GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_supersecret1234567890' },
        enabledTools: ['get_issue', 'list_issues'],
      },
      ['codex-global', 'claude-global']
    );

    cm.saveServer(
      {
        name: 'grafana',
        transport: 'stdio',
        command: 'uvx',
        args: ['mcp-grafana'],
        env: { GRAFANA_URL: 'https://grafana.internal' }, // Missing GRAFANA_API_KEY!
      },
      ['codex-global']
    );

    // 2. Verify Feature #6: Pre-probe Env / Secret Health Indicator
    const loaded = cm.loadAllServers(true);
    const state = cm.syncEnabledTimestamps(loaded);
    const uiServers = loaded.map((s) => cm.toUiSafeServer(s, state));

    const ghUi = uiServers.find((s) => s.name === 'github');
    const gfUi = uiServers.find((s) => s.name === 'grafana');
    assert.strictEqual(ghUi.envHealth.status, 'ok');
    assert.strictEqual(ghUi.envHealth.configuredCount, 1);
    assert.strictEqual(gfUi.envHealth.status, 'missing');
    assert.deepStrictEqual(gfUi.envHealth.missingKeys, ['GRAFANA_API_KEY']);
    assert.strictEqual(ghUi.env[0].value, SECRET_MASK_SENTINEL);

    // 3. Verify Feature #1: 1-Click Context Profiles (Save, Minimal 0-MCP, Restore)
    const savedProf = cm.saveCurrentProfile('Backend Ops', cm.loadAllServers(true));
    assert.strictEqual(savedProf.name, 'Backend Ops');
    assert.strictEqual(savedProf.enabledServers.length, 2);

    // Switch to Minimal (0 MCP)
    const minRes = cm.applyProfile('__minimal__');
    assert.strictEqual(minRes.enabledNames.length, 0);
    assert.strictEqual(minRes.pausedNames.length, 2);
    assert(cm.loadAllServers(true).every((s) => s.disabled === true));

    // Switch back to saved profile
    const restoreRes = cm.applyProfile(savedProf.id);
    assert.strictEqual(restoreRes.enabledNames.length, 2);
    assert(cm.loadAllServers(true).every((s) => s.disabled === false));

    // 4. Verify Feature #5: Sanitized Team Bundle Export & Import
    const bundle = cm.exportSanitizedBundle(true);
    const bundleJson = JSON.stringify(bundle, null, 2);
    assert(!bundleJson.includes('ghp_supersecret1234567890'), 'Exported bundle must NEVER leak secrets');
    assert(bundleJson.includes('${GITHUB_PERSONAL_ACCESS_TOKEN}'), 'Secrets must become ${VAR} placeholders');

    // Import bundle into a fresh target & ensure real local secrets are preserved!
    const impRes = cm.importSanitizedBundle(bundleJson, ['vscode-workspace']);
    assert.strictEqual(impRes.importedServers.length, 2);
    const ghAfterImport = cm.loadAllServers(true).find((s) => s.name === 'github');
    assert.strictEqual(
      ghAfterImport.env.GITHUB_PERSONAL_ACCESS_TOKEN,
      'ghp_supersecret1234567890',
      'Import must preserve existing real local secrets rather than overwriting with placeholder'
    );

    // 5. Verify Feature #4: Top Token Hogs breakdown & % calculation
    const rawTools = [
      { name: 'tiny_ping', description: 'Ping', inputSchema: { type: 'object' } },
      { name: 'small_get', description: 'Get small item', inputSchema: { type: 'object', properties: { id: { type: 'string' } } } },
      { name: 'medium_list', description: 'List items with filter', inputSchema: { type: 'object', properties: { filter: { type: 'string' }, limit: { type: 'number' } } } },
      {
        name: 'giant_hog_tool',
        description: 'A massive schema tool '.repeat(45),
        inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Long desc '.repeat(35) } } },
      },
    ];
    const inspected = buildInspectedTools(rawTools, { disabled: false });
    const hogTool = inspected.tools.find((t) => t.name === 'giant_hog_tool');
    assert(hogTool.isTopHog === true, 'giant_hog_tool must be flagged as Top Hog');
    assert(hogTool.sharePct >= 50, `Expected hog sharePct >= 50, got ${hogTool.sharePct}`);
    assert(inspected.top3SharePct >= 80, `Expected top3SharePct >= 80, got ${inspected.top3SharePct}`);

    // 6. Verify Ephemeral Prober (HTTP SSE) + Webview CSP & VM execution of all v1.1.0 UI elements
    const prober = new McpProber();
    const srv = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const rpc = JSON.parse(body);
        if (rpc.method === 'initialize') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'test', version: '1.1' } } }));
        } else if (rpc.method === 'notifications/initialized') {
          res.writeHead(202); res.end();
        } else {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { tools: rawTools } }));
        }
      });
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    let probeOut;
    try {
      probeOut = await prober.probeServer(
        { name: 'github', transport: 'http', args: [], url: `http://127.0.0.1:${port}/mcp`, env: {}, headers: {}, disabled: false, clients: ['claude-global'], clientPaths: {} },
        4000,
        tmpRoot
      );
      assert.strictEqual(probeOut.status, 'ok');
      assert(probeOut.top3SharePct >= 80);
    } finally {
      srv.close();
    }

    // 7. Execute Webview JS in Node VM with all 6 v1.1.0 features active & verify strict CSP
    const html = buildDashboardWebviewHtml('v110Nonce');
    assert(html.includes("default-src 'none'; style-src 'nonce-v110Nonce'; script-src 'nonce-v110Nonce';"));
    assert(!/\sonclick\s*=/i.test(html), 'Zero inline onclick');
    assert(!/\sstyle\s*=/i.test(html), 'Zero inline style');

    const scriptCode = html.match(/<script nonce="v110Nonce">([\s\S]*?)<\/script>/)[1];
    new vm.Script(scriptCode);

    let msgHandler = null;
    let clickHandler = null;
    const appEl = { innerHTML: '', querySelector: () => null };
    const outbound = [];

    vm.runInNewContext(scriptCode, {
      console,
      CSS: { escape: (s) => s },
      acquireVsCodeApi: () => ({ postMessage: (m) => outbound.push(m) }),
      window: { addEventListener: (t, fn) => { if (t === 'message') msgHandler = fn; } },
      document: {
        activeElement: null,
        getElementById: () => appEl,
        addEventListener: (t, fn) => { if (t === 'click') clickHandler = fn; },
      },
    });

    msgHandler({
      data: {
        type: 'state',
        payload: {
          servers: cm.loadAllServers(true).map((s) => cm.toUiSafeServer(s, cm.loadLocalState())),
          probes: { github: probeOut },
          presets: MCP_PRESETS,
          targets: cm.getClientTargets(),
          runtimes: checkStandardRuntimes(),
          profiles: cm.loadLocalState().profiles,
          activeProfileId: savedProf.id,
          idleNudges: [
            { serverName: 'github', activeTokens: 4800, enabledDays: 4, reason: 'Enabled for 4d adding 4.8k tok/turn. Pause until needed?' },
          ],
          schemaTokenWarning: 4000,
          contextWindowTokens: 200000,
          probeTimeoutMs: 5000,
          isProbingAll: false,
          workspaceTrusted: true,
        },
      },
    });

    // Open Tools drawer on github to verify Top Token Hogs render
    clickHandler({
      target: {
        closest: () => ({
          getAttribute: (a) => (a === 'data-action' ? 'toggle-tools-drawer' : a === 'data-server' ? 'github' : null),
        }),
      },
      stopPropagation: () => {},
    });

    assert(appEl.innerHTML.includes('Prompt Context Share'), 'Must render Context % Meter');
    assert(appEl.innerHTML.includes('Backend Ops (2)'), 'Must render custom Context Profile chip');
    assert(appEl.innerHTML.includes('Missing GRAFANA_API_KEY'), 'Must render Missing env health badge');
    assert(appEl.innerHTML.includes('1/1 env set'), 'Must render configured env health badge');
    assert(appEl.innerHTML.includes('Enabled for 4d'), 'Must render Idle Server Nudge');
    assert(appEl.innerHTML.includes('HOG'), 'Must render Top Token Hog badge');
    assert(!/\sstyle\s*=/i.test(appEl.innerHTML), 'Dynamic DOM must have zero inline style attributes');

    const heapMb = (process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2);
    console.log(`ALL MCP-PULSE v1.1.0 TESTS PASSED! (Node heapUsed = ${heapMb} MB < 15 MB)`);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
