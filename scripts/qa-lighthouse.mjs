import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const REPO_ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(REPO_ROOT, 'qa-artifacts', 'lighthouse');
const SUMMARY_FILE = path.join(REPO_ROOT, 'qa-artifacts', 'reports', 'lighthouse-summary.json');

const TARGETS = [
  { id: 'web-marketplace', url: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000/' },
  { id: 'business-portal', url: process.env.PLAYWRIGHT_BUSINESS_URL || 'http://localhost:3001/' },
  { id: 'admin-portal', url: process.env.PLAYWRIGHT_ADMIN_URL || 'http://localhost:3002/' },
];

async function run() {
  const lhEntry = require.resolve('lighthouse');
  const lhRequire = createRequire(lhEntry);
  const { default: lighthouse } = await import(new URL(`file:///${lhEntry.replace(/\\/g, '/')}`).href);
  const chromeLauncher = lhRequire('chrome-launcher');

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(SUMMARY_FILE), { recursive: true });

  const chromePath = chromium.executablePath();
  const chrome = await chromeLauncher.launch({
    chromePath,
    chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const results = [];
  try {
    for (const target of TARGETS) {
      // Warm initial Next.js dev route before scoring
      await fetch(target.url).catch(() => undefined);

      const runnerResult = await lighthouse(target.url, {
        port: chrome.port,
        output: ['json', 'html'],
        logLevel: 'error',
        onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
      });

      if (!runnerResult) {
        throw new Error(`Lighthouse returned empty result for ${target.url}`);
      }

      const [jsonReport, htmlReport] = Array.isArray(runnerResult.report)
        ? runnerResult.report
        : [runnerResult.report, ''];

      fs.writeFileSync(path.join(OUT_DIR, `${target.id}.report.json`), jsonReport);
      if (htmlReport) {
        fs.writeFileSync(path.join(OUT_DIR, `${target.id}.report.html`), htmlReport);
      }

      const lhr = runnerResult.lhr;
      results.push({
        id: target.id,
        url: target.url,
        note: 'Measured against local Next.js dev server; production build (next start) will yield significantly lower JS payload and higher performance score.',
        scores: {
          performance: Math.round((lhr.categories.performance?.score ?? 0) * 100),
          accessibility: Math.round((lhr.categories.accessibility?.score ?? 0) * 100),
          bestPractices: Math.round((lhr.categories['best-practices']?.score ?? 0) * 100),
          seo: Math.round((lhr.categories.seo?.score ?? 0) * 100),
        },
        metrics: {
          fcp: lhr.audits['first-contentful-paint']?.displayValue || null,
          lcp: lhr.audits['largest-contentful-paint']?.displayValue || null,
          cls: lhr.audits['cumulative-layout-shift']?.displayValue || null,
          tbt: lhr.audits['total-blocking-time']?.displayValue || null,
          ttfb: lhr.audits['server-response-time']?.displayValue || null,
        },
      });
    }
  } finally {
    await chrome.kill();
  }

  fs.writeFileSync(
    SUMMARY_FILE,
    JSON.stringify({ generatedAt: new Date().toISOString(), targets: results }, null, 2),
  );
  console.log(JSON.stringify(results, null, 2));
}

run().catch((err) => {
  console.error('Lighthouse QA failure:', err);
  process.exit(1);
});
