'use strict';
// ─────────────────────────────────────────────────────────────────────────────
// JOURNAL UI — complete UI/export/forms extraction boundary.
//
// Audited base: dev-clean @ 395f19575cdc543b3a370e2168e2e6cfb823a4a7
// Scope: relocation only. One contiguous 42-owner block moves out of the
// monolith. Journal Core remains in its service; remote persistence later moved
// to its own service, while wrapper/sync/migration effects and the HTML entry
// point deliberately remain outside this UI owner. The module is a classic
// synchronous script and is inert at load time.
// ─────────────────────────────────────────────────────────────────────────────
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const APP_LOADER = require('./lib/load-app-source.js');
const U = require('./lib/journal-ui-undo.js');
const REMOTE_U = require('./lib/journal-remote-persistence-undo.js');
const WRITE_U = require('./lib/journal-backend-write-through-undo.js');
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
const BASE_SHA = '395f19575cdc543b3a370e2168e2e6cfb823a4a7';
const MODULE_REL = 'js/ui/journal-ui.js';
const MODULE = fs.readFileSync(path.join(ROOT, MODULE_REL), 'utf8');
const REMOTE_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/journal-remote-persistence.js'), 'utf8');
const WRITE_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/journal-backend-write-through.js'), 'utf8');
const MIGRATION_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/journal-migration.js'), 'utf8');
const INDEX = APP_LOADER.loadIndexHtml();
const APP = APP_LOADER.loadAppJavaScriptSource();
const BASE = execFileSync('git', ['show', BASE_SHA + ':index.html'], {
  cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
});

const STATE = ['jView', 'jFilter', 'jDetailId', 'jEditLeg', 'J_LEG_TEMPLATES'];
const FUNCTIONS = [
  'runJournalPanel', 'renderJournalView', 'jStat', 'jTradeCard', 'jSelectFilter',
  'renderJournalList', 'showJournalExportModal', 'runJournalExport', '_loadSheetJS',
  '_jexNum', '_jexStr', '_jexBool', '_jexTradesSummary', '_jexLegs',
  '_jexAdjustments', '_jexSnapshots', '_jexDataQuality', '_doJournalExcelExport',
  '_doJournalCSVFallback', 'jField', 'jFieldSelect', 'jFieldArea', 'jSelect',
  'jInput', 'jPill', 'jAnalyticCard', 'jOnStrategyChange', 'renderJournalAdd',
  'jSubmitAdd', 'renderJournalEdit', 'jSubmitEdit', 'renderJournalDetail',
  'jCloseTrade', 'renderJournalAnalytics', 'jQuickCapture', 'jDecisionColor',
  'jGradeColor',
];
const MANIFEST = [
  'jView', 'jFilter', 'jDetailId', 'jEditLeg',
  'runJournalPanel', 'renderJournalView', 'jStat', 'jTradeCard', 'jSelectFilter',
  'renderJournalList', 'showJournalExportModal', 'runJournalExport', '_loadSheetJS',
  '_jexNum', '_jexStr', '_jexBool', '_jexTradesSummary', '_jexLegs',
  '_jexAdjustments', '_jexSnapshots', '_jexDataQuality', '_doJournalExcelExport',
  '_doJournalCSVFallback', 'jField', 'jFieldSelect', 'jFieldArea', 'jSelect',
  'jInput', 'jPill', 'jAnalyticCard', 'J_LEG_TEMPLATES', 'jOnStrategyChange',
  'renderJournalAdd', 'jSubmitAdd', 'renderJournalEdit', 'jSubmitEdit',
  'renderJournalDetail', 'jCloseTrade', 'renderJournalAnalytics', 'jQuickCapture',
  'jDecisionColor', 'jGradeColor',
];
const REMOTE_FUNCTIONS = [
  'jSaveRemote', 'jEnrichedDryRun', 'jUpdateRemote', 'jDeleteRemote', 'jSyncToBackend', 'jLoadFromBackend',
];
const REMOTE_STATE = ['jSyncing', 'jLastSync'];

