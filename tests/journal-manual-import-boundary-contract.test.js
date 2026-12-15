'use strict';

// Permanent boundary contract for the Journal Manual Import classic service.
// It proves byte identity against the merged #403 audit, declarations-only
// ownership, classic load order, unchanged inline window-exposure timing,
// runtime import behavior, exact undo, and separation from Backup/Restore UI.

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
const APP_LOADER = require('./lib/load-app-source.js');
const { maskLiterals, scanTopLevelDeclarations } = require('./lib/eic-contract-guards.js');

const ROOT = path.resolve(__dirname, '..');
const BASE_SHA = '47391e8522c2d7a0c27b853d12d87350754a38b9';
const BASE_TREE = '4510c2abf604eb781216571772f115b9f8a2ac16';
const AUDIT_REL = 'tests/temporary-journal-manual-import-audit.test.js';
const MODULE_REL = 'js/services/journal-manual-import.js';
const MODULE_TAG = '<script src="./js/services/journal-manual-import.js"></script>';
const CONTRACT_REL = 'tests/journal-manual-import-boundary-contract.test.js';
const UNDO_REL = 'tests/lib/journal-manual-import-undo.js';
const MIGRATION_TAG = '<script src="./js/services/journal-migration.js"></script>';
const INLINE_OPEN = '<script>\n// ═══════════════════════════════════════════════════════════════\n// CONFIGURATION';

const MANUAL_MARKER =
  '// ── Manual, console-only cross-host Journal trade import ──────────────────────\n';
const BACKUP_MARKER =
  '// ══════════════════════════════════════════════════════════════\n' +
  '// BACKUP / RESTORE PANEL\n';
const EXPOSURE_PREFIX = 'try {\n  window.apexImportJournalTradesJson = apexImportJournalTradesJson;\n';

const EXPECTED_SHAPE = [
  { name: '_journalImportPayload', form: 'function', isAsync: false, chars: 379 },
  { name: '_journalRepairPortfolioIdRemote', form: 'function', isAsync: true, chars: 369 },
  { name: 'apexImportJournalTradesJson', form: 'function', isAsync: true, chars: 4413 },
];
const EXPECTED_DEPENDENCIES = [
  'Array',
  'BACKEND',
  'JSON',
  'Object',
  'S',
  'String',
  '_activeView',
  '_jSyncJournalFromBackend',
  '_resolveTradePortfolioId',
  '_tradeForBackend',
  'console',
  'encodeURIComponent',
  'jSaveRemote',
  'renderPortfolioView',
  'showToast',
  'ttCall',
];

