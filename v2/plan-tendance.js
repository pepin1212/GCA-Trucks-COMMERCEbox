/**
 * PLAN — vue TENDANCE (analyse lecture seule).
 * Logique pure testable : couleurs / commentaires / fenêtre 10 ans.
 * Aucune écriture DB / cloud.
 */
(function (root) {
  'use strict';

  function getTime(d) {
    if (d == null || d === '') return null;
    if (typeof d === 'number') {
      if (d > 20000 && d < 80000) {
        var t = new Date(Math.round((d - 25569) * 86400000)).getTime();
        return isNaN(t) ? null : t;
      }
      return null;
    }
    var t2 = new Date(String(d)).getTime();
    return isNaN(t2) ? null : t2;
  }

  function getYearFromDate(d) {
    var t = getTime(d);
    if (t == null) return null;
    return new Date(t).getFullYear();
  }

  function isDafVeh(v, isDafFn) {
    if (typeof isDafFn === 'function') return !!isDafFn(v);
    var m = String((v && (v.marque || v.brand)) || '').toUpperCase().replace(/\s+/g, '');
    return m.indexOf('DAF') >= 0 || m === 'XF' || m === 'CF' || m === 'LF';
  }

  function marqueMissing(v) {
    return !String((v && (v.marque || v.brand)) || '').trim();
  }

  function tendanceYearsWindow(vehicles, opts) {
    opts = opts || {};
    var maxY = null, maxT = null, i, v, y, t;
    var list = vehicles || [];
    for (i = 0; i < list.length; i++) {
      v = list[i];
      t = getTime(v && v.date);
      if (t == null) continue;
      y = new Date(t).getFullYear();
      if (maxY == null || y > maxY) maxY = y;
      if (maxT == null || t > maxT) maxT = t;
    }
    var fallback = opts.fallbackYear || new Date().getFullYear();
    if (maxY == null) maxY = fallback;
    var years = [];
    for (i = 9; i >= 0; i--) years.push(maxY - i);
    var partial = false;
    if (maxT != null) partial = new Date(maxT).getMonth() < 11;
    return {
      years: years,
      maxYear: maxY,
      lastImmatDate: maxT != null ? new Date(maxT) : null,
      lastImmatISO: maxT != null ? new Date(maxT).toISOString().slice(0, 10) : null,
      partialLatestYear: partial
    };
  }

  function filterByType(veh, typeFilter, isTracteurFn, isPorteurFn) {
    var tf = typeFilter || 'tous';
    if (tf === 'tous') return (veh || []).slice();
    return (veh || []).filter(function (v) {
      if (tf === 'tracteur') {
        return typeof isTracteurFn === 'function' ? isTracteurFn(v) : /tract/i.test(String((v && v.type) || ''));
      }
      if (tf === 'porteur') {
        return typeof isPorteurFn === 'function' ? isPorteurFn(v) : /port/i.test(String((v && v.type) || ''));
      }
      return true;
    });
  }

  /**
   * @param {Array} veh véhicules déjà dédupliqués (périmètre PLAN)
   * @param {number[]} years fenêtre affichée (ex. 2017…2026)
   */
  function computeRowTendance(veh, years, opts) {
    opts = opts || {};
    var isDafFn = opts.isDaf;
    var list = filterByType(veh, opts.typeFilter, opts.isTracteur, opts.isPorteur);
    var byYear = {}, horsByYear = {};
    var yi, y;
    for (yi = 0; yi < years.length; yi++) {
      byYear[years[yi]] = 0;
      horsByYear[years[yi]] = 0;
    }

    var totDaf = 0, totHors = 0;
    var lastDafT = null;
    var i, v, t, daf;
    var dafYearSet = {};

    for (i = 0; i < list.length; i++) {
      v = list[i];
      t = getTime(v.date);
      y = t != null ? new Date(t).getFullYear() : null;
      if (y == null || years.indexOf(y) < 0) continue;
      daf = isDafVeh(v, isDafFn);
      if (daf) {
        byYear[y]++;
        totDaf++;
        dafYearSet[y] = true;
        if (lastDafT == null || t > lastDafT) lastDafT = t;
      } else {
        horsByYear[y]++;
        totHors++;
      }
    }

    var result = {
      byYear: byYear,
      horsByYear: horsByYear,
      totDaf: totDaf,
      totHors: totHors,
      totVolume: totDaf + totHors,
      color: '',
      lastDafYear: lastDafT != null ? new Date(lastDafT).getFullYear() : null,
      lastDafISO: lastDafT != null ? new Date(lastDafT).toISOString().slice(0, 10) : null,
      horsSameYearAfterDaf: false,
      firstHorsYearAfter: null,
      marqueAVerifier: false,
      comment: '',
      coloredYears: []
    };

    if (lastDafT == null) {
      result.comment = 'Aucun DAF observé sur la période';
      return result;
    }

    var lastY = result.lastDafYear;
    var horsAfterLast = []; // date > lastDafT && !daf
    var anyAfter = false;
    var missingMarqueAfter = false;
    var horsSameYear = false;
    var firstHorsY = null;

    for (i = 0; i < list.length; i++) {
      v = list[i];
      t = getTime(v.date);
      if (t == null || t <= lastDafT) continue;
      y = new Date(t).getFullYear();
      if (years.indexOf(y) < 0) continue;
      anyAfter = true;
      if (marqueMissing(v)) {
        missingMarqueAfter = true;
        continue; // ne pas conclure hors DAF sans marque
      }
      if (!isDafVeh(v, isDafFn)) {
        horsAfterLast.push(v);
        if (y === lastY) horsSameYear = true;
        if (firstHorsY == null || y < firstHorsY) firstHorsY = y;
      }
    }

    result.horsSameYearAfterDaf = horsSameYear;
    result.firstHorsYearAfter = firstHorsY;

    // Marque manquante après dernier DAF et aucun hors DAF identifiable → ne pas qualifier
    if (missingMarqueAfter && horsAfterLast.length === 0) {
      result.marqueAVerifier = true;
      result.color = '';
      result.comment = 'Marque à vérifier';
      return result;
    }

    var color = '';
    if (horsAfterLast.length > 0) color = 'red';
    else if (!anyAfter) color = 'yellow';
    else color = 'yellow'; // immat after but only DAF would have moved lastDaf — treat residual as yellow

    result.color = color;
    var colored = [];
    if (color) {
      for (yi = 0; yi < years.length; yi++) {
        y = years[yi];
        if (y > lastY && !(byYear[y] > 0)) colored.push(y);
      }
    }
    result.coloredYears = colored;

    var dafYears = Object.keys(dafYearSet).map(Number).sort(function (a, b) { return a - b; });
    var isPremier = dafYears.length === 1;

    // Pas de libellé de reprise (décision Alain) : commentaire neutre = dernier DAF + état depuis
    if (horsSameYear && lastY === years[years.length - 1] && !horsAfterLast.some(function (x) {
      return getYearFromDate(x.date) > lastY;
    })) {
      result.comment = 'DAF puis hors DAF en ' + lastY;
    } else if (color === 'red' && firstHorsY != null && firstHorsY > lastY) {
      result.comment = 'Dernier DAF ' + lastY + ' · Hors DAF depuis ' + firstHorsY;
    } else if (color === 'red') {
      result.comment = 'Dernier DAF ' + lastY + ' · Hors DAF depuis ' + (firstHorsY != null ? firstHorsY : lastY);
      if (horsSameYear && firstHorsY === lastY) {
        result.comment = 'Dernier DAF ' + lastY + ' · Hors DAF plus tard en ' + lastY;
      }
    } else if (isPremier && !anyAfter) {
      result.comment = 'Premier DAF observé en ' + lastY;
    } else if (color === 'yellow') {
      result.comment = 'Dernier DAF ' + lastY + ' · Aucune immat. depuis';
    } else {
      result.comment = 'Dernier DAF ' + lastY;
    }

    return result;
  }

  /** Clients perdus (déf. Alain) = jaune (silence après DAF) + rouge (hors DAF après DAF). */
  function countClientsPerdus(rows) {
    var yellow = 0, red = 0, i, r, c;
    for (i = 0; i < (rows || []).length; i++) {
      r = rows[i];
      if (!r || r._cpSep) continue;
      c = r.tendance && r.tendance.color;
      if (c === 'yellow') yellow++;
      else if (c === 'red') red++;
    }
    return { yellow: yellow, red: red, total: yellow + red };
  }

  var api = {
    getTime: getTime,
    getYearFromDate: getYearFromDate,
    tendanceYearsWindow: tendanceYearsWindow,
    computeRowTendance: computeRowTendance,
    filterByType: filterByType,
    countClientsPerdus: countClientsPerdus
  };

  root.PlanTendance = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
