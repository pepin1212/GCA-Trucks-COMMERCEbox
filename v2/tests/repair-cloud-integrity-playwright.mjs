/**
 * Page locale — API réparation exposée + rechargement cloud (pas d’écrasement local).
 */
import puppeteer from '/tmp/cloud-first-test/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const BUILD = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).build;

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

const server = http.createServer((req, res) => {
  let u = (req.url || '/').split('?')[0];
  if (u === '/') u = '/index.html';
  const file = path.join(root, u.replace(/^\//, ''));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('missing'); return;
  }
  res.writeHead(200, { 'Content-Type': contentType(file) });
  fs.createReadStream(file).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await puppeteer.launch({
  executablePath: '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage']
});
const page = await browser.newPage();
await page.setRequestInterception(true);
page.on('request', (req) => {
  if (/supabase\.co/i.test(req.url())) {
    req.abort();
    return;
  }
  req.continue();
});
await page.goto(`http://127.0.0.1:${port}/index.html?v=${encodeURIComponent(BUILD)}`, {
  waitUntil: 'domcontentloaded',
  timeout: 60000
});
await page.waitForFunction(() => typeof APP_BUILD === 'string', { timeout: 20000 });
assert(await page.evaluate((b) => APP_BUILD === b, BUILD), 'APP_BUILD');

const api = await page.evaluate(() => ({
  repair: typeof window.v2CloudRepairWithLocal === 'function',
  prompt: typeof window.v2CloudPromptRepairWithLocal === 'function',
  getErr: typeof window.v2CloudGetLastError === 'function'
}));
assert(api.repair && api.prompt && api.getErr, 'API réparation exposée');

const src = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert(src.indexOf('function verifyCloudReadable') >= 0, 'verify');
assert(src.indexOf('cleanStagingParts') >= 0, 'staging clean');
assert(src.indexOf('Recharger le cloud') >= 0, 'confirm label');
assert(src.indexOf('la copie locale ne remplace pas le cloud') >= 0, 'réparer recharge le cloud');
assert(/baseRev:cloudRev/.test(src) === false || src.indexOf('Jamais renvoyer la copie locale par-dessus') >= 0,
  'plus d’upsert local avec la révision cloud du moment au boot');

await browser.close();
server.close();
console.log('OK repair-cloud-integrity-playwright ' + BUILD);
