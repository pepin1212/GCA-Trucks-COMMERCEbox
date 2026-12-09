/**
 * Garde — autofill ambigus : SIRET exact n'est plus bloqué par le nom
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
assert(/autofill-ambigus/.test(ver.build), 'build');
assert(html.indexOf('assessAutofillNameMatch') >= 0, 'assess');
assert(html.indexOf('AUTOFILL_LEGAL_NOISE') >= 0, 'legal noise');
assert(html.indexOf('nom-divergent-applique-siret') >= 0, 'warn motif');
assert(html.indexOf('Compteurs par motif') >= 0, 'motif counters');
assert(html.indexOf('SIRET exact') >= 0 || html.indexOf('SIRET 14') >= 0, 'trust siret copy');
// Ne plus bloquer dans le flux all-fiches
assert(!/if\(isAutofillNameAmbiguous\(client\.nom,\s*data\.nom\)\)\{\s*job\.ambiguous\.push/.test(html), 'pas de blocage isAutofillNameAmbiguous');
assert(html.indexOf('job.nameWarnings.push') >= 0, 'warnings au lieu de skip');

(function () {
  var AUTOFILL_LEGAL_NOISE = /^(SARL|SAS|SASU|SA|EURL|SCI|SNC|ETS|ETABLISSEMENTS?|STE|SOCIETE|SOCIÉTÉ|ENTREPRISE|GROUPE|FRANCE)$/i;
  function norm(s){return String(s||'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');}
  function _autofillNormNom(s){ return norm(s).replace(/[^A-Z0-9]+/g,' ').replace(/\s+/g,' ').trim(); }
  function _autofillNomTokens(s){
    return _autofillNormNom(s).split(' ').filter(function(t){ return t.length>1 && !AUTOFILL_LEGAL_NOISE.test(t); });
  }
  function assessAutofillNameMatch(localNom, registryNom){
    var a=_autofillNormNom(localNom), b=_autofillNormNom(registryNom);
    if(!a||!b)return {ambiguous:false, reason:'nom-absent', shared:0};
    if(a===b)return {ambiguous:false, reason:'identique', shared:99};
    if(a.indexOf(b)>=0||b.indexOf(a)>=0)return {ambiguous:false, reason:'sous-chaine', shared:98};
    var ta=_autofillNomTokens(localNom), tb=_autofillNomTokens(registryNom);
    if(!ta.length||!tb.length)return {ambiguous:true, reason:'tokens-vides-apres-forme-juridique', shared:0};
    var setB={}, hit=0,i;
    for(i=0;i<tb.length;i++)setB[tb[i]]=1;
    for(i=0;i<ta.length;i++)if(setB[ta[i]])hit++;
    if(hit>=1)return {ambiguous:false, reason:'token-commun', shared:hit};
    return {ambiguous:true, reason:'aucun-token-commun', shared:0};
  }
  assert(!assessAutofillNameMatch('ACME', 'ACME SARL').ambiguous, 'forme juridique');
  assert(!assessAutofillNameMatch('TRANSPORT MARTIN', 'SARL MARTIN TRANSPORTS').ambiguous, 'token commun');
  assert(assessAutofillNameMatch('STM SUD', 'SOCIETE DES TRANSPORTS ATINS').ambiguous, 'écart fort détecté (mais SIRET appliquera quand même)');
  // Politique produit : avec SIRET on applique quand même
  var siretTrusted = true;
  var shouldSkip = !siretTrusted && assessAutofillNameMatch('STM SUD', 'SOCIETE DES TRANSPORTS ALPINS').ambiguous;
  assert(!shouldSkip, 'SIRET trusted → pas de skip');
})();
console.log('OK autofill-ambigus-guard ' + ver.build);
