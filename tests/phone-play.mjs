import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const OUT = '/opt/cursor/artifacts';
mkdirSync(OUT, { recursive: true });
mkdirSync('/tmp/starfall-video', { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  recordVideo: { dir: '/tmp/starfall-video', size: { width: 390, height: 844 } },
});

const page = await context.newPage();
page.on('pageerror', (err) => console.log('PAGEERROR', err.message));
page.on('console', (msg) => {
  if (msg.type() === 'error') console.log('CONSOLE', msg.text());
});

const client = await context.newCDPSession(page);

async function touchDrag(x1, y1, x2, y2) {
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: Math.round(x1), y: Math.round(y1), id: 1 }],
  });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        {
          x: Math.round(x1 + ((x2 - x1) * i) / steps),
          y: Math.round(y1 + ((y2 - y1) * i) / steps),
          id: 1,
        },
      ],
    });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function pinch(spread) {
  const box = await page.locator('#view').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const start = 36;
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: Math.round(cx - start), y: Math.round(cy), id: 1 },
      { x: Math.round(cx + start), y: Math.round(cy), id: 2 },
    ],
  });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    const d = start + ((spread - start) * i) / steps;
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: Math.round(cx - d), y: Math.round(cy), id: 1 },
        { x: Math.round(cx + d), y: Math.round(cy), id: 2 },
      ],
    });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function tapTile(x, y) {
  const box = await page.locator('#view').boundingBox();
  for (let i = 0; i < 14; i++) {
    const pos = await page.evaluate(({ x, y }) => window.__starfall.tileToClient(x, y), { x, y });
    const margin = 4;
    const inside =
      pos.x > box.x + margin &&
      pos.x < box.x + box.width - margin &&
      pos.y > box.y + margin &&
      pos.y < box.y + box.height - margin;
    if (inside) {
      await page.touchscreen.tap(pos.x, pos.y);
      await page.waitForTimeout(60);
      return;
    }
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    let dx = cx - pos.x;
    let dy = cy - pos.y;
    const mag = Math.hypot(dx, dy) || 1;
    const max = 120;
    if (mag > max) {
      dx = (dx / mag) * max;
      dy = (dy / mag) * max;
    }
    await touchDrag(cx, cy, cx + dx, cy + dy);
    await page.waitForTimeout(30);
  }
  throw new Error(`tile ${x},${y} stayed off screen`);
}

async function hudText() {
  return (await page.locator('#hud').innerText()).replace(/\s+/g, ' ');
}

async function waitIdle() {
  await page.waitForFunction(() => window.__starfall && !window.__starfall.animating, null, { timeout: 20000 });
}

function unit(name) {
  return page.evaluate((name) => {
    const state = window.__starfall.state;
    const found = state.units.find((u) => u.name === name);
    return {
      x: found.x,
      y: found.y,
      alive: found.alive,
      hp: found.hp,
      ap: found.ap,
      turn: state.turn,
      side: state.activeSide,
      winner: state.winner,
      reason: state.winReason,
    };
  }, name);
}

async function frameTiles(points) {
  const box = await page.locator('#view').boundingBox();
  for (let n = 0; n < 12; n++) {
    const spots = [];
    for (const point of points) {
      spots.push(await page.evaluate(({ x, y }) => window.__starfall.tileToClient(x, y), point));
    }
    const minX = Math.min(...spots.map((spot) => spot.x));
    const maxX = Math.max(...spots.map((spot) => spot.x));
    const minY = Math.min(...spots.map((spot) => spot.y));
    const maxY = Math.max(...spots.map((spot) => spot.y));
    const margin = 40;
    let dx = 0;
    let dy = 0;
    if (minX < box.x + margin) dx = box.x + margin - minX;
    else if (maxX > box.x + box.width - margin) dx = box.x + box.width - margin - maxX;
    if (minY < box.y + margin) dy = box.y + margin - minY;
    else if (maxY > box.y + box.height - margin) dy = box.y + box.height - margin - maxY;
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
    const max = 110;
    dx = Math.max(-max, Math.min(max, dx));
    dy = Math.max(-max, Math.min(max, dy));
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await touchDrag(cx, cy, cx + dx, cy + dy);
    await page.waitForTimeout(30);
  }
}

await page.goto('http://127.0.0.1:4173/Starfall-raid/?seed=4', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__starfall && window.__starfall.screen === 'title');
if (!(await page.locator('#hud').isHidden())) throw new Error('battle controls should stay hidden on the title');
await page.screenshot({ path: `${OUT}/starfall_title.png` });
console.log('title shot');

await page.getByRole('button', { name: 'EXTRA MISSIONS' }).click();
await page.getByRole('button', { name: /Docking Scar/ }).waitFor();
await page.getByRole('button', { name: 'BACK' }).click();
await page.waitForFunction(() => window.__starfall.screen === 'title');

await page.getByRole('button', { name: 'SOLO RAID' }).click();
await page.getByRole('button', { name: '8', exact: true }).click();
await page.waitForFunction(() => window.__starfall.moon && window.__starfall.screen === 'battle');
await page.waitForTimeout(400);
const opened = await page.evaluate(() => {
  const moon = window.__starfall.moon;
  const core = moon.map[13 * 80 + 38];
  const me = moon.units.find((unit) => unit.alive && !unit.waiting && unit.side === 0);
  return { core, name: me.name, x: me.x, y: me.y, raiders: moon.units.filter((unit) => unit.alive && unit.side === 0).length };
});
console.log('opened', opened);
if (opened.core !== 114 || opened.raiders !== 17) throw new Error(`moonbase did not open ${JSON.stringify(opened)}`);
await page.locator('[data-act="focus"]').click();
await page.waitForTimeout(200);
await page.screenshot({ path: `${OUT}/starfall_map.png` });
console.log('map shot');