const MCX1_TAG = '<script src="./js/services/mcx-market-context.js"></script>';
const MCX2_TAG = '<script src="./js/services/mcx-vix-market-context.js"></script>';
const MCX3_TAG = '<script src="./js/services/mcx-backend-candles.js"></script>';
const JOURNAL_CORE_TAG = '<script src="./js/services/journal-core.js"></script>';
const REGIME_TAG = '<script src="./js/services/mcx-regime-policy.js"></script>';
const UI_TAG = '<script src="./js/ui/journal-ui.js"></script>';
const REMOTE_TAG = '<script src="./js/services/journal-remote-persistence.js"></script>';
const WRITE_TAG = '<script defer src="./js/services/journal-backend-write-through.js"></script>';
const MIGRATION_TAG = '<script src="./js/services/journal-migration.js"></script>';
const MANUAL_TAG = '<script src="./js/services/journal-manual-import.js"></script>';
const BACKUP_RESTORE_TAG = '<script src="./js/ui/journal-backup-restore.js"></script>';
const MCX_MACRO_CHECK_TAG = '<script src="./js/ui/mcx-macro-check.js"></script>';
const MCX_CHARTS_TAG = '<script src="./js/ui/mcx-charts.js"></script>';
const APEX_POST_AUTH_TAG = '<script src="./js/services/apex-post-auth-init.js"></script>';
const TT_RECONNECT_TAG = '<script src="./js/ui/tt-reconnect.js"></script>';
const CLOSE_LEGS_TAG = '<script src="./js/ui/journal-close-legs.js"></script>';
const TRADE_FORMS_TAG = '<script src="./js/ui/journal-trade-forms.js"></script>';
const TRADE_DETAIL_TAG = '<script src=\"./js/ui/journal-trade-detail.js\"></script>';
const PORTFOLIO_TAG = '<script src="./js/portfolio/portfolio-data-fetch.js"></script>';
const BACKEND_PORTFOLIOS_TAG = '<script src="./js/portfolio/backend-portfolios.js"></script>';
const EXPIRY_MANUAL_TAG = '<script src="./js/portfolio/portfolio-expiry-manual.js"></script>';
const TRAFFIC_LIGHT_TAG = '<script src="./js/portfolio/portfolio-traffic-light.js"></script>';
const CANDLE_CHART_TAG = '<script src="./js/ui/backend-candle-store-chart.js"></script>';
const RICH_SNAPSHOT_TAG = '<script src="./js/services/journal-rich-snapshot.js"></script>';
const BACKEND_CANDLES_TAG = '<script src="./js/portfolio/portfolio-backend-candles.js"></script>';
const SNAPSHOT_PREFETCH_TAG = '<script src="./js/services/journal-snapshot-prefetch.js"></script>';
const DXLINK_GREEKS_TAG = '<script src="./js/portfolio/portfolio-dxlink-greeks.js"></script>';
const STRATEGY_TEMPLATES_TAG = '<script src="./js/config/strategy-templates.js"></script>';
const VEGA_MONITOR_TAG = '<script src="./js/portfolio/portfolio-vega-monitor.js"></script>';
const SCANNER_IVR_TAG = '<script src="./js/services/scanner-ivr-throttle.js"></script>';
const SCANNER_EARNINGS_TAG = '<script src="./js/services/scanner-earnings-throttle.js"></script>';
const CHART_INTERACTIONS_TAG = '<script src="./js/ui/chart-interactions.js"></script>';
const SNAPSHOT_HELPERS_TAG = '<script src="./js/services/journal-snapshot-helpers.js"></script>';
const SWING_WEEKLY_CANDLES_TAG = '<script src="./js/services/swing-weekly-candles.js"></script>';
const SWING_DIRECTION_TAG = '<script src="./js/services/swing-direction.js"></script>';
const BACKEND_POSITIONS_AGGREGATE_TAG = '<script src="./js/portfolio/backend-positions-aggregate.js"></script>';
const PORTFOLIO_TECHNICAL_MERGE_TAG = '<script src="./js/portfolio/portfolio-technical-merge.js"></script>';
const PORTFOLIO_TECHNICAL_ALIGNMENT_DEBUG_TAG = '<script src="./js/portfolio/portfolio-technical-alignment-debug.js"></script>';
const JOURNAL_MAP_AUDIT_TAG = '<script src="./js/services/journal-map-audit.js"></script>';
const DXLINK_GREEKS_FETCH_TAG = '<script src="./js/services/dxlink-greeks-fetch.js"></script>';
const PORTFOLIO_TECHNICAL_PARITY_TAG = '<script src="./js/portfolio/portfolio-technical-parity.js"></script>';
const PORTFOLIO_SPY_PRICE_TAG = '<script src="./js/portfolio/portfolio-spy-price.js"></script>';
const APEX_STORAGE_RECOVERY_TAG = '<script src="./js/services/apex-storage-recovery.js"></script>';
const PORTFOLIO_LEG_QUANTITY_TAG = '<script src="./js/portfolio/portfolio-leg-quantity.js"></script>';
const BACKEND_FULL_REFRESH_VALIDATION_TAG = '<script src="./js/portfolio/backend-full-refresh-validation.js"></script>';
const PORTFOLIO_SNAPSHOT_FALLBACK_TAG = '<script src="./js/portfolio/portfolio-snapshot-fallback.js"></script>';
const PORTFOLIO_TECHNICAL_BATCH_FETCH_TAG = '<script src="./js/portfolio/portfolio-technical-batch-fetch.js"></script>';
const RS_SKIP_BREAKDOWN_HTML_TAG = '<script src="./js/ui/rs-skip-breakdown-html.js"></script>';
const PORTFOLIO_GREEKS_FRESHNESS_TAG = '<script src="./js/portfolio/portfolio-greeks-freshness.js"></script>';
const PORTFOLIO_UNDERLYING_FALLBACK_PLAN_TAG = '<script src="./js/portfolio/portfolio-underlying-fallback-plan.js"></script>';
const PORTFOLIO_PRICE_FRESHNESS_TAG = '<script src="./js/portfolio/portfolio-price-freshness.js"></script>';
const PORTFOLIO_MISSING_UNDERLYINGS_GATE_TAG = '<script src="./js/portfolio/portfolio-missing-underlyings-gate.js"></script>';
const SCANNER_DXLINK_PRICES_TAG = '<script src="./js/services/scanner-dxlink-prices.js"></script>';
const RS_QUALITY_CHECK_TAG = '<script src="./js/services/rs-quality-check.js"></script>';
const BACKEND_POSITIONS_ENRICHED_TAG = '<script src="./js/portfolio/backend-positions-enriched.js"></script>';
const OPTION_STREAMER_DIAGNOSTICS_TAG = '<script src="./js/portfolio/portfolio-option-streamer-diagnostics.js"></script>';
const SCANNER_DSS_CHART_LOAD_GUARD_TAG = '<script src="./js/services/scanner-dss-chart-load-guard.js"></script>';
const SWING_CHART_CACHE_HELPERS_TAG = '<script src="./js/services/swing-chart-cache-helpers.js"></script>';
const SCANNER_STOCK_SCORING_TAG = '<script src="./js/services/scanner-stock-scoring.js"></script>';
const SCANNER_DSS_1D_CHART_TAG = '<script src="./js/ui/scanner-dss-1d-chart.js"></script>';
const PORTFOLIO_STALE_MARK_SQUEEZE_STATE_TAG = '<script src="./js/portfolio/portfolio-stale-mark-squeeze-state.js"></script>';
const JOURNAL_EXPIRY_AUDIT_TAG = '<script src="./js/services/journal-expiry-audit.js"></script>';
const PORTFOLIO_REGIME_BADGE_HTML_TAG = '<script src="./js/portfolio/portfolio-regime-badge-html.js"></script>';
const PORTFOLIO_BACKEND_SQUEEZE_EXTRACT_TAG = '<script src="./js/portfolio/portfolio-backend-squeeze-extract.js"></script>';
const PORTFOLIO_BETA_MISSING_REASON_TAG = '<script src="./js/portfolio/portfolio-beta-missing-reason.js"></script>';
const OPTION_CHAIN_ERROR_HELPERS_TAG = '<script src="./js/services/option-chain-error-helpers.js"></script>';
const AI_SCAN_CONTEXT_TAG = '<script src="./js/services/ai-scan-context.js"></script>';
const APEX_PARITY_COMPARE_TAG = '<script src="./js/services/apex-parity-compare.js"></script>';
const SWING_TREND_CONTEXT_TAG = '<script src="./js/services/swing-trend-context.js"></script>';
const APEX_PARITY_BACKEND_FETCH_TAG = '<script src="./js/services/apex-parity-backend-fetch.js"></script>';
const SWING_CHART_CACHE_EVALUATE_TAG = '<script src="./js/services/swing-chart-cache-evaluate.js"></script>';
const PORTFOLIO_UNREALIZED_PNL_TAG = '<script src="./js/portfolio/portfolio-unrealized-pnl.js"></script>';
const INLINE_OPEN = '<script>\n// ═══════════════════════════════════════════════════════════════\n// CONFIGURATION';
const UI_MARKER = '// ══════════════════════════════════════════════════════════════\n// JOURNAL UI\n// ══════════════════════════════════════════════════════════════\n\n';
const EXPORT_MARKER = '// ── JOURNAL EXCEL EXPORT ──────────────────────────────────────────\n';
const HELPERS_MARKER = '// ── UI HELPERS ────────────────────────────────────────────────────\n';
const QUICK_MARKER = '// ── Quick capture: pre-fill ADD form from current EIC analysis ──────\n';
const REMOTE_MARKER = '// ══════════════════════════════════════════════════════════════\n// JOURNAL REMOTE PERSISTENCE — v1\n';