const INDEX = require('./lib/portfolio-unrealized-pnl-undo.js').historicalShippedIndex(APP_LOADER.loadIndexHtml());
const CANDLE_CHART_U = require('./lib/backend-candle-store-chart-undo.js');
const TRAFFIC_LIGHT_U = require('./lib/portfolio-traffic-light-undo.js');
const EXPIRY_MANUAL_U = require('./lib/portfolio-expiry-manual-undo.js');
const BACKEND_PORTFOLIOS_U = require('./lib/backend-portfolios-undo.js');
const CANDLE_CHART_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/backend-candle-store-chart.js'), 'utf8');
const TRAFFIC_LIGHT_MODULE = fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-traffic-light.js'), 'utf8');
const EXPIRY_MANUAL_MODULE = fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-expiry-manual.js'), 'utf8');
const BACKEND_PORTFOLIOS_MODULE = fs.readFileSync(path.join(ROOT, 'js/portfolio/backend-portfolios.js'), 'utf8');
const PORTFOLIO_U = require('./lib/portfolio-data-fetch-undo.js');
const TRADE_DETAIL_U = require('./lib/journal-trade-detail-undo.js');
const TRADE_FORMS_U = require('./lib/journal-trade-forms-undo.js');
const CLOSE_LEGS_U = require('./lib/journal-close-legs-undo.js');
const TT_RECONNECT_U = require('./lib/tt-reconnect-undo.js');
const APEX_POST_AUTH_U = require('./lib/apex-post-auth-init-undo.js');
const MCX_CHARTS_U = require('./lib/mcx-charts-undo.js');
const MCX_MACRO_CHECK_U = require('./lib/mcx-macro-check-undo.js');
const BACKUP_RESTORE_U = require('./lib/journal-backup-restore-undo.js');
const PORTFOLIO_MODULE = fs.readFileSync(path.join(ROOT, 'js/portfolio/portfolio-data-fetch.js'), 'utf8');
const TRADE_DETAIL_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/journal-trade-detail.js'), 'utf8');
const TRADE_FORMS_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/journal-trade-forms.js'), 'utf8');
const CLOSE_LEGS_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/journal-close-legs.js'), 'utf8');
const TT_RECONNECT_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/tt-reconnect.js'), 'utf8');
const APEX_POST_AUTH_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/apex-post-auth-init.js'), 'utf8');
const MCX_CHARTS_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/mcx-charts.js'), 'utf8');
const MCX_MACRO_CHECK_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/mcx-macro-check.js'), 'utf8');
const BACKUP_RESTORE_MODULE = fs.readFileSync(path.join(ROOT, 'js/ui/journal-backup-restore.js'), 'utf8');
// Backup/Restore is the seventh Journal owner and was extracted after this one.
// Undoing it yields the index exactly as THIS extraction shipped it, so every
// Manual-Import-layer assertion below stays pinned to its own byte identity.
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
// No assertions here: this peel runs before the harness is initialised. The
// undo helper verifies the reconstruction's length and SHA-256 itself and
// throws on any mismatch, so the hop is proved rather than assumed.
const preApexPostAuth = APEX_POST_AUTH_U.undoApexPostAuthInit(preTtReconnect, APEX_POST_AUTH_MODULE);
const preMcxCharts = MCX_CHARTS_U.undoMcxCharts(preApexPostAuth, MCX_CHARTS_MODULE);
const preMcxMacroCheck = MCX_MACRO_CHECK_U.undoMcxMacroCheck(preMcxCharts, MCX_MACRO_CHECK_MODULE);
const POST_MANUAL_INDEX = BACKUP_RESTORE_U.undoJournalBackupRestore(preMcxMacroCheck, BACKUP_RESTORE_MODULE);
const MODULE = fs.readFileSync(path.join(ROOT, MODULE_REL), 'utf8');
const U = require('./lib/journal-manual-import-undo.js');
const MIGRATION_U = require('./lib/journal-migration-undo.js');
const MIGRATION_MODULE = fs.readFileSync(path.join(ROOT, 'js/services/journal-migration.js'), 'utf8');
const BASE = execFileSync('git', ['show', BASE_SHA + ':index.html'], {
  cwd: ROOT,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
});
const manualAt = BASE.indexOf(MANUAL_MARKER);
const backupAt = BASE.indexOf(BACKUP_MARKER);
const inlineCloseAt = BASE.indexOf('</script>', backupAt);
const indexDeclarations = scanTopLevelDeclarations(BASE);
const lastDeclaration = indexDeclarations.find((entry) => entry.name === 'apexImportJournalTradesJson');
const candidateEnd = lastDeclaration.end + 2; // Include the closing brace and its LF.
const exposureEnd = backupAt - 1; // Keep one separator LF with Backup/Restore.
const CANDIDATE = BASE.slice(manualAt, candidateEnd);
const EXPOSURE = BASE.slice(candidateEnd, exposureEnd);
const WHOLE_MANUAL = BASE.slice(manualAt, exposureEnd);
const BACKUP_ONLY = BASE.slice(backupAt, inlineCloseAt);
const currentExposureAt = POST_MANUAL_INDEX.indexOf(EXPOSURE_PREFIX);
const currentBackupAt = POST_MANUAL_INDEX.indexOf(BACKUP_MARKER);

const APP_PARTS = APP_LOADER.loadOrderedScriptSources()
  .filter((part) => part.isAppJs && part.code != null)
  .map((part) => ({
    name: part.kind === 'inline' ? 'index.html:inline' : part.src,
    code: part.src === './js/services/journal-manual-import.js' ? '\n' : part.code,
  }));
