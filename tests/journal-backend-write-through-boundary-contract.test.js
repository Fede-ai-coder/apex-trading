'use strict';

// Permanent contract for the Journal backend write-through extraction after
// the merged read-only audit (#399). One exact classic-script bridge owns the
// legacy Journal CRUD wrappers, backend payload normalization, and terminal
// journalManager patches. Migration later moved to its own module; manual import
// and backup UI remain inline as separate policy/UI owners.

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const APP_LOADER = require('./lib/load-app-source.js');
const { maskLiterals, scanTopLevelDeclarations } = require('./lib/eic-contract-guards.js');
const U = require('./lib/journal-backend-write-through-undo.js');
const REMOTE_U = require('./lib/journal-remote-persistence-undo.js');
const MIGRATION_U = require('./lib/journal-migration-undo.js');
const CANDLE_CHART_U = require('./lib/backend-candle-store-chart-undo.js');
const TRAFFIC_LIGHT_U = require('./lib/portfolio-traffic-light-undo.js');
const EXPIRY_MANUAL_U = require('./lib/portfolio-expiry-manual-undo.js');
const BACKEND_PORTFOLIOS_U = require('./lib/backend-portfolios-undo.js');
const PORTFOLIO_U = require('./lib/portfolio-data-fetch-undo.js');
const TRADE_DETAIL_U = require('./lib/journal-trade-detail-undo.js');
const TRADE_FORMS_U = require('./lib/journal-trade-forms-undo.js');
const CLOSE_LEGS_U = require('./lib/journal-close-legs-undo.js');
const TT_RECONNECT_U = require('./lib/tt-reconnect-undo.js');
const APEX_POST_AUTH_U = require('./lib/apex-post-auth-init-undo.js');
const MCX_CHARTS_U = require('./lib/mcx-charts-undo.js');
const MCX_MACRO_CHECK_U = require('./lib/mcx-macro-check-undo.js');
const BACKUP_RESTORE_U = require('./lib/journal-backup-restore-undo.js');
const MANUAL_U = require('./lib/journal-manual-import-undo.js');

const ROOT = path.resolve(__dirname, '..');
const BASE_SHA = '9dc2148f91e0ae12aa405f2488b16ab9e03922ef';
const BASE_TREE = '0769a850de8cbd4c5d93c915ce10081fc23a8438';
const MODULE_REL = 'js/services/journal-backend-write-through.js';
const MODULE_TAG = '<script src="./js/services/journal-backend-write-through.js"></script>';
const MIGRATION_TAG = '<script src="./js/services/journal-migration.js"></script>';
const MANUAL_TAG = '<script src="./js/services/journal-manual-import.js"></script>';

const CORE_TAG = '<script src="./js/services/journal-core.js"></script>';
const UI_TAG = '<script src="./js/ui/journal-ui.js"></script>';
const REMOTE_TAG = '<script src="./js/services/journal-remote-persistence.js"></script>';
const INLINE_OPEN = '<script>\n// ═══════════════════════════════════════════════════════════════\n// CONFIGURATION';

const WRAPPER_MARKER =
  '// ── Patched wrappers: extend existing functions with remote calls ──\n';
const MANAGER_MARKER =
  '// ═══════════════════════════════════════════════════════════════════\n' +
  '// journalManager → Backend Sync Layer\n';
const MIGRATION_MARKER =
  '// ── One-time migration: apex_trades → backend ─────────────────────\n';
const MANUAL_IMPORT_MARKER =
  '// ── Manual, console-only cross-host Journal trade import ──────────────────────\n';
const BACKUP_MARKER =
  '// ══════════════════════════════════════════════════════════════\n' +
  '// BACKUP / RESTORE PANEL\n';

const TOP_LEVEL_OWNERS = [
  '_jAddTradeOrig',
  '_jUpdateTradeOrig',
  '_jDeleteTradeOrig',
  '_tradeForBackend',
];
const LEGACY_PATCHES = ['jAddTrade', 'jUpdateTrade', 'jDeleteTrade'];
const MANAGER_PATCHES = [
  'add',
  'update',
  'close',
  'closeLegs',
  'setExitSnapshot',
  'setAdjustmentSnapshot',
  'patchSnapshotTech',
  'remove',
  'removeByPortfolio',
];
const EXPECTED_FREE_IDENTIFIERS = [
  'Array',
  'Object',
  'String',
  '_resolveTradePortfolioId',
  'console',
  'jAddTrade',
  'jDeleteRemote',
  'jDeleteTrade',
  'jLoad',
  'jSaveRemote',
  'jUpdateRemote',
  'jUpdateTrade',
  'journalManager',
  'normalizeTradeOptionLegAliases',
];

const INDEX = require('./lib/portfolio-unrealized-pnl-undo.js').historicalShippedIndex(APP_LOADER.loadIndexHtml());
const MODULE = fs.readFileSync(path.join(ROOT, MODULE_REL), 'utf8');
const REMOTE_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/journal-remote-persistence.js'), 'utf8');
const MIGRATION_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/journal-migration.js'), 'utf8');
const MANUAL_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/journal-manual-import.js'), 'utf8');
const BASE = execFileSync('git', ['show', BASE_SHA + ':index.html'], {
  cwd: ROOT,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
});

const wrapperAt = BASE.indexOf(WRAPPER_MARKER);
const managerAt = BASE.indexOf(MANAGER_MARKER);
const migrationAt = BASE.indexOf(MIGRATION_MARKER);
const manualImportAt = BASE.indexOf(MANUAL_IMPORT_MARKER);
const backupAt = BASE.indexOf(BACKUP_MARKER);
const candidateEnd = migrationAt - 1; // Keep one separator LF with migration.
const CANDIDATE = BASE.slice(wrapperAt, candidateEnd);
const OUTSIDE_BASE = BASE.slice(0, wrapperAt) + BASE.slice(candidateEnd);

const APP_PARTS = APP_LOADER.loadOrderedScriptSources()
  .filter((part) => part.isAppJs && part.code != null)
  .map((part) => ({
    name: part.kind === 'inline' ? 'index.html:inline' : part.src,
    code: part.src === './js/services/journal-backend-write-through.js' ? '\n' : part.code,
  }));

