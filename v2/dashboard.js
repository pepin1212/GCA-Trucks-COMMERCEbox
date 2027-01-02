/* Tableau de bord V2 — lecture seule. Aucune écriture de données. */
(function(){
  'use strict';

  var GOAL = 60;
  var WEEK_GOAL = 10;
  var MONTH_GOAL = 40;
  var MONTHS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];

  function arr(v){ return Array.isArray(v) ? v : []; }
  function esc(v){
    return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function nowParts(d){
    d = d || new Date();
    return { y: d.getFullYear(), m: d.getMonth() + 1, day: d.getDate() };
  }
  function ymOf(y, m){ return y + '-' + (m < 10 ? '0' : '') + m; }
  function isoDay(v){
    var s = String(v || '').trim();
    var m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    if (!s) return '';
    var d = new Date(s);
    if (isNaN(d)) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function localDay(v){
    var s = String(v || '').trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var d = new Date(s);
    if (isNaN(d)) return isoDay(s);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function normResult(v){
    var s = String(v == null ? '' : v).trim().toUpperCase().replace(/É/g, 'E').replace(/\s+/g, '_');
    if (s === 'REPORTE' || s === 'REPORTÉ') return 'FUTUR';
    return s;
  }
  function lineQty(l){
    var q = parseInt(l && (l.qty != null ? l.qty : (l.quantity != null ? l.quantity : l.plannedQty)), 10);
    return isNaN(q) || q < 0 ? 0 : q;
  }
  function deals(){
    try { if (typeof getHotDeals === 'function') return arr(getHotDeals()); } catch (e) {}
    try { return arr(DB.get('hotDeals')); } catch (e2) { return []; }
  }
  function projects(){
    try { return arr(DB.getProjects()); } catch (e) { return []; }
  }
  function deliveries(){
    try { if (typeof getDeliveries === 'function') return arr(getDeliveries()); } catch (e) {}
    try { return arr(DB.get('deliveries')); } catch (e2) { return []; }
  }
  function activity(){
    try { return arr(JSON.parse(localStorage.getItem('daf_v2_activity') || '[]')); } catch (e) { return []; }
  }
  function settings(){
    try { if (typeof getAppSettings === 'function') return getAppSettings() || {}; } catch (e) {}
    try { return DB.getSettings() || {}; } catch (e2) { return {}; }
  }
  function isArchived(d){
    return !!(d && (d.archived === true || d.archived === 'true' || d.archived === 1));
  }
  function projectById(pid){
    pid = String(pid || '');
    if (!pid) return null;
    return projects().find(function(p){ return String(p.id || p.projectId || '') === pid; }) || null;
  }
  function isVisitedStatus(v){
    var n = String(v || '').trim();
    if (typeof normalizeEtatProspection === 'function') n = normalizeEtatProspection(n);
    return n === 'Prospecté';
  }
  function isAVisiterStatus(v){
    if (typeof visitStatusMeta === 'function') return visitStatusMeta(v).key === 'a_visiter';
    var n = String(v || '').trim();
    if (typeof normalizeEtatProspection === 'function') n = normalizeEtatProspection(n);
    return n === 'À prospecter';
  }
  function visitLabelPassed(status, description){
    var st = String(status || '').trim();
    var desc = String(description || '');
    if (st === 'Prospecté' || st === 'Visité' || st === 'VISITE') return true;
    if (/statut visite\s*:\s*(visité|prospecté)/i.test(desc)) return true;
    return false;
  }

  function mondayOf(d){
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var wd = x.getDay();
    var back = wd === 0 ? 6 : wd - 1;
    x.setDate(x.getDate() - back);
    return x;
  }
  function dayStr(d){
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function planIncludedRows(year){
    var st = settings();
    var pv = st.planVentes || {};
    var yd = (pv.years && (pv.years[String(year)] || pv.years[year])) || {};
    var saved = yd.rows || {};
    function includedOk(key){
      var row = saved[key];
      if (!row) return false;
      var v = row.included;
      if (typeof normalizeIncl === 'function') return normalizeIncl(v) === 'ok';
      return v === true || v === 1 || v === '1' || v === 'ok' || v === 'yes' || v === 'included' || v === 'oui';
    }
    var grouped = {};
    var out = [];
    var groups = [];
    try { if (typeof getAllGroups === 'function') groups = getAllGroups() || []; } catch (eG) { groups = []; }
    groups.forEach(function(g){
      if (!g) return;
      var sites = [];
      try { sites = (typeof _groupSites === 'function' ? _groupSites(g) : []) || []; } catch (eS) { sites = []; }
      if (!sites.length) return;
      sites.forEach(function(c){
        var sk = (c && (c._siteKey || (typeof makeSiteKey === 'function' ? makeSiteKey(c) : ''))) || '';
        if (sk) grouped[sk] = true;
      });
      var key = 'G:' + g.id;
      if (!includedOk(key)) return;
      var principal = null;
      sites.forEach(function(c){
        var sk = c._siteKey || (typeof makeSiteKey === 'function' ? makeSiteKey(c) : '');
        if (!principal && typeof groupSiteIsPrincipal === 'function' && groupSiteIsPrincipal(g.id, sk)) principal = c;
      });
      if (!principal) principal = sites[0];
      var skp = principal ? (principal._siteKey || makeSiteKey(principal)) : '';
      var visit = '';
      try { visit = typeof getSiteEtatProspection === 'function' ? getSiteEtatProspection(skp, principal) : (principal && principal.etatProspection) || ''; } catch (eV) {}
      var nom = '';
      try { nom = typeof getGroupDisplayName === 'function' ? getGroupDisplayName(g) : (g.name || ''); } catch (eN) { nom = g.name || ''; }
      out.push({
        key: key,
        nom: nom || (principal && principal.nom) || 'Groupe',
        ville: (principal && principal.ville) || '',
        visit: visit,
        siteKey: skp,
        siteKeys: (g.siteKeys || []).slice(),
        tva: (principal && principal.tva) || g.tva || '',
        principal: principal
      });
    });
    var clients = [];
    try { clients = arr(DB.getClients()); } catch (eC) { clients = []; }
    clients.forEach(function(c){
      if (!c) return;
      var sk = c._siteKey || (typeof makeSiteKey === 'function' ? makeSiteKey(c) : '');
      if (!sk || grouped[sk]) return;
      var key = 'S:' + sk;
      if (!includedOk(key)) return;
      var visit = '';
      try { visit = typeof getSiteEtatProspection === 'function' ? getSiteEtatProspection(sk, c) : (c.etatProspection || ''); } catch (eV2) {}
      out.push({ key: key, nom: c.nom || 'Client', ville: c.ville || '', visit: visit, siteKey: sk, siteKeys: [sk], tva: c.tva || '', principal: c });
    });
    return out;
  }

  function planHasProjet(row){
    var keys = (row && row.siteKeys) || [];
    for (var i = 0; i < keys.length; i++) {
      var sk = keys[i];
      var c = null;
      try { c = (typeof IDX !== 'undefined' && IDX.cBySite) ? IDX.cBySite[sk] : null; } catch (eC) { c = null; }
      if (!c) c = row.principal || {};
      try {
        if (typeof hasOpenProject === 'function' && hasOpenProject(c.tva || row.tva, sk)) return true;
      } catch (eP) {}
    }
    return false;
  }

  function planYearActions(year){
    var st = settings();
    var pv = st.planVentes || {};
    var yd = (pv.years && (pv.years[String(year)] || pv.years[year])) || {};
    return { actions: Array.isArray(yd.actions) ? yd.actions : [], rows: yd.rows || {} };
  }

  function actionIdByLabel(actions, label){
    var want = String(label || '').trim().toUpperCase();
    for (var i = 0; i < actions.length; i++) {
      var lab = String((actions[i] && actions[i].label) || '').trim().toUpperCase();
      if (lab === want) return actions[i].id;
    }
    return '';
  }

  function countActionX(rows, saved, actionId){
    if (!actionId) return null;
    var n = 0;
    rows.forEach(function(r){
      var st = ((saved[r.key] || {}).actions || {})[actionId] || '';
      if (st === 'X') n += 1;
    });
    return n;
  }

  function compute(at){
    var now = at || new Date();
    var p = nowParts(now);
    var year = p.y;
    var month = p.m;
    var monthKey = ymOf(year, month);
    var monthsLeft = 12 - month + 1;

    var orders = 0;
    var enc = { total: 0, PROPO_A_FAIRE: 0, CLIENT_A_RELANCER: 0, EN_ATTENTE_ELEMENTS: 0 };
    var futMonth = 0, futLate = 0;
    var ids = {
      encours: [],
      faire: [],
      relancer: [],
      attente: [],
      futurMois: [],
      futurRetard: []
    };

    deals().forEach(function(d){
      if (!d || isArchived(d)) return;
      var id = String(d.id || '');
      var hasEnc = false, hasFaire = false, hasRel = false, hasAtt = false, hasFutM = false, hasFutL = false;
      arr(d.lines).forEach(function(l){
        if (!l) return;
        var r = normResult(l.result);
        var q = lineQty(l);
        if (r === 'GAGNE') {
          var od = isoDay(l.orderDate);
          if (od && od.slice(0, 4) === String(year)) orders += q;
        }
        if (r === 'EN_COURS') {
          enc.total += q;
          hasEnc = true;
          if (d.suiviStatus === 'PROPO_A_FAIRE') { enc.PROPO_A_FAIRE += q; hasFaire = true; }
          else if (d.suiviStatus === 'CLIENT_A_RELANCER') { enc.CLIENT_A_RELANCER += q; hasRel = true; }
          else if (d.suiviStatus === 'EN_ATTENTE_ELEMENTS') { enc.EN_ATTENTE_ELEMENTS += q; hasAtt = true; }
        }
        if (r === 'FUTUR') {
          var proj = projectById(d.projectId);
          var dt = isoDay(proj && (proj.date || proj.mois));
          var mk = dt ? dt.slice(0, 7) : '';
          if (mk && mk < monthKey) { futLate += q; hasFutL = true; }
          else if (mk === monthKey) { futMonth += q; hasFutM = true; }
        }
      });
      if (hasEnc && id) ids.encours.push(id);
      if (hasFaire && id) ids.faire.push(id);
      if (hasRel && id) ids.relancer.push(id);
      if (hasAtt && id) ids.attente.push(id);
      if (hasFutM && id) ids.futurMois.push(id);
      if (hasFutL && id) ids.futurRetard.push(id);
    });

    var liv = 0;
    deliveries().forEach(function(row){
      if (!row) return;
      var q = parseInt(row.qty, 10);
      if (isNaN(q) || q < 1) q = 1;
      var units = Array.isArray(row.units) ? row.units : [];
      for (var i = 0; i < q; i++) {
        var u = units[i] && typeof units[i] === 'object' ? units[i] : null;
        var dt = isoDay((u && u.deliveryDate) || row.deliveryDate);
        if (dt && dt.slice(0, 7) === monthKey) liv += 1;
      }
    });

    var weekStart = mondayOf(now);
    var weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
    var weekA = dayStr(weekStart);
    var weekB = dayStr(weekEnd);
    var weekSites = {};
    var monthSites = {};
    function rememberVisit(map, sk, day, nom){
      var prev = map[sk];
      if (!prev || day < prev.date) map[sk] = { key: sk, date: day, nom: nom || (prev && prev.nom) || '' };
      else if (!prev.nom && nom) prev.nom = nom;
    }
    function visitName(sk, fallback){
      if (fallback) return fallback;
      try {
        var c = (typeof IDX !== 'undefined' && IDX.cBySite) ? IDX.cBySite[sk] : null;
        if (c && c.nom) return c.nom;
      } catch (eN) {}
      return 'Client';
    }
    activity().forEach(function(e){
      if (!e) return;
      if (e.type !== 'PROSPECTION' && e.type !== 'SIMPLE_VISITE') return;
      if (!visitLabelPassed(e.status, e.description)) return;
      var day = localDay(e.date);
      if (!day) return;
      var sk = String(e.siteKey || e.tva || '');
      if (!sk) return;
      var nom = visitName(sk, String(e.clientNom || '').trim());
      if (day >= weekA && day <= weekB) rememberVisit(weekSites, sk, day, nom);
      if (day.slice(0, 7) === monthKey) rememberVisit(monthSites, sk, day, nom);
    });
    function visitRows(map){
      return Object.keys(map).map(function(k){ return map[k]; }).sort(function(a, b){
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return String(a.nom || '').localeCompare(String(b.nom || ''), 'fr', { sensitivity: 'base' });
      });
    }

    var planRows = planIncludedRows(year);
    var prj = 0;
    planRows.forEach(function(r){ if (planHasProjet(r)) prj += 1; });
    var planActs = planYearActions(year);
    var idDemo = actionIdByLabel(planActs.actions, 'DEMO TRACTEUR') || 'demo_tracteur';
    var idElec = actionIdByLabel(planActs.actions, 'ÉLECTRIQUE') || 'electrique';
    var idDaf = actionIdByLabel(planActs.actions, 'VISITE DAF France') || 'visite_daf_france';
    var idGca = actionIdByLabel(planActs.actions, 'VISITE DIRECTION GCA');
    var actDemo = countActionX(planRows, planActs.rows, idDemo);
    var actElec = countActionX(planRows, planActs.rows, idElec);
    var actDaf = countActionX(planRows, planActs.rows, idDaf);
    var actGca = countActionX(planRows, planActs.rows, idGca);
    var visited = 0;
    var aVisiter = 0;
    var remaining = [];
    planRows.forEach(function(r){
      if (isVisitedStatus(r.visit)) visited += 1;
      if (isAVisiterStatus(r.visit)) aVisiter += 1;
      else remaining.push(r);
    });

    var resteCmd = Math.max(0, GOAL - orders);
    var avg = monthsLeft > 0 ? Math.round((resteCmd / monthsLeft) * 10) / 10 : 0;
    var pct = GOAL > 0 ? Math.round((orders / GOAL) * 1000) / 10 : 0;

    return {
      year: year,
      month: month,
      monthLabel: MONTHS[month - 1],
      orders: orders,
      goal: GOAL,
      pct: pct,
      resteCmd: resteCmd,
      avg: avg,
      monthsLeft: monthsLeft,
      enc: enc,
      futMonth: futMonth,
      futLate: futLate,
      liv: liv,
      week: Object.keys(weekSites).length,
      monthVisits: Object.keys(monthSites).length,
      weekRows: visitRows(weekSites),
      monthRows: visitRows(monthSites),
      plan: planRows.length,
      prj: prj,
      actDemo: actDemo,
      actElec: actElec,
      actDaf: actDaf,
      actGca: actGca,
      actIds: { demo: idDemo, elec: idElec, daf: idDaf, gca: idGca },
      visited: visited,
      aVisiter: aVisiter,
      remaining: remaining.length,
      remainingRows: remaining,
      ids: ids
    };
  }

  function bar(pct, cls){
    var w = Math.max(0, Math.min(100, pct));
    return '<div class="dash-bar ' + (cls || '') + '"><div class="dash-bar-fill" style="width:' + w + '%"></div></div>';
  }
  function invBar(remaining, plan){
    var pct = plan > 0 ? Math.round((remaining / plan) * 1000) / 10 : 0;
    return '<div class="dash-bar dash-bar-inv"><div class="dash-bar-fill" style="width:' + pct + '%"></div></div>';
  }
  function tap(id, value, label, extra){
    return '<button type="button" class="dash-tap' + (extra ? ' ' + extra : '') + '" data-dash="' + id + '">'
      + '<span class="dash-num">' + esc(value) + '</span>'
      + '<span class="dash-lbl">' + esc(label) + '</span></button>';
  }

  function renderDashboard(){
    var root = document.getElementById('dashboard-content');
    if (!root) return;
    var s = compute();
    window.__dashStats = s;
    var html = '';
    html += '<section class="card dash-card"><div class="card-title">Mes livraisons du mois</div>';
    html += tap('livraisons', s.liv, 'Camions en ' + s.monthLabel, 'dash-tap-wide');
    html += '</section>';

    html += '<section class="card dash-card"><div class="card-title">Mon cap · ' + s.year + '</div>';
    html += '<div class="dash-hero">' + s.orders + ' / ' + s.goal + ' commandes</div>';
    html += '<div class="dash-pct">' + String(s.pct).replace('.', ',') + ' %</div>';
    html += bar(s.pct, 'dash-bar-cap');
    html += '</section>';

    html += '<section class="card dash-card"><div class="card-title">Mes affaires</div>';
    html += '<div class="dash-sub">En cours</div>';
    html += tap('encours', s.enc.total, 'En cours', 'dash-tap-wide');
    html += '<div class="dash-three">';
    html += tap('faire', s.enc.PROPO_A_FAIRE, 'À faire');
    html += tap('relancer', s.enc.CLIENT_A_RELANCER, 'À relancer');
    html += tap('attente', s.enc.EN_ATTENTE_ELEMENTS, 'En attente', 'dash-tap-small');
    html += '</div>';
    html += '<div class="dash-sub">Futures à traiter</div>';
    html += '<div class="dash-two-tap">';
    html += tap('futur-mois', s.futMonth, 'En ' + s.monthLabel);
    html += tap('futur-retard', s.futLate, 'En retard', 'dash-tap-late');
    html += '</div></section>';

    html += '<section class="card dash-card"><div class="card-title">Mes actions</div>';
    html += '<button type="button" class="dash-static dash-action-btn" data-plan-filter="prj"><span class="dash-num">' + s.prj + ' / ' + s.plan + '</span><span class="dash-lbl">PRJ renseigné / inclus</span></button>';
    html += '<button type="button" class="dash-action-line dash-action-btn" data-plan-filter="demo"><span>Démos tracteur restantes</span><strong>' + (s.actDemo == null ? '—' : s.actDemo) + '</strong></button>';
    html += '<button type="button" class="dash-action-line dash-action-btn" data-plan-filter="elec"><span>Électriques restants</span><strong>' + (s.actElec == null ? '—' : s.actElec) + '</strong></button>';
    html += '<button type="button" class="dash-action-line dash-action-btn" data-plan-filter="daf"><span>Visites DAF France restantes</span><strong>' + (s.actDaf == null ? '—' : s.actDaf) + '</strong></button>';
    html += '<button type="button" class="dash-action-line dash-action-btn" data-plan-filter="gca"><span>Visites direction GCA restantes</span><strong>' + (s.actGca == null ? '—' : s.actGca) + '</strong></button>';
    html += '</section>';

    html += '<section class="card dash-card"><div class="card-title">Ma tournée</div>';
    html += '<div class="dash-sub">Cette semaine</div>';
    html += '<div class="dash-hero-sm">' + s.week + ' / ' + WEEK_GOAL + '</div>';
    html += bar(WEEK_GOAL ? (s.week / WEEK_GOAL) * 100 : 0, 'dash-bar-week');
    html += '<div class="dash-sub">Ce mois</div>';
    html += '<div class="dash-hero-sm">' + s.monthVisits + ' / ' + MONTH_GOAL + '</div>';
    html += bar(MONTH_GOAL ? (s.monthVisits / MONTH_GOAL) * 100 : 0, 'dash-bar-month');
    html += '<div class="dash-sub">Restant à visiter</div>';
    html += invBar(s.remaining, s.plan);
    html += '<div class="dash-plan-line"><span>' + s.visited + ' visités</span><span>' + s.plan + ' au plan</span></div>';
    html += '<div class="dash-static dash-tap-wide" aria-disabled="true"><span class="dash-num">' + s.remaining + ' / ' + s.plan + '</span><span class="dash-lbl">Clients qui ne sont pas À visiter</span></div>';
    html += '<div class="dash-two-tap">';
    html += '<button type="button" class="dash-tap" data-dash-list="semaine"><span class="dash-lbl">Voir la semaine</span></button>';
    html += '<button type="button" class="dash-tap" data-dash-list="mois"><span class="dash-lbl">Voir le mois</span></button>';
    html += '</div>';
    html += '<div id="dash-visit-semaine" class="dash-remain" hidden></div>';
    html += '<div id="dash-visit-mois" class="dash-remain" hidden></div>';
    html += '</section>';

    root.innerHTML = html;
    root.querySelectorAll('[data-dash]').forEach(function(btn){
      btn.onclick = function(){ onDashClick(btn.getAttribute('data-dash'), s); };
    });
    root.querySelectorAll('[data-dash-list]').forEach(function(btn){
      btn.onclick = function(){ toggleVisitList(btn.getAttribute('data-dash-list'), s); };
    });
    root.querySelectorAll('[data-plan-filter]').forEach(function(btn){
      btn.onclick = function(){ openPlanActionFilter(btn.getAttribute('data-plan-filter'), s); };
    });
  }

  function openPlanActionFilter(kind, s){
    s = s || compute();
    var col = '';
    var vals = [];
    if (kind === 'prj') { col = 'prj'; vals = ['prj']; }
    else if (kind === 'demo' && s.actIds && s.actIds.demo) { col = 'act_' + s.actIds.demo; vals = ['X']; }
    else if (kind === 'elec' && s.actIds && s.actIds.elec) { col = 'act_' + s.actIds.elec; vals = ['X']; }
    else if (kind === 'daf' && s.actIds && s.actIds.daf) { col = 'act_' + s.actIds.daf; vals = ['X']; }
    else if (kind === 'gca' && s.actIds && s.actIds.gca) { col = 'act_' + s.actIds.gca; vals = ['X']; }
    if (!col) return;
    if (typeof window.planOpenDashFilter === 'function') window.planOpenDashFilter(col, vals);
  }

  function fmtVisitDay(day){
    var m = String(day || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : String(day || '');
  }
  function toggleVisitList(which, s){
    s = s || compute();
    var id = which === 'mois' ? 'dash-visit-mois' : 'dash-visit-semaine';
    var other = which === 'mois' ? 'dash-visit-semaine' : 'dash-visit-mois';
    var box = document.getElementById(id);
    var boxOther = document.getElementById(other);
    if (!box) return;
    if (boxOther) { boxOther.hidden = true; boxOther.innerHTML = ''; }
    if (!box.hidden) { box.hidden = true; box.innerHTML = ''; return; }
    var rows = which === 'mois' ? (s.monthRows || []) : (s.weekRows || []);
    var title = which === 'mois' ? 'Visites comptées ce mois' : 'Visites comptées cette semaine';
    var html = '<div class="dash-sub">' + title + ' · ' + rows.length + '</div>';
    if (!rows.length) html += '<div class="dash-lbl">Aucune visite comptée.</div>';
    rows.forEach(function(r){
      html += '<div class="dash-remain-row" data-visit-row="1"><strong>' + esc(r.nom || 'Client') + '</strong><span>' + esc(fmtVisitDay(r.date)) + '</span></div>';
    });
    box.innerHTML = html;
    box.hidden = false;
    try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
  }

  function openAffaires(filter, ids){
    window.affairesDashIds = (ids || []).slice();
    window.affairesDashKeep = true;
    window.affairesFilter = filter || 'ALL';
    window.affairesSearch = '';
    window.affaireSingleId = null;
    window.affaireHighlightId = null;
    var searchInp = document.getElementById('affaires-search-sticky') || document.getElementById('affaires-search');
    if (searchInp) searchInp.value = '';
    if (typeof showScreen === 'function') showScreen('affaires');
  }

  function onDashClick(kind, s){
    s = s || compute();
    if (kind === 'encours') return openAffaires('EN_COURS', s.ids.encours);
    if (kind === 'faire') return openAffaires('PROPO_A_FAIRE', s.ids.faire);
    if (kind === 'relancer') return openAffaires('CLIENT_A_RELANCER', s.ids.relancer);
    if (kind === 'attente') return openAffaires('EN_ATTENTE_ELEMENTS', s.ids.attente);
    if (kind === 'futur-mois') return openAffaires('FUTUR', s.ids.futurMois);
    if (kind === 'futur-retard') return openAffaires('FUTUR', s.ids.futurRetard);
    if (kind === 'livraisons') {
      window.commFilterFinal = 'dashLivMonth';
      window.commDashLivMonth = true;
      window.commSearchFinal = '';
      var cq = document.getElementById('comm-search-sticky');
      if (cq) cq.value = '';
      if (typeof showScreen === 'function') showScreen('livraisons');
      setTimeout(function(){
        var cont = document.getElementById('livraisons-content');
        if (!cont) return;
        if (!document.getElementById('dash-liv-banner')) {
          var ban = document.createElement('div');
          ban.id = 'dash-liv-banner';
          ban.className = 'dash-banner';
          var lab = (compute().monthLabel || '');
          ban.textContent = 'Livraisons de ' + lab + ' · filtre du tableau de bord';
          cont.insertBefore(ban, cont.firstChild);
        }
        document.querySelectorAll('.comm-final-month').forEach(function(h){
          var k = h.getAttribute('data-k');
          window.commOpenStateFinal = window.commOpenStateFinal || {};
          if (k) window.commOpenStateFinal[k] = true;
        });
        if (typeof renderCommissions === 'function') renderCommissions();
        var cont2 = document.getElementById('livraisons-content');
        if (cont2 && !document.getElementById('dash-liv-banner')) {
          var ban2 = document.createElement('div');
          ban2.id = 'dash-liv-banner';
          ban2.className = 'dash-banner';
          ban2.textContent = 'Livraisons de ' + (compute().monthLabel || '') + ' · filtre du tableau de bord';
          cont2.insertBefore(ban2, cont2.firstChild);
        }
      }, 60);
      return;
    }
  }

  window.computeDashboardStats = compute;
  window.renderDashboard = renderDashboard;

  function clearDashFiltersIfLeaving(name){
    if (name !== 'affaires') {
      if (!window.affairesDashKeep) window.affairesDashIds = null;
    }
    if (name !== 'livraisons') window.commDashLivMonth = false;
  }

  function hook(){
    var prevShow = window.showScreen;
    if (typeof prevShow === 'function' && !prevShow._dashHook) {
      window.showScreen = function(name){
        if (name === 'dashboard' || name === 'accueil') name = 'dashboard';
        if (name === 'affaires' && !window.affairesDashKeep) window.affairesDashIds = null;
        if (name === 'livraisons' && !window.commDashLivMonth) {
          if (window.commFilterFinal === 'dashLivMonth') window.commFilterFinal = 'all';
        }
        if (name !== 'livraisons') window.commDashLivMonth = false;
        var r = prevShow.call(this, name);
        if (name === 'dashboard') {
          try { renderDashboard(); } catch (e) { console.error(e); }
        }
        if (name === 'affaires') window.affairesDashKeep = false;
        return r;
      };
      window.showScreen._dashHook = true;
    }
    var prevRS = window.renderScreen;
    if (typeof prevRS === 'function' && !prevRS._dashHook) {
      window.renderScreen = function(name){
        if (name === 'dashboard' || name === 'accueil' || name === 'home') {
          renderDashboard();
          return;
        }
        return prevRS.apply(this, arguments);
      };
      window.renderScreen._dashHook = true;
    }
    if (!window._dashKpiClear) {
      window._dashKpiClear = true;
      document.addEventListener('click', function(e){
        var kpi = e.target && e.target.closest && e.target.closest('.aff-kpi');
        if (!kpi) return;
        window.affairesDashIds = null;
        window.affairesDashKeep = false;
      }, true);
    }
    var prevRA = window.renderAffaires;
    if (typeof prevRA === 'function' && !prevRA._dashHook) {
      window.renderAffaires = function(){
        var r = prevRA.apply(this, arguments);
        try {
          var ids = window.affairesDashIds;
          if (Array.isArray(ids)) {
            var set = {};
            ids.forEach(function(id){ set[String(id)] = 1; });
            document.querySelectorAll('#affaires-content [data-deal-id]').forEach(function(el){
              if (!set[String(el.getAttribute('data-deal-id') || '')]) el.style.display = 'none';
            });
            var table = document.getElementById('affaires-projets-table');
            if (table) {
              table.querySelectorAll('tbody tr').forEach(function(tr){
                var id = tr.getAttribute('data-deal-row') || tr.getAttribute('data-deal-id') || '';
                if (id && !set[String(id)]) tr.style.display = 'none';
              });
            }
            var cont = document.getElementById('affaires-content');
            if (cont && !document.getElementById('dash-aff-banner')) {
              var ban = document.createElement('div');
              ban.id = 'dash-aff-banner';
              ban.className = 'dash-banner';
              ban.innerHTML = 'Filtre du tableau de bord · <button type="button" class="btn btn-ghost btn-sm" id="dash-aff-clear">Tout afficher</button>';
              cont.insertBefore(ban, cont.firstChild);
              var clr = document.getElementById('dash-aff-clear');
              if (clr) clr.onclick = function(){
                window.affairesDashIds = null;
                window.affairesFilter = 'ALL';
                if (typeof renderAffaires === 'function') renderAffaires();
              };
            }
          } else {
            var old = document.getElementById('dash-aff-banner');
            if (old) old.remove();
          }
        } catch (eF) {}
        return r;
      };
      window.renderAffaires._dashHook = true;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ setTimeout(hook, 0); });
  else setTimeout(hook, 0);
  setTimeout(hook, 400);
  setTimeout(hook, 1200);
})();
