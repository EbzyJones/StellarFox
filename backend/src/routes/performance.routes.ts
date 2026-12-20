/**
 * Performance Monitoring Endpoints
 * 
 * Routes for accessing performance metrics and optimization data
 * Protected routes - should be restricted to admins only
 */

import { Router, Request, Response } from 'express';
import { logger } from '../utils/logger';
import * as queryOptimization from '../services/query-optimization.service';
import * as memoryDetection from '../services/memory-leak-detection.service';
import * as cacheStrategy from '../services/cache-strategy.service';
import * as metricsService from '../services/metrics.service';
import * as tracingService from '../services/tracing.service';

const router = Router();

/**
 * Parse a comma-separated label selector query param into a label map.
 * Example: ?labels=service:api,region:us-east
 */
function parseLabels(raw: unknown): Record<string, string> | undefined {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return undefined;
  }

  const labels: Record<string, string> = {};
  for (const pair of raw.split(',')) {
    const idx = pair.indexOf(':');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (key && value) {
      labels[key] = value;
    }
  }

  return Object.keys(labels).length > 0 ? labels : undefined;
}

/**
 * Parse a duration window query param (e.g. "15m", "1h", "24h") into milliseconds.
 */
function parseWindow(raw: unknown, fallbackMs: number): number {
  if (typeof raw !== 'string') return fallbackMs;
  const match = /^(\d+)(s|m|h|d)$/.exec(raw.trim());
  if (!match) return fallbackMs;

  const value = parseInt(match[1], 10);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return value * multipliers[unit];
}

/**
 * GET /performance/health
 * Quick health check on all monitoring systems
 */
