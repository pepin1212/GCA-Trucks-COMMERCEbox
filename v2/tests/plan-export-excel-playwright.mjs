'use strict';
/**
 * Playwright — export Excel PLAN : en-têtes groupés DAF/HORS + fusions,
 * zéros immat vides, fills TENDANCE natifs via ExcelJS.
 * node v2/tests/plan-export-excel-playwright.mjs
 */
import { chromium } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import { createServer } from 'http';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';
import vm from 'vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2 = path.join(__dirname, '..');
const ROOT = path.join(V2, '..');
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
const OUT = '/tmp/plan-export-excel';
fs.mkdirSync(MEDIA, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const BUILD = '2026-12-30-v2-affaires-qty-tri-filtre-001';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

/** Charge ExcelJS UMD (browser build) dans un sandbox Node. */
function loadExcelJS() {
  const code = fs.readFileSync(path.join(V2, 'vendor/exceljs.min.js'), 'utf8');
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setImmediate,
    clearImmediate
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.global = sandbox;
  sandbox.navigator = { userAgent: 'node' };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  assert(sandbox.ExcelJS && sandbox.ExcelJS.Workbook, 'ExcelJS UMD chargé');
  return sandbox.ExcelJS;
}

const ExcelJS = loadExcelJS();

function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  return 'application/octet-stream';
}

