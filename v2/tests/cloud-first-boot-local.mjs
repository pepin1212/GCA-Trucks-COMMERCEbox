/**
 * Page locale + cloud simulé. Aucune requête vers la production.
 * Vérifie : drapeau dirty → pull d’abord ; échec → lecture seule ; copie vide refusée.
 * node v2/tests/cloud-first-boot-local.mjs
 */
import puppeteer from '/tmp/cloud-first-test/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const BUILD = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).build;
const UID = 'user-cloud-first';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}
function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.css')) return 'text/css';
  return 'application/octet-stream';
}

const server = http.createServer((req, res) => {
  let u = decodeURIComponent((req.url || '/').split('?')[0]);
  if (u === '/') u = '/index.html';
  const file = path.join(root, u.replace(/^\//, ''));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('missing'); return;
  }
  res.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/index.html?v=${encodeURIComponent(BUILD)}`;

function makeCloud(rev, clientName) {
  const payload = {
    clients: [{ nom: clientName, siret: '12345678900011', manualKey: 'cloud1', key: 'cloud1' }],
    vehicles: [{ plaque: 'AA-111-AA', siret: '12345678900011' }],
    __v2CloudRev: rev,
    __v2CloudParts: 1
  };
  return {
    meta: {
      user_id: UID,
      device: 'Mac',
      clients: 1,
      vehicles: 1,
      parts: 1,
      revision: rev,
      updated_at: new Date().toISOString(),
      migrated_at: '2026-11-20T00:00:00.000Z',
      active_device_id: null,
      heartbeat_at: null
    },
    payload
  };
}

async function withPage(opts, fn) {
  const state = {
    cloud: opts.cloud,
    failParts: !!opts.failParts,
    contentWrites: [],
    partReads: 0
  };
  const browser = await puppeteer.launch({
    executablePath: '/usr/local/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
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
    const reply = (status, body) => req.respond({
      status,
      contentType: 'application/json',
      headers: cors,
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
    if (u.pathname === '/auth/v1/token') {
      reply(200, {
        access_token: 'tok-test',
        refresh_token: 'ref-test',
        expires_in: 3600,
        user: { id: UID }
      });
      return;
    }
    if (u.pathname === '/auth/v1/user') {
      reply(200, { id: UID });
      return;
    }
    if (u.pathname === '/rest/v1/v2_store' && req.method() === 'GET') {
      reply(200, [state.cloud.meta]);
      return;
    }
    if (u.pathname === '/rest/v1/v2_store' && (req.method() === 'PATCH' || req.method() === 'POST')) {
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch (e) { body = {}; }
      if (Object.prototype.hasOwnProperty.call(body, 'revision') || Object.prototype.hasOwnProperty.call(body, 'parts')
        || Object.prototype.hasOwnProperty.call(body, 'clients')) {
        state.contentWrites.push({ method: req.method(), body, rev: state.cloud.meta.revision });
        if (body.revision != null) state.cloud.meta.revision = body.revision;
        if (body.clients != null) state.cloud.meta.clients = body.clients;
        if (body.vehicles != null) state.cloud.meta.vehicles = body.vehicles;
        if (body.parts != null) state.cloud.meta.parts = body.parts;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'active_device_id')) {
        state.cloud.meta.active_device_id = body.active_device_id;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'heartbeat_at')) {
        state.cloud.meta.heartbeat_at = body.heartbeat_at;
      }
      if (body.device) state.cloud.meta.device = body.device;
      reply(200, req.method() === 'POST' ? [state.cloud.meta] : []);
      return;
    }
    if (u.pathname === '/rest/v1/v2_parts' && req.method() === 'GET') {
      state.partReads += 1;
      if (state.failParts) {
        reply(500, { message: 'parts indisponibles' });
        return;
      }
      reply(200, [{ idx: 0, data: JSON.stringify(state.cloud.payload) }]);
      return;
    }
    if (u.pathname.indexOf('/rest/v1/') === 0) {
      reply(200, []);
      return;
    }
    reply(200, {});
  });
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  await page.evaluateOnNewDocument((build) => {
    localStorage.setItem('daf_v2_app_build', build);
    localStorage.setItem('daf_v2_cloud_device_id', 'device-local-test');
    localStorage.setItem('daf_v2_cloud_device', 'iPhone');
  }, BUILD);
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => typeof APP_BUILD === 'string', { timeout: 30000 });
  assert(await page.evaluate((b) => APP_BUILD === b, BUILD), 'APP_BUILD');
  try {
    await fn(page, state);
  } finally {
    await browser.close();
  }
}

async function login(page) {
  await page.waitForSelector('#v2-auth-email', { visible: true, timeout: 20000 });
  await page.type('#v2-auth-email', 'alain-test@example.invalid');
  await page.type('#v2-auth-pass', 'secret1');
  await page.click('#v2-auth-in');
}

async function waitAppOrReadonly(page) {
  await page.waitForFunction(() => {
    const gate = document.getElementById('v2-auth-gate');
    const splash = document.getElementById('v2-boot-splash');
    const gateHidden = gate && getComputedStyle(gate).display === 'none';
    const splashHidden = !splash || getComputedStyle(splash).display === 'none' || splash.classList.contains('v2-boot-done');
    return gateHidden && splashHidden;
  }, { timeout: 30000 });
}

// 1) Drapeau dirty + copie locale ancienne : le cloud plus récent gagne, pas d’envoi local.
await withPage({ cloud: makeCloud(9, 'Client Cloud Recent') }, async (page, state) => {
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.initStorage, { timeout: 20000 });
  await page.evaluate(async () => {
    localStorage.setItem('daf_v2_cloud_local_dirty', '1');
    localStorage.setItem('daf_v2_cloud_has_snapshot', '1');
    localStorage.setItem('daf_v2_cloud_rev', '3');
    localStorage.setItem('daf_v2_cloud_migrated', '2026-11-20T00:00:00.000Z');
    await new Promise((resolve) => DB.initStorage(resolve));
    DB.saveClients([{ nom: 'Client Local Ancien', siret: '999', manualKey: 'old', key: 'old' }]);
    await DB.saveVehicles([{ plaque: 'ZZ-999-ZZ', siret: '999' }]);
  });
  await login(page);
  await waitAppOrReadonly(page);
  await page.waitForFunction(() => {
    try { return (DB.getClients() || []).some((c) => c.nom === 'Client Cloud Recent'); } catch (e) { return false; }
  }, { timeout: 20000 });
  const after = await page.evaluate(() => ({
    names: (DB.getClients() || []).map((c) => c.nom),
    dirty: localStorage.getItem('daf_v2_cloud_local_dirty'),
    loaded: window.v2CloudHasLoaded && window.v2CloudHasLoaded(),
    rev: localStorage.getItem('daf_v2_cloud_rev'),
    ro: window.v2CloudIsReadOnly && window.v2CloudIsReadOnly()
  }));
  assert(after.names.indexOf('Client Cloud Recent') >= 0, 'cloud appliqué malgré dirty');
  assert(after.names.indexOf('Client Local Ancien') < 0, 'copie locale ancienne écartée');
  assert(after.loaded === true, 'cloud chargé');
  assert(after.rev === '9', 'révision cloud 9, obtenu ' + after.rev);
  assert(state.partReads >= 1, 'le cloud a été lu');
  assert(state.contentWrites.length === 0, 'pas d’envoi local au boot, writes=' + JSON.stringify(state.contentWrites));
  assert(state.cloud.meta.revision === 9, 'révision cloud inchangée');
});

// 2) Copie locale vide + dirty : ne remplace pas un cloud rempli.
await withPage({ cloud: makeCloud(11, 'Client Cloud Plein') }, async (page, state) => {
  await page.evaluate(async () => {
    localStorage.setItem('daf_v2_cloud_local_dirty', '1');
    localStorage.setItem('daf_v2_cloud_has_snapshot', '1');
    localStorage.setItem('daf_v2_cloud_rev', '2');
    localStorage.setItem('daf_v2_cloud_migrated', '2026-11-20T00:00:00.000Z');
    await new Promise((resolve) => DB.initStorage(resolve));
    DB.saveClients([]);
    await DB.saveVehicles([]);
  });
  await login(page);
  await waitAppOrReadonly(page);
  await page.waitForFunction(() => {
    try { return (DB.getClients() || []).some((c) => c.nom === 'Client Cloud Plein'); } catch (e) { return false; }
  }, { timeout: 20000 });
  assert(state.contentWrites.length === 0, 'vide local n’écrase pas le cloud');
  assert(state.cloud.meta.clients === 1, 'cloud toujours rempli');
});

// 3) Chargement raté : lecture seule, première sauvegarde (filtres) n’écrit pas.
await withPage({ cloud: makeCloud(5, 'Client Cloud'), failParts: true }, async (page, state) => {
  await page.evaluate(async () => {
    localStorage.setItem('daf_v2_cloud_local_dirty', '1');
    localStorage.setItem('daf_v2_cloud_has_snapshot', '1');
    localStorage.setItem('daf_v2_cloud_rev', '4');
    localStorage.setItem('daf_v2_cloud_migrated', '2026-11-20T00:00:00.000Z');
    await new Promise((resolve) => DB.initStorage(resolve));
    DB.saveClients([{ nom: 'Client Local', siret: '111', manualKey: 'loc', key: 'loc' }]);
    await DB.saveVehicles([{ plaque: 'BB-222-BB', siret: '111' }]);
  });
  await login(page);
  await waitAppOrReadonly(page);
  const st = await page.evaluate(async () => {
    if (typeof window.v2CloudScheduleSave === 'function') window.v2CloudScheduleSave();
    if (typeof window.v2CloudFlush === 'function') await window.v2CloudFlush(true);
    await new Promise((r) => setTimeout(r, 1500));
    return {
      loaded: window.v2CloudHasLoaded && window.v2CloudHasLoaded(),
      failed: window.v2CloudBootPullFailed && window.v2CloudBootPullFailed(),
      ro: window.v2CloudIsReadOnly && window.v2CloudIsReadOnly(),
      allow: window.v2AllowLocalWrite && window.v2AllowLocalWrite('test'),
      banner: (document.getElementById('v2-sync-banner') || {}).textContent || ''
    };
  });
  assert(st.failed === true, 'échec de chargement mémorisé');
  assert(st.loaded === false, 'cloud non chargé');
  assert(st.ro === true, 'lecture seule');
  assert(st.allow === false, 'écritures locales bloquées');
  assert(state.contentWrites.length === 0, 'aucune écriture cloud après échec');
  assert(state.cloud.meta.revision === 5, 'révision cloud intacte après échec');
  const restoreBlocked = await page.evaluate(async () => {
    if (typeof restoreJSON !== 'function') return { skipped: true };
    return { loaded: window.v2CloudHasLoaded && window.v2CloudHasLoaded() };
  });
  assert(restoreBlocked.loaded === false, 'restore seulement après cloud chargé');
});

// 4) Bouton reprise + dirty : recharge le cloud, n’envoie pas le local d’abord.
await withPage({ cloud: makeCloud(8, 'Client Cloud Takeover') }, async (page, state) => {
  state.cloud.meta.active_device_id = 'device-other';
  state.cloud.meta.heartbeat_at = new Date().toISOString();
  state.cloud.meta.device = 'Mac';
  await page.evaluate(async () => {
    localStorage.setItem('daf_v2_cloud_local_dirty', '1');
    localStorage.setItem('daf_v2_cloud_has_snapshot', '1');
    localStorage.setItem('daf_v2_cloud_rev', '1');
    localStorage.setItem('daf_v2_cloud_migrated', '2026-11-20T00:00:00.000Z');
    await new Promise((resolve) => DB.initStorage(resolve));
    DB.saveClients([{ nom: 'Client Local Takeover', siret: '222', manualKey: 'tk', key: 'tk' }]);
    await DB.saveVehicles([{ plaque: 'CC-333-CC', siret: '222' }]);
  });
  await login(page);
  await page.waitForSelector('#v2-device-takeover', { visible: true, timeout: 20000 });
  await page.click('#v2-device-takeover');
  await waitAppOrReadonly(page);
  await page.waitForFunction(() => {
    try { return (DB.getClients() || []).some((c) => c.nom === 'Client Cloud Takeover'); } catch (e) { return false; }
  }, { timeout: 20000 });
  const names = await page.evaluate(() => (DB.getClients() || []).map((c) => c.nom));
  assert(names.indexOf('Client Local Takeover') < 0, 'reprise n’a pas gardé le local périmé');
  assert(state.contentWrites.length === 0, 'reprise sans envoi local, writes=' + JSON.stringify(state.contentWrites));
});

server.close();
console.log('OK cloud-first-boot-local ' + BUILD);