let pass = 0, fail = 0;
function ok(v, msg) { if (v) { pass++; console.log('  PASS  ' + msg); } else { fail++; console.log('  FAIL  ' + msg); } }
function eq(a, b, msg) { ok(a === b, msg + (a === b ? '' : ' (expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a) + ')')); }
function same(a, b, msg) { eq(JSON.stringify(a), JSON.stringify(b), msg); }
function section(s) { console.log('\n' + s); }
function sha256(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }
function count(src, needle) { let n = 0, p = 0; while ((p = src.indexOf(needle, p)) >= 0) { n++; p += needle.length; } return n; }
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function identifierCount(src, name) {
  return (src.match(new RegExp('(?:^|[^A-Za-z0-9_$])' + esc(name) + '(?![A-Za-z0-9_$])', 'gm')) || []).length;
}
function fnCount(src, name) { return (src.match(new RegExp('(?:async\\s+)?function\\s+' + esc(name) + '\\s*\\(', 'g')) || []).length; }
function varDeclCount(src, name) { return (src.match(new RegExp('(?:^|\\n)\\s*var\\s+' + esc(name) + '\\s*=', 'g')) || []).length; }
function writeCount(src, name) {
  const target = esc(name) + '(?:\\s*\\[[^\\]\\n]+\\]|\\.[A-Za-z_$][A-Za-z0-9_$]*)?';
  return (src.match(new RegExp('(?:^|[^A-Za-z0-9_$])' + target + '\\s*(?:=|\\+=|-=|\\+\\+|--)', 'gm')) || []).length;
}
function topLevelNames(src) {
  const out = [];
  const re = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|^var\s+([A-Za-z_$][\w$]*)\s*=/gm;
  let m; while ((m = re.exec(src))) out.push(m[1] || m[2]);
  return out;
}
function throws(fn, msg) { let threw = false; try { fn(); } catch (_) { threw = true; } ok(threw, msg); }

console.log('Journal UI boundary contract');
console.log('base=' + BASE_SHA);

section('1. pinned base, audited winner and exact contiguous relocation identity');
eq(execFileSync('git', ['rev-parse', BASE_SHA + '^{commit}'], { cwd: ROOT, encoding: 'utf8' }).trim(), BASE_SHA,
  'BASE_SHA resolves to the merged post-#395 audit commit');
eq(BASE.length, U.BASE_CHARS, 'Node UTF-16 base length matches undo pin');
eq(sha256(BASE), U.BASE_SHA256, 'base SHA-256 matches undo pin');
const uiAt = BASE.indexOf(UI_MARKER), exportAt = BASE.indexOf(EXPORT_MARKER);
const helpersAt = BASE.indexOf(HELPERS_MARKER), quickAt = BASE.indexOf(QUICK_MARKER);
const remoteAt = BASE.indexOf(REMOTE_MARKER);
ok(uiAt < exportAt && exportAt < helpersAt && helpersAt < quickAt && quickAt < remoteAt,
  'audited marker order remains UI -> export -> helpers -> quick -> remote persistence');
eq(uiAt, U.SLICE_AT, 'whole-UI slice starts at the pinned audited offset');
eq(remoteAt - 1 - uiAt, U.SLICE_CHARS, 'whole-UI slice has the pinned audited length, excluding the retained separator newline');
eq(BASE[remoteAt - 1], '\n', 'one separator newline remains with the residual monolith');
const baseSlice = BASE.slice(uiAt, remoteAt - 1);
eq(sha256(baseSlice), U.SLICE_SHA256, 'audited whole-UI slice SHA-256 matches');
eq(MODULE.length, U.MODULE_CHARS, 'module length matches audited extraction');
eq(sha256(MODULE), U.MODULE_SHA256, 'module SHA-256 matches audited extraction');
eq(MODULE, baseSlice, 'module is byte-for-byte the complete audited base slice');
same(topLevelNames(MODULE), MANIFEST, 'module declares exactly the 42 intended owners in physical order');
const baseOutside = BASE.slice(0, uiAt) + BASE.slice(remoteAt - 1);
eq(MANIFEST.reduce((n, name) => n + writeCount(baseOutside, name), 0), 0,
  'whole-UI owner set has zero external writes at the audited base');
const listOwners = topLevelNames(BASE.slice(uiAt, exportAt));
eq(listOwners.reduce((n, name) => n + writeCount(BASE.slice(0, uiAt) + '\n' + BASE.slice(exportAt), name), 0), 15,
  'rejected list/view sub-split remains measurably coupled by 15 external writes');

section('2. ownership — zero inline residue and one app-wide declaration');
for (const name of FUNCTIONS) {
  eq(fnCount(INDEX, name), 0, name + ' has zero inline declarations');
  eq(fnCount(MODULE, name), 1, name + ' is declared once in journal-ui');
  eq(fnCount(APP, name), 1, name + ' has exactly one app-wide declaration');
}
for (const name of STATE) {
  eq(varDeclCount(INDEX, name), 0, name + ' has zero inline declarations');
  eq(varDeclCount(MODULE, name), 1, name + ' is declared once in journal-ui');
  eq(varDeclCount(APP, name), 1, name + ' has exactly one app-wide declaration');
}
eq(identifierCount(baseOutside, 'jFilter'), 0, 'jFilter has no true identifier reference outside the audited UI owner');
eq(count(baseOutside, 'jFilter'), 3, 'the three raw outside matches remain jFilterPortfolio collisions');
eq(count(BASE, 'jFilterPortfolio'), 3, 'jFilterPortfolio collision count is pinned independently');

section('3. classic load slot and the later remote-persistence owner');
const mcx1At = INDEX.indexOf(MCX1_TAG), inlineAt = INDEX.indexOf(INLINE_OPEN);
const regimeAt = INDEX.indexOf(REGIME_TAG), uiTagAt = INDEX.indexOf(UI_TAG);
const remoteTagAt = INDEX.indexOf(REMOTE_TAG);
const writeTagAt = INDEX.indexOf(WRITE_TAG);
const migrationTagAt = INDEX.indexOf(MIGRATION_TAG);
eq(count(INDEX, UI_TAG), 1, 'exactly one Journal UI script tag');
eq(INDEX.slice(mcx1At, inlineAt),
  MCX1_TAG + '\n' + MCX2_TAG + '\n' + MCX3_TAG + '\n' + JOURNAL_CORE_TAG + '\n' + REGIME_TAG + '\n' + UI_TAG + '\n' + REMOTE_TAG + '\n' + WRITE_TAG + '\n' + MIGRATION_TAG + '\n' + MANUAL_TAG + '\n' + BACKUP_RESTORE_TAG + '\n' + MCX_MACRO_CHECK_TAG + '\n' + MCX_CHARTS_TAG + '\n' + APEX_POST_AUTH_TAG + '\n' + TT_RECONNECT_TAG + '\n' + CLOSE_LEGS_TAG + '\n' + TRADE_FORMS_TAG + '\n' + TRADE_DETAIL_TAG + '\n' + PORTFOLIO_TAG + '\n' + BACKEND_PORTFOLIOS_TAG + '\n' + EXPIRY_MANUAL_TAG + '\n' + TRAFFIC_LIGHT_TAG + '\n' + CANDLE_CHART_TAG + '\n' + RICH_SNAPSHOT_TAG + '\n' + BACKEND_CANDLES_TAG + '\n' + SNAPSHOT_PREFETCH_TAG + '\n' + DXLINK_GREEKS_TAG + '\n' + STRATEGY_TEMPLATES_TAG + '\n' + VEGA_MONITOR_TAG + '\n' + SCANNER_IVR_TAG + '\n' + SCANNER_EARNINGS_TAG + '\n' + CHART_INTERACTIONS_TAG + '\n' + SNAPSHOT_HELPERS_TAG + '\n' + SWING_WEEKLY_CANDLES_TAG + '\n' + SWING_DIRECTION_TAG + '\n' + BACKEND_POSITIONS_AGGREGATE_TAG + '\n' + PORTFOLIO_TECHNICAL_MERGE_TAG + '\n' + PORTFOLIO_TECHNICAL_ALIGNMENT_DEBUG_TAG + '\n' + JOURNAL_MAP_AUDIT_TAG + '\n' + DXLINK_GREEKS_FETCH_TAG + '\n' + PORTFOLIO_TECHNICAL_PARITY_TAG + '\n' + PORTFOLIO_SPY_PRICE_TAG + '\n' + APEX_STORAGE_RECOVERY_TAG + '\n' + PORTFOLIO_LEG_QUANTITY_TAG + '\n' + BACKEND_FULL_REFRESH_VALIDATION_TAG + '\n' + PORTFOLIO_SNAPSHOT_FALLBACK_TAG + '\n' + PORTFOLIO_TECHNICAL_BATCH_FETCH_TAG + '\n' + RS_SKIP_BREAKDOWN_HTML_TAG + '\n' + PORTFOLIO_GREEKS_FRESHNESS_TAG + '\n' + PORTFOLIO_UNDERLYING_FALLBACK_PLAN_TAG + '\n' + PORTFOLIO_PRICE_FRESHNESS_TAG + '\n' + PORTFOLIO_MISSING_UNDERLYINGS_GATE_TAG + '\n' + SCANNER_DXLINK_PRICES_TAG + '\n' + RS_QUALITY_CHECK_TAG + '\n' + BACKEND_POSITIONS_ENRICHED_TAG + '\n' + OPTION_STREAMER_DIAGNOSTICS_TAG + '\n' + SCANNER_DSS_CHART_LOAD_GUARD_TAG + '\n' + SWING_CHART_CACHE_HELPERS_TAG + '\n' + SCANNER_STOCK_SCORING_TAG + '\n' + SCANNER_DSS_1D_CHART_TAG + '\n' + PORTFOLIO_STALE_MARK_SQUEEZE_STATE_TAG + '\n' + JOURNAL_EXPIRY_AUDIT_TAG + '\n' + PORTFOLIO_REGIME_BADGE_HTML_TAG + '\n' + PORTFOLIO_BACKEND_SQUEEZE_EXTRACT_TAG + '\n' + PORTFOLIO_BETA_MISSING_REASON_TAG + '\n' + OPTION_CHAIN_ERROR_HELPERS_TAG + '\n' + AI_SCAN_CONTEXT_TAG + '\n' + APEX_PARITY_COMPARE_TAG + '\n' + SWING_TREND_CONTEXT_TAG + '\n' + APEX_PARITY_BACKEND_FETCH_TAG + '\n' + SWING_CHART_CACHE_EVALUATE_TAG + '\n' + PORTFOLIO_UNREALIZED_PNL_TAG + '\n',
  'the full service tail, in load order, ends at the inline monolith — the\n   concatenation above IS the enumeration, so the message does not repeat it');
ok(mcx1At >= 0 && regimeAt > mcx1At && uiTagAt > regimeAt && remoteTagAt > uiTagAt &&
  writeTagAt > remoteTagAt && migrationTagAt > writeTagAt && inlineAt > migrationTagAt,
  'Journal UI loads synchronously before later Remote + Write-through + Migration + inline consumers');
ok(!/\b(?:async|defer|type)\s*=/.test(UI_TAG), 'Journal UI tag is classic synchronous src-only form');
eq(count(INDEX, REMOTE_MARKER), 0, 'remote-persistence marker has zero inline residue after the later extraction');
eq(count(MODULE, REMOTE_MARKER), 0, 'remote persistence is not pulled into Journal UI');
eq(count(REMOTE_MODULE, REMOTE_MARKER), 1, 'remote persistence belongs to its later service exactly once');
for (const name of REMOTE_FUNCTIONS) {
  eq(fnCount(INDEX, name), 0, name + ' has zero inline residue after the later extraction');
  eq(fnCount(REMOTE_MODULE, name), 1, name + ' moved exactly once into Journal Remote');
  eq(fnCount(MODULE, name), 0, name + ' is not pulled into Journal UI');
  eq(fnCount(APP, name), 1, name + ' has exactly one app-wide declaration');
}
for (const name of REMOTE_STATE) {
  eq(varDeclCount(INDEX, name), 0, name + ' has zero inline residue after the later extraction');
  eq(varDeclCount(REMOTE_MODULE, name), 1, name + ' moved exactly once into Journal Remote');
  eq(varDeclCount(MODULE, name), 0, name + ' is not pulled into Journal UI');
  eq(varDeclCount(APP, name), 1, name + ' has exactly one app-wide declaration');
}
eq(identifierCount(MODULE, 'jLoadFromBackend'), 1, 'background load remains a call-time dependency');
eq(identifierCount(MODULE, 'jSyncToBackend'), 1, 'sync after import remains a call-time dependency');
eq(count(INDEX, 'onclick="showJournalExportModal()"'), 1, 'HTML export entry point remains unchanged outside the module');

section('4. classic-script evaluation is inert; UI effects remain call-time only');
try {
  const sandbox = { console: { log() {}, warn() {}, error() {} } };
  vm.createContext(sandbox);
  vm.runInContext(MODULE, sandbox, { filename: MODULE_REL });
  ok(MANIFEST.every((name) => name in sandbox), 'all 42 globals exist after classic-script evaluation');
  eq(sandbox.jView, 'list', 'initial Journal view remains list');
  same(sandbox.jFilter, { strategy:'all', status:'all', decision:'all', grade:'all' }, 'initial Journal filters are unchanged');
  eq(sandbox.jDetailId, null, 'initial detail id remains null');
  eq(sandbox.jEditLeg, null, 'initial edit leg remains null');
  same(Object.keys(sandbox.J_LEG_TEMPLATES),
    ['EIC','PESS','strangle','bull put spread','bear call spread','bear put spread','bull call spread','Custom'],
    'strategy template keys and order are unchanged');
  eq(sandbox._jexNum('1.235', 2), 1.24, 'Excel numeric normalizer remains callable');
  eq(sandbox._jexStr(null), '', 'Excel string normalizer preserves null handling');
  eq(sandbox._jexBool(0), 'false', 'Excel boolean normalizer preserves false handling');
  eq(sandbox.jDecisionColor('APPROVED'), 'var(--gr)', 'decision color policy remains callable');
  eq(sandbox.jGradeColor('WEAK'), 'var(--rd)', 'grade color policy remains callable');
} catch (e) {
  console.log(e && e.stack || e);
  ok(false, 'module evaluates without touching call-time DOM/backend globals');
}
eq((MODULE.match(/\bdocument\s*\./g) || []).length, 52, '52 DOM accesses remain inside function bodies');
eq((MODULE.match(/\bsetTimeout\s*\(/g) || []).length, 6, 'six timers remain inside function bodies');
eq((MODULE.match(/\baddEventListener\s*\(/g) || []).length, 6, 'six listener registrations remain inside function bodies');
eq((MODULE.match(/\bfetch\s*\(/g) || []).length, 0, 'Journal UI owns no fetch call');
eq((MODULE.match(/\bttCall\s*\(/g) || []).length, 0, 'Journal UI owns no backend transport call');
eq((MODULE.match(/\blocalStorage\s*\./g) || []).length, 0, 'Journal UI owns no direct localStorage access');
eq((MODULE.match(/\b(?:new\s+)?WebSocket\b/g) || []).length, 0, 'Journal UI owns no WebSocket');

section('5. byte-exact undo and mutation-sensitive negative controls');
const MANUAL_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/journal-manual-import.js'), 'utf8');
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

const preManual = MANUAL_U.undoJournalManualImport(preBackupRestore, MANUAL_MODULE);
const preMigration = MIGRATION_U.undoJournalMigration(preManual, MIGRATION_MODULE);
const preWrite = WRITE_U.undoJournalBackendWriteThrough(preMigration, WRITE_MODULE);
const preRemote = REMOTE_U.undoJournalRemotePersistence(preWrite, REMOTE_MODULE);
const rebuilt = U.undoJournalUi(preRemote, MODULE);
eq(rebuilt, BASE, 'Journal UI undo reconstructs the post-#395 base byte-for-byte');
eq(sha256(rebuilt), U.BASE_SHA256, 'round-trip SHA-256 is the audited base hash');
throws(() => U.undoJournalUi(preRemote, MODULE + ' '), 'module-byte mutant is rejected');
throws(() => U.undoJournalUi(preRemote.replace(UI_TAG, UI_TAG + '\n' + UI_TAG), MODULE),
  'duplicate-tag mutant is rejected');
throws(() => U.undoJournalUi(preRemote.replace(UI_TAG, ''), MODULE), 'missing-tag mutant is rejected');
same(topLevelNames(MODULE + '\nfunction foreignJournalUiOwner(){}'), MANIFEST.concat(['foreignJournalUiOwner']),
  'manifest scanner exposes a foreign top-level owner mutant');
ok(fnCount(INDEX + '\n' + baseSlice, 'runJournalPanel') > 0, 'inline-duplication mutant is visible to zero-residue guard');

section('6. production scope');
const changed = (require('./lib/extraction-change-scope').historicalChangedFiles((args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }), BASE_SHA, __filename) + execFileSync('git', ['diff', '--name-only', 'HEAD'], { cwd: ROOT, encoding: 'utf8' })).trim().split(/\r?\n/).filter(Boolean);
const changedProduction = changed.filter((p) => p === 'index.html' || p.startsWith('js/')).sort();
same(changedProduction, [
  'index.html', 'js/config/strategy-templates.js', MODULE_REL,
  'js/portfolio/backend-full-refresh-validation.js', 'js/portfolio/portfolio-snapshot-fallback.js', 'js/portfolio/portfolio-technical-batch-fetch.js', 'js/ui/rs-skip-breakdown-html.js', 'js/portfolio/portfolio-greeks-freshness.js', 'js/portfolio/portfolio-underlying-fallback-plan.js', 'js/portfolio/portfolio-price-freshness.js', 'js/portfolio/portfolio-missing-underlyings-gate.js', 'js/services/scanner-dxlink-prices.js', 'js/services/rs-quality-check.js', 'js/portfolio/backend-positions-enriched.js', 'js/portfolio/portfolio-option-streamer-diagnostics.js', 'js/services/scanner-dss-chart-load-guard.js', 'js/services/swing-chart-cache-helpers.js', 'js/services/scanner-stock-scoring.js', 'js/ui/scanner-dss-1d-chart.js', 'js/portfolio/portfolio-stale-mark-squeeze-state.js', 'js/services/journal-expiry-audit.js', 'js/portfolio/portfolio-regime-badge-html.js', 'js/portfolio/portfolio-backend-squeeze-extract.js', 'js/portfolio/portfolio-beta-missing-reason.js', 'js/services/option-chain-error-helpers.js', 'js/services/ai-scan-context.js', 'js/services/apex-parity-compare.js', 'js/services/swing-trend-context.js', 'js/services/apex-parity-backend-fetch.js', 'js/services/swing-chart-cache-evaluate.js', 'js/portfolio/portfolio-unrealized-pnl.js', 'js/portfolio/backend-portfolios.js', 'js/portfolio/portfolio-data-fetch.js', 'js/portfolio/portfolio-dxlink-greeks.js', 'js/portfolio/portfolio-expiry-manual.js', 'js/portfolio/portfolio-traffic-light.js', 'js/portfolio/portfolio-vega-monitor.js', 'js/services/scanner-earnings-throttle.js', 'js/services/scanner-ivr-throttle.js', 'js/portfolio/backend-positions-aggregate.js', 'js/portfolio/portfolio-technical-merge.js', 'js/portfolio/portfolio-technical-alignment-debug.js', 'js/services/swing-direction.js', 'js/services/swing-weekly-candles.js', 'js/ui/backend-candle-store-chart.js', 'js/ui/chart-interactions.js', 'js/services/journal-remote-persistence.js',
  'js/services/journal-rich-snapshot.js',
  'js/portfolio/portfolio-backend-candles.js',
  'js/services/journal-snapshot-helpers.js',
  'js/services/journal-snapshot-prefetch.js',
  'js/services/journal-backend-write-through.js', 'js/services/journal-migration.js',
  'js/services/journal-manual-import.js', 'js/ui/journal-backup-restore.js',
  'js/ui/mcx-macro-check.js', 'js/ui/mcx-charts.js', 'js/services/apex-post-auth-init.js', 'js/ui/tt-reconnect.js',
  'js/ui/journal-close-legs.js', 'js/ui/journal-trade-detail.js', 'js/ui/journal-trade-forms.js',
 'js/services/journal-map-audit.js', 'js/services/dxlink-greeks-fetch.js', 'js/portfolio/portfolio-technical-parity.js', 'js/portfolio/portfolio-spy-price.js', 'js/services/apex-storage-recovery.js', 'js/portfolio/portfolio-leg-quantity.js'].sort(), 'production footprint is index.html, Journal UI, and the module of every layer cut after it — the list above is the enumeration, so the message does not repeat it');
ok(!changed.some((p) => p.startsWith('.github/') || p.startsWith('scripts/')),
  'no workflow or bootstrap script changed');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
console.log('JOURNAL UI BOUNDARY CONTRACT: OK');