async function startServer() {
  const server = createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/' || u === '/v2' || u === '/v2/') u = '/index.html';
    if (u.startsWith('/v2/')) u = u.slice(3);
    let fp = path.join(V2, u.replace(/^\//, ''));
    if (u === '/xlsx.full.min.js' || u.endsWith('/xlsx.full.min.js')) {
      fp = path.join(ROOT, 'xlsx.full.min.js');
    }
    if ((!fp.startsWith(V2) && !fp.startsWith(ROOT)) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('missing'); return;
    }
    res.writeHead(200, { 'Content-Type': contentType(fp), 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function boot(page, base) {
  await page.route(/supabase\.co/i, (route) => route.abort());
  await page.addInitScript(() => {
    try {
      Object.keys(localStorage).forEach((k) => {
        if (/supabase|sb-|cloud|auth/i.test(k)) localStorage.removeItem(k);
      });
    } catch (e) {}
    Object.defineProperty(window, 'v2CloudBoot', {
      configurable: true,
      set() {
        Object.defineProperty(window, 'v2CloudBoot', {
          configurable: true,
          writable: true,
          value: function (startApp) {
            function go() {
              if (typeof DB === 'undefined') { setTimeout(go, 20); return; }
              DB.initStorage(() => { try { startApp(); } catch (e) { try { init(); } catch (e2) {} } });
            }
            go();
          }
        });
      },
      get() { return undefined; }
    });
    window.autoSave = function () {};
  });
  await page.goto(base + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 120000 });
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      document.body.classList.remove('v2-booting');
      const ban = document.getElementById('v2-sync-banner');
      if (ban) { ban.style.display = 'none'; ban.style.pointerEvents = 'none'; }
    } catch (e) {}
    window.v2AllowLocalWrite = function () { return true; };
  });
}

async function seed(page) {
  return page.evaluate(async () => {
    window.v2AllowLocalWrite = function () { return true; };
    window.cbLogActivity = function () {};
    window.autoSave = function () {};
    const specs = [
      { nom: 'EXPORT JAUNE', key: 'EXJ', ville: 'Aubagne', i: 1 },
      { nom: 'EXPORT ROUGE', key: 'EXR', ville: 'Marseille', i: 2 },
      { nom: 'EXPORT UNE IMMAT', key: 'EXU', ville: 'Salon', i: 3 }
    ];
    const clients = specs.map((s) => ({
      nom: s.nom, tva: 'FR8100000000' + s.i, siret: '8100000000000' + s.i,
      ville: s.ville, cp: '1300' + s.i, canton: s.ville, adresse: s.i + ' rue Export',
      profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13',
      manualKey: s.key, ficheMatchKey: s.key, key: s.key
    }));
    const by = Object.fromEntries(clients.map((c) => [c.manualKey, c]));
    const vehicles = [
      { client: by.EXJ.nom, tva: by.EXJ.tva, siret: by.EXJ.siret, nom: by.EXJ.nom, marque: 'DAF', date: '2022-06-15', type: 'TRACTEUR', plaque: 'EXJ-1', possession: true },
      { client: by.EXR.nom, tva: by.EXR.tva, siret: by.EXR.siret, nom: by.EXR.nom, marque: 'DAF', date: '2022-04-01', type: 'TRACTEUR', plaque: 'EXR-1', possession: true },
      { client: by.EXR.nom, tva: by.EXR.tva, siret: by.EXR.siret, nom: by.EXR.nom, marque: 'VOLVO', date: '2024-08-01', type: 'TRACTEUR', plaque: 'EXR-2', possession: true },
      { client: by.EXU.nom, tva: by.EXU.tva, siret: by.EXU.siret, nom: by.EXU.nom, marque: 'DAF', date: '2026-02-01', type: 'TRACTEUR', plaque: 'EXU-1', possession: true }
    ];
    DB.saveClients(clients);
    await DB.saveVehicles(vehicles);
    try { if (typeof buildIndex === 'function') buildIndex(); } catch (e) {}
    try { if (typeof window.invalidatePlanCaches === 'function') window.invalidatePlanCaches(); } catch (e2) {}
    const yd = (typeof yearDataOf === 'function' && typeof read === 'function') ? yearDataOf(read(), 2027) : null;
    if (yd) {
      yd.plan = yd.plan || {};
      clients.forEach((c, i) => {
        const key = 'S:' + (c.tva || '') + '|' + (c.siret || '');
        yd.plan[key] = { included: i === 2 ? 'aside' : 'ok', objectif: i + 1, visit: '', actions: {}, acc: true, exc: false };
      });
      yd.actions = [{ id: 'demo_tracteur', label: 'DEMO TRACTEUR' }];
      if (typeof write === 'function') write(read());
    }
    return { clients: clients.length, vehicles: vehicles.length };
  });
}

async function goPlan(page) {
  await page.evaluate(() => {
    if (typeof showScreen === 'function') showScreen('plan');
    else {
      const sc = document.getElementById('screen-plan');
      if (sc) sc.classList.add('active');
      window.currentScreen = 'plan';
      if (typeof renderPlanVentes === 'function') renderPlanVentes();
    }
  });
  await page.waitForSelector('#plan-body tr', { state: 'attached', timeout: 60000 });
  await page.waitForTimeout(500);
}

async function snapExport(page) {
  return page.evaluate(() => {
    const head = document.getElementById('plan-head');
    const trs = head ? head.querySelectorAll('tr') : [];
    const strip = (t) => String(t || '').replace(/[▲▼]/g, '').trim();
    const r0 = trs[0] ? Array.from(trs[0].querySelectorAll('th')).map((th) => ({
      text: strip(th.textContent),
      colspan: parseInt(th.getAttribute('colspan') || '1', 10),
      rowspan: parseInt(th.getAttribute('rowspan') || '1', 10)
    })) : [];
    const r1 = trs[1] ? Array.from(trs[1].querySelectorAll('th')).map((th) => strip(th.textContent)) : [];
    const payload = typeof window.buildPlanExcelPayload === 'function' ? window.buildPlanExcelPayload() : null;
    const names = Array.from(document.querySelectorAll('.plan-name')).map((n) => n.textContent);
    // Écran : aucun « 0 » dans les cellules de comptage immat
    const immatZeroText = Array.from(document.querySelectorAll(
      '#plan-body td.plan-zero, #plan-body td.plan-num, #plan-body td.plan-daf, #plan-body td.plan-hors, #plan-body td.plan-col-tot'
    )).filter((td) => (td.textContent || '').trim() === '0').length;
    return {
      r0, r1, payload, names, immatZeroText,
      exceljs: typeof ExcelJS !== 'undefined' && !!(ExcelJS && ExcelJS.Workbook),
      tendanceOn: !!(document.getElementById('plan-tendance-toggle') && document.getElementById('plan-tendance-toggle').classList.contains('on')),
      build: typeof APP_BUILD !== 'undefined' ? APP_BUILD : ''
    };
  });
}

async function writePayloadXlsx(payload, filePath) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Plan ' + payload.n, { views: [{ state: 'normal' }] });
  payload.aoa.forEach((row, ri) => {
    row.forEach((val, ci) => {
      const cell = ws.getCell(ri + 1, ci + 1);
      cell.value = (val === '' || val == null) ? null : val;
      if (ri < 2) {
        cell.font = { bold: true, color: { argb: 'FF000000' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      }
    });
  });
  (payload.merges || []).forEach((m) => {
    ws.mergeCells(m.s.r + 1, m.s.c + 1, m.e.r + 1, m.e.c + 1);
  });
  (payload.fills || []).forEach((f) => {
    const cell = ws.getCell(f.r + 1, f.c + 1);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + String(f.rgb || '').replace(/^FF/i, '') } };
    cell.font = { bold: true, color: { argb: 'FF000000' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  fs.writeFileSync(filePath, buf);
  return filePath;
}

/** Export réel via le helper navigateur (même code que le bouton Excel). */
async function writeBrowserExport(page, filePath) {
  const b64 = await page.evaluate(async () => {
    const payload = window.buildPlanExcelPayload();
    const wb = window.buildPlanExcelJsWorkbook(payload);
    const buf = await wb.xlsx.writeBuffer();
    const bytes = new Uint8Array(buf);
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(s);
  });
  fs.writeFileSync(filePath, Buffer.from(b64, 'base64'));
  return filePath;
}

function verifyWithOpenpyxl(filePath, payload, label, expectFills) {
  const py = `
import openpyxl, json, sys
wb=openpyxl.load_workbook(${JSON.stringify(filePath)})
ws=wb.active
merges=sorted(str(r) for r in ws.merged_cells.ranges)
payload=json.loads(sys.stdin.read())
exp=[]
for m in payload['merges']:
  def col(c):
    s=''
    c+=1
    while c:
      c,r=divmod(c-1,26)
      s=chr(65+r)+s
    return s
  a=col(m['s']['c'])+str(m['s']['r']+1)
  b=col(m['e']['c'])+str(m['e']['r']+1)
  exp.append(a+':'+b if a!=b else a)
exp=sorted(exp)
row0=list(ws.iter_rows(min_row=1,max_row=1,values_only=True))[0]
row1=list(ws.iter_rows(min_row=2,max_row=2,values_only=True))[0]
assert len(row0)==len(row1)==payload['colMeta']['nCols'], (len(row0), len(row1), payload['colMeta']['nCols'])
nY=payload['colMeta']['nYears']
ys=payload['colMeta']['yearStartCol']
for i in range(nY):
  assert row1[ys+i*2]=='DAF' and row1[ys+i*2+1]=='HORS', (i, row1[ys+i*2], row1[ys+i*2+1])
  assert str(row0[ys+i*2])==str(payload['years'][i]), (row0[ys+i*2], payload['years'][i])
ts=payload['colMeta']['totStartCol']
assert row0[ts]=='TOTAL 10 ANS' and row1[ts]=='DAF' and row1[ts+1]=='HORS'
assert row0[ts+2]=='TRACT. 4-6' and row1[ts+2]=='DAF'
assert row0[ts+4]=='PORT. 5-7' and row1[ts+4]=='DAF'
assert ws.max_row==len(payload['aoa'])
zero_hits=0
for r in range(3, ws.max_row+1):
  for c in range(1, payload['colMeta']['nCols']+1):
    got=ws.cell(r,c).value
    expv=payload['aoa'][r-1][c-1]
    if expv=='' and (got is None or got==''): continue
    assert got==expv or str(got)==str(expv), (r,c,got,expv)
    if got==0 or got=='0':
      # SCORE (col 5, 1-based=5) et OBJECTIF peuvent être 0 ; comptages immat non
      hdr=str(payload['aoa'][0][c-1] or '') + '|' + str(payload['aoa'][1][c-1] or '')
      if hdr in ('SCORE|','OBJECTIF|') or payload['aoa'][0][c-1] in ('SCORE','OBJECTIF'):
        continue
      # sous-en-tête DAF/HORS sous année/TOTAL/TRACT/PORT → comptage
      if payload['aoa'][1][c-1] in ('DAF','HORS'):
        zero_hits+=1
assert zero_hits==0, 'zéros immat dans xlsx: '+str(zero_hits)
for e in exp:
  assert e in merges, 'missing merge '+e+' in '+str(merges)
# Fills natifs ExcelJS
colored=0
fill_rgbs=set()
for row in ws.iter_rows(min_row=3, max_row=ws.max_row):
  for cell in row:
    fg=None
    if cell.fill and cell.fill.fgColor is not None:
      fg=cell.fill.fgColor.rgb
      if hasattr(fg,'rgb'): fg=fg.rgb
      fg=str(fg) if fg is not None else None
    if fg in ('00F5E6A8','F5E6A8','FFF5E6A8','00F0B4B4','F0B4B4','FFF0B4B4'):
      colored+=1
      fill_rgbs.add(fg)
      # chiffres noirs
      fc=cell.font.color.rgb if cell.font and cell.font.color else None
      if hasattr(fc,'rgb'): fc=fc.rgb
      assert fc in (None,'00000000','FF000000','000000'), (cell.coordinate, fc)
expect_fills=${expectFills ? 'True' : 'False'}
if expect_fills:
  assert colored>0, 'aucun fill natif dans xlsx'
  assert colored>=len(payload.get('fills') or []), (colored, len(payload.get('fills') or []))
else:
  assert colored==0, 'vue normale ne doit pas avoir de fills TENDANCE'
print(json.dumps({'ok':True,'label':${JSON.stringify(label)},'merges':len(merges),'rows':ws.max_row,'cols':ws.max_column,'fillsNative':colored,'fillRgbs':sorted(fill_rgbs)}))
`;
  const r = spawnSync('python3', ['-c', py], {
    input: JSON.stringify(payload),
    encoding: 'utf8'
  });
  if (r.status !== 0) {
    throw new Error('openpyxl verify failed (' + label + '): ' + (r.stderr || r.stdout));
  }
  return JSON.parse(r.stdout.trim().split('\n').pop());
}

function writeHtmlPreview(payload, htmlPath) {
  const fillMap = {};
  (payload.fills || []).forEach((f) => { fillMap[f.r + ',' + f.c] = f.rgb; });
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let html = '<!doctype html><html><head><meta charset="utf-8"><style>'
    + 'body{margin:0;padding:16px;background:#0a0c0f;font:12px system-ui,sans-serif;color:#e8eaf0}'
    + 'h2{margin:0 0 10px;font-size:14px;color:#e8a020}'
    + 'table{border-collapse:collapse;background:#111418}'
    + 'th,td{border:1px solid #3a4255;padding:3px 5px;text-align:center;white-space:nowrap;font-size:10px}'
    + 'th{background:#1a1e24;color:#a0a8b8;font-weight:800}'
    + '.y{background:#f5e6a8!important;color:#000!important;font-weight:800}'
    + '.r{background:#f0b4b4!important;color:#000!important;font-weight:800}'
    + '.note{margin-top:10px;color:#a0a8b8;font-size:11px}'
    + '</style></head><body>'
    + '<h2>Export PLAN ' + (payload.tendance ? 'TENDANCE' : 'normal') + ' · ExcelJS fills natifs</h2><table>';
  payload.aoa.forEach((row, ri) => {
    html += '<tr>';
    row.forEach((val, ci) => {
      const tag = ri < 2 ? 'th' : 'td';
      const rgb = fillMap[ri + ',' + ci];
      const cls = rgb === 'F5E6A8' ? ' class="y"' : (rgb === 'F0B4B4' ? ' class="r"' : '');
      html += '<' + tag + cls + '>' + esc(val) + '</' + tag + '>';
    });
    html += '</tr>';
  });
  html += '</table><p class="note">Fusions : ' + (payload.merges || []).length
    + ' · fills payload : ' + ((payload.fills || []).length)
    + ' · écrits nativement par ExcelJS (rélecture openpyxl)</p></body></html>';
  fs.writeFileSync(htmlPath, html);
  return htmlPath;
}

async function screenshotHtml(browser, htmlPath, pngPath, viewport) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1400, height: 700 } });
  const page = await ctx.newPage();
  await page.goto('file://' + htmlPath, { waitUntil: 'domcontentloaded' });
  await page.screenshot({ path: pngPath, fullPage: true });
  await ctx.close();
  return true;
}

