export type McpTransportType = 'stdio' | 'http';

export interface PresetEnvVar {
  name: string;
  description: string;
  placeholder?: string;
  secret: boolean;
  optional?: boolean;
}

export interface McpServerPreset {
  id: string;
  name: string;
  serverKey: string;
  category: 'Observability' | 'Developer' | 'Browser' | 'Database' | 'Search & Docs' | 'Productivity';
  description: string;
  transport: McpTransportType;
  command?: string;
  args?: string[];
  url?: string;
  requiredEnv: PresetEnvVar[];
  recommendedReadOnlyTools: string[];
}

export const MCP_PRESETS: readonly McpServerPreset[] = [
  {
    id: 'grafana',
    name: 'Grafana',
    serverKey: 'grafana',
    category: 'Observability',
    description: 'Query Prometheus metrics, Loki logs, dashboards, alerts, and incidents from Grafana.',
    transport: 'stdio',
    command: 'uvx',
    args: ['mcp-grafana'],
    requiredEnv: [
      {
        name: 'GRAFANA_URL',
        description: 'Grafana instance URL',
        placeholder: 'https://grafana.example.com',
        secret: false,
      },
      {
        name: 'GRAFANA_API_KEY',
        description: 'Grafana service account token',
        placeholder: 'glsa_...',
        secret: true,
      },
    ],
    recommendedReadOnlyTools: [
      'list_datasources',
      'get_datasource_by_uid',
      'query_prometheus',
      'query_loki_logs',
      'search_dashboards',
      'get_dashboard_by_uid',
      'list_alert_rules',
      'list_incidents',
    ],
  },
  {
    id: 'github',
    name: 'GitHub',
    serverKey: 'github',
    category: 'Developer',
    description: 'Inspect repositories, pull requests, issues, code search, and commits via GitHub API.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
    requiredEnv: [
      {
        name: 'GITHUB_PERSONAL_ACCESS_TOKEN',
        description: 'GitHub fine-grained or classic PAT',
        placeholder: 'ghp_...',
        secret: true,
      },
    ],
    recommendedReadOnlyTools: [
      'get_file_contents',
      'search_repositories',
      'search_code',
      'search_issues',
      'list_issues',
      'get_issue',
      'list_pull_requests',
      'get_pull_request',
      'list_commits',
    ],
  },
  {
    id: 'context7',
    name: 'Context7',
    serverKey: 'context7',
    category: 'Search & Docs',
    description: 'Fetch up-to-date, version-specific documentation and code examples for libraries.',
    transport: 'http',
    url: 'https://mcp.context7.com/mcp',
    requiredEnv: [
      {
        name: 'CONTEXT7_API_KEY',
        description: 'Optional Context7 API key for higher rate limits',
        placeholder: 'ctx7sk_...',
        secret: true,
        optional: true,
      },
    ],
    recommendedReadOnlyTools: [
      'resolve-library-id',
      'get-library-docs',
      'query-docs',
    ],
  },
  {
    id: 'playwright',
    name: 'Playwright',
    serverKey: 'playwright',
    category: 'Browser',
    description: 'Automate headless/headed browser navigation, accessibility snapshots, and console inspection.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@playwright/mcp@latest'],
    requiredEnv: [],
    recommendedReadOnlyTools: [
      'browser_navigate',
      'browser_snapshot',
      'browser_take_screenshot',
      'browser_console_messages',
      'browser_network_requests',
      'browser_tab_list',
    ],
  },
  {
    id: 'chrome-devtools',
    name: 'Chrome DevTools',
    serverKey: 'chrome-devtools',
    category: 'Browser',
    description: 'Inspect live Chrome DOM, network waterfall, console logs, and Core Web Vitals traces.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'chrome-devtools-mcp@latest'],
    requiredEnv: [],
    recommendedReadOnlyTools: [
      'list_pages',
      'take_snapshot',
      'take_screenshot',
      'list_network_requests',
      'get_network_request',
      'list_console_messages',
      'performance_start_trace',
      'performance_stop_trace',
    ],
  },
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    serverKey: 'postgresql',
    category: 'Database',
    description: 'Inspect PostgreSQL database schemas and run read-only SQL queries.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-postgres'],
    requiredEnv: [
      {
        name: 'POSTGRES_URL',
        description: 'PostgreSQL connection URI',
        placeholder: 'postgresql://readonly:pass@localhost:5432/app',
        secret: true,
      },
    ],
    recommendedReadOnlyTools: [
      'query',
    ],
  },
  {
    id: 'supabase',
    name: 'Supabase',
    serverKey: 'supabase',
    category: 'Database',
    description: 'Inspect Supabase projects, Postgres tables, migrations, logs, and security advisors.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@supabase/mcp-server-supabase@latest', '--read-only'],
    requiredEnv: [
      {
        name: 'SUPABASE_ACCESS_TOKEN',
        description: 'Supabase Personal Access Token',
        placeholder: 'sbp_...',
        secret: true,
      },
    ],
    recommendedReadOnlyTools: [
      'list_projects',
      'get_project',
      'list_tables',
      'list_extensions',
      'list_migrations',
      'execute_sql',
      'get_logs',
      'get_advisors',
      'search_docs',
    ],
  },
  {
    id: 'sentry',
    name: 'Sentry',
    serverKey: 'sentry',
    category: 'Observability',
    description: 'Investigate production errors, stack traces, issues, and release health in Sentry.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@sentry/mcp-server@latest'],
    requiredEnv: [
      {
        name: 'SENTRY_ACCESS_TOKEN',
        description: 'Sentry User Auth Token',
        placeholder: 'sntryu_...',
        secret: true,
      },
    ],
    recommendedReadOnlyTools: [
      'find_organizations',
      'find_projects',
      'find_issues',
      'get_issue_details',
      'get_trace_details',
      'search_events',
      'search_issues',
    ],
  },
  {
    id: 'filesystem',
    name: 'Filesystem',
    serverKey: 'filesystem',
    category: 'Developer',
    description: 'Sandboxed local file reading, directory tree inspection, and pattern search.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
    requiredEnv: [],
    recommendedReadOnlyTools: [
      'read_file',
      'read_text_file',
      'read_multiple_files',
      'list_directory',
      'directory_tree',
      'search_files',
      'get_file_info',
      'list_allowed_directories',
    ],
  },
  {
    id: 'git',
    name: 'Git',
    serverKey: 'git',
    category: 'Developer',
    description: 'Inspect local Git repository history, diffs, branches, and commit trees.',
    transport: 'stdio',
    command: 'uvx',
    args: ['mcp-server-git'],
    requiredEnv: [],
    recommendedReadOnlyTools: [
      'git_status',
      'git_diff_unstaged',
      'git_diff_staged',
      'git_diff',
      'git_log',
      'git_show',
      'git_branch',
    ],
  },
  {
    id: 'exa',
    name: 'Exa',
    serverKey: 'exa',
    category: 'Search & Docs',
    description: 'Neural semantic web search, code context retrieval, and research crawling via Exa.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'exa-mcp-server'],
    requiredEnv: [
      {
        name: 'EXA_API_KEY',
        description: 'Exa Search API key',
        placeholder: 'exa-...',
        secret: true,
      },
    ],
    recommendedReadOnlyTools: [
      'web_search_exa',
      'get_code_context_exa',
      'crawling_exa',
      'company_research_exa',
    ],
  },
  {
    id: 'firecrawl',
    name: 'Firecrawl',
    serverKey: 'firecrawl',
    category: 'Search & Docs',
    description: 'Turn web pages and documentation sites into clean LLM-ready Markdown.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'firecrawl-mcp'],
    requiredEnv: [
      {
        name: 'FIRECRAWL_API_KEY',
        description: 'Firecrawl API key',
        placeholder: 'fc-...',
        secret: true,
      },
    ],
    recommendedReadOnlyTools: [
      'firecrawl_scrape',
      'firecrawl_map',
      'firecrawl_search',
      'firecrawl_check_crawl_status',
      'firecrawl_extract',
    ],
  },
  {
    id: 'linear',
    name: 'Linear',
    serverKey: 'linear',
    category: 'Productivity',
    description: 'Browse and triage Linear issues, cycles, projects, and team roadmaps over HTTP MCP.',
    transport: 'http',
    url: 'https://mcp.linear.app/mcp',
    requiredEnv: [
      {
        name: 'LINEAR_API_KEY',
        description: 'Linear Personal API key (sent as Authorization Bearer header)',
        placeholder: 'lin_api_...',
        secret: true,
      },
    ],
    recommendedReadOnlyTools: [
      'list_issues',
      'get_issue',
      'list_projects',
      'get_project',
      'list_teams',
      'list_users',
      'list_cycles',
      'search_documentation',
    ],
  },
  {
    id: 'notion',
    name: 'Notion',
    serverKey: 'notion',
    category: 'Productivity',
    description: 'Search and read Notion workspaces, databases, pages, and nested blocks.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@notionhq/notion-mcp-server'],
    requiredEnv: [
      {
        name: 'NOTION_TOKEN',
        description: 'Notion Internal Integration Secret',
        placeholder: 'ntn_...',
        secret: true,
      },
    ],
    recommendedReadOnlyTools: [
      'API-post-search',
      'API-retrieve-a-page',
      'API-get-block-children',
      'API-retrieve-a-database',
      'API-post-database-query',
      'API-get-self',
    ],
  },
  {
    id: 'slack',
    name: 'Slack',
    serverKey: 'slack',
    category: 'Productivity',
    description: 'Read Slack channels, thread replies, and workspace user directories.',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-slack'],
    requiredEnv: [
      {
        name: 'SLACK_BOT_TOKEN',
        description: 'Slack Bot User OAuth Token',
        placeholder: 'xoxb-...',
        secret: true,
      },
      {
        name: 'SLACK_TEAM_ID',
        description: 'Slack Workspace Team ID',
        placeholder: 'T01234567',
        secret: false,
      },
    ],
    recommendedReadOnlyTools: [
      'slack_list_channels',
      'slack_get_channel_history',
      'slack_get_thread_replies',
      'slack_get_users',
      'slack_get_user_profile',
    ],
  },
];

export function getPresetById(id: string): McpServerPreset | undefined {
  return MCP_PRESETS.find((p) => p.id === id || p.serverKey === id);
}
