// Мобильная проверка: iPhone 15 Pro (393×852, DPR 3). Проходит по экранам, ищет ошибки консоли и горизонтальный скролл.
// Запуск: npm run build && node scripts/mobile-check.mjs [папка-для-скриншотов]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const out = process.argv[2] || 'mobile-shots';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  try {
    const data = await readFile(join('dist', p === '/' ? 'index.html' : p));
    res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'text/html' });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
}).listen(4173);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const problems = [];
const shot = async (name) => {
  await page.waitForTimeout(500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) problems.push(`${name}: горизонтальный скролл ${overflow}px`);
  const small = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 30 && b.getAttribute('aria-label') !== 'Жук' && getComputedStyle(b).visibility !== 'hidden'; }).length);
  if (small > 0) problems.push(`${name}: ${small} кнопок ниже 30px`);
  await page.screenshot({ path: `${out}/${name}.png` });
};
const goHash = async (h) => { await page.evaluate((x) => (location.hash = x), h); await page.waitForTimeout(400); };

await page.goto('http://localhost:4173/');
await page.getByText('Добро пожаловать во Вселенную знаний').waitFor();
await shot('01-onboarding');
await page.getByText('Дальше').click();
await shot('02-interests');
await page.getByText('Дальше').click();
await page.getByText('Дальше').click();
await shot('02b-goal');
await page.getByText('Дальше').click();
await page.getByText('Начать исследование').click();
await page.getByText('Один день в GENESIS').waitFor();
await shot('02c-guide');
await page.getByText('Понятно, начинаем').click();
await page.getByText(/День 1 из 30/).waitFor();
await shot('03-today');
await goHash('#/lesson/knowledge?mode=standard');
await shot('04-lesson-hook');
await page.getByText('Дальше').click();
await shot('05-lesson-eight');
await page.getByText('Дальше').click();
await page.getByText('Дальше').click();
await page.getByText('Дальше').click();
await shot('06-lesson-widget');
await goHash('#/map');
await shot('07-map');
await goHash('#/map/physics');
await shot('08-galaxy');
await goHash('#/topic/physics.laws');
await shot('09-topic');
await goHash('#/lab/newton-cannon');
await page.locator('input[type=range]').fill('7.8');
await page.getByRole('button', { name: 'Выстрел', exact: true }).click();
await page.waitForTimeout(3500);
await shot('10-cannon');
await goHash('#/lab/eratosthenes');
await shot('11-eratosthenes');
await goHash('#/tutor');
await page.getByPlaceholder('Твой вопрос…').fill('Как работает нейрон?');
await page.getByLabel('Отправить').click();
await page.waitForTimeout(600);
await shot('12-tutor');
await goHash('#/me');
await shot('13-memory');
await page.getByRole('button', { name: 'Крупный', exact: true }).click();
await page.getByText('Так будет выглядеть текст урока').scrollIntoViewIfNeeded();
await shot('13b-text-size');
await goHash('#/lesson/knowledge?mode=quick');
await shot('13c-lesson-large');
await goHash('#/game');
await shot('17-game');
await goHash('#/blitz');
await page.getByText('Старт').click();
await page.waitForTimeout(500);
await shot('18-blitz');
await goHash('#/program');
await shot('14-program');
await goHash('#/lab/natural-selection');
await shot('15-selection');

// Офлайн: service worker должен отдать приложение без сети.
await page.goto('http://localhost:4173/');
await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 10000 }).catch(() => {});
await page.reload();
await page.waitForTimeout(1500);
const swActive = await page.evaluate(() => !!navigator.serviceWorker?.controller);
await ctx.setOffline(true);
await page.reload();
await page.waitForTimeout(1500);
const offlineOk = await page.getByText(/День 1 из 30/).isVisible().catch(() => false);
await shot('16-offline');
await ctx.setOffline(false);

console.log(JSON.stringify({ swActive, offlineOk, errors, problems }, null, 2));
await browser.close();
srv.close();
