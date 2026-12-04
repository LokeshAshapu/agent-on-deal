import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import type { APIRequestContext, Page } from '@playwright/test';

export const QA_URLS = {
  web: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
  business: process.env.PLAYWRIGHT_BUSINESS_URL || 'http://localhost:3000/workspace',
  admin: process.env.PLAYWRIGHT_ADMIN_URL || 'http://localhost:3000/admin',
  api: (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, ''),
  mailpit: (process.env.MAILPIT_API_URL || 'http://127.0.0.1:8025/api/v1').replace(/\/$/, ''),
};

const REPO_ROOT = path.resolve(__dirname, '../..');

function runCleanupCli(args: string[]) {
  const res =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/c', 'pnpm', '--filter', '@aod/api', 'exec', 'tsx', '../../tests/fixtures/qa-cleanup-cli.ts', ...args], {
        cwd: REPO_ROOT,
        stdio: 'pipe',
      })
      : spawnSync('pnpm', ['--filter', '@aod/api', 'exec', 'tsx', '../../tests/fixtures/qa-cleanup-cli.ts', ...args], {
        cwd: REPO_ROOT,
        stdio: 'pipe',
      });
  if (res.status !== 0) {
    throw new Error(`QA cleanup failed: ${res.stderr?.toString() || res.stdout?.toString()}`);
  }
}

export function cleanupQaTagSync(tag: string) {
  runCleanupCli(['tag', tag]);
}

export function resetUnitReservationSync(tag: string, unitReference: string) {
  runCleanupCli(['unit', tag, unitReference]);
}

export async function fetchMailpitOtpForEmail(request: APIRequestContext, email: string): Promise<{ code: string; msgId: string }> {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const res = await request.get(`${QA_URLS.mailpit}/search?query=${encodeURIComponent(email)}`);
    if (res.ok()) {
      const json = (await res.json()) as { messages?: Array<{ ID: string }> };
      const msgId = json.messages?.[0]?.ID;
      if (msgId) {
        const msgRes = await request.get(`${QA_URLS.mailpit}/message/${msgId}`);
        if (msgRes.ok()) {
          const detail = (await msgRes.json()) as { Text?: string; HTML?: string };
          const text = detail.Text || detail.HTML || '';
          const match = text.match(/\b(\d{6})\b/);
          if (match?.[1]) {
            return { code: match[1], msgId };
          }
        }
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for Mailpit OTP email for ${email}`);
}

export async function deleteMailpitMessage(request: APIRequestContext, msgId: string) {
  await request
    .delete(`${QA_URLS.mailpit}/messages`, { data: { IDs: [msgId] } })
    .catch(() => undefined);
}

export async function loginBusinessPortal(page: Page, email: string, password = 'Password123!') {
  await page.goto(`${QA_URLS.web}/auth/login`, { waitUntil: 'domcontentloaded' });
  const emailInput = page.locator('#email');
  await emailInput.waitFor({ state: 'visible', timeout: 15_000 });
  await emailInput.fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('main').getByRole('button', { name: /Sign In/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/auth/login'), { timeout: 20_000 });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  if (!page.url().includes('/workspace')) {
    await page.goto(QA_URLS.business);
  }
  await page.getByRole('link', { name: /My Profile & Verification|Overview/i }).first().waitFor({ state: 'visible', timeout: 20_000 });
}

export async function loginAdminPortal(page: Page, email: string, password = 'Password123!') {
  await page.goto(`${QA_URLS.web}/auth/login`, { waitUntil: 'domcontentloaded' });
  const emailInput = page.locator('#email');
  await emailInput.waitFor({ state: 'visible', timeout: 15_000 });
  await emailInput.fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('main').getByRole('button', { name: /Sign In/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/auth/login'), { timeout: 20_000 });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  if (!page.url().includes('/admin')) {
    await page.goto(QA_URLS.admin);
  }
  await page.getByText(/Agent-to-Agent Operations/i).waitFor({ state: 'visible', timeout: 20_000 });
}
