import * as fs from 'node:fs';
import * as path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { QA_URLS } from '../fixtures/aod-qa';

interface A11yPageReport {
  portal: string;
  url: string;
  violations: Array<{
    id: string;
    impact: string | null | undefined;
    description: string;
    nodesCount: number;
    helpUrl: string;
    sampleNodes: Array<{ target: string[]; failureSummary?: string }>;
  }>;
  passesCount: number;
}

const reports: A11yPageReport[] = [];

test.describe('AGENT ON DEAL Enterprise Accessibility Audit (axe-core WCAG 2.1 AA)', () => {
  test.afterAll(() => {
    const outDir = path.resolve(__dirname, '../../qa-artifacts/reports');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'a11y-report.json'),
      JSON.stringify({ generatedAt: new Date().toISOString(), pages: reports }, null, 2),
    );
  });

  const targets: Array<{ portal: string; url: string; waitForText?: string }> = [
    { portal: 'web-home', url: `${QA_URLS.web}/`, waitForText: 'AGENT ON DEAL' },
    { portal: 'web-search', url: `${QA_URLS.web}/search`, waitForText: 'Property Discovery' },
    { portal: 'web-tools', url: `${QA_URLS.web}/tools`, waitForText: 'Investment Calculators' },
    { portal: 'web-login', url: `${QA_URLS.web}/auth/login`, waitForText: 'Sign In' },
    { portal: 'web-register', url: `${QA_URLS.web}/auth/register`, waitForText: 'Full Name' },
    { portal: 'business-login', url: `${QA_URLS.business}/`, waitForText: 'Agent Portal Sign In' },
    { portal: 'admin-login', url: `${QA_URLS.admin}/`, waitForText: 'Platform Administration Sign In' },
  ];

  for (const target of targets) {
    test(`audits WCAG 2.0/2.1 A/AA compliance for ${target.portal} (${target.url})`, async ({ page }, testInfo) => {
      await page.goto(target.url, { waitUntil: 'domcontentloaded' });
      if (target.waitForText) {
        await page.getByText(target.waitForText).first().waitFor({ state: 'visible', timeout: 20_000 });
      }
      // Wait for initial async homepage data/skeletons to settle before auditing contrast and semantics
      await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);

      // Confirm keyboard Tab moves focus to an interactive element in the portal
      await page.keyboard.press('Tab');
      const hasFocusedInteractive = await page.evaluate(() => {
        const el = document.activeElement;
        return Boolean(el && el !== document.body && el !== document.documentElement);
      });
      expect(hasFocusedInteractive, `Expected keyboard Tab focus target on ${target.portal}`).toBe(true);

      const results = await new AxeBuilder({ page })
        // Exclude Next.js development-only devtools/overlay portal so dev-mode UI does not cause false positives
        .exclude('nextjs-portal')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();

      await testInfo.attach(`${target.portal}-axe-results`, {
        body: JSON.stringify(results, null, 2),
        contentType: 'application/json',
      });

      expect(
        results.passes.length + results.violations.length + results.incomplete.length,
        `axe-core evaluated zero rules on ${target.portal}`,
      ).toBeGreaterThan(0);

      reports.push({
        portal: target.portal,
        url: target.url,
        passesCount: results.passes.length,
        violations: results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          description: v.description,
          nodesCount: v.nodes.length,
          helpUrl: v.helpUrl,
          sampleNodes: v.nodes.slice(0, 5).map((n) => ({
            target: n.target.map((t) => String(t)),
            failureSummary: n.failureSummary,
          })),
        })),
      });

      const blockingViolations = results.violations.filter((v) =>
        ['critical', 'serious'].includes(v.impact ?? ''),
      );
      const diagnosticSummary = blockingViolations
        .map((v) => {
          const selectors = v.nodes
            .slice(0, 3)
            .map((n) => `${n.target.map((t) => String(t)).join(' ')} (${n.failureSummary || v.description})`)
            .join('; ');
          return `[${v.impact?.toUpperCase()}] ${v.id} (${v.helpUrl}): ${selectors}`;
        })
        .join('\n');

      expect(
        blockingViolations,
        `Serious/critical accessibility violations on ${target.portal}:\n${diagnosticSummary}`,
      ).toEqual([]);
    });
  }
});
