/**
 * Autre appareil actif : le bouton « Utiliser cet appareil à la place » s’affiche,
 * puis ferme l’ancienne session. Pas de reprise automatique à la connexion.
 * Cloud simulé — aucune requête réelle vers Supabase.
 * node v2/tests/device-switch-playwright.mjs
 */
import puppeteer from '/tmp/login-tel/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BUILD = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).build;
const UID = 'user-device-switch';

function assert(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg); }
function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.css')) return 'text/css';
  return 'application/octet-stream';
}

const payload = {
  clients: [{ nom: 'Client Test', siret: '12345678900011', manualKey: 't1', key: 't1' }],
  vehicles: [],
  __v2CloudRev: 4,
  __v2CloudParts: 1
};

const cloud = {
  user_id: UID,
  device: 'Mac',
  clients: 1,
  vehicles: 0,
  parts: 1,
  revision: 4,
  updated_at: new Date().toISOString(),
  migrated_at: '2026-11-20T00:00:00.000Z',
  active_device_id: 'device-mac-old',
  heartbeat_at: new Date().toISOString()
};

const server = http.createServer((req, res) => {
  let u = decodeURIComponent((req.url || '/').split('?')[0]);
  if (u === '/') u = '/index.html';
  const repo = path.join(root, '..');
  const file = u.indexOf('/v2/') === 0
    ? path.join(root, u.slice(4))
    : path.join(repo, u.replace(/^\//, ''));
  if ((!file.startsWith(root) && !file.startsWith(repo)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('missing'); return;
  }
  res.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/v2/index.html?v=${encodeURIComponent(BUILD)}`;

function json(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS'
  });
  res.end(body == null ? '' : JSON.stringify(body));
}

async function mockSupabase(page) {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    if (!/supabase\.co/i.test(url)) { req.continue(); return; }
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'apikey,authorization,content-type,prefer',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS'
    };
    if (req.method() === 'OPTIONS') {
      req.respond({ status: 200, headers: cors, body: '' });
      return;
    }
    const u = new URL(url);
    if (u.pathname === '/auth/v1/token') {
      req.respond({
        status: 200,
        contentType: 'application/json',
        headers: cors,
        body: JSON.stringify({
          access_token: 'tok-test',
          refresh_token: 'ref-test',
          expires_in: 3600,
          user: { id: UID }
        })
      });
      return;
    }
    if (u.pathname === '/auth/v1/user') {
      req.respond({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ id: UID }) });
      return;
    }
    if (u.pathname === '/rest/v1/v2_store' && req.method() === 'GET') {
      req.respond({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([cloud]) });
      return;
    }
      if (u.pathname === '/rest/v1/v2_store' && (req.method() === 'PATCH' || req.method() === 'POST')) {
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch (e) { body = {}; }
      const want = u.searchParams.get('active_device_id');
      if (want && want.indexOf('eq.') === 0 && cloud.active_device_id !== want.slice(3)) {
        req.respond({ status: 200, contentType: 'application/json', headers: cors, body: '[]' });
        return;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'active_device_id')) cloud.active_device_id = body.active_device_id;
      if (Object.prototype.hasOwnProperty.call(body, 'heartbeat_at')) cloud.heartbeat_at = body.heartbeat_at;
      if (body.device) cloud.device = body.device;
      req.respond({ status: 200, contentType: 'application/json', headers: cors, body: '[]' });
      return;
    }
    if (u.pathname === '/rest/v1/v2_parts' && req.method() === 'GET') {
      req.respond({
        status: 200,
        contentType: 'application/json',
        headers: cors,
        body: JSON.stringify([{ idx: 0, data: JSON.stringify(payload) }])
      });
      return;
    }
    if (u.pathname.indexOf('/rest/v1/') === 0) {
      req.respond({ status: 200, contentType: 'application/json', headers: cors, body: '[]' });
      return;
    }
    req.respond({ status: 200, contentType: 'application/json', headers: cors, body: '{}' });
  });
}

const browser = await puppeteer.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage']
});

async function openDevice(deviceId, deviceName) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await mockSupabase(page);
  await page.evaluateOnNewDocument((id, name, build) => {
    localStorage.setItem('daf_v2_cloud_device_id', id);
    localStorage.setItem('daf_v2_cloud_device', name);
    localStorage.setItem('daf_v2_app_build', build);
  }, deviceId, deviceName, BUILD);
  page.on('pageerror', (e) => console.error('pageerror', deviceId, e.message));
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => typeof APP_BUILD === 'string', { timeout: 30000 });
  return page;
}

const oldPage = await openDevice('device-mac-old', 'Mac');
await oldPage.waitForSelector('#v2-auth-email', { visible: true, timeout: 20000 });
await oldPage.type('#v2-auth-email', 'alain-test@example.invalid');
await oldPage.type('#v2-auth-pass', 'secret1');
await oldPage.click('#v2-auth-in');
await oldPage.waitForFunction(() => {
  const gate = document.getElementById('v2-auth-gate');
  const splash = document.getElementById('v2-boot-splash');
  return gate && getComputedStyle(gate).display === 'none'
    && splash && getComputedStyle(splash).display === 'none';
}, { timeout: 25000 });
assert(cloud.active_device_id === 'device-mac-old', 'Mac garde le verrou au premier login');
await oldPage.screenshot({ path: path.join(MEDIA, 'device-btn-00-mac-ouvert.png'), fullPage: true });

const newPage = await openDevice('device-iphone-new', 'iPhone');
await newPage.waitForSelector('#v2-auth-email', { visible: true, timeout: 20000 });
await newPage.screenshot({ path: path.join(MEDIA, 'device-btn-01-iphone-login.png'), fullPage: true });
await newPage.type('#v2-auth-email', 'alain-test@example.invalid');
await newPage.type('#v2-auth-pass', 'secret1');
await newPage.click('#v2-auth-in');

await newPage.waitForFunction(() => {
  const lock = document.getElementById('v2-device-lock-panel');
  const take = document.getElementById('v2-device-takeover');
  return lock && getComputedStyle(lock).display !== 'none'
    && take && getComputedStyle(take).display !== 'none'
    && (take.textContent || '').indexOf('Utiliser cet appareil à la place') >= 0;
}, { timeout: 25000 });

const blocked = await newPage.evaluate(() => {
  const lock = document.getElementById('v2-device-lock-panel');
  const take = document.getElementById('v2-device-takeover');
  const title = document.getElementById('v2-device-lock-title');
  const msg = document.getElementById('v2-device-lock-msg');
  const box = take ? take.getBoundingClientRect() : { width: 0, height: 0 };
  return {
    lockVisible: !!(lock && getComputedStyle(lock).display !== 'none'),
    btnVisible: !!(take && getComputedStyle(take).display !== 'none' && box.width > 40 && box.height > 20),
    btnText: take ? take.textContent : '',
    title: title ? title.textContent : '',
    msg: msg ? msg.textContent : '',
    build: typeof APP_BUILD === 'string' ? APP_BUILD : ''
  };
});
assert(blocked.lockVisible, 'écran Autre appareil actif');
assert(blocked.title === 'Autre appareil actif', 'titre verrou');
assert(blocked.btnVisible, 'bouton visible sur iPhone');
assert(blocked.btnText.indexOf('Utiliser cet appareil à la place') >= 0, 'libellé bouton');
assert(blocked.msg.indexOf('utilise déjà COMMERCEbox') >= 0, 'message autre appareil');
assert(cloud.active_device_id === 'device-mac-old', 'Mac garde le verrou tant que le bouton n’est pas touché');
assert(blocked.build === BUILD, 'build');
await newPage.screenshot({ path: path.join(MEDIA, 'device-btn-02-iphone-bouton.png'), fullPage: true });
// Le bouton doit rester visible : pas d’éjection fantôme, pas de masquage après 16 s.
await new Promise((r) => setTimeout(r, 17000));
const still = await newPage.evaluate(() => {
  const lock = document.getElementById('v2-device-lock-panel');
  const take = document.getElementById('v2-device-takeover');
  const gate = document.getElementById('v2-auth-gate');
  const br = take.getBoundingClientRect();
  const topEl = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
  return {
    gate: getComputedStyle(gate).display,
    lock: getComputedStyle(lock).display,
    btn: getComputedStyle(take).display,
    text: take.textContent,
    h: br.height,
    top: topEl && (topEl.id || topEl.tagName),
    session: !!localStorage.getItem('daf_v2_cloud_session')
  };
});
assert(still.gate !== 'none' && still.lock !== 'none', 'écran verrou encore affiché après 17 s');
assert(still.btn !== 'none' && still.h > 20, 'bouton encore visible après 17 s');
assert(still.text.indexOf('Utiliser cet appareil à la place') >= 0, 'libellé toujours là');
assert(still.top === 'v2-device-takeover', 'bouton cliquable, pas recouvert');
assert(still.session, 'session conservée tant que le bouton n’est pas touché');
assert(cloud.active_device_id === 'device-mac-old', 'Mac garde le verrou pendant l’attente');
await newPage.screenshot({ path: path.join(MEDIA, 'device-btn-03-iphone-bouton-17s.png'), fullPage: true });
await newPage.click('#v2-device-takeover');

await newPage.waitForFunction(() => {
  const lock = document.getElementById('v2-device-lock-panel');
  const lockVisible = lock && getComputedStyle(lock).display !== 'none';
  const gate = document.getElementById('v2-auth-gate');
  const splash = document.getElementById('v2-boot-splash');
  const gateHidden = gate && getComputedStyle(gate).display === 'none';
  const splashHidden = !splash || getComputedStyle(splash).display === 'none' || splash.classList.contains('v2-boot-done');
  return !lockVisible && gateHidden && splashHidden;
}, { timeout: 25000 });

assert(cloud.active_device_id === 'device-iphone-new', 'verrou passé à l’iPhone, obtenu ' + cloud.active_device_id);
await newPage.waitForFunction(() => {
  try { return (DB.getClients() || []).length >= 1; } catch (e) { return false; }
}, { timeout: 15000 });
const iphoneData = await newPage.evaluate(() => ({
  rev: localStorage.getItem('daf_v2_cloud_rev'),
  clients: (DB.getClients() || []).length,
  err: localStorage.getItem('daf_v2_cloud_last_error'),
  status: v2CloudGetStatus()
}));
assert(iphoneData.clients >= 1, 'iPhone a rechargé le cloud');
await newPage.waitForFunction(() => localStorage.getItem('daf_v2_cloud_rev') === '4', { timeout: 10000 });
await newPage.screenshot({ path: path.join(MEDIA, 'device-btn-04-iphone-entre.png'), fullPage: true });

await oldPage.waitForFunction(() => {
  const title = document.getElementById('v2-device-lock-title');
  const msg = document.getElementById('v2-auth-msg');
  const t = (title && title.textContent) || '';
  const m = (msg && msg.textContent) || '';
  return t.indexOf('Session reprise ailleurs') >= 0 || m.indexOf('Session reprise ailleurs') >= 0;
}, { timeout: 20000 });
await oldPage.waitForFunction(() => {
  const msg = document.getElementById('v2-auth-msg');
  return msg && (msg.textContent || '').indexOf('Session reprise ailleurs') >= 0;
}, { timeout: 15000 }).catch(() => null);

const oldState = await oldPage.evaluate(() => ({
  title: (document.getElementById('v2-device-lock-title') || {}).textContent || '',
  msg: (document.getElementById('v2-device-lock-msg') || {}).textContent || '',
  auth: (document.getElementById('v2-auth-msg') || {}).textContent || ''
}));
await oldPage.screenshot({ path: path.join(MEDIA, 'device-btn-05-mac-ferme.png'), fullPage: true });
assert(
  (oldState.title + ' ' + oldState.msg + ' ' + oldState.auth).indexOf('Session reprise ailleurs') >= 0,
  'Mac voit Session reprise ailleurs: ' + JSON.stringify(oldState)
);
assert(cloud.active_device_id === 'device-iphone-new', 'un seul appareil actif après éjection');

console.log('OK device-switch-playwright', { lock: cloud.active_device_id, old: oldState });
await browser.close();
server.close();
