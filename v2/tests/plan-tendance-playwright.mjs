'use strict';
/**
 * Playwright — PLAN TENDANCE : activation/désactivation, conservation INCL/objectifs,
 * viewport iPhone + desktop, captures.
 */
import { chromium } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import { createServer } from 'http';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2 = path.join(__dirname, '..');
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });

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

async function startServer() {
  const server = createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/' || u === '/v2' || u === '/v2/') u = '/index.html';
    if (u.startsWith('/v2/')) u = u.slice(3);
    const fp = path.join(V2, u.replace(/^\//, ''));
    if (!fp.startsWith(V2) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('missing'); return;
    }
    res.writeHead(200, { 'Content-Type': contentType(fp), 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return { server, base: `http://127.0.0.1:${port}` };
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
      document.documentElement.classList.remove('v2-booting');
      const ban = document.getElementById('v2-sync-banner');
      if (ban) { ban.style.display = 'none'; ban.style.pointerEvents = 'none'; }
    } catch (e) {}
    window.v2AllowLocalWrite = function () { return true; };
    window.autoSave = function () {};
  });
}

async function clickTendance(page) {
  await page.evaluate(() => {
    const ban = document.getElementById('v2-sync-banner');
    if (ban) { ban.style.display = 'none'; ban.style.pointerEvents = 'none'; }
    const b = document.getElementById('plan-tendance-toggle');
    if (b) b.click();
  });
}

async function seed(page) {
  return page.evaluate(async () => {
    window.v2AllowLocalWrite = function () { return true; };
    window.cbLogActivity = function () {};
    window.autoSave = function () {};

    const specs = [
      { nom: 'TENDANCE JAUNE', key: 'TJ1', ville: 'Aubagne', i: 1 },
      { nom: 'TENDANCE ROUGE', key: 'TR1', ville: 'Marseille', i: 2 },
      { nom: 'TENDANCE RETOUR', key: 'TT1', ville: 'Vitrolles', i: 3 },
      { nom: 'TENDANCE SANS DAF', key: 'TS1', ville: 'Istres', i: 4 },
      { nom: 'TENDANCE UNE IMMAT', key: 'TU1', ville: 'Salon', i: 5 }
    ];
    const clients = specs.map((s) => ({
      nom: s.nom,
      tva: 'FR9000000000' + s.i,
      siret: '9000000000000' + s.i,
      ville: s.ville,
      cp: '1300' + s.i,
      canton: s.ville,
      adresse: s.i + ' rue Test',
      profil: 'Transport',
      vendeur: 'Test',
      accessible: 'OUI',
      departement: '13',
      manualKey: s.key,
      ficheMatchKey: s.key,
      key: s.key
    }));

    const byKey = Object.fromEntries(clients.map((c) => [c.manualKey, c]));
    const vehicles = [
      { client: byKey.TJ1.nom, tva: byKey.TJ1.tva, siret: byKey.TJ1.siret, nom: byKey.TJ1.nom, marque: 'DAF', date: '2017-01-02', type: 'TRACTEUR', plaque: 'TJ-OLD', possession: true },
      { client: byKey.TJ1.nom, tva: byKey.TJ1.tva, siret: byKey.TJ1.siret, nom: byKey.TJ1.nom, marque: 'DAF', date: '2022-06-15', type: 'TRACTEUR', plaque: 'TJ-001', possession: true },
      { client: byKey.TR1.nom, tva: byKey.TR1.tva, siret: byKey.TR1.siret, nom: byKey.TR1.nom, marque: 'DAF', date: '2022-04-01', type: 'TRACTEUR', plaque: 'TR-001', possession: true },
      { client: byKey.TR1.nom, tva: byKey.TR1.tva, siret: byKey.TR1.siret, nom: byKey.TR1.nom, marque: 'VOLVO', date: '2024-08-01', type: 'TRACTEUR', plaque: 'TR-002', possession: true },
      { client: byKey.TT1.nom, tva: byKey.TT1.tva, siret: byKey.TT1.siret, nom: byKey.TT1.nom, marque: 'DAF', date: '2020-01-01', type: 'TRACTEUR', plaque: 'TT-001', possession: true },
      { client: byKey.TT1.nom, tva: byKey.TT1.tva, siret: byKey.TT1.siret, nom: byKey.TT1.nom, marque: 'MAN', date: '2022-01-01', type: 'TRACTEUR', plaque: 'TT-002', possession: true },
      { client: byKey.TT1.nom, tva: byKey.TT1.tva, siret: byKey.TT1.siret, nom: byKey.TT1.nom, marque: 'DAF', date: '2025-05-01', type: 'TRACTEUR', plaque: 'TT-003', possession: true },
      { client: byKey.TS1.nom, tva: byKey.TS1.tva, siret: byKey.TS1.siret, nom: byKey.TS1.nom, marque: 'RENAULT', date: '2023-03-01', type: 'PORTEUR', plaque: 'TS-001', possession: true },
      { client: byKey.TU1.nom, tva: byKey.TU1.tva, siret: byKey.TU1.siret, nom: byKey.TU1.nom, marque: 'DAF', date: '2026-02-01', type: 'TRACTEUR', plaque: 'TU-001', possession: true }
    ];

    DB.saveClients(clients);
    await DB.saveVehicles(vehicles);
    try { if (typeof buildIndex === 'function') buildIndex(); } catch (e) {}
    try { if (typeof window.invalidatePlanCaches === 'function') window.invalidatePlanCaches(); } catch (e2) {}

    const st = (typeof getAppSettings === 'function' ? getAppSettings() : DB.getSettings()) || {};
    st.planVentes = {
      activeYear: 2027,
      years: {
        '2027': {
          actions: [{ id: 'demo_tracteur', label: 'DEMO TRACTEUR' }],
          rows: {
            'S:TJ1': { included: 'ok', objectif: 2, actions: {} },
            'S:TR1': { included: 'ok', objectif: 3, actions: {} },
            'S:TT1': { included: 'ok', objectif: 1, actions: {} },
            'S:TS1': { included: 'ok', objectif: 0, actions: {} },
            'S:TU1': { included: 'aside', objectif: 1, actions: {} }
          }
        }
      }
    };
    if (typeof saveAppSettings === 'function') saveAppSettings(st);
    else DB.saveSettings(st);
    try { if (typeof window.invalidatePlanCaches === 'function') window.invalidatePlanCaches(); } catch (e3) {}
    await new Promise((r) => setTimeout(r, 80));
    return {
      clients: (DB.getClients() || []).length,
      vehicles: (DB.getVehicles() || []).length,
      vBySite: typeof IDX !== 'undefined' && IDX.vBySite ? Object.keys(IDX.vBySite).length : 0
    };
  });
}

async function goPlan(page) {
  await page.evaluate(() => {
    window.v2AllowLocalWrite = function () { return true; };
    if (typeof showScreen === 'function') showScreen('plan');
    else {
      document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
      const sc = document.getElementById('screen-plan');
      if (sc) sc.classList.add('active');
      window.currentScreen = 'plan';
      if (typeof renderPlanVentes === 'function') renderPlanVentes();
    }
  });
  await page.waitForSelector('#plan-tendance-toggle', { timeout: 30000 });
  await page.waitForSelector('#plan-body tr', { timeout: 30000 });
  await page.waitForTimeout(500);
}

async function snapState(page) {
  return page.evaluate(() => {
    const incl = Array.from(document.querySelectorAll('.plan-incl.ok')).length;
    const aside = Array.from(document.querySelectorAll('.plan-incl.aside')).length;
    const objs = Array.from(document.querySelectorAll('.plan-obj')).map((i) => ({
      key: i.getAttribute('data-key'),
      val: String(i.value)
    })).sort((a, b) => String(a.key).localeCompare(String(b.key)));
    const names = Array.from(document.querySelectorAll('.plan-name')).map((n) => n.textContent);
    const btn = document.getElementById('plan-tendance-toggle');
    const legend = document.getElementById('plan-tendance-legend');
    const head = document.getElementById('plan-head');
    const headText = head ? head.textContent : '';
    const years = Array.from(head ? head.querySelectorAll('button.plan-col, .plan-col') : [])
      .map((b) => b.textContent.replace(/[▲▼]/g, '').trim())
      .filter((t) => /^\d{4}$/.test(t));
    const actions = document.getElementById('plan-hdr-actions');
    const hdr = document.querySelector('#screen-plan .screen-header.plan-hdr');
    let barre = null;
    if (actions && hdr) {
      const cs = getComputedStyle(actions);
      const kids = Array.from(actions.children);
      const tops = kids.map((el) => el.getBoundingClientRect().top);
      const topSpan = tops.length ? Math.max(...tops) - Math.min(...tops) : 0;
      barre = {
        nowrap: cs.flexWrap === 'nowrap',
        overflowX: cs.overflowX,
        singleLineTops: topSpan <= 10,
        topSpan: Math.round(topSpan * 10) / 10,
        childN: kids.length,
        ids: kids.map((el) => el.id || el.tagName),
        rowHeight: Math.round(hdr.getBoundingClientRect().height),
        actionsHeight: Math.round(actions.getBoundingClientRect().height)
      };
    }
    const labels = Array.from(head ? head.querySelectorAll('button.plan-col, .plan-col') : [])
      .map((b) => b.textContent.replace(/[▲▼]/g, '').trim())
      .filter(Boolean);
    const idx = (lab) => labels.indexOf(lab);
    const orderOk =
      idx('CLIENT') >= 0 &&
      idx('SCORE') > idx('CLIENT') &&
      idx('VISITES') > idx('PORT. 5-7') &&
      idx('PRJ') > idx('VISITES') &&
      idx('OBJECTIF') > idx('PRJ') &&
      (!labels.includes('Commentaire tendance') || idx('VISITES') > idx('Commentaire tendance')) &&
      idx('NOTE') >= 0 &&
      idx('CANTON') > idx('NOTE') &&
      idx('VILLE') >= 0 &&
      idx('ACCESSIBLE') > idx('VILLE') &&
      idx('EXCLUS') > idx('ACCESSIBLE') &&
      idx('INACTIFS') > idx('EXCLUS');
    const totBeforeTract =
      idx('TOTAL 10 ANS') >= 0 &&
      idx('TRACT. 4-6') > idx('TOTAL 10 ANS') &&
      idx('PORT. 5-7') > idx('TRACT. 4-6');
    const commentAfterPort = !labels.includes('Commentaire tendance')
      || idx('Commentaire tendance') > idx('PORT. 5-7');
    const dafCount = labels.filter((t) => t === 'DAF').length;
    const horsCount = labels.filter((t) => t === 'HORS').length;
    // Paires DAF/HORS par année + HORS seuls (années, hors TRACT/PORT)
    const yearPairs = [];
    const horsCells = [];
    let scopeColored = 0;
    document.querySelectorAll('#plan-body tr[data-key]').forEach((tr) => {
      const name = (tr.querySelector('.plan-name') || {}).textContent || '';
      const byYear = {};
      tr.querySelectorAll('td[data-year]').forEach((td) => {
        const y = td.getAttribute('data-year');
        const kind = td.getAttribute('data-kind');
        const scope = td.getAttribute('data-scope') || '';
        if (!y || !kind) return;
        const cs = getComputedStyle(td);
        const info = {
          text: (td.textContent || '').trim(),
          yellow: td.classList.contains('plan-tendance-yellow'),
          red: td.classList.contains('plan-tendance-red'),
          hasPlanHors: td.classList.contains('plan-hors'),
          hasPlanZero: td.classList.contains('plan-zero'),
          bg: cs.backgroundColor,
          color: cs.color,
          scope
        };
        if (scope) {
          if (info.yellow || info.red) scopeColored++;
          return;
        }
        byYear[y] = byYear[y] || {};
        byYear[y][kind] = info;
        if (kind === 'h') {
          horsCells.push({
            name,
            year: y,
            text: info.text,
            hasPlanHors: info.hasPlanHors,
            hasPlanZero: info.hasPlanZero,
            hasTendanceColor: info.yellow || info.red,
            yellow: info.yellow,
            red: info.red,
            color: info.color,
            bg: info.bg
          });
        }
      });
      yearPairs.push({ name, byYear });
    });
    return {
      incl,
      aside,
      objs,
      names,
      on: !!(btn && btn.classList.contains('on')),
      legendOn: !!(legend && legend.classList.contains('show')),
      legendText: legend ? legend.textContent : '',
      years,
      headText,
      labels,
      orderOk,
      totBeforeTract,
      commentAfterPort,
      dafCount,
      horsCount,
      yellow: document.querySelectorAll('td.plan-tendance-yellow').length,
      red: document.querySelectorAll('td.plan-tendance-red').length,
      horsOrange: document.querySelectorAll('td.plan-tendance-hors').length,
      horsCells,
      yearPairs,
      scopeColored,
      comments: Array.from(document.querySelectorAll('.plan-tendance-comment')).map((c) => c.textContent),
      hasTract: /TRACT/.test(headText),
      hasPort: /PORT/.test(headText),
      hasTotal10: /TOTAL 10 ANS/i.test(headText),
      hasCommentCol: /Commentaire tendance/i.test(headText),
      barre
    };
  });
}

function assertHorsOff(state, label) {
  assert(state.horsOrange === 0, label + ': pas de plan-tendance-hors');
  assert(state.horsCells.length > 0, label + ': cellules HORS présentes');
  assert(state.horsCells.every((c) => !c.hasTendanceColor), label + ': pas de jaune/rouge HORS hors TENDANCE');
  // 0 immat → cellule vide (pas de chiffre « 0 »)
  const zeros = state.horsCells.filter((c) => c.text === '' && c.hasPlanZero);
  const pos = state.horsCells.filter((c) => /^\d+$/.test(c.text) && Number(c.text) > 0);
  assert(zeros.length > 0, label + ': au moins un HORS vide (ex-0)');
  assert(pos.length > 0, label + ': au moins un HORS>0');
  assert(zeros.every((c) => c.hasPlanZero && !c.hasPlanHors), label + ': HORS vide = plan-zero');
  assert(pos.every((c) => c.hasPlanHors && !c.hasPlanZero), label + ': HORS>0 = plan-hors');
  assert(state.horsCells.every((c) => c.text !== '0'), label + ': aucun chiffre 0 affiché');
  return { zeroColor: zeros[0].color, posColor: pos[0].color };
}

function assertHorsTendanceLikeDaf(state, label) {
  assert(state.horsOrange === 0, label + ': pas d’orange');
  assert(state.scopeColored === 0, label + ': TRACT/PORT/TOTAL non colorés perdu');
  let matched = 0;
  let horsZeroColored = 0;
  let horsPosColored = 0;
  state.yearPairs.forEach((row) => {
    Object.keys(row.byYear).forEach((y) => {
      const pair = row.byYear[y];
      if (!pair.d || !pair.h) return;
      const dafLost = pair.d.yellow || pair.d.red;
      const horsLost = pair.h.yellow || pair.h.red;
      assert(!!dafLost === !!horsLost, label + ' ' + row.name + ' ' + y + ': DAF/HORS même statut perdu');
      if (dafLost) {
        assert(pair.d.yellow === pair.h.yellow && pair.d.red === pair.h.red,
          label + ' ' + row.name + ' ' + y + ': même teinte DAF/HORS');
        assert(pair.d.bg === pair.h.bg, label + ' ' + row.name + ' ' + y + ': même fond ' + pair.d.bg + ' vs ' + pair.h.bg);
        assert(pair.h.text === '' || /^\d+$/.test(pair.h.text),
          label + ' ' + row.name + ' ' + y + ': HORS texte « ' + pair.h.text + ' »');
        matched++;
        if (pair.h.text === '') horsZeroColored++;
        if (Number(pair.h.text) > 0) horsPosColored++;
        if (pair.d.text === '') {
          assert(pair.d.hasPlanZero || pair.d.yellow || pair.d.red,
            label + ' ' + row.name + ' ' + y + ': DAF vide coloré ou plan-zero');
        }
      }
    });
  });
  assert(matched > 0, label + ': paires DAF/HORS colorées');
  assert(horsZeroColored > 0, label + ': HORS vide coloré (fond perdu, sans 0)');
  assert(horsPosColored > 0, label + ': HORS>0 coloré (fond perdu)');
  // Reprise DAF (TENDANCE RETOUR) : seul 2026 coloré après DAF 2025
  const retourRow = state.yearPairs.find((r) => /RETOUR/i.test(r.name));
  assert(retourRow, label + ': ligne TENDANCE RETOUR');
  const retourColored = Object.keys(retourRow.byYear).filter((y) => {
    const p = retourRow.byYear[y];
    return p.d && (p.d.yellow || p.d.red);
  });
  assert(retourColored.length === 1 && retourColored[0] === '2026',
    label + ': reprise → seule 2026 colorée: ' + retourColored.join(','));
  assert(retourRow.byYear['2026'].h.yellow || retourRow.byYear['2026'].h.red,
    label + ': HORS 2026 aussi coloré après reprise');
  return { matched, horsZeroColored, horsPosColored };
}

async function runViewport(browser, base, label, viewport) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: label === 'iphone' ? 2 : 1,
    hasTouch: label === 'iphone',
    isMobile: label === 'iphone',
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  await boot(page, base);
  const build = await page.evaluate(() => (typeof APP_BUILD !== 'undefined' ? APP_BUILD : ''));
  assert(build === '2027-01-02-v2-plan-note-logo-016', 'APP_BUILD ' + build);

  const seeded = await seed(page);
  assert(seeded.clients === 5, '5 clients seed: ' + seeded.clients);
  assert(seeded.vehicles === 9, '9 véhicules seed: ' + seeded.vehicles);
  assert(seeded.vBySite >= 5, 'vBySite indexé: ' + seeded.vBySite);

  await goPlan(page);
  const before = await snapState(page);
  assert(before.incl >= 3, 'inclusions OK avant: ' + before.incl);
  assert(before.aside >= 1, 'aside avant: ' + before.aside);
  assert(before.names.some((n) => /SANS DAF/i.test(n)), 'ligne sans DAF');
  assert(before.names.some((n) => /UNE IMMAT/i.test(n)), 'ligne une immat');
  assert(before.objs.some((o) => o.val === '2' || o.val === '3'), 'objectifs présents');
  assert(before.barre, 'barre header présente');
  assert(before.barre.nowrap, 'actions nowrap');
  assert(before.barre.singleLineTops, 'boutons sur une seule ligne (toolbar)');
  assert(before.barre.childN >= 6, 'tous les contrôles présents: ' + before.barre.childN);
  assert(before.barre.ids.indexOf('plan-tendance-toggle') >= 0, 'TENDANCE dans la barre');
  assert(before.barre.actionsHeight <= 48, 'barre compacte hauteur: ' + before.barre.actionsHeight);
  assert(before.orderOk, 'ordre colonnes off: CLIENT→SCORE … VISITES→PRJ→OBJECTIF … VILLE→ACC/EXC/INA');
  assert(before.totBeforeTract, 'TOTAL avant TRACT/PORT (off)');
  assert(before.hasTract && before.hasPort, 'TRACT + PORT en vue normale');
  assert(before.dafCount >= 11 && before.horsCount >= 11, 'DAF/HORS années+totaux off: ' + before.dafCount + '/' + before.horsCount);
  const horsOff = assertHorsOff(before, 'vue normale');
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-${label}-avant.png`), fullPage: false });
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-barre-${label}-apres.png`), fullPage: false });
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-v9-${label}-off.png`), fullPage: false });

  await clickTendance(page);
  await page.waitForFunction(() => {
    const b = document.getElementById('plan-tendance-toggle');
    return b && b.classList.contains('on');
  }, null, { timeout: 15000 });
  await page.waitForTimeout(400);

  const mid = await snapState(page);
  assert(mid.on && mid.legendOn, 'TENDANCE on + légende');
  assert(mid.years[0] === '2017' && mid.years[mid.years.length - 1] === '2026', 'années 2017–2026: ' + mid.years.join(','));
  assert(mid.hasTotal10 && mid.hasCommentCol, 'colonnes total + commentaire');
  assert(mid.hasTract && mid.hasPort, 'TRACT + PORT conservés en TENDANCE');
  assert(mid.orderOk, 'ordre colonnes on');
  assert(mid.totBeforeTract, 'TOTAL avant TRACT/PORT (on)');
  assert(mid.commentAfterPort, 'Commentaire après PORT');
  assert(mid.dafCount >= 11 && mid.horsCount >= 11, 'DAF/HORS années+totaux on: ' + mid.dafCount + '/' + mid.horsCount);
  assert(mid.yellow > 0, 'cases jaunes');
  assert(mid.red > 0, 'cases rouges');
  const horsOn = assertHorsTendanceLikeDaf(mid, 'TENDANCE');
  // Chiffres dans cases colorées = noir (contraste) ; hors coloré = couleurs PLAN
  const blackish = (c) => {
    const m = String(c).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!m) return /^(#000|#000000|rgb\(0,\s*0,\s*0\))$/i.test(c);
    return Number(m[1]) <= 20 && Number(m[2]) <= 20 && Number(m[3]) <= 20;
  };
  const coloredHors = mid.horsCells.filter((c) => c.hasTendanceColor);
  assert(coloredHors.length > 0 && coloredHors.every((c) => blackish(c.color)),
    'HORS colorés en noir: ' + (coloredHors[0] && coloredHors[0].color));
  const coloredDaf = [];
  mid.yearPairs.forEach((row) => {
    Object.keys(row.byYear).forEach((y) => {
      const d = row.byYear[y].d;
      if (d && (d.yellow || d.red)) coloredDaf.push(d);
    });
  });
  assert(coloredDaf.length > 0 && coloredDaf.every((d) => blackish(d.color)),
    'DAF colorés en noir: ' + (coloredDaf[0] && coloredDaf[0].color));
  const uncoloredHors = mid.horsCells.filter((c) => !c.hasTendanceColor && c.text === '' && c.hasPlanZero);
  assert(uncoloredHors.length > 0 && uncoloredHors.every((c) => c.color === horsOff.zeroColor),
    'HORS hors coloré = couleur PLAN inchangée');
  // Séparateur d’années (plan-year-sep) ≥ 3px
  const sepW = await page.evaluate(() => {
    const el = document.querySelector('#plan-head th.plan-year-sep, #plan-body td.plan-year-sep');
    if (!el) return 0;
    return parseFloat(getComputedStyle(el).borderRightWidth) || 0;
  });
  assert(sepW >= 3, 'bordure année ≥ 3px: ' + sepW);
  assert(mid.comments.some((c) => /Aucun DAF/i.test(c)), 'comment sans DAF');
  assert(mid.comments.some((c) => /Hors DAF depuis/i.test(c)), 'comment rouge');
  assert(mid.comments.every((c) => !/Retour DAF/i.test(c)), 'pas de Retour DAF');
  assert(mid.comments.some((c) => /Aucune immat|Premier DAF|Hors DAF/i.test(c)), 'comment neutre/état');
  assert(mid.incl === before.incl, 'inclusions conservées');
  assert(mid.aside === before.aside, 'aside conservé');
  assert(JSON.stringify(mid.objs) === JSON.stringify(before.objs), 'objectifs conservés');
  assert(mid.names.some((n) => /SANS DAF/i.test(n)) && mid.names.some((n) => /UNE IMMAT/i.test(n)), 'lignes conservées');
  assert(/dernière immat/i.test(mid.legendText) && !/partielle/i.test(mid.legendText), 'légende date sans partielle');
  assert(/Clients perdus\s*:\s*\d+/i.test(mid.legendText), 'compteur perdus: ' + mid.legendText);
  assert(/cases DAF et HORS/i.test(mid.legendText), 'légende DAF+HORS: ' + mid.legendText);

  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-${label}-on.png`), fullPage: false });
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-barre-${label}-tendance-on.png`), fullPage: false });
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-v9-${label}-on.png`), fullPage: false });
  // Sur iPhone : défiler la barre d’actions pour confirmer l’accès à TENDANCE
  if (label === 'iphone') {
    await page.evaluate(() => {
      const a = document.getElementById('plan-hdr-actions');
      if (a) a.scrollLeft = a.scrollWidth;
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(MEDIA, `tendance-plan-barre-${label}-scroll-actions.png`), fullPage: false });
  }
  await page.evaluate(() => {
    const sc = document.getElementById('plan-scroll');
    if (sc) sc.scrollLeft = sc.scrollWidth;
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-${label}-scroll.png`), fullPage: false });
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-v9-${label}-scroll.png`), fullPage: false });

  await clickTendance(page);
  await page.waitForFunction(() => {
    const b = document.getElementById('plan-tendance-toggle');
    return b && !b.classList.contains('on');
  }, null, { timeout: 15000 });
  await page.waitForTimeout(300);

  const after = await snapState(page);
  assert(!after.on && !after.legendOn, 'désactivation');
  assert(after.incl === before.incl && after.aside === before.aside, 'inclusions après off');
  assert(JSON.stringify(after.objs) === JSON.stringify(before.objs), 'objectifs après off');
  assert(after.hasTract && after.hasPort, 'colonnes PLAN normales (TRACT./PORT.)');
  assert(after.orderOk && after.totBeforeTract, 'ordre colonnes après off');
  assertHorsOff(after, 'après off');
  assert(!after.hasCommentCol, 'plus de colonne commentaire');

  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-${label}-off.png`), fullPage: false });
  await context.close();
  return { before, mid, after, build, horsOff, horsOn };
}

async function main() {
  const { server, base } = await startServer();
  const browser = await chromium.launch({
    executablePath: '/usr/local/bin/google-chrome',
    headless: true
  });
  try {
    const mac = await runViewport(browser, base, 'mac', { width: 1280, height: 800 });
    const iphone = await runViewport(browser, base, 'iphone', { width: 390, height: 844 });
    console.log(JSON.stringify({
      ok: true,
      build: mac.build,
      macYears: mac.mid.years,
      iphoneYellow: iphone.mid.yellow,
      iphoneRed: iphone.mid.red
    }));
    console.log('OK plan-tendance-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
