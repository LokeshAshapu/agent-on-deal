import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const REPORT_DIR = path.join(REPO_ROOT, 'qa-artifacts', 'reports');
const JSON_REPORT = path.join(REPORT_DIR, 'consolidated-qa-report.json');
const MD_REPORT = path.join(REPORT_DIR, 'consolidated-qa-report.md');

const VALID_SUITES = ['all', 'health', 'static', 'unit', 'integration', 'security', 'e2e', 'a11y', 'perf'];

function parseSuiteArg() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--suite');
  if (idx >= 0 && args[idx + 1]) return args[idx + 1].toLowerCase();
  const eq = args.find((a) => a.startsWith('--suite='));
  if (eq) return eq.split('=')[1].toLowerCase();
  if (args[0] && !args[0].startsWith('-')) return args[0].toLowerCase();
  return 'all';
}

function checkTcp(host, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
    sock.connect(port, host);
  });
}

async function checkHttp(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function runHealthPhase() {
  const started = Date.now();
  const httpTargets = [
    { name: 'API Health', url: 'http://localhost:4000/api/v1/health' },
    { name: 'Swagger Docs', url: 'http://localhost:4000/api/docs' },
    { name: 'Public Marketplace', url: 'http://localhost:3000/' },
    { name: 'Business Portal', url: 'http://localhost:3001/' },
    { name: 'Super Admin Portal', url: 'http://localhost:3002/' },
    { name: 'Mailpit Web UI', url: 'http://localhost:8025/' },
  ];
  const tcpTargets = [
    { name: 'PostgreSQL', host: '127.0.0.1', port: 5432 },
    { name: 'Redis', host: '127.0.0.1', port: 6379 },
    { name: 'Mailpit SMTP', host: '127.0.0.1', port: 1025 },
  ];

  const checks = [];
  for (const t of httpTargets) {
    const res = await checkHttp(t.url);
    checks.push({ ...t, ok: res.ok, detail: res.ok ? `HTTP ${res.status}` : res.error || `HTTP ${res.status}` });
  }
  for (const t of tcpTargets) {
    const ok = await checkTcp(t.host, t.port);
    checks.push({ ...t, ok, detail: ok ? `${t.host}:${t.port} open` : `${t.host}:${t.port} unreachable` });
  }

  for (const c of checks) {
    console.log(`[${c.ok ? 'OK' : 'DOWN'}] ${c.name.padEnd(20)} ${c.detail}`);
  }

  const passed = checks.every((c) => c.ok);
  return {
    id: 'health',
    label: 'Environment & Service Health',
    status: passed ? 'PASSED' : 'FAILED',
    durationMs: Date.now() - started,
    exitCode: passed ? 0 : 1,
    checks,
  };
}

function runShellStep(id, label, commandLine, extraEnv = {}) {
  const started = Date.now();
  console.log(`\n=== [${id.toUpperCase()}] ${label} ===`);
  return new Promise((resolve) => {
    const child = spawn(commandLine, {
      cwd: REPO_ROOT,
      shell: true,
      stdio: 'inherit',
      env: { ...process.env, ...extraEnv },
    });
    child.on('close', (code) => {
      resolve({
        id,
        label,
        command: commandLine,
        status: code === 0 ? 'PASSED' : 'FAILED',
        exitCode: code ?? 1,
        durationMs: Date.now() - started,
      });
    });
  });
}

function writeConsolidatedReport(suite, phaseResults, startedAt) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const overallPassed = phaseResults.every((p) => p.status === 'PASSED');

  const payload = {
    suite,
    startedAt,
    completedAt: new Date().toISOString(),
    overallStatus: overallPassed ? 'PASSED' : 'FAILED',
    phases: phaseResults,
    artifacts: {
      playwrightE2eJson: fs.existsSync(path.join(REPO_ROOT, 'qa-artifacts', 'e2e-results.json'))
        ? 'qa-artifacts/e2e-results.json'
        : fs.existsSync(path.join(REPO_ROOT, 'qa-artifacts', 'playwright-results.json'))
          ? 'qa-artifacts/playwright-results.json'
          : null,
      playwrightE2eHtml: fs.existsSync(path.join(REPO_ROOT, 'qa-artifacts', 'playwright-report-e2e', 'index.html'))
        ? 'qa-artifacts/playwright-report-e2e/index.html'
        : null,
      a11yJson: fs.existsSync(path.join(REPORT_DIR, 'a11y-report.json')) ? 'qa-artifacts/reports/a11y-report.json' : null,
      lighthouseJson: fs.existsSync(path.join(REPORT_DIR, 'lighthouse-summary.json'))
        ? 'qa-artifacts/reports/lighthouse-summary.json'
        : null,
    },
  };
  fs.writeFileSync(JSON_REPORT, JSON.stringify(payload, null, 2));

  const lines = [
    `# AGENT ON DEAL — Consolidated Local QA Execution Report`,
    ``,
    `- **Suite Requested:** \`${suite}\``,
    `- **Overall Status:** **${payload.overallStatus}**`,
    `- **Started:** ${payload.startedAt}`,
    `- **Completed:** ${payload.completedAt}`,
    ``,
    `## Phase Summary`,
    ``,
    `| Phase | Description | Status | Duration (s) | Exit Code |`,
    `| :--- | :--- | :--- | ---: | ---: |`,
    ...phaseResults.map(
      (p) => `| \`${p.id}\` | ${p.label} | ${p.status} | ${(p.durationMs / 1000).toFixed(2)} | ${p.exitCode} |`,
    ),
    ``,
    `## Generated Artifacts`,
    ``,
    `- Consolidated JSON: \`qa-artifacts/reports/consolidated-qa-report.json\``,
    `- Playwright E2E HTML: \`${payload.artifacts.playwrightE2eHtml || 'not generated in this run'}\``,
    `- Playwright E2E JSON: \`${payload.artifacts.playwrightE2eJson || 'not generated in this run'}\``,
    `- axe-core JSON: \`${payload.artifacts.a11yJson || 'not generated in this run'}\``,
    `- Lighthouse Summary JSON: \`${payload.artifacts.lighthouseJson || 'not generated in this run'}\``,
    ``,
  ];
  fs.writeFileSync(MD_REPORT, lines.join('\n'));
  return { payload, overallPassed };
}

