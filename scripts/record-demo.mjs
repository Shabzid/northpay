#!/usr/bin/env node
/**
 * Records the NorthPay sandbox demo video (portal + public pay page + simulator log).
 *
 * Prerequisites (all sandbox):
 *   - backend running on :4000 with SANDBOX_MODE=true and SANDBOX_FIXED_OTP=123456
 *   - merchant-portal running (pnpm build && pnpm start -p 3100)
 *   - `pnpm --filter @northpay/backend simulate` run at least once (creates transactions,
 *     clearing and a T+1 settlement); its output saved to a text file for the log scene
 *   - a pending payment link reference (created by a terminal; see docs/presentation/README.md)
 *
 *   PORTAL=http://localhost:3100 LINKREF=NPQR... SIM_LOG=/path/sim.txt OUT=/path/dir node scripts/record-demo.mjs
 *
 * Output: <OUT>/demo.webm (convert with ffmpeg). Needs Playwright with Chromium.
 */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORTAL = process.env.PORTAL ?? 'http://localhost:3100';
const LINKREF = process.env.LINKREF;
const SIM_LOG = process.env.SIM_LOG;
const OUT = process.env.OUT ?? '.';
const CODE = '123456'; // sandbox fixed second-factor code; refused by production builds
const size = { width: 1280, height: 720 };
// Seeded sandbox admin's authenticator secret (backend/prisma/seed.ts); never a production value.
const ADMIN_TOTP_SECRET = process.env.ADMIN_TOTP_SECRET ?? 'NORTHPAYSANDBOXADMINXTOTPXSECRET';

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s) — what an authenticator app shows. */
function totp(secretB32, t = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secretB32.replace(/=+$/, '')) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const CARD_CSS = `
  body{margin:0;height:100vh;display:flex;flex-direction:column;justify-content:center;
       padding:0 90px;box-sizing:border-box;background:#0A2A6B;color:#fff;font-family:Arial,Helvetica,sans-serif}
  h1{font-size:64px;margin:0 0 12px;color:#F5B800} h2{font-size:30px;margin:0 0 28px;font-weight:600}
  p{font-size:22px;line-height:1.5;margin:6px 0;color:#E8F0FB} .small{font-size:16px;color:#c9d6ee;margin-top:40px}`;

function card(title, subtitle, lines, small) {
  return `<html><head><style>${CARD_CSS}</style></head><body>
    <h1>${esc(title)}</h1><h2>${esc(subtitle)}</h2>${lines.map((l) => `<p>${esc(l)}</p>`).join('')}
    <p class="small">${esc(small)}</p></body></html>`;
}

async function caption(page, text) {
  await page.evaluate((t) => {
    let el = document.getElementById('np-demo-caption');
    if (!el) {
      el = document.createElement('div');
      el.id = 'np-demo-caption';
      Object.assign(el.style, {
        position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 2147483647,
        background: 'rgba(10,42,107,0.94)', color: '#fff', font: '600 20px Arial, sans-serif',
        padding: '12px 22px', borderRadius: '10px', maxWidth: '1100px', textAlign: 'center',
        boxShadow: '0 6px 24px rgba(0,0,0,.25)', borderBottom: '3px solid #F5B800',
      });
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
}

async function scroll(page, px, steps = 6, pause = 250) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, px / steps);
    await wait(pause);
  }
}

async function signIn(page, role) {
  await page.goto(`${PORTAL}/login${role === 'admin' ? '?role=admin' : ''}`, { waitUntil: 'networkidle' });
  await caption(page, role === 'admin'
    ? 'Bank / acquirer admin signs in: password, then an authenticator-app code (two-step sign-in)'
    : 'Merchant signs in to the portal: password, then a 6-digit SMS code (two-step sign-in)');
  await wait(2500);
  await page.locator('button[type=submit]').click();
  const code = page.getByPlaceholder(role === 'admin' ? /123456 or/ : '6-digit code');
  await code.waitFor();
  await caption(page, role === 'admin' ? 'Second factor: the 6-digit code from the authenticator app' : 'Second factor: code from the SMS (sandbox code shown)');
  await wait(1200);
  await code.fill(''); // the portal pre-fills the sandbox code for sandbox accounts
  await code.pressSequentially(role === 'admin' ? totp(ADMIN_TOTP_SECRET) : CODE, { delay: 140 });
  await wait(600);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { waitUntil: 'commit' });
  await page.waitForLoadState('networkidle');
}

