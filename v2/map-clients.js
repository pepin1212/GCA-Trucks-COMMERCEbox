/*! COMMERCEbox V2 — Page MAP clients (proximité terrain)
 * Fond : Leaflet + OSM. Géocodage BAN (+ Nominatim). Cache settings.geoCache.
 * Ajustements Alain : WAZE seul, recherche nom/SIRET/adresse recentre + proximité
 * depuis le point trouvé, listes dépliantes, pastille adresses complémentaires.
 */
(function () {
  'use strict';

  var MAP_STATE = {
    radiusKm: 10,
    /** 'within' = ≤ radiusKm ; 'hors_13' = hors département Bouches-du-Rhône (13) */
    radiusMode: 'within',
    /** Compteur session : clients exclus du mode Hors 13 faute de localisation. */
    hors13Unlocalized: 0,
    searchQ: '',
    // profil / vendeur / planMask : retirés (Alain) — remplacés par multi GF + Plan bleu
    profil: '',
    vendeur: '',
    // Défaut prospection : actifs seulement (ex-masque liste INACTIFS OFF)
    actifs: 'actifs',
    planMask: 'neutral', // legacy ignoré
    // Projet tri-état global (#map-filter-projet) : hasProjetFilter (année/futur) + open
    projetMask: 'neutral',
    // Filtre visite cumulable: [] = tous ; sinon clés visite|a_visiter|ne_pas
    visitFilter: [],
    // Étendue carte: radius (défaut) | all — « canton » seulement via « Voir carte »
    mapExtent: 'radius',
    myCanton: null,
    /** Canton affiché sur la carte (bouton « Voir sur la carte ») ; null = myCanton GPS. */
    mapFocusCanton: null,
    /** Contour sélectionné : {kind:'ville'|'canton', key, label, approx?} */
    contourSel: null,
    contourLayer: null,
    contourMask: null,
    contourBusy: false,
    contourToken: 0,
    sheetTab: 'list', // onglet Proximité retiré
    sheetHeight: 'low', // low (défaut terrain) | mid | full
    mapExtentFiltersOpen: false,
    toursFiltersOpen: false,
    _distCacheGen: 0,
    _clientDistCache: null,
    _extentPassCache: null,
    _hors13Cache: null,
    _pinPassCache: null,
    _lastProxListAt: 0,
    follow: false,
    myLat: null,
    myLng: null,
    myAcc: null,
    geoMsg: '',
    // Point de recherche actif (proximité calculée depuis ici)
    searchActive: false,
    searchLat: null,
    searchLng: null,
    searchLabel: '',
    searchKind: '', // client | address | id
    map: null,
    cluster: null,
    markersByKey: {},
    markerSigByKey: {},
    meMarker: null,
    meCircle: null,
    searchMarker: null,
    watchId: null,
    leafletReady: false,
    leafletLoading: null,
    geocodeBusy: false,
    geocodeAbort: false,
    geocodeForceQueued: false,
    geocodeProgress: { done: 0, total: 0, fails: 0, startedAt: 0, lastTickAt: 0, samplesMs: [] },
    geocodeHideTimer: null,
    selectedKey: null,
    panelMeOpen: true,
    panelSearchOpen: true,
    bound: false,
    // Recentrage auto à l'ouverture MAP (une seule fois, annulé si l'utilisateur bouge)
    // Déjà géré (PR #66 / map-recenter-001) — ne pas dupliquer la logique d'armement.
    autoRecenterArmed: false,
    autoRecenterDone: false,
    userMovedMap: false,
    _programmaticView: false,
    /** Incrémente à chaque ensure pin — annule les retries obsolètes. */
    _pinEnsureToken: 0,
    _lastPinEnsure: null,
    /** Liste qualité volet : null | 'geo_fails' | 'orphan_immat' (bascule 2 clics, non persisté). */
    qualityListMode: null
  };

  var NOMINATIM_LAST = 0;
  var GEO_SAVE_TIMER = null;
  /** Session d’écriture géocode : évite JSON.stringify clients/settings à chaque adresse. */
  var GEO_WRITE = {
    clients: null,
    settings: null,
    clientsDirty: false,
    settingsDirty: false,
    lastUiAt: 0
  };
  var SOFT_REFRESH_TIMER = null;
  var SOFT_REFRESH_PENDING = null;

  function $(id) { return document.getElementById(id); }
  function isMapScreenActive() {
    try {
      if (typeof currentScreen !== 'undefined' && currentScreen !== 'map') return false;
    } catch (e) {}
    var screen = $('screen-map');
    if (screen && !screen.classList.contains('active')) return false;
    return true;
  }
  function esc(s) {
    if (typeof escH === 'function') return escH(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function toastSafe(m) {
    try { if (typeof toast === 'function') toast(m); } catch (e) {}
  }
  function isReadOnly() {
    try {
      if (typeof window.v2CloudIsReadOnly === 'function') return !!window.v2CloudIsReadOnly();
    } catch (e) {}
    return !navigator.onLine;
  }
  function getSettings() {
    try {
      if (typeof getAppSettings === 'function') return getAppSettings() || {};
      if (typeof DB !== 'undefined' && DB.getSettings) return DB.getSettings() || {};
    } catch (e) {}
    return {};
  }
  function persistSettings(st, skipCloud) {
    try {
      if (typeof DB !== 'undefined' && DB.saveSettings) DB.saveSettings(st);
      if (!skipCloud && typeof autoSave === 'function') autoSave();
    } catch (e) {}
  }
  function beginGeoWriteSession() {
    try {
      GEO_WRITE.clients = (DB && DB.getClients) ? (DB.getClients() || []) : [];
    } catch (e) { GEO_WRITE.clients = []; }
    try { GEO_WRITE.settings = getSettings(); } catch (e2) { GEO_WRITE.settings = {}; }
    // geoCache : mémoire v2GeoCache (IDB) en priorité ; settings.geoCache = repli
    if (typeof window.v2GeoCacheGet === 'function') {
      GEO_WRITE.geoCache = window.v2GeoCacheGet() || {};
    } else {
      if (!GEO_WRITE.settings.geoCache || typeof GEO_WRITE.settings.geoCache !== 'object') {
        GEO_WRITE.settings.geoCache = {};
      }
      GEO_WRITE.geoCache = GEO_WRITE.settings.geoCache;
    }
    GEO_WRITE.clientsDirty = false;
    GEO_WRITE.settingsDirty = false;
    GEO_WRITE.geoDirty = false;
  }
  function flushGeoPersist(withCloud) {
    if (isReadOnly()) return;
    try {
      if (GEO_WRITE.clientsDirty && GEO_WRITE.clients && typeof DB !== 'undefined' && DB.saveClients) {
        DB.saveClients(GEO_WRITE.clients);
        GEO_WRITE.clientsDirty = false;
      }
    } catch (e) {}
    try {
      if (GEO_WRITE.geoDirty && typeof window.v2GeoCacheFlush === 'function') {
        window.v2GeoCacheFlush();
        GEO_WRITE.geoDirty = false;
      }
    } catch (eG) {}
    try {
      if (GEO_WRITE.settingsDirty && GEO_WRITE.settings) {
        // withCloud=true → persistSettings déclenche aussi autoSave (debounce cloud inchangé)
        // Ne pas réinjecter un gros geoCache dans settings si IDB est actif
        if (typeof window.v2GeoCacheGet === 'function' && GEO_WRITE.settings.geoCache) {
          try { delete GEO_WRITE.settings.geoCache; } catch (eDel) {}
        }
        persistSettings(GEO_WRITE.settings, !withCloud);
        GEO_WRITE.settingsDirty = false;
      } else if (withCloud) {
        try { if (typeof autoSave === 'function') autoSave(); } catch (e2) {}
      }
    } catch (e3) {}
  }
  function scheduleGeoPersist() {
    if (isReadOnly()) return;
    clearTimeout(GEO_SAVE_TIMER);
    GEO_SAVE_TIMER = setTimeout(function () {
      if (isReadOnly()) return;
      flushGeoPersist(true);
    }, 900);
  }
  function endGeoWriteSession() {
    clearTimeout(GEO_SAVE_TIMER);
    GEO_SAVE_TIMER = null;
    flushGeoPersist(true);
  }

  /** Même format que la fiche client / adresses complémentaires. */
  function wazeUrlForAddress(addr) {
    return 'https://waze.com/ul?q=' + encodeURIComponent(addr || '') + '&navigate=yes';
  }
  function wazeUrlForPoint(p) {
    var addr = (p && (p.address || p.wazeAddress)) || '';
    if (!addr && p && p.geo && p.geo.lat != null) addr = p.geo.lat + ', ' + p.geo.lng;
    return wazeUrlForAddress(addr);
  }

  function getGeoCache() {
    if (typeof window.v2GeoCacheGet === 'function') {
      var gc = window.v2GeoCacheGet();
      return (gc && typeof gc === 'object') ? gc : {};
    }
    var st = getSettings();
    if (!st.geoCache || typeof st.geoCache !== 'object') st.geoCache = {};
    return st.geoCache;
  }
  function addrKeyFromParts(adresse, cp, ville) {
    return [adresse || '', cp || '', ville || ''].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function clientMainAddress(c) {
    return {
      line: [c.adresse, c.cp, c.ville].filter(Boolean).join(', '),
      adresse: c.adresse || '',
      cp: c.cp || '',
      ville: c.ville || ''
    };
  }
  function parseGpsText(text) {
    var m = String(text || '').trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return null;
    var lat = parseFloat(m[1]), lng = parseFloat(m[2]);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat: lat, lng: lng, score: 1, quality: 'gps' };
  }
  function haversineKm(lat1, lng1, lat2, lng2) {
    var R = 6371, toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad, dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function siteKeyOf(c) {
    if (!c) return '';
    return c._siteKey || (typeof makeSiteKey === 'function' ? makeSiteKey(c) : '') || '';
  }
  function extrasFor(sk) {
    try {
      if (typeof getExtraAddresses === 'function') return getExtraAddresses(sk) || [];
      var st = getSettings();
      return (st.extraAddresses && st.extraAddresses[sk]) || [];
    } catch (e) { return []; }
  }
  function hasExtraAddresses(sk) {
    return extrasFor(sk).length > 0;
  }
  function extraBadgeHtml(sk, extrasLen) {
    var n = extrasLen != null ? extrasLen : extrasFor(sk).length;
    if (!n) return '';
    return '<span class="map-extra-dot" title="Adresse(s) complémentaire(s)">+' + n + '</span>';
  }
  function statusOfClient(c) {
    var sk = siteKeyOf(c);
    var inactive = false;
    try {
      if (typeof isInactiveClientUnified === 'function') inactive = !!isInactiveClientUnified(c.tva, sk);
      else if (typeof isInactiveClient === 'function') inactive = !!isInactiveClient(c.tva, sk);
    } catch (e) {}
    if (inactive) return { key: 'inactif', label: 'Inactif', color: 'var(--text3)' };
    return { key: 'actif', label: 'Actif', color: 'var(--green)' };
  }

  /**
   * Hypothèse Alain: Visité / À visiter / Ne pas visiter =
   * l’état prospection déjà en V2 (getSiteEtatProspection / siteEtatProspection),
   * même mapping que IMMAT/Plan VISITES. Pas de 2ᵉ champ parallèle.
   */
  function visitOfClient(c, sk) {
    sk = sk || siteKeyOf(c);
    var raw = '';
    try {
      if (typeof getSiteEtatProspection === 'function') raw = getSiteEtatProspection(sk, c) || '';
      else if (typeof normalizeEtatProspection === 'function') {
        var st = getSettings();
        raw = normalizeEtatProspection((st.siteEtatProspection && st.siteEtatProspection[sk]) || (c && c.etatProspection) || '');
      } else raw = (c && c.etatProspection) || '';
    } catch (e) { raw = (c && c.etatProspection) || ''; }
    if (typeof visitStatusMeta === 'function') {
      var m = visitStatusMeta(raw);
      return { key: m.key || '', label: m.label || '—', color: m.color || 'var(--text3)', value: m.value || '', marker: m.marker || null, barred: !!m.barred };
    }
    if (typeof normalizeEtatProspection === 'function') {
      try { raw = normalizeEtatProspection(raw) || ''; } catch (e2) {}
    }
    if (raw === 'Prospecté') return { key: 'visite', label: 'Visité', color: 'var(--green)', value: 'Prospecté', marker: '#3ab87a', barred: false };
    if (raw === 'À prospecter') return { key: 'a_visiter', label: 'À visiter', color: 'var(--blue)', value: 'À prospecter', marker: '#4a90d9', barred: false };
    if (raw === 'Ne pas prospecter') return { key: 'ne_pas', label: 'Ne pas visiter', color: 'var(--text3)', value: 'Ne pas prospecter', marker: '#606880', barred: true };
    return { key: '', label: '—', color: 'var(--text3)', value: '', marker: null, barred: false };
  }

  function setVisitOfClient(sk, value) {
    if (!sk) return false;
    if (isReadOnly()) {
      toastSafe('Hors ligne — lecture seule');
      return false;
    }
    try {
      if (typeof setSiteEtatProspection === 'function') {
        // Même chemin que fiche / IMMAT / Plan — autoSave + bus sync via setSiteEtatProspection
        var prev = window._v2NotifySource;
        window._v2NotifySource = 'map';
        try {
          setSiteEtatProspection(sk, value || '');
        } finally {
          window._v2NotifySource = prev || '';
        }
        return true;
      }
      var st = getSettings();
      if (!st.siteEtatProspection) st.siteEtatProspection = {};
      st.siteEtatProspection[sk] = value || '';
      persistSettings(st, false);
      try {
        if (typeof window.v2NotifyDataChanged === 'function') {
          window.v2NotifyDataChanged({ source: 'map', kinds: ['visit'], sk: sk });
        }
      } catch (eN) {}
      return true;
    } catch (e) {
      toastSafe('Impossible d’enregistrer le statut');
      return false;
    }
  }

  function clientInPlan(sk) {
    try {
      return !!(sk && typeof window.isSiteInPlanVentes === 'function' && window.isSiteInPlanVentes(sk));
    } catch (e) { return false; }
  }

  function clientHasProjet(c, sk) {
    sk = sk || siteKeyOf(c);
    try {
      // Règle la plus complète : filtre année / futur, puis projet ouvert
      if (typeof hasProjetFilter === 'function' && hasProjetFilter(c && c.tva, sk)) return true;
      if (typeof hasOpenProject === 'function' && hasOpenProject(c && c.tva, sk)) return true;
      if (c && (c.hasProjetAnnee || c.hasProjet)) return true;
    } catch (e) {}
    return false;
  }

  /** Distance client → ref (km), cache par site + ref arrondie. */
  function clientDistKm(c, ref) {
    var lat0 = ref && ref.lat != null ? +ref.lat : null;
    var lng0 = ref && ref.lng != null ? +ref.lng : null;
    if (lat0 == null || lng0 == null) {
      if (MAP_STATE.searchActive && MAP_STATE.searchLat != null && MAP_STATE.searchLng != null) {
        lat0 = +MAP_STATE.searchLat; lng0 = +MAP_STATE.searchLng;
      } else if (MAP_STATE.myLat != null && MAP_STATE.myLng != null) {
        lat0 = +MAP_STATE.myLat; lng0 = +MAP_STATE.myLng;
      }
    }
    if (lat0 == null || lng0 == null || !isFinite(lat0) || !isFinite(lng0)) return Infinity;
    var sk = siteKeyOf(c) || '';
    var ck = sk + '|' + lat0.toFixed(4) + '|' + lng0.toFixed(4) + '|' + (MAP_STATE._distCacheGen || 0);
    if (!MAP_STATE._clientDistCache) MAP_STATE._clientDistCache = {};
    if (MAP_STATE._clientDistCache[ck] != null) return MAP_STATE._clientDistCache[ck];
    var lat = c && c.geoLat, lng = c && c.geoLng;
    if (lat == null || lng == null) {
      try {
        var cache = getGeoCache();
        var g = cache['site:' + sk] || cache[sk];
        if (g && g.status === 'ok') { lat = +g.lat; lng = +g.lng; }
      } catch (eG) {}
    }
    var d = Infinity;
    if (lat != null && lng != null && isFinite(+lat) && isFinite(+lng)) {
      d = haversineKm(lat0, lng0, +lat, +lng);
    }
    MAP_STATE._clientDistCache[ck] = d;
    var keys = Object.keys(MAP_STATE._clientDistCache);
    if (keys.length > 4000) {
      for (var i = 0; i < 1000; i++) delete MAP_STATE._clientDistCache[keys[i]];
    }
    return d;
  }

  function invalidateExtentCaches() {
    MAP_STATE._extentPassCache = null;
    MAP_STATE._hors13Cache = null;
  }
  function invalidatePinPassCache() {
    // Filtres unifiés seulement — ne pas jeter le cache rayon/Hors13 (GPS inchangé)
    MAP_STATE._pinPassCache = null;
    _cantonCommunesIndex = null;
    _cantonCommunesCache = {};
    try {
      if (typeof window.invalidateMapUnifiedPassCache === 'function') window.invalidateMapUnifiedPassCache();
    } catch (e) {}
  }
  function extentPassCacheKey() {
    var mode = MAP_STATE.mapExtent || 'radius';
    if (mode === 'canton') mode = 'radius';
    var lat = MAP_STATE.searchActive ? MAP_STATE.searchLat : MAP_STATE.myLat;
    var lng = MAP_STATE.searchActive ? MAP_STATE.searchLng : MAP_STATE.myLng;
    return mode
      + '|' + (MAP_STATE.radiusMode || 'within')
      + '|' + (MAP_STATE.radiusKm || 10)
      + '|' + (lat != null ? (+lat).toFixed(3) : '')
      + '|' + (lng != null ? (+lng).toFixed(3) : '')
      + '|' + (MAP_STATE.searchActive ? '1' : '0');
  }

  function clientPasProjet(c, sk) {
    sk = sk || siteKeyOf(c);
    try {
      return !!(typeof hasPasProjet === 'function' && hasPasProjet(c, sk));
    } catch (e) { return false; }
  }

  /** Même bouton P que Tournées (_toursProjectQuickHtml + openToursProjectShortcut). */
  function projetQuickBtnHtml(c, sk) {
    sk = sk || siteKeyOf(c);
    var has = clientHasProjet(c, sk);
    var pas = !has && clientPasProjet(c, sk);
    if (typeof _toursProjectQuickHtml === 'function') {
      return _toursProjectQuickHtml({
        hasProjet: has,
        pasProjet: pas,
        _siteKey: sk,
        tva: (c && c.tva) || '',
        nom: (c && c.nom) || ''
      });
    }
    var cls = has ? ' has' : (pas ? ' none' : '');
    var label = has ? 'PRJ' : (pas ? 'NON' : 'P');
    var escH = (typeof window.escH === 'function') ? window.escH : esc;
    return '<button type="button" class="tours-proj-quick' + cls + '" data-sk="' + escH(sk || '') + '" data-tva="' + escH((c && c.tva) || '') + '" data-nom="' + escH((c && c.nom) || '') + '" title="PROJET, PAS DE PROJET ou SIMPLE VISITE">' + label + '</button>';
  }

  function openMapProjectShortcut(tva, nom, sk) {
    if (isReadOnly()) {
      toastSafe('Hors ligne — lecture seule');
      return;
    }
    if (typeof openToursProjectShortcut === 'function') {
      window._v2NotifySource = 'map';
      try {
        openToursProjectShortcut(tva, nom, sk);
      } finally {
        // Les workflows remettent la sync via v2RenderMap / v2NotifyDataChanged
        setTimeout(function () { window._v2NotifySource = ''; }, 0);
      }
      return;
    }
    toastSafe('Raccourci Projet indisponible');
  }

  function cycleTriMask(s) {
    if (typeof cycleToursMaskState === 'function') return cycleToursMaskState(s || 'neutral');
    if (s === 'neutral') return 'exclude';
    if (s === 'exclude') return 'only';
    return 'neutral';
  }

  function passesTriMask(state, hit) {
    if (!state || state === 'neutral') return true;
    if (state === 'only') return !!hit;
    if (state === 'exclude') return !hit;
    return true;
  }

  function openClientFiche(sk) {
    if (!sk) return;
    // Fiche en overlay : on reste sur l’écran MAP → fermeture = retour carte
    try {
      if (typeof currentScreen !== 'undefined' && currentScreen !== 'map' && typeof showScreen === 'function') {
        window._v2ReturnScreenAfterSheet = currentScreen;
        showScreen('map');
      }
    } catch (eScr) {}
    try {
      if (typeof openSiteSheet === 'function') openSiteSheet(sk);
      else if (typeof openClientSheet === 'function') openClientSheet(sk);
    } catch (e) {}
  }
  function lastContactHint(c) {
    var sk = siteKeyOf(c);
    try {
      if (typeof getHistoryEntries === 'function') {
        var hist = getHistoryEntries(c, sk) || [];
        if (hist.length) {
          var last = hist[hist.length - 1];
          return ((last.date || '') ? last.date + ' · ' : '') + (last.type || last.text || 'Contact');
        }
      }
    } catch (e) {}
    try {
      if (typeof getProjectsForSite === 'function') {
        var ps = getProjectsForSite(c, sk) || [];
        if (ps.length) {
          ps = ps.slice().sort(function (a, b) {
            return String(b.date || b.created || '').localeCompare(String(a.date || a.created || ''));
          });
          return (ps[0].date || ps[0].created || '') + ' · Affaire/projet';
        }
      }
    } catch (e2) {}
    return '';
  }
  function formatDist(km) {
    if (km == null || !isFinite(km)) return '—';
    // Aligné liste MAP (_toursFmtKm) : mètres si < 1 km, virgule FR sinon
    try {
      if (typeof window._toursFmtKm === 'function') {
        var f = window._toursFmtKm(km);
        if (f) return f;
      }
    } catch (eF) {}
    if (km < 0.05) return '< 50 m';
    if (km < 1) return Math.round(km * 1000) + ' m';
    return km < 10 ? (km.toFixed(1).replace('.', ',') + ' km') : (Math.round(km) + ' km');
  }

  function passesFilters(c) {
    // Un seul état : même pipeline que liste + KPI (passesUnifiedMapClient)
    try {
      if (typeof window.ensureMapUnifiedPassCache === 'function') {
        var shared = window.ensureMapUnifiedPassCache();
        var skS = siteKeyOf(c);
        return !!(skS && shared && shared.set && shared.set[skS]);
      }
      if (typeof buildToursData === 'function' && typeof passesUnifiedMapClient === 'function') {
        var vk = '';
        try {
          vk = (typeof _toursDataCacheKeyFn === 'function' ? _toursDataCacheKeyFn() : '')
            + '|a:' + (MAP_STATE.actifs || 'actifs')
            + '|p:' + (MAP_STATE.projetMask || 'neutral')
            + '|v:' + (MAP_STATE.visitFilter || []).join(',')
            + '|t:' + ((typeof GF === 'object' && GF.toursTypeFilter) || 'tous');
        } catch (eK) { vk = String(Date.now()); }
        if (!MAP_STATE._pinPassCache || MAP_STATE._pinPassCache.key !== vk) {
          var set = Object.create(null);
          var rows = buildToursData() || [];
          for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (!r) continue;
            if (passesUnifiedMapClient(r)) {
              var k = r._siteKey || siteKeyOf(r);
              if (k) set[k] = 1;
            }
          }
          MAP_STATE._pinPassCache = { key: vk, set: set };
        }
        var sk0 = siteKeyOf(c);
        return !!(sk0 && MAP_STATE._pinPassCache.set[sk0]);
      }
    } catch (eU) {}
    // Fallback local si tours pas encore prêt
    var st = statusOfClient(c);
    var act = MAP_STATE.actifs || 'actifs';
    if (act === 'actifs' && st.key === 'inactif') return false;
    if (act === 'inactifs' && st.key !== 'inactif') return false;
    var sk = siteKeyOf(c);
    try {
      var planSt = (typeof GF !== 'undefined' && GF.toursMaskPlanInclus) || 'neutral';
      if (!passesTriMask(planSt, clientInPlan(sk))) return false;
    } catch (eP) {}
    if (!passesTriMask(MAP_STATE.projetMask, clientHasProjet(c, sk))) return false;
    var vf = MAP_STATE.visitFilter || [];
    if (vf.length) {
      var v = visitOfClient(c, sk);
      if (vf.indexOf(v.key) < 0) return false;
    }
    try {
      if (typeof GF === 'object' && Array.isArray(GF.cbToursProfils) && GF.cbToursProfils.length) {
        var pn = String(c.profil || '').trim();
        var okP = GF.cbToursProfils.some(function (a) {
          a = String(a || '').trim();
          if (!a) return false;
          try { return typeof norm === 'function' ? norm(a) === norm(pn) : a === pn; } catch (e) { return a === pn; }
        });
        if (!okP) return false;
      }
      if (typeof GF === 'object' && Array.isArray(GF.vendeursTours) && GF.vendeursTours.length) {
        var vn = String(c.vendeur || '');
        var okV = GF.vendeursTours.some(function (v2) {
          try { return typeof nrm === 'function' ? nrm(v2) === nrm(vn) : String(v2) === vn; } catch (e) { return String(v2) === vn; }
        });
        if (!okV) return false;
      }
    } catch (eF) {}
    return true;
  }

  function cantonOfClient(c) {
    return String((c && c.canton) || '').trim() || 'Sans canton';
  }

  /** Canton actif pour les marqueurs (focus manuel ou canton GPS). */
  function activeMapCanton() {
    return MAP_STATE.mapFocusCanton || MAP_STATE.myCanton || null;
  }

  /** Centroïde approximatif d'un canton (moyenne des sites géocodés). */
  function cantonCentroid(canton, pointsOpt) {
    var name = String(canton || '').trim() || 'Sans canton';
    var pts = withCoords(pointsOpt || collectMapPoints());
    var sumLat = 0, sumLng = 0, n = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (!p || p.kind !== 'site' || !p.client || !p.geo) continue;
      if (cantonOfClient(p.client) !== name) continue;
      sumLat += +p.geo.lat; sumLng += +p.geo.lng; n++;
    }
    if (!n) return null;
    return { lat: sumLat / n, lng: sumLng / n, n: n };
  }

  /** Distance GPS → centroïde canton (km) ; Infinity si inconnu. */
  function cantonDistanceKm(canton, pointsOpt) {
    if (MAP_STATE.myLat == null || MAP_STATE.myLng == null) return Infinity;
    var c = cantonCentroid(canton, pointsOpt);
    if (!c) return Infinity;
    return haversineKm(MAP_STATE.myLat, MAP_STATE.myLng, c.lat, c.lng);
  }

  /** Annule les retries ensureLatLng / zoom client qui combattraient un recadrage canton. */
  function cancelPinEnsureRetries() {
    try { MAP_STATE._pinEnsureToken = (MAP_STATE._pinEnsureToken || 0) + 1; } catch (eT) {}
    try {
      if (MAP_STATE._lastMapFocus && MAP_STATE._lastMapFocus.kind === 'point') {
        MAP_STATE._lastMapFocus = null;
      }
    } catch (eF) {}
  }

  /**
   * Recadre immédiatement sur les pins géocodés du canton (sans attendre le contour API).
   * Nécessaire si contour lent/échoué, Hors 13, ou après zoom client.
   */
  function fitCantonPinBounds(canton, opts) {
    opts = opts || {};
    if (!MAP_STATE.map || !window.L) return false;
    var name = String(canton || '').trim();
    if (!name) return false;
    var latlngs = [];
    try {
      withCoords(collectMapPoints()).forEach(function (p) {
        if (p && p.client && cantonOfClient(p.client) === name) {
          latlngs.push([+p.geo.lat, +p.geo.lng]);
        }
      });
    } catch (eP) {}
    // Repli : geoLat/geoLng client si cache geo pas encore status=ok (seed / hors rayon)
    if (!latlngs.length) {
      try {
        var clients = (DB && DB.getClients) ? (DB.getClients() || []) : [];
        clients.forEach(function (c) {
          if (cantonOfClient(c) !== name) return;
          var lat = +c.geoLat, lng = +c.geoLng;
          if (isFinite(lat) && isFinite(lng) && geoCoordsMatchDept(lat, lng, deptHintFromClient(c))) {
            latlngs.push([lat, lng]);
          }
        });
      } catch (eC) {}
    }
    if (!latlngs.length) return false;
    var b = null;
    try { b = window.L.latLngBounds(latlngs); } catch (eB) { b = null; }
    if (!(b && b.isValid())) return false;
    var pad = latlngs.length === 1 ? 0.35 : 0.12;
    fitMapBounds(b.pad(pad), {
      animate: opts.animate !== false,
      maxZoom: opts.maxZoom != null ? opts.maxZoom : 14,
      allowDuringSelect: true,
      includeDetail: false
    });
    return true;
  }

  /**
   * Focus « Voir carte » : contour + pins du canton, SANS filtrer la liste.
   * Re-clic sur le même canton = désélection (retour portée Rayon/Tout).
   * N’écrit plus mapExtent='canton' (cause du bug « un seul canton dans la liste »).
   * Les pins du canton s’affichent même hors rayon (pointInMapExtent priorise mapFocusCanton).
   */
  function focusMapOnCanton(canton) {
    var name = String(canton || '').trim();
    if (!name) return false;
    if (MAP_STATE.mapFocusCanton === name) {
      cancelPinEnsureRetries();
      clearMapFocusCanton({ refresh: true, clearContour: true });
      toastSafe('Carte : portée rétablie');
      return false;
    }
    // Stopper zoom client / ensureLatLng en cours (sinon la carte « ne réagit pas »)
    cancelPinEnsureRetries();
    clearClientMapSelection({ hideDetail: true });
    MAP_STATE.mapFocusCanton = name;
    // Garder mapExtent = radius|all (portée voulue) — ne pas passer en 'canton'
    if (MAP_STATE.mapExtent === 'canton') MAP_STATE.mapExtent = 'radius';
    try {
      if (typeof toursExp === 'object' && toursExp) toursExp['c_' + name] = true;
    } catch (eExp) {}
    persistMapWorkView();
    syncExtentButtons();
    refreshMapMarkers();
    _contourIntent = { kind: 'canton', key: name, open: true };
    // 1) Fit immédiat sur pins (réactif hors rayon / Hors 13 / contour lent)
    try { fitCantonPinBounds(name, { animate: true, maxZoom: 14 }); } catch (eFit) {}
    // 2) Contour communes + refine fit (forceFit ignore le blocage Hors 13)
    showCantonContour(name, { fit: true, forceFit: true });
    try { if (typeof renderTours === 'function') renderTours(); } catch (eR) {}
    toastSafe('Carte : ' + name);
    return true;
  }

  function clearMapFocusCanton(opts) {
    opts = opts || {};
    if (!MAP_STATE.mapFocusCanton && !opts.force) return;
    MAP_STATE.mapFocusCanton = null;
    if (MAP_STATE.mapExtent === 'canton') MAP_STATE.mapExtent = 'radius';
    persistMapWorkView();
    if (opts.clearContour) {
      try { clearMapContour(); } catch (eC) {}
      _contourIntent = null;
    }
    if (opts.refresh) {
      syncExtentButtons();
      try { refreshMapMarkers(); } catch (eM) {}
      try { if (typeof renderTours === 'function') renderTours(); } catch (eR) {}
    }
  }

  /* ========== Contours (ville officielle / secteur = communes avec clients) ==========
   * Ville : geo.api.gouv.fr communes (Licence Ouverte) — cache local versionné.
   * Secteur CRM : union des contours des communes où se trouvent les clients/sites.
   * Accélération : cache mémoire + localStorage v4 (jamais cloud), union canton versionnée,
   * résolution INSEE locale (arrondissements Marseille/Paris/Lyon), fetch unitaire prioritaire,
   * simplification agressive, paint cache-first + progressif, preload idle, AbortController,
   * repli enveloppe pins (approx) si API échoue — jamais d'erreur bloquante.
   * Trait bleu épais (weight ~4.5) par commune — pas d'enveloppe orange globale (sauf approx).
   */
  var _cantonCommunesCache = {};
  /** Index global canton → communes (1 scan clients), invalidé avec pinPass. */
  var _cantonCommunesIndex = null;
  var _deptCommunesPromise = {};
  var _deptCommunesMem = {};
  var _contourMem = Object.create(null);
  var _contourStore = null;
  var _contourIdb = null;
  var _contourIdbGen = 0;
  var _contourAbort = null;
  var _contourPreloadDone = false;
  var CONTOUR_CACHE_KEY = 'daf_v2_map_contours_v5';
  var CONTOUR_CACHE_LEGACY = 'daf_v2_map_contours_v4';
  var CONTOUR_CACHE_LEGACY2 = 'daf_v2_map_contours_v3';
  var CONTOUR_CACHE_LEGACY3 = 'daf_v2_map_contours_v2';
  var CONTOUR_CACHE_LEGACY4 = 'daf_v2_map_contours_v1';
  var CONTOUR_CACHE_MAX = 160;
  var CONTOUR_FETCH_CONCURRENCY = 4;
  var CONTOUR_WORLD = [[-85, -180], [-85, 180], [85, 180], [85, -180], [-85, -180]];
  /** Dernière sélection explicite via clic en-tête (prioritaire sur scan toursExp). */
  var _contourIntent = null; // {kind:'ville'|'canton', key, cp?, open:boolean}

  /** Contours v1–v4 : recréables, jamais cloud — purger même si v5 existe (bug : avant, purge seulement si v5 absent). */
  var _contourLsOff = false; // true = IDB+mémoire uniquement (LS v5 retiré après migration)
  function purgeLegacyContourKeys() {
    try { localStorage.removeItem(CONTOUR_CACHE_LEGACY); } catch (eL) {}
    try { localStorage.removeItem(CONTOUR_CACHE_LEGACY2); } catch (eL2) {}
    try { localStorage.removeItem(CONTOUR_CACHE_LEGACY3); } catch (eL3) {}
    try { localStorage.removeItem(CONTOUR_CACHE_LEGACY4); } catch (eL4) {}
  }
  function readContourCache() {
    if (_contourStore && _contourStore.entries) return _contourStore;
    // Après migration IDB : ne plus recharger un blob LS vide qui écraserait la mem
    if (_contourLsOff) {
      _contourStore = { entries: {}, ver: 5 };
      return _contourStore;
    }
    purgeLegacyContourKeys();
    try {
      var raw = null;
      try { raw = localStorage.getItem(CONTOUR_CACHE_KEY); } catch (eR) { raw = null; }
      if (!raw) {
        _contourStore = { entries: {}, ver: 5 };
        return _contourStore;
      }
      var o = JSON.parse(raw);
      _contourStore = o && typeof o === 'object' && o.entries ? o : { entries: {}, ver: 5 };
      return _contourStore;
    } catch (e) {
      _contourStore = { entries: {}, ver: 5 };
      return _contourStore;
    }
  }
  function writeContourCache(store) {
    _contourStore = store;
    try {
      var keys = Object.keys(store.entries || {});
      if (keys.length > CONTOUR_CACHE_MAX) {
        keys.sort(function (a, b) {
          return (+(store.entries[a] && store.entries[a].at) || 0) - (+(store.entries[b] && store.entries[b].at) || 0);
        });
        keys.slice(0, keys.length - CONTOUR_CACHE_MAX).forEach(function (k) {
          delete store.entries[k];
          delete _contourMem[k];
        });
      }
      // Préférer IndexedDB : ne plus grossir localStorage si IDB OK (v5 LS = cause fréquente de jauge haute)
      if (_contourLsOff) return;
      localStorage.setItem(CONTOUR_CACHE_KEY, JSON.stringify(store));
    } catch (e) { /* quota / private mode — mémoire seule */ }
  }
  /** Copie LS v5 → IDB entrée par entrée, puis retire la clé LS (recréable). Safe no-op si IDB KO. */
  function migrateContourLsToIdb() {
    purgeLegacyContourKeys();
    var store = readContourCache();
    var entries = (store && store.entries) || {};
    var keys = Object.keys(entries);
    return contourIdbOpen().then(function (db) {
      if (!db) return { migrated: false, reason: 'no-idb' };
      try {
        if (keys.length) {
          var tx = db.transaction('entries', 'readwrite');
          var os = tx.objectStore('entries');
          keys.forEach(function (k) {
            try { if (entries[k] && entries[k].geojson) os.put(entries[k], k); } catch (eP) {}
          });
        }
        // IDB utilisable → arrêter d’écrire le blob GeoJSON dans localStorage
        _contourLsOff = true;
        try { localStorage.removeItem(CONTOUR_CACHE_KEY); } catch (eRm) {}
        purgeLegacyContourKeys();
        return { migrated: true, keys: keys.length, lsCleared: true };
      } catch (e) {
        return { migrated: false, reason: String(e && e.message || e) };
      }
    });
  }
  function contourCacheGet(key) {
    if (_contourMem[key] && _contourMem[key].geojson) {
      _contourMem[key].at = Date.now();
      return _contourMem[key];
    }
    var store = readContourCache();
    var hit = store.entries[key];
    if (!hit || !hit.geojson) return null;
    hit.at = Date.now();
    _contourMem[key] = hit;
    // Touche LS sans rewrite systématique (perf chaud)
    try { store.entries[key] = hit; } catch (eT) {}
    return hit;
  }
  function contourCacheSet(key, geojson, meta) {
    var entry = {
      at: Date.now(),
      geojson: geojson,
      approx: !!(meta && meta.approx),
      label: (meta && meta.label) || key,
      kind: (meta && meta.kind) || 'ville'
    };
    _contourMem[key] = entry;
    // Ne jamais persister les FeatureCollection départementales entières (trop lourdes)
    if (meta && meta.kind === 'dept-communes') return;
    var store = readContourCache();
    store.entries[key] = entry;
    writeContourCache(store);
    try { contourIdbPut(key, entry); } catch (eI) {}
  }

  function contourIdbOpen() {
    if (_contourIdb) return _contourIdb;
    if (typeof indexedDB === 'undefined') {
      _contourIdb = Promise.resolve(null);
      return _contourIdb;
    }
    _contourIdb = new Promise(function (resolve) {
      var done = false;
      function finish(v) {
        if (done) return;
        done = true;
        resolve(v || null);
      }
      try {
        var req = indexedDB.open('daf_v2_map_contours', 1);
        req.onupgradeneeded = function () {
          try {
            var db = req.result;
            if (!db.objectStoreNames.contains('entries')) db.createObjectStore('entries');
          } catch (eU) {}
        };
        req.onsuccess = function () { finish(req.result); };
        req.onerror = function () { finish(null); };
        req.onblocked = function () { finish(null); };
        setTimeout(function () { finish(null); }, 400);
      } catch (e) { finish(null); }
    });
    return _contourIdb;
  }
  function contourIdbPut(key, entry) {
    return contourIdbOpen().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction('entries', 'readwrite');
        tx.objectStore('entries').put(entry, key);
      } catch (e) {}
    });
  }
  function contourIdbGet(key) {
    var gen = _contourIdbGen;
    return Promise.race([
      contourIdbOpen().then(function (db) {
        if (!db || gen !== _contourIdbGen) return null;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction('entries', 'readonly');
            var req = tx.objectStore('entries').get(key);
            req.onsuccess = function () {
              if (gen !== _contourIdbGen) { resolve(null); return; }
              var v = req.result || null;
              if (v && v.geojson) _contourMem[key] = v;
              resolve(v);
            };
            req.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        });
      }),
      new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 350); })
    ]);
  }

  // Après définition IDB : purge v1–v4 + bascule v5 hors localStorage
  try { migrateContourLsToIdb(); } catch (eMig) { try { purgeLegacyContourKeys(); } catch (e2) {} }
  window.v2MapMigrateContourLsToIdb = migrateContourLsToIdb;
  window.v2MapPurgeLegacyContours = purgeLegacyContourKeys;

  function ensureContourLayers() {
    if (!MAP_STATE.map || !window.L) return false;
    if (!MAP_STATE.contourLayer) {
      MAP_STATE.contourLayer = L.layerGroup().addTo(MAP_STATE.map);
    }
    return true;
  }

  function clearContourLayers() {
    try {
      if (MAP_STATE.contourLayer) MAP_STATE.contourLayer.clearLayers();
      MAP_STATE.contourMask = null;
    } catch (e) {}
  }

  function clearMapContour() {
    MAP_STATE.contourToken++;
    try { if (_contourAbort) _contourAbort.abort(); } catch (eA) {}
    _contourAbort = null;
    MAP_STATE.contourSel = null;
    MAP_STATE.contourBusy = false;
    clearContourLayers();
    setContourStatus(null);
  }

  function beginContourAbort() {
    try { if (_contourAbort) _contourAbort.abort(); } catch (eA) {}
    var ctrl = null;
    try { if (typeof AbortController !== 'undefined') ctrl = new AbortController(); } catch (eC) {}
    _contourAbort = ctrl;
    return ctrl;
  }

  /** Simplifie un anneau [lng,lat]… pour garder le SVG léger. */
  function simplifyLngLatRing(ring, maxPts) {
    if (!ring || ring.length <= 4) return ring || [];
    maxPts = maxPts || 120;
    if (ring.length <= maxPts) return ring.slice();
    var step = Math.ceil(ring.length / maxPts);
    var out = [];
    for (var i = 0; i < ring.length - 1; i += step) out.push(ring[i]);
    var last = ring[ring.length - 1];
    var first = out[0];
    if (!out.length || out[out.length - 1][0] !== last[0] || out[out.length - 1][1] !== last[1]) out.push(last);
    if (first && (out[out.length - 1][0] !== first[0] || out[out.length - 1][1] !== first[1])) out.push(first);
    return out;
  }

  function geojsonToLatLngRings(geom, maxPts) {
    if (!geom || !geom.type) return [];
    var rings = [];
    maxPts = maxPts || 100;
    function pushPoly(coords) {
      if (!coords || !coords.length) return;
      try {
        var outer = simplifyLngLatRing(coords[0], maxPts);
        if (outer.length >= 4) rings.push(outer.map(function (c) { return [c[1], c[0]]; }));
      } catch (e) {}
    }
    try {
      if (geom.type === 'Polygon') pushPoly(geom.coordinates);
      else if (geom.type === 'MultiPolygon') {
        var polys = geom.coordinates || [];
        // Marseille a ~47 polygones : plafonner pour le SVG iPhone,
        // sauf demande haute fidélité (PDM maxPts≥70 → tous les polygones).
        var lim = (maxPts >= 70 || polys.length <= 40) ? polys.length : 28;
        for (var i = 0; i < lim; i++) pushPoly(polys[i]);
      }
    } catch (eG) {}
    return rings;
  }

  function paintContour(geojson, opts) {
    opts = opts || {};
    if (!ensureContourLayers()) return null;
    clearContourLayers();
    var maxPts = opts.approx ? 48 : 90;
    var rings = [];
    try {
      if (geojson && geojson.type === 'FeatureCollection' && geojson.features) {
        geojson.features.forEach(function (f) {
          rings = rings.concat(geojsonToLatLngRings(f && f.geometry, maxPts));
        });
      } else if (geojson && geojson.type === 'Feature') {
        rings = geojsonToLatLngRings(geojson.geometry, maxPts);
      } else if (geojson && geojson.type) {
        rings = geojsonToLatLngRings(geojson, maxPts);
      }
    } catch (eR) { rings = []; }
    if (!rings.length) return null;

    var sector = !!opts.sector;
    var approx = !!opts.approx;
    var stroke = approx ? '#e8a020' : '#4a90d9';
    var fill = stroke;
    var dash = approx ? '6 6' : null;
    var weight = approx ? 2 : 4.5;
    var fillOp = sector ? 0.07 : (approx ? 0.10 : 0.16);
    var opacity = 0.95;

    try {
      var maskLatLngs = [CONTOUR_WORLD].concat(rings);
      MAP_STATE.contourMask = L.polygon(maskLatLngs, {
        stroke: false,
        fillColor: '#0a0c0f',
        fillOpacity: sector ? 0.28 : 0.38,
        interactive: false,
        className: 'map-contour-mask'
      }).addTo(MAP_STATE.contourLayer);
    } catch (eMask) {}

    var bounds = null;
    rings.forEach(function (ring) {
      try {
        var poly = L.polygon(ring, {
          color: stroke,
          weight: weight,
          opacity: opacity,
          dashArray: dash,
          fillColor: fill,
          fillOpacity: fillOp,
          interactive: false,
          className: sector ? 'map-contour-commune' : (approx ? 'map-contour-approx' : 'map-contour-official')
        }).addTo(MAP_STATE.contourLayer);
        var b = poly.getBounds();
        bounds = bounds ? bounds.extend(b) : b;
      } catch (eB) {}
    });

    var allowFit = opts.fit !== false && (!isHors13Mode() || !!opts.forceFit);
    if (allowFit && bounds && MAP_STATE.map && bounds.isValid()) {
      try {
        fitMapBounds(bounds.pad(0.08), {
          animate: true,
          maxZoom: 14,
          allowDuringSelect: !!opts.forceFit
        });
      } catch (eFit) {}
    }
    return bounds;
  }

  /** Code département depuis un client (champ explicite ou CP). */
  function deptCodeFromClient(c) {
    if (!c) return null;
    var raw = String(c.departement || c.dept || c.codeDepartement || c.departementCode || '').trim().toUpperCase();
    if (/^(2A|2B)$/.test(raw)) return raw;
    if (/^\d{2,3}$/.test(raw)) {
      if (raw.indexOf('97') === 0 && raw.length >= 3) return raw.slice(0, 3);
      return raw.slice(0, 2);
    }
    var cp = String(c.cp || c.codePostal || '').replace(/\s/g, '');
    if (cp.length < 2) return null;
    if (/^97[1-8]/.test(cp) || /^98\d/.test(cp)) return cp.slice(0, 3);
    if (cp.indexOf('20') === 0) {
      var pref = cp.slice(0, 3);
      if (pref === '200' || pref === '201') return '2A';
      if (pref === '202' || pref === '206') return '2B';
      return '2A';
    }
    return cp.slice(0, 2);
  }

  function simplifyCommuneFeature(feat, maxOuter) {
    if (!feat || !feat.geometry) return feat;
    maxOuter = maxOuter || 72;
    try {
      var g = feat.geometry;
      if (g.type === 'Polygon') {
        g.coordinates = g.coordinates.map(function (ring, idx) {
          return idx === 0 ? simplifyLngLatRing(ring, maxOuter) : simplifyLngLatRing(ring, 28);
        });
      } else if (g.type === 'MultiPolygon') {
        var polys = g.coordinates || [];
        // Garder les plus grands polygones si trop nombreux (Marseille)
        if (polys.length > 32) {
          polys = polys.slice().sort(function (a, b) {
            return (b[0] && b[0].length || 0) - (a[0] && a[0].length || 0);
          }).slice(0, 28);
        }
        g.coordinates = polys.map(function (poly) {
          return poly.map(function (ring, idx) {
            return idx === 0 ? simplifyLngLatRing(ring, maxOuter) : simplifyLngLatRing(ring, 24);
          });
        });
      }
    } catch (e) {}
    return feat;
  }

  /**
   * Communes d'un secteur CRM = villes où se trouvent les clients/sites (défaut).
   * Index global 1 passe (évite N cantons × scan 2500 clients).
   */
  function ensureCantonCommunesIndex() {
    if (_cantonCommunesIndex && _cantonCommunesIndex.at > Date.now() - 30000) {
      return _cantonCommunesIndex;
    }
    var byCanton = Object.create(null);
    var at = Date.now();
    try {
      var clients = (DB && DB.getClients) ? (DB.getClients() || []) : [];
      for (var i = 0; i < clients.length; i++) {
        var c = clients[i];
        if (!c) continue;
        var name = cantonOfClient(c) || 'Sans canton';
        try {
          var skC = siteKeyOf(c);
          if (typeof window.clientHasMapProspectionAddress === 'function'
              && !window.clientHasMapProspectionAddress(c, skC)) continue;
        } catch (eC) {}
        var villeRaw = String(c.ville || '').trim();
        if (!villeRaw || villeRaw === 'Sans ville') continue;
        var ville = (typeof window.villeDisplayOf === 'function')
          ? window.villeDisplayOf(villeRaw)
          : villeRaw;
        var vKey = (typeof window.villeNormKey === 'function')
          ? (window.villeNormKey(villeRaw) || villeRaw.toLowerCase())
          : villeRaw.toLowerCase();
        var cp = String(c.cp || c.codePostal || '').replace(/\s/g, '').slice(0, 5);
        var dept = deptCodeFromClient(c);
        // Clé : ville normalisée (arrondissements → commune) + CP pour fusion Marseille
        var canon = canonicalizeVilleForInsee(villeRaw, cp);
        var key = (canon.normKey || vKey) + '|' + (canon.cp || cp);
        if (!byCanton[name]) byCanton[name] = { byKey: Object.create(null), total: 0 };
        var bucket = byCanton[name];
        if (!bucket.byKey[key]) {
          bucket.byKey[key] = {
            ville: canon.ville || ville,
            cp: canon.cp || cp,
            dept: dept || canon.dept || null,
            n: 0,
            code: canon.code || null
          };
        }
        bucket.byKey[key].n++;
        bucket.total++;
        if (!bucket.byKey[key].dept && dept) bucket.byKey[key].dept = dept;
        if (!bucket.byKey[key].code && canon.code) bucket.byKey[key].code = canon.code;
      }
    } catch (e) {}
    var map = Object.create(null);
    Object.keys(byCanton).forEach(function (name) {
      var bucket = byCanton[name];
      var villes = Object.keys(bucket.byKey).map(function (k) { return bucket.byKey[k]; });
      villes.sort(function (a, b) {
        return b.n - a.n || String(a.ville).localeCompare(String(b.ville), 'fr');
      });
      var result = { villes: villes, total: bucket.total, at: at };
      map[name] = result;
      _cantonCommunesCache[name] = result;
    });
    _cantonCommunesIndex = { at: at, map: map };
    return _cantonCommunesIndex;
  }
  function resolveCantonCommunes(cantonName) {
    var name = String(cantonName || '').trim() || 'Sans canton';
    if (_cantonCommunesCache[name] && _cantonCommunesCache[name].at > Date.now() - 30000) {
      return _cantonCommunesCache[name];
    }
    var idx = ensureCantonCommunesIndex();
    if (idx.map[name]) return idx.map[name];
    var empty = { villes: [], total: 0, at: idx.at };
    _cantonCommunesCache[name] = empty;
    return empty;
  }

  /** Compat en-têtes : plus de liste dépts — libellé communes. */
  function resolveCantonDepartements(cantonName) {
    var info = resolveCantonCommunes(cantonName);
    var depts = {};
    (info.villes || []).forEach(function (v) {
      if (v.dept) depts[v.dept] = (depts[v.dept] || 0) + v.n;
    });
    return {
      codes: Object.keys(depts).sort(),
      counts: depts,
      total: info.total,
      rejected: [],
      communes: info.villes,
      at: info.at
    };
  }

  function cantonCommunesLabel(cantonName) {
    var info = resolveCantonCommunes(cantonName);
    var n = (info.villes || []).length;
    if (!n) return '';
    if (n === 1) return '1 commune';
    return n + ' communes';
  }
  function cantonDeptsLabel(cantonName) {
    return cantonCommunesLabel(cantonName);
  }

  function mapPool(items, limit, worker) {
    items = (items || []).slice();
    limit = Math.max(1, limit || 3);
    var out = new Array(items.length);
    var idx = 0;
    function next() {
      if (idx >= items.length) return Promise.resolve();
      var i = idx++;
      return Promise.resolve()
        .then(function () { return worker(items[i], i); })
        .then(function (r) { out[i] = r; return next(); });
    }
    var starters = [];
    for (var s = 0; s < Math.min(limit, items.length); s++) starters.push(next());
    return Promise.all(starters).then(function () { return out; });
  }

  /** Strip accents + upper for matching. */
  function contourNormName(s) {
    var t = String(s || '');
    try {
      if (typeof norm === 'function') return String(norm(t) || '').replace(/[''`´]/g, '').replace(/[-–—_/]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
    } catch (eN) {}
    try {
      if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    } catch (e) {}
    return t.replace(/[''`´]/g, '').replace(/[-–—_/]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
  }

  /** Département attendu depuis un CP/CEDEX (13xxx → 13, y compris CEDEX type 13741). */
  function deptCodeFromCp(cp) {
    var cp5 = String(cp || '').replace(/\s/g, '').slice(0, 5);
    if (cp5.length < 2) return null;
    if (/^97[1-8]/.test(cp5) || /^98\d/.test(cp5)) return cp5.slice(0, 3);
    if (cp5.indexOf('20') === 0) {
      var pref = cp5.slice(0, 3);
      if (pref === '200' || pref === '201') return '2A';
      if (pref === '202' || pref === '206') return '2B';
      return '2A';
    }
    return cp5.slice(0, 2);
  }

  function communeDeptOf(c) {
    if (!c) return null;
    var d = String(c.codeDepartement || c.dept || '').trim().toUpperCase();
    if (d) return d;
    var code = String(c.code || '').trim();
    if (/^(2A|2B)/i.test(code)) return code.slice(0, 2).toUpperCase();
    if (/^97[1-8]/.test(code) || /^98\d/.test(code)) return code.slice(0, 3);
    if (code.length >= 2) return code.slice(0, 2);
    return null;
  }

  /**
   * Choisit la bonne commune parmi des homonymes (Vitrolles 05 vs 13, etc.).
   * Priorité : CP exact → même département → nom exact dans le dept → premier du dept.
   */
  function pickBestCommuneCandidate(arr, opts) {
    opts = opts || {};
    arr = Array.isArray(arr) ? arr.filter(Boolean) : [];
    if (!arr.length) return null;
    var want = contourNormName(opts.nom || '');
    var cp5 = String(opts.cp || '').replace(/\s/g, '').slice(0, 5);
    var dept = String(opts.dept || deptCodeFromCp(cp5) || '').toUpperCase() || null;

    function inDept(c) {
      if (!dept) return true;
      var d = communeDeptOf(c);
      if (d && d === dept) return true;
      var cps = c.codesPostaux || [];
      for (var i = 0; i < cps.length; i++) {
        if (deptCodeFromCp(cps[i]) === dept) return true;
      }
      return false;
    }
    function exactName(c) {
      return want && contourNormName(c.nom) === want;
    }
    function hasCp(c) {
      if (!cp5 || cp5.length !== 5) return false;
      return (c.codesPostaux || []).indexOf(cp5) >= 0;
    }

    var i, c;
    if (cp5.length === 5) {
      for (i = 0; i < arr.length; i++) if (hasCp(arr[i])) return arr[i];
    }
    var pool = dept ? arr.filter(inDept) : arr.slice();
    if (!pool.length) pool = arr.slice();
    for (i = 0; i < pool.length; i++) if (exactName(pool[i])) return pool[i];
    if (dept) {
      for (i = 0; i < arr.length; i++) if (exactName(arr[i]) && inDept(arr[i])) return arr[i];
    }
    return pool[0] || arr[0] || null;
  }

  function banFeatureMatchesDept(props, dept) {
    if (!dept || !props) return true;
    var d = String(dept).toUpperCase();
    var pc = String(props.postcode || '').replace(/\s/g, '');
    var cc = String(props.citycode || '').trim();
    if (pc && deptCodeFromCp(pc) === d) return true;
    if (cc) {
      if (/^(2A|2B)/i.test(cc) && cc.slice(0, 2).toUpperCase() === d) return true;
      if (cc.indexOf(d) === 0) return true;
    }
    var ctx = String(props.context || '');
    if (ctx.indexOf(d + ',') === 0 || ctx.indexOf(d + ' ') === 0) return true;
    return false;
  }

  /**
   * Canonise ville/CP → INSEE local (arrondissements → commune).
   * Marseille 13055 (CP 13001-13016, codes 13201-13216),
   * Paris 75056 (75001-75020, 75101-75120),
   * Lyon 69123 (69001-69009, 69381-69389).
   */
  function canonicalizeVilleForInsee(ville, cp) {
    var raw = String(ville || '').trim();
    var cp5 = String(cp || '').replace(/\s/g, '').slice(0, 5);
    var n = contourNormName(raw);
    var out = { ville: raw, cp: cp5, code: null, dept: null, normKey: n };

    // Codes arrondissement municipaux → commune
    if (/^132(0[1-9]|1[0-6])$/.test(cp5) || /^132(0[1-9]|1[0-6])$/.test(String(raw))) {
      out.code = '13055'; out.ville = 'Marseille'; out.cp = cp5 || '13001'; out.dept = '13';
      out.normKey = 'MARSEILLE';
      return out;
    }
    if (/^751(0[1-9]|1[0-9]|20)$/.test(cp5)) {
      out.code = '75056'; out.ville = 'Paris'; out.dept = '75'; out.normKey = 'PARIS';
      return out;
    }
    if (/^6938[1-9]$/.test(cp5)) {
      out.code = '69123'; out.ville = 'Lyon'; out.dept = '69'; out.normKey = 'LYON';
      return out;
    }

    // CP → commune arrondissements
    if (/^130(0[1-9]|1[0-6])$/.test(cp5)) {
      out.code = '13055'; out.ville = 'Marseille'; out.dept = '13'; out.normKey = 'MARSEILLE';
      return out;
    }
    if (/^750(0[1-9]|1[0-9]|20)$/.test(cp5)) {
      out.code = '75056'; out.ville = 'Paris'; out.dept = '75'; out.normKey = 'PARIS';
      return out;
    }
    if (/^6900[1-9]$/.test(cp5)) {
      out.code = '69123'; out.ville = 'Lyon'; out.dept = '69'; out.normKey = 'LYON';
      return out;
    }

    // Noms « Marseille 10e Arrondissement », « MARSEILLE 3EME », etc.
    var mMars = n.match(/^MARSEILLE(?:\s+(?:[0-9]{1,2}|1ER|IER)(?:E|EME|ER)?(?:\s+ARRONDISSEMENT)?)?$/);
    if (mMars || n.indexOf('MARSEILLE') === 0 && /ARRONDISSEMENT/.test(n)) {
      out.code = '13055'; out.ville = 'Marseille'; out.dept = '13'; out.normKey = 'MARSEILLE';
      if (!out.cp || !/^130/.test(out.cp)) out.cp = cp5 || '13001';
      return out;
    }
    if (/^PARIS(?:\s+(?:[0-9]{1,2}|1ER)(?:E|EME|ER)?(?:\s+ARRONDISSEMENT)?)?$/.test(n)
        || (n.indexOf('PARIS') === 0 && /ARRONDISSEMENT/.test(n))) {
      out.code = '75056'; out.ville = 'Paris'; out.dept = '75'; out.normKey = 'PARIS';
      return out;
    }
    if (/^LYON(?:\s+(?:[0-9]|1ER)(?:E|EME|ER)?(?:\s+ARRONDISSEMENT)?)?$/.test(n)
        || (n.indexOf('LYON') === 0 && /ARRONDISSEMENT/.test(n))) {
      out.code = '69123'; out.ville = 'Lyon'; out.dept = '69'; out.normKey = 'LYON';
      return out;
    }

    // « MARSEILLE » seul + CP 13xxx → 13055
    if (n === 'MARSEILLE') {
      out.ville = 'Marseille'; out.normKey = 'MARSEILLE'; out.dept = '13';
      if (/^130/.test(cp5)) out.code = '13055';
      return out;
    }
    return out;
  }

  function cantonCodesVersionKey(cantonName, resolvedCodes) {
    var codes = (resolvedCodes || []).slice().filter(Boolean).sort();
    return 'canton-fc:' + String(cantonName || '') + ':' + codes.join(',');
  }

  /** Charge le GeoJSON d'un département (mémoire seule — trop lourd pour LS). */
  function fetchDeptCommunesFc(deptCode, signal) {
    var code = String(deptCode || '').toUpperCase();
    if (!code) return Promise.resolve(null);
    if (_deptCommunesMem[code] && _deptCommunesMem[code].features) {
      return Promise.resolve(_deptCommunesMem[code]);
    }
    var cacheKey = 'deptcommunes:' + code;
    var cached = contourCacheGet(cacheKey);
    if (cached && cached.geojson && cached.geojson.features) {
      _deptCommunesMem[code] = cached.geojson;
      return Promise.resolve(cached.geojson);
    }
    if (_deptCommunesPromise[code]) return _deptCommunesPromise[code];
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.resolve(null);
    }
    var url = 'https://geo.api.gouv.fr/communes?codeDepartement=' + encodeURIComponent(code)
      + '&fields=nom,code,codesPostaux&format=geojson&geometry=contour';
    var opts = { credentials: 'omit' };
    if (signal) opts.signal = signal;
    _deptCommunesPromise[code] = fetch(url, opts)
      .then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      })
      .then(function (fc) {
        if (!fc || !fc.features) return null;
        fc.features.forEach(function (f) { simplifyCommuneFeature(f, 56); });
        _deptCommunesMem[code] = fc;
        // Index unitaire en cache (LS) — pas le FC entier
        try {
          fc.features.forEach(function (f) {
            var c = f.properties && f.properties.code;
            if (!c) return;
            contourCacheSet('commune:' + c, {
              type: 'Feature',
              properties: { code: c, nom: f.properties.nom },
              geometry: f.geometry
            }, { kind: 'commune', label: f.properties.nom || c });
          });
        } catch (eU) {}
        return fc;
      })
      .catch(function () {
        _deptCommunesPromise[code] = null;
        return null;
      });
    return _deptCommunesPromise[code];
  }

  function fetchCommuneContourByCode(insee, signal) {
    var code = String(insee || '').trim();
    if (!code) return Promise.resolve(null);
    // Arrondissements municipaux → commune parente
    if (/^132(0[1-9]|1[0-6])$/.test(code)) code = '13055';
    else if (/^751(0[1-9]|1[0-9]|20)$/.test(code)) code = '75056';
    else if (/^6938[1-9]$/.test(code)) code = '69123';
    var cacheKey = 'commune:' + code;
    var cached = contourCacheGet(cacheKey);
    if (cached && cached.geojson) return Promise.resolve(cached.geojson);
    function networkFetch() {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(null);
      if (signal && signal.aborted) return Promise.resolve(null);
      var url = 'https://geo.api.gouv.fr/communes?code=' + encodeURIComponent(code)
        + '&fields=nom,code,codesPostaux&format=geojson&geometry=contour';
      var opts = { credentials: 'omit' };
      if (signal) opts.signal = signal;
      return fetch(url, opts)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (fc) {
          var f = fc && fc.features && fc.features[0];
          if (!f || !f.geometry) return null;
          var feat = simplifyCommuneFeature({
            type: 'Feature',
            properties: { code: code, nom: (f.properties && f.properties.nom) || code },
            geometry: f.geometry
          }, code === '13055' || code === '75056' || code === '69123' ? 48 : 72);
          contourCacheSet(cacheKey, feat, { kind: 'commune', label: feat.properties.nom });
          return feat;
        })
        .catch(function () { return null; });
    }
    // IDB en parallèle court — ne jamais bloquer le chemin réseau
    return contourIdbGet(cacheKey).then(function (idbHit) {
      if (idbHit && idbHit.geojson) {
        try { contourCacheSet(cacheKey, idbHit.geojson, { kind: 'commune', label: code }); } catch (e) {}
        return idbHit.geojson;
      }
      return networkFetch();
    }, function () { return networkFetch(); });
  }

  /** Résout code INSEE (+dept) pour une ville/CP — toujours contraint par CP/département. */
  function resolveCommuneCode(ville, cp, signal, deptHint) {
    var canon = canonicalizeVilleForInsee(ville, cp);
    var cp5 = String(canon.cp || cp || '').replace(/\s/g, '').slice(0, 5);
    var dept = String(deptHint || canon.dept || deptCodeFromCp(cp5) || '').toUpperCase() || null;
    if (canon.code) {
      var local = { code: canon.code, nom: canon.ville, dept: canon.dept || dept || String(canon.code).slice(0, 2) };
      try {
        contourCacheSet('resolve:' + contourNormName(ville) + ':' + cp5 + ':' + (local.dept || ''), local, {
          kind: 'resolve', label: canon.ville
        });
      } catch (eL) {}
      return Promise.resolve(local);
    }
    var nom = String(canon.ville || ville || '').trim();
    if (!nom) return Promise.resolve(null);
    var cacheKey = 'resolve:' + nom.toLowerCase() + ':' + cp5 + ':' + (dept || '');
    var cached = contourCacheGet(cacheKey);
    if (cached && cached.geojson && cached.geojson.code) {
      // Rejeter un ancien cache hors département attendu
      if (!dept || String(cached.geojson.dept || '').toUpperCase() === dept
          || String(cached.geojson.code).indexOf(dept) === 0) {
        return Promise.resolve(cached.geojson);
      }
    }
    var villeKey = 'ville:' + nom.toLowerCase() + ':' + cp5;
    var vHit = contourCacheGet(villeKey);
    if (vHit && vHit.geojson && vHit.geojson.properties && vHit.geojson.properties.code) {
      var metaV = {
        code: vHit.geojson.properties.code,
        nom: vHit.geojson.properties.nom || nom,
        dept: communeDeptOf(vHit.geojson.properties) || String(vHit.geojson.properties.code).slice(0, 2)
      };
      if (!dept || String(metaV.dept).toUpperCase() === dept || String(metaV.code).indexOf(dept) === 0) {
        try { contourCacheSet(cacheKey, metaV, { kind: 'resolve', label: nom }); } catch (e) {}
        return Promise.resolve(metaV);
      }
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(null);
    var opts = { credentials: 'omit' };
    if (signal) opts.signal = signal;
    var fields = 'nom,code,codesPostaux,codeDepartement';

    function fetchJson(url) {
      return fetch(url, opts).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    }
    function toOut(best) {
      if (!best || !best.code) return null;
      var code = best.code;
      if (/^132(0[1-9]|1[0-6])$/.test(code)) code = '13055';
      else if (/^751(0[1-9]|1[0-9]|20)$/.test(code)) code = '75056';
      else if (/^6938[1-9]$/.test(code)) code = '69123';
      var out = {
        code: code,
        nom: best.nom || nom,
        dept: best.codeDepartement || communeDeptOf(best) || String(code).slice(0, 2)
      };
      if (dept && String(out.dept).toUpperCase() !== dept && String(out.code).indexOf(dept) !== 0) {
        return null;
      }
      try { contourCacheSet(cacheKey, out, { kind: 'resolve', label: nom }); } catch (e2) {}
      return out;
    }

    // 1) CP officiel si possible
    var chain = Promise.resolve([]);
    if (cp5.length === 5) {
      chain = fetchJson('https://geo.api.gouv.fr/communes?nom=' + encodeURIComponent(nom)
        + '&codePostal=' + encodeURIComponent(cp5)
        + '&fields=' + fields + '&limit=8').then(function (arr) {
        if (Array.isArray(arr) && arr.length) return arr;
        return fetchJson('https://geo.api.gouv.fr/communes?codePostal=' + encodeURIComponent(cp5)
          + '&fields=' + fields + '&limit=5');
      });
    }

    return chain.then(function (arr) {
      var best = pickBestCommuneCandidate(arr, { nom: nom, cp: cp5, dept: dept });
      if (best) return toOut(best);
      // 2) CEDEX / CP inconnu : forcer le département (évite Vitrolles 05)
      if (dept) {
        return fetchJson('https://geo.api.gouv.fr/communes?nom=' + encodeURIComponent(nom)
          + '&codeDepartement=' + encodeURIComponent(dept)
          + '&fields=' + fields + '&limit=8').then(function (arr2) {
          return toOut(pickBestCommuneCandidate(arr2, { nom: nom, cp: cp5, dept: dept }));
        });
      }
      // 3) Dernier recours : nom seul, mais refuse si plusieurs homonymes exacts sans dept
      return fetchJson('https://geo.api.gouv.fr/communes?nom=' + encodeURIComponent(nom)
        + '&fields=' + fields + '&limit=8').then(function (arr3) {
        if (!Array.isArray(arr3) || !arr3.length) return null;
        var want = contourNormName(nom);
        var exact = arr3.filter(function (c) { return contourNormName(c.nom) === want; });
        if (exact.length > 1) return null; // ambigu (Vitrolles 05/13) — pas de guess
        return toOut(pickBestCommuneCandidate(arr3, { nom: nom, cp: cp5, dept: dept }));
      });
    }).catch(function () { return null; });
  }

  /**
   * Récupère les contours des communes d'un secteur.
   * Stratégie : résolution INSEE locale → cache canton versionné → paint progressif
   * → fetch unitaire (prioritaire) ; dept batch seulement si ≥6 manquantes.
   */
  function fetchCantonCommuneContours(cantonName, onProgress, signal) {
    var info = resolveCantonCommunes(cantonName);
    if (!info.villes || !info.villes.length) {
      return Promise.resolve({ type: 'FeatureCollection', features: [], resolved: [], fc: { type: 'FeatureCollection', features: [] } });
    }
    return mapPool(info.villes, CONTOUR_FETCH_CONCURRENCY, function (v) {
      var expectDept = String(v.dept || deptCodeFromCp(v.cp) || '').toUpperCase() || null;
      if (v.code) {
        // Département déduit du code INSEE (pas du hint client) pour détecter un mauvais cache
        var codeDept = communeDeptOf({ code: v.code });
        var okCode = !expectDept || !codeDept || codeDept === expectDept
          || /^132|^751|^6938/.test(String(v.code));
        if (okCode) {
          return Promise.resolve({
            ville: v,
            meta: { code: v.code, nom: v.ville, dept: expectDept || codeDept || String(v.code).slice(0, 2) }
          });
        }
        v.code = null; // homonyme / mauvais cache → re-résoudre
      }
      return resolveCommuneCode(v.ville, v.cp, signal, expectDept).then(function (meta) {
        if (!meta) return { ville: v, meta: null };
        v.code = meta.code;
        v.dept = v.dept || meta.dept;
        v.nomOfficiel = meta.nom;
        return { ville: v, meta: meta };
      });
    }).then(function (resolved) {
      var wanted = {};
      var byDept = {};
      var codesList = [];
      resolved.forEach(function (r) {
        if (!r || !r.meta || !r.meta.code) return;
        wanted[r.meta.code] = r;
        codesList.push(r.meta.code);
        var d = r.meta.dept || r.ville.dept || String(r.meta.code).slice(0, 2);
        if (!byDept[d]) byDept[d] = [];
        if (byDept[d].indexOf(r.meta.code) < 0) byDept[d].push(r.meta.code);
      });
      var uniqCodes = Object.keys(wanted).sort();
      var cantonKey = cantonCodesVersionKey(cantonName, uniqCodes);
      var cantonHit = contourCacheGet(cantonKey);
      if (cantonHit && cantonHit.geojson && cantonHit.geojson.features && cantonHit.geojson.features.length) {
        if (typeof onProgress === 'function') {
          try { onProgress(cantonHit.geojson, true); } catch (eP0) {}
        }
        return {
          fc: cantonHit.geojson,
          resolved: resolved,
          wanted: uniqCodes.length,
          fromCache: true,
          cantonKey: cantonKey
        };
      }

      var features = [];
      var have = {};
      uniqCodes.forEach(function (code) {
        var hit = contourCacheGet('commune:' + code);
        if (hit && hit.geojson) {
          features.push(hit.geojson);
          have[code] = true;
        }
      });
      if (typeof onProgress === 'function' && features.length) {
        try { onProgress({ type: 'FeatureCollection', features: features.slice() }, false); } catch (eP) {}
      }

      var missing = uniqCodes.filter(function (c) { return !have[c]; });
      // Priorité fetch unitaire (évite le gros payload département ~1.4 Mo / 2.5 s)
      function loadMissingUnitary() {
        return mapPool(missing, CONTOUR_FETCH_CONCURRENCY, function (code) {
          return fetchCommuneContourByCode(code, signal);
        }).then(function (arr) {
          arr.forEach(function (f) {
            if (!f) return;
            var c = f.properties && f.properties.code;
            if (!c || have[c]) return;
            have[c] = true;
            features.push(f);
          });
          if (typeof onProgress === 'function') {
            try { onProgress({ type: 'FeatureCollection', features: features.slice() }, false); } catch (e) {}
          }
        });
      }

      var loadPromise;
      if (!missing.length) {
        loadPromise = Promise.resolve();
      } else if (missing.length >= 6) {
        // Batch dept pour cantons très éclatés, puis unitary pour trous
        var deptCodes = Object.keys(byDept);
        loadPromise = mapPool(deptCodes, 2, function (dept) {
          var codes = (byDept[dept] || []).filter(function (c) { return !have[c]; });
          if (codes.length < 6) {
            return mapPool(codes, CONTOUR_FETCH_CONCURRENCY, function (code) {
              return fetchCommuneContourByCode(code, signal);
            }).then(function (arr) {
              arr.forEach(function (f) {
                if (!f) return;
                var c = f.properties && f.properties.code;
                if (!c || have[c]) return;
                have[c] = true;
                features.push(f);
              });
            });
          }
          return fetchDeptCommunesFc(dept, signal).then(function (fc) {
            if (!fc || !fc.features) {
              return mapPool(codes, CONTOUR_FETCH_CONCURRENCY, function (code) {
                return fetchCommuneContourByCode(code, signal);
              }).then(function (arr) {
                arr.forEach(function (f) {
                  if (!f) return;
                  var c = f.properties && f.properties.code;
                  if (!c || have[c]) return;
                  have[c] = true;
                  features.push(f);
                });
              });
            }
            var needSet = {};
            codes.forEach(function (c) { needSet[c] = true; });
            fc.features.forEach(function (f) {
              var c = f.properties && f.properties.code;
              if (!c || !needSet[c] || have[c]) return;
              have[c] = true;
              features.push(f);
            });
            if (typeof onProgress === 'function') {
              try { onProgress({ type: 'FeatureCollection', features: features.slice() }, false); } catch (e2) {}
            }
          });
        }).then(function () {
          var still = uniqCodes.filter(function (c) { return !have[c]; });
          if (!still.length) return;
          return mapPool(still, CONTOUR_FETCH_CONCURRENCY, function (code) {
            return fetchCommuneContourByCode(code, signal);
          }).then(function (arr) {
            arr.forEach(function (f) {
              if (!f) return;
              var c = f.properties && f.properties.code;
              if (!c || have[c]) return;
              have[c] = true;
              features.push(f);
            });
          });
        });
      } else {
        loadPromise = loadMissingUnitary();
      }

      return loadPromise.then(function () {
        var fc = { type: 'FeatureCollection', features: features };
        if (features.length) {
          try {
            contourCacheSet(cantonKey, fc, { kind: 'canton-fc', label: cantonName });
          } catch (eC) {}
        }
        if (typeof onProgress === 'function') {
          try { onProgress(fc, true); } catch (eF) {}
        }
        return { fc: fc, resolved: resolved, wanted: uniqCodes.length, cantonKey: cantonKey };
      });
    });
  }

  function fetchCommuneContour(ville, cp, signal, deptHint) {
    var canon = canonicalizeVilleForInsee(ville, cp);
    var dept = String(deptHint || canon.dept || deptCodeFromCp(cp) || '').toUpperCase() || null;
    if (canon.code) {
      return fetchCommuneContourByCode(canon.code, signal).then(function (feat) {
        if (!feat) return null;
        var cacheKey = 'ville:' + String(canon.ville || '').toLowerCase() + ':' + String(canon.cp || '') + ':' + (dept || '');
        try { contourCacheSet(cacheKey, feat, { kind: 'ville', label: canon.ville }); } catch (e) {}
        return feat;
      });
    }
    var nom = String(ville || '').trim();
    if (!nom || nom === 'Sans ville') return Promise.resolve(null);
    var cacheKey = 'ville:' + nom.toLowerCase() + ':' + String(cp || '') + ':' + (dept || '');
    var cached = contourCacheGet(cacheKey);
    if (cached) {
      var cachedDept = communeDeptOf(cached.geojson && cached.geojson.properties);
      if (!dept || !cachedDept || cachedDept === dept) return Promise.resolve(cached.geojson);
    }

    return resolveCommuneCode(nom, cp, signal, dept).then(function (meta) {
      if (meta && meta.code) return fetchCommuneContourByCode(meta.code, signal);
      return null;
    }).then(function (feat) {
      if (feat) {
        try { contourCacheSet(cacheKey, feat, { kind: 'ville', label: nom, approx: false }); } catch (e) {}
      }
      return feat;
    });
  }

  /** Convex hull (Andrew) sur points [lat,lng] → anneau fermé latlng. */
  function convexHullLatLng(points) {
    var pts = (points || []).map(function (p) {
      return { lat: +p[0], lng: +p[1] };
    }).filter(function (p) { return isFinite(p.lat) && isFinite(p.lng); });
    if (pts.length < 2) return null;
    pts.sort(function (a, b) { return a.lng - b.lng || a.lat - b.lat; });
    function cross(o, a, b) {
      return (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);
    }
    var lower = [];
    for (var i = 0; i < pts.length; i++) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) lower.pop();
      lower.push(pts[i]);
    }
    var upper = [];
    for (var j = pts.length - 1; j >= 0; j--) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[j]) <= 0) upper.pop();
      upper.push(pts[j]);
    }
    upper.pop();
    lower.pop();
    var hull = lower.concat(upper);
    if (hull.length < 3) {
      // Pad bbox
      var minLat = pts[0].lat, maxLat = pts[0].lat, minLng = pts[0].lng, maxLng = pts[0].lng;
      pts.forEach(function (p) {
        if (p.lat < minLat) minLat = p.lat;
        if (p.lat > maxLat) maxLat = p.lat;
        if (p.lng < minLng) minLng = p.lng;
        if (p.lng > maxLng) maxLng = p.lng;
      });
      var dLat = Math.max(0.01, (maxLat - minLat) * 0.15 + 0.004);
      var dLng = Math.max(0.01, (maxLng - minLng) * 0.15 + 0.004);
      return [
        [minLat - dLat, minLng - dLng],
        [minLat - dLat, maxLng + dLng],
        [maxLat + dLat, maxLng + dLng],
        [maxLat + dLat, minLng - dLng],
        [minLat - dLat, minLng - dLng]
      ];
    }
    var ring = hull.map(function (p) { return [p.lat, p.lng]; });
    ring.push(ring[0]);
    return ring;
  }

  function hullFeatureFromCantonPins(cantonName) {
    var name = String(cantonName || '').trim();
    var latlngs = [];
    try {
      withCoords(collectMapPoints()).forEach(function (p) {
        if (p && p.client && cantonOfClient(p.client) === name) {
          latlngs.push([+p.geo.lat, +p.geo.lng]);
        }
      });
    } catch (eP) {}
    if (!latlngs.length) {
      try {
        var clients = (DB && DB.getClients) ? (DB.getClients() || []) : [];
        clients.forEach(function (c) {
          if (cantonOfClient(c) !== name) return;
          var lat = +c.geoLat, lng = +c.geoLng;
          if (isFinite(lat) && isFinite(lng) && geoCoordsMatchDept(lat, lng, deptHintFromClient(c))) {
            latlngs.push([lat, lng]);
          }
        });
      } catch (eC) {}
    }
    if (!latlngs.length) return null;
    var ring = convexHullLatLng(latlngs);
    if (!ring || ring.length < 4) return null;
    // GeoJSON = [lng,lat]
    var coords = ring.map(function (ll) { return [ll[1], ll[0]]; });
    return {
      type: 'Feature',
      properties: { nom: name, approx: true, kind: 'hull' },
      geometry: { type: 'Polygon', coordinates: [coords] }
    };
  }

  function setContourStatus(msg, retryFn, soft) {
    var el = $('map-contour-status');
    if (!el) {
      try {
        var body = document.querySelector('#screen-map .map-body') || $('map-canvas') && $('map-canvas').parentNode;
        if (body) {
          el = document.createElement('div');
          el.id = 'map-contour-status';
          el.setAttribute('role', 'status');
          el.style.cssText = 'display:none;position:absolute;top:10px;left:10px;right:10px;z-index:45;background:rgba(17,20,24,.94);border:1px solid var(--border2);border-radius:10px;padding:8px 10px;font-size:11px;color:var(--text2);box-shadow:0 6px 18px rgba(0,0,0,.35);pointer-events:none;';
          body.appendChild(el);
        }
      } catch (e) {}
    }
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.innerHTML = ''; el.style.pointerEvents = 'none'; return; }
    el.style.display = 'block';
    el.style.pointerEvents = retryFn ? 'auto' : 'none';
    el.style.opacity = soft ? '0.92' : '1';
    el.innerHTML = '<span>' + String(msg).replace(/</g, '&lt;') + '</span>'
      + (retryFn ? ' <button type="button" id="map-contour-retry" style="margin-left:8px;background:none;border:none;color:var(--daf);font-weight:800;font-size:11px;cursor:pointer;text-decoration:underline;pointer-events:auto;">Réessayer</button>' : '');
    var btn = $('map-contour-retry');
    if (btn && retryFn) btn.onclick = function (e) { e.preventDefault(); retryFn(); };
  }

  function contourHasPaint() {
    try {
      return !!(MAP_STATE.contourLayer && MAP_STATE.contourLayer.getLayers && MAP_STATE.contourLayer.getLayers().length);
    } catch (e) { return false; }
  }

  function paintCantonFallbackHull(name, opts) {
    var hull = hullFeatureFromCantonPins(name);
    if (!hull) return false;
    paintContour(hull, {
      sector: true,
      approx: true,
      fit: opts && opts.fit !== false,
      forceFit: !!(opts && opts.forceFit)
    });
    MAP_STATE.contourSel = {
      kind: 'canton', key: name, label: name, sector: true, approx: true, communes: 0
    };
    setContourStatus('Contour approximatif (enveloppe des pins)', null, true);
    return true;
  }

  function scheduleContourPreload() {
    if (_contourPreloadDone) return;
    _contourPreloadDone = true;
    var run = function () {
      try {
        var idx = ensureCantonCommunesIndex();
        var names = Object.keys(idx.map || {}).slice(0, 8);
        var codes = {};
        names.forEach(function (n) {
          (idx.map[n].villes || []).forEach(function (v) {
            var canon = canonicalizeVilleForInsee(v.ville, v.cp);
            if (canon.code) codes[canon.code] = true;
            else if (v.code) codes[v.code] = true;
          });
        });
        var list = Object.keys(codes).slice(0, 24);
        mapPool(list, 2, function (code) {
          return fetchCommuneContourByCode(code);
        }).catch(function () {});
      } catch (e) {}
    };
    try {
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(function () { run(); }, { timeout: 8000 });
      } else {
        setTimeout(run, 2500);
      }
    } catch (e2) {
      setTimeout(run, 3000);
    }
  }

  function hideSamePointPick() {
    var box = $('map-same-point-pick');
    if (box) { box.classList.remove('show'); box.innerHTML = ''; }
  }
  function hideSelFilterBanner() {
    var b = $('map-sel-filter-banner');
    if (b) { b.classList.remove('show'); b.innerHTML = ''; }
  }
  function highlightListRow(sk) {
    sk = String(sk || '').replace(/^site:/, '');
    try {
      // Virtualisation MAP : amener la ligne dans la fenêtre avant query DOM
      try {
        if (typeof window._mapVirtEnsureClientVisible === 'function') {
          window._mapVirtEnsureClientVisible(sk);
        }
      } catch (eV) {}
      var root = $('map-sheet-list') || $('tours-list');
      if (!root) return null;
      var rows = root.querySelectorAll('.client-row[data-sk]');
      var hit = null;
      for (var i = 0; i < rows.length; i++) {
        var on = rows[i].getAttribute('data-sk') === sk;
        rows[i].classList.toggle('map-row-selected', on);
        if (on) hit = rows[i];
      }
      return hit;
    } catch (e) { return null; }
  }
  function clearListRowHighlights() {
    try {
      var root = $('map-sheet-list') || $('tours-list');
      if (!root) return;
      var rows = root.querySelectorAll('.client-row.map-row-selected');
      for (var i = 0; i < rows.length; i++) rows[i].classList.remove('map-row-selected');
    } catch (e) {}
  }
  function clearClientMapSelection(opts) {
    opts = opts || {};
    var prev = MAP_STATE.selectedKey;
    MAP_STATE.selectedKey = null;
    MAP_STATE._pendingListReveal = null;
    // Couper les retries ensureLatLng du zoom client (sinon combat « Voir carte »)
    if (prev || opts.cancelPinEnsure) {
      try { MAP_STATE._pinEnsureToken = (MAP_STATE._pinEnsureToken || 0) + 1; } catch (eT) {}
    }
    hideSamePointPick();
    hideSelFilterBanner();
    clearListRowHighlights();
    try {
      if (MAP_STATE._selPopup && MAP_STATE.map) MAP_STATE.map.closePopup(MAP_STATE._selPopup);
    } catch (eP) {}
    MAP_STATE._selPopup = null;
    if (MAP_STATE._selHighlight) {
      try {
        if (MAP_STATE.map) MAP_STATE.map.removeLayer(MAP_STATE._selHighlight);
      } catch (eH) {}
      MAP_STATE._selHighlight = null;
    }
    var panel = $('map-detail');
    if (panel && opts.hideDetail !== false) {
      panel.style.display = 'none';
      panel.innerHTML = '';
    }
    if (prev) {
      try { refreshMapMarkers(); } catch (eR) {}
      try { renderNearLists(); } catch (eN) {}
    }
    if (!opts.keepOverviewBtn) {
      try { syncVoirSelectionBtn(); } catch (eB) {}
    }
  }

  /** Points géocodés actuellement dans la « sélection » carte (filtres + étendue / focus). */
  function selectionMapPoints(pointsOpt) {
    return withCoords(pointsOpt || collectMapPoints()).filter(pointInMapExtent);
  }
  function selectionOverviewMaxZoom() {
    if (isHors13Mode()) return 8;
    if (MAP_STATE.mapFocusCanton) return 14;
    if ((MAP_STATE.mapExtent || '') === 'all') return 8;
    return 14;
  }
  function sheetListScrollEl() {
    return $('map-sheet-scroll') || $('map-lists');
  }
  function captureSheetScrollTop() {
    try {
      var el = sheetListScrollEl();
      return el ? (el.scrollTop || 0) : 0;
    } catch (e) { return 0; }
  }
  function restoreSheetScrollTop(top) {
    if (top == null) return;
    try {
      var el = sheetListScrollEl();
      if (!el) return;
      el.scrollTop = top;
      setTimeout(function () {
        try { if (el) el.scrollTop = top; } catch (e2) {}
      }, 40);
    } catch (e) {}
  }
  /**
   * Instantané avant zoom client : centre/zoom carte + scroll liste + empreinte bbox sélection.
   * Sert de référence pour « Voir toute la sélection » / ✕.
   */
  function captureSelectionOverview() {
    if (!MAP_STATE.map || !window.L) {
      MAP_STATE._selectionOverview = null;
      return null;
    }
    var pts = selectionMapPoints();
    var snap = {
      at: Date.now(),
      scrollTop: captureSheetScrollTop(),
      count: pts.length,
      center: null,
      zoom: null,
      bounds: null,
      maxZoom: selectionOverviewMaxZoom()
    };
    try {
      var c = MAP_STATE.map.getCenter();
      snap.center = { lat: +c.lat, lng: +c.lng };
      snap.zoom = MAP_STATE.map.getZoom();
    } catch (eC) {}
    try {
      if (pts.length >= 2) {
        var b = window.L.latLngBounds(pts.map(function (p) {
          return [+p.geo.lat, +p.geo.lng];
        }));
        if (b && b.isValid()) {
          snap.bounds = {
            south: b.getSouth(), west: b.getWest(),
            north: b.getNorth(), east: b.getEast()
          };
        }
      }
    } catch (eB) {}
    MAP_STATE._selectionOverview = snap;
    return snap;
  }
  function selectionOverviewBoundsFromSnap(snap) {
    if (!snap || !snap.bounds || !window.L) return null;
    try {
      var b = window.L.latLngBounds(
        [snap.bounds.south, snap.bounds.west],
        [snap.bounds.north, snap.bounds.east]
      );
      return b && b.isValid() ? b : null;
    } catch (e) { return null; }
  }
  /** Recadre la carte sur toute la sélection courante (hors client zoomé). */
  function fitCurrentSelectionBounds(opts) {
    opts = opts || {};
    if (!MAP_STATE.map || !window.L) return false;
    if (MAP_STATE.selectedKey && !opts.allowDuringSelect) return false;
    var snap = MAP_STATE._selectionOverview;
    var mz = (snap && snap.maxZoom != null) ? snap.maxZoom : selectionOverviewMaxZoom();
    var b = selectionOverviewBoundsFromSnap(snap);
    if (!b) {
      var pts = selectionMapPoints();
      if (pts.length >= 2) {
        try {
          b = window.L.latLngBounds(pts.map(function (p) {
            return [+p.geo.lat, +p.geo.lng];
          }));
          if (!(b && b.isValid())) b = null;
        } catch (eP) { b = null; }
      }
    }
    if (b) {
      fitMapBounds(b.pad(0.15), {
        animate: opts.animate !== false,
        maxZoom: mz,
        allowDuringSelect: !!opts.allowDuringSelect,
        includeDetail: false
      });
      return true;
    }
    // Repli : modes connus
    try {
      if (isHors13Mode()) { fitHors13Bounds(); return true; }
      if (MAP_STATE.mapFocusCanton && MAP_STATE.contourLayer) {
        // contour déjà présent — laisser paintContour ; sinon vue canton via points
      }
      if (MAP_STATE.myLat != null && !isHors13Mode() && (MAP_STATE.mapExtent || '') === 'radius') {
        setMapViewProgrammatic(
          [MAP_STATE.myLat, MAP_STATE.myLng],
          zoomForRadiusKm(MAP_STATE.radiusKm)
        );
        return true;
      }
      if (snap && snap.center && snap.zoom != null) {
        MAP_STATE._programmaticView = true;
        MAP_STATE.map.setView([snap.center.lat, snap.center.lng], snap.zoom, {
          animate: opts.animate !== false
        });
        setTimeout(function () { MAP_STATE._programmaticView = false; }, 450);
        return true;
      }
    } catch (eF) {}
    return false;
  }
  function positionVoirSelectionBtn() {
    var btn = $('map-voir-selection');
    if (!btn) return;
    try {
      var sheet = visibleSheetPadPx();
      var detail = visibleDetailPadPx();
      var gap = detail > 0 ? (detail + 12) : 10;
      btn.style.bottom = (sheet + gap) + 'px';
    } catch (e) {
      btn.style.bottom = '110px';
    }
  }
  function syncVoirSelectionBtn() {
    var btn = $('map-voir-selection');
    if (!btn) return;
    var n = 0;
    try {
      n = (MAP_STATE._selectionOverview && MAP_STATE._selectionOverview.count != null)
        ? MAP_STATE._selectionOverview.count
        : selectionMapPoints().length;
    } catch (eN) {}
    var show = !!(MAP_STATE.selectedKey && n >= 2);
    btn.classList.toggle('show', show);
    btn.setAttribute('aria-hidden', show ? 'false' : 'true');
    if (show) positionVoirSelectionBtn();
  }
  /**
   * Retour vue d’ensemble : désélection client, ferme petite fenêtre, recadre sélection,
   * conserve filtres / recherche / étendue et le scroll liste.
   */
  function restoreSelectionOverview(opts) {
    opts = opts || {};
    var snap = MAP_STATE._selectionOverview;
    var scrollTop = snap ? snap.scrollTop : captureSheetScrollTop();
    clearClientMapSelection({ hideDetail: true, keepOverviewBtn: true });
    try { fitCurrentSelectionBounds({ animate: opts.animate !== false }); } catch (eF) {}
    restoreSheetScrollTop(scrollTop);
    syncVoirSelectionBtn();
    try { positionMapDetailPanel(); } catch (eP) {}
    return true;
  }
  function ensureSheetAtLeastMid() {
    if (MAP_STATE.sheetHeight === 'full') return;
    if (MAP_STATE.sheetHeight !== 'mid') {
      MAP_STATE.sheetHeight = 'mid';
      syncSheetHeight();
      persistMapWorkView();
      onMapChromeHeightChanged();
    }
  }
  function resetFiltersToRevealClient() {
    try {
      MAP_STATE.visitFilter = [];
      MAP_STATE.planMask = 'neutral';
      MAP_STATE.projetMask = 'neutral';
      MAP_STATE.actifs = 'all';
      MAP_STATE.profil = '';
      MAP_STATE.vendeur = '';
      invalidatePinPassCache();
      persistMapWorkView();
    } catch (eM) {}
    try {
      if (typeof GF !== 'undefined') {
        if (typeof ensureToursMaskTriState === 'function') ensureToursMaskTriState();
        GF.toursMaskExclus = 'neutral';
        GF.toursMaskAccessible = 'neutral';
        GF.toursMaskSitesSec = 'neutral';
        GF.toursMaskSansFiche = 'neutral';
        GF.toursMaskPlanInclus = 'neutral';
        GF.toursFUrgent = 'neutral';
        GF.toursFProtocole = 'neutral';
        GF.toursTypeFilter = 'tous';
        GF.masquerFlotteNationaleTours = false;
        if (Array.isArray(GF.vendeursTours)) GF.vendeursTours = [];
      }
      if (typeof toursF !== 'undefined') toursF = 'all';
      if (typeof toursSearch !== 'undefined') toursSearch = '';
      try { window.toursSearch = ''; } catch (eW) {}
      var inp = $('tours-search'); if (inp) inp.value = '';
      var mapInp = $('map-search'); if (mapInp) mapInp.value = '';
      MAP_STATE.searchQ = '';
    } catch (eT) {}
    try { fillFilterOptions(); } catch (eF) {}
    try { if (typeof renderTours === 'function') renderTours(); } catch (eR) {}
    try { refreshAll(); } catch (eA) {}
    toastSafe('Filtres levés pour afficher le client');
  }
  function showSelFilterBanner(sk) {
    var b = $('map-sel-filter-banner');
    if (!b) return;
    b.classList.add('show');
    b.innerHTML = 'Client masqué par les filtres. '
      + '<button type="button" id="map-sel-clear-filters" class="gf-chip on" style="margin-left:6px;">Lever les filtres</button>';
    var btn = $('map-sel-clear-filters');
    if (btn) btn.onclick = function (e) {
      e.preventDefault();
      e.stopPropagation();
      resetFiltersToRevealClient();
      MAP_STATE._pendingListReveal = { sk: sk, at: Date.now() };
      setTimeout(function () { revealSelectedInSheet(sk, { retry: true }); }, 80);
    };
  }
  /** Déplie canton/ville, scroll + contour orange sur la ligne. */
  function revealSelectedInSheet(sk, opts) {
    opts = opts || {};
    sk = String(sk || '').replace(/^site:/, '');
    if (!sk) return;
    var p = findPoint('site:' + sk) || findPoint(sk);
    var c = p && p.client;
    var canton = (c && cantonOfClient(c)) || 'Sans canton';
    var villeRaw = String((c && c.ville) || '').trim() || 'Sans ville';
    var ville = (typeof window.villeDisplayOf === 'function')
      ? window.villeDisplayOf(villeRaw)
      : villeRaw;
    try {
      if (typeof toursExp !== 'undefined') {
        toursExp['c_' + canton] = true;
        if (typeof window.villeExpKey === 'function') {
          toursExp[window.villeExpKey(canton, villeRaw)] = true;
        } else {
          toursExp['v_' + canton + '_' + ville] = true;
        }
      }
    } catch (eE) {}
    MAP_STATE.sheetTab = 'list';
    syncSheetTabUi();
    ensureSheetAtLeastMid();
    MAP_STATE._pendingListReveal = { sk: sk, at: Date.now(), canton: canton, ville: ville };
    try { if (typeof renderTours === 'function') renderTours(); } catch (eR) {}
    // renderTours est async (setTimeout 0) — finalise via afterSheet + retries
    setTimeout(function () { finishListReveal(sk, opts); }, 60);
    setTimeout(function () { finishListReveal(sk, opts); }, 220);
    setTimeout(function () { finishListReveal(sk, opts); }, 500);
  }
  function finishListReveal(sk, opts) {
    sk = String(sk || '').replace(/^site:/, '');
    // D’abord scroll virtuel (index stable), puis highlight DOM
    var virtOk = false;
    try {
      if (typeof window._mapVirtEnsureClientVisible === 'function') {
        virtOk = !!window._mapVirtEnsureClientVisible(sk);
      }
    } catch (eV) { virtOk = false; }
    var row = highlightListRow(sk);
    if (row || virtOk) {
      hideSelFilterBanner();
      if (row) {
        try {
          row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (eS) {
          try { row.scrollIntoView(true); } catch (e2) {}
        }
      }
      MAP_STATE._pendingListReveal = null;
      return true;
    }
    if (opts && opts.retry) return false;
    // Pas trouvé → filtres
    showSelFilterBanner(sk);
    return false;
  }

  function showVilleContour(ville, cp, opts) {
    opts = opts || {};
    var nom = String(ville || '').trim();
    if (!nom) return;
    clearClientMapSelection({ hideDetail: true });
    var token = ++MAP_STATE.contourToken;
    var ctrl = beginContourAbort();
    var signal = ctrl && ctrl.signal;
    MAP_STATE.contourSel = { kind: 'ville', key: nom, label: nom, approx: false, pending: true };
    MAP_STATE.contourBusy = true;
    setContourStatus('Chargement contour…', null, true);
    var t0 = (typeof performance !== 'undefined') ? performance.now() : Date.now();
    // Paint immédiat si cache chaud
    var canon = canonicalizeVilleForInsee(nom, cp);
    var warm = null;
    if (canon.code) {
      var hit = contourCacheGet('commune:' + canon.code);
      if (hit && hit.geojson) warm = hit.geojson;
    }
    if (!warm) {
      var vHit = contourCacheGet('ville:' + nom.toLowerCase() + ':' + String(cp || ''));
      if (vHit && vHit.geojson) warm = vHit.geojson;
    }
    if (warm) {
      paintContour(warm, { approx: false, sector: false, fit: opts.fit !== false, forceFit: !!opts.forceFit });
      setContourStatus(null);
    }
    fetchCommuneContour(nom, cp, signal).then(function (gj) {
      if (token !== MAP_STATE.contourToken) return;
      MAP_STATE.contourBusy = false;
      if (!gj) {
        if (!contourHasPaint()) {
          clearContourLayers();
          MAP_STATE.contourSel = { kind: 'ville', key: nom, label: nom, failed: true };
          setContourStatus('Contour indisponible', function () {
            MAP_STATE.contourSel = null;
            showVilleContour(nom, cp, opts);
          }, true);
        }
        return;
      }
      MAP_STATE.contourSel = { kind: 'ville', key: nom, label: nom, approx: false };
      paintContour(gj, { approx: false, sector: false, fit: opts.fit !== false, forceFit: !!opts.forceFit });
      setContourStatus(null);
      MAP_STATE._lastContourMs = Math.round(((typeof performance !== 'undefined') ? performance.now() : Date.now()) - t0);
    }).catch(function () {
      if (token !== MAP_STATE.contourToken) return;
      MAP_STATE.contourBusy = false;
      if (!contourHasPaint()) {
        setContourStatus('Contour indisponible', function () {
          showVilleContour(nom, cp, opts);
        }, true);
      }
    });
  }

  function showCantonContour(canton, opts) {
    opts = opts || {};
    var name = String(canton || '').trim();
    if (!name || name === 'Sans canton') return;
    clearClientMapSelection({ hideDetail: true });
    var token = ++MAP_STATE.contourToken;
    var ctrl = beginContourAbort();
    var signal = ctrl && ctrl.signal;
    var info = resolveCantonCommunes(name);
    MAP_STATE.contourSel = {
      kind: 'canton',
      key: name,
      label: name,
      approx: false,
      sector: true,
      communes: (info.villes || []).length,
      pending: true
    };
    MAP_STATE.contourBusy = true;
    setContourStatus('Chargement contour…', null, true);
    var t0 = (typeof performance !== 'undefined') ? performance.now() : Date.now();
    if (!info.villes || !info.villes.length) {
      MAP_STATE.contourBusy = false;
      if (!paintCantonFallbackHull(name, opts)) {
        clearContourLayers();
        MAP_STATE.contourSel = { kind: 'canton', key: name, failed: true, communes: 0 };
        setContourStatus('Contour indisponible', function () {
          _cantonCommunesCache[name] = null;
          MAP_STATE.contourSel = null;
          showCantonContour(name, opts);
        }, true);
      }
      return;
    }

    // Tentative paint immédiat depuis cache canton / communes connues
    try {
      var preCodes = [];
      (info.villes || []).forEach(function (v) {
        var c = v.code || canonicalizeVilleForInsee(v.ville, v.cp).code;
        if (c) preCodes.push(c);
      });
      var preKey = cantonCodesVersionKey(name, preCodes);
      var preHit = contourCacheGet(preKey);
      if (preHit && preHit.geojson && preHit.geojson.features && preHit.geojson.features.length) {
        paintContour(preHit.geojson, {
          sector: true, approx: false, fit: opts.fit !== false, forceFit: !!opts.forceFit
        });
        setContourStatus(null);
      } else {
        var warmFeats = [];
        var seen = {};
        preCodes.forEach(function (code) {
          if (seen[code]) return;
          seen[code] = true;
          var h = contourCacheGet('commune:' + code);
          if (h && h.geojson) warmFeats.push(h.geojson);
        });
        if (warmFeats.length) {
          paintContour({ type: 'FeatureCollection', features: warmFeats }, {
            sector: true, approx: false, fit: false, forceFit: !!opts.forceFit
          });
        }
      }
    } catch (eWarm) {}

    var safetyTimer = setTimeout(function () {
      if (token !== MAP_STATE.contourToken) return;
      if (contourHasPaint()) {
        MAP_STATE.contourBusy = false;
        setContourStatus(null);
        return;
      }
      MAP_STATE.contourBusy = false;
      if (paintCantonFallbackHull(name, opts)) {
        MAP_STATE._lastContourMs = Math.round(((typeof performance !== 'undefined') ? performance.now() : Date.now()) - t0);
      }
    }, 4500);

    fetchCantonCommuneContours(name, function (fc, done) {
      if (token !== MAP_STATE.contourToken) return;
      if (!fc || !fc.features || !fc.features.length) return;
      paintContour(fc, {
        sector: true,
        approx: false,
        fit: !!done && opts.fit !== false,
        forceFit: !!opts.forceFit
      });
      if (!done) return;
      try { clearTimeout(safetyTimer); } catch (eT) {}
      MAP_STATE.contourBusy = false;
      MAP_STATE.contourSel = {
        kind: 'canton', key: name, label: name, sector: true,
        communes: fc.features.length
      };
      setContourStatus(null);
      MAP_STATE._lastContourMs = Math.round(((typeof performance !== 'undefined') ? performance.now() : Date.now()) - t0);
      MAP_STATE._lastContourCommunes = fc.features.length;
    }, signal).then(function (res) {
      if (token !== MAP_STATE.contourToken) return;
      try { clearTimeout(safetyTimer); } catch (eT2) {}
      MAP_STATE.contourBusy = false;
      var fc = res && res.fc;
      if (!fc || !fc.features || !fc.features.length) {
        if (contourHasPaint()) {
          setContourStatus(null);
          return;
        }
        if (paintCantonFallbackHull(name, opts)) {
          MAP_STATE._lastContourMs = Math.round(((typeof performance !== 'undefined') ? performance.now() : Date.now()) - t0);
          return;
        }
        clearContourLayers();
        MAP_STATE.contourSel = { kind: 'canton', key: name, failed: true, communes: 0 };
        setContourStatus('Contour indisponible', function () {
          MAP_STATE.contourSel = null;
          showCantonContour(name, opts);
        }, true);
        return;
      }
      MAP_STATE.contourSel = {
        kind: 'canton', key: name, label: name, sector: true,
        communes: fc.features.length, approx: false
      };
      paintContour(fc, { sector: true, approx: false, fit: opts.fit !== false, forceFit: !!opts.forceFit });
      setContourStatus(null);
      MAP_STATE._lastContourMs = Math.round(((typeof performance !== 'undefined') ? performance.now() : Date.now()) - t0);
      MAP_STATE._lastContourCommunes = fc.features.length;
      scheduleContourPreload();
    }).catch(function () {
      if (token !== MAP_STATE.contourToken) return;
      try { clearTimeout(safetyTimer); } catch (eT3) {}
      MAP_STATE.contourBusy = false;
      if (contourHasPaint()) return;
      if (paintCantonFallbackHull(name, opts)) return;
      MAP_STATE.contourSel = { kind: 'canton', key: name, failed: true };
      setContourStatus('Contour indisponible', function () {
        MAP_STATE.contourSel = null;
        showCantonContour(name, opts);
      }, true);
    });
  }

  /** Intent explicite depuis un clic en-tête (ouvre → trace, ferme → efface). Une seule sélection. */
  function applyContourIntent(intent) {
    _contourIntent = intent || null;
    if (!intent || intent.open === false) {
      clearMapContour();
      setContourStatus(null);
      return;
    }
    // Nouvelle sélection contour → remplace client + tracés précédents
    clearClientMapSelection({ hideDetail: true });
    if (intent.kind === 'ville') {
      showVilleContour(intent.key, intent.cp || null, { fit: true, forceFit: true });
      return;
    }
    if (intent.kind === 'canton') {
      showCantonContour(intent.key, { fit: true, forceFit: true });
    }
  }

  /**
   * Synchronise le contour avec l'état du volet (cantons/villes ouverts + focus).
   * Priorité : sélection client > intent clic > ville ouverte > canton focus / ouvert > effacement.
   */
  function syncContourFromSheet() {
    if (!isMapScreenActive()) return;

    // Sélection client active : pas de contour ville/canton
    if (MAP_STATE.selectedKey) {
      if (MAP_STATE.contourSel) clearMapContour();
      return;
    }

    // Intent clic prioritaire (et déjà traité) — ne pas écraser un failed sans nouvel intent
    if (_contourIntent && _contourIntent.open === false) {
      if (MAP_STATE.contourSel) clearMapContour();
      return;
    }
    if (_contourIntent && _contourIntent.open) {
      var sel = MAP_STATE.contourSel;
      var sameIntent = sel && sel.kind === _contourIntent.kind && sel.key === _contourIntent.key && !sel.failed && (sel.pending || contourHasPaint());
      if (!sameIntent) applyContourIntent(_contourIntent);
      return;
    }

    var openVille = null, openVilleCp = null, openCanton = null;
    try {
      if (typeof toursExp !== 'undefined' && toursExp) {
        Object.keys(toursExp).forEach(function (k) {
          if (!toursExp[k]) return;
          if (k.indexOf('v_') === 0) {
            var rest = k.slice(2);
            var us = rest.indexOf('_');
            if (us < 0) return;
            openVille = rest.slice(us + 1);
            openCanton = openCanton || rest.slice(0, us);
          } else if (k.indexOf('c_') === 0) {
            openCanton = openCanton || k.slice(2);
          }
        });
      }
    } catch (eExp) {}

    if (openVille && openVille !== 'Sans ville') {
      try {
        var clients = (DB && DB.getClients) ? (DB.getClients() || []) : [];
        var counts = {};
        var openKey = (typeof window.villeNormKey === 'function')
          ? window.villeNormKey(openVille)
          : String(openVille).toLowerCase();
        for (var i = 0; i < clients.length; i++) {
          var c = clients[i];
          var cv = String(c && c.ville || '').trim();
          if (!c || !cv) continue;
          var same = cv === openVille
            || (openKey && typeof window.villeNormKey === 'function' && window.villeNormKey(cv) === openKey);
          if (!same) continue;
          var cp = String(c.cp || c.codePostal || '').replace(/\s/g, '').slice(0, 5);
          if (cp.length === 5) counts[cp] = (counts[cp] || 0) + 1;
        }
        var bestCp = null, bestN = 0;
        Object.keys(counts).forEach(function (cpX) {
          if (counts[cpX] > bestN) { bestN = counts[cpX]; bestCp = cpX; }
        });
        openVilleCp = bestCp;
      } catch (eCp) {}
      var sameVille = MAP_STATE.contourSel && MAP_STATE.contourSel.kind === 'ville'
        && MAP_STATE.contourSel.key === openVille && !MAP_STATE.contourSel.failed
        && (MAP_STATE.contourSel.pending || contourHasPaint());
      if (!sameVille) showVilleContour(openVille, openVilleCp, { fit: true });
      return;
    }

    var focus = MAP_STATE.mapFocusCanton || openCanton || null;
    if (focus && focus !== 'Sans canton') {
      var sameCant = MAP_STATE.contourSel && MAP_STATE.contourSel.kind === 'canton'
        && MAP_STATE.contourSel.key === focus && !MAP_STATE.contourSel.failed
        && (MAP_STATE.contourSel.pending || contourHasPaint());
      if (!sameCant) showCantonContour(focus, { fit: true });
      return;
    }

    if (MAP_STATE.contourSel) clearMapContour();
    setContourStatus(null);
  }

  /** Déduit le canton « où je suis » = canton du client géocodé le plus proche. */
  function resolveMyCanton(pointsOpt) {
    if (MAP_STATE.myLat == null || MAP_STATE.myLng == null) return null;
    var pts = withCoords(pointsOpt || collectMapPoints());
    var best = null, bestD = Infinity;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (!p || p.kind !== 'site' || !p.client) continue;
      var d = haversineKm(MAP_STATE.myLat, MAP_STATE.myLng, +p.geo.lat, +p.geo.lng);
      if (d < bestD) { bestD = d; best = cantonOfClient(p.client); }
    }
    MAP_STATE.myCanton = best;
    return best;
  }

  var HORS13_DEPT_CODE = '13';
  var _dept13Geom = null;
  var _dept13Load = null;

  function isHors13Mode() {
    return MAP_STATE.radiusMode === 'hors_13';
  }
  function radiusThresholdKm() {
    return +MAP_STATE.radiusKm || 10;
  }
  /** Distance vs rayon actif (mode within uniquement). Sans coords → false. */
  function distMatchesRadius(dKm, kmOpt) {
    var km = kmOpt != null ? +kmOpt : radiusThresholdKm();
    if (!isFinite(dKm) || dKm < 0 || !isFinite(km) || km <= 0) return false;
    return dKm <= km;
  }
  function radiusChipLabel() {
    if (isHors13Mode()) return 'Rayon · Hors 13';
    return 'Rayon · ' + radiusThresholdKm() + ' km';
  }
  function recountHors13Unlocalized() {
    MAP_STATE.hors13Unlocalized = 0;
    if (!isHors13Mode()) return 0;
    try {
      var clients = (DB && DB.getClients) ? (DB.getClients() || []) : [];
      var n = 0;
      for (var i = 0; i < clients.length; i++) {
        if (clientInDept13Sync(clients[i], null) === null) n++;
      }
      MAP_STATE.hors13Unlocalized = n;
    } catch (eU) {}
    return MAP_STATE.hors13Unlocalized;
  }
  function radiusExtentMetaLabel() {
    if (isHors13Mode()) {
      var u = MAP_STATE.hors13Unlocalized || 0;
      return u > 0 ? ('Hors 13 · ' + u + ' sans loc.') : 'Hors 13';
    }
    return radiusThresholdKm() + ' km';
  }
  function deptIs13(code) {
    return !!(code && String(code) === HORS13_DEPT_CODE);
  }
  function pointInLngLatRing(lng, lat, ring) {
    if (!ring || ring.length < 3) return false;
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = +ring[i][0], yi = +ring[i][1];
      var xj = +ring[j][0], yj = +ring[j][1];
      var intersect = ((yi > lat) !== (yj > lat))
        && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }
  function pointInDeptGeometry(lng, lat, geom) {
    if (!geom || lat == null || lng == null) return false;
    var polys = geom.type === 'Polygon' ? [geom.coordinates]
      : (geom.type === 'MultiPolygon' ? geom.coordinates : []);
    for (var p = 0; p < polys.length; p++) {
      var rings = polys[p];
      if (!rings || !rings.length) continue;
      if (!pointInLngLatRing(lng, lat, rings[0])) continue;
      var inHole = false;
      for (var h = 1; h < rings.length; h++) {
        if (pointInLngLatRing(lng, lat, rings[h])) { inHole = true; break; }
      }
      if (!inHole) return true;
    }
    return false;
  }
  function ensureDept13Geom() {
    if (_dept13Geom) return Promise.resolve(_dept13Geom);
    if (_dept13Load) return _dept13Load;
    _dept13Load = fetch('./data/departements-1000m.geojson', { cache: 'force-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('dept geojson ' + r.status);
        return r.json();
      })
      .then(function (fc) {
        var out = [];
        (fc.features || []).forEach(function (f) {
          var code = f && f.properties && f.properties.code;
          if (deptIs13(code) && f.geometry) out.push(f.geometry);
        });
        _dept13Geom = out;
        return out;
      })
      .catch(function () {
        _dept13Geom = [];
        return _dept13Geom;
      });
    return _dept13Load;
  }
  function deptHintFromClient(c) {
    try {
      var d = deptCodeFromClient(c);
      if (d) return d;
    } catch (e0) {}
    try {
      if (c && (c.cp || c.codePostal)) return deptCodeFromCp(c.cp || c.codePostal);
    } catch (e1) {}
    return null;
  }
  function geoLatLngOfClient(c, geoOpt) {
    var deptH = deptHintFromClient(c);
    if (geoOpt && geoOpt.status === 'ok' && isFinite(+geoOpt.lat) && isFinite(+geoOpt.lng)
      && geoCoordsMatchDept(+geoOpt.lat, +geoOpt.lng, deptH)) {
      return { lat: +geoOpt.lat, lng: +geoOpt.lng };
    }
    if (c && c.geoLat != null && c.geoLng != null && isFinite(+c.geoLat) && isFinite(+c.geoLng)
      && geoCoordsMatchDept(+c.geoLat, +c.geoLng, deptH)) {
      return { lat: +c.geoLat, lng: +c.geoLng };
    }
    try {
      var sk = siteKeyOf(c);
      var g = getGeoCache()['site:' + sk];
      if (g && g.status === 'ok' && isFinite(+g.lat) && isFinite(+g.lng)
        && geoCoordsMatchDept(+g.lat, +g.lng, deptH)) {
        return { lat: +g.lat, lng: +g.lng };
      }
    } catch (e) {}
    return null;
  }
  /**
   * true = dans le 13 ; false = hors 13 ; null = non localisé (CP + coords absents / poly pas prêt).
   */
  function clientInDept13Sync(c, geoOpt) {
    var dept = deptCodeFromClient(c);
    if (dept) return deptIs13(dept);
    var ll = geoLatLngOfClient(c, geoOpt);
    if (!ll || !_dept13Geom || !_dept13Geom.length) return null;
    for (var i = 0; i < _dept13Geom.length; i++) {
      if (pointInDeptGeometry(ll.lng, ll.lat, _dept13Geom[i])) return true;
    }
    return false;
  }
  /** Hors 13 affichable : localisé et hors département 13. Non localisés exclus. */
  function clientIsHors13(c, geoOpt) {
    var sk = '';
    try { sk = siteKeyOf(c) || ''; } catch (e) { sk = ''; }
    if (sk && !geoOpt) {
      if (!MAP_STATE._hors13Cache) MAP_STATE._hors13Cache = Object.create(null);
      if (MAP_STATE._hors13Cache[sk] != null) return MAP_STATE._hors13Cache[sk];
    }
    var inn = clientInDept13Sync(c, geoOpt);
    var out = inn === false;
    if (sk && !geoOpt) MAP_STATE._hors13Cache[sk] = out;
    return out;
  }
  function pointInRadius(p, lat, lng, km) {
    if (lat == null || lng == null || !p || !p.geo || p.geo.status !== 'ok') return false;
    var d = haversineKm(lat, lng, +p.geo.lat, +p.geo.lng);
    return distMatchesRadius(d, km != null ? km : MAP_STATE.radiusKm);
  }

  function pointInMapExtent(p) {
    // Focus « Voir carte » : pins du canton sélectionné seulement (liste non filtrée)
    if (MAP_STATE.mapFocusCanton) {
      if (p.client) return cantonOfClient(p.client) === MAP_STATE.mapFocusCanton;
      return false;
    }
    var mode = MAP_STATE.mapExtent || 'radius';
    // Ancien état coincé 'canton' sans focus → traiter comme rayon
    if (mode === 'canton') mode = 'radius';
    if (mode === 'all') return true;
    if (mode === 'radius') {
      if (isHors13Mode()) {
        return !!(p.client && clientIsHors13(p.client, p.geo));
      }
      var lat = MAP_STATE.searchActive ? MAP_STATE.searchLat : MAP_STATE.myLat;
      var lng = MAP_STATE.searchActive ? MAP_STATE.searchLng : MAP_STATE.myLng;
      if (lat == null) return true; // pas encore de GPS → ne rien masquer
      return pointInRadius(p, lat, lng, radiusThresholdKm());
    }
    return true;
  }

  /**
   * Filtre liste + KPI sur la portée voulue (Rayon / Tout / Hors 13).
   * Jamais sur le focus canton (« Voir carte ») — la liste garde TOUS les cantons.
   * Cache par site + clé d'étendue (rayon/GPS/mode).
   */
  function passesSheetExtent(c) {
    var mode = MAP_STATE.mapExtent || 'radius';
    // Ignore focus / ancien mapExtent='canton' pour la liste
    if (mode === 'canton') mode = 'radius';
    if (mode === 'all') return true;
    var sk = siteKeyOf(c) || '';
    var ek = extentPassCacheKey();
    if (!MAP_STATE._extentPassCache || MAP_STATE._extentPassCache.key !== ek) {
      MAP_STATE._extentPassCache = { key: ek, set: Object.create(null) };
    }
    if (sk && MAP_STATE._extentPassCache.set[sk] != null) {
      return !!MAP_STATE._extentPassCache.set[sk];
    }
    var ok = passesSheetExtentUncached(c, mode, sk);
    if (sk) MAP_STATE._extentPassCache.set[sk] = ok ? 1 : 0;
    return ok;
  }
  function passesSheetExtentUncached(c, mode, sk) {
    if (isHors13Mode()) {
      return clientIsHors13(c, null);
    }
    // radius: sites avec coords dans le rayon, sans coords → exclus
    // Ne considère que les adresses de prospection OUI (principale et/ou compl.)
    if (MAP_STATE.myLat == null && !(MAP_STATE.searchActive && MAP_STATE.searchLat != null)) return true;
    sk = sk || siteKeyOf(c);
    var cache = getGeoCache();
    var lat0 = MAP_STATE.searchActive ? MAP_STATE.searchLat : MAP_STATE.myLat;
    var lng0 = MAP_STATE.searchActive ? MAP_STATE.searchLng : MAP_STATE.myLng;
    var rKm = radiusThresholdKm();
    var deptH = deptHintFromClient(c);
    function within(geo) {
      if (!(geo && geo.status === 'ok' && isFinite(+geo.lat) && isFinite(+geo.lng))) return false;
      if (!geoCoordsMatchDept(+geo.lat, +geo.lng, deptH)) return false;
      var d = haversineKm(lat0, lng0, +geo.lat, +geo.lng);
      return distMatchesRadius(d, rKm);
    }
    var mainOui = true;
    try {
      if (typeof window.getSiteAdresseProspection === 'function') mainOui = !!window.getSiteAdresseProspection(sk);
    } catch (eM) { mainOui = true; }
    if (mainOui) {
      var geo = cache['site:' + sk] || null;
      if ((!geo || geo.status !== 'ok') && c.geoLat != null && c.geoLng != null
        && geoCoordsMatchDept(+c.geoLat, +c.geoLng, deptH)) {
        geo = { lat: +c.geoLat, lng: +c.geoLng, status: 'ok' };
      }
      if (within(geo)) return true;
    }
    var extras = extrasFor(sk);
    for (var xi = 0; xi < extras.length; xi++) {
      var xa = extras[xi] || {};
      var xOui = true;
      try {
        if (typeof window.getExtraAdresseProspection === 'function') xOui = !!window.getExtraAdresseProspection(xa);
        else if (xa.prospection === false) xOui = false;
      } catch (eX) { xOui = true; }
      if (!xOui) continue;
      var xg = cache['extra:' + sk + ':' + xi] || null;
      if ((!xg || xg.status !== 'ok') && xa.lat != null && xa.lng != null) {
        xg = { lat: +xa.lat, lng: +xa.lng, status: 'ok' };
      }
      if (within(xg)) return true;
    }
    return false;
  }

  function collectMapPoints() {
    var clients = [];
    // Réutilise la session géocode si un batch tourne (évite re-parse localStorage)
    if (MAP_STATE.geocodeBusy && GEO_WRITE.clients) clients = GEO_WRITE.clients;
    else {
      try { clients = (DB && DB.getClients) ? (DB.getClients() || []) : []; } catch (e) { clients = []; }
    }
    var points = [];
    var st = (MAP_STATE.geocodeBusy && GEO_WRITE.settings) ? GEO_WRITE.settings : getSettings();
    // geoCache vit en IDB (_geoMem via getGeoCache) depuis stockage — settings.geoCache
    // est souvent vidé après migration. Ne jamais lire uniquement st.geoCache sinon
    // tous les pins sans geoLat client disparaissent + storm de re-géocodage.
    var cache = {};
    try {
      if (MAP_STATE.geocodeBusy && GEO_WRITE.geoCache && typeof GEO_WRITE.geoCache === 'object') {
        cache = GEO_WRITE.geoCache;
      } else {
        cache = getGeoCache();
      }
    } catch (eCache) {
      cache = (st && st.geoCache && typeof st.geoCache === 'object') ? st.geoCache : {};
    }
    if (!cache || typeof cache !== 'object') cache = {};
    var etatMap = (st && st.siteEtatProspection && typeof st.siteEtatProspection === 'object') ? st.siteEtatProspection : {};
    var extrasRoot = (st && st.extraAddresses && typeof st.extraAddresses === 'object') ? st.extraAddresses : null;

    for (var i = 0; i < clients.length; i++) {
      var c = clients[i];
      if (!c || !passesFilters(c)) continue;
      var sk = siteKeyOf(c);
      if (!sk) continue;
      // Early-out étendue avant construction lourde du point (extras / visit / icône)
      // Focus canton : ne garder que ce canton sur les pins (liste non concernée ici)
      if (MAP_STATE.mapFocusCanton) {
        if (cantonOfClient(c) !== MAP_STATE.mapFocusCanton) continue;
      } else {
        var extMode = MAP_STATE.mapExtent || 'radius';
        if (extMode === 'canton') extMode = 'radius';
        if (extMode === 'radius') {
          if (!passesSheetExtent(c)) continue;
        }
      }
      var main = clientMainAddress(c);
      var ck = 'site:' + sk;
      var addrKey = addrKeyFromParts(main.adresse, main.cp, main.ville);
      var geo = cache[ck] || null;
      var deptH = deptHintFromClient(c);
      // Lecture : ignorer coords aberrantes (hors France / hors département) — pas d’affichage pin
      if (geo && geo.status === 'ok' && !geoEntryCoordsValid(geo, deptH)) geo = null;
      if (!geo && c.geoLat != null && c.geoLng != null && c.geoAddrKey === addrKey) {
        var seed = { lat: +c.geoLat, lng: +c.geoLng, at: c.geoAt, score: c.geoScore, quality: c.geoQuality, addrKey: c.geoAddrKey, status: 'ok' };
        if (geoEntryCoordsValid(seed, deptH)) geo = seed;
      }
      var extras = extrasRoot
        ? (extrasRoot[sk] || [])
        : extrasFor(sk);
      // Adresse de prospection : absence = OUI ; seules les OUI vont sur la MAP.
      // Lecture locale sur `st` (déjà chargé) — fail-open, pas d’appel getAppSettings/N.
      var mainProspectOui = true;
      try {
        var prospMap = (st && st.siteAdresseProspection && typeof st.siteAdresseProspection === 'object'
          && !Array.isArray(st.siteAdresseProspection)) ? st.siteAdresseProspection : null;
        if (prospMap && Object.prototype.hasOwnProperty.call(prospMap, sk)) {
          if (typeof window.isAdresseProspectionOui === 'function') {
            mainProspectOui = !!window.isAdresseProspectionOui(prospMap[sk]);
          } else {
            var pv = prospMap[sk];
            if (pv === false || pv === 0) mainProspectOui = false;
            else {
              var ps = String(pv == null ? '' : pv).trim().toLowerCase();
              if (ps === 'non' || ps === 'no' || ps === '0' || ps === 'false' || ps === 'off') mainProspectOui = false;
            }
          }
        }
      } catch (eP) { mainProspectOui = true; }
      var prospectExtras = [];
      for (var je = 0; je < extras.length; je++) {
        var ae = extras[je] || {};
        var extraOui = true;
        try {
          if (typeof window.getExtraAdresseProspection === 'function') {
            extraOui = !!window.getExtraAdresseProspection(ae);
          } else if (Object.prototype.hasOwnProperty.call(ae, 'prospection')) {
            var ev = ae.prospection;
            if (ev === false || ev === 0) extraOui = false;
            else {
              var es = String(ev == null ? '' : ev).trim().toLowerCase();
              if (es === 'non' || es === 'no' || es === '0' || es === 'false' || es === 'off') extraOui = false;
            }
          }
        } catch (eE) { extraOui = true; }
        if (extraOui) prospectExtras.push({ idx: je, addr: ae });
      }
      var hasExtra = prospectExtras.length > 0;
      // Réutilise statut / visite / projet une seule fois pour site + extras (évite N× getAppSettings)
      var visit;
      try {
        var rawEtat = etatMap[sk] || (c && c.etatProspection) || '';
        if (typeof visitStatusMeta === 'function') {
          var vm = visitStatusMeta(typeof normalizeEtatProspection === 'function' ? normalizeEtatProspection(rawEtat) : rawEtat);
          visit = { key: vm.key || '', label: vm.label || '—', color: vm.color || 'var(--text3)', value: vm.value || '', marker: vm.marker || null, barred: !!vm.barred };
        } else {
          visit = visitOfClient(c, sk);
        }
      } catch (eVis) { visit = visitOfClient(c, sk); }
      var status = statusOfClient(c);
      var hasProjet = clientHasProjet(c, sk);
      if (mainProspectOui) {
        points.push({
          key: ck, kind: 'site', sk: sk, client: c,
          label: c.nom || 'Client',
          subLabel: 'Adresse principale',
          address: main.line,
          wazeAddress: main.line || c.ville || '',
          adresse: main.adresse, cp: main.cp, ville: main.ville,
          addrKey: addrKey,
          siret: c.siret || '', tva: c.tva || '', tel: c.tel || '',
          status: status, visit: visit, hasProjet: hasProjet, geo: geo, extraIdx: null, hasExtra: hasExtra
        });
      }

      for (var j = 0; j < prospectExtras.length; j++) {
        var pe = prospectExtras[j];
        var a = pe.addr || {};
        var ek = 'extra:' + sk + ':' + pe.idx;
        var eg = cache[ek] || null;
        if (eg && eg.status === 'ok' && !geoEntryCoordsValid(eg, deptH)) eg = null;
        var gps = parseGpsText(a.address);
        if (!eg && gps && geoCoordsMatchDept(gps.lat, gps.lng, deptH)) {
          eg = { lat: gps.lat, lng: gps.lng, at: Date.now(), score: 1, quality: 'gps', addrKey: String(a.address || ''), status: 'ok' };
        }
        if (!eg && a.lat != null && a.lng != null && geoCoordsMatchDept(+a.lat, +a.lng, deptH)) {
          eg = { lat: +a.lat, lng: +a.lng, at: a.geoAt || Date.now(), score: a.geoScore || 1, quality: a.geoQuality || 'stored', addrKey: String(a.address || ''), status: 'ok' };
        }
        points.push({
          key: ek, kind: 'extra', sk: sk, client: c,
          label: c.nom || 'Client',
          subLabel: a.label || ('Adresse compl. #' + (pe.idx + 1)),
          address: a.address || '',
          wazeAddress: a.address || '',
          adresse: a.address || '', cp: '', ville: '',
          addrKey: String(a.address || '').toLowerCase().replace(/\s+/g, ' ').trim(),
          siret: c.siret || '', tva: c.tva || '', tel: c.tel || '',
          status: status, visit: visit, hasProjet: hasProjet, geo: eg, extraIdx: pe.idx, hasExtra: true
        });
      }
    }
    return points;
  }

  function withCoords(points) {
    return points.filter(function (p) {
      if (!(p.geo && p.geo.status === 'ok' && isFinite(+p.geo.lat) && isFinite(+p.geo.lng))) return false;
      var d = null;
      try { d = deptHintFromClient(p.client) || deptCodeFromCp(p.cp) || null; } catch (eW) { d = null; }
      return geoCoordsMatchDept(+p.geo.lat, +p.geo.lng, d);
    });
  }
  function pointsNeedingGeocode(points) {
    return points.filter(function (p) {
      if (!p.address && !(p.adresse || p.ville)) return false;
      var g = p.geo;
      var d = null;
      try { d = deptHintFromClient(p.client) || deptCodeFromCp(p.cp) || null; } catch (eN) { d = null; }
      // Coords OK mais hors zone → à regéocoder (lecture les ignore déjà)
      if (g && g.status === 'ok' && g.lat != null && g.addrKey === p.addrKey) {
        if (geoCoordsMatchDept(+g.lat, +g.lng, d)) return false;
        return true;
      }
      if (g && g.status === 'fail' && g.addrKey === p.addrKey) return false;
      return true;
    });
  }
  function failedAddresses(points) {
    // Toujours partir des points carte (évite failedAddresses() sans args → throw
    // puis repli erroné sur geocodeProgress.fails → faux « N introuvables »).
    if (!points) {
      try { points = collectMapPoints(); } catch (eC) { points = []; }
    }
    if (!points || !points.length) return [];
    return points.filter(function (p) {
      return p.geo && p.geo.status === 'fail' && p.geo.addrKey === p.addrKey;
    });
  }
  function nearFrom(lat, lng, points) {
    if (lat == null || lng == null) return [];
    var r = radiusThresholdKm(), hors = isHors13Mode(), out = [];
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (!p.geo || p.geo.status !== 'ok') continue;
      if (hors) {
        if (!(p.client && clientIsHors13(p.client, p.geo))) continue;
      } else {
        var d0 = haversineKm(lat, lng, +p.geo.lat, +p.geo.lng);
        if (d0 > r) continue;
      }
      var d = haversineKm(lat, lng, +p.geo.lat, +p.geo.lng);
      out.push(Object.assign({}, p, { distanceKm: d }));
    }
    out.sort(function (a, b) { return a.distanceKm - b.distanceKm; });
    return out;
  }

  /* ---------- Géocodage ---------- */
  function featureToBanResult(f, query) {
    if (!f || !f.geometry || !f.geometry.coordinates) return null;
    var score = (f.properties && f.properties.score != null) ? +f.properties.score : 0;
    var label = (f.properties && (f.properties.label || f.properties.name)) || query;
    return {
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0],
      score: score,
      quality: score >= 0.8 ? 'bon' : (score >= 0.5 ? 'moyen' : 'faible'),
      source: 'ban',
      label: label,
      postcode: f.properties && f.properties.postcode,
      citycode: f.properties && f.properties.citycode,
      city: f.properties && (f.properties.city || f.properties.municipality)
    };
  }
  function geocodeBan(query, opts) {
    opts = opts || {};
    var cp5 = String(opts.postcode || '').replace(/\s/g, '').slice(0, 5);
    var dept = String(opts.dept || deptCodeFromCp(cp5) || '').toUpperCase() || null;
    var base = 'https://api-adresse.data.gouv.fr/search/?q=' + encodeURIComponent(query) + '&limit=5';

    function pickFromData(data) {
      var feats = (data && data.features) || [];
      if (!feats.length) return null;
      var pool = feats;
      if (dept) {
        var filtered = feats.filter(function (f) { return banFeatureMatchesDept(f.properties || {}, dept); });
        if (filtered.length) pool = filtered;
        else return null; // aucun résultat dans le département attendu
      }
      return featureToBanResult(pool[0], query);
    }
    function run(withPostcode) {
      var url = base;
      if (withPostcode && cp5.length === 5) url += '&postcode=' + encodeURIComponent(cp5);
      return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) {
        if (!r.ok) throw new Error('BAN ' + r.status);
        return r.json();
      }).then(pickFromData);
    }
    // CP officiel d’abord ; si CEDEX/inconnu (ex. 13741) → retry sans postcode mais filtre dept
    return run(cp5.length === 5).then(function (hit) {
      if (hit) return hit;
      if (cp5.length === 5) return run(false);
      return null;
    });
  }
  /** Bbox France métropolitaine + Corse (approx). */
  function geoCoordsInFrance(lat, lng) {
    lat = +lat; lng = +lng;
    if (!isFinite(lat) || !isFinite(lng)) return false;
    // Lat/lng inversés typiques (ex. 5.37, 43.29) → hors France « normale »
    if (Math.abs(lat) <= 12 && Math.abs(lng) >= 40 && Math.abs(lng) <= 52) return false;
    if (lat < 41.2 || lat > 51.2) return false;
    if (lng < -5.5 || lng > 9.8) return false;
    return true;
  }
  /** Bboxes grossières par département (anti-dispersion hors zone). */
  var GEO_DEPT_BBOX = {
    '13': { minLat: 43.05, maxLat: 43.95, minLng: 4.55, maxLng: 5.85 },
    '83': { minLat: 42.85, maxLat: 43.85, minLng: 5.55, maxLng: 6.95 },
    '84': { minLat: 43.55, maxLat: 44.55, minLng: 4.55, maxLng: 5.85 },
    '04': { minLat: 43.65, maxLat: 44.75, minLng: 5.45, maxLng: 6.95 },
    '05': { minLat: 44.35, maxLat: 45.15, minLng: 5.85, maxLng: 7.15 },
    '06': { minLat: 43.45, maxLat: 44.15, minLng: 6.65, maxLng: 7.55 }
  };
  function geoCoordsMatchDept(lat, lng, dept) {
    if (!geoCoordsInFrance(lat, lng)) return false;
    var d = String(dept || '').toUpperCase();
    if (!d) return true;
    var b = GEO_DEPT_BBOX[d];
    if (!b) return true; // dept inconnu : France suffit
    return lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;
  }
  function geoEntryCoordsValid(entry, deptHint) {
    if (!entry || entry.status !== 'ok') return true; // fail/vide : pas de coords à valider
    var lat = entry.lat, lng = entry.lng;
    if (lat == null || lng == null) return false;
    return geoCoordsMatchDept(+lat, +lng, deptHint);
  }
  window.v2GeoCoordsInFrance = geoCoordsInFrance;
  window.v2GeoCoordsMatchDept = geoCoordsMatchDept;
  window.v2GeoEntryCoordsValid = geoEntryCoordsValid;

  function geocodeNominatim(query, opts) {
    opts = opts || {};
    var dept = String(opts.dept || '').toUpperCase() || null;
    var q = query;
    if (dept && String(query).indexOf(dept) < 0) q = query + ' ' + dept;
    var wait = Math.max(0, 1100 - (Date.now() - NOMINATIM_LAST));
    return new Promise(function (resolve) { setTimeout(resolve, wait); }).then(function () {
      NOMINATIM_LAST = Date.now();
      // France uniquement (plus be/lu/ch) — évite pins hors pays
      var url = 'https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&countrycodes=fr&q=' + encodeURIComponent(q);
      return fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'COMMERCEboxV2/MAP (GCA Trucks; contact: pepin1212@github)',
          Referer: location.origin || 'https://pepin1212.github.io/GCA-Trucks-COMMERCEbox/'
        }
      });
    }).then(function (r) {
      if (!r.ok) throw new Error('Nominatim ' + r.status);
      return r.json();
    }).then(function (arr) {
      if (!arr || !arr.length) return null;
      var hit = null;
      if (dept) {
        // Exiger un CP du bon département (ne plus accepter !pc)
        var filtered = arr.filter(function (h) {
          var a = h.address || {};
          var pc = String(a.postcode || '').replace(/\s/g, '');
          return pc && deptCodeFromCp(pc) === dept;
        });
        if (!filtered.length) return null;
        hit = filtered[0];
      } else {
        hit = arr[0];
      }
      var lat = parseFloat(hit.lat), lng = parseFloat(hit.lon);
      if (!geoCoordsMatchDept(lat, lng, dept)) return null;
      return {
        lat: lat, lng: lng,
        score: hit.importance != null ? +hit.importance : 0.5,
        quality: 'nominatim', source: 'nominatim',
        label: hit.display_name || query,
        postcode: hit.address && hit.address.postcode
      };
    });
  }
  function geocodeQuery(query, opts) {
    opts = opts || {};
    var gps = parseGpsText(query);
    if (gps) {
      var deptG = String(opts.dept || deptCodeFromCp(opts.postcode) || '').toUpperCase() || null;
      if (!geoCoordsMatchDept(gps.lat, gps.lng, deptG)) return Promise.resolve(null);
      return Promise.resolve(Object.assign({ label: query }, gps));
    }
    return geocodeBan(query, opts).catch(function () { return null; }).then(function (ban) {
      if (ban && ban.score >= 0.4) return ban;
      return geocodeNominatim(query, opts).catch(function () { return ban; }).then(function (nom) {
        return nom || ban || null;
      });
    }).then(function (res) {
      if (!res) return null;
      var dept = String(opts.dept || deptCodeFromCp(opts.postcode) || '').toUpperCase() || null;
      if (!dept) {
        return geoCoordsInFrance(res.lat, res.lng) ? res : null;
      }
      // Rejet si le hit BAN/Nominatim sort du département du CP client
      if (res.postcode && deptCodeFromCp(res.postcode) && deptCodeFromCp(res.postcode) !== dept) return null;
      if (res.citycode && String(res.citycode).indexOf(dept) !== 0 && !/^(2A|2B)/i.test(res.citycode)) return null;
      if (!geoCoordsMatchDept(res.lat, res.lng, dept)) return null;
      return res;
    });
  }
  function geocodeOne(p) {
    var cp = p.cp || (p.client && (p.client.cp || p.client.codePostal)) || '';
    var ville = p.ville || (p.client && p.client.ville) || '';
    var q = p.address || [p.adresse || (p.client && p.client.adresse), cp, ville].filter(Boolean).join(' ');
    if (!q) return Promise.resolve(null);
    var dept = deptCodeFromClient(p.client) || deptCodeFromCp(cp);
    return geocodeQuery(q, { postcode: String(cp || '').replace(/\s/g, '').slice(0, 5), dept: dept }).then(function (res) {
      if (res) return res;
      // Relance contrainte : ville + CP/dept seuls (évite homonyme hors département)
      if (ville && dept) {
        var q2 = [ville, cp || dept].filter(Boolean).join(' ');
        return geocodeQuery(q2, { postcode: String(cp || '').replace(/\s/g, '').slice(0, 5), dept: dept });
      }
      return null;
    });
  }
  function writeGeoResult(p, result) {
    if (isReadOnly()) return false;
    if (!GEO_WRITE.settings) beginGeoWriteSession();
    // Garde anti-corruption : ne jamais écrire de coords hors France / hors département attendu
    if (result) {
      var deptW = null;
      try {
        deptW = deptCodeFromClient(p && p.client) || deptCodeFromCp(p && (p.cp || (p.client && (p.client.cp || p.client.codePostal)))) || null;
      } catch (eD) { deptW = null; }
      if (!geoCoordsMatchDept(result.lat, result.lng, deptW)) {
        result = null;
      }
    }
    var entry = result ? {
      lat: result.lat, lng: result.lng, at: Date.now(),
      score: result.score != null ? result.score : null,
      quality: result.quality || result.source || '',
      addrKey: p.addrKey, status: 'ok'
    } : {
      lat: null, lng: null, at: Date.now(), score: null, quality: '',
      addrKey: p.addrKey, status: 'fail'
    };
    if (typeof window.v2GeoCacheSetEntry === 'function') {
      window.v2GeoCacheSetEntry(p.key, entry);
      GEO_WRITE.geoDirty = true;
    } else {
      var st = GEO_WRITE.settings || getSettings();
      if (!st.geoCache) st.geoCache = {};
      st.geoCache[p.key] = entry;
      GEO_WRITE.settingsDirty = true;
    }
    p.geo = entry;

    if (p.kind === 'site' && result) {
      try {
        var clients = GEO_WRITE.clients || (DB.getClients() || []);
        GEO_WRITE.clients = clients;
        for (var i = 0; i < clients.length; i++) {
          if (siteKeyOf(clients[i]) === p.sk) {
            clients[i].geoLat = result.lat;
            clients[i].geoLng = result.lng;
            clients[i].geoAt = entry.at;
            clients[i].geoScore = entry.score;
            clients[i].geoQuality = entry.quality;
            clients[i].geoAddrKey = entry.addrKey;
            GEO_WRITE.clientsDirty = true;
            break;
          }
        }
      } catch (e) {}
    }
    if (p.kind === 'extra' && p.extraIdx != null && result) {
      try {
        st.extraAddresses = st.extraAddresses || {};
        var arr = (st.extraAddresses[p.sk] || []).slice();
        if (arr[p.extraIdx]) {
          arr[p.extraIdx] = Object.assign({}, arr[p.extraIdx], {
            lat: result.lat, lng: result.lng, geoAt: entry.at,
            geoScore: entry.score, geoQuality: entry.quality, geoAddrKey: entry.addrKey
          });
          st.extraAddresses[p.sk] = arr;
          GEO_WRITE.settingsDirty = true;
        }
      } catch (e2) {}
    }
    // Pas de saveSettings/saveClients immédiat : flush périodique + fin de batch
    scheduleGeoPersist();
    return true;
  }

  /**
   * Audit / réparation sûre du geoCache : détecte les coords hors France / hors département
   * attendu et les remet « à regéocoder » (status=fail). Ne touche PAS fiches CRM / projets / notes.
   * opts.apply=false → rapport dry-run ; true → écrit le cache (+ efface geoLat client si bad).
   */
  function auditRepairGeoCache(opts) {
    opts = opts || {};
    var apply = !!opts.apply;
    var report = {
      at: new Date().toISOString(),
      apply: apply,
      total: 0,
      ok: 0,
      fail: 0,
      other: 0,
      invalid: 0,
      repaired: 0,
      clientsCleared: 0,
      samples: [],
      beforeInvalid: 0,
      afterInvalid: 0
    };
    var cache = {};
    try { cache = getGeoCache() || {}; } catch (eG) { cache = {}; }
    if (!cache || typeof cache !== 'object') cache = {};
    var clients = [];
    try { clients = (DB && DB.getClients) ? (DB.getClients() || []) : []; } catch (eC) { clients = []; }
    var bySk = Object.create(null);
    for (var ci = 0; ci < clients.length; ci++) {
      try {
        var sk0 = siteKeyOf(clients[ci]);
        if (sk0) bySk[sk0] = clients[ci];
      } catch (eSk) {}
    }
    var keys = Object.keys(cache);
    var clientsDirty = false;
    var settingsDirty = false;
    var st = null;
    try { st = getSettings() || {}; } catch (eS) { st = {}; }

    function markFail(key, entry, reason) {
      var next = {
        lat: null, lng: null, at: Date.now(), score: null,
        quality: 'invalid-zone', addrKey: (entry && entry.addrKey) || '',
        status: 'fail', reason: reason || 'hors-zone'
      };
      if (typeof window.v2GeoCacheSetEntry === 'function') {
        window.v2GeoCacheSetEntry(key, next);
      } else {
        if (!st.geoCache) st.geoCache = {};
        st.geoCache[key] = next;
        settingsDirty = true;
      }
      report.repaired++;
      // Effacer geoLat client si site:… (sinon pin repli client)
      if (key.indexOf('site:') === 0) {
        var sk = key.slice(5);
        var c = bySk[sk];
        if (c && (c.geoLat != null || c.geoLng != null)) {
          c.geoLat = null; c.geoLng = null; c.geoAt = null;
          c.geoScore = null; c.geoQuality = null;
          clientsDirty = true;
          report.clientsCleared++;
        }
      }
      if (key.indexOf('extra:') === 0) {
        try {
          var parts = key.split(':');
          var esk = parts[1];
          var eidx = parseInt(parts[2], 10);
          st.extraAddresses = st.extraAddresses || {};
          var arr = (st.extraAddresses[esk] || []).slice();
          if (arr[eidx]) {
            arr[eidx] = Object.assign({}, arr[eidx], {
              lat: null, lng: null, geoAt: null, geoScore: null, geoQuality: null
            });
            st.extraAddresses[esk] = arr;
            settingsDirty = true;
          }
        } catch (eEx) {}
      }
    }

    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var entry = cache[key];
      report.total++;
      if (!entry || typeof entry !== 'object') { report.other++; continue; }
      if (entry.status === 'fail') { report.fail++; continue; }
      if (entry.status !== 'ok') { report.other++; continue; }
      report.ok++;
      var dept = null;
      if (key.indexOf('site:') === 0) {
        var cSite = bySk[key.slice(5)];
        dept = deptHintFromClient(cSite);
      } else if (key.indexOf('extra:') === 0) {
        var cEx = bySk[key.split(':')[1]];
        dept = deptHintFromClient(cEx);
      }
      if (geoEntryCoordsValid(entry, dept)) continue;
      report.invalid++;
      if (report.samples.length < 25) {
        report.samples.push({
          key: key,
          lat: entry.lat, lng: entry.lng,
          dept: dept || '',
          addrKey: entry.addrKey || ''
        });
      }
      if (apply) markFail(key, entry, 'hors-zone');
    }
    report.beforeInvalid = report.invalid;

    if (apply) {
      try {
        if (clientsDirty && DB && DB.saveClients) DB.saveClients(clients);
      } catch (eSaveC) {}
      try {
        if (settingsDirty && DB && DB.saveSettings) DB.saveSettings(st);
      } catch (eSaveS) {}
      try {
        if (typeof window.v2GeoCacheFlush === 'function') window.v2GeoCacheFlush();
      } catch (eFlush) {}
      // Recompte after
      var afterCache = {};
      try { afterCache = getGeoCache() || {}; } catch (eA) { afterCache = {}; }
      var afterInvalid = 0;
      Object.keys(afterCache).forEach(function (k) {
        var e = afterCache[k];
        if (!e || e.status !== 'ok') return;
        var d2 = null;
        if (k.indexOf('site:') === 0) d2 = deptHintFromClient(bySk[k.slice(5)]);
        else if (k.indexOf('extra:') === 0) d2 = deptHintFromClient(bySk[k.split(':')[1]]);
        if (!geoEntryCoordsValid(e, d2)) afterInvalid++;
      });
      report.afterInvalid = afterInvalid;
      try {
        if (MAP_STATE && MAP_STATE._hors13Cache) MAP_STATE._hors13Cache = Object.create(null);
        if (typeof softRefreshMapNow === 'function') softRefreshMapNow({ regeocode: false });
        else if (typeof refreshAll === 'function') refreshAll();
      } catch (eRef) {}
    } else {
      report.afterInvalid = report.invalid;
    }
    return report;
  }

  function promptRepairInvalidGeo() {
    if (isReadOnly()) {
      toastSafe('Lecture seule — réparation impossible');
      return;
    }
    var dry;
    try { dry = auditRepairGeoCache({ apply: false }); } catch (eD) {
      toastSafe('Audit geoCache impossible');
      return;
    }
    var msg = 'Audit cache d’adresses\n\n'
      + 'Entrées : ' + dry.total + '\n'
      + 'OK : ' + dry.ok + ' · fails : ' + dry.fail + '\n'
      + 'Hors zone (à remettre à géocoder) : ' + dry.invalid + '\n\n'
      + (dry.samples && dry.samples.length
        ? ('Exemples :\n' + dry.samples.slice(0, 5).map(function (s) {
          return '• ' + s.key + ' → ' + s.lat + ',' + s.lng + (s.dept ? ' (dept ' + s.dept + ')' : '');
        }).join('\n') + '\n\n')
        : '')
      + 'Confirmer pour marquer ces entrées « à regéocoder » ?\n'
      + '(fiches / projets / notes inchangés)';
    var ok = false;
    try { ok = window.confirm(msg); } catch (eC) { ok = false; }
    if (!ok) {
      toastSafe('Réparation annulée');
      return dry;
    }
    var done;
    try { done = auditRepairGeoCache({ apply: true }); } catch (eA) {
      toastSafe('Réparation échouée');
      return dry;
    }
    toastSafe('Réparé : ' + done.repaired + ' entrée(s) → à regéocoder');
    try {
      if (typeof updateGeocodeUi === 'function') {
        updateGeocodeUi('Coords hors zone remises à géocoder (' + done.repaired + '). Relance possible.', { state: 'warn' });
      }
    } catch (eU) {}
    return done;
  }

  function formatEta(ms) {
    if (!isFinite(ms) || ms < 0) return '';
    var sec = Math.round(ms / 1000);
    if (sec < 8) return 'Quelques secondes…';
    if (sec < 60) return 'Environ ' + sec + ' s restantes';
    var min = Math.round(sec / 60);
    if (min < 60) return 'Environ ' + min + ' min restante' + (min > 1 ? 's' : '');
    var h = Math.floor(min / 60);
    var rm = min % 60;
    return 'Environ ' + h + ' h' + (rm ? ' ' + rm + ' min' : '') + ' restantes';
  }
  function estimateEtaMs(prog) {
    var samples = (prog && prog.samplesMs) || [];
    if (samples.length < 5 || !prog.total || prog.done >= prog.total) return null;
    var sum = 0;
    for (var i = 0; i < samples.length; i++) sum += samples[i];
    var avg = sum / samples.length;
    if (!(avg > 40) || !(avg < 20000)) return null; // hors plage crédible
    return avg * (prog.total - prog.done);
  }
  function setGeoPanelState(state) {
    var panel = $('map-geo-progress');
    if (!panel) return;
    panel.classList.remove('busy', 'done', 'warn', 'idle');
    panel.classList.add(state || 'idle');
  }
  /** Une fois le géocodage terminé : masque le bandeau haut (échecs → volet #map-geo-fails-banner). */
  function collapseGeoProgressIfDone(opts) {
    opts = opts || {};
    var panel = $('map-geo-progress');
    if (!panel) return;
    var done = !!opts.doneMsg && !MAP_STATE.geocodeBusy;
    if (!done) {
      panel.classList.remove('collapsed', 'no-fails');
      return;
    }
    panel.classList.add('collapsed', 'no-fails');
    try { syncMapFailsBanner(); } catch (eF) {}
    try { onMapChromeHeightChanged(); } catch (e) {}
  }
  function countFailedAddresses() {
    // Source de vérité = cache geo des points visibles, pas le compteur de batch
    // (geocodeProgress.fails peut rester collé après un batch à cache vide / migration).
    var fails = 0;
    try { fails = failedAddresses(collectMapPoints()).length; } catch (e0) { fails = 0; }
    try {
      if (MAP_STATE.geocodeProgress) MAP_STATE.geocodeProgress.fails = fails;
    } catch (eP) {}
    return fails;
  }
  function countOrphanImmat() {
    try {
      if (typeof getOrphanVehicles === 'function') return getOrphanVehicles().length;
    } catch (e0) {}
    return 0;
  }
  function ensureQualitySheetVisible() {
    if (MAP_STATE.sheetHeight === 'low') {
      MAP_STATE.sheetHeight = 'mid';
      syncSheetHeight();
      persistMapWorkView();
    }
    if (MAP_STATE.sheetTab !== 'list') {
      MAP_STATE.sheetTab = 'list';
      syncSheetTabUi();
      persistMapWorkView();
    }
  }
  function clearQualitySansFicheGhost() {
    try {
      if (typeof GF !== 'object') return;
      if ((GF.toursMaskSansFiche || 'neutral') !== 'only') return;
      if (typeof ensureToursMaskTriState === 'function') ensureToursMaskTriState();
      GF.toursMaskSansFiche = 'neutral';
      try { if (typeof updateToursMaskButtons === 'function') updateToursMaskButtons(); } catch (eU) {}
      try { if (typeof syncUnifiedFiltersButton === 'function') syncUnifiedFiltersButton(); } catch (eB) {}
    } catch (eSf) {}
  }
  function clearQualityListMode(opts) {
    opts = opts || {};
    var prev = MAP_STATE.qualityListMode;
    MAP_STATE.qualityListMode = null;
    // 2e clic alerte immat. : retire Sans fiche ON fantôme
    if (prev === 'orphan_immat' || opts.clearSansFiche) clearQualitySansFicheGhost();
    syncQualityAlertsUi();
    if (!opts.skipRender) {
      try { if (typeof renderTours === 'function') renderTours(); } catch (eR) {}
    }
  }
  /** Bascule liste cible : même alerte 2e clic = retour ; autre alerte = remplace. */
  function toggleQualityList(mode) {
    if (mode !== 'geo_fails' && mode !== 'orphan_immat') return;
    ensureQualitySheetVisible();
    if (MAP_STATE.qualityListMode === mode) {
      clearQualityListMode();
      return;
    }
    // Une seule liste cible à la fois ; quitter orphan → pas de Sans fiche fantôme
    if (MAP_STATE.qualityListMode === 'orphan_immat') clearQualitySansFicheGhost();
    MAP_STATE.qualityListMode = mode;
    // Ne PAS activer GF.toursMaskSansFiche — liste orpheline via qualityListMode seulement
    syncQualityAlertsUi();
    try { if (typeof renderTours === 'function') renderTours(); } catch (eR) {}
  }
  function syncOrphanBanner() {
    var btn = $('map-orphan-banner');
    var wrap = $('map-quality-alerts');
    if (!btn) return;
    var n = countOrphanImmat();
    var show = n > 0;
    if (show) {
      var on = MAP_STATE.qualityListMode === 'orphan_immat';
      btn.innerHTML = '⚠ ' + n + ' immat. sans fiche client rattachée'
        + '<span class="map-fails-sub">' + (on
          ? 'Liste cible affichée — cliquez pour revenir à la liste'
          : 'Cible prioritaire qualité données — cliquez pour afficher la liste') + '</span>';
      btn.classList.add('show');
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (wrap) wrap.classList.add('has-alerts');
      if (!btn._wired) {
        btn._wired = true;
        btn.onclick = function () { toggleQualityList('orphan_immat'); };
      }
    } else {
      btn.classList.remove('show', 'on');
      btn.innerHTML = '';
      btn.setAttribute('aria-pressed', 'false');
      if (MAP_STATE.qualityListMode === 'orphan_immat') {
        MAP_STATE.qualityListMode = null;
      }
    }
  }
  /** Bandeau « N adresses introuvables » + état actif bascule. */
  function syncMapFailsBanner() {
    var btn = $('map-geo-fails-banner');
    var wrap = $('map-quality-alerts');
    if (!btn) return;
    var fails = countFailedAddresses();
    var show = fails > 0 && !MAP_STATE.geocodeBusy;
    if (show) {
      var on = MAP_STATE.qualityListMode === 'geo_fails';
      btn.innerHTML = fails + ' adresse' + (fails > 1 ? 's' : '') + ' introuvable' + (fails > 1 ? 's' : '')
        + '<span class="map-fails-sub">' + (on
          ? 'Liste cible affichée — cliquez pour revenir à la liste'
          : 'Cliquez pour afficher la liste · corriger les adresses') + '</span>';
      btn.classList.add('show');
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (wrap) wrap.classList.add('has-alerts');
      if (!btn._wired) {
        btn._wired = true;
        btn.onclick = function () { toggleQualityList('geo_fails'); };
      }
    } else {
      btn.classList.remove('show', 'on');
      btn.innerHTML = '';
      btn.setAttribute('aria-pressed', 'false');
      if (MAP_STATE.qualityListMode === 'geo_fails') {
        MAP_STATE.qualityListMode = null;
      }
    }
  }
  function syncQualityAlertsUi() {
    syncMapFailsBanner();
    syncOrphanBanner();
    var wrap = $('map-quality-alerts');
    if (wrap) {
      var has = !!(wrap.querySelector('#map-geo-fails-banner.show') || wrap.querySelector('#map-orphan-banner.show'));
      wrap.classList.toggle('has-alerts', has);
      wrap.classList.remove('has-fails');
    }
    renderQualityLists();
  }
  function renderQualityLists(pointsOpt) {
    var listEl = $('map-sheet-list');
    var failBox = $('map-fail-list');
    var mode = MAP_STATE.qualityListMode;
    if (mode === 'geo_fails') {
      if (listEl) listEl.style.display = 'none';
      renderFailList(pointsOpt);
      if (failBox) {
        failBox.classList.add('open');
        failBox.style.display = 'block';
      }
      return;
    }
    if (failBox) {
      failBox.classList.remove('open');
      failBox.style.display = 'none';
      failBox.innerHTML = '';
    }
    if (listEl && mode !== 'orphan_immat') listEl.style.display = '';
  }
  function scrollToFailList() {
    var box = $('map-fail-list');
    if (!box || MAP_STATE.qualityListMode !== 'geo_fails') return;
    box.style.display = 'block';
    try {
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (e) {
      try { box.scrollIntoView(true); } catch (e2) {}
    }
  }
  function maybeRefreshMapUiDuringGeocode() {
    // Hors page MAP : pas de reconstruction marqueurs/listes (le batch continue en fond)
    if (!isMapScreenActive()) return;
    var now = Date.now();
    // Au plus ~toutes les 1,5 s ou tous les 15 points — évite de saturer le thread
    if (now - (GEO_WRITE.lastUiAt || 0) < 1500 && (MAP_STATE.geocodeProgress.done % 15) !== 0) return;
    GEO_WRITE.lastUiAt = now;
    var pts = collectMapPoints();
    refreshMapMarkers(pts);
    renderNearLists(pts);
  }
  function runGeocodeBatch(force) {
    if (MAP_STATE.geocodeBusy) {
      if (force) {
        // « Relancer » pendant un batch : stop, puis reprise forcée à la fin de l’abort
        MAP_STATE.geocodeForceQueued = true;
        MAP_STATE.geocodeAbort = true;
        updateGeocodeUi('Relance du géocodage…', { state: 'busy' });
        return;
      }
      // Batch déjà en cours (ex. retour sur MAP) — rafraîchir l’UI sans relancer
      updateGeocodeUi('Géocodage des adresses en cours…', { state: 'busy' });
      return;
    }
    // Attendre la migration geoCache IDB avant de décider « tout manque » (évite rafale BAN
    // et surtout l’écriture de status:fail sur une mem vide qui écrase l’IDB).
    if (typeof window.v2GeoCacheIsReady === 'function' && !window.v2GeoCacheIsReady()) {
      MAP_STATE._geoReadyWait = (MAP_STATE._geoReadyWait || 0) + 1;
      var flaggedIdb = false;
      try { flaggedIdb = localStorage.getItem('daf_v2_geocache_idb_ready') === '1'; } catch (eF) {}
      // Si flag IDB présent : ne jamais fail-open tant que le cache n’est pas chargé
      // (sinon géocode « tout manque » → persist écrase les milliers d’entrées OK).
      if (flaggedIdb || MAP_STATE._geoReadyWait <= 80) {
        updateGeocodeUi('Chargement du cache adresses…', { state: 'busy' });
        setTimeout(function () { runGeocodeBatch(!!force); }, 200);
        return;
      }
      MAP_STATE._geoReadyWait = 0;
    } else {
      MAP_STATE._geoReadyWait = 0;
    }
    // Garde-fou : flag IDB + cache mémoire encore vide → ne pas géocoder/écrire
    try {
      var flagged2 = localStorage.getItem('daf_v2_geocache_idb_ready') === '1';
      var gcNow = getGeoCache();
      var gcN = gcNow && typeof gcNow === 'object' ? Object.keys(gcNow).length : 0;
      if (flagged2 && gcN === 0 && typeof window.v2GeoCacheIsReady === 'function' && window.v2GeoCacheIsReady()) {
        // Ready mais vide alors que flag dit migré : tenter rechargement, pas de storm BAN
        try {
          if (typeof window.v2GeoCacheMigrate === 'function') {
            window.v2GeoCacheMigrate(true).then(function () {
              setTimeout(function () { runGeocodeBatch(!!force); }, 100);
            });
            updateGeocodeUi('Rechargement du cache adresses…', { state: 'busy' });
            return;
          }
        } catch (eM) {}
      }
      if (flagged2 && gcN === 0) {
        updateGeocodeUi('Cache adresses IDB en cours de chargement…', { state: 'warn' });
        return;
      }
    } catch (eG) {}
    if (isReadOnly() || !navigator.onLine) {
      var offlineMsg = isReadOnly()
        ? 'Hors ligne — géocodage en pause (lecture seule)'
        : 'Pas de réseau — géocodage impossible';
      MAP_STATE.geocodeProgress = MAP_STATE.geocodeProgress || { done: 0, total: 0, fails: 0 };
      updateGeocodeUi(offlineMsg, { state: 'warn', pct: 0 });
      return;
    }
    beginGeoWriteSession();
    var points = collectMapPoints();
    var need = force
      ? points.filter(function (p) { return !!(p.address || p.adresse || p.ville); })
      : pointsNeedingGeocode(points);
    var failsNow = failedAddresses(points).length;
    if (!need.length) {
      MAP_STATE.geocodeProgress = {
        done: 0, total: 0, fails: failsNow, startedAt: 0, lastTickAt: 0, samplesMs: []
      };
      updateGeocodeUi(
        failsNow
          ? 'Toutes les adresses sont localisées'
          : 'Toutes les adresses sont localisées',
        { state: failsNow ? 'warn' : 'done', pct: 100, doneMsg: true }
      );
      if (isMapScreenActive()) {
        refreshMapMarkers(points);
        renderNearLists(points);
        syncQualityAlertsUi();
      }
      return;
    }
    clearTimeout(MAP_STATE.geocodeHideTimer);
    MAP_STATE.geocodeBusy = true;
    MAP_STATE.geocodeAbort = false;
    GEO_WRITE.lastUiAt = 0;
    var now = Date.now();
    MAP_STATE.geocodeProgress = {
      done: 0, total: need.length, fails: 0,
      startedAt: now, lastTickAt: now, samplesMs: []
    };
    updateGeocodeUi('Géocodage des adresses en cours…', { state: 'busy' });
    var i = 0;
    function finishBatchUi() {
      endGeoWriteSession();
      var pts = collectMapPoints();
      var fails = failedAddresses(pts).length;
      MAP_STATE.geocodeProgress.fails = fails;
      MAP_STATE.geocodeProgress.done = need.length;
      updateGeocodeUi('Toutes les adresses sont localisées', {
        state: fails ? 'warn' : 'done',
        pct: 100,
        doneMsg: true
      });
      if (isMapScreenActive()) {
        refreshMapMarkers(pts);
        renderNearLists(pts);
        syncQualityAlertsUi();
      }
    }
    function next() {
      if (MAP_STATE.geocodeAbort || isReadOnly()) {
        MAP_STATE.geocodeBusy = false;
        endGeoWriteSession();
        var queued = MAP_STATE.geocodeForceQueued;
        MAP_STATE.geocodeForceQueued = false;
        if (queued && !isReadOnly() && navigator.onLine) {
          setTimeout(function () { runGeocodeBatch(true); }, 80);
          return;
        }
        updateGeocodeUi(
          isReadOnly() ? 'Hors ligne — géocodage interrompu (lecture seule)' : 'Géocodage arrêté',
          { state: 'warn' }
        );
        return;
      }
      if (i >= need.length) {
        MAP_STATE.geocodeBusy = false;
        finishBatchUi();
        return;
      }
      var p = need[i++];
      var tickStart = Date.now();
      geocodeOne(p).then(function (res) {
        writeGeoResult(p, res);
        if (!res) MAP_STATE.geocodeProgress.fails++;
        MAP_STATE.geocodeProgress.done = i;
        var elapsed = Date.now() - tickStart;
        var samples = MAP_STATE.geocodeProgress.samplesMs;
        samples.push(elapsed + (res && res.source === 'nominatim' ? 1100 : 220));
        if (samples.length > 40) samples.shift();
        MAP_STATE.geocodeProgress.lastTickAt = Date.now();
        updateGeocodeUi('Géocodage des adresses en cours…', { state: 'busy' });
        maybeRefreshMapUiDuringGeocode();
        setTimeout(next, res && res.source === 'nominatim' ? 1100 : 220);
      }).catch(function () {
        writeGeoResult(p, null);
        MAP_STATE.geocodeProgress.fails++;
        MAP_STATE.geocodeProgress.done = i;
        var samples2 = MAP_STATE.geocodeProgress.samplesMs;
        samples2.push((Date.now() - tickStart) + 300);
        if (samples2.length > 40) samples2.shift();
        MAP_STATE.geocodeProgress.lastTickAt = Date.now();
        updateGeocodeUi('Géocodage des adresses en cours…', { state: 'busy' });
        setTimeout(next, 300);
      });
    }
    next();
  }
  function updateGeocodeUi(msg, opts) {
    opts = opts || {};
    var bar = $('map-geo-bar');
    var lbl = $('map-geo-lbl');
    var pctEl = $('map-geo-pct');
    var countEl = $('map-geo-count');
    var etaEl = $('map-geo-eta');
    var prog = MAP_STATE.geocodeProgress || {};
    var total = Number(prog.total) || 0;
    var done = Number(prog.done) || 0;
    var fails = Number(prog.fails) || 0;
    var pct;
    if (opts.pct != null) pct = Math.max(0, Math.min(100, Math.round(opts.pct)));
    else if (total > 0) pct = Math.round(100 * done / total);
    else if (opts.doneMsg || (msg && /localisées|à jour|terminé/i.test(msg))) pct = 100;
    else pct = 0;

    if (opts.state) setGeoPanelState(opts.state);
    else if (MAP_STATE.geocodeBusy) setGeoPanelState('busy');

    if (lbl && msg != null) lbl.textContent = msg;
    if (pctEl) pctEl.textContent = (total > 0 || opts.doneMsg || pct > 0) ? (pct + '%') : '—';

    if (countEl) {
      if (opts.doneMsg) {
        if (fails > 0) {
          countEl.textContent = 'Toutes traitées · ' + fails + ' adresse' + (fails > 1 ? 's' : '') + ' introuvable' + (fails > 1 ? 's' : '');
        } else if (total > 0) {
          countEl.textContent = total + ' adresse' + (total > 1 ? 's' : '') + ' localisée' + (total > 1 ? 's' : '');
        } else {
          countEl.textContent = 'Aucune adresse à localiser';
        }
      } else if (total > 0) {
        countEl.textContent = 'Géocodage des adresses : ' + done + ' / ' + total
          + ((msg && /hors ligne|réseau|pause|interrompu|arrêté|impossible/i.test(msg)) ? ' (en pause)' : '');
      } else if (msg && /hors ligne|réseau|pause|interrompu|arrêté|impossible/i.test(msg || '')) {
        countEl.textContent = 'Géocodage en pause';
      } else {
        countEl.textContent = 'Géocodage des adresses : —';
      }
    }

    if (etaEl) {
      if (MAP_STATE.geocodeBusy && total > 0) {
        var etaMs = estimateEtaMs(prog);
        etaEl.textContent = etaMs != null ? formatEta(etaMs) : (done < 5 ? 'Estimation en cours…' : '');
      } else if (opts.doneMsg) {
        etaEl.textContent = fails
          ? 'Corrigez les adresses introuvables dans la liste ci-dessous.'
          : '';
      } else if (msg && /hors ligne|réseau|pause|interrompu|impossible/i.test(msg || '')) {
        etaEl.textContent = 'La carte reste consultable. Le géocodage reprendra avec le réseau.';
      } else {
        etaEl.textContent = '';
      }
    }

    if (bar) {
      bar.style.width = pct + '%';
      // Masquer la piste remplie une fois terminé (message + compteur restent)
      if (opts.doneMsg && !MAP_STATE.geocodeBusy) {
        clearTimeout(MAP_STATE.geocodeHideTimer);
        MAP_STATE.geocodeHideTimer = setTimeout(function () {
          if (MAP_STATE.geocodeBusy) return;
          var track = $('map-geo-track');
          if (bar) bar.style.width = '0%';
          if (track) track.style.opacity = '0.35';
        }, 1200);
      } else {
        var track2 = $('map-geo-track');
        if (track2) track2.style.opacity = '1';
      }
    }

    // Bandeau échecs dans le volet (#map-geo-fails-banner), plus dans l’en-tête
    try { syncMapFailsBanner(); } catch (eSyncF) {}
    collapseGeoProgressIfDone(opts);
  }

  /* ---------- Leaflet ---------- */
  function loadCss(href) {
    return new Promise(function (resolve, reject) {
      var exists = Array.prototype.some.call(document.querySelectorAll('link[rel="stylesheet"]'), function (l) {
        return (l.getAttribute('href') || '').indexOf(href) >= 0;
      });
      if (exists) { resolve(); return; }
      var link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = href;
      link.onload = function () { resolve(); };
      link.onerror = function () { reject(new Error('CSS ' + href)); };
      document.head.appendChild(link);
    });
  }
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (window.L && /leaflet\.js$/.test(src) && !/markercluster/.test(src)) { resolve(); return; }
      if (window.L && L.markerClusterGroup && /markercluster/.test(src)) { resolve(); return; }
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('JS ' + src)); };
      document.head.appendChild(s);
    });
  }
  function ensureLeaflet() {
    if (MAP_STATE.leafletReady && window.L) return Promise.resolve();
    if (MAP_STATE.leafletLoading) return MAP_STATE.leafletLoading;
    var base = './vendor/leaflet/';
    MAP_STATE.leafletLoading = loadCss(base + 'leaflet.css')
      .then(function () { return loadCss(base + 'MarkerCluster.css'); })
      .then(function () { return loadCss(base + 'MarkerCluster.Default.css'); })
      .then(function () { return loadScript(base + 'leaflet.js'); })
      .then(function () { return loadScript(base + 'leaflet.markercluster.js'); })
      .then(function () {
        if (!window.L) throw new Error('Leaflet non chargé');
        try {
          delete L.Icon.Default.prototype._getIconUrl;
          L.Icon.Default.mergeOptions({
            iconRetinaUrl: base + 'images/marker-icon-2x.png',
            iconUrl: base + 'images/marker-icon.png',
            shadowUrl: base + 'images/marker-shadow.png'
          });
        } catch (e) {}
        MAP_STATE.leafletReady = true;
      })
      .catch(function (err) { MAP_STATE.leafletLoading = null; throw err; });
    return MAP_STATE.leafletLoading;
  }
  /** Zoom Leaflet adapté au rayon actif (≈ diamètre visible ~2,5× le rayon). */
  function zoomForRadiusKm(km) {
    // Hors 13 : vue France large (perf type « Tout »)
    if (isHors13Mode()) return 6;
    var r = +km || 10;
    if (r <= 5) return 13;
    if (r <= 10) return 12;
    if (r <= 25) return 11;
    if (r <= 50) return 10;
    return 9;
  }
  function markUserMovedMap() {
    if (MAP_STATE._programmaticView) return;
    MAP_STATE.userMovedMap = true;
  }
  function bindMapUserMoveGuards() {
    if (!MAP_STATE.map || MAP_STATE._moveGuardsBound) return;
    MAP_STATE._moveGuardsBound = true;
    MAP_STATE.map.on('dragstart', markUserMovedMap);
    MAP_STATE.map.on('zoomstart', markUserMovedMap);
  }
  /** Hauteur visible du volet (px) — padding bas pour ne rien cacher dessous. */
  function visibleSheetPadPx() {
    try {
      if (typeof window.matchMedia === 'function' && window.matchMedia('(min-width:900px)').matches) {
        return 24;
      }
    } catch (eM) {}
    var sheet = $('map-lists');
    var h = sheet ? (sheet.offsetHeight || 0) : 0;
    if (h < 56) h = (MAP_STATE.sheetHeight === 'full' ? 320 : (MAP_STATE.sheetHeight === 'mid' ? 220 : 92));
    return h + 14;
  }
  /** Hauteur de la petite fenêtre #map-detail (0 si fermée). */
  function visibleDetailPadPx() {
    var panel = $('map-detail');
    if (!panel || panel.style.display === 'none') return 0;
    var h = panel.offsetHeight || 0;
    if (h < 40) h = 168;
    return h + 12;
  }
  /**
   * Zone carte libre en coords conteneur Leaflet (mesures DOM réelles).
   * Bas = haut de #map-detail si ouverte, sinon haut du volet.
   */
  function measureVisibleMapRect() {
    if (!MAP_STATE.map) return null;
    var size = MAP_STATE.map.getSize();
    if (!size || size.x < 10 || size.y < 10) return null;
    var mapEl = MAP_STATE.map.getContainer();
    var mapRect = mapEl.getBoundingClientRect();
    var top = 10;
    var left = 8;
    var right = size.x - 8;
    var bottom = size.y - 8;
    function clipBottom(el) {
      if (!el || el.style.display === 'none') return;
      var r = el.getBoundingClientRect();
      if (r.height < 8) return;
      // Distance du haut du canvas au haut de l’overlay
      var topOfOverlay = r.top - mapRect.top;
      if (topOfOverlay < bottom) bottom = Math.max(top + 40, topOfOverlay - 6);
    }
    try {
      var detail = $('map-detail');
      if (detail && detail.style.display !== 'none' && detail.offsetHeight > 20) clipBottom(detail);
      else {
        try {
          if (!(typeof window.matchMedia === 'function' && window.matchMedia('(min-width:900px)').matches)) {
            clipBottom($('map-lists'));
          }
        } catch (eDesk) { clipBottom($('map-lists')); }
      }
    } catch (eClip) {}
    // Marge pin goutte (ancrage = pointe) + halo
    bottom = Math.max(top + 60, bottom - 28);
    top = Math.min(top + 8, bottom - 50);
    return { top: top, left: left, right: right, bottom: bottom, width: right - left, height: bottom - top, mapW: size.x, mapH: size.y };
  }
  function visibleOverlayPadPx(opts) {
    opts = opts || {};
    var sheet = visibleSheetPadPx();
    var detail = 0;
    if (opts.includeDetail === false) detail = 0;
    else if (opts.expectDetail) {
      var measured = visibleDetailPadPx();
      detail = measured > 0 ? measured : 168;
    } else {
      detail = visibleDetailPadPx();
    }
    var pinClear = opts.pinClear != null ? opts.pinClear : 32;
    return sheet + detail + pinClear;
  }
  function publishSheetCssVar() {
    var sheet = $('map-lists');
    var h = sheet ? (sheet.offsetHeight || 92) : 92;
    try {
      var body = document.querySelector('#screen-map .map-body');
      if (body) body.style.setProperty('--map-sheet-h', h + 'px');
      document.documentElement.style.setProperty('--map-sheet-h', h + 'px');
    } catch (e) {}
    return h;
  }
  function fitMapBounds(bounds, opts) {
    opts = opts || {};
    if (!MAP_STATE.map || !bounds) return;
    // Pendant une sélection client : ne pas écraser le cadrage pin
    if (MAP_STATE.selectedKey && opts.allowDuringSelect !== true) return;
    var padB = opts.padBottom != null ? opts.padBottom : visibleOverlayPadPx({ includeDetail: !!opts.includeDetail });
    MAP_STATE._lastMapFocus = { kind: 'bounds', bounds: bounds, maxZoom: opts.maxZoom || 14, includeDetail: !!opts.includeDetail };
    MAP_STATE._programmaticView = true;
    try {
      MAP_STATE.map.fitBounds(bounds, {
        animate: opts.animate !== false,
        maxZoom: opts.maxZoom || 14,
        paddingTopLeft: [10, 12],
        paddingBottomRight: [10, padB]
      });
    } catch (e) {}
    setTimeout(function () { MAP_STATE._programmaticView = false; }, 450);
  }
  /**
   * Vérifie la position écran du latlng ; panBy si masqué sous fenêtre/volet.
   * Retries moveend (max 3) — résiste au setView animé iOS / sheet mid / cluster.
   */
  function ensureLatLngInVisibleMap(latlng, opts) {
    opts = opts || {};
    if (!MAP_STATE.map || !latlng || !window.L) return { ok: false, reason: 'no-map' };
    var token = ++MAP_STATE._pinEnsureToken;
    var maxTries = opts.maxTries != null ? opts.maxTries : 3;
    var tryN = 0;

    function pointOf() {
      try {
        return MAP_STATE.map.latLngToContainerPoint(L.latLng(latlng));
      } catch (e) { return null; }
    }
    function once(done) {
      if (token !== MAP_STATE._pinEnsureToken) return;
      tryN++;
      try { positionMapDetailPanel(); } catch (eP) {}
      var vis = measureVisibleMapRect();
      var pt = pointOf();
      if (!vis || !pt) {
        if (done) done({ ok: false, reason: 'measure', tryN: tryN });
        return;
      }
      var cx = (vis.left + vis.right) / 2;
      var cy = (vis.top + vis.bottom) / 2;
      // Zone de confort : pin (pointe) dans le rectangle visible avec marge
      var margin = 14;
      var hidden = pt.y > vis.bottom - margin || pt.y < vis.top + margin
        || pt.x < vis.left + margin || pt.x > vis.right - margin;
      var dx = Math.round(pt.x - cx);
      var dy = Math.round(pt.y - cy);
      var need = hidden || Math.abs(dx) > vis.width * 0.28 || Math.abs(dy) > vis.height * 0.28;
      if (!need) {
        if (done) done({ ok: true, tryN: tryN, pt: pt, vis: vis });
        return;
      }
      MAP_STATE._programmaticView = true;
      try {
        MAP_STATE.map.panBy([dx, dy], { animate: false });
      } catch (ePan) {}
      var finish = function () {
        if (token !== MAP_STATE._pinEnsureToken) return;
        MAP_STATE._programmaticView = false;
        var pt2 = pointOf();
        var vis2 = measureVisibleMapRect();
        var ok2 = false;
        if (pt2 && vis2) {
          ok2 = pt2.y <= vis2.bottom - margin && pt2.y >= vis2.top + margin
            && pt2.x >= vis2.left + margin && pt2.x <= vis2.right - margin;
        }
        if (ok2 || tryN >= maxTries) {
          if (done) done({ ok: !!ok2, tryN: tryN, pt: pt2, vis: vis2, panned: true });
          return;
        }
        setTimeout(function () { once(done); }, 80);
      };
      // moveend peut ne pas firer si panBy(0) — timeout de secours
      var fired = false;
      var onEnd = function () {
        if (fired) return;
        fired = true;
        try { MAP_STATE.map.off('moveend', onEnd); } catch (eO) {}
        setTimeout(finish, 16);
      };
      try { MAP_STATE.map.once('moveend', onEnd); } catch (eL) {}
      setTimeout(onEnd, 120);
    }
    once(opts.onDone);
    return { token: token };
  }
  /**
   * Zoom + ensure écran. setView sans animation pour le passage final (iOS Safari
   * écrase sinon le panBy pendant l’anim setView).
   */
  function focusMapPoint(latlng, zoom, opts) {
    opts = opts || {};
    if (!MAP_STATE.map || !latlng) return;
    var z = zoom == null ? 17 : zoom;
    if (z < 14) z = 14;
    MAP_STATE._lastMapFocus = {
      kind: 'point', latlng: latlng, zoom: z,
      includeDetail: opts.includeDetail !== false,
      expectDetail: !!opts.expectDetail
    };
    MAP_STATE._programmaticView = true;
    try {
      // Pas d’anim sur le setView final : sinon iOS ignore le panBy suivant
      MAP_STATE.map.setView(latlng, z, { animate: false });
    } catch (e) {}
    setTimeout(function () {
      ensureLatLngInVisibleMap(latlng, {
        maxTries: opts.maxTries != null ? opts.maxTries : 3,
        onDone: function (res) {
          MAP_STATE._programmaticView = false;
          MAP_STATE._lastPinEnsure = res || null;
          if (opts.onDone) opts.onDone(res);
        }
      });
    }, opts.settleMs != null ? opts.settleMs : 40);
  }
  function reapplyMapFocusPadding() {
    if (!MAP_STATE.map || !MAP_STATE._lastMapFocus) return;
    var f = MAP_STATE._lastMapFocus;
    if (f.kind === 'bounds' && f.bounds && !MAP_STATE.selectedKey) {
      fitMapBounds(f.bounds, { animate: false, maxZoom: f.maxZoom || 14, includeDetail: f.includeDetail, allowDuringSelect: false });
    } else if (f.kind === 'point' && f.latlng) {
      focusMapPoint(f.latlng, f.zoom || 17, {
        includeDetail: f.includeDetail !== false,
        expectDetail: !!f.expectDetail,
        settleMs: 30
      });
    }
  }
  function onMapChromeHeightChanged() {
    publishSheetCssVar();
    try { positionMapDetailPanel(); } catch (eD0) {}
    try { syncVoirSelectionBtn(); } catch (eV0) {}
    try { if (MAP_STATE.map) MAP_STATE.map.invalidateSize({ animate: false }); } catch (e) {}
    setTimeout(function () {
      publishSheetCssVar();
      try { positionMapDetailPanel(); } catch (eD1) {}
      try { syncVoirSelectionBtn(); } catch (eV1) {}
      try { if (MAP_STATE.map) MAP_STATE.map.invalidateSize({ animate: false }); } catch (e2) {}
      // Après agrandissement volet (mid) : re-assurer le pin sélectionné
      if (MAP_STATE.selectedKey && MAP_STATE._lastMapFocus && MAP_STATE._lastMapFocus.kind === 'point') {
        reapplyMapFocusPadding();
      } else {
        reapplyMapFocusPadding();
      }
    }, 260);
  }
  function setMapViewProgrammatic(latlng, zoom) {
    focusMapPoint(latlng, zoom, { animate: true });
  }
  function tryAutoRecenterOnMe() {
    if (!MAP_STATE.autoRecenterArmed || MAP_STATE.autoRecenterDone) return false;
    if (MAP_STATE.userMovedMap) return false;
    if (MAP_STATE.searchActive) return false;
    if (!MAP_STATE.map || MAP_STATE.myLat == null || MAP_STATE.myLng == null) return false;
    setMapViewProgrammatic(
      [MAP_STATE.myLat, MAP_STATE.myLng],
      zoomForRadiusKm(MAP_STATE.radiusKm)
    );
    MAP_STATE.autoRecenterDone = true;
    MAP_STATE.autoRecenterArmed = false;
    return true;
  }
  function armAutoRecenterOnOpen() {
    MAP_STATE.autoRecenterArmed = true;
    MAP_STATE.autoRecenterDone = false;
    MAP_STATE.userMovedMap = false;
  }
  function initMap() {
    var el = $('map-canvas');
    if (!el || !window.L) return;
    if (MAP_STATE.map) {
      try { MAP_STATE.map.invalidateSize(); } catch (e) {}
      bindMapUserMoveGuards();
      // Réouverture : position déjà connue + pas de recherche → recentrer une fois
      tryAutoRecenterOnMe();
      return;
    }
    var note = $('map-offline-note');
    if (!navigator.onLine) {
      if (note) {
        note.style.display = 'block';
        note.textContent = 'Hors ligne : tuiles éventuellement absentes. Lecture seule — pas d’écriture coffre.';
      }
    } else if (note) note.style.display = 'none';

    var center = [46.6, 2.4], zoom = 6;
    if (MAP_STATE.searchActive && MAP_STATE.searchLat != null) {
      center = [MAP_STATE.searchLat, MAP_STATE.searchLng]; zoom = 13;
    } else if (MAP_STATE.myLat != null) {
      center = [MAP_STATE.myLat, MAP_STATE.myLng];
      zoom = zoomForRadiusKm(MAP_STATE.radiusKm);
      MAP_STATE.autoRecenterDone = true;
      MAP_STATE.autoRecenterArmed = false;
    }
    MAP_STATE.map = L.map(el, { zoomControl: true }).setView(center, zoom);
    ensureContourLayers();
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap'
    }).addTo(MAP_STATE.map);
    if (L.markerClusterGroup) {
      MAP_STATE.cluster = L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 48,
        spiderfyOnMaxZoom: true,
        zoomToBoundsOnClick: true,
        // Aligné sur maxZoom des cadrages canton/ville (14) : sinon les gouttes
        // restent en pastilles cluster après « Voir carte » / contours.
        disableClusteringAtZoom: 14,
        // Gros parcs : découpe l’ajout des marqueurs pour ne pas bloquer le thread
        chunkedLoading: true,
        chunkInterval: 200,
        chunkDelay: 40
      });
      MAP_STATE.cluster.on('clusterclick', function (e) {
        // Zoom d’abord sur le regroupement (comportement Leaflet.markercluster)
        try {
          var b = e.layer.getBounds();
          if (b && b.isValid()) fitMapBounds(b.pad(0.2), { maxZoom: 17, animate: true });
        } catch (eC) {}
      });
      MAP_STATE.map.addLayer(MAP_STATE.cluster);
    }
    // Clic espace vide carte → retour vue d’ensemble
    MAP_STATE.map.on('click', function (ev) {
      if (!MAP_STATE.selectedKey) return;
      // Ignorer si clic provenant d’un marqueur (propagation stoppée) ou picker / bouton
      try {
        var t = ev && ev.originalEvent && ev.originalEvent.target;
        if (t && t.closest && (t.closest('.map-pin') || t.closest('#map-same-point-pick') || t.closest('#map-lists') || t.closest('#map-voir-selection') || t.closest('#map-detail'))) return;
      } catch (eT) {}
      restoreSelectionOverview({ animate: true });
      _contourIntent = null;
    });
    // Basculer pin ↔ point au croisement de zoom (vue Tout uniquement)
    MAP_STATE.map.on('zoomend', function () {
      var mode = currentIconMode();
      if (mode === MAP_STATE._iconMode) return;
      MAP_STATE._iconMode = mode;
      MAP_STATE.markerSigByKey = {}; // force refresh icônes sans tout jeter du cluster
      try { refreshMapMarkers(); } catch (eZ) {}
    });
    MAP_STATE._iconMode = currentIconMode();
    bindMapUserMoveGuards();
    setTimeout(function () { try { if (MAP_STATE.map) MAP_STATE.map.invalidateSize(); } catch (e) {} }, 120);
    try { scheduleContourPreload(); } catch (ePre) {}
  }
  /** Cache d’icônes (une entrée par combinaison couleur/état) — pas de recréation DOM. */
  var _clientIconCache = {};
  var PIN_W = 26, PIN_H = 38;
  var PIN_W_SEL = 30, PIN_H_SEL = 44;
  function currentIconMode() {
    // Vue « Tout » / Hors 13 très dézoomée : points légers ; sinon épingles
    try {
      var wide = (MAP_STATE.mapExtent || 'canton') === 'all'
        || ((MAP_STATE.mapExtent || '') === 'radius' && isHors13Mode());
      if (wide && MAP_STATE.map && MAP_STATE.map.getZoom() < 9) {
        return 'dot';
      }
    } catch (e) {}
    return 'pin';
  }
  function pinColorForPoint(p) {
    var visit = (p && p.visit) || {};
    if (p && p.kind === 'extra') return '#e8a020';
    if (visit.marker) return visit.marker;
    if (p && p.status && p.status.key === 'inactif') return '#606880';
    return '#3ab87a';
  }
  function pinSvgHtml(color, w, h) {
    // Goutte + pastille blanche (pointe = ancrage adresse). Halo orange = paintSelHalo.
    // Tailles explicites (px) — évite SVG 100% invisible sur certains WebKit.
    var fill = /^#[0-9a-fA-F]{3,8}$/.test(String(color || '')) ? color : '#3ab87a';
    return '<div class="map-pin-wrap" style="width:' + w + 'px;height:' + h + 'px;">'
      + '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 26 38" aria-hidden="true" focusable="false">'
      + '<path d="M13 0C5.8 0 0 5.8 0 13c0 9.8 13 25 13 25S26 22.8 26 13C26 5.8 20.2 0 13 0z" fill="' + fill + '"/>'
      + '<circle cx="13" cy="13" r="5.2" fill="#fff"/>'
      + '</svg></div>';
  }
  function clientIcon(p) {
    var visit = p.visit || {};
    var selected = !!(p && p.key && MAP_STATE.selectedKey === p.key);
    var color = pinColorForPoint(p);
    var extra = !!(p && p.kind === 'site' && p.hasExtra);
    var barred = !!visit.barred;
    var mode = currentIconMode();
    var cacheKey = [mode, color, selected ? 1 : 0, extra ? 1 : 0, barred ? 1 : 0, p && p.kind === 'extra' ? 'x' : 's'].join('|');
    if (_clientIconCache[cacheKey]) return _clientIconCache[cacheKey];

    // Garder leaflet-div-icon pour les styles de taille Leaflet + map-pin (fond transparent)
    var cls = 'leaflet-div-icon map-pin'
      + (selected ? ' map-pin-selected' : '')
      + (extra ? ' map-pin-extra' : '')
      + (barred ? ' map-pin-barred' : '');

    var icon;
    if (mode === 'dot') {
      var d = selected ? 16 : 12;
      icon = L.divIcon({
        className: cls,
        html: '<div class="map-pin-dot' + (selected ? ' sel' : '') + '" style="background:' + color + ';"></div>',
        iconSize: [d, d],
        iconAnchor: [d / 2, d / 2]
      });
    } else {
      var w = selected ? PIN_W_SEL : PIN_W;
      var h = selected ? PIN_H_SEL : PIN_H;
      icon = L.divIcon({
        className: cls,
        html: pinSvgHtml(color, w, h),
        iconSize: [w, h],
        iconAnchor: [Math.round(w / 2), h] // pointe sur l’adresse
      });
    }
    _clientIconCache[cacheKey] = icon;
    return icon;
  }
  function markerSig(p) {
    var v = p.visit || {};
    return [
      p.geo && p.geo.lat, p.geo && p.geo.lng,
      v.key || '', v.barred ? 1 : 0, v.marker || '',
      p.hasExtra ? 1 : 0, p.kind || '', p.status && p.status.key,
      (MAP_STATE.selectedKey === p.key) ? '1' : '0',
      currentIconMode()
    ].join('|');
  }
  /** Diff incrémental : ajoute / retire / met à jour sans clearLayers total. */
  function activeUnifiedSearchQ() {
    var q = String(MAP_STATE.searchQ || '').trim();
    if (q) return q;
    try {
      if (typeof toursSearch !== 'undefined' && String(toursSearch || '').trim()) return String(toursSearch).trim();
    } catch (e) {}
    return '';
  }
  function pointMatchesUnifiedSearch(p, q) {
    if (!q) return true;
    if (!p) return false;
    if (MAP_STATE.selectedKey && p.key === MAP_STATE.selectedKey) return true;
    if (p.client && typeof window.matchMapSearchQuery === 'function') {
      try { return window.matchMapSearchQuery(p.client, q); } catch (eM) {}
    }
    // Adresse complémentaire : matcher label / address
    var blob = foldSearch([p.label, p.address, p.ville, p.canton].filter(Boolean).join(' '));
    return blob.indexOf(foldSearch(q)) >= 0;
  }
  function clearPdmClientOverlays() {
    // Masque pins + clusters + halo sélection + picker (mode PDM)
    try {
      var cluster = MAP_STATE.cluster;
      var byKey = MAP_STATE.markersByKey || {};
      Object.keys(byKey).forEach(function (k) {
        try {
          if (cluster) cluster.removeLayer(byKey[k]);
          else if (MAP_STATE.map) MAP_STATE.map.removeLayer(byKey[k]);
        } catch (eR) {}
        delete byKey[k];
      });
      MAP_STATE.markersByKey = {};
      MAP_STATE.markerSigByKey = {};
      MAP_STATE._lastMarkerCount = 0;
    } catch (eM) {}
    try {
      if (MAP_STATE._selHighlight && MAP_STATE.map) MAP_STATE.map.removeLayer(MAP_STATE._selHighlight);
    } catch (eH) {}
    MAP_STATE._selHighlight = null;
    try { hideSamePointPick(); } catch (eP) {}
    try {
      if (MAP_STATE._selPopup && MAP_STATE.map) MAP_STATE.map.closePopup(MAP_STATE._selPopup);
    } catch (ePop) {}
    MAP_STATE._selPopup = null;
  }

  function refreshMapMarkers(pointsOpt) {
    if (!MAP_STATE.map || !window.L) return;
    // Mode PDM : aucun pin / cluster / pointeur client (restore via refreshAll à l’off)
    if (MAP_STATE.pdmOn) {
      clearPdmClientOverlays();
      try { updateMeMarker(); } catch (eMe) {}
      return;
    }
    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (!MAP_STATE.myCanton && MAP_STATE.mapExtent === 'canton') resolveMyCanton(pointsOpt);
    var all = withCoords(pointsOpt || collectMapPoints());
    var qText = activeUnifiedSearchQ();
    var points = [];
    for (var i = 0; i < all.length; i++) {
      if (!pointInMapExtent(all[i])) continue;
      if (!pointMatchesUnifiedSearch(all[i], qText)) continue;
      points.push(all[i]);
    }
    var wanted = {};
    var cluster = MAP_STATE.cluster;
    var byKey = MAP_STATE.markersByKey || (MAP_STATE.markersByKey = {});
    var sigs = MAP_STATE.markerSigByKey || (MAP_STATE.markerSigByKey = {});

    for (var j = 0; j < points.length; j++) {
      var p = points[j];
      wanted[p.key] = true;
      var sig = markerSig(p);
      var existing = byKey[p.key];
      if (existing && sigs[p.key] === sig) continue;
      if (existing) {
        try {
          if (cluster) cluster.removeLayer(existing);
          else MAP_STATE.map.removeLayer(existing);
        } catch (eRm) {}
        delete byKey[p.key];
      }
      var title = p.label + (p.visit && p.visit.label && p.visit.label !== '—' ? ' · ' + p.visit.label : '') + (p.hasExtra && p.kind === 'site' ? ' (+adresses)' : '');
      var selected = !!(MAP_STATE.selectedKey === p.key);
      var m = L.marker([+p.geo.lat, +p.geo.lng], {
        icon: clientIcon(p),
        title: title,
        opacity: (p.visit && p.visit.barred) ? 0.55 : 1,
        zIndexOffset: selected ? 1200 : (p.kind === 'extra' ? 200 : 0)
      });
      m.on('click', (function (pt) {
        return function (ev) {
          if (ev && ev.originalEvent) {
            try { L.DomEvent.stopPropagation(ev.originalEvent); } catch (eS) {}
          }
          // Plusieurs clients au même point → choix compact
          if (pt.geo && pt.geo.status === 'ok') {
            var siblings = pointsAtSameCoords(+pt.geo.lat, +pt.geo.lng);
            if (siblings.length > 1) {
              // Toggle si déjà sélectionné parmi eux
              var already = siblings.some(function (s) { return s.key === MAP_STATE.selectedKey; });
              if (already && MAP_STATE.selectedKey === pt.key) {
                selectPointFromMarker(pt.key);
                return;
              }
              showSamePointPicker(siblings, [+pt.geo.lat, +pt.geo.lng]);
              // Pré-sélectionne le premier / celui cliqué
              selectPoint(pt.key, { from: 'marker', force: true });
              return;
            }
          }
          selectPointFromMarker(pt.key);
        };
      })(p));
      if (cluster) cluster.addLayer(m);
      else m.addTo(MAP_STATE.map);
      byKey[p.key] = m;
      sigs[p.key] = sig;
    }
    Object.keys(byKey).forEach(function (k) {
      if (wanted[k]) return;
      try {
        if (cluster) cluster.removeLayer(byKey[k]);
        else MAP_STATE.map.removeLayer(byKey[k]);
      } catch (e2) {}
      delete byKey[k];
      delete sigs[k];
    });
    updateMeMarker();
    updateSearchMarker();
    var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    MAP_STATE._lastMarkerMs = Math.round(t1 - t0);
    MAP_STATE._lastMarkerCount = points.length;
    syncExtentButtons();
  }
  function updateMeMarker() {
    if (!MAP_STATE.map || !window.L || MAP_STATE.myLat == null) return;
    var latlng = [MAP_STATE.myLat, MAP_STATE.myLng];
    if (!MAP_STATE.meMarker) {
      MAP_STATE.meMarker = L.circleMarker(latlng, { radius: 8, color: '#fff', weight: 2, fillColor: '#2b6cff', fillOpacity: 1 }).addTo(MAP_STATE.map);
      MAP_STATE.meCircle = L.circle(latlng, { radius: MAP_STATE.myAcc || 40, color: '#2b6cff', weight: 1, fillColor: '#2b6cff', fillOpacity: 0.12 }).addTo(MAP_STATE.map);
    } else {
      MAP_STATE.meMarker.setLatLng(latlng);
      MAP_STATE.meCircle.setLatLng(latlng);
      MAP_STATE.meCircle.setRadius(MAP_STATE.myAcc || 40);
    }
  }
  function updateSearchMarker() {
    if (!MAP_STATE.map || !window.L) return;
    if (!MAP_STATE.searchActive || MAP_STATE.searchLat == null) {
      if (MAP_STATE.searchMarker) {
        try { MAP_STATE.map.removeLayer(MAP_STATE.searchMarker); } catch (e) {}
        MAP_STATE.searchMarker = null;
      }
      return;
    }
    var latlng = [MAP_STATE.searchLat, MAP_STATE.searchLng];
    if (!MAP_STATE.searchMarker) {
      MAP_STATE.searchMarker = L.marker(latlng, {
        title: MAP_STATE.searchLabel || 'Recherche',
        zIndexOffset: 800
      }).addTo(MAP_STATE.map);
    } else MAP_STATE.searchMarker.setLatLng(latlng);
  }

  /* ---------- Géolocalisation ---------- */
  function setGeoMsg(msg, isErr) {
    MAP_STATE.geoMsg = msg || '';
    var el = $('map-geo-status');
    if (el) {
      el.textContent = MAP_STATE.geoMsg;
      el.title = MAP_STATE.geoMsg || 'Statut position';
      el.style.color = isErr ? 'var(--red)' : 'var(--text3)';
    }
  }
  function onPosition(pos) {
    MAP_STATE.myLat = pos.coords.latitude;
    MAP_STATE.myLng = pos.coords.longitude;
    MAP_STATE.myAcc = pos.coords.accuracy || 40;
    var prevCant = MAP_STATE.myCanton;
    resolveMyCanton();
    var cantTxt = MAP_STATE.myCanton ? (' · ' + MAP_STATE.myCanton) : '';
    setGeoMsg('Position OK (±' + Math.round(MAP_STATE.myAcc) + ' m)' + cantTxt, false);
    updateMeMarker();
    // Near tab retiré — pas de renderNearLists à chaque tick GPS
    var now = Date.now();
    var followOn = !!MAP_STATE.follow;
    var minGap = followOn ? 8000 : 2500;
    var due = !MAP_STATE._lastProxListAt || (now - MAP_STATE._lastProxListAt) >= minGap;
    if (prevCant !== MAP_STATE.myCanton) {
      refreshMapMarkers();
      due = true;
    }
    if (due && typeof renderTours === 'function' && isMapScreenActive()) {
      // Invalide le cache distances seulement si la position a bougé d’assez (≥ 40 m)
      // ou premier tick / changement de canton — évite re-renders inutiles en Suivi ON.
      var movedM = Infinity;
      try {
        if (MAP_STATE._lastDistRefLat != null && MAP_STATE._lastDistRefLng != null) {
          movedM = haversineKm(MAP_STATE._lastDistRefLat, MAP_STATE._lastDistRefLng, MAP_STATE.myLat, MAP_STATE.myLng) * 1000;
        }
      } catch (eMv) { movedM = Infinity; }
      var needDistRefresh = !isFinite(movedM) || movedM >= 40 || prevCant !== MAP_STATE.myCanton;
      if (needDistRefresh) {
        MAP_STATE._lastProxListAt = now;
        MAP_STATE._lastDistRefLat = MAP_STATE.myLat;
        MAP_STATE._lastDistRefLng = MAP_STATE.myLng;
        MAP_STATE._distCacheGen = (MAP_STATE._distCacheGen || 0) + 1;
        invalidateExtentCaches();
        // Distances affichées pour tous les tris → refresh liste (pas seulement Proximité)
        try { renderTours(); } catch (eT) {}
      } else {
        MAP_STATE._lastProxListAt = now;
      }
    }
    // Ouverture MAP : recentrer une seule fois dès que la position arrive (PR #66)
    tryAutoRecenterOnMe();
    // Suivi GPS : ne pas écraser le cadrage d’un client sélectionné (pin sous fenêtre)
    if (MAP_STATE.follow && MAP_STATE.map && !MAP_STATE.searchActive && !MAP_STATE.selectedKey) {
      setMapViewProgrammatic(
        [MAP_STATE.myLat, MAP_STATE.myLng],
        Math.max(MAP_STATE.map.getZoom(), zoomForRadiusKm(MAP_STATE.radiusKm))
      );
    }
  }
  function onGeoError(err) {
    var code = err && err.code, msg = 'Position indisponible';
    if (code === 1) msg = 'Permission refusée — activez la localisation pour ce site';
    else if (code === 2) msg = 'Position introuvable (GPS / réseau)';
    else if (code === 3) msg = 'Délai dépassé pour la position';
    else if (!window.isSecureContext && location.protocol !== 'https:') msg = 'La géolocalisation nécessite HTTPS';
    // Permission refusée / échec : garder la vue actuelle, message discret dans map-geo-status
    MAP_STATE.autoRecenterArmed = false;
    setGeoMsg(msg, true);
  }
  function locateOnce(recenter) {
    if (!navigator.geolocation) { setGeoMsg('Géolocalisation non supportée', true); return; }
    setGeoMsg('Recherche de votre position…', false);
    navigator.geolocation.getCurrentPosition(function (pos) {
      onPosition(pos);
      if (recenter && MAP_STATE.map && MAP_STATE.myLat != null) {
        clearSearchFocus(false);
        MAP_STATE.autoRecenterDone = true;
        MAP_STATE.autoRecenterArmed = false;
        setMapViewProgrammatic(
          [MAP_STATE.myLat, MAP_STATE.myLng],
          zoomForRadiusKm(MAP_STATE.radiusKm)
        );
      }
    }, onGeoError, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  }
  function toggleFollow() {
    if (!navigator.geolocation) { setGeoMsg('Géolocalisation non supportée', true); return; }
    var btn = $('map-btn-follow');
    if (MAP_STATE.follow) {
      MAP_STATE.follow = false;
      if (MAP_STATE.watchId != null) {
        try { navigator.geolocation.clearWatch(MAP_STATE.watchId); } catch (e) {}
        MAP_STATE.watchId = null;
      }
      if (btn) { btn.classList.remove('gf-on'); btn.textContent = 'Suivi OFF'; }
      setGeoMsg('Suivi arrêté', false);
      return;
    }
    MAP_STATE.follow = true;
    if (btn) { btn.classList.add('gf-on'); btn.textContent = 'Suivi ON'; }
    setGeoMsg('Suivi de position activé…', false);
    MAP_STATE.watchId = navigator.geolocation.watchPosition(onPosition, onGeoError, {
      enableHighAccuracy: true, timeout: 20000, maximumAge: 5000
    });
  }

  /* ---------- Recherche ---------- */
  function digitsOnly(s) { return String(s || '').replace(/\D/g, ''); }
  function foldSearch(s) {
    try {
      if (typeof norm === 'function') return norm(s);
    } catch (eN) {}
    return String(s || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function buildSearchHits(q) {
    q = String(q || '').trim();
    if (q.length < 2) return [];
    var ql = q.toLowerCase();
    var qn = foldSearch(q);
    var qd = digitsOnly(q);
    var clients = [];
    try { clients = DB.getClients() || []; } catch (e) { clients = []; }
    var hits = [];
    for (var i = 0; i < clients.length; i++) {
      var c = clients[i];
      if (!c || !passesFilters(c)) continue;
      var sk = siteKeyOf(c);
      // Cohérent MAP : pas de hit si aucune adresse de prospection OUI
      try {
        if (typeof window.clientHasMapProspectionAddress === 'function' && !window.clientHasMapProspectionAddress(c, sk)) continue;
      } catch (eProsp) {}
      // Union des capacités ancienne barre haute + volet
      try {
        if (typeof window.matchMapSearchQuery === 'function' && !window.matchMapSearchQuery(c, q)) continue;
      } catch (eMatch) {}
      var nom = String(c.nom || '');
      var siret = String(c.siret || '');
      var tva = String(c.tva || '');
      var key = String(c.key || c.manualKey || '');
      var addr = clientMainAddress(c).line;
      var ville = String(c.ville || '');
      var villeDisp = (typeof window.villeDisplayOf === 'function') ? window.villeDisplayOf(ville) : ville;
      var canton = String(c.canton || '');
      var vendeur = String(c.vendeur || '');
      var score = 0, kind = '';
      if (qd.length >= 6 && (digitsOnly(siret).indexOf(qd) >= 0 || digitsOnly(tva).indexOf(qd) >= 0 || digitsOnly(key).indexOf(qd) >= 0 || digitsOnly(sk).indexOf(qd) >= 0)) {
        score = 100; kind = 'id';
      } else if (foldSearch(nom).indexOf(qn) === 0 || nom.toLowerCase().indexOf(ql) === 0) {
        score = 90; kind = 'client';
      } else if (foldSearch(nom).indexOf(qn) >= 0 || nom.toLowerCase().indexOf(ql) >= 0) {
        score = 70; kind = 'client';
      } else if (foldSearch(canton).indexOf(qn) >= 0) {
        score = 60; kind = 'canton';
      } else if (foldSearch(vendeur).indexOf(qn) >= 0) {
        score = 55; kind = 'vendeur';
      } else if (foldSearch(addr).indexOf(qn) >= 0 || foldSearch(ville).indexOf(qn) >= 0 || foldSearch(villeDisp).indexOf(qn) >= 0) {
        score = 50; kind = 'address';
      } else {
        score = 40; kind = 'client';
      }
      if (!score) continue;
      var cache = getGeoCache();
      var geo = cache['site:' + sk] || null;
      hits.push({
        type: 'client', kind: kind, score: score, sk: sk, client: c,
        label: nom || 'Client',
        detail: (siret ? 'SIRET ' + siret + ' · ' : '') + (addr || villeDisp || ville || ''),
        lat: geo && geo.status === 'ok' ? +geo.lat : null,
        lng: geo && geo.status === 'ok' ? +geo.lng : null,
        address: addr,
        hasExtra: hasExtraAddresses(sk)
      });
    }
    hits.sort(function (a, b) { return b.score - a.score || a.label.localeCompare(b.label); });
    return hits.slice(0, 12);
  }
  function renderSearchDropdown(hits, q) {
    var dd = $('map-search-dd');
    if (!dd) return;
    if (!q || q.length < 2) { dd.style.display = 'none'; dd.innerHTML = ''; return; }
    var html = '';
    if (hits.length) {
      for (var i = 0; i < hits.length; i++) {
        var h = hits[i];
        html += '<div class="map-near-item" data-search-hit="' + i + '">'
          + '<div class="map-near-main">'
          + '<button type="button" class="map-client-name" data-open-sk="' + esc(h.sk) + '">' + esc(h.label) + '</button>'
          + extraBadgeHtml(h.sk)
          + '<div style="font-size:10px;color:var(--text3);margin-top:2px;">' + esc(h.detail) + '</div>'
          + '</div>'
          + '<button type="button" class="btn btn-ghost btn-sm" data-focus-hit="' + i + '" style="flex-shrink:0;font-size:10px;">Carte</button>'
          + '</div>';
      }
    }
    html += '<button type="button" class="map-near-item" id="map-search-as-address">'
      + '<div class="map-near-main"><div style="font-size:12px;font-weight:700;">📍 Chercher cette adresse sur la carte</div>'
      + '<div style="font-size:10px;color:var(--text3);">' + esc(q) + '</div></div></button>';
    dd.innerHTML = html;
    dd.style.display = 'block';
    var hitList = hits;
    bindVisitSelects(dd);
    Array.prototype.forEach.call(dd.querySelectorAll('[data-focus-hit]'), function (btn) {
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        var idx = parseInt(btn.getAttribute('data-focus-hit'), 10);
        activateClientSearch(hitList[idx]);
      };
    });
    Array.prototype.forEach.call(dd.querySelectorAll('[data-search-hit]'), function (row) {
      row.onclick = function (e) {
        if (e.target && (e.target.closest('[data-open-sk]') || e.target.closest('[data-focus-hit]') || e.target.closest('select') || e.target.closest('[data-stop]'))) return;
        var idx = parseInt(row.getAttribute('data-search-hit'), 10);
        activateClientSearch(hitList[idx]);
      };
    });
    var asAddr = $('map-search-as-address');
    if (asAddr) asAddr.onclick = function () { activateAddressSearch(q); };
  }
  function setSearchChrome(active) {
    var clearBtn = $('map-btn-clear-search');
    var accSearch = $('map-acc-search');
    if (clearBtn) clearBtn.style.display = active ? '' : 'none';
    if (accSearch) accSearch.style.display = active ? '' : 'none';
  }
  function syncUnifiedSearchToSheet(q) {
    q = String(q == null ? '' : q);
    try {
      if (typeof toursSearch !== 'undefined') toursSearch = q;
      window.toursSearch = q;
    } catch (eT) {
      try { window.toursSearch = q; } catch (eW) {}
    }
    var legacy = $('tours-search');
    if (legacy) legacy.value = q;
  }
  function clearSearchFocus(recenterMe) {
    MAP_STATE.searchActive = false;
    MAP_STATE.searchLat = null;
    MAP_STATE.searchLng = null;
    MAP_STATE.searchLabel = '';
    MAP_STATE.searchKind = '';
    MAP_STATE.searchQ = '';
    var inp = $('map-search');
    if (inp) inp.value = '';
    var dd = $('map-search-dd');
    if (dd) { dd.style.display = 'none'; dd.innerHTML = ''; }
    syncUnifiedSearchToSheet('');
    setSearchChrome(false);
    updateSearchMarker();
    try { refreshMapMarkers(); } catch (eM) {}
    renderNearLists();
    try {
      if (typeof renderTours === 'function') renderTours();
      else if (typeof debouncedTours === 'function') debouncedTours();
    } catch (eR) {}
    if (recenterMe && MAP_STATE.map && MAP_STATE.myLat != null) {
      setMapViewProgrammatic(
        [MAP_STATE.myLat, MAP_STATE.myLng],
        zoomForRadiusKm(MAP_STATE.radiusKm)
      );
    }
    persistMapWorkView();
  }
  function focusSearchPoint(lat, lng, label, kind) {
    MAP_STATE.searchActive = true;
    MAP_STATE.searchLat = lat;
    MAP_STATE.searchLng = lng;
    MAP_STATE.searchLabel = label || '';
    MAP_STATE.searchKind = kind || '';
    setSearchChrome(true);
    updateSearchMarker();
    if (MAP_STATE.map) {
      // Recherche active : centrer sur le résultat (ne pas laisser l’auto-GPS écraser)
      MAP_STATE.autoRecenterArmed = false;
      MAP_STATE.autoRecenterDone = true;
      setMapViewProgrammatic([lat, lng], 13);
    }
    MAP_STATE.panelSearchOpen = true;
    MAP_STATE.panelMeOpen = false;
    syncAccordionUi();
    renderNearLists();
    persistMapWorkView();
  }
  function activateClientSearch(hit) {
    if (!hit) return;
    var dd = $('map-search-dd');
    if (dd) dd.style.display = 'none';
    var inp = $('map-search');
    if (inp) inp.value = hit.label;
    MAP_STATE.searchQ = hit.label;
    syncUnifiedSearchToSheet(hit.label);
    try {
      if (typeof renderTours === 'function') renderTours();
    } catch (eRT) {}

    function go(lat, lng) {
      focusSearchPoint(lat, lng, hit.label, hit.kind || 'client');
      // Petite fenêtre (pas la fiche complète)
      selectPoint('site:' + hit.sk, { from: 'marker', force: true, reopen: true });
    }
    if (hit.lat != null && hit.lng != null) {
      go(hit.lat, hit.lng);
      return;
    }
    var addr = hit.address || '';
    if (!addr) {
      toastSafe('Adresse manquante pour ce client');
      if (hit.sk) selectClientFromSheet(hit.sk);
      return;
    }
    toastSafe('Géocodage de la recherche…');
    geocodeQuery(addr, {
      postcode: String((hit.client && (hit.client.cp || hit.client.codePostal)) || '').replace(/\s/g, '').slice(0, 5),
      dept: deptCodeFromClient(hit.client) || deptCodeFromCp(hit.client && (hit.client.cp || hit.client.codePostal))
    }).then(function (res) {
      if (!res) { toastSafe('Adresse introuvable'); return; }
      // met en cache le site si possible
      var p = { key: 'site:' + hit.sk, kind: 'site', sk: hit.sk, client: hit.client, addrKey: addrKeyFromParts(hit.client.adresse, hit.client.cp, hit.client.ville), address: addr };
      if (!isReadOnly()) writeGeoResult(p, res);
      refreshMapMarkers();
      go(res.lat, res.lng);
    }).catch(function () { toastSafe('Géocodage impossible'); });
  }
  function activateAddressSearch(q) {
    var dd = $('map-search-dd');
    if (dd) dd.style.display = 'none';
    MAP_STATE.searchQ = q;
    syncUnifiedSearchToSheet(q);
    try {
      if (typeof renderTours === 'function') renderTours();
    } catch (eRT) {}
    toastSafe('Recherche d’adresse…');
    geocodeQuery(q).then(function (res) {
      if (!res) { toastSafe('Adresse introuvable'); return; }
      focusSearchPoint(res.lat, res.lng, res.label || q, 'address');
      setGeoMsg('Recherche : ' + (res.label || q), false);
      try { refreshMapMarkers(); } catch (eM) {}
    }).catch(function () { toastSafe('Recherche d’adresse impossible'); });
  }

  /* ---------- Listes proximité ---------- */
  function syncAccordionUi() {
    var pMe = $('map-panel-me'), pSe = $('map-panel-search');
    var bMe = $('map-acc-me'), bSe = $('map-acc-search');
    if (pMe) pMe.classList.toggle('open', !!MAP_STATE.panelMeOpen);
    if (pSe) pSe.classList.toggle('open', !!MAP_STATE.panelSearchOpen && MAP_STATE.searchActive);
    if (bMe) bMe.setAttribute('aria-expanded', MAP_STATE.panelMeOpen ? 'true' : 'false');
    if (bSe) bSe.setAttribute('aria-expanded', (MAP_STATE.panelSearchOpen && MAP_STATE.searchActive) ? 'true' : 'false');
  }
  function visitSelectHtml(p) {
    var v = p.visit || visitOfClient(p.client, p.sk);
    var ro = isReadOnly();
    if (typeof renderVisitStatusSelect === 'function') {
      return renderVisitStatusSelect('', v.value, {
        className: 'form-input map-visit-select',
        attrs: ' data-visit-sk="' + esc(p.sk) + '"' + (ro ? ' disabled' : ''),
        emptyLabel: '—',
        style: ''
      });
    }
    return '<select class="form-input map-visit-select" data-visit-sk="' + esc(p.sk) + '"' + (ro ? ' disabled' : '') + '>'
      + '<option value=""' + (!v.value ? ' selected' : '') + '>—</option>'
      + '<option value="Prospecté"' + (v.value === 'Prospecté' ? ' selected' : '') + '>Visité</option>'
      + '<option value="À prospecter"' + (v.value === 'À prospecter' ? ' selected' : '') + '>À visiter</option>'
      + '<option value="Ne pas prospecter"' + (v.value === 'Ne pas prospecter' ? ' selected' : '') + '>Ne pas visiter</option>'
      + '</select>';
  }
  function renderNearItem(p) {
    var waze = wazeUrlForPoint(p);
    var v = p.visit || {};
    var pBtn = p.kind === 'site' ? projetQuickBtnHtml(p.client, p.sk) : '';
    return '<div class="map-near-item' + (MAP_STATE.selectedKey === p.key ? ' on' : '') + '" data-key="' + esc(p.key) + '">'
      + (pBtn ? '<div data-stop="1" style="flex-shrink:0;">' + pBtn + '</div>' : '')
      + '<div class="map-near-main">'
      + '<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'
      + '<button type="button" class="map-client-name" data-open-sk="' + esc(p.sk) + '">' + esc(p.label) + '</button>'
      + (p.kind === 'site' ? extraBadgeHtml(p.sk) : '')
      + '</div>'
      + '<div style="font-size:10px;color:var(--text3);margin-top:2px;">' + esc(p.subLabel) + (p.address ? ' · ' + esc(p.address) : '') + '</div>'
      + '<div style="font-size:9px;margin-top:2px;"><span style="color:' + (v.color || p.status.color) + ';">' + esc(v.label && v.label !== '—' ? v.label : p.status.label) + '</span></div>'
      + '<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px;" data-stop="1">' + visitSelectHtml(p) + '</div>'
      + '</div>'
      + '<div style="flex-shrink:0;text-align:right;">'
      + '<div style="font-size:12px;font-weight:800;color:var(--daf);margin-bottom:4px;">' + formatDist(p.distanceKm) + '</div>'
      + '<a class="btn btn-blue btn-sm" style="text-decoration:none;padding:3px 8px;font-size:10px;" target="_blank" rel="noopener" href="' + waze + '" onclick="event.stopPropagation();">🧭 Waze</a>'
      + '<button type="button" class="btn btn-ghost btn-sm" data-focus-key="' + esc(p.key) + '" style="margin-top:4px;font-size:10px;padding:2px 6px;">Carte</button>'
      + '</div></div>';
  }
  function bindVisitSelects(root) {
    if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll('select[data-visit-sk]'), function (sel) {
      sel.onchange = function () {
        var sk = sel.getAttribute('data-visit-sk');
        if (!setVisitOfClient(sk, sel.value)) {
          refreshAll();
          return;
        }
        toastSafe('Statut visite enregistré');
        refreshAll();
      };
    });
    Array.prototype.forEach.call(root.querySelectorAll('.tours-proj-quick'), function (btn) {
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        openMapProjectShortcut(btn.dataset.tva, btn.dataset.nom, btn.dataset.sk);
      };
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-open-sk]'), function (btn) {
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        // Plus d’accès direct à la fiche via le nom — petite fenêtre d’abord
        var sk = btn.getAttribute('data-open-sk');
        if (sk) selectClientFromSheet(sk);
      };
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-focus-key]'), function (btn) {
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        selectPoint(btn.getAttribute('data-focus-key'), { from: 'marker', force: true, reopen: true });
      };
    });
  }
  function fillNearPanel(panelId, metaId, near, emptyMsg) {
    var panel = $(panelId), meta = $(metaId);
    if (meta) meta.textContent = near.length ? (near.length + ' · ' + radiusExtentMetaLabel()) : '0';
    if (!panel) return;
    if (!near.length) {
      panel.innerHTML = '<div style="padding:10px 12px;font-size:12px;color:var(--text3);">' + esc(emptyMsg) + '</div>';
      return;
    }
    panel.innerHTML = near.map(renderNearItem).join('');
    bindVisitSelects(panel);
    Array.prototype.forEach.call(panel.querySelectorAll('.map-near-item'), function (row) {
      row.onclick = function (e) {
        if (e.target && (e.target.closest('[data-open-sk]') || e.target.closest('[data-focus-key]') || e.target.closest('[data-stop]') || e.target.closest('a') || e.target.closest('select'))) return;
        selectPoint(row.getAttribute('data-key'));
      };
    });
  }
  function renderNearLists(pointsOpt) {
    var points = withCoords(pointsOpt || collectMapPoints());
    var nearMe = nearFrom(MAP_STATE.myLat, MAP_STATE.myLng, points);
    fillNearPanel(
      'map-panel-me', 'map-acc-me-meta', nearMe,
      MAP_STATE.myLat == null
        ? 'Activez votre position pour voir les clients autour de vous.'
        : (isHors13Mode()
          ? 'Aucun client hors 13 géocodé.'
          : ('Aucun client géocodé dans ' + radiusThresholdKm() + ' km.'))
      );
    setSearchChrome(MAP_STATE.searchActive);
    if (MAP_STATE.searchActive && MAP_STATE.searchLat != null) {
      var nearSe = nearFrom(MAP_STATE.searchLat, MAP_STATE.searchLng, points);
      fillNearPanel(
        'map-panel-search', 'map-acc-search-meta', nearSe,
        'Aucun client géocodé autour de « ' + (MAP_STATE.searchLabel || 'recherche') + ' ».'
      );
    } else {
      var pSe = $('map-panel-search');
      if (pSe) pSe.innerHTML = '';
      var mSe = $('map-acc-search-meta');
      if (mSe) mSe.textContent = '—';
    }
    syncAccordionUi();
  }
  function renderFailList(pointsOpt) {
    var box = $('map-fail-list');
    if (!box) return;
    // Ne jamais afficher automatiquement — uniquement en mode bascule geo_fails
    if (MAP_STATE.qualityListMode !== 'geo_fails') {
      box.innerHTML = '';
      box.classList.remove('open');
      box.style.display = 'none';
      return;
    }
    var fails = failedAddresses(pointsOpt || collectMapPoints());
    var q = '';
    try {
      q = String(MAP_STATE.searchQ || '').trim();
      if (!q && typeof toursSearch !== 'undefined') q = String(toursSearch || '').trim();
    } catch (eQ) { q = ''; }
    var qn = q ? foldSearch(q) : '';
    if (qn) {
      fails = fails.filter(function (p) {
        var blob = foldSearch([p.label, p.address, p.ville, p.sk, p.canton].join(' '));
        return blob.indexOf(qn) >= 0;
      });
    }
    box.classList.add('open');
    box.style.display = 'block';
    if (!fails.length) {
      box.innerHTML = '<div style="font-size:11px;color:var(--text3);padding:8px 0;">'
        + (qn ? 'Aucune adresse introuvable pour « ' + esc(q) + ' ».' : 'Aucune adresse introuvable.')
        + '</div>';
      return;
    }
    var html = '<div style="font-size:10px;font-weight:700;color:var(--orange);margin-bottom:4px;">Adresses introuvables (' + fails.length + ')</div>'
      + '<div style="font-size:10px;color:var(--text2);margin-bottom:8px;line-height:1.4;">Touchez une fiche pour <strong>corriger les adresses</strong>, puis relancez le géocodage.</div>';
    for (var i = 0; i < Math.min(fails.length, 80); i++) {
      var p = fails[i];
      html += '<button type="button" class="map-fail-item" data-sk="' + esc(p.sk) + '" style="display:block;width:100%;text-align:left;background:transparent;border:none;border-bottom:1px solid var(--border);padding:6px 0;cursor:pointer;">'
        + '<div style="font-size:11px;font-weight:600;">' + esc(p.label) + extraBadgeHtml(p.sk) + '</div>'
        + '<div style="font-size:10px;color:var(--text3);">' + esc(p.address || '(vide)') + '</div></button>';
    }
    if (fails.length > 80) {
      html += '<div style="font-size:10px;color:var(--text3);padding:6px 0;">Liste limitée à 80 · ' + fails.length + ' au total</div>';
    }
    html += '<div style="padding:8px 0 4px;"><button type="button" class="btn btn-sm btn-primary" id="map-fail-correct-hint" style="width:100%;">Corriger les adresses — ouvrir la 1re fiche</button></div>';
    box.innerHTML = html;
    Array.prototype.forEach.call(box.querySelectorAll('.map-fail-item'), function (btn) {
      btn.onclick = function () {
        var sk = btn.getAttribute('data-sk');
        if (sk) selectClientFromSheet(sk);
      };
    });
    var correctBtn = $('map-fail-correct-hint');
    if (correctBtn && fails[0] && fails[0].sk) {
      correctBtn.onclick = function () { selectClientFromSheet(fails[0].sk); };
    }
  }

  function findPoint(key) {
    var pts = collectMapPoints();
    for (var i = 0; i < pts.length; i++) if (pts[i].key === key) return pts[i];
    return null;
  }
  function paintSelHalo(lat, lng) {
    if (MAP_STATE.pdmOn) return; // pas de halo en mode PDM
    try {
      if (MAP_STATE._selHighlight) MAP_STATE.map.removeLayer(MAP_STATE._selHighlight);
    } catch (eH0) {}
    try {
      MAP_STATE._selHighlight = L.circleMarker([lat, lng], {
        radius: 18,
        color: '#e8a020',
        weight: 2,
        fillColor: '#e8a020',
        fillOpacity: 0.18,
        interactive: false,
        className: 'map-sel-halo'
      }).addTo(MAP_STATE.map);
    } catch (eH1) {}
  }
  function pointsAtSameCoords(lat, lng, tol) {
    tol = tol == null ? 0.00008 : tol;
    var pts = withCoords(collectMapPoints()).filter(function (p) {
      return p && p.kind === 'site' && p.geo && p.geo.status === 'ok'
        && Math.abs(+p.geo.lat - lat) <= tol && Math.abs(+p.geo.lng - lng) <= tol
        && pointInMapExtent(p);
    });
    return pts;
  }
  function showSamePointPicker(pts, latlng) {
    var box = $('map-same-point-pick');
    if (!box || !pts || pts.length < 2) { hideSamePointPick(); return; }
    var pad = visibleSheetPadPx();
    box.style.bottom = (pad + 8) + 'px';
    box.innerHTML = '<div style="font-size:11px;font-weight:800;color:var(--daf);margin-bottom:4px;">Plusieurs clients ici</div>';
    pts.forEach(function (p) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = (p.label || p.sk || 'Client') + (p.address ? ' · ' + p.address : '');
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        hideSamePointPick();
        selectPoint(p.key, { from: 'marker', force: true, reopen: true });
      };
      box.appendChild(btn);
    });
    box.classList.add('show');
  }
  /**
   * Cadrage pin après mesures DOM réelles (volet + #map-detail déjà posés).
   * Appelé plusieurs fois (cluster / sheet mid / retries) — token annule l’ancien.
   */
  function focusSelectedClientPin(p, opts) {
    opts = opts || {};
    if (!p || !p.geo || p.geo.status !== 'ok' || !MAP_STATE.map) return;
    var lat = +p.geo.lat, lng = +p.geo.lng;
    var from = opts.from || 'marker';
    var targetZ = opts.targetZ;
    if (targetZ == null) {
      if (from === 'sheet') targetZ = 17;
      else {
        var z0 = MAP_STATE.map.getZoom();
        targetZ = z0 < 14 ? 15 : Math.max(z0, 14);
      }
    }
    if (targetZ < 14) targetZ = 14;
    try { positionMapDetailPanel(); } catch (ePos) {}
    try { if (MAP_STATE.map) MAP_STATE.map.invalidateSize({ animate: false }); } catch (eInv) {}
    paintSelHalo(lat, lng);
    focusMapPoint([lat, lng], targetZ, {
      expectDetail: opts.detail !== false,
      includeDetail: opts.detail !== false,
      settleMs: opts.settleMs != null ? opts.settleMs : 50,
      maxTries: 3
    });
  }
  /**
   * Sélection client + petite fenêtre (map-detail).
   * Ordre critique (bug Alain iPhone) :
   * 1) volet ≥ mid + invalidateSize
   * 2) #map-detail rendu + positionné (hauteur mesurée)
   * 3) zoom cluster / setView sans anim
   * 4) ensureLatLngInVisibleMap (panBy écran + retries)
   * 5) révélation liste — re-ensure après layout sheet
   */
  function selectPoint(key, opts) {
    opts = opts || {};
    if (!key) return;
    var from = opts.from || 'marker';
    var raw = String(key);
    var fullKey = raw.indexOf('site:') === 0 ? raw : ('site:' + raw.replace(/^site:/, ''));
    var already = MAP_STATE.selectedKey === fullKey
      || MAP_STATE.selectedKey === raw
      || MAP_STATE.selectedKey === ('site:' + raw.replace(/^site:/, ''));

    // Reclic marqueur sans force/reopen : retour vue d’ensemble (rare — selectPointFromMarker force+reopen).
    // Règle Alain prioritaire : reclic client sélectionné via from=marker+reopen → rouvre la petite fenêtre.
    if (already && opts.force !== true && from === 'marker' && opts.reopen !== true) {
      restoreSelectionOverview({ animate: true });
      _contourIntent = null;
      return;
    }

    _contourIntent = null;
    clearMapContour();
    setContourStatus(null);
    hideSamePointPick();
    hideSelFilterBanner();

    var p = findPoint(fullKey) || findPoint(raw);
    if (!p && raw.indexOf('site:') !== 0) p = findPoint('site:' + raw);
    if (!p) return;
    // Instantané de la sélection avant le zoom client (une fois par entrée en sélection)
    if (!already) {
      try { captureSelectionOverview(); } catch (eCap) {}
    }
    MAP_STATE.selectedKey = p.key;
    // Annule un éventuel ensure précédent
    MAP_STATE._pinEnsureToken++;

    try {
      if (MAP_STATE._selPopup && MAP_STATE.map) MAP_STATE.map.closePopup(MAP_STATE._selPopup);
    } catch (eP) {}
    MAP_STATE._selPopup = null;

    try { refreshMapMarkers(); } catch (eM) {}
    try { renderNearLists(); } catch (eN) {}

    // 1) Volet mid AVANT le cadrage (liste ET point) — sinon pad mesuré trop bas
    ensureSheetAtLeastMid();
    try { publishSheetCssVar(); } catch (eCss) {}

    // 2) Petite fenêtre avant mesures
    if (opts.detail !== false) {
      try { renderDetailPanel(p); } catch (eD) {}
      try { positionMapDetailPanel(); } catch (ePos) {}
    }

    var sk = p.sk || String(p.key).replace(/^site:/, '');
    var runFocus = function (extra) {
      extra = extra || {};
      focusSelectedClientPin(p, {
        from: from,
        detail: opts.detail,
        targetZ: extra.targetZ,
        settleMs: extra.settleMs != null ? extra.settleMs : 40
      });
    };

    if (p.geo && p.geo.status === 'ok' && MAP_STATE.map) {
      var lat = +p.geo.lat, lng = +p.geo.lng;
      paintSelHalo(lat, lng);
      var targetZ = from === 'sheet' ? 17 : (function () {
        var z0 = MAP_STATE.map.getZoom();
        return z0 < 14 ? 15 : Math.max(z0, 14);
      })();
      if (targetZ < 14) targetZ = 14;

      // Laisser le navigateur peindre sheet mid + detail (hauteur réelle)
      setTimeout(function () {
        if (MAP_STATE.selectedKey !== p.key) return;
        try { positionMapDetailPanel(); } catch (eP2) {}
        try { if (MAP_STATE.map) MAP_STATE.map.invalidateSize({ animate: false }); } catch (eI2) {}

        var selM = MAP_STATE.markersByKey && MAP_STATE.markersByKey[p.key];
        var clusterDone = false;
        var afterCluster = function () {
          if (clusterDone || MAP_STATE.selectedKey !== p.key) return;
          clusterDone = true;
          runFocus({ targetZ: Math.max(MAP_STATE.map.getZoom(), targetZ), settleMs: 30 });
          // Re-mesure après transition CSS volet / contenu détail
          setTimeout(function () {
            if (MAP_STATE.selectedKey !== p.key) return;
            try { positionMapDetailPanel(); } catch (eP3) {}
            ensureLatLngInVisibleMap([lat, lng], { maxTries: 3 });
          }, 280);
        };

        try {
          if (selM && MAP_STATE.cluster && typeof MAP_STATE.cluster.zoomToShowLayer === 'function') {
            MAP_STATE.cluster.zoomToShowLayer(selM, afterCluster);
            // Filet si zoomToShowLayer ne callback pas (déjà visible)
            setTimeout(afterCluster, 420);
          } else {
            afterCluster();
          }
        } catch (eShow) {
          afterCluster();
        }
      }, 70);
    }

    // 5) Liste : révélation (peut re-trigger sheet) — ensure déjà planifié ci-dessus
    revealSelectedInSheet(sk);
    try { syncVoirSelectionBtn(); } catch (eBtn) {}
    setTimeout(function () { try { syncVoirSelectionBtn(); } catch (eB2) {} }, 120);
  }

  /** Positionne #map-detail au-dessus du volet. */
  function positionMapDetailPanel() {
    var panel = $('map-detail');
    if (!panel || panel.style.display === 'none') return;
    try {
      var pad = visibleSheetPadPx();
      panel.style.bottom = pad + 'px';
      panel.style.zIndex = '55';
    } catch (e) {}
  }

  /** Clic ligne / nom dans le volet MAP : sélection + carte + petite fenêtre (reclic = réouvre). */
  function selectClientFromSheet(sk) {
    if (!sk) return;
    var key = String(sk).indexOf('site:') === 0 ? String(sk) : ('site:' + sk);
    selectPoint(key, { from: 'sheet', force: true, reopen: true });
  }
  function selectPointFromMarker(key) {
    selectPoint(key, { from: 'marker', reopen: true, force: true });
  }
  function hideMapDetailPanel() {
    var panel = $('map-detail');
    if (!panel) return;
    panel.style.display = 'none';
    panel.innerHTML = '';
  }
  function renderDetailPanel(p) {
    var panel = $('map-detail');
    if (!panel) return;
    if (!p) { hideMapDetailPanel(); return; }
    panel.style.display = 'block';
    positionMapDetailPanel();
    var fromLat = MAP_STATE.searchActive ? MAP_STATE.searchLat : MAP_STATE.myLat;
    var fromLng = MAP_STATE.searchActive ? MAP_STATE.searchLng : MAP_STATE.myLng;
    var dist = '';
    if (fromLat != null && p.geo && p.geo.status === 'ok') {
      dist = formatDist(haversineKm(fromLat, fromLng, +p.geo.lat, +p.geo.lng));
    }
    var hint = lastContactHint(p.client);
    var waze = wazeUrlForPoint(p);
    var v = p.visit || visitOfClient(p.client, p.sk);
    // Nom en texte (pas de lien fiche) — seul le bouton « Fiche client » ouvre la fiche
    panel.innerHTML =
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">'
      + '<div style="min-width:0;flex:1;">'
      + '<div style="font-size:14px;font-weight:800;color:var(--text);line-height:1.25;">' + esc(p.label) + '</div>'
      + (p.kind === 'site' ? extraBadgeHtml(p.sk) : '')
      + '<div style="font-size:10px;font-weight:700;margin-top:2px;"><span style="color:' + (v.color || p.status.color) + ';">' + esc(v.label && v.label !== '—' ? v.label : p.status.label) + '</span>'
      + (p.kind === 'extra' ? ' · ' + esc(p.subLabel) : (p.hasExtra ? ' · adresses compl.' : '')) + '</div>'
      + '</div>'
      + '<button type="button" class="btn btn-ghost btn-sm" id="map-detail-close" style="min-width:28px;" aria-label="Fermer">✕</button>'
      + '</div>'
      + '<div style="font-size:11px;color:var(--text2);margin-top:6px;line-height:1.4;">📍 ' + esc(p.address || 'Adresse manquante') + '</div>'
      + (dist ? '<div style="font-size:12px;font-weight:700;color:var(--daf);margin-top:4px;">Distance : ' + dist + (MAP_STATE.searchActive ? ' (depuis la recherche)' : ' (depuis moi)') + '</div>' : '')
      + (p.tel ? '<div style="font-size:11px;margin-top:4px;"><a href="tel:' + esc(p.tel) + '" style="color:var(--blue);">' + esc(p.tel) + '</a></div>' : '')
      + (p.siret ? '<div style="font-size:10px;color:var(--text3);margin-top:2px;">SIRET ' + esc(p.siret) + '</div>' : '')
      + (hint ? '<div style="font-size:10px;color:var(--text3);margin-top:4px;">Dernier suivi : ' + esc(hint) + '</div>' : '')
      + '<div style="margin-top:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><span style="font-size:10px;color:var(--text3);">Visite</span>' + visitSelectHtml(p) + '</div>'
      + '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;">'
      + '<button type="button" class="btn btn-primary btn-sm" id="map-open-fiche">Fiche client</button>'
      + '<a class="btn btn-blue btn-sm" style="text-decoration:none;" target="_blank" rel="noopener" href="' + waze + '">🧭 Waze</a>'
      + '</div>';
    var close = $('map-detail-close');
    if (close) close.onclick = function (e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      // ✕ = retour vue d’ensemble (désélection + recadrage). Reclic client = rouvre la fenêtre.
      restoreSelectionOverview({ animate: true });
    };
    var open = $('map-open-fiche');
    if (open) open.onclick = function (e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      hideMapDetailPanel();
      openClientFiche(p.sk);
    };
    bindVisitSelects(panel);
  }

  /* ---------- WorkViews / filtres ---------- */
  function triMaskLabel(st) {
    if (st === 'only') return ' ON';
    if (st === 'exclude') return ' OFF';
    return '';
  }
  function syncTriMaskBtn(id, state, baseLabel) {
    var el = $(id);
    if (!el) return;
    var st = state || 'neutral';
    el.textContent = baseLabel + triMaskLabel(st);
    el.className = (id === 'map-filter-projet' || id === 'btn-mask-plan-pv' ? 'btn btn-sm' : 'gf-chip')
      + (st === 'exclude' ? ' mask-exclude' : (st === 'only' ? ' mask-only' : ''));
  }
  var VISIT_OPTS = [
    { key: 'visite', label: 'Visité' },
    { key: 'a_visiter', label: 'À visiter' },
    { key: 'ne_pas', label: 'Ne pas visiter' }
  ];
  function normalizeVisitFilter(arr) {
    var allowed = { visite: 1, a_visiter: 1, ne_pas: 1 };
    var out = [];
    (arr || []).forEach(function (k) {
      k = String(k || '');
      if (allowed[k] && out.indexOf(k) < 0) out.push(k);
    });
    return out;
  }
  function visitFilterLabel(sel) {
    sel = normalizeVisitFilter(sel);
    if (!sel.length) return 'Statut de visite ▼';
    if (sel.length === 1) {
      var one = VISIT_OPTS.filter(function (o) { return o.key === sel[0]; })[0];
      return 'Visite : ' + (one ? one.label : sel[0]);
    }
    if (sel.length === 2) {
      var names = sel.map(function (k) {
        var o = VISIT_OPTS.filter(function (x) { return x.key === k; })[0];
        return o ? o.label : k;
      });
      return 'Visite : ' + names.join(' · ');
    }
    return 'Visite : ' + sel.length;
  }
  function closeVisitDrop() {
    var drop = $('vf-visit-drop');
    var btn = $('vf-visit-btn');
    if (drop) {
      drop.classList.remove('open');
      drop.setAttribute('aria-hidden', 'true');
      drop.style.display = 'none';
    }
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  function positionVisitDrop() {
    var drop = $('vf-visit-drop');
    var btn = $('vf-visit-btn');
    if (!drop || !btn) return;
    var r = btn.getBoundingClientRect();
    var w = Math.max(220, Math.min(300, window.innerWidth - 24));
    var left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
    var top = r.bottom + 5;
    var maxH = 280;
    if (top + Math.min(maxH, 200) > window.innerHeight - 12) {
      top = Math.max(12, r.top - Math.min(maxH, 220) - 5);
    }
    drop.style.top = Math.round(top) + 'px';
    drop.style.left = Math.round(left) + 'px';
    drop.style.width = w + 'px';
  }
  function openVisitDrop() {
    var drop = $('vf-visit-drop');
    var btn = $('vf-visit-btn');
    if (!drop || !btn) return;
    // Hors overflow/transform du pop-up pour ne pas couper le menu
    try {
      if (drop.parentNode !== document.body) document.body.appendChild(drop);
    } catch (eMove) {}
    syncVisitMultiUi();
    positionVisitDrop();
    drop.style.display = 'block';
    drop.classList.add('open');
    drop.setAttribute('aria-hidden', 'false');
    btn.setAttribute('aria-expanded', 'true');
  }
  function syncVisitMultiUi() {
    MAP_STATE.visitFilter = normalizeVisitFilter(MAP_STATE.visitFilter);
    var sel = MAP_STATE.visitFilter;
    var btn = $('vf-visit-btn');
    if (btn) {
      btn.textContent = visitFilterLabel(sel);
      btn.className = 'gf-chip' + (sel.length ? ' on' : '');
    }
    try {
      Array.prototype.forEach.call(document.querySelectorAll('#vf-visit-drop input[data-visit]'), function (cb) {
        var k = cb.getAttribute('data-visit');
        cb.checked = sel.indexOf(k) >= 0;
      });
    } catch (e) {}
  }
  function setVisitFilter(next, opts) {
    opts = opts || {};
    MAP_STATE.visitFilter = normalizeVisitFilter(next);
    invalidatePinPassCache();
    persistMapWorkView();
    syncVisitMultiUi();
    syncUnifiedFiltersButton();
    if (!opts.skipRefresh) {
      refreshAll();
      try { if (typeof renderTours === 'function') renderTours(); } catch (eR) {}
    }
  }
  function fillFilterOptions() {
    // Selects profil/vendeur/plan blanc retirés — multi GF + Plan bleu
    var act = $('map-filter-actifs'); if (act) act.value = MAP_STATE.actifs || 'actifs';
    syncTriMaskBtn('map-filter-projet', MAP_STATE.projetMask, 'Projet');
    syncVisitMultiUi();
    syncExtentButtons();
  }
  var _persistMapWVTimer = null;
  var _persistMapWVSig = '';
  function persistMapWorkView() {
    // Debounce + signature : évite JSON.stringify settings à chaque frappe / toggle
    clearTimeout(_persistMapWVTimer);
    _persistMapWVTimer = setTimeout(function () {
      try {
        var extent = MAP_STATE.mapExtent === 'all' ? 'all' : 'radius';
        if (MAP_STATE.mapExtent === 'canton') extent = 'radius';
        var payload = {
          radiusKm: MAP_STATE.radiusKm,
          radiusMode: MAP_STATE.radiusMode === 'hors_13' ? 'hors_13' : 'within',
          actifs: MAP_STATE.actifs || 'actifs',
          projetMask: MAP_STATE.projetMask,
          visitFilter: (MAP_STATE.visitFilter || []).slice(),
          panelMeOpen: MAP_STATE.panelMeOpen,
          panelSearchOpen: MAP_STATE.panelSearchOpen,
          mapExtent: extent,
          sheetTab: 'list',
          sheetHeight: MAP_STATE.sheetHeight || 'low',
          mapExtentFiltersOpen: !!MAP_STATE.mapExtentFiltersOpen,
          toursFiltersOpen: !!MAP_STATE.toursFiltersOpen
        };
        var sig = JSON.stringify(payload);
        if (sig === _persistMapWVSig) return;
        _persistMapWVSig = sig;
        var st = getSettings();
        if (!st.workViews) st.workViews = {};
        st.workViews.map = payload;
        persistSettings(st, false);
      } catch (e) {}
    }, 220);
  }
  function restoreMapWorkView() {
    try {
      var st = getSettings();
      var v = st.workViews && st.workViews.map;
      if (!v) return;
      if (v.radiusKm) MAP_STATE.radiusKm = +v.radiusKm || 10;
      // Migration douce : ancien « beyond / 50plus / hors_paca » → Rayon 10 ou Hors 13
      if (v.radiusMode === 'beyond' || v.radiusMode === '50plus') {
        MAP_STATE.radiusMode = 'within';
        MAP_STATE.radiusKm = 10;
      } else if (v.radiusMode === 'hors_13' || v.radiusMode === 'hors_paca') {
        MAP_STATE.radiusMode = 'hors_13';
      } else {
        MAP_STATE.radiusMode = 'within';
      }
      // Ignorer anciennes valeurs profil / vendeur / planMask (pas de migration cloud)
      if (v.actifs === 'actifs' || v.actifs === 'all' || v.actifs === 'inactifs') MAP_STATE.actifs = String(v.actifs);
      if (v.projetMask) MAP_STATE.projetMask = String(v.projetMask);
      else if (Array.isArray(v.projetFilter) && v.projetFilter.length) {
        var hasWith = v.projetFilter.indexOf('en_cours') >= 0 || v.projetFilter.indexOf('futur') >= 0;
        var hasSans = v.projetFilter.indexOf('sans') >= 0;
        if (hasWith && !hasSans) MAP_STATE.projetMask = 'only';
        else if (hasSans && !hasWith) MAP_STATE.projetMask = 'exclude';
        else MAP_STATE.projetMask = 'neutral';
      }
      // Migration douce : anciennes puces Visité/À visiter/Ne pas → même visitFilter
      if (Array.isArray(v.visitFilter)) MAP_STATE.visitFilter = normalizeVisitFilter(v.visitFilter);
      if (v.panelMeOpen != null) MAP_STATE.panelMeOpen = !!v.panelMeOpen;
      if (v.panelSearchOpen != null) MAP_STATE.panelSearchOpen = !!v.panelSearchOpen;
      // Migration : ancien « Mon canton » / mapExtent='canton' coincé → Rayon (km déjà persisté)
      // Ne jamais restaurer un focus canton (liste filtrée à 1 canton)
      if (v.mapExtent === 'all') MAP_STATE.mapExtent = 'all';
      else MAP_STATE.mapExtent = 'radius';
      MAP_STATE.mapFocusCanton = null;
      MAP_STATE.sheetTab = 'list';
      if (v.sheetHeight === 'low' || v.sheetHeight === 'mid' || v.sheetHeight === 'full') MAP_STATE.sheetHeight = v.sheetHeight;
      if (v.toursFiltersOpen != null) MAP_STATE.toursFiltersOpen = !!v.toursFiltersOpen;
      else if (v.mapExtentFiltersOpen != null) MAP_STATE.toursFiltersOpen = !!v.mapExtentFiltersOpen;
      MAP_STATE.mapExtentFiltersOpen = !!MAP_STATE.toursFiltersOpen;
    } catch (e) {}
  }

  /** Options distance (within ≤ km) + Hors 13. */
  var RADIUS_KM_OPTS = [
    { km: 5, mode: 'within', label: '5 km' },
    { km: 10, mode: 'within', label: '10 km' },
    { km: 25, mode: 'within', label: '25 km' },
    { km: 50, mode: 'within', label: '50 km' },
    { km: 0, mode: 'hors_13', label: 'Hors 13', wide: true }
  ];
  function syncExtentButtons() {
    // Normalise ancien mapExtent='canton' coincé
    if (MAP_STATE.mapExtent === 'canton') MAP_STATE.mapExtent = 'radius';
    ['radius', 'all'].forEach(function (ext) {
      var el = $('map-extent-' + ext);
      if (!el) return;
      var on = MAP_STATE.mapExtent === ext;
      el.className = 'gf-chip map-extent-keep' + (on ? ' on' : '');
    });
    var cantBtn = $('map-extent-canton');
    if (cantBtn) cantBtn.style.display = 'none';
    var radBtn = $('map-extent-radius');
    if (radBtn) {
      radBtn.textContent = radiusChipLabel();
      radBtn.title = isHors13Mode()
        ? 'Mode Hors 13 (hors Bouches-du-Rhône) — toucher pour changer'
        : 'Mode rayon ' + radiusThresholdKm() + ' km — toucher pour changer la distance';
    }
  }
  function positionRadiusPopover() {
    var pop = $('map-radius-popover');
    var btn = $('map-extent-radius');
    if (!pop) return;
    try {
      var top = 120;
      if (btn) {
        var r = btn.getBoundingClientRect();
        top = Math.round(r.bottom + 8);
        if (top < 72) top = 72;
        // Eviter de sortir bas écran iPhone
        var maxTop = Math.max(72, (window.innerHeight || 844) - 280);
        if (top > maxTop) top = maxTop;
      }
      pop.style.top = top + 'px';
    } catch (e) {}
  }
  function renderRadiusPopoverOpts() {
    var box = $('map-radius-opts');
    if (!box) return;
    var curKm = radiusThresholdKm();
    var curMode = isHors13Mode() ? 'hors_13' : 'within';
    box.innerHTML = RADIUS_KM_OPTS.map(function (opt) {
      var on = opt.mode === curMode && (opt.mode === 'hors_13' || opt.km === curKm);
      var cls = 'map-radius-opt' + (on ? ' on' : '') + (opt.wide ? ' map-radius-opt-wide' : '');
      return '<button type="button" class="' + cls + '" data-radius-km="' + opt.km
        + '" data-radius-mode="' + opt.mode + '">' + opt.label + '</button>';
    }).join('');
  }
  function closeRadiusPopover() {
    var ov = $('map-radius-popover-ov');
    if (!ov) return;
    ov.classList.remove('open');
    ov.setAttribute('aria-hidden', 'true');
  }
  function openRadiusPopover() {
    var ov = $('map-radius-popover-ov');
    if (!ov) return;
    renderRadiusPopoverOpts();
    positionRadiusPopover();
    ov.classList.add('open');
    ov.setAttribute('aria-hidden', 'false');
  }
  function fitHors13Bounds() {
    if (!MAP_STATE.map || !window.L) return;
    // Ne pas écraser une sélection client active
    if (MAP_STATE.selectedKey) return;
    var pts = withCoords(collectMapPoints()).filter(function (p) {
      return pointInMapExtent(p);
    });
    try {
      if (pts.length >= 2) {
        var b = window.L.latLngBounds(pts.map(function (p) {
          return [+p.geo.lat, +p.geo.lng];
        }));
        if (b && b.isValid()) {
          fitMapBounds(b.pad(0.15), { animate: true, maxZoom: 8 });
          return;
        }
      }
      // Peu de points / trop dispersés : vue France
      setMapViewProgrammatic([46.6, 2.5], 6);
    } catch (eF) {}
  }
  function applyRadiusKm(km, mode) {
    mode = mode === 'hors_13' ? 'hors_13' : 'within';
    if (mode === 'hors_13') {
      MAP_STATE.radiusMode = 'hors_13';
      // conserver radiusKm pour un éventuel retour within
      if ([5, 10, 25, 50].indexOf(+MAP_STATE.radiusKm) < 0) MAP_STATE.radiusKm = 10;
    } else {
      km = parseInt(km, 10) || 10;
      if ([5, 10, 25, 50].indexOf(km) < 0) km = 10;
      MAP_STATE.radiusKm = km;
      MAP_STATE.radiusMode = 'within';
    }
    MAP_STATE.mapExtent = 'radius';
    invalidateExtentCaches();
    clearMapFocusCanton({ clearContour: true });
    clearMapContour();
    persistMapWorkView();
    syncExtentButtons();
    closeRadiusPopover();
    try { MAP_STATE._iconMode = null; } catch (eI) {}

    function refreshAfter() {
      try { recountHors13Unlocalized(); } catch (eC) {}
      refreshMapMarkers();
      renderNearLists();
      if (typeof renderTours === 'function' && isMapScreenActive()) {
        try { renderTours(); } catch (eR) {}
      }
      try {
        if (isHors13Mode()) {
          fitHors13Bounds();
          // Contour async / afterSheet peuvent peindre après : re-cadrer sans fit canton
          setTimeout(function () {
            if (isHors13Mode() && !MAP_STATE.selectedKey) fitHors13Bounds();
          }, 700);
        } else if (MAP_STATE.map && MAP_STATE.myLat != null && !MAP_STATE.selectedKey) {
          setMapViewProgrammatic(
            [MAP_STATE.myLat, MAP_STATE.myLng],
            zoomForRadiusKm(MAP_STATE.radiusKm)
          );
        }
      } catch (eZ) {}
    }

    if (mode === 'hors_13') {
      ensureDept13Geom().then(function () { refreshAfter(); });
    } else {
      refreshAfter();
    }
  }
  /**
   * Nombre de filtres « hors défaut » (carte + liste) pour badge du bouton unique.
   * Défauts : masks exclus/accessible/inactifs/sitesSec = exclude ; le reste neutre/all.
   */
  function countActiveMapFilters() {
    var n = 0;
    try {
      // Multi visite : 1 point badge si au moins un statut (contrôle unique)
      if ((MAP_STATE.visitFilter || []).length) n++;
      if (MAP_STATE.projetMask && MAP_STATE.projetMask !== 'neutral') n++;
      // Défaut prospection = actifs → compte si élargi / restreint autrement
      if (MAP_STATE.actifs && MAP_STATE.actifs !== 'actifs') n++;
    } catch (eM) {}
    try {
      var GFref = (typeof GF !== 'undefined' && GF) ? GF : (window.GF || {});
      var defaults = {
        toursMaskExclus: 'exclude',
        toursMaskAccessible: 'exclude',
        toursMaskSitesSec: 'exclude',
        toursMaskSansFiche: 'neutral',
        toursMaskPlanInclus: 'neutral',
        toursFUrgent: 'neutral',
        toursFProtocole: 'neutral',
        toursTypeFilter: 'tous'
      };
      Object.keys(defaults).forEach(function (k) {
        var cur = GFref[k] != null ? GFref[k] : defaults[k];
        if (String(cur) !== String(defaults[k])) n++;
      });
      if (GFref.masquerFlotteNationaleTours) n++;
      if (typeof toursF !== 'undefined' && toursF && toursF !== 'all') n++;
      if (Array.isArray(GFref.vendeursTours) && GFref.vendeursTours.length) n++;
      if (Array.isArray(GFref.cbToursProfils) && GFref.cbToursProfils.length) {
        try {
          var defP = (typeof resolveDefaultToursProfils === 'function') ? resolveDefaultToursProfils() : null;
          if (!defP || defP.length !== GFref.cbToursProfils.length) n++;
          else {
            var a = GFref.cbToursProfils.slice().sort().join('|');
            var b = defP.slice().sort().join('|');
            if (a !== b) n++;
          }
        } catch (ePr) { n++; }
      }
    } catch (eG) {}
    return n;
  }
  function syncUnifiedFiltersButton() {
    var btn = $('map-filters-toggle');
    if (!btn) return;
    var open = !!MAP_STATE.toursFiltersOpen;
    var n = countActiveMapFilters();
    var on = open || n > 0;
    btn.className = 'gf-chip map-extent-keep' + (on ? ' on' : '');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    var label = 'Filtres';
    if (n > 0) label += ' <span class="map-filters-count">' + n + '</span>';
    btn.innerHTML = label;
    btn.title = open
      ? 'Masquer le panneau filtres'
      : (n > 0 ? (n + ' filtre(s) actif(s) — afficher le panneau') : 'Afficher tous les filtres (carte + liste)');
  }
  function syncFiltersPopoverUi() {
    var ov = $('map-filters-popover-ov');
    if (!ov) return;
    var open = !!MAP_STATE.toursFiltersOpen;
    ov.classList.toggle('open', open);
    ov.setAttribute('aria-hidden', open ? 'false' : 'true');
    syncUnifiedFiltersButton();
  }
  function openFiltersPopover() {
    MAP_STATE.toursFiltersOpen = true;
    MAP_STATE.mapExtentFiltersOpen = true;
    try { closeRadiusPopover(); } catch (eR) {}
    try { fillFilterOptions(); } catch (eF) {}
    try {
      if (typeof updateToursMaskButtons === 'function') updateToursMaskButtons();
    } catch (eU) {}
    syncFiltersPopoverUi();
    persistMapWorkView();
  }
  function closeFiltersPopover() {
    closeVisitDrop();
    MAP_STATE.toursFiltersOpen = false;
    MAP_STATE.mapExtentFiltersOpen = false;
    syncFiltersPopoverUi();
    persistMapWorkView();
  }
  /** Ouvre / ferme la feuille modale filtres depuis le bouton haut. */
  function toggleUnifiedFiltersPanel() {
    if (MAP_STATE.toursFiltersOpen) closeFiltersPopover();
    else openFiltersPopover();
  }
  /** Réinit. filtres liste + carte (sans effacer la recherche unifiée). */
  function resetUnifiedMapFilters() {
    try {
      if (typeof ensureToursMaskTriState === 'function') ensureToursMaskTriState();
      if (typeof GF !== 'undefined') {
        GF.toursMaskExclus = 'exclude';
        GF.toursMaskAccessible = 'exclude';
        GF.toursMaskSitesSec = 'exclude';
        GF.toursMaskSansFiche = 'neutral';
        GF.toursMaskPlanInclus = 'neutral';
        GF.toursFUrgent = 'neutral';
        GF.toursFProtocole = 'neutral';
        GF.toursTypeFilter = 'tous';
        GF.masquerFlotteNationaleTours = false;
        if (Array.isArray(GF.vendeursTours)) GF.vendeursTours = [];
      }
      if (typeof toursF !== 'undefined') toursF = 'all';
    } catch (eG) {}
    MAP_STATE.visitFilter = [];
    MAP_STATE.planMask = 'neutral';
    MAP_STATE.projetMask = 'neutral';
    MAP_STATE.profil = '';
    MAP_STATE.vendeur = '';
    MAP_STATE.actifs = 'actifs';
    MAP_STATE.qualityListMode = null;
    closeVisitDrop();
    invalidatePinPassCache();
    try {
      Array.prototype.forEach.call(document.querySelectorAll('#tours-fpills .fpill'), function (p) {
        p.classList.toggle('active', (p.getAttribute('data-f') || '') === 'all');
      });
    } catch (eP) {}
    persistMapWorkView();
    try { fillFilterOptions(); } catch (eF) {}
    try {
      if (typeof updateToursMaskButtons === 'function') updateToursMaskButtons();
    } catch (eU) {}
    refreshAll();
    try {
      if (typeof renderTours === 'function') renderTours();
    } catch (eR) {}
    syncUnifiedFiltersButton();
  }
  function syncSheetTabUi() {
    MAP_STATE.sheetTab = 'list';
    var listWrap = $('map-sheet-list'), nearWrap = $('map-near-wrap');
    if (listWrap) {
      listWrap.style.display = MAP_STATE.qualityListMode === 'geo_fails' ? 'none' : '';
    }
    if (nearWrap) {
      nearWrap.style.display = 'none';
      nearWrap.setAttribute('aria-hidden', 'true');
    }
    var kpi = $('map-sheet-kpi');
    if (kpi) kpi.style.display = '';
    var qa = $('map-quality-alerts');
    if (qa) qa.style.display = '';
    var legacyToursBtn = $('map-tours-filters-toggle');
    if (legacyToursBtn) legacyToursBtn.style.display = 'none';
    syncExtentFiltersUi();
    syncFiltersPopoverUi();
    try { syncQualityAlertsUi(); } catch (eQa) {}
  }
  function syncExtentFiltersUi() {
    var bar = $('map-extent-bar');
    if (!bar) return;
    // Chips portée (Rayon / Tout) toujours visibles — visite est dans le pop-up Filtres
    bar.classList.add('map-extent-collapsed');
    syncUnifiedFiltersButton();
  }
  function syncSheetHeight() {
    var sheet = $('map-lists');
    if (!sheet) return;
    sheet.classList.remove('sheet-mid', 'sheet-full', 'sheet-low');
    var h = MAP_STATE.sheetHeight || 'low';
    if (h === 'full') sheet.classList.add('sheet-full');
    else if (h === 'mid') sheet.classList.add('sheet-mid');
    else sheet.classList.add('sheet-low');
    publishSheetCssVar();
    try { positionMapDetailPanel(); } catch (eP) {}
  }
  function cycleSheetHeight() {
    var order = ['low', 'mid', 'full'];
    var i = order.indexOf(MAP_STATE.sheetHeight || 'low');
    MAP_STATE.sheetHeight = order[(i + 1) % order.length];
    syncSheetHeight();
    persistMapWorkView();
    onMapChromeHeightChanged();
  }

  function bindMapUi() {
    if (MAP_STATE.bound) return;
    MAP_STATE.bound = true;

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.id === 'map-btn-recenter' || (t.closest && t.closest('#map-btn-recenter'))) locateOnce(true);
      else if (t.id === 'map-voir-selection' || (t.closest && t.closest('#map-voir-selection'))) {
        e.preventDefault();
        restoreSelectionOverview({ animate: true });
      }
      else if (t.id === 'map-btn-follow' || (t.closest && t.closest('#map-btn-follow'))) toggleFollow();
      else if (t.id === 'map-btn-geocode' || (t.closest && t.closest('#map-btn-geocode'))) runGeocodeBatch(true);
      else if (t.id === 'map-btn-geo-repair' || (t.closest && t.closest('#map-btn-geo-repair'))) {
        e.preventDefault();
        promptRepairInvalidGeo();
      }
      else if (t.id === 'map-btn-pdm' || (t.closest && t.closest('#map-btn-pdm'))) {
        e.preventDefault();
        togglePdmMode();
      }
      else if (t.id === 'map-btn-clear-search' || (t.closest && t.closest('#map-btn-clear-search'))) clearSearchFocus(true);
      else if (t.id === 'map-search-clear' || (t.closest && t.closest('#map-search-clear'))) clearSearchFocus(true);
      else if (t.id === 'map-filter-projet' || (t.closest && t.closest('#map-filter-projet'))) {
        MAP_STATE.projetMask = cycleTriMask(MAP_STATE.projetMask || 'neutral');
        invalidatePinPassCache();
        persistMapWorkView();
        refreshAll();
        try { if (typeof renderTours === 'function') renderTours(); } catch (ePr) {}
      } else if (t.id === 'vf-visit-btn' || (t.closest && t.closest('#vf-visit-btn'))) {
        e.preventDefault();
        e.stopPropagation();
        var dropOpen = $('vf-visit-drop');
        if (dropOpen && dropOpen.classList.contains('open')) closeVisitDrop();
        else openVisitDrop();
        return;
      } else if (t.id === 'vf-visit-all' || (t.closest && t.closest('#vf-visit-all'))) {
        e.preventDefault();
        e.stopPropagation();
        setVisitFilter(VISIT_OPTS.map(function (o) { return o.key; }));
        return;
      } else if (t.id === 'vf-visit-clear' || (t.closest && t.closest('#vf-visit-clear'))) {
        e.preventDefault();
        e.stopPropagation();
        setVisitFilter([]);
        return;
      } else if (t.closest && t.closest('#vf-visit-drop')) {
        // Cases à cocher : change séparé — ne pas fermer Filtres ni le menu
        e.stopPropagation();
        return;
      } else {
        closeVisitDrop();
      }
      if (t.id === 'map-radius-popover-close' || (t.closest && t.closest('#map-radius-popover-close'))) {
        closeRadiusPopover();
      } else if (t.closest && t.closest('#map-radius-opts') && t.closest('[data-radius-km]')) {
        var opt = t.closest('[data-radius-km]');
        applyRadiusKm(opt.getAttribute('data-radius-km'), opt.getAttribute('data-radius-mode'));
      } else if (t.id === 'map-radius-popover-ov') {
        closeRadiusPopover();
      } else if (t.id === 'map-extent-radius' || (t.closest && t.closest('#map-extent-radius'))) {
        MAP_STATE.mapExtent = 'radius';
        invalidateExtentCaches();
        clearMapFocusCanton({ clearContour: true });
        clearMapContour();
        persistMapWorkView();
        syncExtentButtons();
        refreshAll();
        if (typeof renderTours === 'function') try { renderTours(); } catch (eExtR) {}
        openRadiusPopover();
      } else if (t.id === 'map-extent-all'
        || (t.closest && t.closest('#map-extent-all'))) {
        closeRadiusPopover();
        MAP_STATE.mapExtent = 'all';
        invalidateExtentCaches();
        clearMapFocusCanton({ clearContour: true });
        clearMapContour();
        persistMapWorkView();
        syncExtentButtons();
        refreshAll();
        if (typeof renderTours === 'function') try { renderTours(); } catch (eExt) {}
      } else if (t.id === 'map-sheet-handle' || (t.closest && t.closest('#map-sheet-handle'))) {
        cycleSheetHeight();
      } else if (t.id === 'map-filters-popover-close' || t.id === 'map-filters-done'
        || (t.closest && (t.closest('#map-filters-popover-close') || t.closest('#map-filters-done')))) {
        closeFiltersPopover();
      } else if (t.id === 'map-filters-reset' || (t.closest && t.closest('#map-filters-reset'))) {
        resetUnifiedMapFilters();
      } else if (t.id === 'map-filters-popover-ov') {
        closeFiltersPopover();
      } else if (t.id === 'map-filters-toggle' || (t.closest && t.closest('#map-filters-toggle'))) {
        toggleUnifiedFiltersPanel();
      } else if (t.id === 'map-tours-filters-toggle' || (t.closest && t.closest('#map-tours-filters-toggle'))) {
        toggleUnifiedFiltersPanel();
      } else if (!(t.closest && t.closest('#map-search-wrap'))) {
        var dd = $('map-search-dd');
        if (dd) dd.style.display = 'none';
      }
    });

    document.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || t.id !== 'map-search') return;
      var q = t.value || '';
      MAP_STATE.searchQ = q;
      syncUnifiedSearchToSheet(q);
      clearTimeout(MAP_STATE._searchT);
      MAP_STATE._searchT = setTimeout(function () {
        renderSearchDropdown(buildSearchHits(q), q);
        // Déjà debouncé 200 ms ici : renderTours direct (évite 180+200 ms)
        try {
          if (typeof renderTours === 'function') renderTours();
          else if (typeof debouncedTours === 'function') debouncedTours();
        } catch (eT) {}
        try { refreshMapMarkers(); } catch (eM) {}
      }, 200);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var t = e.target;
      if (!t || t.id !== 'map-search') return;
      e.preventDefault();
      var q = String(t.value || '').trim();
      if (!q) return;
      var hits = buildSearchHits(q);
      if (hits.length) activateClientSearch(hits[0]);
      else activateAddressSearch(q);
    });

    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.getAttribute && t.getAttribute('data-visit') && t.closest && t.closest('#vf-visit-drop')) {
        var key = t.getAttribute('data-visit');
        var vf = normalizeVisitFilter(MAP_STATE.visitFilter);
        var ix = vf.indexOf(key);
        if (t.checked) {
          if (ix < 0) vf.push(key);
        } else if (ix >= 0) {
          vf.splice(ix, 1);
        }
        setVisitFilter(vf);
        return;
      }
      if (!t.id) return;
      if (t.id === 'map-filter-actifs') {
        MAP_STATE.actifs = t.value || 'actifs';
        invalidatePinPassCache();
        persistMapWorkView();
        refreshAll();
        try { if (typeof renderTours === 'function') renderTours(); } catch (eA) {}
        syncUnifiedFiltersButton();
      } else if (t.id === 'tours-sort-sel') {
        try {
          if (typeof window.v2PersistToursWorkView === 'function') window.v2PersistToursWorkView();
          else if (typeof persistToursWorkView === 'function') persistToursWorkView();
        } catch (eS) {}
        try { if (typeof renderTours === 'function') renderTours(); } catch (eR) {}
      }
    });
    window.addEventListener('resize', function () {
      var drop = $('vf-visit-drop');
      if (drop && drop.classList.contains('open')) positionVisitDrop();
    });

    window.addEventListener('online', function () {
      var note = $('map-offline-note');
      if (note) note.style.display = 'none';
      if (typeof currentScreen !== 'undefined' && currentScreen === 'map') {
        updateGeocodeUi('Réseau de retour — reprise du géocodage…', { state: 'busy' });
        setTimeout(function () { runGeocodeBatch(false); }, 400);
      }
    });
    window.addEventListener('offline', function () {
      var note = $('map-offline-note');
      if (note) {
        note.style.display = 'block';
        note.textContent = 'Hors ligne — lecture seule. Pas d’écriture dans le coffre.';
      }
      if (MAP_STATE.geocodeBusy) MAP_STATE.geocodeAbort = true;
      updateGeocodeUi('Hors ligne — géocodage en pause (lecture seule)', { state: 'warn' });
    });
  }

  function refreshAll() {
    fillFilterOptions();
    syncExtentButtons();
    syncSheetTabUi();
    syncSheetHeight();
    syncUnifiedFiltersButton();
    var points = collectMapPoints();
    if (MAP_STATE.mapExtent === 'canton') resolveMyCanton(points);
    refreshMapMarkers(points);
    // Panneaux near : throttle (Suivi/GPS a déjà un seuil) — évite tri 2500 × filtre
    var nowNear = Date.now();
    var nearDue = MAP_STATE.searchActive
      || !MAP_STATE._lastProxListAt
      || (nowNear - MAP_STATE._lastProxListAt) >= 350;
    if (nearDue && (MAP_STATE.panelMeOpen || MAP_STATE.panelSearchOpen || MAP_STATE.searchActive)) {
      MAP_STATE._lastProxListAt = nowNear;
      renderNearLists(points);
    }
    // Listes qualité : uniquement si Alain a basculé une alerte (pas d’auto-affichage)
    syncQualityAlertsUi();
    if (MAP_STATE.selectedKey) {
      var sel = null;
      for (var i = 0; i < points.length; i++) {
        if (points[i].key === MAP_STATE.selectedKey) { sel = points[i]; break; }
      }
      renderDetailPanel(sel);
    }
  }

  function softRefreshMapNow(detail) {
    detail = detail || {};
    if (!isMapScreenActive()) return;
    if (!MAP_STATE.map || !window.L) {
      renderMapScreen();
      return;
    }
    invalidatePinPassCache();
    if (detail.skipSheet) {
      // Chemin léger : pins seulement (recherche / bench) — pas de liste ni panneaux near
      var ptsLite = collectMapPoints();
      if (MAP_STATE.mapExtent === 'canton') resolveMyCanton(ptsLite);
      refreshMapMarkers(ptsLite);
    } else {
      refreshAll();
      try { if (typeof renderTours === 'function') renderTours(); } catch (eSheet) {}
    }
    if (MAP_STATE.pdmOn) {
      try { refreshPdmMode({ soft: true }); } catch (ePdm) {}
    }
    // Ne pas relancer le géocodage pour un simple drapeau (ex. prospection OUI/NON)
    // ni quand regeocode est explicitement false.
    var kinds = detail.kinds || [];
    var isFlagOnly = kinds.length && kinds.every(function (k) {
      return k === 'prospection' || k === 'visit';
    });
    var needGeo = !isFlagOnly && (
      detail.regeocode === true
      || (detail.regeocode !== false && kinds && (
        kinds.indexOf('address') >= 0
        || kinds.indexOf('extra') >= 0
        || kinds.indexOf('client') >= 0
        || kinds.indexOf('cloud') >= 0
      ))
    );
    if (needGeo && !isReadOnly() && navigator.onLine) {
      setTimeout(function () { runGeocodeBatch(false); }, 200);
    }
  }

  /** Rafraîchissement léger (débounced) quand une autre page / le cloud a modifié les données. */
  function softRefreshMap(detail) {
    detail = detail || {};
    if (!SOFT_REFRESH_PENDING) SOFT_REFRESH_PENDING = { kinds: [], regeocode: false };
    var pending = SOFT_REFRESH_PENDING;
    if (detail.regeocode) pending.regeocode = true;
    if (detail.kinds && detail.kinds.length) {
      detail.kinds.forEach(function (k) {
        if (pending.kinds.indexOf(k) < 0) pending.kinds.push(k);
      });
    }
    if (detail.sk) pending.sk = detail.sk;
    clearTimeout(SOFT_REFRESH_TIMER);
    SOFT_REFRESH_TIMER = setTimeout(function () {
      var d = SOFT_REFRESH_PENDING;
      SOFT_REFRESH_PENDING = null;
      softRefreshMapNow(d || detail);
    }, 90);
  }

  function renderMapScreen() {
    restoreMapWorkView();
    // Persistance liste (toursSearch) → barre haute unique
    try {
      var persistedQ = '';
      if (typeof toursSearch !== 'undefined' && String(toursSearch || '').trim()) persistedQ = String(toursSearch).trim();
      if (persistedQ) {
        MAP_STATE.searchQ = persistedQ;
        var inpOpen = $('map-search');
        if (inpOpen && !String(inpOpen.value || '').trim()) inpOpen.value = persistedQ;
      } else if (MAP_STATE.searchQ) {
        syncUnifiedSearchToSheet(MAP_STATE.searchQ);
        var inp2 = $('map-search');
        if (inp2 && !inp2.value) inp2.value = MAP_STATE.searchQ;
      }
    } catch (eSync) {}
    bindMapUi();
    fillFilterOptions();
    setSearchChrome(MAP_STATE.searchActive);
    syncAccordionUi();
    syncExtentButtons();
    syncSheetTabUi();
    syncExtentFiltersUi();
    syncSheetHeight();
    publishSheetCssVar();
    // À chaque ouverture MAP : préparer un recentrage GPS unique (sauf recherche active)
    // (logique existante map-recenter-001 / PR #66 — non dupliquée)
    if (!MAP_STATE.searchActive) armAutoRecenterOnOpen();
    else {
      MAP_STATE.autoRecenterArmed = false;
      MAP_STATE.autoRecenterDone = true;
    }
    var geoBtn = $('map-btn-geocode');
    if (geoBtn) {
      geoBtn.disabled = isReadOnly();
      geoBtn.title = isReadOnly() ? 'Hors ligne — écriture coffre interdite' : 'Relancer le géocodage';
    }
    var repairBtn = $('map-btn-geo-repair');
    if (repairBtn) {
      repairBtn.disabled = isReadOnly();
      repairBtn.title = isReadOnly()
        ? 'Hors ligne — réparation interdite'
        : 'Détecter coords hors zone (France / département) et les remettre à géocoder';
    }
    // Reprise UI si un batch tourne encore en arrière-plan après un changement d’onglet
    if (MAP_STATE.geocodeBusy) {
      updateGeocodeUi('Géocodage des adresses en cours…', { state: 'busy' });
    } else if (isReadOnly() || !navigator.onLine) {
      updateGeocodeUi('Hors ligne — géocodage en pause (lecture seule)', { state: 'warn', pct: 0 });
    }
    // Volet liste (ex-Tournées) : canton/ville + filtres
    try { if (typeof renderTours === 'function') renderTours(); } catch (eSheet) {}
    if (isHors13Mode()) {
      try { ensureDept13Geom().then(function () { try { refreshMapMarkers(); if (typeof renderTours === 'function') renderTours(); } catch (eH) {} }); } catch (eP) {}
    }
    ensureLeaflet().then(function () {
      initMap();
      refreshAll();
      locateOnce(false);
      onMapChromeHeightChanged();
      // Ne regéocode que ce qui manque (cache coffre inchangé) ; si busy, runGeocodeBatch rafraîchit l’UI
      setTimeout(function () { runGeocodeBatch(false); }, 500);
    }).catch(function (err) {
      var note = $('map-offline-note');
      if (note) {
        note.style.display = 'block';
        note.textContent = 'Impossible de charger la carte (Leaflet). ' + (err && err.message ? err.message : '');
      }
      toastSafe('Carte indisponible');
      renderNearLists();
      syncQualityAlertsUi();
    });
  }

  function leaveMapScreen() {
    if (MAP_STATE.follow) {
      MAP_STATE.follow = false;
      if (MAP_STATE.watchId != null && navigator.geolocation) {
        try { navigator.geolocation.clearWatch(MAP_STATE.watchId); } catch (e) {}
        MAP_STATE.watchId = null;
      }
      var btn = $('map-btn-follow');
      if (btn) { btn.classList.remove('gf-on'); btn.textContent = 'Suivi OFF'; }
    }
    // Pas de liste qualité persistée à la réouverture MAP
    if (MAP_STATE.qualityListMode) {
      MAP_STATE.qualityListMode = null;
      try { clearQualitySansFicheGhost(); } catch (eQ) {}
    }
    // Focus canton session-only — ne pas laisser mapExtent='canton' coincé
    MAP_STATE.mapFocusCanton = null;
    if (MAP_STATE.mapExtent === 'canton') MAP_STATE.mapExtent = 'radius';
    try { if (MAP_STATE.pdmOn) disablePdmMode(); } catch (ePdmLeave) {}
    // Ne PAS interrompre le géocodage : il continue en arrière-plan.
    // Au retour / rechargement, seuls les manquants sont repris (cache geoCache).
  }

  var _prevShow = window.showScreen;
  window.showScreen = function (name) {
    var leaving = (typeof currentScreen !== 'undefined') ? currentScreen : null;
    if (leaving === 'map' && name !== 'map') leaveMapScreen();
    return _prevShow ? _prevShow.apply(this, arguments) : undefined;
  };

  if (typeof renderScreen === 'function') {
    var _origRenderScreen = renderScreen;
    window.renderScreen = renderScreen = function (name) {
      if (name === 'map') { renderMapScreen(); return; }
      return _origRenderScreen.apply(this, arguments);
    };
  }

  var _prevCapture = window.v2CaptureWorkViews;
  window.v2CaptureWorkViews = function () {
    var out = _prevCapture ? _prevCapture() : {};
    out = out || {};
    out.map = {
      radiusKm: MAP_STATE.radiusKm,
      radiusMode: MAP_STATE.radiusMode === 'hors_13' ? 'hors_13' : 'within',
      actifs: MAP_STATE.actifs || 'actifs',
      projetMask: MAP_STATE.projetMask,
      visitFilter: (MAP_STATE.visitFilter || []).slice(),
      panelMeOpen: MAP_STATE.panelMeOpen,
      panelSearchOpen: MAP_STATE.panelSearchOpen,
      mapExtent: MAP_STATE.mapExtent === 'all' ? 'all' : 'radius',
      sheetTab: 'list',
      sheetHeight: MAP_STATE.sheetHeight
    };
    return out;
  };
  var _prevApply = window.v2ApplyWorkViews;
  window.v2ApplyWorkViews = function (views) {
    if (_prevApply) _prevApply(views);
    try {
      if (views && views.map) {
        var st = getSettings();
        if (!st.workViews) st.workViews = {};
        if (!st.workViews.map) {
          st.workViews.map = views.map;
          persistSettings(st, true);
        }
      }
    } catch (e) {}
    restoreMapWorkView();
  };

  window.v2RenderMap = renderMapScreen;
  /* ========== Mode PDM (part de marché — Bouches-du-Rhône) ========== */
  MAP_STATE.pdmOn = false;
  MAP_STATE.pdmBusy = false;
  MAP_STATE.pdmToken = 0;
  MAP_STATE.pdmOpts = { mode: 'cantons', brand: 'DAF', year: null, type: 'tous', minTotal: 5 };
  MAP_STATE.pdmLayer = null;
  MAP_STATE.pdmData = null;
  MAP_STATE._pdmBound = false;

  function ensurePdmLayer() {
    if (!MAP_STATE.map || !window.L) return false;
    if (!MAP_STATE.pdmLayer) MAP_STATE.pdmLayer = L.layerGroup().addTo(MAP_STATE.map);
    return true;
  }
  function clearPdmLayer() {
    try {
      if (MAP_STATE.pdmLayer) MAP_STATE.pdmLayer.clearLayers();
    } catch (e) {}
  }
  function pdmLerpColor(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    function hex(h) {
      h = String(h || '').replace('#', '');
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    var A = hex(a), B = hex(b);
    var r = Math.round(A[0] + (B[0] - A[0]) * t);
    var g = Math.round(A[1] + (B[1] - A[1]) * t);
    var bl = Math.round(A[2] + (B[2] - A[2]) * t);
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }
  function pdmFillColor(pct, pivot, span) {
    if (pct == null || !isFinite(pct)) return '#9ca3af';
    span = Math.max(8, span || 20);
    var d = pct - pivot;
    var t = Math.min(1, Math.abs(d) / span);
    if (d >= 0) return pdmLerpColor('#bbf7d0', '#047857', t); // vert clair → foncé
    return pdmLerpColor('#fecaca', '#b91c1c', t); // rouge clair → foncé
  }
  function readPdmOptsFromUi() {
    var modeEl = $('map-pdm-mode');
    var brandEl = $('map-pdm-brand');
    var yearEl = $('map-pdm-year');
    var typeEl = $('map-pdm-type');
    var minEl = $('map-pdm-min');
    MAP_STATE.pdmOpts.mode = (modeEl && modeEl.value === 'villes') ? 'villes' : 'cantons';
    MAP_STATE.pdmOpts.brand = (brandEl && brandEl.value) || 'DAF';
    var yv = yearEl && yearEl.value;
    if (yv === 'toutes' || yv === 'Toutes') yv = 'all';
    MAP_STATE.pdmOpts.year = yv || MAP_STATE.pdmOpts.year;
    MAP_STATE.pdmOpts.type = (typeEl && typeEl.value) || 'tous';
    var mn = minEl ? parseInt(minEl.value, 10) : 5;
    MAP_STATE.pdmOpts.minTotal = isFinite(mn) ? Math.max(0, mn) : 5;
    // Aligner le filtre type MAP (pins + liste + KPI + PDM)
    try {
      if (typeof GF === 'object') {
        var prevTf = GF.toursTypeFilter || 'tous';
        GF.toursTypeFilter = MAP_STATE.pdmOpts.type || 'tous';
        if (prevTf !== GF.toursTypeFilter) {
          try { if (typeof invalidateCache === 'function') invalidateCache(); } catch (eI) {}
          try { invalidatePinPassCache(); } catch (eP) {}
        }
      }
    } catch (eT) {}
    return MAP_STATE.pdmOpts;
  }
  function fillPdmSelects(data) {
    var brandEl = $('map-pdm-brand');
    var yearEl = $('map-pdm-year');
    var typeEl = $('map-pdm-type');
    var modeEl = $('map-pdm-mode');
    var minEl = $('map-pdm-min');
    if (modeEl) modeEl.value = MAP_STATE.pdmOpts.mode || 'cantons';
    if (typeEl) typeEl.value = MAP_STATE.pdmOpts.type || 'tous';
    if (minEl) minEl.value = String(MAP_STATE.pdmOpts.minTotal != null ? MAP_STATE.pdmOpts.minTotal : 5);
    if (brandEl) {
      var brands = (data && data.brands) || ['DAF'];
      var cur = MAP_STATE.pdmOpts.brand || 'DAF';
      brandEl.innerHTML = brands.map(function (b) {
        return '<option value="' + String(b).replace(/"/g, '&quot;') + '"' + (b === cur ? ' selected' : '') + '>' + String(b) + '</option>';
      }).join('');
      if (brands.indexOf(cur) < 0 && brands.length) {
        MAP_STATE.pdmOpts.brand = brands[0];
        brandEl.value = brands[0];
      }
    }
    if (yearEl) {
      var years = (data && data.years) || [];
      var yCur = MAP_STATE.pdmOpts.year;
      if (yCur == null || yCur === '') yCur = 'all';
      if (yCur === 'toutes' || yCur === 'Toutes') yCur = 'all';
      if (!years.length && yCur !== 'all') years = [String(yCur)];
      var optsHtml = '<option value="all"' + (String(yCur) === 'all' ? ' selected' : '') + '>Toutes</option>';
      optsHtml += years.map(function (y) {
        return '<option value="' + String(y) + '"' + (String(y) === String(yCur) ? ' selected' : '') + '>' + String(y) + '</option>';
      }).join('');
      yearEl.innerHTML = optsHtml;
      MAP_STATE.pdmOpts.year = yearEl.value || yCur;
    }
  }
  function pdmFmt(pct) {
    try {
      if (typeof window.v2PdmFormatFr === 'function') return window.v2PdmFormatFr(pct);
    } catch (e) {}
    var n = (pct == null || !isFinite(pct)) ? 0 : Number(pct);
    return n.toFixed(1).replace('.', ',') + ' %';
  }
  function renderPdmLegend(data) {
    var leg = $('map-pdm-legend');
    var unp = $('map-pdm-unplaced');
    if (!leg) return;
    if (!data) { leg.innerHTML = ''; if (unp) unp.textContent = ''; return; }
    var yLab = data.yearLabel || (data.year === 'all' ? 'Toutes années' : data.year);
    leg.innerHTML = '<div><strong>' + (data.brand || 'DAF') + ' · ' + yLab + '</strong>'
      + ' · ' + (data.mode === 'villes' ? 'Villes' : 'Cantons') + ' (13)</div>'
      + '<div class="map-pdm-bar" aria-hidden="true">'
      + '<span style="background:#b91c1c"></span><span style="background:#fecaca"></span>'
      + '<span style="background:#bbf7d0"></span><span style="background:#047857"></span>'
      + '</div>'
      + '<div>Pivot (PDM global filtré) : <strong>' + pdmFmt(data.pivot) + '</strong>'
      + ' · min ' + pdmFmt(data.minPdm) + ' · max ' + pdmFmt(data.maxPdm) + '</div>'
      + '<div><span class="map-pdm-swatch" style="background:#9ca3af"></span>Peu / pas de données (&lt; '
      + data.minTotal + ' véh.) — chiffre 0,0 % conservé</div>'
      + '<div style="font-size:9px;color:var(--text3);margin-top:2px;">'
      + data.globalBrand + ' / ' + data.globalTotal + ' immat. · calcul ' + (data.ms || 0) + ' ms</div>'
      + (data.noteYearAll ? '<div style="font-size:9px;color:var(--text3);">' + data.noteYearAll + '</div>' : '');
    if (unp) {
      unp.textContent = (data.unplaced || 0)
        ? (data.unplaced + ' immat. non placées (sans fiche / hors 13 / sans canton-ville)')
        : '0 immat. non placée';
    }
  }
  function showPdmTip(zone) {
    var tip = $('map-pdm-tip');
    if (!tip) return;
    if (!zone) { tip.hidden = true; tip.innerHTML = ''; return; }
    tip.hidden = false;
    var pct = pdmFmt(zone.pdm);
    tip.innerHTML = '<strong>' + String(zone.label || '') + '</strong><br>'
      + 'PDM : <strong>' + pct + '</strong> · '
      + (zone.brandN || 0) + ' / ' + (zone.totalN || 0) + ' véhicules'
      + (zone.insufficient
        ? ' <span style="color:var(--text3)">(peu / pas de données — seuil)</span>'
        : '');
  }

  function hidePdmRapport() {
    var box = $('map-pdm-rapport');
    if (!box) return;
    box.hidden = true;
    box.classList.remove('open');
    var body = $('map-pdm-rapport-body');
    if (body) body.innerHTML = '';
  }
  function pdmGapHtml(localPct, sectorPct) {
    var a = (localPct == null || !isFinite(localPct)) ? 0 : Number(localPct);
    var b = (sectorPct == null || !isFinite(sectorPct)) ? 0 : Number(sectorPct);
    var d = Math.round((a - b) * 10) / 10;
    var cls = d > 0 ? 'up' : (d < 0 ? 'down' : 'flat');
    var sign = d > 0 ? '+' : '';
    var txt = sign + d.toFixed(1).replace('.', ',') + ' pts';
    return '<span class="map-pdm-rap-gap ' + cls + '">' + txt + '</span>';
  }
  function pdmRapportRow(name, zone, sectorPct, opts) {
    opts = opts || {};
    var pct = zone && zone.pdm != null ? zone.pdm : 0;
    var brandN = zone && zone.brandN != null ? zone.brandN : 0;
    var totalN = zone && zone.totalN != null ? zone.totalN : 0;
    var gap = opts.noGap ? '' : pdmGapHtml(pct, sectorPct);
    var insuf = zone && zone.insufficient
      ? '<span class="map-pdm-rap-meta"> · peu de données</span>'
      : '';
    return '<div class="map-pdm-rap-row">'
      + '<div class="map-pdm-rap-name">' + String(name || '')
      + '<div class="map-pdm-rap-meta">' + brandN + ' / ' + totalN + ' véh.' + insuf + '</div></div>'
      + '<div style="display:flex;align-items:baseline;">'
      + '<span class="map-pdm-rap-pct">' + pdmFmt(pct) + '</span>'
      + gap
      + '</div></div>';
  }
  /**
   * Canton(s) CRM d’une ville — réutilise l’index MAP (clients → canton/ville),
   * pas de nouvelle source. Ambigu si plusieurs cantons matchent.
   */
  function findCantonsForPdmVille(villeLabel, meta) {
    var names = [];
    var seen = Object.create(null);
    var code = meta && meta.code ? String(meta.code) : '';
    var cp = meta && meta.cp ? String(meta.cp).replace(/\s/g, '').slice(0, 5) : '';
    var nk = contourNormName(villeLabel || (meta && meta.ville) || '');
    function add(n) {
      n = String(n || '').trim();
      if (!n || n === 'Sans canton' || seen[n]) return;
      seen[n] = 1;
      names.push(n);
    }
    try {
      var idx = ensureCantonCommunesIndex();
      Object.keys(idx.map || {}).forEach(function (cantName) {
        (idx.map[cantName].villes || []).forEach(function (v) {
          var vCode = v.code ? String(v.code) : '';
          if (!vCode && v.ville) {
            try {
              var can = canonicalizeVilleForInsee(v.ville, v.cp);
              if (can && can.code) vCode = String(can.code);
            } catch (eC) {}
          }
          var match = false;
          if (code && vCode && code === vCode) match = true;
          else if (nk && contourNormName(v.ville) === nk) {
            // Homonyme (Vitrolles…) : CP doit coller si les deux sont connus
            var vCp = String(v.cp || '').replace(/\s/g, '').slice(0, 5);
            if (cp && vCp && cp !== vCp) match = false;
            else match = true;
          }
          if (match) add(cantName);
        });
      });
    } catch (eI) {}
    // Complément : clients DB même ville → canton (filtre 13)
    try {
      var clients = (DB && DB.getClients) ? (DB.getClients() || []) : [];
      for (var i = 0; i < clients.length; i++) {
        var c = clients[i];
        if (!c) continue;
        var cVille = String(c.ville || '').trim();
        if (!cVille) continue;
        var cNk = contourNormName(cVille);
        var cCp = String(c.cp || c.codePostal || '').replace(/\s/g, '').slice(0, 5);
        var ok = false;
        if (code) {
          try {
            var can2 = canonicalizeVilleForInsee(cVille, cCp);
            if (can2 && can2.code && String(can2.code) === code) ok = true;
          } catch (e2) {}
        }
        if (!ok && nk && cNk === nk) {
          if (cp && cCp && cp !== cCp) ok = false;
          else ok = true;
        }
        if (ok) add(cantonOfClient(c));
      }
    } catch (eD) {}
    return { names: names, ambiguous: names.length > 1, missing: names.length === 0 };
  }
  function pdmZoneByCantonLabel(label) {
    var data = MAP_STATE.pdmData;
    if (!data) return pdmEmptyZone(label, {});
    // Mode cantons : zone déjà calculée
    if (data.mode !== 'villes') {
      if (data.zones) {
        for (var i = 0; i < data.zones.length; i++) {
          if (data.zones[i] && data.zones[i].label === label) return data.zones[i];
        }
      }
      return pdmEmptyZone(label, {});
    }
    // Mode villes : agréger les villes du canton (mêmes volumes déjà en zones)
    var brandN = 0, totalN = 0;
    var villes = pdmVilleZonesInCanton(label);
    for (var j = 0; j < villes.length; j++) {
      brandN += (villes[j].zone && villes[j].zone.brandN) || 0;
      totalN += (villes[j].zone && villes[j].zone.totalN) || 0;
    }
    var pct = (typeof window.v2PdmPct1 === 'function')
      ? window.v2PdmPct1(brandN, totalN)
      : (totalN > 0 ? Math.round(brandN / totalN * 1000) / 10 : 0);
    return {
      key: 'canton-agg:' + label,
      label: label,
      brandN: brandN,
      totalN: totalN,
      pdm: pct,
      insufficient: totalN < (data.minTotal || 5),
      meta: { aggregated: true }
    };
  }
  function pdmVilleZonesInCanton(cantonLabel) {
    var out = [];
    try {
      var info = resolveCantonCommunes(cantonLabel);
      var data = MAP_STATE.pdmData;
      var byNorm = Object.create(null);
      var byCode = Object.create(null);
      (data && data.zones || []).forEach(function (z) {
        if (z.meta && z.meta.code) byCode[String(z.meta.code)] = z;
        var nk = contourNormName((z.meta && z.meta.ville) || z.label || '');
        if (nk) byNorm[nk] = z;
      });
      (info.villes || []).forEach(function (v) {
        var c = v.code ? String(v.code) : '';
        if (!c) {
          try {
            var can = canonicalizeVilleForInsee(v.ville, v.cp);
            if (can && can.code) c = String(can.code);
          } catch (e) {}
        }
        var z = (c && byCode[c]) || byNorm[contourNormName(v.ville)] || null;
        out.push({
          ville: v.ville || (z && z.label) || '?',
          zone: z || pdmEmptyZone(v.ville || '?', { code: c, cp: v.cp })
        });
      });
    } catch (eV) {}
    out.sort(function (a, b) {
      return (b.zone.totalN || 0) - (a.zone.totalN || 0)
        || String(a.ville).localeCompare(String(b.ville), 'fr');
    });
    return out;
  }
  function showPdmRapport(zone) {
    var box = $('map-pdm-rapport');
    if (!box) { showPdmTip(zone); return; }
    if (!zone) { hidePdmRapport(); showPdmTip(null); return; }
    var data = MAP_STATE.pdmData;
    if (!data) { hidePdmRapport(); return; }
    var sector = {
      label: 'Secteur 13 (filtré)',
      pdm: data.pivot || 0,
      brandN: data.globalBrand || 0,
      totalN: data.globalTotal || 0,
      insufficient: false
    };
    var yLab = data.yearLabel || (data.year === 'all' ? 'Toutes années' : data.year);
    var titleEl = $('map-pdm-rapport-title');
    var subEl = $('map-pdm-rapport-sub');
    var body = $('map-pdm-rapport-body');
    if (titleEl) titleEl.textContent = 'PDM · ' + String(zone.label || '');
    if (subEl) {
      subEl.textContent = (data.brand || 'DAF') + ' · ' + yLab
        + ' · ' + (data.type === 'tracteur' ? 'Tracteurs' : (data.type === 'porteur' ? 'Porteurs' : 'Ensemble'));
    }
    var html = '';
    var mode = data.mode || 'cantons';
    var asVille = mode === 'villes' || !!(zone.meta && (zone.meta.orphan || zone.meta.code));
    if (asVille) {
      // Clic ville : ville + canton(s) + secteur
      html += pdmRapportRow('Ville · ' + (zone.label || ''), zone, sector.pdm);
      var found = findCantonsForPdmVille(zone.label, zone.meta || {});
      if (found.missing) {
        html += '<div class="map-pdm-rap-warn">Canton CRM introuvable pour cette ville (hors index MAP).</div>';
      } else if (found.ambiguous) {
        html += '<div class="map-pdm-rap-warn">Plusieurs cantons possibles : '
          + found.names.map(function (n) { return String(n); }).join(', ')
          + ' — correspondance ambiguë.</div>';
        found.names.slice(0, 3).forEach(function (cn) {
          html += pdmRapportRow('Canton · ' + cn, pdmZoneByCantonLabel(cn), sector.pdm);
        });
      } else {
        html += pdmRapportRow('Canton · ' + found.names[0], pdmZoneByCantonLabel(found.names[0]), sector.pdm);
      }
      html += pdmRapportRow(sector.label, sector, sector.pdm, { noGap: true });
    } else {
      // Clic canton : canton vs secteur + villes courtes
      html += pdmRapportRow('Canton · ' + (zone.label || ''), zone, sector.pdm);
      html += pdmRapportRow(sector.label, sector, sector.pdm, { noGap: true });
      var villes = pdmVilleZonesInCanton(zone.label);
      if (villes.length) {
        var lim = Math.min(6, villes.length);
        var bits = [];
        for (var vi = 0; vi < lim; vi++) {
          bits.push(String(villes[vi].ville) + ' ' + pdmFmt(villes[vi].zone.pdm));
        }
        html += '<div class="map-pdm-rap-villes"><strong>Villes</strong> · '
          + bits.join(' · ')
          + (villes.length > lim ? ' · +' + (villes.length - lim) : '')
          + '</div>';
      }
    }
    if (body) body.innerHTML = html;
    box.hidden = false;
    box.classList.add('open');
    showPdmTip(zone);
  }
  function bindPdmRapportOnce() {
    if (MAP_STATE._pdmRapportBound) return;
    MAP_STATE._pdmRapportBound = true;
    var btn = $('map-pdm-rapport-close');
    if (btn) {
      btn.addEventListener('click', function (e) {
        try { e.preventDefault(); e.stopPropagation(); } catch (eS) {}
        hidePdmRapport();
      });
    }
  }

  /** Point intérieur d’un anneau (grille) — mieux que le centre de boîte pour formes concaves. */
  function pdmRingInteriorPoint(latlngs) {
    if (!latlngs || latlngs.length < 3) return null;
    var minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (var i = 0; i < latlngs.length; i++) {
      var la = +latlngs[i][0], ln = +latlngs[i][1];
      if (!(isFinite(la) && isFinite(ln))) continue;
      if (la < minLat) minLat = la; if (la > maxLat) maxLat = la;
      if (ln < minLng) minLng = ln; if (ln > maxLng) maxLng = ln;
    }
    if (!isFinite(minLat) || maxLat <= minLat || maxLng <= minLng) return null;
    function pointIn(lat, lng) {
      var inside = false;
      for (var i = 0, j = latlngs.length - 1; i < latlngs.length; j = i++) {
        var yi = +latlngs[i][0], xi = +latlngs[i][1];
        var yj = +latlngs[j][0], xj = +latlngs[j][1];
        var intersect = ((yi > lat) !== (yj > lat))
          && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-15) + xi);
        if (intersect) inside = !inside;
      }
      return inside;
    }
    var cx = (minLat + maxLat) / 2, cy = (minLng + maxLng) / 2;
    if (pointIn(cx, cy)) return [cx, cy];
    var best = null, bestD = -1;
    var steps = 10;
    for (var gy = 0; gy <= steps; gy++) {
      for (var gx = 0; gx <= steps; gx++) {
        var lat = minLat + (maxLat - minLat) * gy / steps;
        var lng = minLng + (maxLng - minLng) * gx / steps;
        if (!pointIn(lat, lng)) continue;
        var d = Math.min(lat - minLat, maxLat - lat, lng - minLng, maxLng - lng);
        if (d > bestD) { bestD = d; best = [lat, lng]; }
      }
    }
    return best || [cx, cy];
  }
  function pdmRingArea(latlngs) {
    if (!latlngs || latlngs.length < 3) return 0;
    var a = 0;
    for (var i = 0; i < latlngs.length - 1; i++) {
      a += (+latlngs[i][1]) * (+latlngs[i + 1][0]) - (+latlngs[i + 1][1]) * (+latlngs[i][0]);
    }
    return Math.abs(a / 2);
  }
  function pdmEmptyZone(label, meta) {
    return {
      key: 'empty:' + String(label || ''),
      label: label || '',
      brandN: 0,
      totalN: 0,
      pdm: 0,
      insufficient: true,
      meta: meta || {}
    };
  }
  function syncPdmLabelVisibility() {
    if (!MAP_STATE.map || !MAP_STATE._pdmLabelEntries || !MAP_STATE._pdmLabelEntries.length) return;
    var z = MAP_STATE.map.getZoom ? MAP_STATE.map.getZoom() : 10;
    var mode = (MAP_STATE.pdmData && MAP_STATE.pdmData.mode) || 'cantons';
    // Seuil simple iPhone : cantons ≥ 9, villes ≥ 10 ; sinon surface écran ≥ 36² / 28²
    var minZ = mode === 'villes' ? 10 : 9;
    var minPx = mode === 'villes' ? 28 : 36;
    MAP_STATE._pdmLabelEntries.forEach(function (entry) {
      if (!entry || !entry.marker) return;
      var show = z >= minZ;
      if (!show && entry.bounds && MAP_STATE.map) {
        try {
          var sw = MAP_STATE.map.latLngToContainerPoint(entry.bounds.getSouthWest());
          var ne = MAP_STATE.map.latLngToContainerPoint(entry.bounds.getNorthEast());
          var w = Math.abs(ne.x - sw.x), h = Math.abs(ne.y - sw.y);
          show = (w * h) >= (minPx * minPx);
        } catch (eA) {}
      }
      var el = entry.marker.getElement && entry.marker.getElement();
      if (el) {
        if (show) el.classList.remove('is-zoom-hidden');
        else el.classList.add('is-zoom-hidden');
      } else {
        try { entry.marker.setOpacity(show ? 1 : 0); } catch (eO) {}
      }
    });
  }
  function bindPdmZoomOnce() {
    if (MAP_STATE._pdmZoomBound || !MAP_STATE.map) return;
    MAP_STATE._pdmZoomBound = true;
    MAP_STATE.map.on('zoomend moveend', function () {
      if (!MAP_STATE.pdmOn) return;
      syncPdmLabelVisibility();
    });
  }
  function paintPdmZones(data, fcByCode, fcByNorm, fcAll) {
    if (!ensurePdmLayer() || !window.L) return;
    clearPdmLayer();
    MAP_STATE._pdmLabelEntries = [];
    if (!data) return;
    var pivot = data.pivot || 0;
    var span = Math.max(8, Math.max(Math.abs(data.maxPdm - pivot), Math.abs(pivot - data.minPdm), 1));
    var bounds = null;
    var audit = {
      communesFc: ((fcAll && fcAll.features) || []).length,
      paintedFeatures: 0,
      paintedZones: 0,
      labels: 0,
      orphans: 0,
      marseille: !!(fcByCode && fcByCode['13055']),
      vitrolles: !!(fcByCode && fcByCode['13117']),
      missingZoneFeats: []
    };

    function addPoly(ring, z, fill) {
      try {
        var poly = L.polygon(ring, {
          color: '#1f2937',
          weight: 1,
          opacity: 0.55,
          fillColor: fill,
          fillOpacity: z.insufficient ? 0.35 : 0.62,
          className: 'map-pdm-poly',
          interactive: true
        });
        poly.on('click', (function (zz) {
          return function (ev) {
            try { if (ev && ev.originalEvent) L.DomEvent.stopPropagation(ev.originalEvent); } catch (eS) {}
            showPdmRapport(zz);
          };
        })(z));
        poly.addTo(MAP_STATE.pdmLayer);
        var b = poly.getBounds();
        bounds = bounds ? bounds.extend(b) : b;
        audit.paintedFeatures++;
        return b;
      } catch (eP) { return null; }
    }
    function addLabel(latlng, z, zoneBounds) {
      if (!latlng) return;
      // Mode cantons : ne pas étiqueter chaque commune « orpheline » hors canton CRM
      // (sinon la carte se remplit de « 0,0 % » et masque les vraies PDM — régression Alain pdm2).
      // Contour + tap restent actifs ; le % s’affiche dans le rapport.
      if (z && z.meta && z.meta.orphan) return;
      try {
        var html = '<span class="map-pdm-label-inner">' + pdmFmt(z.pdm) + '</span>';
        var icon = L.divIcon({
          className: 'map-pdm-label',
          html: html,
          iconSize: [56, 18],
          iconAnchor: [28, 9]
        });
        var m = L.marker(latlng, { icon: icon, interactive: false, keyboard: false, zIndexOffset: 600 });
        m.addTo(MAP_STATE.pdmLayer);
        MAP_STATE._pdmLabelEntries.push({ marker: m, bounds: zoneBounds, pct: z.pdm, label: z.label });
        audit.labels++;
      } catch (eL) {}
    }
    function paintZoneFeats(z, feats) {
      if (!feats || !feats.length) {
        audit.missingZoneFeats.push(z.label);
        return;
      }
      var fill = z.insufficient ? '#9ca3af' : pdmFillColor(z.pdm, pivot, span);
      var zoneBounds = null;
      var bestRing = null, bestArea = -1;
      feats.forEach(function (feat) {
        var rings = geojsonToLatLngRings(feat.geometry, 72);
        rings.forEach(function (ring) {
          var b = addPoly(ring, z, fill);
          if (b) zoneBounds = zoneBounds ? zoneBounds.extend(b) : b;
          var ar = pdmRingArea(ring);
          if (ar > bestArea) { bestArea = ar; bestRing = ring; }
        });
      });
      var pt = pdmRingInteriorPoint(bestRing);
      addLabel(pt, z, zoneBounds);
      audit.paintedZones++;
    }

    if (data.mode === 'villes') {
      // Toutes les communes du FC 13 — jamais de trou
      var usedCodes = Object.create(null);
      var zoneByCode = Object.create(null);
      var zoneByNorm = Object.create(null);
      (data.zones || []).forEach(function (z) {
        if (z.meta && z.meta.code) zoneByCode[String(z.meta.code)] = z;
        if (z.meta && z.meta.ville) zoneByNorm[contourNormName(z.meta.ville)] = z;
        else if (z.label) zoneByNorm[contourNormName(z.label)] = z;
      });
      ((fcAll && fcAll.features) || []).forEach(function (f) {
        var p = f.properties || {};
        var code = p.code ? String(p.code) : '';
        var z = (code && zoneByCode[code]) || zoneByNorm[contourNormName(p.nom)] || pdmEmptyZone(p.nom || code, { code: code, ville: p.nom });
        if (code) usedCodes[code] = 1;
        paintZoneFeats(z, [f]);
      });
      // Zones données sans contour (signalées)
      (data.zones || []).forEach(function (z) {
        var code = z.meta && z.meta.code;
        if (code && usedCodes[String(code)]) return;
        if (z.meta && z.meta.ville && fcByNorm[contourNormName(z.meta.ville)]) return;
        audit.missingZoneFeats.push(z.label);
      });
    } else {
      // Cantons CRM : union des communes ; communes 13 hors canton → orphelines 0,0 %
      var claimed = Object.create(null);
      var codeToCanton = Object.create(null);
      var idx = ensureCantonCommunesIndex();
      Object.keys(idx.map || {}).forEach(function (cantName) {
        (idx.map[cantName].villes || []).forEach(function (v) {
          var c = v.code;
          if (!c) {
            var can = canonicalizeVilleForInsee(v.ville, v.cp);
            c = can && can.code;
          }
          if (c) codeToCanton[String(c)] = cantName;
        });
      });
      var zonesByLabel = Object.create(null);
      (data.zones || []).forEach(function (z) { zonesByLabel[z.label] = z; });
      // Inclure cantons CRM du 13 même sans véhicule (0,0 %)
      Object.keys(idx.map || {}).forEach(function (cantName) {
        if (zonesByLabel[cantName]) return;
        var has13 = (idx.map[cantName].villes || []).some(function (v) {
          var d = String(v.dept || deptCodeFromCp(v.cp) || '').toUpperCase();
          return d === '13' || String(v.cp || '').indexOf('13') === 0;
        });
        if (has13) zonesByLabel[cantName] = pdmEmptyZone(cantName, {});
      });
      Object.keys(zonesByLabel).forEach(function (label) {
        var z = zonesByLabel[label];
        var info = resolveCantonCommunes(label);
        var feats = [];
        (info.villes || []).forEach(function (v) {
          var c = v.code;
          if (!c) {
            var can = canonicalizeVilleForInsee(v.ville, v.cp);
            c = can && can.code;
          }
          var f = null;
          if (c && fcByCode[c]) f = fcByCode[c];
          else if (v.ville && fcByNorm[contourNormName(v.ville)]) f = fcByNorm[contourNormName(v.ville)];
          if (f) {
            feats.push(f);
            if (c) claimed[String(c)] = 1;
            else if (f.properties && f.properties.code) claimed[String(f.properties.code)] = 1;
          }
        });
        paintZoneFeats(z, feats);
      });
      ((fcAll && fcAll.features) || []).forEach(function (f) {
        var code = f.properties && f.properties.code ? String(f.properties.code) : '';
        if (code && claimed[code]) return;
        audit.orphans++;
        var z = pdmEmptyZone((f.properties && f.properties.nom) || code, { code: code, orphan: true });
        paintZoneFeats(z, [f]);
        if (code) claimed[code] = 1;
      });
    }

    data.contourAudit = audit;
    MAP_STATE._pdmContourAudit = audit;
    bindPdmZoomOnce();
    syncPdmLabelVisibility();
    if (bounds && bounds.isValid && bounds.isValid() && MAP_STATE.map) {
      try {
        fitMapBounds(bounds.pad(0.06), { animate: false, maxZoom: 11 });
      } catch (eF) {}
      try { syncPdmLabelVisibility(); } catch (eV) {}
    }
  }
  function bindPdmControlsOnce() {
    if (MAP_STATE._pdmBound) return;
    MAP_STATE._pdmBound = true;
    ['map-pdm-mode', 'map-pdm-brand', 'map-pdm-year', 'map-pdm-type', 'map-pdm-min'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('change', function () {
        if (!MAP_STATE.pdmOn) return;
        readPdmOptsFromUi();
        try { hidePdmRapport(); } catch (eH) {}
        try {
          if (typeof invalidateCache === 'function') invalidateCache();
        } catch (eI) {}
        try { invalidatePinPassCache(); } catch (eP) {}
        try { refreshAll(); } catch (eR) {}
        try { if (typeof renderTours === 'function') renderTours(); } catch (eT) {}
        refreshPdmMode({ fromUi: true });
      });
    });
  }
  function setPdmChrome(on) {
    var btn = $('map-btn-pdm');
    var panel = $('map-pdm-panel');
    if (btn) {
      if (on) btn.classList.add('on'); else btn.classList.remove('on');
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (panel) {
      if (on) {
        panel.hidden = false;
        panel.classList.add('open');
      } else {
        panel.hidden = true;
        panel.classList.remove('open');
      }
    }
    try {
      if (on) document.body.classList.add('map-pdm-on');
      else document.body.classList.remove('map-pdm-on');
    } catch (eB) {}
  }
  function disablePdmMode() {
    MAP_STATE.pdmOn = false;
    MAP_STATE.pdmToken++;
    MAP_STATE.pdmBusy = false;
    clearPdmLayer();
    MAP_STATE.pdmData = null;
    MAP_STATE._pdmLabelEntries = [];
    setPdmChrome(false);
    showPdmTip(null);
    hidePdmRapport();
    renderPdmLegend(null);
  }
  function refreshPdmMode(opts) {
    opts = opts || {};
    if (!MAP_STATE.pdmOn) return;
    if (!MAP_STATE.map) {
      ensureLeaflet().then(function () { initMap(); refreshPdmMode(opts); });
      return;
    }
    bindPdmControlsOnce();
    bindPdmRapportOnce();
    readPdmOptsFromUi();
    if (MAP_STATE.pdmOpts.year == null || MAP_STATE.pdmOpts.year === '') {
      MAP_STATE.pdmOpts.year = 'all';
    }
    var token = ++MAP_STATE.pdmToken;
    MAP_STATE.pdmBusy = true;
    var tStart = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    // Contour sélection classique hors chemin PDM
    try { clearMapContour(); } catch (eC) {}
    try { clearPdmClientOverlays(); } catch (ePins) {}
    var data = null;
    try {
      if (typeof window.v2MapPdmCompute === 'function') {
        data = window.v2MapPdmCompute({
          brand: MAP_STATE.pdmOpts.brand,
          year: MAP_STATE.pdmOpts.year,
          type: MAP_STATE.pdmOpts.type,
          mode: MAP_STATE.pdmOpts.mode,
          minTotal: MAP_STATE.pdmOpts.minTotal
        });
      }
    } catch (eCalc) { data = null; }
    if (token !== MAP_STATE.pdmToken) return;
    if (!data) {
      MAP_STATE.pdmBusy = false;
      renderPdmLegend(null);
      return;
    }
    // Année calendaire vide → dernière année dispo (sauf mode « Toutes »)
    var yOpt = String(MAP_STATE.pdmOpts.year || '');
    if (yOpt !== 'all' && yOpt !== 'toutes' && (data.globalTotal === 0 || !data.globalTotal) && data.years && data.years.length) {
      var lastY = data.years[data.years.length - 1];
      if (String(lastY) !== yOpt) {
        MAP_STATE.pdmOpts.year = lastY;
        fillPdmSelects(data);
        MAP_STATE.pdmBusy = false;
        refreshPdmMode({ yearFix: true });
        return;
      }
    }
    MAP_STATE.pdmOpts.year = data.year;
    fillPdmSelects(data);
    readPdmOptsFromUi();
    renderPdmLegend(data);
    MAP_STATE.pdmData = data;
    fetchDeptCommunesFc('13').then(function (fc) {
      if (token !== MAP_STATE.pdmToken) return;
      var byCode = Object.create(null);
      var byNorm = Object.create(null);
      ((fc && fc.features) || []).forEach(function (f) {
        var p = f.properties || {};
        if (p.code) byCode[String(p.code)] = f;
        if (p.nom) byNorm[contourNormName(p.nom)] = f;
      });
      paintPdmZones(data, byCode, byNorm, fc);
      MAP_STATE.pdmBusy = false;
      var tEnd = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      MAP_STATE._lastPdmPaintMs = Math.round(tEnd - tStart);
      try {
        var leg = $('map-pdm-legend');
        if (leg && MAP_STATE._lastPdmPaintMs != null) {
          var aud = data.contourAudit || {};
          leg.innerHTML += '<div style="font-size:9px;color:var(--text3);">Affichage PDM : ' + MAP_STATE._lastPdmPaintMs
            + ' ms · contours ' + (aud.communesFc || 0) + ' · zones ' + (aud.paintedZones || 0)
            + ' · libellés ' + (aud.labels || 0)
            + (aud.orphans ? (' · orphelines ' + aud.orphans) : '')
            + '</div>';
        }
      } catch (eL) {}
    }).catch(function () {
      if (token !== MAP_STATE.pdmToken) return;
      MAP_STATE.pdmBusy = false;
      paintPdmZones(data, {}, {}, null);
    });
  }
  function togglePdmMode() {
    if (MAP_STATE.pdmOn) {
      disablePdmMode();
      // Restaure pins / clusters / halos à l’identique
      try { refreshAll(); } catch (eR) {}
      try { if (typeof renderTours === 'function') renderTours(); } catch (eT) {}
      return;
    }
    MAP_STATE.pdmOn = true;
    setPdmChrome(true);
    try { clearPdmClientOverlays(); } catch (ePins) {}
    // Défaut type = filtre MAP courant ; année défaut = Toutes
    try {
      if (typeof GF === 'object' && GF.toursTypeFilter) MAP_STATE.pdmOpts.type = GF.toursTypeFilter;
    } catch (e) {}
    if (MAP_STATE.pdmOpts.year == null || MAP_STATE.pdmOpts.year === '') MAP_STATE.pdmOpts.year = 'all';
    ensureLeaflet().then(function () {
      initMap();
      // Vue « Tout » plus lisible pour le 13
      try {
        MAP_STATE.mapExtent = 'all';
        syncExtentButtons();
      } catch (eE) {}
      try { clearPdmClientOverlays(); } catch (eP2) {}
      refreshPdmMode({ first: true });
    }).catch(function () {
      disablePdmMode();
      toastSafe('Carte indisponible pour le PDM');
    });
  }

  window.v2MapSoftRefresh = softRefreshMap;
  window.v2MapSoftRefreshNow = softRefreshMapNow;
  window.v2MapRefreshMarkers = refreshMapMarkers;
  window.v2MapTogglePdm = togglePdmMode;
  window.v2MapRefreshPdm = refreshPdmMode;
  window.v2MapPdmIsOn = function () { return !!MAP_STATE.pdmOn; };
  window.v2MapPdmLastMs = function () { return MAP_STATE._lastPdmPaintMs || null; };
  window.v2MapPdmContourAudit = function () { return MAP_STATE._pdmContourAudit || null; };
  window.v2MapPdmLabelCount = function () {
    return (MAP_STATE._pdmLabelEntries && MAP_STATE._pdmLabelEntries.length) || 0;
  };
  window.v2MapPdmShowRapport = showPdmRapport;
  window.v2MapPdmHideRapport = hidePdmRapport;
  window.v2MapPdmFindCantonsForVille = findCantonsForPdmVille;
  window.v2MapInvalidateGeo = function (sk, opts) {
    try {
      if (typeof window.v2InvalidateGeoForSite === 'function') return window.v2InvalidateGeoForSite(sk, opts);
    } catch (e) {}
    return false;
  };
  window.v2MapState = MAP_STATE;
  window.v2MapCollectPoints = collectMapPoints;
  window.v2GeoCacheAuditRepair = auditRepairGeoCache;
  window.v2GeoCachePromptRepair = promptRepairInvalidGeo;
  /**
   * Garde runtime :
   * - au moins une épingle SVG / cluster si points géocodés OUI
   * - si client sélectionné : le latlng ne doit PAS être sous #map-detail / volet
   */
  window.v2MapPinsGuard = function () {
    var pts = withCoords(collectMapPoints());
    var inExtent = pts.filter(pointInMapExtent);
    var icons = 0, clusters = 0, pinSvg = 0;
    try { icons = document.querySelectorAll('.leaflet-marker-icon.map-pin, .map-pin').length; } catch (e1) {}
    try { clusters = document.querySelectorAll('.marker-cluster').length; } catch (e2) {}
    try { pinSvg = document.querySelectorAll('.map-pin-wrap svg path').length; } catch (e3) {}
    var okPins = inExtent.length === 0 || icons > 0 || clusters > 0;
    var pinVisible = null;
    var vis = null;
    var pt = null;
    var detailH = 0;
    var sheetH = 0;
    try {
      var detail = $('map-detail');
      if (detail && detail.style.display !== 'none') detailH = detail.offsetHeight || 0;
      var sheet = $('map-lists');
      if (sheet) sheetH = sheet.offsetHeight || 0;
    } catch (eH) {}
    if (MAP_STATE.selectedKey && MAP_STATE.map && window.L) {
      try {
        var sel = findPoint(MAP_STATE.selectedKey);
        if (sel && sel.geo && sel.geo.status === 'ok') {
          vis = measureVisibleMapRect();
          pt = MAP_STATE.map.latLngToContainerPoint(L.latLng(+sel.geo.lat, +sel.geo.lng));
          if (vis && pt) {
            var margin = 14;
            pinVisible = pt.y <= vis.bottom - margin && pt.y >= vis.top + margin
              && pt.x >= vis.left + margin && pt.x <= vis.right - margin;
          } else {
            pinVisible = false;
          }
        }
      } catch (eVis) {
        pinVisible = false;
      }
    }
    var ok = okPins && (pinVisible !== false);
    var msg;
    if (!okPins) msg = 'ALERTE — points géocodés sans marqueur DOM (filtre prospection / geo / icône)';
    else if (pinVisible === false) msg = 'ALERTE — pin sélectionné masqué sous fenêtre/volet (zone visible)';
    else if (pinVisible === true) msg = 'OK — marqueurs présents, pin sélectionné visible';
    else msg = 'OK — marqueurs ou clusters présents';
    return {
      ok: ok,
      pointsWithCoords: pts.length,
      inExtent: inExtent.length,
      markers: icons,
      clusters: clusters,
      pinSvgPaths: pinSvg,
      selectedKey: MAP_STATE.selectedKey || null,
      pinVisible: pinVisible,
      visibleRect: vis,
      pinContainerPoint: pt ? { x: pt.x, y: pt.y } : null,
      detailHeight: detailH,
      sheetHeight: sheetH,
      sheetMode: MAP_STATE.sheetHeight,
      lastPinEnsure: MAP_STATE._lastPinEnsure || null,
      appBuild: (typeof APP_BUILD !== 'undefined' ? APP_BUILD : null),
      disableClusteringAtZoom: 14,
      message: msg
    };
  };
  window.v2MapMeasureVisibleRect = measureVisibleMapRect;
  window.v2MapEnsureLatLngVisible = ensureLatLngInVisibleMap;
  window.v2MapRunGeocode = runGeocodeBatch;
  window.v2MapHaversineKm = haversineKm;
  window.v2MapClientDistKm = clientDistKm;
  window.v2MapClientHasProjet = clientHasProjet;
  window.v2MapInvalidatePinPassCache = invalidatePinPassCache;
  window.v2MapInvalidateExtentCaches = invalidateExtentCaches;
  window.v2MapWazeUrl = wazeUrlForAddress;
  window.v2MapPassesSheetExtent = passesSheetExtent;
  window.v2MapCantonDistanceKm = cantonDistanceKm;
  window.v2MapFocusCanton = focusMapOnCanton;
  window.v2MapFitCantonPinBounds = fitCantonPinBounds;
  window.v2MapClearFocusCanton = clearMapFocusCanton;
  window.v2MapActiveCanton = activeMapCanton;
  window.v2MapMyCanton = function () { return MAP_STATE.myCanton; };
  window.v2MapShowVilleContour = showVilleContour;
  window.v2MapShowCantonContour = showCantonContour;
  window.v2MapCanonicalizeVilleForInsee = canonicalizeVilleForInsee;
  window.v2MapDeptCodeFromCp = deptCodeFromCp;
  window.v2MapPickBestCommuneCandidate = pickBestCommuneCandidate;
  window.v2MapResolveCommuneCode = resolveCommuneCode;
  window.v2MapGeocodeQuery = geocodeQuery;
  window.v2MapContourCacheKey = CONTOUR_CACHE_KEY;
  window.v2MapClearContourCache = function () {
    _contourIdbGen++;
    _contourMem = Object.create(null);
    _contourStore = { entries: {}, ver: 5 };
    _deptCommunesMem = {};
    _deptCommunesPromise = {};
    try {
      if (_contourIdb && typeof _contourIdb.then === 'function') {
        _contourIdb.then(function (db) { try { if (db) db.close(); } catch (eC) {} });
      }
    } catch (eClose) {}
    _contourIdb = null;
    try {
      localStorage.removeItem(CONTOUR_CACHE_KEY);
      localStorage.removeItem(CONTOUR_CACHE_LEGACY);
      localStorage.removeItem(CONTOUR_CACHE_LEGACY2);
      localStorage.removeItem(CONTOUR_CACHE_LEGACY3);
      localStorage.removeItem(CONTOUR_CACHE_LEGACY4);
    } catch (e) {}
    try {
      if (typeof indexedDB !== 'undefined') indexedDB.deleteDatabase('daf_v2_map_contours');
    } catch (e2) {}
  };
  window.v2MapClearContour = clearMapContour;
  window.v2MapSyncContour = syncContourFromSheet;
  window.v2MapApplyContourIntent = applyContourIntent;
  window.v2MapSelectClient = selectClientFromSheet;
  window.v2MapSelectPoint = selectPoint;
  window.v2MapSelectFromMarker = selectPointFromMarker;
  window.v2MapClearClientSelection = clearClientMapSelection;
  window.v2MapResetFiltersForReveal = resetFiltersToRevealClient;
  window.v2MapCantonCommunes = resolveCantonCommunes;
  window.v2MapCantonCommunesLabel = cantonCommunesLabel;
  window.v2MapCantonDepts = resolveCantonDepartements; // compat
  window.v2MapCantonDeptsLabel = cantonDeptsLabel; // → « N communes »
  window.v2MapSyncFiltersChrome = syncUnifiedFiltersButton;
  window.v2MapToggleFilters = toggleUnifiedFiltersPanel;
  window.v2MapCountActiveFilters = countActiveMapFilters;
  window.v2MapOpenRadiusPopover = openRadiusPopover;
  window.v2MapCloseRadiusPopover = closeRadiusPopover;
  window.v2MapApplyRadiusKm = applyRadiusKm;
  window.v2MapRadiusOpts = function () { return RADIUS_KM_OPTS.slice(); };
  window.v2MapIsHors13Mode = isHors13Mode;
  window.v2MapSelectionMapPoints = selectionMapPoints;
  window.v2MapCaptureSelectionOverview = captureSelectionOverview;
  window.v2MapRestoreSelectionOverview = restoreSelectionOverview;
  window.v2MapFitCurrentSelectionBounds = fitCurrentSelectionBounds;
  window.v2MapSyncVoirSelectionBtn = syncVoirSelectionBtn;
  window.v2MapRadiusChipLabel = radiusChipLabel;
  window.v2MapDistMatchesRadius = distMatchesRadius;
  window.v2MapRadiusExtentMetaLabel = radiusExtentMetaLabel;
  window.v2MapDeptIs13 = deptIs13;
  window.v2MapClientInDept13 = clientInDept13Sync;
  window.v2MapClientIsHors13 = clientIsHors13;
  window.v2MapDeptCodeFromClient = deptCodeFromClient;
  window.v2MapEnsureDept13Geom = ensureDept13Geom;
  window.v2MapRecountHors13Unlocalized = recountHors13Unlocalized;
  window.v2MapAfterSheetRender = function () {
    syncSheetTabUi();
    syncExtentButtons();
    syncExtentFiltersUi();
    syncUnifiedFiltersButton();
    syncSheetHeight();
    publishSheetCssVar();
    try { syncQualityAlertsUi(); } catch (eFails) {}
    try { if (typeof window.syncMapFermerListeBtn === 'function') window.syncMapFermerListeBtn(); } catch (eFerm) {}
    try { positionMapDetailPanel(); } catch (ePos) {}
    try { syncVoirSelectionBtn(); } catch (eVs) {}
    try { syncContourFromSheet(); } catch (eC) {}
    // Finalise révélation ligne après rebuild liste
    try {
      if (MAP_STATE._pendingListReveal && MAP_STATE._pendingListReveal.sk) {
        finishListReveal(MAP_STATE._pendingListReveal.sk, {});
      } else if (MAP_STATE.selectedKey) {
        highlightListRow(String(MAP_STATE.selectedKey).replace(/^site:/, ''));
      }
    } catch (eRev) {}
    // Après rebuild liste / contour : re-assurer le pin (fitBounds contour est bloqué si selected)
    try {
      if (MAP_STATE.selectedKey && MAP_STATE._lastMapFocus && MAP_STATE._lastMapFocus.kind === 'point' && MAP_STATE._lastMapFocus.latlng) {
        setTimeout(function () {
          if (!MAP_STATE.selectedKey) return;
          try { positionMapDetailPanel(); } catch (eP) {}
          try { syncVoirSelectionBtn(); } catch (eV2) {}
          ensureLatLngInVisibleMap(MAP_STATE._lastMapFocus.latlng, { maxTries: 2 });
        }, 120);
      }
    } catch (eEns) {}
  };
  window.v2MapSyncFailsBanner = syncMapFailsBanner;
  window.v2MapSyncOrphanBanner = syncOrphanBanner;
  window.v2MapSyncQualityAlerts = syncQualityAlertsUi;
  window.v2MapToggleQualityList = toggleQualityList;
  window.v2MapClearQualityListMode = clearQualityListMode;
  window.v2MapRenderQualityLists = renderQualityLists;
  window.v2MapSheetPadPx = visibleSheetPadPx;
  window.v2MapCycleSheet = cycleSheetHeight;
  window.v2MapSyncSheet = syncSheetHeight;
  window.v2MapHighlightListRow = highlightListRow;
  window.v2MapRevealInSheet = revealSelectedInSheet;
  /** Bench rapide contour secteur (communes). */
  window.v2MapBenchContour = function (opts) {
    opts = opts || {};
    var out = { offline: typeof navigator !== 'undefined' && !navigator.onLine };
    var cant = opts.canton || MAP_STATE.myCanton || 'Nantes';
    var t0 = performance.now();
    var info = resolveCantonCommunes(cant);
    out.resolveMs = Math.round(performance.now() - t0);
    out.communes = (info.villes || []).length;
    out.villes = (info.villes || []).map(function (v) { return v.ville + (v.cp ? ' (' + v.cp + ')' : ''); });
    out.codesHint = (info.villes || []).map(function (v) {
      return (v.code || (canonicalizeVilleForInsee(v.ville, v.cp) || {}).code || null);
    }).filter(Boolean);
    return fetchCantonCommuneContours(cant).then(function (res) {
      var gj = res && res.fc;
      out.fetchMs = Math.round(performance.now() - t0);
      out.features = gj && gj.features ? gj.features.length : 0;
      out.fromCache = !!(res && res.fromCache);
      out.wanted = res && res.wanted;
      if (gj && MAP_STATE.map) {
        var t1 = performance.now();
        paintContour(gj, { sector: true, fit: false });
        out.paintMs = Math.round(performance.now() - t1);
        out.painted = contourHasPaint();
        if (!opts.keepPaint) clearContourLayers();
      }
      out.totalMs = Math.round(performance.now() - t0);
      return out;
    });
  };
  /** Bench tous les cantons visibles (liste) — pour garde + rapport. */
  window.v2MapBenchAllCantons = function (opts) {
    opts = opts || {};
    var idx = ensureCantonCommunesIndex();
    var names = Object.keys(idx.map || {}).filter(function (n) { return n && n !== 'Sans canton'; }).sort();
    if (opts.limit) names = names.slice(0, opts.limit);
    var rows = [];
    var i = 0;
    function next() {
      if (i >= names.length) {
        return Promise.resolve({ rows: rows, n: rows.length });
      }
      var name = names[i++];
      var t0 = performance.now();
      return fetchCantonCommuneContours(name).then(function (res) {
        var fc = res && res.fc;
        var paintMs = 0;
        var painted = false;
        if (fc && fc.features && fc.features.length && MAP_STATE.map) {
          var t1 = performance.now();
          paintContour(fc, { sector: true, fit: false });
          paintMs = Math.round(performance.now() - t1);
          painted = contourHasPaint();
          clearContourLayers();
        } else if (!fc || !fc.features || !fc.features.length) {
          var hull = hullFeatureFromCantonPins(name);
          painted = !!hull;
        }
        rows.push({
          canton: name,
          ms: Math.round(performance.now() - t0),
          features: fc && fc.features ? fc.features.length : 0,
          painted: painted,
          fromCache: !!(res && res.fromCache),
          paintMs: paintMs,
          villes: ((idx.map[name] && idx.map[name].villes) || []).length
        });
        return next();
      }).catch(function (e) {
        rows.push({ canton: name, ms: Math.round(performance.now() - t0), error: String(e), painted: false });
        return next();
      });
    }
    return next();
  };
  window.v2MapRenderSheet = function () {
    if (typeof renderTours === 'function') try { renderTours(); } catch (e) {}
  };
  /** Bench fluidité marqueurs (avant/après filtrage étendue). */
  window.v2MapBenchMarkers = function (opts) {
    opts = opts || {};
    var n = opts.n || 2500;
    var fake = [];
    var geoCache = {};
    for (var i = 0; i < n; i++) {
      var nantes = (i % 30 === 0);
      var c = {
        nom: 'Bench ' + i,
        tva: 'FRB' + i,
        siret: String(20000000000000 + i),
        manualKey: 'bench|' + i,
        adresse: nantes ? '1 rue Test' : '10 rue X',
        cp: nantes ? '44000' : '75000',
        ville: nantes ? 'Nantes' : ('Ville-' + (i % 80)),
        canton: nantes ? 'Nantes' : ('Canton-' + (i % 40)),
        geoLat: nantes ? (47.21 + (Math.random() - 0.5) * 0.12) : (46.5 + (Math.random() - 0.5) * 6),
        geoLng: nantes ? (-1.55 + (Math.random() - 0.5) * 0.15) : (2.2 + (Math.random() - 0.5) * 8),
        geoAt: Date.now()
      };
      c.geoAddrKey = addrKeyFromParts(c.adresse, c.cp, c.ville);
      geoCache['site:' + c.manualKey] = { lat: c.geoLat, lng: c.geoLng, status: 'ok', addrKey: c.geoAddrKey };
      fake.push(c);
    }
    var prevGet = DB.getClients;
    var prevSettings = typeof getAppSettings === 'function' ? null : null;
    var prevGetSettings = DB.getSettings;
    var prevExtent = MAP_STATE.mapExtent;
    var prevBusy = MAP_STATE.geocodeBusy;
    var prevGeoClients = GEO_WRITE.clients;
    var prevGeoSettings = GEO_WRITE.settings;
    var results = {};
    try {
      // Évite de relire le snapshot géocode (souvent le petit jeu démo)
      MAP_STATE.geocodeBusy = false;
      GEO_WRITE.clients = null;
      GEO_WRITE.settings = null;
      DB.getClients = function () { return fake; };
      DB.getSettings = function () {
        return { geoCache: geoCache, siteEtatProspection: {}, extraAddresses: {}, workViews: {} };
      };
      MAP_STATE.myLat = 47.218; MAP_STATE.myLng = -1.553; MAP_STATE.myCanton = 'Nantes';
      MAP_STATE.markersByKey = {}; MAP_STATE.markerSigByKey = {};
      if (MAP_STATE.cluster) try { MAP_STATE.cluster.clearLayers(); } catch (eC) {}
      MAP_STATE.mapExtent = 'all';
      var t0 = performance.now();
      refreshMapMarkers();
      results.allMs = Math.round(performance.now() - t0);
      results.allCount = MAP_STATE._lastMarkerCount;
      // 2e passe incrémentale (mêmes points) — doit être quasi gratuite
      var tInc0 = performance.now();
      refreshMapMarkers();
      results.allIncrementalMs = Math.round(performance.now() - tInc0);
      MAP_STATE.markersByKey = {}; MAP_STATE.markerSigByKey = {};
      if (MAP_STATE.cluster) try { MAP_STATE.cluster.clearLayers(); } catch (eC2) {}
      MAP_STATE.mapExtent = 'canton';
      var t1 = performance.now();
      refreshMapMarkers();
      results.cantonMs = Math.round(performance.now() - t1);
      results.cantonCount = MAP_STATE._lastMarkerCount;
      var tInc1 = performance.now();
      refreshMapMarkers();
      results.cantonIncrementalMs = Math.round(performance.now() - tInc1);
      results.n = n;
      results.cpuThrottle = opts.cpuThrottle || null;
      results.iconModeAll = (function () {
        try {
          MAP_STATE.mapExtent = 'all';
          if (MAP_STATE.map) MAP_STATE.map.setZoom(8, { animate: false });
          return currentIconMode();
        } catch (eM) { return currentIconMode(); }
      })();
      results.iconModeCanton = (function () {
        try {
          MAP_STATE.mapExtent = 'canton';
          if (MAP_STATE.map) MAP_STATE.map.setZoom(13, { animate: false });
          return currentIconMode();
        } catch (eM2) { return 'pin'; }
      })();
      results.iconCacheSize = Object.keys(_clientIconCache).length;
      results.note = 'Pins SVG cachés ; points simples seulement en vue Tout zoom<9';
    } finally {
      DB.getClients = prevGet;
      if (prevGetSettings) DB.getSettings = prevGetSettings;
      MAP_STATE.mapExtent = prevExtent;
      MAP_STATE.geocodeBusy = prevBusy;
      GEO_WRITE.clients = prevGeoClients;
      GEO_WRITE.settings = prevGeoSettings;
      MAP_STATE.markersByKey = {}; MAP_STATE.markerSigByKey = {};
      if (MAP_STATE.cluster) try { MAP_STATE.cluster.clearLayers(); } catch (eC3) {}
      try { refreshMapMarkers(); } catch (eR) {}
    }
    return results;
  };
})();