function assertScreenMatchesPayload(snap, label) {
  assert(snap.payload, label + ': buildPlanExcelPayload');
  const p = snap.payload;
  assert(p.aoa && p.aoa.length >= 3, label + ': lignes données');
  assert(p.merges && p.merges.length > 0, label + ': merges');
  const yearHeads = snap.r0.filter((h) => /^\d{4}$/.test(h.text));
  assert(yearHeads.length === p.years.length, label + ': nb années écran/export ' + yearHeads.length + '/' + p.years.length);
  yearHeads.forEach((h, i) => {
    assert(h.colspan === 2, label + ': année colspan 2');
    assert(String(h.text) === String(p.years[i]), label + ': année ' + h.text + ' vs ' + p.years[i]);
  });
  const tot = snap.r0.find((h) => h.text === 'TOTAL 10 ANS');
  const tr = snap.r0.find((h) => /TRACT/.test(h.text));
  const po = snap.r0.find((h) => /PORT/.test(h.text));
  assert(tot && tot.colspan === 2 && tr && tr.colspan === 2 && po && po.colspan === 2, label + ': TOTAL/TRACT/PORT colspan');
  const dafN = snap.r1.filter((t) => t === 'DAF').length;
  const horsN = snap.r1.filter((t) => t === 'HORS').length;
  assert(dafN === p.years.length + 3 && horsN === dafN, label + ': sous-cols DAF/HORS écran');
  const pDaf = p.aoa[1].filter((t) => t === 'DAF').length;
  assert(pDaf === dafN, label + ': export DAF count ' + pDaf);
  if (p.tendance) {
    assert(snap.r0.some((h) => /Commentaire/.test(h.text)), label + ': commentaire écran');
    assert(p.colMeta.commentCol >= 0, label + ': commentaire export');
  }
  // Aucun 0 dans les colonnes DAF/HORS du payload
  let bad = 0;
  for (let r = 2; r < p.aoa.length; r++) {
    for (let c = 0; c < p.aoa[r].length; c++) {
      if (p.aoa[1][c] === 'DAF' || p.aoa[1][c] === 'HORS') {
        if (p.aoa[r][c] === 0 || p.aoa[r][c] === '0') bad++;
      }
    }
  }
  assert(bad === 0, label + ': payload sans 0 immat (' + bad + ')');
}

