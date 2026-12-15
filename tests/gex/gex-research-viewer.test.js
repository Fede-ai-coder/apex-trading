'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{webcrypto,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {parseExport,verifyExport,mount,MAX}=require('../../js/ui/gex-research-panel.js');
const warning='SHADOW / UNATTESTED — OFFLINE. Not live. No operational authorization. Report integrity is not independent source attestation.';
const wrap=(body,version='R3',head='<style>ignored')=>'<!doctype html><html lang="en"><head>'+head+'</style></head><body><main><h1>APEX GEX — Research dashboard '+version+'</h1><p class="warning">'+warning+'</p>'+body+'</main></body></html>';
class Node {
  constructor(tag,text=''){this.tag=tag;this.text=text;this.children=[];this.attrs={};this.handlers={};this.value='';this.files=[];}
  appendChild(node){this.children.push(node);return node;}
  setAttribute(k,v){this.attrs[k]=v;}
  replaceChildren(...n){this.children=n;}
  addEventListener(k,f){this.handlers[k]=f;}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
  set textContent(t){this.text=t;this.children=[];}
}
const doc=()=>{const ids={};return {createElement:t=>new Node(t),createTextNode:t=>new Node('#text',t),createDocumentFragment:()=>new Node('#fragment'),getElementById:id=>ids[id]??(ids[id]=new Node(id))};};
const file=(s)=>{const a=Buffer.from(s);return {size:a.length,arrayBuffer:async()=>a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength)};};
const sha=s=>createHash('sha256').update(s).digest('hex');
const good='<section><h2>GEX Summary — &lt;img&gt;</h2><dl><dt>Spot</dt><dd>100</dd></dl><div class="scroll"><table><thead><tr><th scope="col">Metric</th></tr></thead><tbody><tr><td>0</td></tr><tr><td>Unavailable</td></tr></tbody></table></div></section>';
test('all supported versions render text and preserve true zero, without interpreting escaped markup',async()=>{
  for(const v of ['R1','R2','R3']){
    const s=wrap(good,v),r=await verifyExport(file(s),sha(s),doc(),webcrypto);
    assert.ok(r.fragment.textContent.includes('GEX Summary — <img>'));
    assert.match(r.fragment.textContent,/0Unavailable/);
    assert.ok(r.fragment.textContent.includes(v));
  }
});
test('digest mismatch, absent pin, size, malformed UTF-8 and missing secure context fail closed',async()=>{
  const s=wrap(good);
  await assert.rejects(verifyExport(file(s),'0'.repeat(64),doc(),webcrypto),/EXPORT_DIGEST_MISMATCH/);
  await assert.rejects(verifyExport(file(s),'',doc(),webcrypto),/INDEPENDENT_EXPORT_SHA256_REQUIRED/);
  await assert.rejects(verifyExport({size:MAX+1},sha(s),doc(),webcrypto),/INVALID_EXPORT_SIZE/);
  await assert.rejects(verifyExport(file(s),sha(s),doc(),{}),/SECURE_CONTEXT_REQUIRED/);
  const bytes=Buffer.from([0xff,0xfe]);await assert.rejects(verifyExport(file(bytes),sha(bytes),doc(),webcrypto));
});
test('even a matching digest cannot introduce executable, network-capable or unexpected markup',async()=>{
  for(const bad of ['<script>alert(1)</script>','<img src="https://example.invalid/x">','<svg><a></a></svg>','<iframe srcdoc="x"></iframe>','<p onclick="x">x</p>','<a href="https://example.invalid">x</a>','<p>&unknown;</p>','<section><p>x</section></p>','<p style="background:url(x)">x</p>','<form></form>','<p><b>x</b></p>']){
    const s=wrap('<section><h2>bad</h2>'+bad+'</section>');
    await assert.rejects(verifyExport(file(s),sha(s),doc(),webcrypto));
  }
  const s=wrap(good,'R3','<script src="https://example.invalid/x"></script><style>');
  assert.ok(parseExport(s,doc()).textContent.includes('GEX Summary'));
  assert.throws(()=>parseExport(wrap(good,'R4'),doc()),/INVALID_EXPORT_HEADING/);
  assert.throws(()=>parseExport(wrap(good).replace(warning,'LIVE'),doc()),/INVALID_EXPORT_WARNING/);
});
test('changing selection or digest and clearing invalidate in-flight results',async()=>{
  const d=doc(),id=x=>d.getElementById('gex-'+x),s=wrap(good);
  mount(d,webcrypto);let release;
  id('file').files=[{size:Buffer.byteLength(s),arrayBuffer:()=>new Promise(r=>{release=r;})}];id('pin').value=sha(s);
  const p=id('open').handlers.click();id('clear').handlers.click();
  release(await file(s).arrayBuffer());await p;assert.equal(id('output').children.length,0);assert.equal(id('status').textContent,'No report loaded.');
  id('file').files=[file(s)];id('pin').value=sha(s);await id('open').handlers.click();assert.equal(id('output').children.length,1);
  id('pin').handlers.input();assert.equal(id('output').children.length,0);
  id('pin').value='0'.repeat(64);await id('open').handlers.click();assert.equal(id('output').children.length,0);assert.match(id('status').textContent,/EXPORT_DIGEST_MISMATCH/);
});
test('entrypoint is standalone and uses a restrictive CSP, not the monolith',()=>{
  const root=path.resolve(__dirname,'../..'),html=fs.readFileSync(path.join(root,'gex-research.html'),'utf8'),js=fs.readFileSync(path.join(root,'js/ui/gex-research-panel.js'),'utf8');
  assert.match(html,/connect-src 'none'/);assert.match(html,/script-src 'self'/);assert.doesNotMatch(html,/<script[^>]*>[^<]+<\/script>/);
  assert.doesNotMatch(js,/\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|innerHTML|outerHTML|DOMParser|eval)\b/);
});