router.get('/health', async (req: Request, res: Response) => {
  try {
    const memoryStatus = memoryDetection.getMemoryTrackerStatus();
    const cacheStats = await cacheStrategy.getCacheStats();

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      memory: {
        heapUsedMB: memoryStatus.snapshot.heapUsed / 1024 / 1024,
        heapTotalMB: memoryStatus.snapshot.heapTotal / 1024 / 1024,
        rssMB: memoryStatus.snapshot.rss / 1024 / 1024,
        leaking: memoryStatus.leak.isLeaking,
      },
      cache: {
        keyCount: cacheStats.keyCount,
        hitRate: (cacheStats.hitRate * 100).toFixed(1),
        memoryUsage: cacheStats.memoryUsage,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Performance health check failed');
    res.status(500).json({ error: 'Health check failed' });
  }
});

/**
 * GET /performance/memory
 * Detailed memory profiling information
 */
router.get('/memory', async (req: Request, res: Response) => {
  try {
    const status = memoryDetection.getMemoryTrackerStatus();

    res.json({
      timestamp: new Date().toISOString(),
      current: {
        heapUsed: status.snapshot.heapUsed,
        heapTotal: status.snapshot.heapTotal,
        external: status.snapshot.external,
        rss: status.snapshot.rss,
      },
      analysis: {
        growthRateMBPerSec: (status.stats?.growthRate || 0) / 1024 / 1024,
        peakHeapMB: (status.stats?.peakHeap || 0) / 1024 / 1024,
        minHeapMB: (status.stats?.minHeap || 0) / 1024 / 1024,
        leakDetection: status.leak,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Memory profiling failed');
    res.status(500).json({ error: 'Memory profiling failed' });
  }
});

/**
 * POST /performance/memory/snapshot
 * Capture and analyze a heap snapshot
 */
router.post('/memory/snapshot', async (req: Request, res: Response) => {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `heap-snapshot-${timestamp}.heapsnapshot`;

    await memoryDetection.captureHeapSnapshot(filename);
    const analysis = await memoryDetection.analyzeHeapSnapshot(filename);

    res.json({
      status: 'captured',
      filename,
      analysis,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logger.error({ err }, 'Heap snapshot capture failed');
    res.status(500).json({ error: 'Heap snapshot capture failed' });
  }
});

/**
 * POST /performance/gc
 * Force garbage collection and report freed memory
 */
router.post('/gc', async (req: Request, res: Response) => {
  try {
    const result = await memoryDetection.forceGarbageCollection();

    res.json({
      status: 'completed',
      heapBeforeMB: result.heapBefore / 1024 / 1024,
      heapAfterMB: result.heapAfter / 1024 / 1024,
      freedMB: result.freed / 1024 / 1024,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logger.error({ err }, 'GC invocation failed');
    res.status(500).json({ error: 'GC invocation failed' });
  }
});

/**
 * GET /performance/queries
 * Top slow queries with statistics
 */
router.get('/queries', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 10, 50);
    const queries = await queryOptimization.getTopSlowQueries(limit);

    res.json({
      timestamp: new Date().toISOString(),
      limit,
      queries,
    });
  } catch (err) {
    logger.error({ err }, 'Query stats retrieval failed');
    res.status(500).json({ error: 'Query stats retrieval failed' });
  }
});

/**
 * GET /performance/recommendations
 * Get optimization recommendations based on analysis
 */
router.get('/recommendations', async (req: Request, res: Response) => {
  try {
    const queryRecs = await queryOptimization.getOptimizationRecommendations();

    res.json({
      timestamp: new Date().toISOString(),
      recommendations: {
        queries: queryRecs,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Recommendations generation failed');
    res.status(500).json({ error: 'Recommendations generation failed' });
  }
});

/**
 * GET /performance/indexes/:tableName
 * Get index suggestions for a specific table
 */
router.get('/indexes/:tableName', async (req: Request, res: Response) => {
  try {
    const suggestions = await queryOptimization.suggestIndexes(req.params.tableName);

    res.json({
      timestamp: new Date().toISOString(),
      tableName: req.params.tableName,
      suggestions,
    });
  } catch (err) {
    logger.error({ err }, 'Index suggestion failed');
    res.status(500).json({ error: 'Index suggestion failed' });
  }
});

/**
 * GET /performance/cache
 * Cache statistics and performance metrics
 */
router.get('/cache', async (req: Request, res: Response) => {
  try {
    const stats = await cacheStrategy.getCacheStats();

    res.json({
      timestamp: new Date().toISOString(),
      statistics: stats,
      hitRatePercent: (stats.hitRate * 100).toFixed(1),
      recommendation: stats.hitRate < 0.7
        ? 'Low cache hit rate - review TTL settings or add more caching'
        : 'Cache performance is good',
    });
  } catch (err) {
    logger.error({ err }, 'Cache stats retrieval failed');
    res.status(500).json({ error: 'Cache stats retrieval failed' });
  }
});

/**
 * POST /performance/cache/warm
 * Manually trigger cache warming for hot data
 */
router.post('/cache/warm', async (req: Request, res: Response) => {
  try {
    const patterns = req.body.patterns || [];

    if (!Array.isArray(patterns) || patterns.length === 0) {
      return res.status(400).json({
        error: 'Invalid request - provide patterns array',
        example: {
          patterns: [
            { key: 'markets:featured', fetchFn: '...', ttl: 600 },
          ],
        },
      });
    }

    // Note: In production, you'd have predefined warming patterns
    // This is just for demonstration
    logger.info({ patternCount: patterns.length }, 'Cache warming initiated');

    res.json({
      status: 'warming',
      patternCount: patterns.length,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logger.error({ err }, 'Cache warming failed');
    res.status(500).json({ error: 'Cache warming failed' });
  }
});

/**
 * POST /performance/cache/clear
 * Clear specific cache entries by pattern
 */
router.post('/cache/clear', async (req: Request, res: Response) => {
  try {
    const pattern = req.body.pattern as string;

    if (!pattern) {
      return res.status(400).json({ error: 'Pattern required' });
    }

    const count = await cacheStrategy.invalidateWithPattern(pattern);

    res.json({
      status: 'cleared',
      pattern,
      keysInvalidated: count,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logger.error({ err }, 'Cache clearing failed');
    res.status(500).json({ error: 'Cache clearing failed' });
  }
});

/**
 * GET /performance/metrics/percentiles
 * Query metric percentiles (p50/p95/p99) with optional label filtering
 */
router.get('/metrics/percentiles', async (req: Request, res: Response) => {
  try {
    const metricName = req.query.metric as string;
    if (!metricName) {
      return res.status(400).json({
        error: 'metric query parameter is required',
        example: '/performance/metrics/percentiles?metric=http_request_duration_ms&window=15m&labels=service:api',
      });
    }

    const windowMs = parseWindow(req.query.window, 15 * 60 * 1000);
    const labels = parseLabels(req.query.labels);
    const percentiles = (req.query.percentiles as string | undefined)
      ?.split(',')
      .map((p) => parseFloat(p))
      .filter((p) => !Number.isNaN(p) && p > 0 && p <= 100) || [50, 95, 99];

    const startTime = Date.now();
    const result = await metricsService.queryPercentiles(metricName, {
      windowMs,
      labels,
      percentiles,
    });
    const queryLatencyMs = Date.now() - startTime;

    res.json({
      timestamp: new Date().toISOString(),
      metric: metricName,
      windowMs,
      labels,
      percentiles: result,
      queryLatencyMs,
    });
  } catch (err) {
    logger.error({ err }, 'Metric percentile query failed');
    res.status(500).json({ error: 'Metric percentile query failed' });
  }
});

/**
 * GET /performance/metrics/rollups
 * Inspect aggregated metric rollups (5-minute and hourly tiers)
 */
router.get('/metrics/rollups', async (req: Request, res: Response) => {
  try {
    const metricName = req.query.metric as string;
    const tier = (req.query.tier as string) || '5m';

    if (tier !== '5m' && tier !== '1h') {
      return res.status(400).json({
        error: 'tier must be either "5m" or "1h"',
      });
    }

    const windowMs = parseWindow(req.query.window, tier === '1h' ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000);
    const labels = parseLabels(req.query.labels);

    const rollups = await metricsService.getRollups({
      metricName,
      tier,
      windowMs,
      labels,
    });

    res.json({
      timestamp: new Date().toISOString(),
      metric: metricName || null,
      tier,
      windowMs,
      labels,
      count: rollups.length,
      rollups,
    });
  } catch (err) {
    logger.error({ err }, 'Metric rollup inspection failed');
    res.status(500).json({ error: 'Metric rollup inspection failed' });
  }
});

/**
 * GET /performance/traces/latency
 * Trace latency analysis across services
 */
router.get('/traces/latency', async (req: Request, res: Response) => {
  try {
    const windowMs = parseWindow(req.query.window, 15 * 60 * 1000);
    const service = req.query.service as string | undefined;
    const operation = req.query.operation as string | undefined;

    const startTime = Date.now();
    const analysis = await tracingService.analyzeLatency({
      windowMs,
      service,
      operation,
    });
    const queryLatencyMs = Date.now() - startTime;

    res.json({
      timestamp: new Date().toISOString(),
      windowMs,
      service: service || null,
      operation: operation || null,
      analysis,
      queryLatencyMs,
    });
  } catch (err) {
    logger.error({ err }, 'Trace latency analysis failed');
    res.status(500).json({ error: 'Trace latency analysis failed' });
  }
});

/**
 * GET /performance/traces/dependencies
 * Service dependency graph derived from collected traces
 */
router.get('/traces/dependencies', async (req: Request, res: Response) => {
  try {
    const windowMs = parseWindow(req.query.window, 60 * 60 * 1000);
    const graph = await tracingService.getDependencyGraph({ windowMs });

    res.json({
      timestamp: new Date().toISOString(),
      windowMs,
      graph,
    });
  } catch (err) {
    logger.error({ err }, 'Trace dependency graph retrieval failed');
    res.status(500).json({ error: 'Trace dependency graph retrieval failed' });
  }
});

/**
 * GET /performance/traces/errors
 * Error correlation across traces and services
 */
router.get('/traces/errors', async (req: Request, res: Response) => {
  try {
    const windowMs = parseWindow(req.query.window, 15 * 60 * 1000);
    const service = req.query.service as string | undefined;
    const correlation = await tracingService.correlateErrors({ windowMs, service });

    res.json({
      timestamp: new Date().toISOString(),
      windowMs,
      service: service || null,
      correlation,
    });
  } catch (err) {
    logger.error({ err }, 'Trace error correlation failed');
    res.status(500).json({ error: 'Trace error correlation failed' });
  }
});

/**
 * GET /performance/report
 * Comprehensive performance report
 */
router.get('/report', async (req: Request, res: Response) => {
  try {
    const memoryStatus = memoryDetection.getMemoryTrackerStatus();
    const queries = await queryOptimization.getTopSlowQueries(5);
    const cacheStats = await cacheStrategy.getCacheStats();
    const recommendations = await queryOptimization.getOptimizationRecommendations();
    const traceLatency = await tracingService.analyzeLatency({ windowMs: 15 * 60 * 1000 });

    res.json({
      timestamp: new Date().toISOString(),
      summary: {
        status: memoryStatus.leak.isLeaking ? 'warning' : 'ok',
        cacheHitRate: (cacheStats.hitRate * 100).toFixed(1) + '%',
      },
      tracing: {
        latency: traceLatency,
      },
      memory: {
        current: {
          heapUsedMB: (memoryStatus.snapshot.heapUsed / 1024 / 1024).toFixed(2),
          heapTotalMB: (memoryStatus.snapshot.heapTotal / 1024 / 1024).toFixed(2),
          rssMB: (memoryStatus.snapshot.rss / 1024 / 1024).toFixed(2),
        },
        leak: memoryStatus.leak,
      },
      database: {
        topSlowQueries: queries.slice(0, 5),
        recommendations,
      },
      cache: {
        keyCount: cacheStats.keyCount,
        memoryUsage: cacheStats.memoryUsage,
        hitRate: cacheStats.hitRate,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Report generation failed');
    res.status(500).json({ error: 'Report generation failed' });
  }
});

export default router;
