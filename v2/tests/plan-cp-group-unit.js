/**
 * Tests unitaires — regroupement PLAN C → P.
 * node v2/tests/plan-cp-group-unit.js
 */
'use strict';

var PG = require('../plan-cp-group.js');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

(function orderBlocks() {
  var rows = [
    { nom: 'P1', cp: 'P', score: 1 },
    { nom: 'C2', cp: 'C', score: 9 },
    { nom: 'U1', cp: '', score: 0 },
    { nom: 'C1', cp: 'C', score: 3 },
    { nom: 'P2', cp: 'P', score: 5 }
  ];
  // Simulate prior sort by score desc within whole list, then regroup
  rows.sort(function (a, b) { return b.score - a.score; });
  var g = PG.groupRowsByCp(rows);
  var names = g.filter(function (r) { return !r._cpSep; }).map(function (r) { return r.nom; });
  assert(names.join(',') === 'C2,C1,P2,P1,U1', 'C puis P puis undef, ordre relatif: ' + names.join(','));
  assert(g[0]._cpSep && g[0].bucket === 'C' && g[0].count === 2, 'sep C');
  assert(g[3]._cpSep && g[3].bucket === 'P' && g[3].count === 2, 'sep P');
  assert(g[6]._cpSep && g[6].bucket === '' && g[6].count === 1, 'sep undef');
})();

(function labels() {
  assert(PG.sepLabel('C', 1) === 'Clients C · 1 ligne', 'label C1');
  assert(PG.sepLabel('C', 2).indexOf('Clients C') === 0, 'label C2');
  assert(PG.sepLabel('P', 3).indexOf('Prospects P') === 0, 'label P');
  assert(PG.sepLabel('', 1).indexOf('C/P non défini') === 0, 'label undef');
})();

(function bucket() {
  assert(PG.cpBucket({ cp: 'C' }) === 'C', 'C');
  assert(PG.cpBucket({ cp: 'P' }) === 'P', 'P');
  assert(PG.cpBucket({ cp: null }) === '', 'null');
  assert(PG.cpBucket({ cp: 'X' }) === '', 'unknown');
})();

(function empty() {
  assert(PG.groupRowsByCp([]).length === 0, 'empty');
  assert(PG.groupRowsByCp([{ nom: 'A', cp: 'C' }])[0].count === 1, 'single C');
})();

(function dataOnly() {
  var g = PG.groupRowsByCp([{ nom: 'A', cp: 'C' }, { nom: 'B', cp: 'P' }]);
  assert(PG.dataRowsOnly(g).length === 2, 'data only');
})();

console.log('OK plan-cp-group-unit');