async function main() {
  const suite = parseSuiteArg();
  if (!VALID_SUITES.includes(suite)) {
    console.error(`Invalid --suite "${suite}". Valid values: ${VALID_SUITES.join(', ')}`);
    process.exit(1);
  }

  const startedAt = new Date().toISOString();
  const results = [];

  if (suite === 'all' || suite === 'health') {
    results.push(await runHealthPhase());
    if (suite === 'all' && results[results.length - 1].status !== 'PASSED') {
      console.warn('Warning: One or more health checks reported DOWN before test suites started.');
    }
  }
  if (suite === 'all' || suite === 'static') {
    results.push(
      await runShellStep(
        'static',
        'Prisma Validate + Lint + Typecheck',
        'pnpm --filter @aod/api run prisma:validate && pnpm run lint && pnpm run typecheck',
      ),
    );
  }
  if (suite === 'all' || suite === 'unit') {
    results.push(await runShellStep('unit', 'Unit & Package Tests (Jest + Vitest)', 'pnpm run test'));
  }
  if (suite === 'all' || suite === 'integration') {
    results.push(await runShellStep('integration', 'Live DB/PostGIS/Redis/Mailpit Integration Suite', 'pnpm run test:integration'));
  }
  if (suite === 'all' || suite === 'security') {
    results.push(await runShellStep('security', 'OWASP / RBAC / IDOR / CSRF / WS / Webhook Security Suite', 'pnpm run test:security'));
  }
  if (suite === 'all' || suite === 'e2e') {
    results.push(
      await runShellStep('e2e', 'Playwright End-to-End Suites (Portals 3000/3001/3002)', 'pnpm run test:e2e', {
        PLAYWRIGHT_HTML_OUTPUT: 'qa-artifacts/playwright-report-e2e',
        PLAYWRIGHT_JSON_OUTPUT: 'qa-artifacts/e2e-results.json',
      }),
    );
  }
  if (suite === 'all' || suite === 'a11y') {
    results.push(
      await runShellStep('a11y', 'Playwright + axe-core WCAG 2.1 AA Accessibility Suite', 'pnpm run test:a11y', {
        PLAYWRIGHT_HTML_OUTPUT: 'qa-artifacts/playwright-report-a11y',
        PLAYWRIGHT_JSON_OUTPUT: 'qa-artifacts/a11y-results.json',
      }),
    );
  }
  if (suite === 'all' || suite === 'perf') {
    results.push(await runShellStep('perf', 'Headless Lighthouse Audit (3000/3001/3002)', 'node scripts/qa-lighthouse.mjs'));
  }

  const { overallPassed } = writeConsolidatedReport(suite, results, startedAt);
  console.log(`\nConsolidated QA Report written to:`);
  console.log(`  - ${MD_REPORT}`);
  console.log(`  - ${JSON_REPORT}`);
  process.exit(overallPassed ? 0 : 1);
}

main().catch((err) => {
  console.error('Fatal QA runner error:', err);
  process.exit(1);
});