const me = await page.evaluate(() => {
  const moon = window.__starfall.moon;
  const unit = moon.units.find((entry) => entry.alive && !entry.waiting && entry.side === 0 && entry.spr === 0);
  return { name: unit.name, x: unit.x, y: unit.y, ap: unit.ap };
});
await tapTile(me.x, me.y);
const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [2, 0], [0, 2], [-2, 0], [0, -2]];
let dest = null;
for (const [dx, dy] of dirs) {
  const x = me.x + dx;
  const y = me.y + dy;
  if (x < 0 || y < 0 || x > 79 || y > 49) continue;
  await tapTile(x, y);
  const text = await hudText();
  console.log('try', x, y, text);
  if (/Tap again/i.test(text)) {
    dest = { x, y };
    break;
  }
}
if (!dest) throw new Error('no walkable step from the first raider');
await tapTile(dest.x, dest.y);
await page.waitForTimeout(200);
const stepped = await page.evaluate((name) => {
  const unit = window.__starfall.moon.units.find((entry) => entry.name === name);
  return { x: unit.x, y: unit.y, ap: unit.ap };
}, me.name);
console.log('stepped', me, '->', stepped);
if (stepped.x !== dest.x || stepped.y !== dest.y || stepped.ap >= me.ap) throw new Error('move did not spend action');

const beforeZoom = await page.evaluate(() => window.__starfall.view.tile);
await pinch(150);
await page.waitForTimeout(80);
const afterZoom = await page.evaluate(() => window.__starfall.view.tile);
console.log('pinch', beforeZoom, '->', afterZoom);
if (afterZoom <= beforeZoom) throw new Error('pinch did not zoom in');

await page.screenshot({ path: `${OUT}/starfall_battle.png` });
console.log('mid shot');

await page.locator('[data-act="end"]').click();
const armed = await page.locator('[data-act="end"]').innerText();
if (!/SURE/.test(armed)) throw new Error(`end did not arm, button: ${armed}`);
await page.locator('[data-act="end"]').click();
await page.waitForTimeout(150);
if (await page.locator('[data-act="skip"]').isEnabled()) await page.locator('[data-act="skip"]').click();
await page.waitForFunction(() => !window.__starfall.view.busy && window.__starfall.moon.turn >= 2, null, { timeout: 20000 });
const afterWatch = await page.evaluate(() => ({
  turn: window.__starfall.moon.turn,
  side: window.__starfall.moon.active,
  busy: window.__starfall.view.busy,
}));
console.log('after watch', afterWatch);
if (afterWatch.turn < 2 || afterWatch.side !== 0) throw new Error('garrison turn did not hand back');

await page.reload({ waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'CONTINUE' }).click();
await page.waitForFunction(() => window.__starfall.moon && window.__starfall.screen === 'battle');
const resumed = await page.evaluate((name) => {
  const moon = window.__starfall.moon;
  const unit = moon.units.find((entry) => entry.name === name);
  return { x: unit.x, y: unit.y, turn: moon.turn };
}, me.name);
console.log('resumed', resumed);
if (resumed.x !== dest.x || resumed.y !== dest.y || resumed.turn < 2) throw new Error('save/resume lost the moonbase');

const hot = await context.newPage();
await hot.goto('http://127.0.0.1:4173/Starfall-raid/?seed=2', { waitUntil: 'networkidle' });
await hot.evaluate(() => localStorage.clear());
await hot.reload({ waitUntil: 'networkidle' });
await hot.getByRole('button', { name: 'PASS AND PLAY' }).click();
await hot.getByRole('button', { name: '1', exact: true }).click();
await hot.waitForFunction(() => window.__starfall.moon && window.__starfall.screen === 'battle');
await hot.locator('[data-act="end"]').click();
await hot.locator('[data-act="end"]').click();
await hot.waitForFunction(() => document.body.innerText.includes('PASS THE PHONE'));
console.log('hotseat handoff ok');
await hot.close();

const sw = await page.evaluate(async () => {
  const reg = await navigator.serviceWorker.ready;
  return { active: !!reg.active, script: reg.active?.scriptURL || '' };
});
console.log('sw', sw);
if (!sw.active) throw new Error('service worker did not activate');

await context.setOffline(true);
const offlinePage = await context.newPage();
offlinePage.on('pageerror', (err) => console.log('OFFLINE PAGEERROR', err.message));
const response = await offlinePage.goto('http://127.0.0.1:4173/Starfall-raid/', { waitUntil: 'domcontentloaded', timeout: 10000 }).catch((err) => {
  console.log('offline goto', err.message);
  return null;
});
const offlineText = response ? await offlinePage.locator('body').innerText().catch(() => '') : '';
console.log('offline status', response && response.status(), offlineText.slice(0, 80).replace(/\s+/g, ' '));
if (!response || !/STARFALL/.test(offlineText)) throw new Error('offline reload did not show the game');

const video = page.video();
await context.close();
await browser.close();
if (video) {
  const path = await video.path();
  console.log('video', path);
}
console.log('PHONE PLAY OK');
