'use strict';
var fs=require('fs'),path=require('path');
function assert(c,m){if(!c)throw new Error('FAIL: '+m);}
var root=path.join(__dirname,'..');
var html=fs.readFileSync(path.join(root,'index.html'),'utf8');
var map=fs.readFileSync(path.join(root,'map-clients.js'),'utf8');
var ver=JSON.parse(fs.readFileSync(path.join(root,'version.json'),'utf8'));
assert(/autofill-ambigus|autofill-toutes-fiches|promote-atomicity|autofill-introuvables|repair-diag|repair-cloud-integrity|fix-boot-cloud-err|fix-r1725/.test(ver.build),'build');
assert(html.indexOf('map-pdm-panel')<0&&map.indexOf('pdmOn')<0,'PDM2 absent');
console.log('OK map-pdm2-guard (absent) '+ver.build);