async function show(page, path, text, ms = 4500, scrollPx = 0) {
  await page.goto(PORTAL + path, { waitUntil: 'networkidle' });
  await caption(page, text);
  await wait(scrollPx ? ms / 2 : ms);
  if (scrollPx) {
    await scroll(page, scrollPx);
    await caption(page, text);
    await wait(ms / 2);
  }
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: size, recordVideo: { dir: OUT, size }, deviceScaleFactor: 1 });
const page = await context.newPage();

// 1 · Title
await page.setContent(card('NorthPay', 'Sandbox demo — SoftPOS + Bangla QR for Bangladesh', [
  'Tap. Pay. Done. — any NFC Android phone becomes a payment terminal.',
  'This walkthrough shows the merchant portal, the public pay page and the bank console,',
  'running against the NorthPay sandbox with simulated card and Bangla QR payments.',
], 'Sandbox only: no real money, no live merchants, no signed bank partner. Live payments are subject to Bangladesh Bank licensing and a licensed acquiring bank partner.'));
await wait(7000);

// 2 · Simulator log (the signed calls the Android app makes)
if (SIM_LOG) {
  const lines = readFileSync(SIM_LOG, 'utf8')
    .replace(/\u001b\[[0-9;]*m/g, '') // drop terminal colour codes
    .split('\n').filter((l) => l.trim() && !l.startsWith('>'));
  await page.setContent(`<html><head><style>
    body{margin:0;background:#0b1220;color:#d7e3f4;font:15px/1.45 Menlo,Consolas,monospace;padding:28px 40px;box-sizing:border-box;height:100vh;overflow:hidden}
    .h{color:#F5B800;font-weight:bold;margin-top:8px} .ok{color:#9be29b}
    #log{white-space:pre-wrap}</style></head><body><div id="log"></div></body></html>`);
  await caption(page, 'Sandbox simulator: the same device-signed requests the Android app sends — tap, PIN-on-Glass, wallets, Bangla QR, refund, clearing, T+1 settlement');
  for (const l of lines) {
    await page.evaluate((t) => {
      const d = document.createElement('div');
      d.className = /^\[\d+\]/.test(t) ? 'h' : t.includes('✔') ? 'ok' : '';
      d.textContent = t;
      document.getElementById('log').appendChild(d);
      window.scrollTo(0, document.body.scrollHeight);
    }, l);
    await wait(/^\[\d+\]/.test(l) ? 450 : 160);
  }
  await wait(2500);
}

// 3 · Merchant portal
await signIn(page, 'merchant');
await show(page, '/merchant', 'Merchant overview: today’s sales, gross vs net, payment mix — all from the sandbox payments above', 6000, 400);
await show(page, '/merchant/transactions', 'Every payment: card taps, wallets, Bangla QR and refunds, with masked card numbers only', 5500, 300);
await show(page, '/merchant/settlements', 'Settlements: Bangla QR settles immediately, cards T+1 — gross, refunds, MDR, VAT and net payout', 5500, 300);
await show(page, '/merchant/terminals', 'Terminals: phones activated as payment terminals, bound to the device and attested', 4000);

// 4 · Public pay page
if (LINKREF) {
  await page.goto(`${PORTAL}/pay/${LINKREF}`, { waitUntil: 'networkidle' });
  await caption(page, 'Payment link: the customer opens a link and pays by Bangla QR from any bank or MFS app');
  await wait(6500);
}

// 5 · Bank / acquirer console
const adminPage = page; // same tab: sessions are stored per role
await signIn(adminPage, 'admin');
await show(adminPage, '/admin/merchants', 'Bank console — merchant eKYC queue: approve, request information or suspend', 5000, 300);
await show(adminPage, '/admin/terminals', 'Terminal fleet: issue, suspend, resume or kill any phone terminal remotely', 4500);
await show(adminPage, '/admin/clearing', 'Clearing: fee split per rail — interchange, scheme fee, acquirer margin, 15% VAT — and the Bangla QR incentive', 6000, 400);
await show(adminPage, '/admin/disputes', 'Disputes with SLA tracking', 3500);

// 6 · Close
await adminPage.setContent(card('Tap. Pay. Done.', 'NorthPay — sandbox complete, ready for a bank pilot', [
  'Next: a sponsor bank and a 100-merchant / 90-day pilot in Dhaka.',
  'Abu Samet Ibna Haque, Founder · abusamet10@gmail.com · +880 1761-617876',
  'linkedin.com/company/northpay-bd',
], 'Sandbox demo: no real money moved. Live payments are subject to Bangladesh Bank licensing and a licensed acquiring bank partner.'));
await wait(7000);

await context.close();
await browser.close();

const files = readdirSync(OUT).filter((f) => f.endsWith('.webm'));
console.log('recorded', files.map((f) => join(OUT, f)).join(' '));
