import {
  ClientTargetDescriptor,
  McpProfile,
  PathBinaryCheck,
  SECRET_MASK_SENTINEL,
  StandardRuntime,
  UiSafeServer,
} from './configManager';
import { ServerProbeResult } from './mcpProber';
import { McpServerPreset } from './presets';

export interface IdleServerNudge {
  serverName: string;
  activeTokens: number;
  enabledDays: number;
  reason: string;
}

export interface DashboardWebviewPayload {
  servers: UiSafeServer[];
  probes: Record<string, ServerProbeResult>;
  presets: readonly McpServerPreset[];
  targets: ClientTargetDescriptor[];
  runtimes: Record<StandardRuntime, PathBinaryCheck>;
  profiles: McpProfile[];
  activeProfileId: string | null;
  idleNudges: IdleServerNudge[];
  schemaTokenWarning: number;
  contextWindowTokens: number;
  probeTimeoutMs: number;
  isProbingAll: boolean;
  workspaceTrusted: boolean;
}

export function buildDashboardWebviewHtml(nonce: string): string {
  return `<!DOCTYPE html>
<html lang="en" data-astryx-theme="neutral">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';" />
  <title>MCP Pulse</title>
  <style nonce="${nonce}">
    /* Meta Astryx Neutral Tokens + VS Code Theme Bridge */
    :root {
      color-scheme: light dark;
      --font-sans: 'Figtree', var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      --font-mono: var(--vscode-editor-font-family, ui-monospace, "SF Mono", "JetBrains Mono", Consolas, monospace);
      --font-size-xs: 0.75rem;
      --font-size-sm: 0.8125rem;
      --font-size-base: 0.875rem;
      --font-size-md: 1rem;

      /* Concentric Shape Tokens */
      --radius-inner: 0.375rem;     /* 6px */
      --radius-element: 0.625rem;   /* 10px */
      --radius-container: 0.75rem;  /* 12px */
      --radius-full: 9999px;

      /* Control Rhythm */
      --size-element-sm: 32px;
      --size-element-md: 36px;

      /* Motion */
      --motion-fast: 125ms cubic-bezier(0.2, 0, 0, 1);
      --motion-medium: 300ms cubic-bezier(0.2, 0, 0, 1);
    }

    /* Light Mode (Astryx Neutral Light harmonized with VS Code Light) */
    body.vscode-light, :root {
      --color-background-body: var(--vscode-sideBar-background, #f1f1f1);
      --color-background-surface: var(--vscode-editor-background, #ffffff);
      --color-background-card: var(--vscode-editor-background, #ffffff);
      --color-background-muted: #f1f1f1;
      --color-background-code: #fafafa;

      --color-accent: #1b1b1b;
      --color-on-accent: #ffffff;
      --color-neutral: rgba(0, 0, 0, 0.06);
      --color-overlay-hover: rgba(0, 0, 0, 0.05);
      --color-overlay-pressed: rgba(0, 0, 0, 0.10);

      --color-text-primary: var(--vscode-foreground, #000000);
      --color-text-secondary: var(--vscode-descriptionForeground, #474747);
      --color-text-disabled: #919191;

      --color-border: rgba(0, 0, 0, 0.08);
      --color-border-emphasized: #d4d4d4;

      --color-info: #0074e2;
      --color-background-blue: #dcebff;
      --color-text-blue: #004c99;

      --color-success: #198100;
      --color-background-green: #dff5d8;
      --color-text-green: #145e00;

      --color-warning: #ffce2f;
      --color-background-yellow: #fff3c4;
      --color-text-yellow: #6e4e00;

      --color-error: #c9303a;
      --color-error-muted: #ffc4be;
      --color-on-error-muted: #76000c;
      --color-background-red: #ffd8d4;
      --color-text-red: #8a0011;

      --shadow-low: 0 1px 2px rgba(0, 0, 0, 0.04);
    }

    /* Dark Mode (Astryx Neutral Dark with 1px top-lit rim bezel harmonized with VS Code Dark) */
    body.vscode-dark, body.vscode-high-contrast {
      --color-background-body: var(--vscode-sideBar-background, #1b1b1b);
      --color-background-surface: #262626;
      --color-background-card: #222222;
      --color-background-muted: #1b1b1b;
      --color-background-code: #141414;

      --color-accent: #f1f1f1;
      --color-on-accent: #111111;
      --color-neutral: rgba(255, 255, 255, 0.09);
      --color-overlay-hover: rgba(255, 255, 255, 0.06);
      --color-overlay-pressed: rgba(255, 255, 255, 0.11);

      --color-text-primary: var(--vscode-foreground, #ffffff);
      --color-text-secondary: var(--vscode-descriptionForeground, #9e9e9e);
      --color-text-disabled: #5c5c5c;

      --color-border: rgba(255, 255, 255, 0.10);
      --color-border-emphasized: #525252;

      --color-info: #6d9cfe;
      --color-background-blue: rgba(109, 156, 254, 0.18);
      --color-text-blue: #b4cdff;

      --color-success: #64af4c;
      --color-background-green: rgba(100, 175, 76, 0.20);
      --color-text-green: #9be084;

      --color-warning: #ffce2f;
      --color-background-yellow: rgba(255, 206, 47, 0.18);
      --color-text-yellow: #ffe07d;

      --color-error: #ff705d;
      --color-error-muted: rgba(255, 112, 93, 0.22);
      --color-on-error-muted: #ffaea7;
      --color-background-red: rgba(255, 112, 93, 0.20);
      --color-text-red: #ffaea7;

      --shadow-low: 0 2px 6px rgba(0, 0, 0, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.07);
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        transition-duration: 0.01ms !important;
        animation-duration: 0.01ms !important;
      }
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      padding: 12px;
      background: var(--color-background-body);
      color: var(--color-text-primary);
      font-family: var(--font-sans);
      font-size: var(--font-size-base);
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }

    .tabular {
      font-variant-numeric: tabular-nums;
    }

    .mono {
      font-family: var(--font-mono);
    }

    .icon {
      width: 16px;
      height: 16px;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
      fill: none;
      flex-shrink: 0;
    }

    .icon-sm {
      width: 14px;
      height: 14px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .spin {
      animation: spin 0.9s linear infinite;
    }

    /* Layout Hierarchy */
    .shell {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .brand-title {
      font-size: var(--font-size-sm);
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--color-text-secondary);
      text-transform: uppercase;
    }

    .btn-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    /* Buttons (Astryx Control Rhythm) */
    button {
      font-family: var(--font-sans);
      font-size: var(--font-size-sm);
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: var(--size-element-sm);
      padding: 0 12px;
      border-radius: var(--radius-element);
      border: 1px solid transparent;
      transition: background var(--motion-fast), border-color var(--motion-fast), opacity var(--motion-fast);
      white-space: nowrap;
    }

    button:focus-visible, input:focus-visible, select:focus-visible {
      outline: 2px solid var(--vscode-focusBorder, var(--color-info));
      outline-offset: 1px;
    }

    button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .btn-primary {
      background: var(--color-accent);
      color: var(--color-on-accent);
    }

    .btn-primary:hover:not(:disabled) {
      opacity: 0.9;
    }

    .btn-secondary {
      background: transparent;
      border-color: var(--color-border-emphasized);
      color: var(--color-text-primary);
    }

    .btn-secondary:hover:not(:disabled) {
      background: var(--color-overlay-hover);
    }

    .btn-ghost {
      background: transparent;
      color: var(--color-text-secondary);
      padding: 0 8px;
      height: 28px;
      border-radius: var(--radius-inner);
      font-weight: 500;
    }

    .btn-ghost:hover:not(:disabled) {
      background: var(--color-overlay-hover);
      color: var(--color-text-primary);
    }

    .btn-destructive {
      background: var(--color-error-muted);
      color: var(--color-on-error-muted);
      height: 28px;
      padding: 0 10px;
      border-radius: var(--radius-inner);
    }

    .btn-destructive:hover:not(:disabled) {
      opacity: 0.88;
    }

    /* Summary Surface */
    .summary-strip {
      background: var(--color-background-card);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-container);
      padding: 12px;
      box-shadow: var(--shadow-low);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .kpi-cell {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .kpi-label {
      font-size: var(--font-size-xs);
      color: var(--color-text-secondary);
    }

    .kpi-value {
      font-size: var(--font-size-md);
      font-weight: 700;
      letter-spacing: -0.02em;
    }

    .kpi-sub {
      font-size: 11px;
      color: var(--color-text-secondary);
    }

    .runtime-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      padding-top: 8px;
      border-top: 1px solid var(--color-border);
    }

    .runtime-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      border-radius: var(--radius-full);
      font-size: 11px;
      font-family: var(--font-mono);
      background: var(--color-neutral);
      color: var(--color-text-secondary);
    }

    .runtime-pill.ok {
      color: var(--color-text-green);
      background: var(--color-background-green);
    }

    .runtime-pill.missing {
      color: var(--color-text-disabled);
    }

    /* Segmented Control */
    .segmented {
      display: flex;
      background: var(--color-neutral);
      padding: 3px;
      border-radius: var(--radius-element);
      gap: 3px;
    }

    .segment-btn {
      flex: 1;
      height: 28px;
      border-radius: var(--radius-inner);
      background: transparent;
      color: var(--color-text-secondary);
      font-size: var(--font-size-xs);
      font-weight: 600;
      border: none;
    }

    .segment-btn.active {
      background: var(--color-background-surface);
      color: var(--color-text-primary);
    }

    /* Wizard Panel */
    .wizard-card {
      background: var(--color-background-card);
      border: 1px solid var(--color-border-emphasized);
      border-radius: var(--radius-container);
      padding: 14px;
      box-shadow: var(--shadow-low);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .wizard-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .wizard-title {
      font-size: var(--font-size-base);
      font-weight: 700;
    }

    .preset-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
      gap: 6px;
      max-height: 196px;
      overflow-y: auto;
      padding: 2px;
    }

    .preset-chip {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 7px 9px;
      height: auto;
      text-align: left;
      border-radius: var(--radius-inner);
      border: 1px solid var(--color-border);
      background: var(--color-background-surface);
      color: var(--color-text-primary);
    }

    .preset-chip:hover {
      background: var(--color-overlay-hover);
    }

    .preset-chip.selected {
      border-color: var(--color-accent);
      background: var(--color-neutral);
    }

    .preset-chip-name {
      font-size: var(--font-size-xs);
      font-weight: 600;
    }

    .preset-chip-meta {
      font-size: 10px;
      color: var(--color-text-secondary);
      font-weight: 400;
    }

    /* Form Controls */
    .field-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .field-label {
      font-size: var(--font-size-xs);
      font-weight: 600;
      color: var(--color-text-secondary);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    input[type="text"],
    input[type="password"],
    input[type="url"] {
      width: 100%;
      height: var(--size-element-sm);
      padding: 0 10px;
      border-radius: var(--radius-element);
      border: 1px solid var(--color-border-emphasized);
      background: var(--color-background-surface);
      color: var(--color-text-primary);
      font-family: var(--font-sans);
      font-size: var(--font-size-sm);
    }

    input.mono-input {
      font-family: var(--font-mono);
      font-size: var(--font-size-xs);
    }

    .env-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .env-row {
      display: grid;
      grid-template-columns: 1fr 1.2fr auto;
      gap: 6px;
      align-items: center;
    }

    .client-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }

    .check-pill {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      border-radius: var(--radius-inner);
      border: 1px solid var(--color-border);
      background: var(--color-background-surface);
      font-size: var(--font-size-xs);
      cursor: pointer;
      user-select: none;
    }

    .check-pill.unavailable {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .check-pill input[type="checkbox"] {
      margin: 0;
      accent-color: var(--color-accent);
    }

    /* Alert Banners */
    .banner {
      padding: 8px 10px;
      border-radius: var(--radius-inner);
      font-size: var(--font-size-xs);
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }

    .banner-warn {
      background: var(--color-background-yellow);
      color: var(--color-text-yellow);
    }

    .banner-error {
      background: var(--color-background-red);
      color: var(--color-text-red);
    }

    .banner-info {
      background: var(--color-background-blue);
      color: var(--color-text-blue);
    }

    /* Server Cards */
    .server-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .server-card {
      background: var(--color-background-card);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-container);
      padding: 12px;
      box-shadow: var(--shadow-low);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }

    .switch-toggle {
      position: relative;
      display: inline-flex;
      align-items: center;
      cursor: pointer;
      flex-shrink: 0;
      margin-top: 2px;
    }

    .switch-toggle input {
      position: absolute;
      opacity: 0;
      width: 0;
      height: 0;
    }

    .switch-track {
      width: 34px;
      height: 19px;
      border-radius: var(--radius-full);
      background: var(--color-neutral);
      border: 1px solid var(--color-border-emphasized);
      position: relative;
      transition: background var(--motion-fast), border-color var(--motion-fast);
    }

    .switch-track::after {
      content: '';
      position: absolute;
      top: 2px;
      left: 2px;
      width: 13px;
      height: 13px;
      border-radius: var(--radius-full);
      background: var(--color-text-secondary);
      transition: transform var(--motion-fast), background var(--motion-fast);
    }

    .switch-toggle input:checked + .switch-track {
      background: var(--color-success);
      border-color: var(--color-success);
    }

    .switch-toggle input:checked + .switch-track::after {
      transform: translateX(15px);
      background: #ffffff;
    }

    .switch-toggle input:focus-visible + .switch-track {
      outline: 2px solid var(--vscode-focusBorder, var(--color-info));
      outline-offset: 2px;
    }

    .server-card.is-disabled {
      opacity: 0.72;
    }

    .server-title-row {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }

    .status-dot {
      width: 8px;
      height: 8px;
      border-radius: var(--radius-full);
      background: var(--color-text-disabled);
      flex-shrink: 0;
    }

    .status-dot.ok { background: var(--color-success); }
    .status-dot.error, .status-dot.timeout { background: var(--color-error); }
    .status-dot.probing { background: var(--color-info); }

    .server-name {
      font-weight: 700;
      font-size: var(--font-size-base);
      letter-spacing: -0.01em;
      word-break: break-all;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 1px 7px;
      border-radius: var(--radius-full);
      font-size: 11px;
      font-weight: 500;
      background: var(--color-neutral);
      color: var(--color-text-secondary);
    }

    .badge-warn {
      background: var(--color-background-yellow);
      color: var(--color-text-yellow);
    }

    .badge-error {
      background: var(--color-background-red);
      color: var(--color-text-red);
    }

    .badge-green {
      background: var(--color-background-green);
      color: var(--color-text-green);
    }

    .cmd-preview {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--color-text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .metrics-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      font-size: var(--font-size-xs);
      color: var(--color-text-secondary);
    }

    .metric-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .client-tags {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }

    .client-tag {
      font-size: 10px;
      padding: 1px 6px;
      border-radius: var(--radius-inner);
      border: 1px solid var(--color-border);
      color: var(--color-text-secondary);
      background: var(--color-background-surface);
    }

    .card-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding-top: 8px;
      border-top: 1px solid var(--color-border);
      flex-wrap: wrap;
    }

    .stderr-box {
      background: var(--color-background-code);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-inner);
      padding: 8px;
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--color-text-red);
      max-height: 130px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }

    /* Tool Inspector Drawer */
    .drawer {
      background: var(--color-background-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-element);
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .drawer-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }

    .tool-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 240px;
      overflow-y: auto;
    }

    .tool-item {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 8px;
      border-radius: var(--radius-inner);
      cursor: pointer;
      transition: background var(--motion-fast);
    }

    .tool-item:hover {
      background: var(--color-overlay-hover);
    }

    .tool-left {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      min-width: 0;
    }

    .tool-left input[type="checkbox"] {
      margin-top: 3px;
      accent-color: var(--color-accent);
    }

    .tool-info {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .tool-name {
      font-family: var(--font-mono);
      font-size: var(--font-size-xs);
      font-weight: 600;
      word-break: break-all;
    }

    .tool-desc {
      font-size: 11px;
      color: var(--color-text-secondary);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .tool-tok {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--color-text-secondary);
      white-space: nowrap;
      flex-shrink: 0;
    }

    .empty-state {
      background: var(--color-background-card);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-container);
      padding: 24px 16px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }

    .empty-title {
      font-weight: 700;
      font-size: var(--font-size-base);
    }

    .empty-desc {
      font-size: var(--font-size-xs);
      color: var(--color-text-secondary);
      max-width: 260px;
    }

    /* v1.1.0: Context Budget Meter, Profiles Bar, Env Badges & Top Hogs */
    .budget-block {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding-top: 8px;
      border-top: 1px solid var(--color-border);
    }

    .budget-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      color: var(--color-text-secondary);
    }

    .budget-svg {
      width: 100%;
      height: 6px;
      border-radius: var(--radius-full);
      overflow: hidden;
      display: block;
    }

    .budget-track {
      fill: var(--color-neutral);
    }

    .budget-fill-ok { fill: var(--color-success); }
    .budget-fill-warn { fill: var(--color-warning); }
    .budget-fill-high { fill: var(--color-error); }

    .profiles-card {
      background: var(--color-background-card);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-container);
      padding: 10px 12px;
      box-shadow: var(--shadow-low);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .profiles-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .profile-chips {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .profile-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 26px;
      padding: 0 9px;
      border-radius: var(--radius-full);
      font-size: 11px;
      font-weight: 600;
      border: 1px solid var(--color-border-emphasized);
      background: var(--color-background-surface);
      color: var(--color-text-secondary);
    }

    .profile-chip:hover {
      background: var(--color-overlay-hover);
      color: var(--color-text-primary);
    }

    .profile-chip.active {
      background: var(--color-accent);
      color: var(--color-on-accent);
      border-color: var(--color-accent);
    }

    .profile-del {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 2px;
      opacity: 0.7;
      cursor: pointer;
    }

    .profile-del:hover { opacity: 1; }

    .profile-save-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .nudge-banner {
      background: var(--color-background-yellow);
      color: var(--color-text-yellow);
      border-radius: var(--radius-element);
      padding: 8px 10px;
      font-size: var(--font-size-xs);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .nudge-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .badge-clickable {
      cursor: pointer;
    }

    .badge-clickable:hover {
      opacity: 0.85;
    }

    .hog-callout {
      font-size: 11px;
      color: var(--color-text-secondary);
      background: var(--color-neutral);
      padding: 5px 8px;
      border-radius: var(--radius-inner);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
  </style>
</head>
<body>
  <div id="app" class="shell"></div>

  <script nonce="${nonce}">
    (function () {
      const vscode = acquireVsCodeApi();
      const MASK_SENTINEL = ${JSON.stringify(SECRET_MASK_SENTINEL)};

      let appState = {
        servers: [],
        probes: {},
        presets: [],
        targets: [],
        runtimes: {},
        profiles: [],
        activeProfileId: null,
        idleNudges: [],
        schemaTokenWarning: 4000,
        contextWindowTokens: 200000,
        probeTimeoutMs: 5000,
        isProbingAll: false,
        workspaceTrusted: true
      };

      let ui = {
        wizardOpen: false,
        wizardMode: 'preset', // 'preset' | 'custom'
        editingOriginalName: null,
        selectedPresetId: 'github',
        applyReadOnlyPreset: false,
        form: {
          name: 'github',
          transport: 'stdio',
          command: 'npx',
          argsText: '-y @modelcontextprotocol/server-github',
          url: '',
          envRows: [{ key: 'GITHUB_PERSONAL_ACCESS_TOKEN', value: '', placeholder: 'ghp_...', secret: true }],
          clients: ['claude-global', 'codex-global']
        },
        expandedTools: {},      // serverName -> boolean
        toolSearch: {},         // serverName -> string
        toolSort: {},           // serverName -> 'tokens' | 'alpha' (default 'tokens')
        expandedSync: {},       // serverName -> string[] (selected client ids)
        confirmDelete: null,    // serverName | null
        savingProfileOpen: false,
        newProfileName: ''
      };

      const ICONS = {
        plus: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
        refresh: '<svg class="icon" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
        refreshSpin: '<svg class="icon spin" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
        plug: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 22v-5M9 8V2M15 8V2M18 8v4a6 6 0 0 1-12 0V8Z"/></svg>',
        check: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
        warn: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/></svg>',
        sliders: '<svg class="icon icon-sm" viewBox="0 0 24 24"><line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/></svg>',
        sync: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
        edit: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
        trash: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
        close: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
        exportIcon: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
        importIcon: '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'
      };

      function esc(str) {
        return String(str ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function formatTok(n) {
        const num = Number(n || 0);
        if (num >= 1000) {
          return (num / 1000).toFixed(1).replace(/\\.0$/, '') + 'k';
        }
        return String(num);
      }

      function parseArgsInput(raw) {
        const trimmed = (raw || '').trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
          try {
            const arr = JSON.parse(trimmed);
            if (Array.isArray(arr)) return arr.map(String);
          } catch (_) {}
        }
        const matches = trimmed.match(/(?:[^\\s"']+|"[^"]*"|'[^']*')+/g) || [];
        return matches.map((token) => {
          if ((token.startsWith('"') && token.endsWith('"')) || (token.startsWith("'") && token.endsWith("'"))) {
            return token.slice(1, -1);
          }
          return token;
        });
      }

      function applyPresetToForm(presetId) {
        const preset = appState.presets.find((p) => p.id === presetId);
        if (!preset) return;
        ui.selectedPresetId = preset.id;
        ui.form.name = preset.serverKey;
        ui.form.transport = preset.transport;
        ui.form.command = preset.command || '';
        ui.form.argsText = (preset.args || []).join(' ');
        ui.form.url = preset.url || '';
        ui.form.envRows = (preset.requiredEnv || []).map((e) => ({
          key: e.name,
          value: '',
          placeholder: e.placeholder || e.description || '',
          secret: Boolean(e.secret)
        }));
        if (ui.form.clients.length === 0) {
          const defaultClients = appState.targets
            .filter((t) => t.available && (t.exists || t.id === 'claude-global' || t.id === 'codex-global'))
            .slice(0, 2)
            .map((t) => t.id);
          ui.form.clients = defaultClients.length ? defaultClients : ['claude-global'];
        }
      }

      function openNewWizard() {
        ui.wizardOpen = true;
        ui.wizardMode = 'preset';
        ui.editingOriginalName = null;
        ui.applyReadOnlyPreset = false;
        const availableExisting = appState.targets.filter((t) => t.available && t.exists).map((t) => t.id);
        ui.form.clients = availableExisting.length > 0 ? availableExisting : ['claude-global', 'codex-global'];
        applyPresetToForm(ui.selectedPresetId || 'github');
        render();
      }

      function openEditWizard(serverName) {
        const srv = appState.servers.find((s) => s.name === serverName);
        if (!srv) return;
        ui.wizardOpen = true;
        ui.wizardMode = 'custom';
        ui.editingOriginalName = srv.name;
        ui.applyReadOnlyPreset = false;
        ui.form = {
          name: srv.name,
          transport: srv.transport,
          command: srv.command || '',
          argsText: (srv.args || []).map((a) => (a.includes(' ') ? '"' + a + '"' : a)).join(' '),
          url: srv.url || '',
          envRows: (srv.env || []).map((entry) => ({
            key: entry.key,
            value: entry.value,
            placeholder: entry.isSecret ? entry.maskedPreview || 'Secret preserved' : '',
            secret: entry.isSecret
          })),
          clients: [...srv.clients]
        };
        render();
      }

      function computeTotals() {
        let okCount = 0;
        let activeServers = 0;
        let activeTokens = 0;
        let unfilteredTokens = 0;
        for (const srv of appState.servers) {
          if (!srv.disabled) activeServers++;
          const p = appState.probes[srv.name];
          if (p) {
            if (p.status === 'ok') okCount++;
            activeTokens += p.activeTokens || 0;
            unfilteredTokens += p.totalTokens || 0;
          }
        }
        return { okCount, activeServers, totalServers: appState.servers.length, activeTokens, unfilteredTokens };
      }

      function checkDraftBinaryWarning() {
        if (ui.form.transport !== 'stdio') return null;
        const bin = (ui.form.command || '').trim().split(/\\s+/)[0];
        if (!bin) return 'Enter an executable command (e.g., npx, uvx, node, docker).';
        if (Object.prototype.hasOwnProperty.call(appState.runtimes, bin)) {
          const rt = appState.runtimes[bin];
          if (rt && !rt.found) {
            return rt.warning || ('"' + bin + '" was not found on local PATH.');
          }
        }
        return null;
      }

      function renderWizard() {
        if (!ui.wizardOpen) return '';
        const selectedPreset = appState.presets.find((p) => p.id === ui.selectedPresetId);
        const binWarning = checkDraftBinaryWarning();

        const presetsHtml = ui.wizardMode === 'preset' ? \`
          <div class="preset-grid">
            \${appState.presets.map((p) => \`
              <button type="button" class="preset-chip \${p.id === ui.selectedPresetId ? 'selected' : ''}" data-action="pick-preset" data-preset="\${esc(p.id)}">
                <span class="preset-chip-name">\${esc(p.name)}</span>
                <span class="preset-chip-meta">\${esc(p.transport.toUpperCase())} • \${esc(p.category)}</span>
              </button>
            \`).join('')}
          </div>
          \${selectedPreset ? \`
            <div class="banner banner-info">
              <span>\${esc(selectedPreset.description)}</span>
            </div>
            \${selectedPreset.recommendedReadOnlyTools && selectedPreset.recommendedReadOnlyTools.length > 0 ? \`
              <label class="check-pill">
                <input type="checkbox" data-action="toggle-readonly-preset" \${ui.applyReadOnlyPreset ? 'checked' : ''} />
                <span>Restrict to recommended read-only tools (\${selectedPreset.recommendedReadOnlyTools.length} tools)</span>
              </label>
            \` : ''}
          \` : ''}
        \` : '';

        const transportFields = ui.form.transport === 'stdio' ? \`
          <div class="field-group">
            <label class="field-label"><span>Command</span><span>stdio binary</span></label>
            <input type="text" class="mono-input" data-field="command" value="\${esc(ui.form.command)}" placeholder="npx" />
          </div>
          <div class="field-group">
            <label class="field-label"><span>Arguments</span><span>space-separated or JSON array</span></label>
            <input type="text" class="mono-input" data-field="argsText" value="\${esc(ui.form.argsText)}" placeholder="-y @modelcontextprotocol/server-github" />
          </div>
          \${binWarning ? \`<div class="banner banner-warn">\${ICONS.warn}<span>\${esc(binWarning)}</span></div>\` : ''}
        \` : \`
          <div class="field-group">
            <label class="field-label"><span>HTTP / Streamable MCP URL</span></label>
            <input type="url" class="mono-input" data-field="url" value="\${esc(ui.form.url)}" placeholder="https://mcp.example.com/mcp" />
          </div>
        \`;

        const envRowsHtml = ui.form.envRows.map((row, idx) => \`
          <div class="env-row">
            <input type="text" class="mono-input" data-env-key="\${idx}" value="\${esc(row.key)}" placeholder="ENV_NAME" />
            <input type="\${row.secret ? 'password' : 'text'}" class="mono-input" data-env-val="\${idx}" value="\${esc(row.value)}" placeholder="\${esc(row.placeholder || 'value')}" />
            <button type="button" class="btn-ghost" data-action="remove-env-row" data-index="\${idx}" title="Remove variable">\${ICONS.close}</button>
          </div>
        \`).join('');

        const clientsHtml = appState.targets.map((t) => {
          const checked = ui.form.clients.includes(t.id);
          return \`
            <label class="check-pill \${!t.available ? 'unavailable' : ''}" title="\${esc(t.filePath || 'Open a workspace folder first')}">
              <input type="checkbox" data-action="toggle-wizard-client" data-client="\${esc(t.id)}" \${checked ? 'checked' : ''} \${!t.available ? 'disabled' : ''} />
              <span>\${esc(t.shortLabel)}\${t.exists ? ' •' : ''}</span>
            </label>
          \`;
        }).join('');

        return \`
          <section class="wizard-card">
            <div class="wizard-header">
              <span class="wizard-title">\${ui.editingOriginalName ? 'Configure "' + esc(ui.editingOriginalName) + '"' : 'Add MCP Server'}</span>
              <button type="button" class="btn-ghost" data-action="close-wizard">\${ICONS.close}</button>
            </div>

            \${!ui.editingOriginalName ? \`
              <div class="segmented">
                <button type="button" class="segment-btn \${ui.wizardMode === 'preset' ? 'active' : ''}" data-action="set-wizard-mode" data-mode="preset">Catalog Presets (\${appState.presets.length})</button>
                <button type="button" class="segment-btn \${ui.wizardMode === 'custom' ? 'active' : ''}" data-action="set-wizard-mode" data-mode="custom">Custom stdio / HTTP</button>
              </div>
            \` : ''}

            \${presetsHtml}

            <div class="field-group">
              <label class="field-label"><span>Server ID</span><span>key in config</span></label>
              <input type="text" class="mono-input" data-field="name" value="\${esc(ui.form.name)}" placeholder="my-mcp-server" />
            </div>

            <div class="field-group">
              <label class="field-label"><span>Transport</span></label>
              <div class="segmented">
                <button type="button" class="segment-btn \${ui.form.transport === 'stdio' ? 'active' : ''}" data-action="set-transport" data-transport="stdio">stdio (Local Process)</button>
                <button type="button" class="segment-btn \${ui.form.transport === 'http' ? 'active' : ''}" data-action="set-transport" data-transport="http">HTTP / SSE (Remote)</button>
              </div>
            </div>

            \${transportFields}

            <div class="field-group">
              <div class="field-label">
                <span>Environment Variables (Secrets Masked)</span>
                <button type="button" class="btn-ghost" data-action="add-env-row">+ Variable</button>
              </div>
              <div class="env-list">
                \${envRowsHtml || '<span class="kpi-sub">No environment variables configured.</span>'}
              </div>
            </div>

            <div class="field-group">
              <label class="field-label"><span>Target AI Clients (1-Click Multi-Write)</span></label>
              <div class="client-grid">
                \${clientsHtml}
              </div>
            </div>

            <div class="btn-row">
              <button type="button" class="btn-primary" data-action="submit-wizard">Save &amp; Probe Server</button>
              <button type="button" class="btn-secondary" data-action="close-wizard">Cancel</button>
            </div>
          </section>
        \`;
      }

      function renderServerCard(srv) {
        const probe = appState.probes[srv.name];
        const status = srv.disabled ? 'disabled' : (probe ? probe.status : 'idle');
        const activeTok = probe ? probe.activeTokens : 0;
        const totalTok = probe ? probe.totalTokens : 0;
        const highTokenWarn = activeTok >= appState.schemaTokenWarning;
        const toolsOpen = Boolean(ui.expandedTools[srv.name]);
        const syncTargets = ui.expandedSync[srv.name];
        const targetMap = Object.fromEntries(appState.targets.map((t) => [t.id, t]));

        const cmdLine = srv.transport === 'http'
          ? (srv.url || '')
          : [srv.command || '', ...(srv.args || [])].join(' ').trim();

        const statusBadgeLabel =
          status === 'ok' ? 'Healthy' :
          status === 'probing' ? 'Probing...' :
          status === 'timeout' ? 'Timeout' :
          status === 'error' ? 'Error' :
          status === 'disabled' ? 'Disabled' : 'Not Probed';

        const statusBadgeClass =
          status === 'ok' ? 'badge-green' :
          (status === 'error' || status === 'timeout') ? 'badge-error' : '';

        const clientPills = srv.clients.map((cid) => {
          const t = targetMap[cid];
          return \`<span class="client-tag" title="\${esc(srv.clientPaths[cid] || cid)}">\${esc(t ? t.shortLabel : cid)}</span>\`;
        }).join('');

        let errorHtml = '';
        if (probe && (probe.status === 'error' || probe.status === 'timeout')) {
          const combinedErr = [probe.errorMessage, probe.stderr ? ('stderr:\\n' + probe.stderr) : '']
            .filter(Boolean)
            .join('\\n\\n');
          if (combinedErr) {
            errorHtml = \`<div class="stderr-box">\${esc(combinedErr)}</div>\`;
          }
        } else if (srv.binaryCheck && !srv.binaryCheck.found && srv.binaryCheck.warning) {
          errorHtml = \`<div class="banner banner-warn">\${ICONS.warn}<span>\${esc(srv.binaryCheck.warning)}</span></div>\`;
        }

        let syncDrawerHtml = '';
        if (Array.isArray(syncTargets)) {
          syncDrawerHtml = \`
            <div class="drawer">
              <div class="drawer-header">
                <span class="field-label">Sync "\${esc(srv.name)}" Across AI Clients</span>
                <button type="button" class="btn-ghost" data-action="toggle-sync-drawer" data-server="\${esc(srv.name)}">\${ICONS.close}</button>
              </div>
              <div class="client-grid">
                \${appState.targets.map((t) => \`
                  <label class="check-pill \${!t.available ? 'unavailable' : ''}">
                    <input type="checkbox" data-action="toggle-sync-client" data-server="\${esc(srv.name)}" data-client="\${esc(t.id)}" \${syncTargets.includes(t.id) ? 'checked' : ''} \${!t.available ? 'disabled' : ''} />
                    <span>\${esc(t.shortLabel)}</span>
                  </label>
                \`).join('')}
              </div>
              <div class="btn-row">
                <button type="button" class="btn-primary" data-action="apply-sync" data-server="\${esc(srv.name)}">Sync Selected Clients</button>
              </div>
            </div>
          \`;
        }

        let toolsDrawerHtml = '';
        if (toolsOpen) {
          const allTools = probe && Array.isArray(probe.tools) ? probe.tools : [];
          const query = (ui.toolSearch[srv.name] || '').toLowerCase().trim();
          const sortMode = ui.toolSort[srv.name] || 'tokens';
          const sortedTools = [...allTools].sort((a, b) =>
            sortMode === 'tokens' ? (b.tokens - a.tokens) : a.name.localeCompare(b.name)
          );
          const filteredTools = query
            ? sortedTools.filter((t) => t.name.toLowerCase().includes(query) || (t.description || '').toLowerCase().includes(query))
            : sortedTools;

          const topHogsCalloutHtml = (allTools.length >= 3 && probe && probe.top3SharePct > 0)
            ? \`<div class="hog-callout tabular"><span>Top 3 tools account for <strong>\${probe.top3SharePct}%</strong> of \${esc(srv.name)}'s schema cost</span></div>\`
            : '';

          toolsDrawerHtml = \`
            <div class="drawer">
              <div class="drawer-header">
                <span class="field-label tabular">Tools (\${probe ? probe.activeToolCount : 0}/\${allTools.length} active • \${formatTok(activeTok)}/\${formatTok(totalTok)} tok)</span>
                <div class="btn-row">
                  <button type="button" class="btn-ghost" data-action="toggle-tool-sort" data-server="\${esc(srv.name)}" title="Sort by highest token hogs or A-Z">\${sortMode === 'tokens' ? 'Hogs ↓' : 'A–Z'}</button>
                  <button type="button" class="btn-ghost" data-action="tools-enable-all" data-server="\${esc(srv.name)}">All</button>
                  <button type="button" class="btn-ghost" data-action="tools-readonly" data-server="\${esc(srv.name)}">Read-Only</button>
                </div>
              </div>
              \${topHogsCalloutHtml}
              \${allTools.length > 5 ? \`
                <input type="text" data-tool-search="\${esc(srv.name)}" value="\${esc(ui.toolSearch[srv.name] || '')}" placeholder="Filter tools by name or description..." />
              \` : ''}
              \${allTools.length === 0 ? \`
                <span class="kpi-sub">Probe this server to inspect individual tool schemas and filter context tokens.</span>
              \` : \`
                <div class="tool-list">
                  \${filteredTools.map((tool) => \`
                    <label class="tool-item">
                      <div class="tool-left">
                        <input type="checkbox" data-action="toggle-tool" data-server="\${esc(srv.name)}" data-tool="\${esc(tool.name)}" \${tool.enabled ? 'checked' : ''} />
                        <div class="tool-info">
                          <span class="tool-name">\${esc(tool.name)}\${tool.readOnlyHint ? ' <span class="badge">RO</span>' : ''}\${tool.isTopHog ? ' <span class="badge badge-warn">HOG</span>' : ''}</span>
                          \${tool.description ? \`<span class="tool-desc">\${esc(tool.description)}</span>\` : ''}
                        </div>
                      </div>
                      <span class="tool-tok tabular">\${tool.tokens} tok\${tool.sharePct ? ' (' + tool.sharePct + '%)' : ''}</span>
                    </label>
                  \`).join('')}
                </div>
              \`}
            </div>
          \`;
        }

        const deleteConfirmHtml = ui.confirmDelete === srv.name ? \`
          <div class="btn-row">
            <button type="button" class="btn-destructive" data-action="confirm-delete" data-server="\${esc(srv.name)}">Confirm Delete</button>
            <button type="button" class="btn-ghost" data-action="cancel-delete">Cancel</button>
          </div>
        \` : \`
          <button type="button" class="btn-ghost" data-action="ask-delete" data-server="\${esc(srv.name)}" title="Delete server">\${ICONS.trash}</button>
        \`;

        const eh = srv.envHealth;
        let envBadgeHtml = '';
        if (eh && eh.status === 'missing' && eh.missingKeys && eh.missingKeys.length > 0) {
          const missLabel = eh.missingKeys.length === 1
            ? ('Missing ' + eh.missingKeys[0])
            : ('Missing ' + eh.missingKeys.length + ' env vars');
          envBadgeHtml = \`<span class="badge badge-error badge-clickable" data-action="edit-server" data-server="\${esc(srv.name)}" title="Missing: \${esc(eh.missingKeys.join(', '))} — click to configure">\${esc(missLabel)}</span>\`;
        } else if (eh && eh.status === 'ok' && eh.requiredCount > 0) {
          envBadgeHtml = \`<span class="badge badge-green" title="All required environment variables configured">\${eh.configuredCount}/\${eh.requiredCount} env set</span>\`;
        }

        return \`
          <article class="server-card \${srv.disabled ? 'is-disabled' : ''}">
            <div class="card-top">
              <div class="server-title-row">
                <span class="status-dot \${esc(status)}"></span>
                <span class="server-name">\${esc(srv.name)}</span>
                <span class="badge mono">\${esc(srv.transport)}</span>
                <span class="badge \${statusBadgeClass}">\${esc(statusBadgeLabel)}</span>
                \${envBadgeHtml}
                \${highTokenWarn ? \`<span class="badge badge-warn" title="Exceeds schemaTokenWarning (\${appState.schemaTokenWarning} tok)">High Context</span>\` : ''}
              </div>
              <label class="switch-toggle" title="\${srv.disabled ? 'Enable ' + esc(srv.name) : 'Disable ' + esc(srv.name) + ' to save tokens'}">
                <input type="checkbox" data-action="toggle-server-enabled" data-server="\${esc(srv.name)}" \${srv.disabled ? '' : 'checked'} />
                <span class="switch-track"></span>
              </label>
            </div>

            <div class="cmd-preview" title="\${esc(cmdLine)}">\${esc(cmdLine)}</div>

            <div class="metrics-row tabular">
              <span class="metric-item">Latency: <strong>\${probe && probe.startupMs !== null ? probe.startupMs + ' ms' : '—'}</strong></span>
              <span>•</span>
              <span class="metric-item">Tools: <strong>\${probe ? (probe.activeToolCount + '/' + probe.totalToolCount) : '—'}</strong></span>
              <span>•</span>
              <span class="metric-item">Schema: <strong>\${probe ? formatTok(activeTok) + ' tok/turn' : '—'}</strong></span>
            </div>

            <div class="client-tags">
              \${clientPills}
            </div>

            \${errorHtml}
            \${syncDrawerHtml}
            \${toolsDrawerHtml}

            <div class="card-actions">
              <div class="btn-row">
                <button type="button" class="btn-ghost" data-action="probe-one" data-server="\${esc(srv.name)}">\${status === 'probing' ? ICONS.refreshSpin : ICONS.refresh}<span>Probe</span></button>
                <button type="button" class="btn-ghost" data-action="toggle-tools-drawer" data-server="\${esc(srv.name)}">\${ICONS.sliders}<span>Tools\${probe ? ' (' + probe.totalToolCount + ')' : ''}</span></button>
                <button type="button" class="btn-ghost" data-action="toggle-sync-drawer" data-server="\${esc(srv.name)}">\${ICONS.sync}<span>Sync</span></button>
                <button type="button" class="btn-ghost" data-action="edit-server" data-server="\${esc(srv.name)}">\${ICONS.edit}<span>Edit</span></button>
              </div>
              \${deleteConfirmHtml}
            </div>
          </article>
        \`;
      }

      function render() {
        const root = document.getElementById('app');
        if (!root) return;

        // Preserve focus across re-renders if typing in search
        const activeEl = document.activeElement;
        const activeSearchAttr = activeEl && activeEl.getAttribute ? activeEl.getAttribute('data-tool-search') : null;
        const selectionStart = activeEl && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;

        const totals = computeTotals();
        const savedTokens = Math.max(0, totals.unfilteredTokens - totals.activeTokens);
        const ctxWindow = Math.max(8000, Number(appState.contextWindowTokens || 200000));
        const rawPct = (totals.activeTokens / ctxWindow) * 100;
        const pctLabel = rawPct === 0 ? '0%' : (rawPct < 0.1 ? '<0.1%' : rawPct.toFixed(1) + '%');
        const barWidth = Math.min(100, Math.max(totals.activeTokens > 0 ? 1.5 : 0, Number(rawPct.toFixed(2))));
        const barFillClass = rawPct >= 12 ? 'budget-fill-high' : rawPct >= 5 ? 'budget-fill-warn' : 'budget-fill-ok';

        const runtimeEntries = Object.entries(appState.runtimes || {});
        const runtimePillsHtml = runtimeEntries.map(([bin, info]) => \`
          <span class="runtime-pill \${info.found ? 'ok' : 'missing'}" title="\${esc(info.resolvedPath || info.warning || bin)}">
            \${info.found ? '✓' : '×'} \${esc(bin)}
          </span>
        \`).join('');

        const allEnabledNow = appState.servers.length > 0 && totals.activeServers === appState.servers.length;
        const noneEnabledNow = appState.servers.length > 0 && totals.activeServers === 0;
        const activeProf = appState.activeProfileId;

        const profilesHtml = appState.servers.length > 0 ? \`
          <section class="profiles-card">
            <div class="profiles-top">
              <span class="kpi-label">Context Profiles (1-Click Mode)</span>
              <button type="button" class="btn-ghost" data-action="toggle-save-profile">\${ui.savingProfileOpen ? 'Cancel' : '+ Save Current'}</button>
            </div>
            <div class="profile-chips">
              <button type="button" class="profile-chip \${activeProf === '__all__' || (!activeProf && allEnabledNow) ? 'active' : ''}" data-action="apply-profile" data-profile="__all__">All Active</button>
              <button type="button" class="profile-chip \${activeProf === '__minimal__' || (!activeProf && noneEnabledNow) ? 'active' : ''}" data-action="apply-profile" data-profile="__minimal__">Minimal (0 MCP)</button>
              \${(appState.profiles || []).map((p) => \`
                <button type="button" class="profile-chip \${activeProf === p.id ? 'active' : ''}" data-action="apply-profile" data-profile="\${esc(p.id)}" title="\${esc((p.enabledServers || []).join(', ') || '0 servers')}">
                  <span>\${esc(p.name)} (\${(p.enabledServers || []).length})</span>
                  <span class="profile-del" data-action="delete-profile" data-profile="\${esc(p.id)}" title="Delete profile">×</span>
                </button>
              \`).join('')}
            </div>
            \${ui.savingProfileOpen ? \`
              <div class="profile-save-row">
                <input type="text" data-field="newProfileName" value="\${esc(ui.newProfileName)}" placeholder="Profile name (e.g. Frontend, Backend/Ops)" />
                <button type="button" class="btn-primary" data-action="submit-save-profile">Save</button>
              </div>
            \` : ''}
          </section>
        \` : '';

        const nudgesHtml = (appState.idleNudges || []).map((nudge) => \`
          <div class="nudge-banner">
            <span><strong>\${esc(nudge.serverName)}</strong>: \${esc(nudge.reason)}</span>
            <div class="nudge-actions">
              <button type="button" class="btn-secondary" data-action="pause-nudge-server" data-server="\${esc(nudge.serverName)}">Pause</button>
              <button type="button" class="btn-ghost" data-action="dismiss-nudge" data-server="\${esc(nudge.serverName)}" title="Dismiss reminder">×</button>
            </div>
          </div>
        \`).join('');

        root.innerHTML = \`
          <header class="top-bar">
            <span class="brand-title">MCP Pulse</span>
            <div class="btn-row">
              <button type="button" class="btn-ghost" data-action="import-bundle" title="Import shareable team MCP bundle">\${ICONS.importIcon}<span>Import</span></button>
              <button type="button" class="btn-ghost" data-action="export-bundle" title="Export sanitized team MCP bundle (secrets stripped)">\${ICONS.exportIcon}<span>Export</span></button>
              <button type="button" class="btn-secondary" data-action="probe-all" \${appState.isProbingAll ? 'disabled' : ''}>
                \${appState.isProbingAll ? ICONS.refreshSpin : ICONS.refresh}
                <span>\${appState.isProbingAll ? 'Probing' : 'Probe'}</span>
              </button>
              <button type="button" class="btn-primary" data-action="open-wizard">
                \${ICONS.plus}
                <span>Add</span>
              </button>
            </div>
          </header>

          <section class="summary-strip tabular">
            <div class="kpi-grid">
              <div class="kpi-cell">
                <span class="kpi-label">Server Health</span>
                <span class="kpi-value">\${totals.okCount}/\${totals.activeServers} OK</span>
                <span class="kpi-sub">\${totals.totalServers} configured locally</span>
              </div>
              <div class="kpi-cell">
                <span class="kpi-label">Context Overhead</span>
                <span class="kpi-value">\${formatTok(totals.activeTokens)} tok/turn</span>
                <span class="kpi-sub">\${savedTokens > 0 ? ('Saved ' + formatTok(savedTokens) + ' tok via filters') : 'Exact tool schema cost'}</span>
              </div>
            </div>
            <div class="budget-block">
              <div class="budget-header">
                <span>Prompt Context Share</span>
                <span><strong>\${pctLabel}</strong> of \${formatTok(ctxWindow)} window (\${formatTok(totals.activeTokens)} tok/msg)</span>
              </div>
              <svg class="budget-svg" viewBox="0 0 100 4" preserveAspectRatio="none">
                <rect class="budget-track" x="0" y="0" width="100" height="4" rx="2" />
                <rect class="\${barFillClass}" x="0" y="0" width="\${barWidth}" height="4" rx="2" />
              </svg>
            </div>
            <div class="runtime-bar">
              \${runtimePillsHtml}
            </div>
          </section>

          \${profilesHtml}
          \${nudgesHtml}

          \${!appState.workspaceTrusted ? \`
            <div class="banner banner-warn">
              \${ICONS.warn}
              <span>Workspace is untrusted: workspace-local MCP files are paused until trusted. Global MCP configs remain active.</span>
            </div>
          \` : ''}

          \${renderWizard()}

          \${appState.servers.length === 0 ? \`
            <div class="empty-state">
              \${ICONS.plug}
              <div class="empty-title">No MCP Servers Configured</div>
              <div class="empty-desc">Add a server from the 15 built-in presets or configure a custom stdio/HTTP server across Codex, Claude, Gemini, VS Code, and Cursor.</div>
              <button type="button" class="btn-primary" data-action="open-wizard">\${ICONS.plus}<span>Add MCP Server</span></button>
            </div>
          \` : \`
            <div class="server-list">
              \${appState.servers.map(renderServerCard).join('')}
            </div>
          \`}
        \`;

        if (activeSearchAttr) {
          const nextInput = root.querySelector('[data-tool-search="' + CSS.escape(activeSearchAttr) + '"]');
          if (nextInput) {
            nextInput.focus();
            if (selectionStart !== null) {
              nextInput.setSelectionRange(selectionStart, selectionStart);
            }
          }
        }
      }

      function recalcLocalProbeTokens(serverName, enabledList) {
        const probe = appState.probes[serverName];
        if (!probe || !Array.isArray(probe.tools)) return;
        let activeTokens = 0;
        let activeToolCount = 0;
        for (const t of probe.tools) {
          const isEnabled = !Array.isArray(enabledList) ? true : enabledList.includes(t.name);
          t.enabled = isEnabled;
          if (isEnabled) {
            activeTokens += t.tokens;
            activeToolCount++;
          }
        }
        probe.activeTokens = activeTokens;
        probe.activeToolCount = activeToolCount;
      }

      // Event Delegation (Zero inline handlers -> strict CSP)
      document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');

        if (action === 'open-wizard') {
          openNewWizard();
        } else if (action === 'export-bundle') {
          vscode.postMessage({ type: 'exportBundle' });
        } else if (action === 'import-bundle') {
          vscode.postMessage({ type: 'importBundle' });
        } else if (action === 'toggle-save-profile') {
          ui.savingProfileOpen = !ui.savingProfileOpen;
          render();
        } else if (action === 'submit-save-profile') {
          const pName = (ui.newProfileName || '').trim();
          if (pName) {
            vscode.postMessage({ type: 'saveProfile', profileName: pName });
            ui.newProfileName = '';
            ui.savingProfileOpen = false;
          }
        } else if (action === 'delete-profile') {
          e.stopPropagation();
          const pid = btn.getAttribute('data-profile');
          if (pid) vscode.postMessage({ type: 'deleteProfile', profileId: pid });
        } else if (action === 'apply-profile') {
          const pid = btn.getAttribute('data-profile');
          if (pid) vscode.postMessage({ type: 'applyProfile', profileId: pid });
        } else if (action === 'pause-nudge-server') {
          const srv = btn.getAttribute('data-server');
          if (srv) vscode.postMessage({ type: 'toggleServerEnabled', serverName: srv, enabled: false });
        } else if (action === 'dismiss-nudge') {
          const srv = btn.getAttribute('data-server');
          if (srv) vscode.postMessage({ type: 'dismissNudge', serverName: srv });
        } else if (action === 'toggle-tool-sort') {
          const srv = btn.getAttribute('data-server');
          if (srv) {
            ui.toolSort[srv] = (ui.toolSort[srv] || 'tokens') === 'tokens' ? 'alpha' : 'tokens';
            render();
          }
        } else if (action === 'close-wizard') {
          ui.wizardOpen = false;
          render();
        } else if (action === 'probe-all') {
          vscode.postMessage({ type: 'probeAll' });
        } else if (action === 'probe-one') {
          const srv = btn.getAttribute('data-server');
          if (srv) vscode.postMessage({ type: 'probeServer', serverName: srv });
        } else if (action === 'set-wizard-mode') {
          ui.wizardMode = btn.getAttribute('data-mode') || 'preset';
          if (ui.wizardMode === 'preset') {
            applyPresetToForm(ui.selectedPresetId);
          }
          render();
        } else if (action === 'pick-preset') {
          const pid = btn.getAttribute('data-preset');
          if (pid) {
            applyPresetToForm(pid);
            render();
          }
        } else if (action === 'set-transport') {
          ui.form.transport = btn.getAttribute('data-transport') || 'stdio';
          render();
        } else if (action === 'add-env-row') {
          ui.form.envRows.push({ key: '', value: '', placeholder: '', secret: true });
          render();
        } else if (action === 'remove-env-row') {
          const idx = Number(btn.getAttribute('data-index'));
          if (!Number.isNaN(idx)) {
            ui.form.envRows.splice(idx, 1);
            render();
          }
        } else if (action === 'submit-wizard') {
          const name = (ui.form.name || '').trim();
          if (!name) return;
          const envObj = {};
          for (const r of ui.form.envRows) {
            if (r.key && r.key.trim()) {
              envObj[r.key.trim()] = r.value;
            }
          }
          let enabledTools = undefined;
          if (ui.wizardMode === 'preset' && ui.applyReadOnlyPreset) {
            const preset = appState.presets.find((p) => p.id === ui.selectedPresetId);
            if (preset && preset.recommendedReadOnlyTools && preset.recommendedReadOnlyTools.length > 0) {
              enabledTools = [...preset.recommendedReadOnlyTools];
            }
          } else if (ui.editingOriginalName) {
            const orig = appState.servers.find((s) => s.name === ui.editingOriginalName);
            if (orig && orig.enabledTools) {
              enabledTools = [...orig.enabledTools];
            }
          }

          vscode.postMessage({
            type: 'saveServer',
            previousName: ui.editingOriginalName || undefined,
            clients: ui.form.clients,
            config: {
              name,
              transport: ui.form.transport,
              command: ui.form.transport === 'stdio' ? ui.form.command.trim() : undefined,
              args: ui.form.transport === 'stdio' ? parseArgsInput(ui.form.argsText) : undefined,
              url: ui.form.transport === 'http' ? ui.form.url.trim() : undefined,
              env: envObj,
              enabledTools
            }
          });
          ui.wizardOpen = false;
          render();
        } else if (action === 'edit-server') {
          const srv = btn.getAttribute('data-server');
          if (srv) openEditWizard(srv);
        } else if (action === 'toggle-tools-drawer') {
          const srv = btn.getAttribute('data-server');
          if (srv) {
            ui.expandedTools[srv] = !ui.expandedTools[srv];
            render();
          }
        } else if (action === 'toggle-sync-drawer') {
          const srvName = btn.getAttribute('data-server');
          if (srvName) {
            if (ui.expandedSync[srvName]) {
              delete ui.expandedSync[srvName];
            } else {
              const srv = appState.servers.find((s) => s.name === srvName);
              ui.expandedSync[srvName] = srv ? [...srv.clients] : [];
            }
            render();
          }
        } else if (action === 'apply-sync') {
          const srvName = btn.getAttribute('data-server');
          const chosen = srvName ? ui.expandedSync[srvName] : null;
          if (srvName && Array.isArray(chosen) && chosen.length > 0) {
            vscode.postMessage({ type: 'syncClients', serverName: srvName, clients: chosen });
            delete ui.expandedSync[srvName];
            render();
          }
        } else if (action === 'tools-enable-all') {
          const srvName = btn.getAttribute('data-server');
          if (srvName) {
            recalcLocalProbeTokens(srvName, undefined);
            vscode.postMessage({ type: 'updateToolsFilter', serverName: srvName, enabledTools: undefined });
            render();
          }
        } else if (action === 'tools-readonly') {
          const srvName = btn.getAttribute('data-server');
          const probe = srvName ? appState.probes[srvName] : null;
          if (srvName && probe && Array.isArray(probe.tools) && probe.tools.length > 0) {
            const preset = appState.presets.find((p) => p.serverKey === srvName || p.id === srvName);
            const presetSet = new Set((preset && preset.recommendedReadOnlyTools) || []);
            const roPattern = /(^|_|-)(get|list|read|search|query|find|inspect|fetch|status|diff|log|show|snapshot|describe|check|resolve)(_|-|$)/i;
            const roTools = probe.tools
              .filter((t) => t.readOnlyHint || presetSet.has(t.name) || roPattern.test(t.name))
              .map((t) => t.name);
            const nextList = roTools.length > 0 ? roTools : probe.tools.map((t) => t.name);
            recalcLocalProbeTokens(srvName, nextList);
            vscode.postMessage({ type: 'updateToolsFilter', serverName: srvName, enabledTools: nextList });
            render();
          }
        } else if (action === 'ask-delete') {
          ui.confirmDelete = btn.getAttribute('data-server');
          render();
        } else if (action === 'cancel-delete') {
          ui.confirmDelete = null;
          render();
        } else if (action === 'confirm-delete') {
          const srvName = btn.getAttribute('data-server');
          ui.confirmDelete = null;
          if (srvName) {
            vscode.postMessage({ type: 'deleteServer', serverName: srvName });
          }
        }
      });

      document.addEventListener('change', (e) => {
        const el = e.target;
        if (!el || !el.getAttribute) return;
        const action = el.getAttribute('data-action');

        if (action === 'toggle-server-enabled') {
          const srvName = el.getAttribute('data-server');
          if (srvName) {
            vscode.postMessage({
              type: 'toggleServerEnabled',
              serverName: srvName,
              enabled: Boolean(el.checked)
            });
          }
        } else if (action === 'toggle-readonly-preset') {
          ui.applyReadOnlyPreset = Boolean(el.checked);
        } else if (action === 'toggle-wizard-client') {
          const cid = el.getAttribute('data-client');
          if (!cid) return;
          if (el.checked && !ui.form.clients.includes(cid)) {
            ui.form.clients.push(cid);
          } else if (!el.checked) {
            ui.form.clients = ui.form.clients.filter((x) => x !== cid);
          }
        } else if (action === 'toggle-sync-client') {
          const srvName = el.getAttribute('data-server');
          const cid = el.getAttribute('data-client');
          if (!srvName || !cid || !Array.isArray(ui.expandedSync[srvName])) return;
          if (el.checked && !ui.expandedSync[srvName].includes(cid)) {
            ui.expandedSync[srvName].push(cid);
          } else if (!el.checked) {
            ui.expandedSync[srvName] = ui.expandedSync[srvName].filter((x) => x !== cid);
          }
        } else if (action === 'toggle-tool') {
          const srvName = el.getAttribute('data-server');
          const toolName = el.getAttribute('data-tool');
          const probe = srvName ? appState.probes[srvName] : null;
          if (!srvName || !toolName || !probe || !Array.isArray(probe.tools)) return;

          const nextEnabled = [];
          for (const t of probe.tools) {
            const isChecked = t.name === toolName ? Boolean(el.checked) : Boolean(t.enabled);
            if (isChecked) nextEnabled.push(t.name);
          }
          // If all tools are checked, clear enabled_tools filter; if 0 checked, pass disabledTools for all
          const allChecked = nextEnabled.length === probe.tools.length;
          const noneChecked = nextEnabled.length === 0;
          recalcLocalProbeTokens(srvName, allChecked ? undefined : nextEnabled);
          vscode.postMessage({
            type: 'updateToolsFilter',
            serverName: srvName,
            enabledTools: allChecked || noneChecked ? undefined : nextEnabled,
            disabledTools: noneChecked ? probe.tools.map((t) => t.name) : undefined
          });
          render();
        }
      });

      document.addEventListener('input', (e) => {
        const el = e.target;
        if (!el || !el.getAttribute) return;

        const field = el.getAttribute('data-field');
        if (field) {
          if (field === 'newProfileName') {
            ui.newProfileName = el.value;
            return;
          }
          ui.form[field] = el.value;
          return;
        }

        const envKeyIdx = el.getAttribute('data-env-key');
        if (envKeyIdx !== null) {
          const idx = Number(envKeyIdx);
          if (ui.form.envRows[idx]) {
            ui.form.envRows[idx].key = el.value;
          }
          return;
        }

        const envValIdx = el.getAttribute('data-env-val');
        if (envValIdx !== null) {
          const idx = Number(envValIdx);
          if (ui.form.envRows[idx]) {
            ui.form.envRows[idx].value = el.value;
          }
          return;
        }

        const searchSrv = el.getAttribute('data-tool-search');
        if (searchSrv) {
          ui.toolSearch[searchSrv] = el.value;
          render();
        }
      });

      window.addEventListener('message', (event) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'state') {
          appState = msg.payload;
          render();
        } else if (msg.type === 'openWizard') {
          openNewWizard();
        }
      });

      vscode.postMessage({ type: 'ready' });
    })();
  </script>
</body>
</html>`;
}