let pass = 0;
function ok(value, message) {
  assert.ok(value, message);
  pass++;
}
function eq(actual, expected, message) {
  assert.deepStrictEqual(actual, expected, message);
  pass++;
}
function section(title) {
  console.log('\n' + title);
}
function sha256(source) {
  return crypto.createHash('sha256').update(source, 'utf8').digest('hex');
}
function countLiteral(source, needle) {
  let count = 0;
  let at = 0;
  while ((at = source.indexOf(needle, at)) >= 0) {
    count++;
    at += needle.length;
  }
  return count;
}
function lineAt(source, offset) {
  return source.slice(0, offset).split('\n').length;
}
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function identifierCountMasked(masked, name) {
  const re = new RegExp(
    '(?:^|[^A-Za-z0-9_$])' + escapeRegExp(name) + '(?![A-Za-z0-9_$])',
    'gm'
  );
  return (masked.match(re) || []).length;
}
function externalUsage(name) {
  return APP_PARTS.map((part) => ({
    where: part.name,
    refs: identifierCountMasked(maskLiterals(part.code), name),
  })).filter((entry) => entry.refs > 0);
}
function topLevelShape(source) {
  return scanTopLevelDeclarations(source).map((entry) => ({
    name: entry.name,
    form: entry.form,
    isAsync: entry.isAsync,
  }));
}
function legacyPatchNames(source) {
  const masked = maskLiterals(source);
  const names = [];
  const re = /^(jAddTrade|jUpdateTrade|jDeleteTrade)\s*=\s*function\s*\(/gm;
  let match;
  while ((match = re.exec(masked))) names.push(match[1]);
  return names;
}
function managerPatchNames(source) {
  const masked = maskLiterals(source);
  const names = [];
  const re = /^\s{2}jm\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*function\s*\(/gm;
  let match;
  while ((match = re.exec(masked))) names.push(match[1]);
  return names;
}
function directEffects(source) {
  const masked = maskLiterals(source);
  const patterns = {
    document: /\bdocument\s*\./g,
    fetch: /\bfetch\s*\(/g,
    ttCall: /\bttCall\s*\(/g,
    setTimeout: /\bsetTimeout\s*\(/g,
    setInterval: /\bsetInterval\s*\(/g,
    WebSocket: /\b(?:new\s+)?WebSocket\b/g,
    addEventListener: /\baddEventListener\s*\(/g,
    localStorage: /\blocalStorage\s*\./g,
  };
  return Object.fromEntries(Object.entries(patterns).map(([name, re]) => [
    name,
    (masked.match(re) || []).length,
  ]));
}

const JS_KEYWORDS = new Set([
  'var', 'let', 'const', 'function', 'return', 'if', 'else', 'for', 'while',
  'do', 'switch', 'case', 'break', 'continue', 'new', 'typeof', 'instanceof',
  'in', 'of', 'this', 'null', 'true', 'false', 'void', 'delete', 'throw',
  'try', 'catch', 'finally', 'default', 'yield', 'await', 'async', 'class',
  'extends', 'super', 'undefined',
]);

function freeIdentifiers(source) {
  const masked = maskLiterals(source);
  const declared = new Set();
  let match;

  const functionRe = /\bfunction\s*([A-Za-z0-9_$]*)\s*\(([^)]*)\)/g;
  while ((match = functionRe.exec(masked))) {
    if (match[1]) declared.add(match[1]);
    match[2].split(',').map((part) => part.trim()).filter(Boolean).forEach((param) => {
      declared.add(param.replace(/[^A-Za-z0-9_$].*$/, ''));
    });
  }
  const declarationRe = /\b(?:var|let|const)\s+([A-Za-z0-9_$]+)/g;
  while ((match = declarationRe.exec(masked))) declared.add(match[1]);
  const catchRe = /\bcatch\s*\(\s*([A-Za-z0-9_$]+)/g;
  while ((match = catchRe.exec(masked))) declared.add(match[1]);

  const free = new Set();
  const identifierRe = /([.]?)\b([A-Za-z_$][A-Za-z0-9_$]*)\b\s*(:?)/g;
  while ((match = identifierRe.exec(masked))) {
    if (match[1] === '.') continue;
    const name = match[2];
    if (JS_KEYWORDS.has(name) || declared.has(name)) continue;
    if (match[3] === ':' && /[{,]\s*$/.test(masked.slice(Math.max(0, match.index - 40), match.index))) continue;
    free.add(name);
  }
  return Array.from(free).sort();
}

function makeManager() {
  const methods = {
    add(trade) { return trade; },
    update() { return 'updated'; },
    close() { return 'closed'; },
    closeLegs() { return 'legs-closed'; },
    setExitSnapshot() { return 'exit-snapshot'; },
    setAdjustmentSnapshot() { return 'adjustment-snapshot'; },
    patchSnapshotTech(tradeId, snapshotKey, techData) { return techData !== 'skip'; },
    remove() { return 'removed'; },
    removeByPortfolio() { return 'portfolio-removed'; },
    getById(id) { return { id, ticker: 'SPY', portfolioId: 'P1' }; },
    getByPortfolio() { return [{ id: 'P1-A' }, { id: 'P1-B' }]; },
  };
  return methods;
}

function loadCandidate(source, omitted) {
  const legacy = {
    jAddTrade(trade) { return trade.id; },
    jUpdateTrade() { return 'legacy-updated'; },
    jDeleteTrade() { return 'legacy-deleted'; },
  };
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    jAddTrade: legacy.jAddTrade,
    jUpdateTrade: legacy.jUpdateTrade,
    jDeleteTrade: legacy.jDeleteTrade,
    jLoad() { return []; },
    journalManager: makeManager(),
  };
  if (omitted) delete sandbox[omitted];
  try {
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { filename: MODULE_REL });
    return { ok: true, error: null, sandbox, legacy };
  } catch (error) {
    return { ok: false, error: String(error && error.message || error), sandbox, legacy };
  }
}

function laterGlobalPatchCount(source) {
  const masked = maskLiterals(source);
  const re = /^(?:jAddTrade|jUpdateTrade|jDeleteTrade)\s*=\s*function\s*\(/gm;
  return (masked.match(re) || []).length;
}

function boundaryViolations(source, outsideSource) {
  const violations = [];
  const expectedShape = [
    { name: '_jAddTradeOrig', form: 'var', isAsync: false },
    { name: '_jUpdateTradeOrig', form: 'var', isAsync: false },
    { name: '_jDeleteTradeOrig', form: 'var', isAsync: false },
    { name: '_tradeForBackend', form: 'function', isAsync: false },
  ];
  if (JSON.stringify(topLevelShape(source)) !== JSON.stringify(expectedShape)) violations.push('manifest');
  if (JSON.stringify(legacyPatchNames(source)) !== JSON.stringify(LEGACY_PATCHES)) violations.push('legacy-patches');
  if (JSON.stringify(managerPatchNames(source)) !== JSON.stringify(MANAGER_PATCHES)) violations.push('manager-patches');
  if (Object.values(directEffects(source)).some((count) => count !== 0)) violations.push('foreign-direct-effect');
  if (!loadCandidate(source).ok) violations.push('load-contract');
  if (source.includes(MIGRATION_MARKER) || source.includes(MANUAL_IMPORT_MARKER)) violations.push('owner-overreach');
  if (laterGlobalPatchCount(outsideSource) !== 0) violations.push('later-global-patch');
  return violations;
}

function futureOrderViolations(html) {
  const violations = [];
  if (countLiteral(html, MODULE_TAG) !== 1) violations.push('tag-count');
  const coreAt = html.indexOf(CORE_TAG);
  const uiAt = html.indexOf(UI_TAG);
  const remoteAt = html.indexOf(REMOTE_TAG);
  const futureAt = html.indexOf(MODULE_TAG);
  const migrationAt = html.indexOf(MIGRATION_TAG);
  const manualAt = html.indexOf(MANUAL_TAG);
  const inlineAt = html.indexOf(INLINE_OPEN);
  if (!(coreAt >= 0 && coreAt < uiAt && uiAt < remoteAt && remoteAt < futureAt &&
        futureAt < migrationAt && migrationAt < manualAt && manualAt < inlineAt)) {
    violations.push('load-order');
  }
  const tag = APP_LOADER.parseScriptTags(html).find((entry) => entry.src === './js/services/journal-backend-write-through.js');
  if (!tag || /\b(?:async|defer)\b|\btype\s*=/i.test(tag.attrs)) violations.push('classic-tag');
  return violations;
}

console.log('JOURNAL BACKEND WRITE-THROUGH BOUNDARY CONTRACT');
console.log('base=' + BASE_SHA);

section('1. Pinned audit base and exact contiguous relocation identity');
eq(execFileSync('git', ['rev-parse', BASE_SHA + '^{commit}'], {
  cwd: ROOT, encoding: 'utf8',
}).trim(), BASE_SHA, 'merged #399 audit base resolves exactly');
eq(execFileSync('git', ['rev-parse', BASE_SHA + '^{tree}'], {
  cwd: ROOT, encoding: 'utf8',
}).trim(), BASE_TREE, 'merged #399 audit tree resolves exactly');
eq(BASE.length, U.BASE_CHARS, 'audit-base UTF-16 length matches undo pin');
eq(sha256(BASE), U.BASE_SHA256, 'audit-base SHA-256 matches undo pin');

section('2. Exact selected write-through boundary');
for (const marker of [WRAPPER_MARKER, MANAGER_MARKER, MIGRATION_MARKER, MANUAL_IMPORT_MARKER, BACKUP_MARKER]) {
  eq(countLiteral(BASE, marker), 1, 'audit-base boundary marker is unique: ' + marker.split('\n')[0]);
}
ok(wrapperAt < managerAt && managerAt < migrationAt && migrationAt < manualImportAt && manualImportAt < backupAt,
  'physical order is wrappers -> manager patches -> migration -> manual import -> backup UI');
eq(wrapperAt, 1932553, 'candidate starts at exact post-#398 offset');
eq(candidateEnd, 1940536, 'candidate ends at exact post-#398 offset');
eq(lineAt(BASE, wrapperAt), 34026, 'candidate starts on line 34026');
eq(lineAt(BASE, candidateEnd), 34221, 'candidate ends on line 34221');
eq(CANDIDATE.length, 7983, 'candidate has exact UTF-16 length');
eq(sha256(CANDIDATE), '6d2bc369ed33d45e9f4eb99ab85a597e59fba4f84c4642431f5a413206857d1d',
  'candidate byte identity is pinned');
ok(CANDIDATE.endsWith('})();\n'), 'candidate ends with the complete manager patch IIFE and one LF');
eq(BASE.slice(candidateEnd, migrationAt + MIGRATION_MARKER.length), '\n' + MIGRATION_MARKER,
  'one separator LF and the migration marker stay inline');
eq(MODULE.length, U.MODULE_CHARS, 'module length matches the audited slice');
eq(sha256(MODULE), U.MODULE_SHA256, 'module SHA-256 matches the audited slice');
eq(MODULE, CANDIDATE, 'module is byte-for-byte the complete audited slice');
eq(topLevelShape(CANDIDATE), [
  { name: '_jAddTradeOrig', form: 'var', isAsync: false },
  { name: '_jUpdateTradeOrig', form: 'var', isAsync: false },
  { name: '_jDeleteTradeOrig', form: 'var', isAsync: false },
  { name: '_tradeForBackend', form: 'function', isAsync: false },
], 'candidate owns exactly three legacy aliases and one payload normalizer');
eq(legacyPatchNames(CANDIDATE), LEGACY_PATCHES,
  'candidate owns the three legacy CRUD reassignments in physical order');
eq(managerPatchNames(CANDIDATE), MANAGER_PATCHES,
  'candidate owns exactly the nine terminal journalManager patches in physical order');
eq(freeIdentifiers(CANDIDATE), EXPECTED_FREE_IDENTIFIERS,
  'candidate dependency inventory is exact');
eq(directEffects(CANDIDATE), {
  document: 0,
  fetch: 0,
  ttCall: 0,
  setTimeout: 0,
  setInterval: 0,
  WebSocket: 0,
  addEventListener: 0,
  localStorage: 0,
}, 'bridge delegates transport and owns no DOM/timer/storage/listener/network primitive');
const candidateMasked = maskLiterals(CANDIDATE);
eq((candidateMasked.match(/\bjSaveRemote\s*\(/g) || []).length, 2, 'two save delegations are exact');
eq((candidateMasked.match(/\bjUpdateRemote\s*\(/g) || []).length, 2, 'two update delegations are exact');
eq((candidateMasked.match(/\bjDeleteRemote\s*\(/g) || []).length, 3, 'three delete delegations are exact');
eq((candidateMasked.match(/\.bind\s*\(/g) || []).length, 9, 'all nine original manager methods are bound before patching');
eq((candidateMasked.match(/\(function\s*\(\)\s*\{/g) || []).length, 1, 'one load-time manager patch IIFE is exact');

section('3. Intentional load-time effects and exact classic slot');
const load = loadCandidate(MODULE);
ok(load.ok, 'module loads with the exact Journal Core surface: ' + load.error);
eq(load.sandbox._jAddTradeOrig, load.legacy.jAddTrade, 'legacy add alias captures the original function');
eq(load.sandbox._jUpdateTradeOrig, load.legacy.jUpdateTrade, 'legacy update alias captures the original function');
eq(load.sandbox._jDeleteTradeOrig, load.legacy.jDeleteTrade, 'legacy delete alias captures the original function');
for (const required of ['jAddTrade', 'jUpdateTrade', 'jDeleteTrade', 'journalManager']) {
  ok(!loadCandidate(MODULE, required).ok, 'classic load fails closed when required Core symbol is absent: ' + required);
}
ok(loadCandidate(MODULE).ok,
  'Journal Remote delegates are call-time dependencies and need not be mocked for classic evaluation');

const baseWithoutCandidate = BASE.slice(0, wrapperAt) + BASE.slice(candidateEnd);
const expectedIndex = baseWithoutCandidate.replace(
  REMOTE_TAG + '\n<script>',
  REMOTE_TAG + '\n' + MODULE_TAG + '\n<script>'
);
const CANDLE_CHART_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/backend-candle-store-chart.js'), 'utf8');
const TRAFFIC_LIGHT_MODULE = fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-traffic-light.js'), 'utf8');
const EXPIRY_MANUAL_MODULE = fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-expiry-manual.js'), 'utf8');
const BACKEND_PORTFOLIOS_MODULE = fs.readFileSync(path.join(ROOT, 'js/portfolio/backend-portfolios.js'), 'utf8');
const PORTFOLIO_MODULE = fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-data-fetch.js'), 'utf8');
const TRADE_DETAIL_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/journal-trade-detail.js'), 'utf8');
const TRADE_FORMS_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/journal-trade-forms.js'), 'utf8');
const CLOSE_LEGS_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/journal-close-legs.js'), 'utf8');
const TT_RECONNECT_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/tt-reconnect.js'), 'utf8');
const APEX_POST_AUTH_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/apex-post-auth-init.js'), 'utf8');
const MCX_CHARTS_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/mcx-charts.js'), 'utf8');
const MCX_MACRO_CHECK_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/mcx-macro-check.js'), 'utf8');
const BACKUP_RESTORE_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/journal-backup-restore.js'), 'utf8');
// The seventh Journal owner is the newest layer: peel Backup/Restore before Manual Import.
// The MCX charts/lifecycle owner is the newest layer of all, sitting on top of
// the MCX macro-check owner, which sits on top of Backup/Restore: peel them
// NEWEST-FIRST, so each undo below still sees the exact document it was cut
// against. Every helper re-verifies what it hands back by length and SHA-256,
// so each hop is proved, not assumed.
// The Apex shared post-auth lifecycle owner is now the NEWEST layer of all,
// sitting on top of MCX charts: peel it first so the MCX charts undo below
// still sees the exact document it was cut against.
// The TT reconnect UI owner is now the NEWEST layer of all, sitting on top of
// Apex post-auth: peel it first so the Apex undo below still sees the exact
// document it was cut against.
// The Journal Close Legs owner is now the NEWEST layer of all, sitting on top of
// TT reconnect: peel it first so the TT reconnect undo below still sees the
// exact document it was cut against.
// The Journal trade-forms owner is now the NEWEST layer of all, sitting on
// top of Close Legs: peel it first so every undo below still sees the exact
// document it was cut against.
// The Journal trade-detail owner is now the NEWEST layer of all, sitting on
// top of trade forms: peel it first so every undo below still sees the exact
// document it was cut against.
// The Portfolio data-fetch owner is now the NEWEST layer: peel it first so
// every undo below still sees the document it was cut against.
// Manual expiry is now the NEWEST layer of all: peel it first, then backend
// portfolios, so every undo below still sees the exact document it was cut
// against.
// The portfolio alignment + row traffic light pair is now the NEWEST layer of
// all, sitting on top of manual expiry: peel it FIRST so every undo below
// still sees the exact document it was cut against.
// The backend-candle-store chart pair is now the NEWEST layer of all, sitting
// on top of the traffic light: peel it FIRST so every undo below still sees
// the exact document it was cut against.
// The rich async snapshot was cut AFTER the candle-store chart, so it is the
// newest layer of all: peel it FIRST, before the chart.
const RICH_SNAPSHOT_U = require('./lib/journal-rich-snapshot-undo.js');
// The portfolio backend-candle fetch was cut AFTER the rich async snapshot, so
// it is the newest layer of all: peel it FIRST, before the snapshot.
const BACKEND_CANDLES_U = require('./lib/portfolio-backend-candles-undo.js');
// The journal snapshot prefetch was cut AFTER the portfolio backend-candle
// fetch, so it is the newest layer of all: peel it FIRST.
// The portfolio DXLink greeks pair was cut AFTER the journal snapshot
// prefetch, so it is the newest layer of all: peel it FIRST.
// The strategy templates were cut AFTER the portfolio DXLink greeks pair, so
// they are the newest layer of all: peel them FIRST.
// The vega monitor ratios were cut AFTER the strategy templates, so they are
// the newest layer of all: peel them FIRST.
const PORTFOLIO_UNREALIZED_PNL_U = require('./lib/portfolio-unrealized-pnl-undo.js');
const SWING_CHART_CACHE_EVALUATE_U = require('./lib/swing-chart-cache-evaluate-undo.js');
const APEX_PARITY_BACKEND_FETCH_U = require('./lib/apex-parity-backend-fetch-undo.js');
const SWING_TREND_CONTEXT_U = require('./lib/swing-trend-context-undo.js');
const APEX_PARITY_COMPARE_U = require('./lib/apex-parity-compare-undo.js');
const AI_SCAN_CONTEXT_U = require('./lib/ai-scan-context-undo.js');
const OPTION_CHAIN_ERROR_HELPERS_U = require('./lib/option-chain-error-helpers-undo.js');
const PORTFOLIO_BETA_MISSING_REASON_U = require('./lib/portfolio-beta-missing-reason-undo.js');
const PORTFOLIO_BACKEND_SQUEEZE_EXTRACT_U = require('./lib/portfolio-backend-squeeze-extract-undo.js');
const PORTFOLIO_REGIME_BADGE_HTML_U = require('./lib/portfolio-regime-badge-html-undo.js');
const JOURNAL_EXPIRY_AUDIT_U = require('./lib/journal-expiry-audit-undo.js');
const PORTFOLIO_STALE_MARK_SQUEEZE_STATE_U = require('./lib/portfolio-stale-mark-squeeze-state-undo.js');
const SCANNER_DSS_1D_CHART_U = require('./lib/scanner-dss-1d-chart-undo.js');
const SCANNER_STOCK_SCORING_U = require('./lib/scanner-stock-scoring-undo.js');
const SWING_CHART_CACHE_HELPERS_U = require('./lib/swing-chart-cache-helpers-undo.js');
const SCANNER_DSS_CHART_LOAD_GUARD_U = require('./lib/scanner-dss-chart-load-guard-undo.js');
const OPTION_STREAMER_DIAGNOSTICS_U = require('./lib/option-streamer-diagnostics-undo.js');
const BACKEND_POSITIONS_ENRICHED_U = require('./lib/backend-positions-enriched-undo.js');
const RS_QUALITY_CHECK_U = require('./lib/rs-quality-check-undo.js');
const SCANNER_DXLINK_PRICES_U = require('./lib/scanner-dxlink-prices-undo.js');
const PORTFOLIO_MISSING_UNDERLYINGS_GATE_U = require('./lib/portfolio-missing-underlyings-gate-undo.js');
const PORTFOLIO_PRICE_FRESHNESS_U = require('./lib/portfolio-price-freshness-undo.js');
const PORTFOLIO_UNDERLYING_FALLBACK_PLAN_U = require('./lib/portfolio-underlying-fallback-plan-undo.js');
const PORTFOLIO_GREEKS_FRESHNESS_U = require('./lib/portfolio-greeks-freshness-undo.js');
const RS_SKIP_BREAKDOWN_HTML_U = require('./lib/rs-skip-breakdown-html-undo.js');
const PORTFOLIO_TECHNICAL_BATCH_FETCH_U = require('./lib/portfolio-technical-batch-fetch-undo.js');
const PORTFOLIO_SNAPSHOT_FALLBACK_U = require('./lib/portfolio-snapshot-fallback-undo.js');
const BACKEND_FULL_REFRESH_VALIDATION_U = require('./lib/backend-full-refresh-validation-undo.js');
const PORTFOLIO_LEG_QUANTITY_U = require('./lib/portfolio-leg-quantity-undo.js');
const APEX_STORAGE_RECOVERY_U = require('./lib/apex-storage-recovery-undo.js');
const PORTFOLIO_SPY_PRICE_U = require('./lib/portfolio-spy-price-undo.js');
const PORTFOLIO_TECHNICAL_PARITY_U = require('./lib/portfolio-technical-parity-undo.js');
const DXLINK_GREEKS_FETCH_U = require('./lib/dxlink-greeks-fetch-undo.js');
const JOURNAL_MAP_AUDIT_U = require('./lib/journal-map-audit-undo.js');
const PORTFOLIO_TECHNICAL_ALIGNMENT_DEBUG_U = require('./lib/portfolio-technical-alignment-debug-undo.js');
const PORTFOLIO_TECHNICAL_MERGE_U = require('./lib/portfolio-technical-merge-undo.js');
const BACKEND_POSITIONS_AGGREGATE_U = require('./lib/backend-positions-aggregate-undo.js');
const SWING_DIRECTION_U = require('./lib/swing-direction-undo.js');
const SWING_WEEKLY_CANDLES_U = require('./lib/swing-weekly-candles-undo.js');
const JOURNAL_SNAPSHOT_HELPERS_U = require('./lib/journal-snapshot-helpers-undo.js');
const CHART_INTERACTIONS_U = require('./lib/chart-interactions-undo.js');
const SCANNER_EARNINGS_U = require('./lib/scanner-earnings-throttle-undo.js');
const SCANNER_IVR_U = require('./lib/scanner-ivr-throttle-undo.js');
const VEGA_MONITOR_U = require('./lib/vega-monitor-undo.js');
const STRATEGY_TEMPLATES_U = require('./lib/strategy-templates-undo.js');
const DXLINK_GREEKS_U = require('./lib/portfolio-dxlink-greeks-undo.js');
// NEWEST FIRST. The chain below peels in the reverse of the cut order, so the
// newest layer comes off before any older one and peeling out of order throws
// rather than silently measuring the wrong document. WHICH layer is newest is
// not narrated here — the chain below IS that statement. The sentence this
// replaces named one, and stopped being true the next time a layer shipped.
const PRE_PORTFOLIO_UNREALIZED_PNL = PORTFOLIO_UNREALIZED_PNL_U.isApplied(INDEX)
  ? PORTFOLIO_UNREALIZED_PNL_U.undoPortfolioUnrealizedPnl(
      INDEX, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-unrealized-pnl.js'), 'utf8'))
  : INDEX;
const PRE_SWING_CHART_CACHE_EVALUATE = SWING_CHART_CACHE_EVALUATE_U.isApplied(PRE_PORTFOLIO_UNREALIZED_PNL)
  ? SWING_CHART_CACHE_EVALUATE_U.undoSwingChartCacheEvaluate(
      PRE_PORTFOLIO_UNREALIZED_PNL, fs.readFileSync(path.join(ROOT, 'js/services/swing-chart-cache-evaluate.js'), 'utf8'))
  : PRE_PORTFOLIO_UNREALIZED_PNL;
const PRE_APEX_PARITY_BACKEND_FETCH = APEX_PARITY_BACKEND_FETCH_U.isApplied(PRE_SWING_CHART_CACHE_EVALUATE)
  ? APEX_PARITY_BACKEND_FETCH_U.undoApexParityBackendFetch(
      PRE_SWING_CHART_CACHE_EVALUATE, fs.readFileSync(path.join(ROOT, 'js/services/apex-parity-backend-fetch.js'), 'utf8'))
  : PRE_SWING_CHART_CACHE_EVALUATE;
const PRE_SWING_TREND_CONTEXT = SWING_TREND_CONTEXT_U.isApplied(PRE_APEX_PARITY_BACKEND_FETCH)
  ? SWING_TREND_CONTEXT_U.undoSwingTrendContext(
      PRE_APEX_PARITY_BACKEND_FETCH, fs.readFileSync(path.join(ROOT, 'js/services/swing-trend-context.js'), 'utf8'))
  : PRE_APEX_PARITY_BACKEND_FETCH;
const PRE_APEX_PARITY_COMPARE = APEX_PARITY_COMPARE_U.isApplied(PRE_SWING_TREND_CONTEXT)
  ? APEX_PARITY_COMPARE_U.undoApexParityCompare(
      PRE_SWING_TREND_CONTEXT, fs.readFileSync(path.join(ROOT, 'js/services/apex-parity-compare.js'), 'utf8'))
  : PRE_SWING_TREND_CONTEXT;
const PRE_AI_SCAN_CONTEXT = AI_SCAN_CONTEXT_U.isApplied(PRE_APEX_PARITY_COMPARE)
  ? AI_SCAN_CONTEXT_U.undoAiScanContext(
      PRE_APEX_PARITY_COMPARE, fs.readFileSync(path.join(ROOT, 'js/services/ai-scan-context.js'), 'utf8'))
  : PRE_APEX_PARITY_COMPARE;
const PRE_OPTION_CHAIN_ERROR_HELPERS = OPTION_CHAIN_ERROR_HELPERS_U.isApplied(PRE_AI_SCAN_CONTEXT)
  ? OPTION_CHAIN_ERROR_HELPERS_U.undoOptionChainErrorHelpers(
      PRE_AI_SCAN_CONTEXT, fs.readFileSync(path.join(ROOT, 'js/services/option-chain-error-helpers.js'), 'utf8'))
  : PRE_AI_SCAN_CONTEXT;
const PRE_PORTFOLIO_BETA_MISSING_REASON = PORTFOLIO_BETA_MISSING_REASON_U.isApplied(PRE_OPTION_CHAIN_ERROR_HELPERS)
  ? PORTFOLIO_BETA_MISSING_REASON_U.undoPortfolioBetaMissingReason(
      PRE_OPTION_CHAIN_ERROR_HELPERS, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-beta-missing-reason.js'), 'utf8'))
  : PRE_OPTION_CHAIN_ERROR_HELPERS;
const PRE_PORTFOLIO_BACKEND_SQUEEZE_EXTRACT = PORTFOLIO_BACKEND_SQUEEZE_EXTRACT_U.isApplied(PRE_PORTFOLIO_BETA_MISSING_REASON)
  ? PORTFOLIO_BACKEND_SQUEEZE_EXTRACT_U.undoPortfolioBackendSqueezeExtract(
      PRE_PORTFOLIO_BETA_MISSING_REASON, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-backend-squeeze-extract.js'), 'utf8'))
  : PRE_PORTFOLIO_BETA_MISSING_REASON;
const PRE_PORTFOLIO_REGIME_BADGE_HTML = PORTFOLIO_REGIME_BADGE_HTML_U.isApplied(PRE_PORTFOLIO_BACKEND_SQUEEZE_EXTRACT)
  ? PORTFOLIO_REGIME_BADGE_HTML_U.undoPortfolioRegimeBadgeHtml(
      PRE_PORTFOLIO_BACKEND_SQUEEZE_EXTRACT, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-regime-badge-html.js'), 'utf8'))
  : PRE_PORTFOLIO_BACKEND_SQUEEZE_EXTRACT;
const PRE_JOURNAL_EXPIRY_AUDIT = JOURNAL_EXPIRY_AUDIT_U.isApplied(PRE_PORTFOLIO_REGIME_BADGE_HTML)
  ? JOURNAL_EXPIRY_AUDIT_U.undoJournalExpiryAudit(
      PRE_PORTFOLIO_REGIME_BADGE_HTML, fs.readFileSync(path.join(ROOT, 'js/services/journal-expiry-audit.js'), 'utf8'))
  : PRE_PORTFOLIO_REGIME_BADGE_HTML;
const PRE_PORTFOLIO_STALE_MARK_SQUEEZE_STATE = PORTFOLIO_STALE_MARK_SQUEEZE_STATE_U.isApplied(PRE_JOURNAL_EXPIRY_AUDIT)
  ? PORTFOLIO_STALE_MARK_SQUEEZE_STATE_U.undoPortfolioStaleMarkSqueezeState(
      PRE_JOURNAL_EXPIRY_AUDIT, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-stale-mark-squeeze-state.js'), 'utf8'))
  : PRE_JOURNAL_EXPIRY_AUDIT;
const PRE_SCANNER_DSS_1D_CHART = SCANNER_DSS_1D_CHART_U.isApplied(PRE_PORTFOLIO_STALE_MARK_SQUEEZE_STATE)
  ? SCANNER_DSS_1D_CHART_U.undoScannerDss1dChart(
      PRE_PORTFOLIO_STALE_MARK_SQUEEZE_STATE, fs.readFileSync(path.join(ROOT, 'js/ui/scanner-dss-1d-chart.js'), 'utf8'))
  : PRE_PORTFOLIO_STALE_MARK_SQUEEZE_STATE;
const PRE_SCANNER_STOCK_SCORING = SCANNER_STOCK_SCORING_U.isApplied(PRE_SCANNER_DSS_1D_CHART)
  ? SCANNER_STOCK_SCORING_U.undoScannerStockScoring(
      PRE_SCANNER_DSS_1D_CHART, fs.readFileSync(path.join(ROOT, 'js/services/scanner-stock-scoring.js'), 'utf8'))
  : PRE_SCANNER_DSS_1D_CHART;
const PRE_SWING_CHART_CACHE_HELPERS = SWING_CHART_CACHE_HELPERS_U.isApplied(PRE_SCANNER_STOCK_SCORING)
  ? SWING_CHART_CACHE_HELPERS_U.undoSwingChartCacheHelpers(
      PRE_SCANNER_STOCK_SCORING, fs.readFileSync(path.join(ROOT, 'js/services/swing-chart-cache-helpers.js'), 'utf8'))
  : PRE_SCANNER_STOCK_SCORING;
const PRE_SCANNER_DSS_CHART_LOAD_GUARD = SCANNER_DSS_CHART_LOAD_GUARD_U.isApplied(PRE_SWING_CHART_CACHE_HELPERS)
  ? SCANNER_DSS_CHART_LOAD_GUARD_U.undoScannerDssChartLoadGuard(
      PRE_SWING_CHART_CACHE_HELPERS, fs.readFileSync(path.join(ROOT, 'js/services/scanner-dss-chart-load-guard.js'), 'utf8'))
  : PRE_SWING_CHART_CACHE_HELPERS;
const PRE_OPTION_STREAMER_DIAGNOSTICS = OPTION_STREAMER_DIAGNOSTICS_U.isApplied(PRE_SCANNER_DSS_CHART_LOAD_GUARD)
  ? OPTION_STREAMER_DIAGNOSTICS_U.undoOptionStreamerDiagnostics(
      PRE_SCANNER_DSS_CHART_LOAD_GUARD, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-option-streamer-diagnostics.js'), 'utf8'))
  : PRE_SCANNER_DSS_CHART_LOAD_GUARD;
const PRE_BACKEND_POSITIONS_ENRICHED = BACKEND_POSITIONS_ENRICHED_U.isApplied(PRE_OPTION_STREAMER_DIAGNOSTICS)
  ? BACKEND_POSITIONS_ENRICHED_U.undoBackendPositionsEnriched(
      PRE_OPTION_STREAMER_DIAGNOSTICS, fs.readFileSync(path.join(ROOT, 'js/portfolio/backend-positions-enriched.js'), 'utf8'))
  : PRE_OPTION_STREAMER_DIAGNOSTICS;
const PRE_RS_QUALITY_CHECK = RS_QUALITY_CHECK_U.isApplied(PRE_BACKEND_POSITIONS_ENRICHED)
  ? RS_QUALITY_CHECK_U.undoRsQualityCheck(
      PRE_BACKEND_POSITIONS_ENRICHED, fs.readFileSync(path.join(ROOT, 'js/services/rs-quality-check.js'), 'utf8'))
  : PRE_BACKEND_POSITIONS_ENRICHED;
const PRE_SCANNER_DXLINK_PRICES = SCANNER_DXLINK_PRICES_U.isApplied(PRE_RS_QUALITY_CHECK)
  ? SCANNER_DXLINK_PRICES_U.undoScannerDxlinkPrices(
      PRE_RS_QUALITY_CHECK, fs.readFileSync(path.join(ROOT, 'js/services/scanner-dxlink-prices.js'), 'utf8'))
  : PRE_RS_QUALITY_CHECK;
const PRE_PORTFOLIO_MISSING_UNDERLYINGS_GATE = PORTFOLIO_MISSING_UNDERLYINGS_GATE_U.isApplied(PRE_SCANNER_DXLINK_PRICES)
  ? PORTFOLIO_MISSING_UNDERLYINGS_GATE_U.undoPortfolioMissingUnderlyingsGate(
      PRE_SCANNER_DXLINK_PRICES, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-missing-underlyings-gate.js'), 'utf8'))
  : PRE_SCANNER_DXLINK_PRICES;
const PRE_PORTFOLIO_PRICE_FRESHNESS = PORTFOLIO_PRICE_FRESHNESS_U.isApplied(PRE_PORTFOLIO_MISSING_UNDERLYINGS_GATE)
  ? PORTFOLIO_PRICE_FRESHNESS_U.undoPortfolioPriceFreshness(
      PRE_PORTFOLIO_MISSING_UNDERLYINGS_GATE, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-price-freshness.js'), 'utf8'))
  : PRE_PORTFOLIO_MISSING_UNDERLYINGS_GATE;
const PRE_PORTFOLIO_UNDERLYING_FALLBACK_PLAN = PORTFOLIO_UNDERLYING_FALLBACK_PLAN_U.isApplied(PRE_PORTFOLIO_PRICE_FRESHNESS)
  ? PORTFOLIO_UNDERLYING_FALLBACK_PLAN_U.undoPortfolioUnderlyingFallbackPlan(
      PRE_PORTFOLIO_PRICE_FRESHNESS, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-underlying-fallback-plan.js'), 'utf8'))
  : PRE_PORTFOLIO_PRICE_FRESHNESS;
const PRE_PORTFOLIO_GREEKS_FRESHNESS = PORTFOLIO_GREEKS_FRESHNESS_U.isApplied(PRE_PORTFOLIO_UNDERLYING_FALLBACK_PLAN)
  ? PORTFOLIO_GREEKS_FRESHNESS_U.undoPortfolioGreeksFreshness(
      PRE_PORTFOLIO_UNDERLYING_FALLBACK_PLAN, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-greeks-freshness.js'), 'utf8'))
  : PRE_PORTFOLIO_UNDERLYING_FALLBACK_PLAN;
const PRE_RS_SKIP_BREAKDOWN_HTML = RS_SKIP_BREAKDOWN_HTML_U.isApplied(PRE_PORTFOLIO_GREEKS_FRESHNESS)
  ? RS_SKIP_BREAKDOWN_HTML_U.undoRsSkipBreakdownHtml(
      PRE_PORTFOLIO_GREEKS_FRESHNESS, fs.readFileSync(path.join(ROOT, 'js/ui/rs-skip-breakdown-html.js'), 'utf8'))
  : PRE_PORTFOLIO_GREEKS_FRESHNESS;
const PRE_PORTFOLIO_TECHNICAL_BATCH_FETCH = PORTFOLIO_TECHNICAL_BATCH_FETCH_U.isApplied(PRE_RS_SKIP_BREAKDOWN_HTML)
  ? PORTFOLIO_TECHNICAL_BATCH_FETCH_U.undoPortfolioTechnicalBatchFetch(
      PRE_RS_SKIP_BREAKDOWN_HTML, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-technical-batch-fetch.js'), 'utf8'))
  : PRE_RS_SKIP_BREAKDOWN_HTML;
const PRE_PORTFOLIO_SNAPSHOT_FALLBACK = PORTFOLIO_SNAPSHOT_FALLBACK_U.isApplied(PRE_PORTFOLIO_TECHNICAL_BATCH_FETCH)
  ? PORTFOLIO_SNAPSHOT_FALLBACK_U.undoPortfolioSnapshotFallback(
      PRE_PORTFOLIO_TECHNICAL_BATCH_FETCH, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-snapshot-fallback.js'), 'utf8'))
  : PRE_PORTFOLIO_TECHNICAL_BATCH_FETCH;
const PRE_BACKEND_FULL_REFRESH_VALIDATION = BACKEND_FULL_REFRESH_VALIDATION_U.isApplied(PRE_PORTFOLIO_SNAPSHOT_FALLBACK)
  ? BACKEND_FULL_REFRESH_VALIDATION_U.undoBackendFullRefreshValidation(
      PRE_PORTFOLIO_SNAPSHOT_FALLBACK, fs.readFileSync(path.join(ROOT, 'js/portfolio/backend-full-refresh-validation.js'), 'utf8'))
  : PRE_PORTFOLIO_SNAPSHOT_FALLBACK;
const PRE_PORTFOLIO_LEG_QUANTITY = PORTFOLIO_LEG_QUANTITY_U.isApplied(PRE_BACKEND_FULL_REFRESH_VALIDATION)
  ? PORTFOLIO_LEG_QUANTITY_U.undoPortfolioLegQuantity(
      PRE_BACKEND_FULL_REFRESH_VALIDATION, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-leg-quantity.js'), 'utf8'))
  : PRE_BACKEND_FULL_REFRESH_VALIDATION;
const PRE_APEX_STORAGE_RECOVERY = APEX_STORAGE_RECOVERY_U.isApplied(PRE_PORTFOLIO_LEG_QUANTITY)
  ? APEX_STORAGE_RECOVERY_U.undoApexStorageRecovery(
      PRE_PORTFOLIO_LEG_QUANTITY, fs.readFileSync(path.join(ROOT, 'js/services/apex-storage-recovery.js'), 'utf8'))
  : PRE_PORTFOLIO_LEG_QUANTITY;
const PRE_PORTFOLIO_SPY_PRICE = PORTFOLIO_SPY_PRICE_U.isApplied(PRE_APEX_STORAGE_RECOVERY)
  ? PORTFOLIO_SPY_PRICE_U.undoPortfolioSpyPrice(
      PRE_APEX_STORAGE_RECOVERY, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-spy-price.js'), 'utf8'))
  : PRE_APEX_STORAGE_RECOVERY;
const PRE_PORTFOLIO_TECHNICAL_PARITY = PORTFOLIO_TECHNICAL_PARITY_U.isApplied(PRE_PORTFOLIO_SPY_PRICE)
  ? PORTFOLIO_TECHNICAL_PARITY_U.undoPortfolioTechnicalParity(
      PRE_PORTFOLIO_SPY_PRICE, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-technical-parity.js'), 'utf8'))
  : PRE_PORTFOLIO_SPY_PRICE;
const PRE_DXLINK_GREEKS_FETCH = DXLINK_GREEKS_FETCH_U.isApplied(PRE_PORTFOLIO_TECHNICAL_PARITY)
  ? DXLINK_GREEKS_FETCH_U.undoDxlinkGreeksFetch(
      PRE_PORTFOLIO_TECHNICAL_PARITY, fs.readFileSync(path.join(ROOT, 'js/services/dxlink-greeks-fetch.js'), 'utf8'))
  : PRE_PORTFOLIO_TECHNICAL_PARITY;
const PRE_JOURNAL_MAP_AUDIT = JOURNAL_MAP_AUDIT_U.isApplied(PRE_DXLINK_GREEKS_FETCH)
  ? JOURNAL_MAP_AUDIT_U.undoJournalMapAudit(
      PRE_DXLINK_GREEKS_FETCH, fs.readFileSync(path.join(ROOT, 'js/services/journal-map-audit.js'), 'utf8'))
  : PRE_DXLINK_GREEKS_FETCH;
const PRE_PORTFOLIO_TECHNICAL_ALIGNMENT_DEBUG = PORTFOLIO_TECHNICAL_ALIGNMENT_DEBUG_U.isApplied(PRE_JOURNAL_MAP_AUDIT)
  ? PORTFOLIO_TECHNICAL_ALIGNMENT_DEBUG_U.undoPortfolioTechnicalAlignmentDebug(
      PRE_JOURNAL_MAP_AUDIT, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-technical-alignment-debug.js'), 'utf8'))
  : PRE_JOURNAL_MAP_AUDIT;
const PRE_PORTFOLIO_TECHNICAL_MERGE = PORTFOLIO_TECHNICAL_MERGE_U.isApplied(PRE_PORTFOLIO_TECHNICAL_ALIGNMENT_DEBUG)
  ? PORTFOLIO_TECHNICAL_MERGE_U.undoPortfolioTechnicalMerge(
      PRE_PORTFOLIO_TECHNICAL_ALIGNMENT_DEBUG,
      fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-technical-merge.js'), 'utf8'))
  : PRE_PORTFOLIO_TECHNICAL_ALIGNMENT_DEBUG;
const PRE_BACKEND_POSITIONS_AGGREGATE = BACKEND_POSITIONS_AGGREGATE_U.isApplied(PRE_PORTFOLIO_TECHNICAL_MERGE)
  ? BACKEND_POSITIONS_AGGREGATE_U.undoBackendPositionsAggregate(
      PRE_PORTFOLIO_TECHNICAL_MERGE,
      fs.readFileSync(path.join(ROOT, 'js/portfolio/backend-positions-aggregate.js'), 'utf8'))
  : PRE_PORTFOLIO_TECHNICAL_MERGE;
const PRE_SWING_DIRECTION = SWING_DIRECTION_U.isApplied(PRE_BACKEND_POSITIONS_AGGREGATE)
  ? SWING_DIRECTION_U.undoSwingDirection(
      PRE_BACKEND_POSITIONS_AGGREGATE,
      fs.readFileSync(path.join(ROOT, 'js/services/swing-direction.js'), 'utf8'))
  : PRE_BACKEND_POSITIONS_AGGREGATE;
const PRE_SWING_WEEKLY_CANDLES = SWING_WEEKLY_CANDLES_U.isApplied(PRE_SWING_DIRECTION)
  ? SWING_WEEKLY_CANDLES_U.undoSwingWeeklyCandles(
      PRE_SWING_DIRECTION, fs.readFileSync(path.join(ROOT, 'js/services/swing-weekly-candles.js'), 'utf8'))
  : PRE_SWING_DIRECTION;
const PRE_JOURNAL_SNAPSHOT_HELPERS = JOURNAL_SNAPSHOT_HELPERS_U.isApplied(PRE_SWING_WEEKLY_CANDLES)
  ? JOURNAL_SNAPSHOT_HELPERS_U.undoJournalSnapshotHelpers(
      PRE_SWING_WEEKLY_CANDLES, fs.readFileSync(path.join(ROOT, 'js/services/journal-snapshot-helpers.js'), 'utf8'))
  : PRE_SWING_WEEKLY_CANDLES;
const PRE_CHART_INTERACTIONS = CHART_INTERACTIONS_U.isApplied(PRE_JOURNAL_SNAPSHOT_HELPERS)
  ? CHART_INTERACTIONS_U.undoChartInteractions(
      PRE_JOURNAL_SNAPSHOT_HELPERS, fs.readFileSync(path.join(ROOT, 'js/ui/chart-interactions.js'), 'utf8'))
  : PRE_JOURNAL_SNAPSHOT_HELPERS;
const PRE_SCANNER_EARNINGS = SCANNER_EARNINGS_U.isApplied(PRE_CHART_INTERACTIONS)
  ? SCANNER_EARNINGS_U.undoScannerEarningsThrottle(
      PRE_CHART_INTERACTIONS, fs.readFileSync(path.join(ROOT, 'js/services/scanner-earnings-throttle.js'), 'utf8'))
  : PRE_CHART_INTERACTIONS;
const PRE_SCANNER_IVR = SCANNER_IVR_U.isApplied(PRE_SCANNER_EARNINGS)
  ? SCANNER_IVR_U.undoScannerIvrThrottle(
      PRE_SCANNER_EARNINGS, fs.readFileSync(path.join(ROOT, 'js/services/scanner-ivr-throttle.js'), 'utf8'))
  : PRE_SCANNER_EARNINGS;
const PRE_VEGA_MONITOR = VEGA_MONITOR_U.isApplied(PRE_SCANNER_IVR)
  ? VEGA_MONITOR_U.undoVegaMonitor(
      PRE_SCANNER_IVR, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-vega-monitor.js'), 'utf8'))
  : PRE_SCANNER_IVR;
const PRE_STRATEGY_TEMPLATES = STRATEGY_TEMPLATES_U.isApplied(PRE_VEGA_MONITOR)
  ? STRATEGY_TEMPLATES_U.undoStrategyTemplates(
      PRE_VEGA_MONITOR, fs.readFileSync(path.join(ROOT, 'js/config/strategy-templates.js'), 'utf8'))
  : PRE_VEGA_MONITOR;
const PRE_DXLINK_GREEKS = DXLINK_GREEKS_U.isApplied(PRE_STRATEGY_TEMPLATES)
  ? DXLINK_GREEKS_U.undoPortfolioDxlinkGreeks(
      PRE_STRATEGY_TEMPLATES, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-dxlink-greeks.js'), 'utf8'))
  : PRE_STRATEGY_TEMPLATES;
const SNAPSHOT_PREFETCH_U = require('./lib/journal-snapshot-prefetch-undo.js');
const PRE_SNAPSHOT_PREFETCH = SNAPSHOT_PREFETCH_U.isApplied(PRE_DXLINK_GREEKS)
  ? SNAPSHOT_PREFETCH_U.undoJournalSnapshotPrefetch(
      PRE_DXLINK_GREEKS, fs.readFileSync(path.join(ROOT, 'js/services/journal-snapshot-prefetch.js'), 'utf8'))
  : PRE_DXLINK_GREEKS;
const PRE_BACKEND_CANDLES = BACKEND_CANDLES_U.isApplied(PRE_SNAPSHOT_PREFETCH)
  ? BACKEND_CANDLES_U.undoPortfolioBackendCandles(
      PRE_SNAPSHOT_PREFETCH, fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-backend-candles.js'), 'utf8'))
  : PRE_SNAPSHOT_PREFETCH;
const PRE_RICH_SNAPSHOT = RICH_SNAPSHOT_U.isApplied(PRE_BACKEND_CANDLES)
  ? RICH_SNAPSHOT_U.undoJournalRichSnapshot(
      PRE_BACKEND_CANDLES, fs.readFileSync(path.join(ROOT, 'js/services/journal-rich-snapshot.js'), 'utf8'))
  : PRE_BACKEND_CANDLES;
const preCandleChart = CANDLE_CHART_U.undoBackendCandleStoreChart(PRE_RICH_SNAPSHOT, CANDLE_CHART_MODULE);
const preTrafficLight = TRAFFIC_LIGHT_U.undoPortfolioTrafficLight(preCandleChart, TRAFFIC_LIGHT_MODULE);
const preExpiryManual = EXPIRY_MANUAL_U.undoPortfolioExpiryManual(preTrafficLight, EXPIRY_MANUAL_MODULE);
const preBackendPortfolios = BACKEND_PORTFOLIOS_U.undoBackendPortfolios(preExpiryManual, BACKEND_PORTFOLIOS_MODULE);
const prePortfolio = PORTFOLIO_U.undoPortfolioDataFetch(preBackendPortfolios, PORTFOLIO_MODULE);
const preTradeDetail = TRADE_DETAIL_U.undoJournalTradeDetail(prePortfolio, TRADE_DETAIL_MODULE);
const preTradeForms = TRADE_FORMS_U.undoJournalTradeForms(preTradeDetail, TRADE_FORMS_MODULE);
const preCloseLegs = CLOSE_LEGS_U.undoJournalCloseLegs(preTradeForms, CLOSE_LEGS_MODULE);
const preTtReconnect = TT_RECONNECT_U.undoTtReconnect(preCloseLegs, TT_RECONNECT_MODULE);
eq(preCloseLegs.length, CLOSE_LEGS_U.BASE_CHARS,
  'peeling the Journal Close Legs layer reaches the pinned post-#412 index length');
eq(sha256(preCloseLegs), CLOSE_LEGS_U.BASE_SHA256,
  'peeling the Journal Close Legs layer reaches the pinned post-#412 index hash');
ok(CLOSE_LEGS_U.isApplied(INDEX),
  'the shipped index really does carry the Journal Close Legs layer being peeled');
ok(!CLOSE_LEGS_U.isApplied(preCloseLegs),
  'the peeled document no longer carries the Journal Close Legs tag');
const preApexPostAuth = APEX_POST_AUTH_U.undoApexPostAuthInit(preTtReconnect, APEX_POST_AUTH_MODULE);
eq(preTtReconnect.length, TT_RECONNECT_U.BASE_CHARS,
  'peeling the TT reconnect layer reaches the pinned post-#410 index length');
eq(sha256(preTtReconnect), TT_RECONNECT_U.BASE_SHA256,
  'peeling the TT reconnect layer reaches the pinned post-#410 index hash');
ok(TT_RECONNECT_U.isApplied(preCloseLegs),
  'the post-#412 document really does carry the TT reconnect layer being peeled');
ok(!TT_RECONNECT_U.isApplied(preTtReconnect),
  'the peeled document no longer carries the TT reconnect tag');
eq(preApexPostAuth.length, APEX_POST_AUTH_U.BASE_CHARS,
  'peeling the Apex post-auth layer reaches the pinned post-#409 index length');
eq(sha256(preApexPostAuth), APEX_POST_AUTH_U.BASE_SHA256,
  'peeling the Apex post-auth layer reaches the pinned post-#409 index hash');
ok(APEX_POST_AUTH_U.isApplied(preTtReconnect),
  'the post-#410 document really does carry the Apex post-auth layer being peeled');
ok(!APEX_POST_AUTH_U.isApplied(preApexPostAuth),
  'the peeled document no longer carries the Apex post-auth tag');
const preMcxCharts = MCX_CHARTS_U.undoMcxCharts(preApexPostAuth, MCX_CHARTS_MODULE);
const preMcxMacroCheck = MCX_MACRO_CHECK_U.undoMcxMacroCheck(preMcxCharts, MCX_MACRO_CHECK_MODULE);
eq(preMcxCharts.length, MCX_CHARTS_U.BASE_CHARS,
  'peeling the MCX charts layer reaches the pinned post-#406 index length');
eq(sha256(preMcxCharts), MCX_CHARTS_U.BASE_SHA256,
  'peeling the MCX charts layer reaches the pinned post-#406 index hash');
ok(MCX_CHARTS_U.isApplied(preApexPostAuth),
  'the post-#409 document really does carry the MCX charts layer being peeled');
ok(!MCX_CHARTS_U.isApplied(preMcxCharts),
  'the peeled document no longer carries the MCX charts tag');
const preBackupRestore = BACKUP_RESTORE_U.undoJournalBackupRestore(preMcxMacroCheck, BACKUP_RESTORE_MODULE);
eq(preMcxMacroCheck.length, MCX_MACRO_CHECK_U.BASE_CHARS,
  'peeling the MCX macro-check layer reaches the pinned post-#405 index length');
eq(sha256(preMcxMacroCheck), MCX_MACRO_CHECK_U.BASE_SHA256,
  'peeling the MCX macro-check layer reaches the pinned post-#405 index hash');
ok(MCX_MACRO_CHECK_U.isApplied(preMcxCharts),
  'the charts-peeled index really does carry the MCX macro-check layer being peeled');
ok(!MCX_MACRO_CHECK_U.isApplied(preMcxMacroCheck),
  'the peeled document no longer carries the MCX macro-check tag');

const preManualIndex = MANUAL_U.undoJournalManualImport(preBackupRestore, MANUAL_MODULE);
const preMigrationIndex = MIGRATION_U.undoJournalMigration(preManualIndex, MIGRATION_MODULE);
eq(preMigrationIndex, expectedIndex,
  'undoing the later Migration extraction yields exactly audit base minus slice plus one Write-through tag');
eq(INDEX.length, PORTFOLIO_UNREALIZED_PNL_U.EXTRACTED_CHARS, 'the live shipped index UTF-16 length is the newest layer’s extracted value');
eq(sha256(INDEX), PORTFOLIO_UNREALIZED_PNL_U.EXTRACTED_SHA256,
  'the live shipped index SHA-256 is the newest layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_PORTFOLIO_UNREALIZED_PNL.length, SWING_CHART_CACHE_EVALUATE_U.EXTRACTED_CHARS,
  'peeling the newest layer reaches the swing chart cache evaluate layer’s extracted length');
eq(sha256(PRE_PORTFOLIO_UNREALIZED_PNL), SWING_CHART_CACHE_EVALUATE_U.EXTRACTED_SHA256,
  'peeling the newest layer reaches the swing chart cache evaluate layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_SWING_CHART_CACHE_EVALUATE.length, APEX_PARITY_BACKEND_FETCH_U.EXTRACTED_CHARS,
  'peeling the swing chart cache evaluate layer reaches the apex parity backend fetch layer’s extracted length');
eq(sha256(PRE_SWING_CHART_CACHE_EVALUATE), APEX_PARITY_BACKEND_FETCH_U.EXTRACTED_SHA256,
  'peeling the swing chart cache evaluate layer reaches the apex parity backend fetch layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_APEX_PARITY_BACKEND_FETCH.length, SWING_TREND_CONTEXT_U.EXTRACTED_CHARS,
  'peeling the apex parity backend fetch layer reaches the swing trend context layer’s extracted length');
eq(sha256(PRE_APEX_PARITY_BACKEND_FETCH), SWING_TREND_CONTEXT_U.EXTRACTED_SHA256,
  'peeling the apex parity backend fetch layer reaches the swing trend context layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_SWING_TREND_CONTEXT.length, APEX_PARITY_COMPARE_U.EXTRACTED_CHARS,
  'peeling the swing trend context layer reaches the apex parity compare layer’s extracted length');
eq(sha256(PRE_SWING_TREND_CONTEXT), APEX_PARITY_COMPARE_U.EXTRACTED_SHA256,
  'peeling the swing trend context layer reaches the apex parity compare layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_APEX_PARITY_COMPARE.length, AI_SCAN_CONTEXT_U.EXTRACTED_CHARS,
  'peeling the apex parity compare layer reaches the AI scan context layer’s extracted length');
eq(sha256(PRE_APEX_PARITY_COMPARE), AI_SCAN_CONTEXT_U.EXTRACTED_SHA256,
  'peeling the apex parity compare layer reaches the AI scan context layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_AI_SCAN_CONTEXT.length, OPTION_CHAIN_ERROR_HELPERS_U.EXTRACTED_CHARS,
  'peeling the AI scan context layer reaches the option-chain error helpers layer’s extracted length');
eq(sha256(PRE_AI_SCAN_CONTEXT), OPTION_CHAIN_ERROR_HELPERS_U.EXTRACTED_SHA256,
  'peeling the AI scan context layer reaches the option-chain error helpers layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_OPTION_CHAIN_ERROR_HELPERS.length, PORTFOLIO_BETA_MISSING_REASON_U.EXTRACTED_CHARS,
  'peeling the option-chain error helpers layer reaches the beta missing-reason layer’s extracted length');
eq(sha256(PRE_OPTION_CHAIN_ERROR_HELPERS), PORTFOLIO_BETA_MISSING_REASON_U.EXTRACTED_SHA256,
  'peeling the option-chain error helpers layer reaches the beta missing-reason layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_PORTFOLIO_BETA_MISSING_REASON.length, PORTFOLIO_BACKEND_SQUEEZE_EXTRACT_U.EXTRACTED_CHARS,
  'peeling the beta missing-reason layer reaches the backend squeeze extract layer’s extracted length');
eq(sha256(PRE_PORTFOLIO_BETA_MISSING_REASON), PORTFOLIO_BACKEND_SQUEEZE_EXTRACT_U.EXTRACTED_SHA256,
  'peeling the beta missing-reason layer reaches the backend squeeze extract layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_PORTFOLIO_BACKEND_SQUEEZE_EXTRACT.length, PORTFOLIO_REGIME_BADGE_HTML_U.EXTRACTED_CHARS,
  'peeling the backend squeeze extract layer reaches the portfolio regime badge HTML layer’s extracted length');
eq(sha256(PRE_PORTFOLIO_BACKEND_SQUEEZE_EXTRACT), PORTFOLIO_REGIME_BADGE_HTML_U.EXTRACTED_SHA256,
  'peeling the backend squeeze extract layer reaches the portfolio regime badge HTML layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_PORTFOLIO_REGIME_BADGE_HTML.length, JOURNAL_EXPIRY_AUDIT_U.EXTRACTED_CHARS,
  'peeling the portfolio regime badge HTML layer reaches the journal expiry audit layer’s extracted length');
eq(sha256(PRE_PORTFOLIO_REGIME_BADGE_HTML), JOURNAL_EXPIRY_AUDIT_U.EXTRACTED_SHA256,
  'peeling the portfolio regime badge HTML layer reaches the journal expiry audit layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_JOURNAL_EXPIRY_AUDIT.length, PORTFOLIO_STALE_MARK_SQUEEZE_STATE_U.EXTRACTED_CHARS,
  'peeling the journal expiry audit layer reaches the portfolio stale mark and squeeze state layer’s extracted length');
eq(sha256(PRE_JOURNAL_EXPIRY_AUDIT), PORTFOLIO_STALE_MARK_SQUEEZE_STATE_U.EXTRACTED_SHA256,
  'peeling the journal expiry audit layer reaches the portfolio stale mark and squeeze state layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_PORTFOLIO_STALE_MARK_SQUEEZE_STATE.length, SCANNER_DSS_1D_CHART_U.EXTRACTED_CHARS,
  'peeling the portfolio stale mark and squeeze state layer reaches the scanner DSS 1D chart layer’s extracted length');
eq(sha256(PRE_PORTFOLIO_STALE_MARK_SQUEEZE_STATE), SCANNER_DSS_1D_CHART_U.EXTRACTED_SHA256,
  'peeling the portfolio stale mark and squeeze state layer reaches the scanner DSS 1D chart layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_SCANNER_DSS_1D_CHART.length, SCANNER_STOCK_SCORING_U.EXTRACTED_CHARS,
  'peeling the scanner DSS 1D chart layer reaches the scanner stock scoring layer’s extracted length');
eq(sha256(PRE_SCANNER_DSS_1D_CHART), SCANNER_STOCK_SCORING_U.EXTRACTED_SHA256,
  'peeling the scanner DSS 1D chart layer reaches the scanner stock scoring layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_SCANNER_STOCK_SCORING.length, SWING_CHART_CACHE_HELPERS_U.EXTRACTED_CHARS,
  'peeling the scanner stock scoring layer reaches the swing chart cache helpers layer’s extracted length');
eq(sha256(PRE_SCANNER_STOCK_SCORING), SWING_CHART_CACHE_HELPERS_U.EXTRACTED_SHA256,
  'peeling the scanner stock scoring layer reaches the swing chart cache helpers layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_SWING_CHART_CACHE_HELPERS.length, SCANNER_DSS_CHART_LOAD_GUARD_U.EXTRACTED_CHARS,
  'peeling the swing chart cache helpers layer reaches the DSS chart load guard layer’s extracted length');
eq(sha256(PRE_SWING_CHART_CACHE_HELPERS), SCANNER_DSS_CHART_LOAD_GUARD_U.EXTRACTED_SHA256,
  'peeling the swing chart cache helpers layer reaches the DSS chart load guard layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_SCANNER_DSS_CHART_LOAD_GUARD.length, OPTION_STREAMER_DIAGNOSTICS_U.EXTRACTED_CHARS,
  'peeling the DSS chart load guard layer reaches the option streamer diagnostics layer’s extracted length');
eq(sha256(PRE_SCANNER_DSS_CHART_LOAD_GUARD), OPTION_STREAMER_DIAGNOSTICS_U.EXTRACTED_SHA256,
  'peeling the DSS chart load guard layer reaches the option streamer diagnostics layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_OPTION_STREAMER_DIAGNOSTICS.length, BACKEND_POSITIONS_ENRICHED_U.EXTRACTED_CHARS,
  'peeling the option streamer diagnostics layer reaches the backend positions enriched layer’s extracted length');
eq(sha256(PRE_OPTION_STREAMER_DIAGNOSTICS), BACKEND_POSITIONS_ENRICHED_U.EXTRACTED_SHA256,
  'peeling the option streamer diagnostics layer reaches the backend positions enriched layer’s extracted digest');
// Re-terminated with the chain: the pins above moved up to the newest layer, so the
// layer they used to name is asserted here on the peeled state rather than dropped.
eq(PRE_BACKEND_POSITIONS_ENRICHED.length, RS_QUALITY_CHECK_U.EXTRACTED_CHARS,
  'peeling the newest layer reaches the RS quality check’s extracted length');
eq(sha256(PRE_BACKEND_POSITIONS_ENRICHED), RS_QUALITY_CHECK_U.EXTRACTED_SHA256,
  'peeling the newest layer reaches the RS quality check’s extracted digest');
// Re-terminated with the chain, again: the live pin moves up to the strategy
// templates, and the post-DXLink-greeks document it used to name is asserted
// here on the peeled state, so shifting the chain never leaves a slot pinned by
// nothing.
eq(PRE_STRATEGY_TEMPLATES.length, 1577450,
  'peeling the strategy templates reaches the post-DXLink-greeks length');
eq(sha256(PRE_STRATEGY_TEMPLATES), '572a03e9f80c0f93c0dafb626b45cc1c3388703d531d14a72e5956853de34928',
  '…and the post-DXLink-greeks hash');
// The same re-termination one cycle earlier, for the snapshot-prefetch document.
eq(PRE_DXLINK_GREEKS.length, 1583906, 'peeling the DXLink greeks layer reaches the post-snapshot-prefetch length');
eq(sha256(PRE_DXLINK_GREEKS), '77e3e862c6f4d496b9d90f0256ccf22ad9ed510868d704f2bfae5041d29158e6',
  '…and the post-snapshot-prefetch hash');
// Re-terminate the chain: the post-backend-candles document those two lines
// used to pin is now one layer down, so it is pinned explicitly here.
eq(PRE_SNAPSHOT_PREFETCH.length, 1594508,
  'peeling the snapshot prefetch reaches the post-backend-candles length');
eq(sha256(PRE_SNAPSHOT_PREFETCH), '37703d19026490a5d830caa20f6afa9e08f859b5db749acc378c51bfa4865d00',
  '…and the post-backend-candles hash');
// Re-terminate the chain: the post-rich-snapshot document those two lines used
// to pin is now one layer down, so it is pinned explicitly here.
eq(PRE_BACKEND_CANDLES.length, 1602259,
  'peeling the backend-candle fetch reaches the post-rich-snapshot length');
eq(sha256(PRE_BACKEND_CANDLES), '6db6f8fd99da797003ca89e022ead159524bfbd4febbe0b54b0523f4fd001fa1',
  '…and the post-rich-snapshot hash');
// Re-terminate the chain: the post-candle-chart document those two lines
// used to pin is now one layer down, so it is pinned explicitly here rather
// than only by the rich-snapshot helper's internal guard.
eq(PRE_RICH_SNAPSHOT.length, 1618149,
  'peeling the rich snapshot reaches the post-candle-chart length');
eq(sha256(PRE_RICH_SNAPSHOT), '67a94fd413e30fd970a6aee717d5a563a3fc662668ea4fb01efce21b9f05bb9e',
  '…and the post-candle-chart hash');
// The post-Apex-post-auth document those two lines used to pin is still
// pinned, one layer down, by the TT reconnect peel assertions above.
// The post-MCX-charts document those two lines used to pin is still pinned,
// one layer down, by the Apex post-auth peel assertions above.
// The post-MCX-macro-check document those two lines used to pin is still
// pinned, one layer down, by the preMcxCharts assertions above.
eq(preMcxCharts.length, 1928890, 'post-MCX-macro-check index UTF-16 length is still pinned');
eq(sha256(preMcxCharts), '00ffa331d568b3b81b1f5993a3a347adc4e6c8088de8be113048f85f9ba64d96',
  'post-MCX-macro-check index SHA-256 is still pinned');
// The post-Backup/Restore document is still pinned, one layer further down,
// by the preMcxMacroCheck assertions above.
eq(preMcxMacroCheck.length, 1933458, 'post-Backup/Restore index UTF-16 length is still pinned');
eq(sha256(preMcxMacroCheck), '71064f2cb772a0555d5abcf14496e9c87830e1974be1544dcc08ec841047e529',
  'post-Backup/Restore index SHA-256 is still pinned');
eq(preBackupRestore.length, 1944246, 'current post-Manual-Import index UTF-16 length is pinned');
eq(sha256(preBackupRestore), '0bc8f2904a47b84a345ca9c35a18c17208082c7f447fe358d3dd19cd2dba4790',
  'current post-Manual-Import index SHA-256 is pinned');
eq(futureOrderViolations(INDEX), [],
  'order is Core -> UI -> Remote -> Write-through -> Migration -> Manual Import -> inline');
eq(countLiteral(INDEX, WRAPPER_MARKER), 0, 'legacy wrapper marker has zero inline residue');
eq(countLiteral(INDEX, MANAGER_MARKER), 0, 'manager patch marker has zero inline residue');
eq(countLiteral(INDEX, MIGRATION_MARKER), 0, 'migration marker has zero inline residue after its later extraction');
eq(countLiteral(MIGRATION_MODULE, MIGRATION_MARKER), 1, 'migration marker lives in its later module exactly once');
eq(countLiteral(INDEX, MANUAL_IMPORT_MARKER), 0, 'manual import marker has zero inline residue');
eq(countLiteral(MANUAL_MODULE, MANUAL_IMPORT_MARKER), 1, 'manual import marker lives in its module exactly once');
eq(countLiteral(INDEX, BACKUP_MARKER), 0,
  'backup UI marker has zero inline residue now that Backup/Restore is its own owner');
eq(countLiteral(preBackupRestore, BACKUP_MARKER), 1,
  'backup UI marker was inline exactly once before the Backup/Restore extraction');
eq(countLiteral(BACKUP_RESTORE_MODULE, BACKUP_MARKER), 1,
  'backup UI marker now lives exactly once in the Backup/Restore owner');

section('4. External ownership and consumers');
eq(externalUsage('_jAddTradeOrig'), [], 'legacy add alias has no outside consumer');
eq(externalUsage('_jUpdateTradeOrig'), [], 'legacy update alias has no outside consumer');
eq(externalUsage('_jDeleteTradeOrig'), [], 'legacy delete alias has no outside consumer');
eq(externalUsage('_tradeForBackend'), [
  { where: './js/services/journal-migration.js', refs: 1 },
  { where: './js/services/journal-manual-import.js', refs: 1 },
], 'payload normalizer has one Migration-module consumer and one Manual-Import-module consumer');
eq(externalUsage('jAddTrade'), [
  { where: './js/services/journal-core.js', refs: 1 },
  { where: './js/ui/journal-ui.js', refs: 1 },
], 'legacy add owner and UI consumer remain explicit');
eq(externalUsage('jUpdateTrade'), [
  { where: './js/services/journal-core.js', refs: 1 },
  { where: './js/ui/journal-ui.js', refs: 2 },
], 'legacy update owner and UI consumers remain explicit');
eq(externalUsage('jDeleteTrade'), [
  { where: './js/services/journal-core.js', refs: 1 },
  { where: './js/ui/journal-ui.js', refs: 1 },
], 'legacy delete owner and UI consumer remain explicit');
eq(laterGlobalPatchCount(OUTSIDE_BASE), 0,
  'no later inline reassignment competes with the selected write-through bridge');

section('5. Real bridge behavior through mocks');
async function verifyBehavior() {
  const legacyCalls = [];
  const remoteCalls = [];
  const originalManagerCalls = [];
  const localTrades = [{ id: 'L1', ticker: 'SPY', portfolioId: 'P1' }];
  const managerTrades = {
    M1: { id: 'M1', ticker: 'QQQ', portfolioId: 'P2' },
    M2: { id: 'M2', ticker: 'IWM', portfolioId: 'P3' },
  };
  const originals = {
    add(trade) { originalManagerCalls.push('add'); managerTrades[trade.id] = trade; return trade; },
    update() { originalManagerCalls.push('update'); return 'updated'; },
    close() { originalManagerCalls.push('close'); return 'closed'; },
    closeLegs() { originalManagerCalls.push('closeLegs'); return 'legs-closed'; },
    setExitSnapshot() { originalManagerCalls.push('setExitSnapshot'); return 'exit-snapshot'; },
    setAdjustmentSnapshot() { originalManagerCalls.push('setAdjustmentSnapshot'); return 'adjustment-snapshot'; },
    patchSnapshotTech(tradeId, snapshotKey, techData) {
      originalManagerCalls.push('patchSnapshotTech');
      return techData !== 'skip';
    },
    remove() { originalManagerCalls.push('remove'); return 'removed'; },
    removeByPortfolio() { originalManagerCalls.push('removeByPortfolio'); return 'portfolio-removed'; },
  };
  const jm = {
    add: originals.add,
    update: originals.update,
    close: originals.close,
    closeLegs: originals.closeLegs,
    setExitSnapshot: originals.setExitSnapshot,
    setAdjustmentSnapshot: originals.setAdjustmentSnapshot,
    patchSnapshotTech: originals.patchSnapshotTech,
    remove: originals.remove,
    removeByPortfolio: originals.removeByPortfolio,
    getById(id) { return managerTrades[id] || null; },
    getByPortfolio() { return [{ id: 'PF-A' }, { id: 'PF-B' }]; },
  };
  function legacyAdd(trade) { legacyCalls.push(['add', trade.id]); return trade.id; }
  function legacyUpdate(id) { legacyCalls.push(['update', id]); return 'legacy-updated'; }
  function legacyDelete(id) { legacyCalls.push(['delete', id]); return 'legacy-deleted'; }
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    jAddTrade: legacyAdd,
    jUpdateTrade: legacyUpdate,
    jDeleteTrade: legacyDelete,
    jLoad() { return localTrades; },
    jSaveRemote(trade) {
      remoteCalls.push({ op: 'save', id: trade && trade.id, trade });
      return Promise.resolve({ ok: true, op: 'save' });
    },
    jUpdateRemote(id, trade) {
      remoteCalls.push({ op: 'update', id, trade });
      return Promise.resolve({ ok: true, op: 'update' });
    },
    jDeleteRemote(id) {
      remoteCalls.push({ op: 'delete', id });
      return Promise.resolve(true);
    },
    _resolveTradePortfolioId(trade) {
      return trade.portfolioId != null ? trade.portfolioId : trade.portfolio_id;
    },
    normalizeTradeOptionLegAliases(trade, leg) {
      return Object.assign({}, leg);
    },
    journalManager: jm,
  };
  vm.createContext(sandbox);
  vm.runInContext(MODULE, sandbox, { filename: MODULE_REL });

  eq(sandbox._jAddTradeOrig, legacyAdd, 'runtime alias keeps the original legacy add function');
  eq(sandbox._jUpdateTradeOrig, legacyUpdate, 'runtime alias keeps the original legacy update function');
  eq(sandbox._jDeleteTradeOrig, legacyDelete, 'runtime alias keeps the original legacy delete function');
  eq(sandbox.jAddTrade({ id: 'L1' }), 'L1', 'legacy add return value is preserved');
  eq(sandbox.jUpdateTrade('L1', { notes: 'x' }), 'legacy-updated', 'legacy update return value is preserved');
  eq(sandbox.jDeleteTrade('L1'), 'legacy-deleted', 'legacy delete return value is preserved');
  eq(legacyCalls, [['add', 'L1'], ['update', 'L1'], ['delete', 'L1']],
    'each legacy original is invoked exactly once');
  eq(remoteCalls.slice(0, 3).map((entry) => [entry.op, entry.id]),
    [['save', 'L1'], ['update', 'L1'], ['delete', 'L1']],
    'legacy CRUD delegates to the matching remote operation');

  const payloadInput = {
    id: 7,
    portfolio_id: 'PF7',
    live: { delta: 0.3 },
    legs: [{ type: 'PUT', expiry: '2027-01-15', strike: 100, side: 'SELL', qty: 2, streamerSymbol: '.SPY' }],
  };
  const payloadSnapshot = JSON.stringify(payloadInput);
  const payload = sandbox._tradeForBackend(payloadInput);
  eq(JSON.stringify(payloadInput), payloadSnapshot, 'payload normalization never mutates the source trade');
  ok(!Object.prototype.hasOwnProperty.call(payload, 'live'), 'payload normalization drops volatile live data');
  eq(payload.id, '7', 'payload normalization stringifies the trade id');
  eq([payload.portfolioId, payload.portfolio_id], ['PF7', 'PF7'], 'payload normalization writes both portfolio aliases');
  eq([
    payload.legs[0].option_type,
    payload.legs[0].expiration_date,
    payload.legs[0].strike_price,
    payload.legs[0].action,
    payload.legs[0].quantity,
  ], ['PUT', '2027-01-15', 100, 'SELL', 2], 'leg aliases are normalized for the backend');

  const patchedRefs = Object.fromEntries(MANAGER_PATCHES.map((name) => [name, jm[name]]));
  for (const name of MANAGER_PATCHES) ok(patchedRefs[name] !== originals[name], 'manager method is patched: ' + name);
  eq(jm.add(managerTrades.M1), managerTrades.M1, 'manager add return value is preserved');
  ok(jm._lastBackendWrite && typeof jm._lastBackendWrite.then === 'function',
    'manager add exposes the backend write promise');
  await jm._lastBackendWrite;
  eq(jm.update('M1', {}), 'updated', 'manager update return value is preserved');
  await jm._lastBackendWrite;
  eq(jm.patchSnapshotTech('M1', 'entrySnapshot', 'skip'), false,
    'false snapshot patch result remains false');
  const updatesBeforePatch = remoteCalls.filter((entry) => entry.op === 'update').length;
  eq(jm.patchSnapshotTech('M1', 'entrySnapshot', 'apply'), true,
    'true snapshot patch result remains true');
  eq(remoteCalls.filter((entry) => entry.op === 'update').length, updatesBeforePatch + 1,
    'only a successful snapshot patch triggers backend update');
  eq(jm.remove('M2'), 'removed', 'manager remove return value is preserved');
  eq(jm.removeByPortfolio('P9'), 'portfolio-removed', 'manager portfolio removal return value is preserved');
  ok(remoteCalls.some((entry) => entry.op === 'delete' && entry.id === 'M2'),
    'manager remove delegates the exact string id');
  eq(remoteCalls.filter((entry) => entry.op === 'delete' && /^PF-/.test(entry.id)).map((entry) => entry.id),
    ['PF-A', 'PF-B'], 'portfolio removal snapshots and delegates both trade ids');
  ok(originalManagerCalls.includes('add') && originalManagerCalls.includes('update') &&
    originalManagerCalls.includes('patchSnapshotTech') && originalManagerCalls.includes('remove') &&
    originalManagerCalls.includes('removeByPortfolio'),
  'patched manager paths preserve their original method calls');
}

section('6. Rejected adjacent owners and extraction fallout');
const wrapperOnly = BASE.slice(wrapperAt, managerAt - 1);
const managerOnly = BASE.slice(managerAt, candidateEnd);
const migrationOnly = BASE.slice(migrationAt, manualImportAt - 1);
const manualOnly = BASE.slice(manualImportAt, backupAt - 1);
eq(legacyPatchNames(wrapperOnly), LEGACY_PATCHES, 'wrapper-only slice has all three legacy patches');
eq(managerPatchNames(wrapperOnly), [], 'wrapper-only slice omits all manager terminal patches');
eq(legacyPatchNames(managerOnly), [], 'manager-only slice omits all legacy patches');
eq(managerPatchNames(managerOnly), MANAGER_PATCHES, 'manager-only slice has all nine manager patches');
ok(topLevelShape(migrationOnly).some((entry) => entry.name === 'jMigrateApexTradesToBackend'),
  'adjacent migration owns a separate login-triggered async policy');
ok(maskLiterals(migrationOnly).includes('isApexPreviewOrLocalEnv'),
  'migration alone owns the preview/local auto-upload gate');
ok(maskLiterals(manualOnly).includes('window.apexImportJournalTradesJson'),
  'manual import alone owns an explicit console/window exposure');
eq(boundaryViolations(MODULE, OUTSIDE_BASE), [], 'extracted module passes every semantic ownership gate');

const loaderAwareConsumers = [
  'tests/journal-import-json.test.js',
  'tests/portfolio-backend-first-regression.test.js',
];
for (const rel of loaderAwareConsumers) {
  const source = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  ok(source.includes('load-app-source'), rel + ' already follows external modules through the app loader');
  ok(source.includes('_tradeForBackend'), rel + ' explicitly exercises the payload normalizer');
}
const contractsToAdvance = [
  'tests/journal-remote-persistence-boundary-contract.test.js',
  'tests/journal-ui-boundary-contract.test.js',
  'tests/journal-core-boundary-contract.test.js',
  'tests/mcx-regime-policy-boundary-contract.test.js',
  'tests/mcx-backend-candles-boundary-contract.test.js',
];
for (const rel of contractsToAdvance) {
  const source = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  ok(source.includes('journal-backend-write-through.js'), rel + ' advances to the current classic-script tail');
}
const directInlineContract = fs.readFileSync(path.join(ROOT, 'tests/journal-backend-save-confirm.test.js'), 'utf8');
ok(directInlineContract.includes('load-app-source') && directInlineContract.includes('journal-backend-write-through.js'),
  'save-confirm contract reads the extracted write-through module explicitly');
ok(!directInlineContract.includes("HTML.indexOf('journalManager → Backend Sync Layer')"),
  'save-confirm contract no longer depends on an inline marker window');

section('7. Byte-exact undo, cumulative history and negative controls');
const rebuilt = U.undoJournalBackendWriteThrough(preMigrationIndex, MODULE);
eq(rebuilt, BASE, 'write-through undo reconstructs merged #399 base byte-for-byte');
eq(sha256(rebuilt), U.BASE_SHA256, 'round-trip SHA-256 is the audited base hash');
const preRemote = REMOTE_U.undoJournalRemotePersistence(rebuilt, REMOTE_MODULE);
eq(preRemote.length, REMOTE_U.BASE_CHARS, 'cumulative undo reaches the pre-Remote base');
eq(sha256(preRemote), REMOTE_U.BASE_SHA256, 'cumulative undo hash matches the pre-Remote base');
assert.throws(() => U.undoJournalBackendWriteThrough(preMigrationIndex, MODULE + ' '), /MODULE_IDENTITY/);
pass++;
assert.throws(() => U.undoJournalBackendWriteThrough(
  preMigrationIndex.replace(MODULE_TAG, MODULE_TAG + '\n' + MODULE_TAG), MODULE),
  /TAG_IDENTITY/);
pass++;
assert.throws(() => U.undoJournalBackendWriteThrough(preMigrationIndex.replace(MODULE_TAG, ''), MODULE), /TAG_IDENTITY/);
pass++;

ok(boundaryViolations(MODULE.replace('var _jAddTradeOrig = jAddTrade;\n', ''), OUTSIDE_BASE).includes('manifest'),
  'missing legacy alias mutant is rejected');
ok(boundaryViolations(MODULE.replace('jm.remove = function(id)', 'jm.removeTrade = function(id)'), OUTSIDE_BASE)
  .includes('manager-patches'), 'renamed manager patch mutant is rejected');
ok(boundaryViolations(MODULE + '\nfunction foreignWriteThroughOwner() {}\n', OUTSIDE_BASE).includes('manifest'),
  'foreign top-level owner mutant is rejected');
ok(boundaryViolations(MODULE + '\ndocument.body;\n', OUTSIDE_BASE).includes('foreign-direct-effect'),
  'foreign DOM effect mutant is rejected');
ok(boundaryViolations(MODULE + '\njSaveRemote({});\n', OUTSIDE_BASE).includes('load-contract'),
  'top-level remote invocation mutant is rejected by minimal classic load');
ok(boundaryViolations(MODULE + '\n' + migrationOnly, OUTSIDE_BASE).includes('owner-overreach'),
  'migration overreach mutant is rejected');
ok(boundaryViolations(MODULE, OUTSIDE_BASE + '\njAddTrade = function() {};\n').includes('later-global-patch'),
  'competing later legacy patch mutant is rejected');
ok(sha256(MODULE.replace('delete t.live;', 'delete t.notes;')) !== sha256(MODULE),
  'same-length payload mutation is rejected by the identity pin');

ok(futureOrderViolations(INDEX.replace(MODULE_TAG + '\n', '')).includes('tag-count'),
  'missing module tag mutant is rejected');
ok(futureOrderViolations(INDEX.replace(MODULE_TAG, MODULE_TAG + '\n' + MODULE_TAG)).includes('tag-count'),
  'duplicate module tag mutant is rejected');
ok(futureOrderViolations(INDEX.replace(
  REMOTE_TAG + '\n' + MODULE_TAG,
  MODULE_TAG + '\n' + REMOTE_TAG
)).includes('load-order'), 'module tag before Journal Remote mutant is rejected');
ok(futureOrderViolations(INDEX.replace(MODULE_TAG, MODULE_TAG.replace('>', ' defer>')))
  .includes('classic-tag'), 'deferred module tag mutant is rejected');
eq(identifierCountMasked(maskLiterals('// _tradeForBackend\n"_tradeForBackend"; _tradeForBackendCopy;'), '_tradeForBackend'), 0,
  'identifier inventory ignores comments, strings and suffix collisions');

section('8. Production scope and temporary-audit replacement');
const committedChanged = require('./lib/extraction-change-scope').historicalChangedFiles((args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }), BASE_SHA, __filename).trim().split(/\r?\n/).filter(Boolean);
const statusChanged = execFileSync('git', ['status', '--porcelain=v1', '--untracked-files=all'], {
  cwd: ROOT, encoding: 'utf8',
}).split(/\r?\n/).filter(Boolean).map((line) => line.slice(3));
const changed = Array.from(new Set(committedChanged.concat(statusChanged))).sort();
const changedProduction = changed.filter((rel) => rel === 'index.html' || rel.startsWith('js/')).sort();
eq(changedProduction, [
  'index.html', 'js/config/strategy-templates.js', MODULE_REL,
  'js/portfolio/backend-full-refresh-validation.js', 'js/portfolio/portfolio-snapshot-fallback.js', 'js/portfolio/portfolio-technical-batch-fetch.js', 'js/ui/rs-skip-breakdown-html.js', 'js/portfolio/portfolio-greeks-freshness.js', 'js/portfolio/portfolio-underlying-fallback-plan.js', 'js/portfolio/portfolio-price-freshness.js', 'js/portfolio/portfolio-missing-underlyings-gate.js', 'js/services/scanner-dxlink-prices.js', 'js/services/rs-quality-check.js', 'js/portfolio/backend-positions-enriched.js', 'js/portfolio/portfolio-option-streamer-diagnostics.js', 'js/services/scanner-dss-chart-load-guard.js', 'js/services/swing-chart-cache-helpers.js', 'js/services/scanner-stock-scoring.js', 'js/ui/scanner-dss-1d-chart.js', 'js/portfolio/portfolio-stale-mark-squeeze-state.js', 'js/services/journal-expiry-audit.js', 'js/portfolio/portfolio-regime-badge-html.js', 'js/portfolio/portfolio-backend-squeeze-extract.js', 'js/portfolio/portfolio-beta-missing-reason.js', 'js/services/option-chain-error-helpers.js', 'js/services/ai-scan-context.js', 'js/services/apex-parity-compare.js', 'js/services/swing-trend-context.js', 'js/services/apex-parity-backend-fetch.js', 'js/services/swing-chart-cache-evaluate.js', 'js/portfolio/portfolio-unrealized-pnl.js', 'js/portfolio/backend-portfolios.js', 'js/portfolio/portfolio-data-fetch.js', 'js/portfolio/portfolio-dxlink-greeks.js', 'js/portfolio/portfolio-expiry-manual.js', 'js/portfolio/portfolio-traffic-light.js', 'js/portfolio/portfolio-vega-monitor.js', 'js/services/scanner-earnings-throttle.js', 'js/services/scanner-ivr-throttle.js', 'js/portfolio/backend-positions-aggregate.js', 'js/portfolio/portfolio-technical-merge.js', 'js/portfolio/portfolio-technical-alignment-debug.js', 'js/services/swing-direction.js', 'js/services/swing-weekly-candles.js', 'js/ui/backend-candle-store-chart.js', 'js/ui/chart-interactions.js', 'js/services/journal-migration.js',
  'js/services/journal-manual-import.js', 'js/ui/journal-backup-restore.js',
  'js/services/journal-rich-snapshot.js',
  'js/services/journal-snapshot-helpers.js',
  'js/portfolio/portfolio-backend-candles.js',
  'js/services/journal-snapshot-prefetch.js',
  'js/ui/mcx-macro-check.js', 'js/ui/mcx-charts.js', 'js/services/apex-post-auth-init.js', 'js/ui/tt-reconnect.js',
  'js/ui/journal-close-legs.js', 'js/ui/journal-trade-detail.js', 'js/ui/journal-trade-forms.js'
, 'js/services/journal-map-audit.js', 'js/services/dxlink-greeks-fetch.js', 'js/portfolio/portfolio-technical-parity.js', 'js/portfolio/portfolio-spy-price.js', 'js/services/apex-storage-recovery.js', 'js/portfolio/portfolio-leg-quantity.js'].sort(), 'production footprint is index.html plus Write-through, Migration, Manual Import, Backup/Restore, MCX macro check, MCX charts, Apex post-auth, TT reconnect and Journal Close Legs');
ok(!changed.some((rel) => rel.startsWith('.github/') || rel.startsWith('scripts/')),
  'no workflow or bootstrap script changed');
eq(fs.existsSync(path.join(ROOT, 'tests/temporary-journal-backend-write-through-audit.test.js')), false,
  'temporary audit is removed by the extraction');

// ─────────────────────────────────────────────────────────────────────────────
section('9. The LIVE document defers the bridge until the inline monolith has defined journalManager');
// ─────────────────────────────────────────────────────────────────────────────
// WHY THIS SECTION EXISTS. §3 proves the module fails closed when `journalManager`
// is absent, and §5 proves the bridge works when it is present — but both feed the
// module a hand-made sandbox. Neither asked the question the browser asks: is
// `journalManager` defined WHEN THE TAG RUNS? It is declared by the inline monolith,
// which executes after every non-deferred script, so from the extraction (#400) until
// this section the module threw `ReferenceError: journalManager is not defined` on
// every page load, none of its nine journalManager patches was ever installed, and no
// journalManager write was pushed to the backend as it was made (the login-time
// migration, a separate path, still uploaded what was already stored locally). The tag
// now carries `defer`, which runs it after the monolith, still in document order.
// This section reads the LIVE document, not the reconstruction, because the live tag
// is the thing that was wrong.
{
  const LIVE = APP_LOADER.loadIndexHtml();
  const DEFERRED_TAG = '<script defer src="./' + MODULE_REL + '"></script>';
  eq(LIVE.split(DEFERRED_TAG).length - 1, 1, 'the live document carries exactly one DEFERRED tag for the bridge…');
  eq(LIVE.split(MODULE_TAG).length - 1, 0, '…and no plain, non-deferred one');
  const tags = APP_LOADER.parseScriptTags(LIVE);
  const own = tags.filter((t) => t.src === './' + MODULE_REL);
  eq(own.length, 1, '…which parses as one script tag');
  ok(/(^|\s)defer(\s|=|$)/i.test(own[0].attrs) && !/(^|\s)async(\s|=|$)/i.test(own[0].attrs) &&
    !(own[0].type && String(own[0].type).toLowerCase() === 'module'),
  '…`defer`, neither async nor a module, so it still runs in document order');
  const deferredTags = tags.filter((t) => t.src && /(^|\s)defer(\s|=|$)/i.test(t.attrs)).map((t) => t.src);
  eq(deferredTags, ['./' + MODULE_REL], '…and it is the ONLY deferred script in the document');

  // The monolith DECLARES the binding the bridge wraps, and no script before it does.
  const monolith = tags.filter((t) => !t.src && t.inline.length > 1000)[0].inline;
  eq(scanTopLevelDeclarations(monolith).filter((d) => d.name === 'journalManager').length, 1,
    'the inline monolith declares journalManager exactly once, at top level');
  const localTags = tags.filter((t) => t.src && APP_LOADER.classifySrc(t.src) === 'local');
  eq(localTags.filter((t) => scanTopLevelDeclarations(fs.readFileSync(path.join(ROOT, t.src.replace(/^\.\//, '')), 'utf8'))
    .some((d) => d.name === 'journalManager')).map((t) => t.src), [],
  '…and no local script declares it, so the bridge can only see it once the monolith has run');

  // Browser execution order: non-deferred scripts run as the parser reaches them,
  // deferred ones after parsing, in document order.
  const execOrder = (list) => list.filter((t) => !(t.src && /(^|\s)defer(\s|=|$)/i.test(t.attrs)))
    .concat(list.filter((t) => t.src && /(^|\s)defer(\s|=|$)/i.test(t.attrs)));
  const ranAfterMonolith = (list) => {
    const order = execOrder(list);
    const at = order.findIndex((t) => t.src === './' + MODULE_REL);
    const monolithAt = order.findIndex((t) => !t.src && t.inline.length > 1000);
    return at >= 0 && monolithAt >= 0 && at > monolithAt;
  };
  ok(ranAfterMonolith(tags), 'in browser execution order the bridge runs AFTER the inline monolith, so journalManager exists');
  // CONTROL — the same predicate on the document the extraction shipped.
  const plain = APP_LOADER.parseScriptTags(LIVE.replace(DEFERRED_TAG, MODULE_TAG));
  ok(!ranAfterMonolith(plain), 'control — with the tag plain again the bridge would run BEFORE the monolith, which is the defect');
  // Document order is unchanged: still between Journal Remote and Journal Migration.
  const srcs = localTags.map((t) => t.src);
  eq(srcs[srcs.indexOf('./' + MODULE_REL) - 1], './js/services/journal-remote-persistence.js',
    'in document order the bridge still follows Journal Remote…');
  eq(srcs[srcs.indexOf('./' + MODULE_REL) + 1], './js/services/journal-migration.js', '…and precedes Journal Migration');
  // Everything the bridge needs at load time other than journalManager is already defined by then.
  for (const name of ['jAddTrade', 'jUpdateTrade', 'jDeleteTrade']) {
    const owner = localTags.filter((t) => scanTopLevelDeclarations(fs.readFileSync(path.join(ROOT, t.src.replace(/^\.\//, '')), 'utf8'))
      .some((d) => d.name === name)).map((t) => t.src);
    eq(owner, ['./js/services/journal-core.js'], name + ' is declared by Journal Core alone, which loads before the bridge');
  }
}

const report = {
  base: {
    commit: BASE_SHA,
    tree: BASE_TREE,
    indexChars: BASE.length,
    indexSha256: sha256(BASE),
  },
  selected: {
    module: MODULE_REL,
    start: wrapperAt,
    end: candidateEnd,
    startLine: lineAt(BASE, wrapperAt),
    endLine: lineAt(BASE, candidateEnd),
    chars: CANDIDATE.length,
    sha256: sha256(CANDIDATE),
    topLevelOwners: TOP_LEVEL_OWNERS,
    legacyPatches: LEGACY_PATCHES,
    managerPatches: MANAGER_PATCHES,
    externalPayloadConsumers: externalUsage('_tradeForBackend'),
  },
  rejected: {
    migration: 'login-triggered auto-upload policy with preview/local gate',
    manualImport: 'explicit console-only cross-host repair surface',
    backupPanel: 'DOM UI and backup transport owner',
  },
  extractionContract: {
    productionFiles: ['index.html', MODULE_REL],
    permanentTest: 'tests/journal-backend-write-through-boundary-contract.test.js',
    undoHelper: 'tests/lib/journal-backend-write-through-undo.js',
    currentIndexChars: INDEX.length,
    currentIndexSha256: sha256(INDEX),
    contractsToAdvance,
    loaderAwareConsumers,
  },
};

verifyBehavior().then(() => {
  console.log('\nJOURNAL_BACKEND_WRITE_THROUGH_CONTRACT_BEGIN');
  console.log(JSON.stringify(report, null, 2));
  console.log('JOURNAL_BACKEND_WRITE_THROUGH_CONTRACT_END');
  console.log('\n' + pass + ' assertions passed');
  console.log('JOURNAL_BACKEND_WRITE_THROUGH_BOUNDARY_CONTRACT_OK');
}).catch((error) => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
