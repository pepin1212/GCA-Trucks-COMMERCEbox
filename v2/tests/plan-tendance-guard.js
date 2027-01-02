/**
 * Garde structurelle — TENDANCE + C→P PLAN + bump version.
 * node v2/tests/plan-tendance-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
var logic = fs.readFileSync(path.join(root, 'plan-tendance.js'), 'utf8');
var cpLogic = fs.readFileSync(path.join(root, 'plan-cp-group.js'), 'utf8');

var BUILD = '2027-01-02-v2-plan-note-logo-016';
var CACHE = 'daf-commercebox-v2-plan-note-logo-2027-01-02-016';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW bump');
assert(html.indexOf('plan-tendance.js') >= 0, 'script plan-tendance');
assert(html.indexOf('plan-cp-group.js') >= 0, 'script plan-cp-group');
assert(html.indexOf('id="plan-tendance-toggle"') >= 0, 'bouton TENDANCE');
assert(html.indexOf('id="plan-cp-group-toggle"') >= 0, 'bouton C→P');
assert(html.indexOf('Clients perdus') >= 0, 'compteur perdus');
assert(html.indexOf("Année '+meta.maxYear+' partielle") < 0, 'pas année partielle légende');
assert(html.indexOf('planVehiclesForTendanceWindow') >= 0, 'filtres avant fenêtre');
assert(!/['\"]Retour DAF/.test(logic), 'pas de libellé Retour DAF');
assert(logic.indexOf('countClientsPerdus') >= 0, 'countClientsPerdus');
assert(cpLogic.indexOf('groupRowsByCp') >= 0, 'cp group');
assert(html.indexOf('au moins un DAF immatriculé (toute date)') >= 0
  || html.indexOf('au moins un DAF immatriculé dans tout') >= 0, 'infobulle C/P historique');
assert(html.indexOf('if(!cp&&daf)cp=true') >= 0, 'C/P = tout DAF historique');
assert(html.indexOf('y>=n-5&&y<=n-1)cp=true') < 0, 'plus de fenêtre N-5…N-1 pour C/P');
assert(cpLogic.indexOf('aucun DAF jamais') >= 0, 'commentaire C/P plan-cp-group');
assert(html.indexOf('workViews.tendance') < 0 && html.indexOf('workViews.groupCp') < 0, 'pas persist cloud');
assert(logic.indexOf('horsByYear') >= 0, 'horsByYear dans compute');
// Ordre colonnes PLAN : SCORE juste après CLIENT ; ACC/EXC/INA après VILLE
var planHeads = html.match(/function headHtml\(\)\{[\s\S]*?\n  function /g) || [];
var hh = planHeads.filter(function (b) { return b.indexOf("TRACT. 4-6") >= 0; })[0];
assert(hh, 'headHtml PLAN trouvé');
assert(hh.indexOf("colBtn('client'") < hh.indexOf("colBtn('score'"), 'SCORE après CLIENT');
assert(hh.indexOf("colBtn('po','PORT. 5-7')") < hh.indexOf("colBtn('visit'"), 'VISITES après PORT. 5-7');
assert(hh.indexOf("colBtn('visit'") < hh.indexOf("colBtn('prj'"), 'PRJ après VISITES');
assert(hh.indexOf("colBtn('prj'") < hh.indexOf("colBtn('objectif'"), 'OBJECTIF après PRJ');
assert(hh.indexOf("colBtn('note'") < hh.indexOf("colBtn('canton'"), 'NOTE avant CANTON');
assert(hh.indexOf("colBtn('ville'") < hh.indexOf("colBtn('acc'"), 'ACCESSIBLE après VILLE');
assert(hh.indexOf("colBtn('tr','TRACT. 4-6')") >= 0, 'TRACT. 4-6 dans head (tendance+normal)');
assert(hh.indexOf("colBtn('po','PORT. 5-7')") >= 0, 'PORT. 5-7 dans head');
assert((hh.indexOf('colspan="2"') >= 0 || hh.indexOf("colspan=\"'+span+'\"") >= 0 || hh.indexOf("colspan=\"'+((totD?1:0)") >= 0)
  && ( /p\[1]==='d'\?'DAF'/.test(hh) || /p\.kind==='d'\?'DAF'/.test(hh) ), 'sous-colonnes DAF/HORS');
// TOTAL 10 ANS juste devant TRACT. 4-6
var totAt = hh.indexOf("'TOTAL 10 ANS'");
var trAt = hh.indexOf("colBtn('tr','TRACT. 4-6')");
var poAt = hh.indexOf("colBtn('po','PORT. 5-7')");
var cmtAt = hh.indexOf("colBtn('tendance_comment'");
assert(totAt >= 0 && totAt < trAt && trAt < poAt, 'TOTAL avant TRACT avant PORT');
assert(cmtAt > poAt, 'Commentaire tendance après PORT');
assert(html.indexOf('plan-tendance-hors') < 0, 'pas de classe plan-tendance-hors');
assert(html.indexOf('#f0bc7a') < 0, 'pas de couleur orange HORS');
assert(html.indexOf('Hors DAF immatriculé') < 0, 'pas de légende Orange HORS');
assert(html.indexOf('swatch o') < 0 && html.indexOf('swatch.o') < 0, 'pas de swatch orange');
assert(/\.plan-hors\{color:var\(--text2\)/.test(html), 'HORS d’origine = var(--text2)');
assert(html.indexOf('cases DAF et HORS') >= 0, 'légende DAF et HORS');
assert(html.indexOf('extraCls:colored[yy]?colorCls') >= 0 || html.indexOf('extraCls:colored[yy]?colorCls:') >= 0
  || /extraCls:\s*colored\[yy\]\s*\?\s*colorCls/.test(html), 'HORS reçoit colorCls perdu');
assert(/plan-tendance-yellow\{[^}]*color:#000/.test(html.replace(/\s+/g,' '))
  || /td\.plan-tendance-yellow\{background:#f5e6a8!important;color:#000/.test(html), 'chiffres noirs sur jaune');
assert(/td\.plan-tendance-red\{background:#f0b4b4!important;color:#000/.test(html), 'chiffres noirs sur rouge');
assert(/plan-year-sep\{border-right:3px solid/.test(html.replace(/\s+/g,' '))
  || /\.plan-table th\.plan-year-sep,\.plan-table td\.plan-year-sep\{border-right:3px solid/.test(html),
  'séparateur années 3px (CB-49)');
assert(html.indexOf('function buildPlanExcelPayload') >= 0, 'buildPlanExcelPayload');
assert(html.indexOf("addGroup(years[yi], ['DAF','HORS'])") >= 0 || html.indexOf("addGroup(years[yi], ['DAF','HORS'])") >= 0
  || /addGroup\([^,]+,\s*\['DAF',\s*'HORS'\]\)/.test(html), 'export groupes DAF/HORS');
assert(/#screen-plan \.plan-hdr-actions\{[^}]*flex-wrap:wrap/.test(html.replace(/\s+/g, ' '))
  || /plan-hdr-actions\{display:flex;align-items:center;gap:4px;flex-wrap:wrap/.test(html),
  'barre PLAN : flex-wrap wrap');
assert(/plan-hdr-title-row\{[^}]*padding-right:max\(14px, min\(220px, 56vw\)\)/.test(html.replace(/\s+/g, ' '))
  || html.indexOf('padding-right:max(14px, min(220px, 56vw))') >= 0
    && html.indexOf('#screen-plan .plan-hdr-title-row') >= 0,
  'réserve 56vw sur le titre PLAN, pas sur toute la barre');
assert(html.indexOf('vendor/exceljs.min.js') >= 0, 'script ExcelJS local');
assert(html.indexOf('buildPlanExcelJsWorkbook') >= 0 && html.indexOf('mergeCells') >= 0, 'export ExcelJS fusions');
assert(html.indexOf('function countCell') >= 0 && /countCell\(nDaf\)/.test(html), 'zéros immat → vide Excel');
assert(/label=n\?\(meta&&\(meta\.soft\|\|meta\.tot\)/.test(html.replace(/\s+/g,' '))
  || /label=n\?\(meta&&\(meta\.soft\|\|meta\.tot\)\?'<strong>'/.test(html),
  'zéros immat → vide écran (numTd)');
assert(fs.existsSync(path.join(root, 'vendor/exceljs.min.js')), 'vendor/exceljs.min.js présent');
assert(sw.indexOf('vendor/exceljs.min.js') >= 0, 'SW cache exceljs');

console.log('OK plan-tendance-guard');
