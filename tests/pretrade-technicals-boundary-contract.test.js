'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BASE_SHA = 'ecb4b155b9ebe9841cbe807c6493ac269d922bc8';
const MODULE_REL = 'js/services/pretrade-technicals.js';
const RULES_REL = 'js/services/pretrade-risk-rules.js';
const RULES_TAG = '<script src="./js/services/pretrade-risk-rules.js"></script>\n';
const TAG = '<script src="./js/services/pretrade-technicals.js"></script>\n';
const MANIFEST = ['_fetchPretradeBackendCandles', 'ensurePreTradeTechnicals'];
const RESIDUAL = ['_closePreTradeRiskModal', '_showPreTradeRiskModal'];
const EXPECTED_DECL_CHARS = 8387;

let pass = 0, fail = 0;
function ok(v, msg) { if (v) pass++; else { fail++; console.log('  FAIL  ' + msg); } }
function eq(a, b, msg) { ok(a === b, msg + (a === b ? '' : ' (expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a) + ')')); }
function same(a, b, msg) { eq(JSON.stringify(a), JSON.stringify(b), msg); }
function section(s) { console.log('\n' + s); }
function digest(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }
function count(src, needle) { let n=0,p=0; while ((p=src.indexOf(needle,p))>=0) { n++; p += needle.length; } return n; }
function isIdent(c) { return !!c && /[A-Za-z0-9_$]/.test(c); }
function skipQuoted(src, i) {
  const q = src[i];
  for (let j=i+1; j<src.length; j++) {
    if (src[j] === '\\') { j++; continue; }
    if (src[j] === q) return j;
  }
  return src.length - 1;
}
function matchBrace(src, open) {
  let depth=0;
  for (let i=open; i<src.length; i++) {
    const c=src[i], n=src[i+1];
    if (c==='/' && n==='/') { i+=2; while (i<src.length && src[i] !== '\n') i++; continue; }
    if (c==='/' && n==='*') { i+=2; while (i<src.length && !(src[i]==='*' && src[i+1]==='/')) i++; i++; continue; }
    if (c==='"' || c==="'" || c==='`') { i=skipQuoted(src,i); continue; }
    if (c==='{') depth++;
    else if (c==='}') { depth--; if (depth===0) return i; }
  }
  return -1;
}
function findFunction(src, name) {
  for (const sig of ['async function '+name+'(', 'function '+name+'(']) {
    let p=src.indexOf(sig);
    while (p>=0) {
      if (!isIdent(p ? src[p-1] : '')) {
        const open=src.indexOf('{',p), end=matchBrace(src,open);
        if (open<0 || end<0) return null;
        return {name,start:p,end:end+1,text:src.slice(p,end+1)};
      }
      p=src.indexOf(sig,p+1);
    }
  }
  return null;
}
function topLevelNames(src) {
  const out=[], re=/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm;
  let m; while ((m=re.exec(src))) out.push(m[1]);
  return out;
}
function transformFromBase(base) {
  const first=findFunction(base,MANIFEST[0]), second=findFunction(base,MANIFEST[1]);
  if (!first || !second || first.start>=second.start) throw new Error('missing/ordered base targets');
  const module=base.slice(first.start,second.end);
  let index=base.slice(0,first.start)+base.slice(second.end);
  if (count(index,RULES_TAG)!==1) throw new Error('rules tag identity at base');
  index=index.replace(RULES_TAG,RULES_TAG+TAG);
  return {first,second,module,index,start:first.start,end:second.end};
}
function stripComments(src) {
  let out='', inS=null, esc=false, inLine=false, inBlock=false;
  for (let i=0; i<src.length; i++) {
    const c=src[i], n=src[i+1];
    if (inLine) { if (c==='\n') { inLine=false; out+=c; } continue; }
    if (inBlock) { if (c==='*' && n==='/') { inBlock=false; i++; } continue; }
    if (inS) { out+=c; if (esc) { esc=false; continue; } if (c==='\\') { esc=true; continue; } if (c===inS) inS=null; continue; }
    if (c==='/' && n==='/') { inLine=true; i++; continue; }
    if (c==='/' && n==='*') { inBlock=true; i++; continue; }
    if (c==='"' || c==="'" || c==='`') { inS=c; out+=c; continue; }
    out+=c;
  }
  return out;
}

const base=execFileSync('git',['show',BASE_SHA+':index.html'],{cwd:ROOT,encoding:'utf8',maxBuffer:8*1024*1024});
// THE DOCUMENT THIS CONTRACT PINS is index.html as PR #383 left it. PRETRADE PR3
// (the risk-modal extraction) has since been cut AGAINST that document, so it is
// undone first — newest-first — restoring the exact post-#383 index that every
// offset, hash and ratchet below addresses. The helper re-verifies the document
// it hands back by length and SHA-256, so the reconstruction is proved, not
// assumed, and this contract keeps checking the same invariants byte-for-byte.
const PRETRADE_PR3 = require('./lib/pretrade-pr3-undo.js');
// The MCX market-context extraction is NEWER than the risk modal, so it is
// undone first; each helper re-verifies by length and SHA-256, which is what
// makes the order safe to depend on.
// The MCX VIX extraction (PR #389) is NEWER than every link below, so it is
// undone FIRST — newest-first, the rule the existing links already follow.
// Each helper re-verifies the document it hands back by length and SHA-256,
// so every offset below still addresses exactly the document it was written
// against.
const MCX_UNDO3 = require('./lib/mcx-pr3-undo.js');
const POST_JOURNAL_MCX3_UNDO = require('./lib/post-journal-mcx-pr3-undo.js');
const MCX_UNDO2 = require('./lib/mcx-pr2-undo.js');
const MCX_UNDO = require('./lib/mcx-pr1-undo.js');
const liveIndex=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const at392 = MCX_UNDO3.isApplied(liveIndex)
  ? POST_JOURNAL_MCX3_UNDO.undoMcxPr3AfterJournal(liveIndex, fs.readFileSync(path.join(ROOT,'js/services/mcx-backend-candles.js'),'utf8'))
  : liveIndex;
const at386 = MCX_UNDO2.isApplied(at392)
  ? MCX_UNDO2.undoMcxPr2(at392, fs.readFileSync(path.join(ROOT,'js/services/mcx-vix-market-context.js'),'utf8'))
  : at392;
const at385 = MCX_UNDO.isApplied(at386)
  ? MCX_UNDO.undoMcxPr1(at386, fs.readFileSync(path.join(ROOT,'js/services/mcx-market-context.js'),'utf8'))
  : at386;
const index = PRETRADE_PR3.isApplied(at385)
  ? PRETRADE_PR3.undoPretradePr3(at385, fs.readFileSync(path.join(ROOT,'js/ui/pretrade-risk-modal.js'),'utf8'))
  : at385;
const moduleSrc=fs.readFileSync(path.join(ROOT,MODULE_REL),'utf8');
const rulesSrc=fs.readFileSync(path.join(ROOT,RULES_REL),'utf8');
const baseRules=execFileSync('git',['show',BASE_SHA+':'+RULES_REL],{cwd:ROOT,encoding:'utf8',maxBuffer:2*1024*1024});
const expected=transformFromBase(base);

section('1. exact owner manifest and byte identity');
same(topLevelNames(moduleSrc),MANIFEST,'technical owner declares exactly the two intended top-level functions, in order');
let declChars=0;
for (const name of MANIFEST) {
  const b=findFunction(base,name), m=findFunction(moduleSrc,name), i=findFunction(index,name);
  ok(!!b,name+' exists at pinned base');
  ok(!!m,name+' exists in technical owner');
  ok(!i,name+' is absent inline');
  if (b && m) { eq(m.text,b.text,name+' declaration is byte-identical'); declChars += m.text.length; }
}
eq(declChars,EXPECTED_DECL_CHARS,'technical declaration chars are exactly 8,387');
eq(moduleSrc,expected.module,'whole technical owner is the exact contiguous base slice');

section('2. PRETRADE residual ratchet 4 -> 2');
for (const name of RESIDUAL) {
  const b=findFunction(base,name), i=findFunction(index,name), m=findFunction(moduleSrc,name);
  ok(!!i,name+' remains inline');
  ok(!m,name+' is not pulled into technical owner');
  if (b && i) eq(i.text,b.text,name+' remains byte-identical');
}
eq(MANIFEST.filter(n=>!!findFunction(index,n)).length,0,'both technical declarations left the monolith');
eq(RESIDUAL.filter(n=>!!findFunction(index,n)).length,2,'PRETRADE inline residual is exactly two modal functions');

section('3. mechanical transform, load order and round trip');
eq(index,expected.index,'index equals the exact mechanical transform of post-#382 base');
eq(count(index,RULES_TAG),1,'rules owner tag remains exactly once');
eq(count(index,TAG),1,'technical owner tag occurs exactly once');
const rulesAt=index.indexOf(RULES_TAG), techAt=index.indexOf(TAG);
const inlineOpen=index.indexOf('<script>\n// ═══════════════════════════════════════════════════════════════\n// CONFIGURATION',techAt);
ok(rulesAt>=0 && techAt===rulesAt+RULES_TAG.length,'technical owner loads immediately after PRETRADE rules owner');
ok(inlineOpen===techAt+TAG.length,'technical owner loads immediately before inline monolith');
eq(index.slice(techAt,techAt+TAG.length),TAG,'technical load tag is exact classic src-only form');
let rebuilt=index.slice(0,techAt)+index.slice(techAt+TAG.length);
rebuilt=rebuilt.slice(0,expected.start)+moduleSrc+rebuilt.slice(expected.start);
eq(rebuilt,base,'byte-exact PR2 undo reconstructs post-#382 index');
eq(digest(rebuilt),digest(base),'round-trip SHA-256 matches post-#382 base');

section('4. earlier PRETRADE owner is immutable');
eq(rulesSrc,baseRules,'pretrade-risk-rules.js is byte-identical to post-#382 base');

section('5. source-policy invariants preserved');
const fetchSrc=stripComments(findFunction(moduleSrc,'_fetchPretradeBackendCandles').text);
const ensureSrc=stripComments(findFunction(moduleSrc,'ensurePreTradeTechnicals').text);
ok(/\/dev\/market\/candles-dxlink\/warmup/.test(fetchSrc),'DXLink warmup endpoint preserved');
ok(/\/dev\/market\/candles-dxlink\//.test(fetchSrc),'DXLink candle read endpoint preserved');
ok(!/\/market\/candles(?!-dxlink)/.test(fetchSrc),'non-DXLink /market/candles remains forbidden in backend helper');
ok(!/yahoo/i.test(fetchSrc),'backend helper remains Yahoo-free');
ok(!/new WebSocket/.test(fetchSrc),'backend helper opens no WebSocket');
ok(/ffBackendCandlesPretradeSnapshot/.test(ensureSrc),'feature-flag branch preserved');
ok(/fetchCandles\(/.test(ensureSrc),'legacy flag-false fetchCandles path preserved');
ok(/BACKEND_DXLINK_CANDLES_UNAVAILABLE/.test(ensureSrc),'backend-unavailable diagnostic preserved');
ok(ensureSrc.indexOf('BACKEND_DXLINK_CANDLES_UNAVAILABLE') < ensureSrc.indexOf('fetchCandles('),'flag-true unavailable route still precedes legacy fallback');

section('6. independent guards and genuine mutants');
function ownerViolations(layout) {
  const v=[];
  if (JSON.stringify(topLevelNames(layout.module))!==JSON.stringify(MANIFEST)) v.push('OWNER_MANIFEST');
  for (const n of MANIFEST) {
    const b=findFunction(base,n), m=findFunction(layout.module,n);
    if (!m) v.push('OWNER_MISSING:'+n); else if (!b || m.text!==b.text) v.push('OWNER_BODY:'+n);
    if (findFunction(layout.index,n)) v.push('INLINE_DUPLICATE:'+n);
  }
  for (const n of RESIDUAL) {
    const b=findFunction(base,n), i=findFunction(layout.index,n);
    if (!i) v.push('RESIDUAL_MISSING:'+n); else if (!b || i.text!==b.text) v.push('RESIDUAL_BODY:'+n);
    if (findFunction(layout.module,n)) v.push('RESIDUAL_IN_OWNER:'+n);
  }
  return v;
}
function loadViolations(layout) {
  const v=[];
  if (count(layout.index,TAG)!==1) v.push('LOAD_TAG_COUNT');
  const r=layout.index.indexOf(RULES_TAG), t=layout.index.indexOf(TAG);
  const open=layout.index.indexOf('<script>\n// ═══════════════════════════════════════════════════════════════\n// CONFIGURATION');
  if (r<0 || t!==r+RULES_TAG.length || open!==t+TAG.length) v.push('LOAD_SLOT');
  return v;
}
function roundTripViolations(layout) {
  const t=layout.index.indexOf(TAG);
  if (t<0 || count(layout.index,TAG)!==1) return ['ROUNDTRIP_TAG'];
  let r=layout.index.slice(0,t)+layout.index.slice(t+TAG.length);
  r=r.slice(0,expected.start)+layout.module+r.slice(expected.start);
  return r===base ? [] : ['ROUNDTRIP_IDENTITY'];
}
function rulesViolations(layout) { return layout.rules===baseRules ? [] : ['RULES_OWNER_CHANGED']; }
const healthy={module:moduleSrc,index,rules:rulesSrc};
const guards={owner:ownerViolations,load:loadViolations,roundtrip:roundTripViolations,rules:rulesViolations};
for (const [n,g] of Object.entries(guards)) same(g(healthy),[],n+' guard is clean on healthy repository');
const f0=findFunction(moduleSrc,MANIFEST[0]), f1=findFunction(moduleSrc,MANIFEST[1]), r0=findFunction(index,RESIDUAL[0]);
const mutants=[
  ['missing technical declaration','owner',{module:moduleSrc.replace(f0.text,''),index,rules:rulesSrc}],
  ['duplicate technical declaration inline','owner',{module:moduleSrc,index:index+'\n'+f1.text,rules:rulesSrc}],
  ['move modal residual into owner','owner',{module:moduleSrc+'\n'+r0.text,index:index.replace(r0.text,''),rules:rulesSrc}],
  ['delete modal residual','owner',{module:moduleSrc,index:index.replace(r0.text,''),rules:rulesSrc}],
  ['reorder technical declarations','owner',{module:f1.text+'\n'+f0.text,index,rules:rulesSrc}],
  ['mutate technical body','owner',{module:moduleSrc.replace("technicalFallbackReason: 'missing_ticker'","technicalFallbackReason: 'missing_symbol'"),index,rules:rulesSrc}],
  ['add foreign top-level function','owner',{module:moduleSrc+'\nfunction foreignPretradeTechnicalMutation(){}',index,rules:rulesSrc}],
  ['wrong technical script path','load',{module:moduleSrc,index:index.replace('./js/services/pretrade-technicals.js','./js/services/pretrade-technicalz.js'),rules:rulesSrc}],
  ['remove technical script tag','load',{module:moduleSrc,index:index.replace(TAG,''),rules:rulesSrc}],
  ['duplicate technical script tag','load',{module:moduleSrc,index:index.replace(TAG,TAG+TAG),rules:rulesSrc}],
  ['mutate earlier rules owner','rules',{module:moduleSrc,index,rules:rulesSrc+'\n// mutation'}],
  ['equal-length technical byte mutation','roundtrip',{module:moduleSrc.replace('waitMs: 15000','waitMs: 15001'),index,rules:rulesSrc}],
];
let killed=0,inert=0,harness=0;
for (const [name,guardName,layout] of mutants) {
  if (layout.module===healthy.module && layout.index===healthy.index && layout.rules===healthy.rules) { inert++; console.log('  INERT '+name); continue; }
  try { if (guards[guardName](layout).length) killed++; else console.log('  SURVIVOR '+name); }
  catch (e) { harness++; console.log('  HARNESS '+name+': '+e.message); }
}
eq(inert,0,'no inert mutants');
eq(harness,0,'no mutation harness errors');
eq(killed,mutants.length,'all '+mutants.length+' genuine mutants killed by intended guard');

section('7. production scope');
const committedChanged=require('./lib/extraction-change-scope').historicalChangedFiles((args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }), BASE_SHA, __filename).trim().split(/\r?\n/).filter(Boolean);
const statusChanged=execFileSync('git',['status','--porcelain=v1','--untracked-files=all'],{cwd:ROOT,encoding:'utf8'}).split(/\r?\n/).filter(Boolean).map(line=>line.slice(3));
const changed=Array.from(new Set(committedChanged.concat(statusChanged))).sort();
// The diff is measured from the post-#382 base, so it spans BOTH extractions
// stacked since: this contract's technical owner and the risk-modal owner added
// on top. The list stays EXACT and named — an unplanned production file still fails.
const MODAL_REL='js/ui/pretrade-risk-modal.js';
const changedProduction=changed.filter(p=>p==='index.html'||p.startsWith('js/')).sort();
const MCX_MODULE_REL='js/services/mcx-market-context.js';
// PR #389 stacked the MCX VIX owner on top; the list stays EXACT and named.
const MCX_VIX_MODULE_REL='js/services/mcx-vix-market-context.js';
const MCX_BACKEND_CANDLES_REL='js/services/mcx-backend-candles.js';
const JOURNAL_CORE_REL='js/services/journal-core.js';
const JOURNAL_REMOTE_REL='js/services/journal-remote-persistence.js';
const JOURNAL_WRITE_THROUGH_REL='js/services/journal-backend-write-through.js';
const JOURNAL_MIGRATION_REL='js/services/journal-migration.js';
const JOURNAL_MANUAL_IMPORT_REL='js/services/journal-manual-import.js';
same(changedProduction,['index.html', 'js/config/strategy-templates.js',MODULE_REL,MODAL_REL,MCX_MODULE_REL,MCX_VIX_MODULE_REL,MCX_BACKEND_CANDLES_REL,JOURNAL_CORE_REL, 'js/portfolio/backend-full-refresh-validation.js', 'js/portfolio/portfolio-snapshot-fallback.js', 'js/portfolio/portfolio-technical-batch-fetch.js', 'js/ui/rs-skip-breakdown-html.js', 'js/portfolio/portfolio-greeks-freshness.js', 'js/portfolio/portfolio-underlying-fallback-plan.js', 'js/portfolio/portfolio-price-freshness.js', 'js/portfolio/portfolio-missing-underlyings-gate.js', 'js/services/scanner-dxlink-prices.js', 'js/services/rs-quality-check.js', 'js/portfolio/backend-positions-enriched.js', 'js/portfolio/portfolio-option-streamer-diagnostics.js', 'js/services/scanner-dss-chart-load-guard.js', 'js/services/swing-chart-cache-helpers.js', 'js/services/scanner-stock-scoring.js', 'js/ui/scanner-dss-1d-chart.js', 'js/portfolio/portfolio-stale-mark-squeeze-state.js', 'js/services/journal-expiry-audit.js', 'js/portfolio/portfolio-regime-badge-html.js', 'js/portfolio/portfolio-backend-squeeze-extract.js', 'js/portfolio/portfolio-beta-missing-reason.js', 'js/services/option-chain-error-helpers.js', 'js/services/ai-scan-context.js', 'js/services/apex-parity-compare.js', 'js/services/swing-trend-context.js', 'js/services/apex-parity-backend-fetch.js', 'js/services/swing-chart-cache-evaluate.js', 'js/portfolio/portfolio-unrealized-pnl.js','js/portfolio/backend-portfolios.js', 'js/portfolio/portfolio-backend-candles.js', 'js/portfolio/portfolio-data-fetch.js', 'js/portfolio/portfolio-dxlink-greeks.js', 'js/portfolio/portfolio-expiry-manual.js', 'js/portfolio/portfolio-traffic-light.js', 'js/portfolio/portfolio-vega-monitor.js', 'js/services/journal-rich-snapshot.js', 'js/services/journal-snapshot-helpers.js', 'js/services/journal-snapshot-prefetch.js', 'js/services/mcx-regime-policy.js','js/services/scanner-earnings-throttle.js', 'js/services/scanner-ivr-throttle.js', 'js/portfolio/backend-positions-aggregate.js', 'js/portfolio/portfolio-technical-merge.js', 'js/portfolio/portfolio-technical-alignment-debug.js', 'js/services/swing-direction.js', 'js/services/swing-weekly-candles.js', 'js/ui/backend-candle-store-chart.js', 'js/ui/chart-interactions.js', 'js/ui/journal-ui.js',JOURNAL_REMOTE_REL,JOURNAL_WRITE_THROUGH_REL,JOURNAL_MIGRATION_REL,JOURNAL_MANUAL_IMPORT_REL, 'js/ui/journal-backup-restore.js', 'js/ui/mcx-macro-check.js', 'js/ui/mcx-charts.js', 'js/services/apex-post-auth-init.js', 'js/ui/tt-reconnect.js', 'js/ui/journal-close-legs.js', 'js/ui/journal-trade-detail.js', 'js/ui/journal-trade-forms.js', 'js/services/journal-map-audit.js', 'js/services/dxlink-greeks-fetch.js', 'js/portfolio/portfolio-technical-parity.js', 'js/portfolio/portfolio-spy-price.js', 'js/services/apex-storage-recovery.js', 'js/portfolio/portfolio-leg-quantity.js'].sort(),'production footprint is exactly index.html + technical owner + risk-modal owner + all four MCX owners + seven Journal owners + the MCX macro-check, MCX charts, Apex post-auth and TT reconnect owners');
const maintenanceScopeChanged=require('./lib/extraction-change-scope').historicalChangedFiles((args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }), '9a0bf91e3ca79e1b042caaa2e98ff6e2bdd073aa', __filename).trim().split(/\r?\n/).filter(Boolean);
ok(!maintenanceScopeChanged.some(p=>p.startsWith('.github/')||p.startsWith('scripts/')),'no bootstrap workflow/script changed after the CI maintenance baseline');

console.log('\nPRETRADE technical boundary contract: '+pass+' passed, '+fail+' failed; mutants '+killed+'/'+mutants.length);
if (fail) process.exit(1);
