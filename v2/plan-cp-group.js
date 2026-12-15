/**
 * PLAN — regroupement présentation C puis P (lecture seule).
 * C/P = valeur déjà calculée par le PLAN (statsFromVehicles) :
 *   C = au moins un DAF immatriculé dans tout l’historique ;
 *   P = aucun DAF jamais.
 * Pure / testable ; aucune écriture DB / cloud.
 */
(function (root) {
  'use strict';

  function cpBucket(row) {
    if (!row || row._cpSep) return '';
    var v = row.cp;
    if (v === 'C' || v === 'c' || v === true || v === 1 || v === '1') return 'C';
    if (v === 'P' || v === 'p' || v === false || v === 0 || v === '0') return 'P';
    var s = String(v == null ? '' : v).trim().toUpperCase();
    if (s === 'C') return 'C';
    if (s === 'P') return 'P';
    return '';
  }

  function sepRow(bucket, count) {
    return { _cpSep: true, bucket: bucket, count: count || 0 };
  }

  function sepLabel(bucket, count) {
    var n = count || 0;
    if (bucket === 'C') return 'Clients C · ' + n + ' ligne' + (n > 1 ? 's' : '');
    if (bucket === 'P') return 'Prospects P · ' + n + ' ligne' + (n > 1 ? 's' : '');
    return 'C/P non défini · ' + n + ' ligne' + (n > 1 ? 's' : '');
  }

  /**
   * Conserve l’ordre relatif déjà trié à l’intérieur de chaque bloc.
   * Ordre des blocs : C → P → non défini.
   */
  function groupRowsByCp(rows) {
    var list = rows || [];
    var C = [], P = [], U = [], i, r, b;
    for (i = 0; i < list.length; i++) {
      r = list[i];
      if (!r || r._cpSep) continue;
      b = cpBucket(r);
      if (b === 'C') C.push(r);
      else if (b === 'P') P.push(r);
      else U.push(r);
    }
    var out = [];
    if (C.length) {
      out.push(sepRow('C', C.length));
      for (i = 0; i < C.length; i++) out.push(C[i]);
    }
    if (P.length) {
      out.push(sepRow('P', P.length));
      for (i = 0; i < P.length; i++) out.push(P[i]);
    }
    if (U.length) {
      out.push(sepRow('', U.length));
      for (i = 0; i < U.length; i++) out.push(U[i]);
    }
    return out;
  }

  function dataRowsOnly(rows) {
    return (rows || []).filter(function (r) { return r && !r._cpSep; });
  }

  var api = {
    cpBucket: cpBucket,
    groupRowsByCp: groupRowsByCp,
    sepLabel: sepLabel,
    dataRowsOnly: dataRowsOnly
  };

  root.PlanCpGroup = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
