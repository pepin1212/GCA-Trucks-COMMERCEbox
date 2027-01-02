/**
 * Garde — PLAN : bouton Colonnes, mémoire locale, CLIENT toujours visible.
 * node v2/tests/plan-colonnes-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var root = path.join(__dirname, '..');
var repo = path.join(root, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
var man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
var BUILD = '2027-01-02-v2-plan-note-logo-016';
var CACHE = 'daf-commercebox-v2-plan-note-logo-2027-01-02-016';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf('id="plan-hide-cols"') >= 0, 'bouton Colonnes');
assert(html.indexOf('id="plan-hide-pop"') >= 0, 'liste Colonnes');
assert(html.indexOf('hiddenCols:hiddenColsList()') >= 0, 'colonnes masquées dans la vue PLAN');
assert(html.indexOf('tendance:!!UI.tendance') >= 0, 'TENDANCE dans la vue PLAN');
assert(html.indexOf('scrollTop:top') >= 0, 'défilement dans la vue PLAN');
assert(html.indexOf('function flushPlanWorkView') >= 0, 'dernier état gardé en quittant PLAN');
assert(html.indexOf("if(!id || id==='client')return false;") >= 0, 'CLIENT non masquable');
assert(html.indexOf('CLIENT reste visible') >= 0, 'aide CLIENT');
assert(html.indexOf('Cochez une colonne pour la masquer') >= 0, 'aide cases');
assert(html.indexOf('planViewSnapshot') >= 0, 'workViews PLAN toujours là');
assert(html.indexOf('keepListTop') >= 0, 'liste Colonnes garde sa position');
assert(html.indexOf("listNow.scrollTop=keepListTop") >= 0, 'position de la liste Colonnes remise');
assert(html.indexOf('renderPlanVentes({keepScroll:true})') >= 0, 'défilement du tableau PLAN encore gardé');

var hh = (html.match(/function headHtml\(\)\{[\s\S]*?\n  function /g) || []).filter(function (b) { return b.indexOf('TRACT. 4-6') >= 0; })[0];
assert(hh, 'headHtml PLAN');
assert(hh.indexOf("colBtn('visit'") > hh.indexOf("colBtn('po','PORT. 5-7')"), 'VISITES après PORT');
assert(hh.indexOf("colBtn('prj'") > hh.indexOf("colBtn('visit'"), 'PRJ après VISITES');
assert(hh.indexOf("colBtn('objectif'") > hh.indexOf("colBtn('prj'"), 'OBJECTIF après PRJ');
assert(html.indexOf("items.push({id:'visit',label:'VISITES'") < html.indexOf("items.push({id:'prj',label:'PRJ'"), 'liste Colonnes VISITES avant PRJ');
assert(html.indexOf("items.push({id:'note',label:'NOTE'") < html.indexOf("items.push({id:'canton',label:'CANTON'"), 'liste Colonnes NOTE avant CANTON');
assert(html.indexOf("colBtn('note','NOTE')") < html.indexOf("colBtn('canton','CANTON')"), 'NOTE avant CANTON dans le tableau');
assert(html.indexOf('window.v2OpenClientNoteShortcut') >= 0, 'raccourci note fiche');
assert(html.indexOf('plan-note-logo') >= 0 && html.indexOf('>📝</span>') >= 0, 'logo note Affaires');
assert(html.indexOf("plan-note-btn'+(has?' has':'')") >= 0, 'logo PLAN jaune si note remplie');
assert(html.indexOf("aff-proj-notes'+(String(d.notes||'').trim()?' has-note':'')") >= 0, 'logo AFFAIRES jaune si note remplie');
assert(html.indexOf('Écrire') < 0 || html.indexOf(">'Écrire'") < 0, 'plus de bouton Écrire sur PLAN');
assert(html.indexOf('settings.cbNotes') >= 0 || html.indexOf('st.cbNotes') >= 0, 'notes fiche déjà dans le coffre');
assert(html.indexOf("items.push({id:'prj',label:'PRJ'") < html.indexOf("items.push({id:'objectif',label:'OBJECTIF'"), 'liste Colonnes PRJ avant OBJECTIF');
assert(html.indexOf("addLeaf('VISITES');") >= 0
  && html.indexOf("addLeaf('VISITES');") < html.indexOf("addLeaf('Projet');")
  && html.indexOf("addLeaf('Projet');") < html.indexOf("addLeaf('OBJECTIF');"),
  'export VISITES puis Projet puis OBJECTIF');

assert(v1.indexOf('plan-hide-cols') < 0, 'V1 sans bouton Colonnes PLAN');
assert(v1.indexOf('daf_v2_plan_hidden_cols') < 0, 'V1 sans mémoire colonnes');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');

console.log('plan-colonnes-guard OK');
