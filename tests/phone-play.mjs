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
    const margin = 28;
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
await page.waitForFunction(() => window.__starfall && window.__starfall.screen === 'title');
const titleButtons = await page.locator('#hud').isHidden();
if (!titleButtons) throw new Error('battle controls should stay hidden on the title');
await page.screenshot({ path: `${OUT}/starfall_title.png` });
console.log('title shot');

await page.getByRole('button', { name: 'SOLO RAID' }).click();
await page.getByRole('button', { name: /Docking Scar/ }).click();
await page.getByRole('button', { name: 'DEPLOY' }).click();
await page.waitForFunction(() => window.__starfall.screen === 'battle');
await page.waitForTimeout(300);

await page.locator('[data-act="focus"]').click();
await frameTiles([
  { x: 9, y: 10 },
  { x: 16, y: 10 },
]);
await tapTile(15, 10);
const odds = await hudText();
console.log('odds', odds, 'zoom', await page.evaluate(() => window.__starfall.camera.tile));
if (!/AIM \d+/.test(odds)) throw new Error(`expected hit chance, hud: ${odds}`);
await page.screenshot({ path: `${OUT}/starfall_battle.png` });

const beforeZoom = await page.evaluate(() => window.__starfall.camera.tile);
await pinch(150);
await page.waitForTimeout(60);
const afterZoom = await page.evaluate(() => window.__starfall.camera.tile);
console.log('pinch', beforeZoom, '->', afterZoom);
if (afterZoom <= beforeZoom) throw new Error('pinch did not zoom in');
await pinch(20);
await page.waitForTimeout(40);
console.log('zoom back', await page.evaluate(() => window.__starfall.camera.tile));

const calm = await unit('Pell Maro');
const mote = await unit('DRD-Mote');
if (calm.ap !== 12 || !mote.alive) throw new Error(`preview changed the battle ${JSON.stringify({ calm, mote })}`);

await tapTile(22, 10);
const blocked = await hudText();
console.log('blocked', blocked);
if (!/line of sight/i.test(blocked)) throw new Error(`expected a blocked shot, hud: ${blocked}`);
const aimDisabled = await page.locator('[data-act="aim"]').isDisabled();
if (!aimDisabled) throw new Error('AIM should be disabled with no line to the core');

await tapTile(16, 10);
const sure = await hudText();
console.log('wall', sure);
if (!/ROCKET SURE/.test(sure)) throw new Error(`expected a sure rocket, hud: ${sure}`);
await page.locator('[data-act="aim"]').click();
await waitIdle();

const breached = await page.evaluate(() => {
  const state = window.__starfall.state;
  const pell = state.units.find((u) => u.name === 'Pell Maro');
  const mote = state.units.find((u) => u.name === 'DRD-Mote');
  return {
    wall: state.tiles[10 * state.width + 16].terrain,
    mote: mote.alive,
    x: pell.x,
    y: pell.y,
    ap: pell.ap,
    alive: pell.alive,
  };
});
console.log('breached', breached);
if (breached.wall !== 'rubble' || breached.mote || !breached.alive) throw new Error('breach failed');

await tapTile(8, 9);
const route = await hudText();
console.log('route', route);
if (!/TAP AGAIN/.test(route)) throw new Error(`expected a route, hud: ${route}`);
await tapTile(8, 9);
await waitIdle();
const retreated = await unit('Pell Maro');
console.log('retreated', retreated);
if (retreated.x !== 8 || retreated.y !== 9 || !retreated.alive) throw new Error('retreat failed');

await page.reload({ waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'CONTINUE' }).click();
await page.waitForFunction(() => window.__starfall.screen === 'battle' && !window.__starfall.animating);
await page.waitForTimeout(200);
const resumed = await page.evaluate(() => {
  const state = window.__starfall.state;
  const pell = state.units.find((u) => u.name === 'Pell Maro');
  const mote = state.units.find((u) => u.name === 'DRD-Mote');
  return {
    x: pell.x,
    y: pell.y,
    ap: pell.ap,
    alive: pell.alive,
    turn: state.turn,
    side: state.activeSide,
    mote: mote.alive,
    wall: state.tiles[10 * state.width + 16].terrain,
  };
});
console.log('resumed', resumed);
if (resumed.x !== 8 || resumed.y !== 9 || resumed.turn !== 1 || resumed.mote || resumed.wall !== 'rubble') {
  throw new Error('save/resume lost the battle');
}

await page.locator('[data-act="end"]').click();
await page.waitForTimeout(100);
const armed = await page.locator('[data-act="end"]').innerText();
if (!/SURE/.test(armed)) throw new Error(`end did not arm, button: ${armed}`);
await page.locator('[data-act="end"]').click();
const watching = await page.evaluate(() => ({
  anim: window.__starfall.animating,
  side: window.__starfall.state.activeSide,
  turn: window.__starfall.state.turn,
  alive: window.__starfall.state.units.find((u) => u.name === 'Pell Maro').alive,
  banner: document.querySelector('#hud-c')?.innerText || '',
}));
console.log('watch moving', watching);
if (!watching.alive || watching.side !== 'lance' || watching.turn !== 2) throw new Error('AI watch diverged');
if (await page.locator('[data-act="skip"]').isEnabled()) await page.locator('[data-act="skip"]').click();
await waitIdle();

const linedStart = await unit('Pell Maro');
if (linedStart.x !== 8 || linedStart.y !== 10) {
  await tapTile(8, 10);
  const step = await hudText();
  console.log('lineup route', step);
  if (!/TAP AGAIN/.test(step)) throw new Error(`cannot step to the firing tile, hud: ${step}`);
  await tapTile(8, 10);
  await waitIdle();
}
const lined = await unit('Pell Maro');
console.log('lined', lined);
if (lined.x !== 8 || lined.y !== 10 || !lined.alive) throw new Error('failed to line up the core');

await tapTile(22, 10);
const fin = await hudText();
console.log('core', fin);
if (!/ROCKET SURE/.test(fin)) throw new Error(`core shot not available, hud: ${fin}`);
await page.locator('[data-act="aim"]').click();
await waitIdle();
await page.waitForFunction(() => window.__starfall.screen === 'result');
const done = await page.evaluate(() => ({
  winner: window.__starfall.state.winner,
  reason: window.__starfall.state.winReason,
  text: document.body.innerText,
}));
console.log('done', done.winner, done.reason);
if (done.winner !== 'lance' || !/slag/.test(done.reason)) throw new Error('raid did not succeed');
await page.screenshot({ path: `${OUT}/starfall_victory.png` });

const hot = await context.newPage();
await hot.goto('http://127.0.0.1:4173/Starfall-raid/?seed=2', { waitUntil: 'networkidle' });
await hot.getByRole('button', { name: 'PASS AND PLAY' }).click();
await hot.getByRole('button', { name: /Docking Scar/ }).click();
await hot.getByRole('button', { name: 'DEPLOY' }).click();
await hot.waitForFunction(() => window.__starfall.screen === 'battle');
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
