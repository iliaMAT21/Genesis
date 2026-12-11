// Полная проверка на двух экранах (телефон и компьютер): каждый экран, каждая безопасная кнопка.
// Для каждого экрана: ошибки консоли, горизонтальный скролл, перекрытие бокового меню, мелкие кнопки (телефон),
// затем нажатие каждой видимой кнопки (кроме удаляющих) и проверка, что приложение не упало.
// Запуск: npm run build && node scripts/full-check.mjs [папка-для-скриншотов]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, extname } from 'node:path';

const out = process.argv[2] || 'full-shots';
await mkdir(out, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  try {
    const data = await readFile(join('dist', p === '/' ? 'index.html' : p));
    res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'text/html' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(4174);

const ROUTES = ['', 'map', 'map/physics', 'topic/physics.motion', 'lesson/motion?mode=deep', 'lesson/stars?mode=quick', 'review', 'program', 'day/week1', 'day/review4', 'day/research', 'day/final', 'lab', 'lab/newton-cannon', 'lab/cosmic-scale', 'tutor', 'lab/lever', 'lab/coins', 'lab/bits', 'lab/moon-echo', 'lab/energy-hill', 'lab/wason', 'lab/star-scale', 'lesson/mechanisms?mode=quick', 'ask', 'hypotheses', 'report', 'knows', 'guide', 'me', 'settings', 'learning', 'intake', 'day/d12', 'lesson/probability?mode=standard'];
const DANGER = /Включить синхрон|Не про меня|Пропустить|Войти|Создать аккаунт|Выйти|Проверить|Обновить с ИИ|Пересчитать|Вернуть прежнюю|Сменить|Снять закреп|Синхронизировать|Удал|Очист|Отключить|Восстанов|Объедин|Подключить пакет|Сохранить копию|Отправить|Выключить|Откатить|↺/;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium' });
const report = {};

for (const [name, opts] of [
  ['desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
  ['phone', { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.dismiss());
  const errors = [];
  const problems = [];
  let clicks = 0;
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
  const goHash = async (h) => {
    await page.evaluate((x) => (location.hash = x), '#/' + h);
    await page.waitForTimeout(250);
  };

  await page.goto('http://localhost:4174/');
  await page.getByText('Добро пожаловать во Вселенную знаний').waitFor();
  for (let i = 0; i < 4; i++) await page.getByText('Дальше').click();
  await page.getByText('Начать исследование').click();
  for (const [i, pick] of [1, 1, 0, 0, 2].entries()) {
    await page.locator('button.option').nth(pick).click();
    await page.getByRole('button', { name: i < 4 ? 'Дальше' : 'Готово', exact: true }).click();
  }
  await page.getByText('Начать учиться').click();
  await page.getByText('Понятно, начинаем').click();

  for (const r of ROUTES) {
    await goHash(r);
    const label = r || 'today';
    const geo = await page.evaluate((desktop) => {
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      const side = document.querySelector('.sidebar');
      const sideRight = side && getComputedStyle(side).display !== 'none' ? side.getBoundingClientRect().right : 0;
      const main = document.querySelector('main');
      const overlap = desktop && main ? main.getBoundingClientRect().left < sideRight - 1 : false;
      const small = [...document.querySelectorAll('main button, .tabbar button, .bottom-bar button')].filter((b) => {
        const rc = b.getBoundingClientRect();
        return rc.width > 0 && rc.height > 0 && rc.height < 30 && b.getAttribute('aria-label') !== 'Жук';
      }).length;
      const unnamed = [...document.querySelectorAll('button')].filter((b) => b.offsetParent && !(b.textContent || '').trim() && !b.getAttribute('aria-label')).length;
      return { overflow, overlap, small, unnamed };
    }, name === 'desktop');
    if (geo.overflow > 1) problems.push(`${label}: горизонтальный скролл ${geo.overflow}px`);
    if (geo.overlap) problems.push(`${label}: содержимое заходит под боковое меню`);
    if (name === 'phone' && geo.small) problems.push(`${label}: ${geo.small} кнопок ниже 30px`);
    if (geo.unnamed) problems.push(`${label}: ${geo.unnamed} кнопок без подписи`);
    await page.screenshot({ path: `${out}/${name}-${label.replace(/[/?=.]/g, '_')}.png` });

    // Нажимаем каждую безопасную кнопку по очереди, каждый раз с чистого экрана.
    const count = await page.locator('main button:visible').count();
    for (let i = 0; i < Math.min(count, 30); i++) {
      await goHash(r);
      const btns = page.locator('main button:visible');
      if (i >= (await btns.count())) break;
      const b = btns.nth(i);
      const text = ((await b.textContent()) || '') + ' ' + ((await b.getAttribute('aria-label')) || '');
      if (DANGER.test(text) || (await b.isDisabled())) continue;
      const before = errors.length;
      await b.click({ timeout: 2000 }).catch(() => {});
      clicks++;
      await page.waitForTimeout(150);
      const alive = await page.evaluate(() => !!document.querySelector('main') && document.body.innerText.length > 20);
      if (!alive) problems.push(`${label}: после «${text.trim().slice(0, 40)}» экран пустой`);
      if (errors.length > before) problems.push(`${label}: ошибка после «${text.trim().slice(0, 40)}»: ${errors.at(-1)}`);
    }
  }
  report[name] = { clicks, errors: [...new Set(errors)].slice(0, 20), problems };
  await ctx.close();
}
console.log(JSON.stringify(report, null, 2));
await browser.close();
srv.close();