async function main() {
  const { server, base } = await startServer();
  const browser = await chromium.launch({
    executablePath: '/usr/local/bin/google-chrome',
    headless: true
  });
  try {
    const page = await browser.newPage();
    await boot(page, base);
    assert(await page.evaluate(() => APP_BUILD) === BUILD, 'build');
    assert(await page.evaluate(() => typeof ExcelJS !== 'undefined' && !!ExcelJS.Workbook), 'ExcelJS navigateur');
    await seed(page);
    await goPlan(page);

    // --- Vue normale ---
    let snap = await snapExport(page);
    assert(!snap.tendanceOn, 'tendance off');
    assert(snap.exceljs, 'ExcelJS dispo');
    assert(snap.immatZeroText === 0, 'écran normal sans chiffre 0 immat: ' + snap.immatZeroText);
    assertScreenMatchesPayload(snap, 'normal');
    assert((snap.payload.fills || []).length === 0, 'pas de fills vue normale');
    const offPath = path.join(OUT, 'plan-export-normal.xlsx');
    await writePayloadXlsx(snap.payload, offPath);
    const offBrowser = path.join(OUT, 'plan-export-normal-browser.xlsx');
    await writeBrowserExport(page, offBrowser);
    const offV = verifyWithOpenpyxl(offPath, snap.payload, 'normal', false);
    verifyWithOpenpyxl(offBrowser, snap.payload, 'normal-browser', false);
    const offHtml = writeHtmlPreview(snap.payload, path.join(OUT, 'plan-export-normal.html'));
    const offPng = path.join(MEDIA, 'plan-export-excel-mac-normal.png');
    const offShot = await screenshotHtml(browser, offHtml, offPng, { width: 1600, height: 500 });
    const offIphone = path.join(MEDIA, 'plan-export-excel-iphone-normal.png');
    await screenshotHtml(browser, offHtml, offIphone, { width: 390, height: 700 });
    fs.copyFileSync(offBrowser, path.join(MEDIA, 'plan-export-excel-normal.xlsx'));

    // --- TENDANCE ---
    await page.evaluate(() => {
      const b = document.getElementById('plan-tendance-toggle');
      if (b) b.click();
    });
    await page.waitForFunction(() => {
      const b = document.getElementById('plan-tendance-toggle');
      return b && b.classList.contains('on');
    }, null, { timeout: 15000 });
    await page.waitForTimeout(400);
    snap = await snapExport(page);
    assert(snap.tendanceOn, 'tendance on');
    assert(snap.immatZeroText === 0, 'écran TENDANCE sans chiffre 0 immat: ' + snap.immatZeroText);
    assertScreenMatchesPayload(snap, 'tendance');
    assert((snap.payload.fills || []).length > 0, 'fills TENDANCE présents dans payload');
    // Cases colorées à 0 : fill présent + valeur vide
    const emptyColored = (snap.payload.fills || []).filter((f) => {
      const v = snap.payload.aoa[f.r][f.c];
      return v === '' || v == null;
    });
    assert(emptyColored.length > 0, 'fills sur cellules vides (ex-0)');
    const onPath = path.join(OUT, 'plan-export-tendance.xlsx');
    await writePayloadXlsx(snap.payload, onPath);
    const onBrowser = path.join(OUT, 'plan-export-tendance-browser.xlsx');
    await writeBrowserExport(page, onBrowser);
    const onV = verifyWithOpenpyxl(onPath, snap.payload, 'tendance', true);
    const onVb = verifyWithOpenpyxl(onBrowser, snap.payload, 'tendance-browser', true);
    const onHtml = writeHtmlPreview(snap.payload, path.join(OUT, 'plan-export-tendance.html'));
    const onPng = path.join(MEDIA, 'plan-export-excel-mac-tendance.png');
    const onShot = await screenshotHtml(browser, onHtml, onPng, { width: 1600, height: 500 });
    const onIphone = path.join(MEDIA, 'plan-export-excel-iphone-tendance.png');
    await screenshotHtml(browser, onHtml, onIphone, { width: 390, height: 700 });
    fs.copyFileSync(onBrowser, path.join(MEDIA, 'plan-export-excel-tendance.xlsx'));

    // Tentative LibreOffice (souvent absent en headless)
    let loNote = 'LibreOffice Calc absent — aperçus HTML→PNG';
    const loBin = ['soffice', 'libreoffice'].find((b) => {
      const which = spawnSync('which', [b], { encoding: 'utf8' });
      return which.status === 0;
    });
    if (loBin) {
      const loOut = path.join(OUT, 'lo');
      fs.mkdirSync(loOut, { recursive: true });
      const conv = spawnSync(loBin, [
        '--headless', '--convert-to', 'png', '--outdir', loOut, onBrowser
      ], { encoding: 'utf8', timeout: 60000 });
      const pngs = fs.existsSync(loOut) ? fs.readdirSync(loOut).filter((f) => f.endsWith('.png')) : [];
      if (conv.status === 0 && pngs.length) {
        fs.copyFileSync(path.join(loOut, pngs[0]), path.join(MEDIA, 'plan-export-excel-libreoffice-tendance.png'));
        loNote = 'LibreOffice PNG généré';
      } else {
        loNote = 'LibreOffice présent mais conversion échouée — HTML→PNG';
      }
    }

    console.log(JSON.stringify({
      ok: true,
      build: BUILD,
      normal: offV,
      tendance: onV,
      tendanceBrowser: onVb,
      fills: (snap.payload.fills || []).length,
      emptyColored: emptyColored.length,
      pngNormal: offShot,
      pngTendance: onShot,
      note: loNote + ' ; Excel iPhone non vérifié'
    }));
    console.log('OK plan-export-excel-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