// The maintenance tree is not an extraction ancestor. Its identity must be
// pinned, and an owned commit must still expose a forbidden workflow edit.
test('historical maintenance preserves owner changes and rejects wrong baseline identity', () => {
  const scope = require('../lib/extraction-change-scope');
  const caller = path.resolve(__dirname, '../pretrade-risk-modal-boundary-contract.test.js');
  const owner = 'tests/pretrade-risk-modal-boundary-contract.test.js';
  const base = '9a0bf91e3ca79e1b042caaa2e98ff6e2bdd073aa';
  const cert = scope.CERTIFIED_SHA, calls = [];
  function git(args) {
    calls.push(args);
    if (args[0] === 'rev-parse') return 'b58bebd688c847901fd59d4806fafc145f542ea3\n';
    if (args[0] === 'merge-base' && args[1] !== '--is-ancestor') return 'bc4ce352666cd028a820705f2d680cb8669dc834\n';
    if (args[0] === 'merge-base' && args[2] === base) throw new Error('not an ancestor');
    if (args[0] === 'merge-base') return '';
    if (args[0] === 'diff') return 'scripts/historical-change.sh\n';
    if (args[0] === 'log' && args.includes('--no-merges')) return '@@EXTRACTION_COMMIT:1\n.github/workflows/gex-research-viewer.yml\n@@EXTRACTION_COMMIT:2\n'+owner+'\n.github/workflows/owner-change.yml\n';
    if (args[0] === 'log') return '';
    throw new Error('unexpected git call');
  }
  assert.deepEqual(scope.historicalMaintenanceChangedFiles(git,caller).trim().split('\n'),['.github/workflows/owner-change.yml','scripts/historical-change.sh',owner].sort());
  assert.ok(calls.some(a=>a[0]==='diff' && a.includes(base) && a.includes(cert)));
  assert.ok(calls.some(a=>a[0]==='merge-base' && a[1]==='--is-ancestor' && a[2]===cert && a[3]==='HEAD'));
  assert.throws(()=>scope.historicalChangedFiles(git,base,caller),/not an ancestor/);
  assert.throws(()=>scope.historicalMaintenanceChangedFiles(a=>a[0]==='rev-parse'?'wrong':git(a),caller),/baseline identity mismatch/);
  assert.throws(()=>scope.historicalMaintenanceChangedFiles(a=>a[0]==='merge-base'&&a[1]!=='--is-ancestor'?'wrong':git(a),caller),/baseline identity mismatch/);
});
