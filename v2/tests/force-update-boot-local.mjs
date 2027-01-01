/**
 * Page locale : version.json plus récente → mise à jour forcée avant cloud.
 * Aucune requête vers la production.
 * node v2/tests/force-update-boot-local.mjs
 */
import puppeteer from '/tmp/cloud-first-test/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const BUILD = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).build;
const REMOTE = BUILD + '-newer';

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
  if (u === '/version.json') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ build: REMOTE, cache: 'newer', label: 'newer' }));
    return;
  }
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

const writes = [];
const browser = await puppeteer.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage']
});
const page = await browser.newPage();
await page.setRequestInterception(true);
page.on('request', (req) => {
  const url = req.url();
  if (/supabase\.co/i.test(url)) {
    if (req.method() === 'PATCH' || req.method() === 'POST') {
      writes.push({ method: req.method(), url: url.split('?')[0] });
    }
    req.respond({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: '[]'
    });
    return;
  }
  req.continue();
});
await page.evaluateOnNewDocument((build) => {
  localStorage.setItem('daf_v2_app_build', build);
  localStorage.setItem('daf_v2_cloud_local_dirty', '1');
  localStorage.setItem('daf_v2_cloud_has_snapshot', '1');
  localStorage.setItem('daf_v2_cloud_device_id', 'device-force-update');
}, BUILD);

await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction((remote) => {
  return (location.search || '').indexOf(encodeURIComponent(remote)) >= 0
    || (location.search || '').indexOf(remote) >= 0
    || ((document.getElementById('v2-boot-splash-msg') || {}).textContent || '').indexOf('Mise à jour') >= 0;
}, { timeout: 20000 }, REMOTE);

const state = await page.evaluate(() => ({
  href: location.href,
  splash: (document.getElementById('v2-boot-splash-msg') || {}).textContent || '',
  revealed: !!window.__v2BootRevealed,
  dirty: localStorage.getItem('daf_v2_cloud_local_dirty'),
  versionReady: window.__v2VersionReady
}));
assert(writes.length === 0, 'aucun envoi cloud avant mise à jour, writes=' + JSON.stringify(writes));
assert(state.revealed !== true, 'données non affichées avant mise à jour');
assert(
  state.href.indexOf(REMOTE) >= 0 || state.splash.indexOf('Mise à jour') >= 0,
  'mise à jour forcée, href=' + state.href + ' splash=' + state.splash
);

await browser.close();
server.close();
console.log('OK force-update-boot-local ' + BUILD);