const OUTSIDE_APP = APP_PARTS.map((part) => part.code).join('\n');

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
function changedPaths() {
  const committed = require('./lib/extraction-change-scope').historicalChangedFiles((args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }), BASE_SHA, __filename).trim().split(/\r?\n/).filter(Boolean);
  const statusOutput = execFileSync('git', ['status', '--porcelain=v1', '--untracked-files=all'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const status = statusOutput.split(/\r?\n/).filter(Boolean).map((line) => line.slice(3));
  return Array.from(new Set(committed.concat(status))).sort();
}
function topLevelShape(source) {
  return scanTopLevelDeclarations(source).map((entry) => ({
    name: entry.name,
    form: entry.form,
    isAsync: entry.isAsync,
    chars: entry.chars,
  }));
}
function topLevelResidue(source) {
  const declarations = scanTopLevelDeclarations(source);
  const chars = Array.from(source);
  declarations.forEach((entry) => {
    for (let i = entry.start; i <= entry.end; i++) chars[i] = ' ';
  });
  return chars.join('')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim();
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
  const commaDeclarationRe = /,\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g;
  while ((match = commaDeclarationRe.exec(masked))) declared.add(match[1]);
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

function directEffects(source) {
  const masked = maskLiterals(source);
  const patterns = {
    document: /\bdocument\s*\./g,
    fetch: /\bfetch\s*\(/g,
    ttCall: /\bttCall\s*\(/g,
    jSaveRemote: /\bjSaveRemote\s*\(/g,
    sync: /\b_jSyncJournalFromBackend\s*\(/g,
    render: /\brenderPortfolioView\s*\(/g,
    toast: /\bshowToast\s*\(/g,
    setTimeout: /\bsetTimeout\s*\(/g,
    setInterval: /\bsetInterval\s*\(/g,
    WebSocket: /\b(?:new\s+)?WebSocket\b/g,
    addEventListener: /\baddEventListener\s*\(/g,
    localStorage: /\blocalStorage\s*\./g,
    window: /\bwindow\s*\./g,
    confirm: /\b(?:window\.)?confirm\s*\(/g,
  };
  return Object.fromEntries(Object.entries(patterns).map(([name, re]) => [
    name,
    (masked.match(re) || []).length,
  ]));
}

function ownerDeclarationCounts(source) {
  const masked = maskLiterals(source);
  return {
    payload: (masked.match(/^\s*function\s+_journalImportPayload\s*\(/gm) || []).length,
    repair: (masked.match(/^\s*async\s+function\s+_journalRepairPortfolioIdRemote\s*\(/gm) || []).length,
    importJson: (masked.match(/^\s*async\s+function\s+apexImportJournalTradesJson\s*\(/gm) || []).length,
  };
}

function loadCandidate(source) {
  const sandbox = {};
  try {
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { filename: MODULE_REL });
    return { ok: true, error: null, sandbox };
  } catch (error) {
    return { ok: false, error: String(error && error.message || error), sandbox };
  }
}

function observeTopLevel(source) {
  const events = [];
  const sandbox = {
    window: {},
    console: {
      log() { events.push('console.log'); },
      warn() { events.push('console.warn'); },
      error() { events.push('console.error'); },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'manual-import-strategy.js' });
  if (Object.prototype.hasOwnProperty.call(sandbox.window, 'apexImportJournalTradesJson')) {
    events.unshift('window.apexImportJournalTradesJson');
  }
  return events;
}

function boundaryViolations(source, outsideSource) {
  const violations = [];
  if (JSON.stringify(topLevelShape(source)) !== JSON.stringify(EXPECTED_SHAPE)) violations.push('manifest');
  if (JSON.stringify(freeIdentifiers(source)) !== JSON.stringify(EXPECTED_DEPENDENCIES)) violations.push('dependencies');
  if (topLevelResidue(source) !== '') violations.push('top-level-effect');
  const effects = directEffects(source);
  const forbidden = [
    'document', 'fetch', 'setTimeout', 'setInterval', 'WebSocket',
    'addEventListener', 'localStorage', 'window', 'confirm',
  ];
  if (forbidden.some((name) => effects[name] !== 0)) violations.push('foreign-direct-effect');
  if (effects.ttCall !== 3 || effects.jSaveRemote !== 1 || effects.sync !== 1 ||
      effects.render !== 1 || effects.toast !== 1) violations.push('delegation-shape');
  if (maskLiterals(source).includes('jMigrateApexTradesToBackend')) violations.push('migration-coupling');
  if (source.includes(EXPOSURE_PREFIX) || source.includes(BACKUP_MARKER)) violations.push('owner-overreach');
  const later = ownerDeclarationCounts(outsideSource);
  if (later.payload !== 0 || later.repair !== 0 || later.importJson !== 0) violations.push('competing-owner');
  if (!loadCandidate(source).ok) violations.push('load-contract');
  return violations;
}

function moduleOrderViolations(html) {
  const violations = [];
  if (countLiteral(html, MODULE_TAG) !== 1) violations.push('tag-count');
  const migrationAt = html.indexOf(MIGRATION_TAG);
  const futureAt = html.indexOf(MODULE_TAG);
  const inlineAt = html.indexOf(INLINE_OPEN);
  if (!(migrationAt >= 0 && migrationAt < futureAt && futureAt < inlineAt)) violations.push('load-order');
  if (countLiteral(html, MIGRATION_TAG + '\n' + MODULE_TAG + '\n<script>') !== 1) {
    violations.push('adjacency');
  }
  const tags = APP_LOADER.parseScriptTags(html)
    .filter((entry) => entry.src === './js/services/journal-manual-import.js');
  if (tags.length !== 1 || tags[0].attrs.trim() !== 'src="./js/services/journal-manual-import.js"') {
    violations.push('classic-tag');
  }
  return violations;
}

console.log('JOURNAL MANUAL-IMPORT BOUNDARY CONTRACT');
console.log('base=' + BASE_SHA);

section('1. Pinned post-#403 base and exact extracted artifacts');
eq(execFileSync('git', ['rev-parse', BASE_SHA + '^{commit}'], {
  cwd: ROOT, encoding: 'utf8',
}).trim(), BASE_SHA, 'merged #403 audit base resolves exactly');
eq(execFileSync('git', ['rev-parse', BASE_SHA + '^{tree}'], {
  cwd: ROOT, encoding: 'utf8',
}).trim(), BASE_TREE, 'merged #403 audit tree resolves exactly');
eq(BASE.length, 1951961, 'base index UTF-16 length is pinned');
eq(sha256(BASE), 'fe514b8183fc8fbde428062ad050bf7f78577dd32a887025ed9caf1fddb566c4',
  'base index SHA-256 is pinned');
eq(POST_MANUAL_INDEX.length, 1944246, 'extracted index UTF-16 length is exact');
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
// pinned, one layer down, on the peeled preMcxCharts reconstruction.
eq(preMcxCharts.length, 1928890, 'post-MCX-macro-check index UTF-16 length is still pinned');
eq(sha256(preMcxCharts), '00ffa331d568b3b81b1f5993a3a347adc4e6c8088de8be113048f85f9ba64d96',
  'post-MCX-macro-check index SHA-256 is still pinned');
// The post-Backup/Restore document is still pinned, one layer further down,
// on the peeled preMcxMacroCheck reconstruction.
eq(preMcxMacroCheck.length, 1933458, 'post-Backup/Restore index UTF-16 length is still pinned');
eq(sha256(preMcxMacroCheck), '71064f2cb772a0555d5abcf14496e9c87830e1974be1544dcc08ec841047e529',
  'post-Backup/Restore index SHA-256 is still pinned');
eq(countLiteral(INDEX, '<script src="./js/ui/mcx-macro-check.js"></script>'), 1,
  'the MCX macro-check owner loads exactly once in the current index');
eq(countLiteral(INDEX, '<script src="./js/ui/journal-backup-restore.js"></script>'), 1,
  'the seventh Journal owner loads exactly once in the current index');
eq(sha256(POST_MANUAL_INDEX), '0bc8f2904a47b84a345ca9c35a18c17208082c7f447fe358d3dd19cd2dba4790',
  'extracted index SHA-256 is the audited prediction');
eq(MODULE, CANDIDATE, 'module is byte-identical to the audited declaration slice');

section('2. Exact residual boundaries and ownership shape');
eq(countLiteral(BASE, MANUAL_MARKER), 1, 'manual-import marker is unique in the audit base');
eq(countLiteral(POST_MANUAL_INDEX, MANUAL_MARKER), 0, 'manual-import declaration marker has zero inline residue');
eq(countLiteral(POST_MANUAL_INDEX, BACKUP_MARKER), 1, 'Backup/Restore marker is unique');
ok(manualAt >= 0 && manualAt < candidateEnd && candidateEnd < backupAt && backupAt < inlineCloseAt,
  'physical order is declarations -> exposure glue -> Backup/Restore UI');
eq(manualAt, 1932685, 'candidate starts at exact post-#402 offset');
eq(candidateEnd, 1940463, 'candidate ends at exact post-#402 offset');
eq(lineAt(BASE, manualAt), 34030, 'candidate starts on line 34030 of the audit base');
eq(lineAt(BASE, candidateEnd), 34170, 'candidate ends on line 34170 of the audit base');
eq(MODULE.length, 7778, 'module has exact UTF-16 length');
eq(Buffer.byteLength(MODULE, 'utf8'), 7840, 'module has exact UTF-8 byte length');
eq(sha256(MODULE), 'fc4ba6dcbe9869c99018754a870172f4ac9a24463964bf51a3061fe5c0918536',
  'module byte identity is pinned');
ok(MODULE.endsWith('  return report;\n}\n'), 'module ends with the complete async importer and one LF');
eq(topLevelShape(MODULE), EXPECTED_SHAPE,
  'module owns exactly three declarations with pinned forms and sizes');
eq(topLevelResidue(MODULE), '',
  'module is declarations plus comments/whitespace only: no executable top-level residue');

section('3. Window strategy is derived, not assumed');
eq(EXPOSURE.length, 625, 'inline window/bootstrap glue has exact UTF-16 length');
eq(sha256(EXPOSURE), 'a7f3e7b14bc08a333e52b038b62c0f796cb7fdc4f4c5c3df3941e717c47b3051',
  'inline window/bootstrap glue byte identity is pinned');
ok(EXPOSURE.startsWith(EXPOSURE_PREFIX), 'exposure slice starts at the explicit window assignment');
ok(topLevelResidue(WHOLE_MANUAL).includes('window.apexImportJournalTradesJson = apexImportJournalTradesJson') &&
   topLevelResidue(WHOLE_MANUAL).includes('console.log('),
  'moving the whole adjacent block would also move the executable window/log exposure glue');
eq(observeTopLevel(MODULE), [], 'declarations-only module performs zero load-time action');
eq(observeTopLevel(WHOLE_MANUAL), ['window.apexImportJournalTradesJson', 'console.log'],
  'whole-block strategy advances one window write and one console log into the module');
eq(directEffects(EXPOSURE).window, 1, 'exposure glue owns exactly one window write');
eq((maskLiterals(EXPOSURE).match(/\bconsole\s*\.\s*log\s*\(/g) || []).length, 1,
  'exposure glue owns exactly one availability log');
eq(POST_MANUAL_INDEX.slice(currentExposureAt, currentBackupAt - 1), EXPOSURE,
  'exposure glue remains byte-exactly inline after extraction');
eq(POST_MANUAL_INDEX.slice(currentBackupAt, currentBackupAt + BACKUP_MARKER.length), BACKUP_MARKER,
  'the adjacent Backup/Restore marker remains byte-exact');

const indexWithoutCandidate = BASE.slice(0, manualAt) + BASE.slice(candidateEnd);
const EXTRACTED_INDEX = indexWithoutCandidate.replace(
  MIGRATION_TAG + '\n<script>',
  MIGRATION_TAG + '\n' + MODULE_TAG + '\n<script>'
);
eq(EXTRACTED_INDEX, POST_MANUAL_INDEX, 'audited extraction algorithm reproduces the shipped index byte-for-byte');
eq(countLiteral(POST_MANUAL_INDEX, EXPOSURE_PREFIX), 1, 'inline monolith retains the exposure exactly once');
eq(moduleOrderViolations(POST_MANUAL_INDEX), [],
  'classic service loads after Migration and immediately before the inline monolith');
const extractedWithoutTag = POST_MANUAL_INDEX.replace(MODULE_TAG + '\n', '');
eq(extractedWithoutTag.slice(0, manualAt) + MODULE + extractedWithoutTag.slice(manualAt), BASE,
  'tag removal plus byte-exact declaration insertion reconstructs #403');

section('4. Dependency, side-effect, and consumer boundary');
eq(freeIdentifiers(MODULE), EXPECTED_DEPENDENCIES,
  'module call-time dependency inventory is exact');
eq(directEffects(MODULE), {
  document: 0,
  fetch: 0,
  ttCall: 3,
  jSaveRemote: 1,
  sync: 1,
  render: 1,
  toast: 1,
  setTimeout: 0,
  setInterval: 0,
  WebSocket: 0,
  addEventListener: 0,
  localStorage: 0,
  window: 0,
  confirm: 0,
}, 'owner delegates transport/sync/render/toast and owns no DOM, raw fetch, storage, timer, listener, or window primitive');
eq(ownerDeclarationCounts(OUTSIDE_APP), { payload: 0, repair: 0, importJson: 0 },
  'no competing declaration remains elsewhere after the simulated cut');
eq(externalUsage('_journalImportPayload'), [], 'payload helper has no outside consumer');
eq(externalUsage('_journalRepairPortfolioIdRemote'), [], 'repair helper has no outside consumer');
eq(externalUsage('apexImportJournalTradesJson'), [{ where: 'index.html:inline', refs: 2 }],
  'public importer is consumed only by its inline window exposure (property plus value)');
eq((maskLiterals(OUTSIDE_APP).match(/(?<![A-Za-z0-9_$.])apexImportJournalTradesJson\s*\(/g) || []).length, 0,
  'application source outside the owner never auto-invokes the manual importer');
ok(!maskLiterals(MODULE).includes('jMigrateApexTradesToBackend'),
  'manual importer has zero coupling to automatic Journal Migration');
const load = loadCandidate(MODULE);
ok(load.ok, 'module evaluates before its call-time dependencies exist: ' + load.error);
eq(typeof load.sandbox.apexImportJournalTradesJson, 'function', 'classic evaluation exposes the importer declaration');

section('5. Existing behavioral proof is loader-aware and green');
const runtimeTest = fs.readFileSync(path.join(ROOT, 'tests/journal-import-json.test.js'), 'utf8');
ok(runtimeTest.includes("require('./lib/load-app-source').loadAppJavaScriptSource()"),
  'existing 63-assertion runtime suite reconstructs external classic modules through the loader');
const runtimeOutput = execFileSync(process.execPath, ['tests/journal-import-json.test.js'], {
  cwd: ROOT,
  encoding: 'utf8',
  maxBuffer: 4 * 1024 * 1024,
});
ok(runtimeOutput.includes('ALL PASSED (63 assertions)'),
  'existing import/repair/duplicate/normalization/non-destructive runtime contract is green');

section('6. Adjacent Backup/Restore is a rejected separate owner');
eq(WHOLE_MANUAL.length, 8403, 'whole adjacent manual block length is pinned');
eq(sha256(WHOLE_MANUAL), 'a8eef486e6ac6e3bf2b6ff5e97ccff2a6ef9a0d83e19aee9b8eeff3074f7943b',
  'whole adjacent manual block identity is pinned');
eq(WHOLE_MANUAL, CANDIDATE + EXPOSURE, 'manual block partitions exactly into declarations plus exposure glue');
eq(BACKUP_ONLY.length, 10846, 'Backup/Restore adjacent slice length is pinned');
eq(sha256(BACKUP_ONLY), '62f04ee1e720eb098b9d17e4a1fdeff90d1b5ccbbbc12d564ce558ce175fc1c2',
  'Backup/Restore adjacent byte identity is pinned');
eq(topLevelShape(BACKUP_ONLY).map((entry) => entry.name), [
  'showBackupPanel', 'closeBackupPanel', 'loadBackupList', '_bkFmtBytes', '_bkFmtDate',
  'renderBackupList', 'createBackup', 'restoreBackup', 'deleteBackup',
], 'Backup/Restore owns nine separate UI/transport declarations');
eq(directEffects(BACKUP_ONLY).document, 9, 'Backup/Restore owns its DOM mutations');
eq(directEffects(BACKUP_ONLY).setTimeout, 4, 'Backup/Restore owns delayed status/recheck timers');
eq(directEffects(BACKUP_ONLY).confirm, 3, 'Backup/Restore owns destructive-action confirmations');
eq(boundaryViolations(MODULE, OUTSIDE_APP), [],
  'selected declarations-only owner passes every semantic boundary gate');

section('7. Extraction fallout inventory');
const contractsToAdvance = [
  'tests/backend-directional-adapter-boundary-contract.test.js',
  'tests/backend-directional-preview-boundary-contract.test.js',
  'tests/backend-directional-snapshot-boundary-contract.test.js',
  'tests/backend-scanner-snapshot-ui-boundary-contract.test.js',
  'tests/journal-backend-write-through-boundary-contract.test.js',
  'tests/journal-core-boundary-contract.test.js',
  'tests/journal-migration-boundary-contract.test.js',
  'tests/journal-remote-persistence-boundary-contract.test.js',
  'tests/journal-ui-boundary-contract.test.js',
  'tests/mcx-backend-candles-boundary-contract.test.js',
  'tests/mcx-market-context-boundary-contract.test.js',
  'tests/mcx-regime-policy-boundary-contract.test.js',
  'tests/mcx-vix-market-context-boundary-contract.test.js',
  'tests/pess-extraction-boundary-contract.test.js',
  'tests/pretrade-risk-modal-boundary-contract.test.js',
  'tests/pretrade-risk-rules-boundary-contract.test.js',
  'tests/pretrade-technicals-boundary-contract.test.js',
  'tests/sfs-extraction-boundary-contract.test.js',
];
for (const rel of contractsToAdvance) {
  const source = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  ok(source.includes('journal-manual-import.js') ||
     source.includes('journal-manual-import\\.js') ||
     source.includes('six Journal owners') ||
     source.includes('journal-backup-restore.js') ||
     source.includes('journal-backup-restore\\.js') ||
     source.includes('seven Journal owners'),
     rel + ' recognizes the sixth or seventh Journal owner, or the current classic-script tail');
}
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
eq(preMcxCharts.length, MCX_CHARTS_U.BASE_CHARS,
  'peeling the MCX charts layer reaches the pinned post-#406 index length');
eq(sha256(preMcxCharts), MCX_CHARTS_U.BASE_SHA256,
  'peeling the MCX charts layer reaches the pinned post-#406 index hash');
ok(MCX_CHARTS_U.isApplied(preApexPostAuth),
  'the post-#409 document really does carry the MCX charts layer being peeled');
ok(!MCX_CHARTS_U.isApplied(preMcxCharts),
  'the peeled document no longer carries the MCX charts tag');
eq(preMcxMacroCheck.length, MCX_MACRO_CHECK_U.BASE_CHARS,
  'peeling the MCX macro-check layer reaches the pinned post-#405 index length');
eq(sha256(preMcxMacroCheck), MCX_MACRO_CHECK_U.BASE_SHA256,
  'peeling the MCX macro-check layer reaches the pinned post-#405 index hash');
ok(MCX_MACRO_CHECK_U.isApplied(preMcxCharts),
  'the charts-peeled index really does carry the MCX macro-check layer being peeled');
ok(!MCX_MACRO_CHECK_U.isApplied(preMcxMacroCheck),
  'the peeled document no longer carries the MCX macro-check tag');
ok(fs.readFileSync(path.join(ROOT, 'tests/lib/post-journal-mcx-pr3-undo.js'), 'utf8')
  .includes('undoJournalManualImport'),
  'cumulative historical helper starts by undoing Manual Import');

section('8. Byte-exact undo and mutation-sensitive negative controls');
const rebuilt = U.undoJournalManualImport(POST_MANUAL_INDEX, MODULE);
eq(rebuilt, BASE, 'Manual Import undo reconstructs merged #403 byte-for-byte');
eq(sha256(rebuilt), U.BASE_SHA256, 'round-trip SHA-256 is the audited base hash');
const preMigration = MIGRATION_U.undoJournalMigration(rebuilt, MIGRATION_MODULE);
eq(preMigration.length, MIGRATION_U.BASE_CHARS, 'cumulative undo reaches the pre-Migration base');
eq(sha256(preMigration), MIGRATION_U.BASE_SHA256, 'cumulative undo hash matches the pre-Migration base');
assert.throws(() => U.undoJournalManualImport(POST_MANUAL_INDEX, MODULE + ' '), /MODULE_IDENTITY/);
pass++;
assert.throws(() => U.undoJournalManualImport(POST_MANUAL_INDEX.replace(MODULE_TAG, MODULE_TAG + '\n' + MODULE_TAG), MODULE),
  /TAG_IDENTITY/);
pass++;
assert.throws(() => U.undoJournalManualImport(POST_MANUAL_INDEX.replace(MODULE_TAG, ''), MODULE), /TAG_IDENTITY/);
pass++;

ok(boundaryViolations(MODULE.replace(
  /function _journalImportPayload[\s\S]*?\n}\n\n\/\/ PUT/,
  '// PUT'
), OUTSIDE_APP).includes('manifest'), 'missing payload-helper mutant is rejected');
ok(boundaryViolations(
  MODULE.replace(
    'async function apexImportJournalTradesJson',
    'async function apexImportJournalTradesJsonV2'
  ), OUTSIDE_APP
).includes('manifest'), 'renamed public importer mutant is rejected');
ok(boundaryViolations(MODULE + '\ndocument.body;\n', OUTSIDE_APP).includes('top-level-effect'),
  'foreign top-level DOM mutant is rejected');
ok(boundaryViolations(MODULE + EXPOSURE, OUTSIDE_APP).includes('owner-overreach'),
  'whole-block/window-exposure strategy is rejected');
ok(boundaryViolations(MODULE + '\n' + BACKUP_ONLY, OUTSIDE_APP).includes('owner-overreach'),
  'Backup/Restore overreach mutant is rejected');
ok(boundaryViolations(
  MODULE,
  OUTSIDE_APP + '\nasync function apexImportJournalTradesJson() {}\n'
).includes('competing-owner'), 'competing later importer owner mutant is rejected');
ok(sha256(MODULE.replace('var imported = 0', 'var imported = 1')) !== sha256(MODULE),
  'same-length behavior mutation is rejected by the identity pin');
ok(moduleOrderViolations(POST_MANUAL_INDEX.replace(MODULE_TAG + '\n', '')).includes('tag-count'),
  'missing module tag mutant is rejected');
ok(moduleOrderViolations(POST_MANUAL_INDEX.replace(MODULE_TAG, MODULE_TAG + '\n' + MODULE_TAG))
  .includes('tag-count'), 'duplicate module tag mutant is rejected');
ok(moduleOrderViolations(POST_MANUAL_INDEX.replace(
  MIGRATION_TAG + '\n' + MODULE_TAG,
  MODULE_TAG + '\n' + MIGRATION_TAG
)).includes('load-order'), 'Manual-Import-before-Migration mutant is rejected');
ok(moduleOrderViolations(POST_MANUAL_INDEX.replace(MODULE_TAG, MODULE_TAG.replace('>', ' defer>')))
  .includes('classic-tag'), 'deferred module tag mutant is rejected');

section('9. Exact production scope');
const changed = changedPaths();
const changedProduction = changed.filter((rel) => rel === 'index.html' || rel.startsWith('js/'));
eq(changedProduction, ['index.html', 'js/config/strategy-templates.js', 'js/portfolio/backend-full-refresh-validation.js', 'js/portfolio/portfolio-snapshot-fallback.js', 'js/portfolio/portfolio-technical-batch-fetch.js', 'js/ui/rs-skip-breakdown-html.js', 'js/portfolio/portfolio-greeks-freshness.js', 'js/portfolio/portfolio-underlying-fallback-plan.js', 'js/portfolio/portfolio-price-freshness.js', 'js/portfolio/portfolio-missing-underlyings-gate.js', 'js/services/scanner-dxlink-prices.js', 'js/services/rs-quality-check.js', 'js/portfolio/backend-positions-enriched.js', 'js/portfolio/portfolio-option-streamer-diagnostics.js', 'js/services/scanner-dss-chart-load-guard.js', 'js/services/swing-chart-cache-helpers.js', 'js/services/scanner-stock-scoring.js', 'js/ui/scanner-dss-1d-chart.js', 'js/portfolio/portfolio-stale-mark-squeeze-state.js', 'js/services/journal-expiry-audit.js', 'js/portfolio/portfolio-regime-badge-html.js', 'js/portfolio/portfolio-backend-squeeze-extract.js', 'js/portfolio/portfolio-beta-missing-reason.js', 'js/services/option-chain-error-helpers.js', 'js/services/ai-scan-context.js', 'js/services/apex-parity-compare.js', 'js/services/swing-trend-context.js', 'js/services/apex-parity-backend-fetch.js', 'js/services/swing-chart-cache-evaluate.js', 'js/portfolio/portfolio-unrealized-pnl.js', 'js/portfolio/backend-portfolios.js', 'js/portfolio/portfolio-backend-candles.js', 'js/portfolio/portfolio-data-fetch.js', 'js/portfolio/portfolio-dxlink-greeks.js', 'js/portfolio/portfolio-expiry-manual.js', 'js/portfolio/portfolio-traffic-light.js', 'js/portfolio/portfolio-vega-monitor.js', 'js/services/apex-post-auth-init.js', MODULE_REL, 'js/services/journal-rich-snapshot.js', 'js/services/journal-snapshot-helpers.js', 'js/services/journal-snapshot-prefetch.js', 'js/services/scanner-earnings-throttle.js', 'js/services/scanner-ivr-throttle.js', 'js/portfolio/backend-positions-aggregate.js', 'js/portfolio/portfolio-technical-merge.js', 'js/portfolio/portfolio-technical-alignment-debug.js', 'js/services/swing-direction.js', 'js/services/swing-weekly-candles.js', 'js/ui/backend-candle-store-chart.js', 'js/ui/chart-interactions.js', 'js/ui/journal-backup-restore.js', 'js/ui/journal-close-legs.js', 'js/ui/journal-trade-detail.js', 'js/ui/journal-trade-forms.js', 'js/ui/mcx-charts.js', 'js/ui/mcx-macro-check.js', 'js/ui/tt-reconnect.js', 'js/services/journal-map-audit.js', 'js/services/dxlink-greeks-fetch.js', 'js/portfolio/portfolio-technical-parity.js', 'js/portfolio/portfolio-spy-price.js', 'js/services/apex-storage-recovery.js', 'js/portfolio/portfolio-leg-quantity.js'].sort(),
  'production footprint is exactly index.html plus the Journal Manual Import, Backup/Restore, MCX charts, MCX macro-check and Apex post-auth owners');
ok(changed.indexOf(CONTRACT_REL) >= 0, 'permanent Manual Import contract is part of the change');
ok(changed.indexOf(UNDO_REL) >= 0, 'byte-exact Manual Import undo helper is part of the change');
ok(changed.indexOf(AUDIT_REL) >= 0, 'temporary audit removal is visible in the change set');
ok(!changed.some((rel) => rel.startsWith('.github/')),
  'no workflow or bootstrap script changed');

const report = {
  base: {
    commit: BASE_SHA,
    tree: BASE_TREE,
    indexChars: BASE.length,
    indexSha256: sha256(BASE),
  },
  selected: {
    module: MODULE_REL,
    strategy: 'declarations-only; keep window exposure inline',
    start: manualAt,
    end: candidateEnd,
    startLine: lineAt(BASE, manualAt),
    endLine: lineAt(BASE, candidateEnd),
    chars: MODULE.length,
    sha256: sha256(MODULE),
    owners: EXPECTED_SHAPE.map((entry) => entry.name),
    externalConsumers: externalUsage('apexImportJournalTradesJson'),
  },
  retainedInline: {
    role: 'window exposure and availability log at unchanged inline-evaluation timing',
    chars: EXPOSURE.length,
    sha256: sha256(EXPOSURE),
  },
  rejected: {
    wholeManualBlock: 'would advance one window write and one console log into module evaluation',
    backupPanel: 'separate DOM UI, destructive confirmation, timers, and backup transport owner',
  },
  extractionContract: {
    productionFiles: ['index.html', MODULE_REL],
    permanentContract: CONTRACT_REL,
    undoHelper: UNDO_REL,
    indexChars: POST_MANUAL_INDEX.length,
    indexSha256: sha256(POST_MANUAL_INDEX),
    contractsToAdvance,
    loaderAwareConsumer: 'tests/journal-import-json.test.js',
  },
};

console.log('\nJOURNAL_MANUAL_IMPORT_BOUNDARY_BEGIN');
console.log(JSON.stringify(report, null, 2));
console.log('JOURNAL_MANUAL_IMPORT_BOUNDARY_END');
console.log('\n' + pass + ' assertions passed');
console.log('JOURNAL_MANUAL_IMPORT_BOUNDARY_OK');
