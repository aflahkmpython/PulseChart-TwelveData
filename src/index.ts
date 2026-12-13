/** PulseChart public entry. Import only from this module (package root); internal paths are not a stable API. */
export const packageName = "pulsechart" as const;

export type { Candle, Tick, Gap, Timeframe } from "./core/types";
export type { FeedAdapter } from "./feed/types";
export { TickAggregator, bucketStart } from "./core/aggregate";
export { SeriesStore, validateCandle } from "./core/series-store";
export { TimeScale, PriceScale, timeframeMs } from "./core/scales";
export { ChartState } from "./core/state";
export { detectGaps, transitionGap } from "./core/gaps";
export { candleGeometry, gapOverlays, crosshair, chartPlot, volumePanel, candleChange, tooltipBox } from "./core/geometry";
export { aggregateCandles } from "./core/timeframe";
export { analyzeRange,exportAnalytics } from "./core/analytics";
export type { RangeAnalytics,AnalyticalSnapshot } from "./core/analytics";
export { DataIntegrity } from "./core/integrity";
export type { DataHealth,IntegrityEvent,ConnectionHealth } from "./core/integrity";
export type { TimeRange, PriceRange } from "./core/scales";
export type { ChartSnapshot } from "./core/state";
export type { ExpectedSession } from "./core/gaps";
export type { Dimensions, PlotArea, AxisTick, CandleGeometry, CrosshairGeometry, GapOverlay } from "./core/geometry";
export { createChart, PulseChart } from "./browser/chart";
export type { ChartOptions, ChartEventMap } from "./browser/chart";
export type { ChartColors, RenderStats, HoverInfo } from "./browser/canvas-renderer";
// Credential-free feed helpers. The Twelve Data adapter is deliberately not exported for browsers: it needs a private key.
export { MockFeed } from "./feed/mock";
export type { MockEvent } from "./feed/mock";
export { LocalRelayFeed } from "./feed/local-relay";
export { LiveChartController } from "./feed/live-chart";
export type { FeedHealth } from "./feed/live-chart";
