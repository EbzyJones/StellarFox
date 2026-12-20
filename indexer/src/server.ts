import express, { Request, Response } from 'express';
import cors from 'cors';
import { getInvoices, getInvoiceById, checkDatabaseHealth } from './db';
import { getPollerHealth } from './poller';
import { isLive, isReady, getReadinessDetails, setDatabaseHealth } from './health';
import { getMetricsSnapshot, getPrometheusMetrics } from './metrics';
import { getCheckpointStats, getAllCheckpoints, getRecoveryInfo } from './checkpointRecovery';
import { getEventFilter, getSamplingConfig, getFilteringStats } from './eventFiltering';
import { getCircuitBreakerStatus } from './circuitBreaker';
import {
  traceContextMiddleware,
  getTraceContext,
  getTracingStats,
  getServiceDependencyGraph,
  getLatencyAnalysis,
  getErrorCorrelation,
  getRecentTraces,
  getTraceById,
} from './tracing';
import {
  loggingMiddleware,
  getLoggingStats,
  searchLogs,
  getRetentionPolicy,
  getLoggingConfig,
} from './logging';

const app = express();

app.use(cors());
app.use(express.json());

// Distributed tracing: parse/propagate traceparent and create a root span
// for every inbound HTTP request. Must run before logging so logs carry
// trace/span correlation IDs.
app.use(traceContextMiddleware);

// Structured JSON logging middleware: emits one structured log record per
// request and forwards it to the aggregation service.
app.use(loggingMiddleware);

/**
 * Liveness probe: Is the process alive?
 * Returns 200 if process is running, 503 otherwise.
 * Used by Kubernetes to restart dead containers.
 */
app.get('/healthz/live', (req: Request, res: Response) => {
  try {
    const live = isLive();
    const statusCode = live ? 200 : 503;
    const trace = getTraceContext();
    
    res.status(statusCode).json({
      status: live ? 'alive' : 'dead',
      traceId: trace?.traceId,
      spanId: trace?.spanId,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ 
      status: 'error',
      error: err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

/**
 * Readiness probe: Is the service ready to handle traffic?
 * Returns 200 if all dependencies healthy, 503 if not.
 * Checks:
 *  - Database connectivity
 *  - RPC connectivity
 *  - Cursor has advanced (recent activity)
 * Used by Kubernetes to add/remove from load balancer.
 */
app.get('/healthz/ready', async (req: Request, res: Response) => {
  try {
    // Check database health
    const dbHealth = await checkDatabaseHealth();
    setDatabaseHealth(dbHealth.healthy, dbHealth.error);

    const ready = isReady();
    const details = getReadinessDetails();
    const statusCode = ready ? 200 : 503;
    const trace = getTraceContext();
    
    res.status(statusCode).json({
      status: ready ? 'ready' : 'not_ready',
      ready,
      lastLedger: details.lastLedger,
      cursorAge: details.cursorAge,
      maxCursorAge: details.maxCursorAge,
      dependencies: details.dependencies,
      reasons: details.reasons,
      traceId: trace?.traceId,
      spanId: trace?.spanId,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(503).json({ 
      status: 'error',
      ready: false,
      error: err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

/**
 * Legacy unified health endpoint (for backwards compatibility)
 * Returns detailed poller health information.
 */
app.get('/health', (req: Request, res: Response) => {
  try {
    const health = getPollerHealth();
    const ready = isReady();
    const circuitBreakers = getCircuitBreakerStatus();
    
    // Return 200 if poller is running and ready, 503 if not
    const statusCode = (health.isRunning && ready) ? 200 : 503;
    
    res.status(statusCode).json({
      success: statusCode === 200,
      status: (health.isRunning && ready) ? 'healthy' : 'unhealthy',
      ready,
      poller: {
        isRunning: health.isRunning,
        consecutiveFailures: health.consecutiveFailures,
        lastError: health.lastError,
        lastErrorAt: health.lastErrorAt,
        lastSuccessfulPollAt: health.lastSuccessfulPollAt,
        eventsProcessed: health.eventsProcessed,
        reorgsDetected: health.reorgsDetected,
        lastReorgAt: health.lastReorgAt,
        ledgerGapsDetected: health.ledgerGapsDetected,
        lastLedgerGapAt: health.lastLedgerGapAt,
      },
      circuitBreakers,
    });
  } catch (err: any) {
    res.status(500).json({ 
      success: false, 
      status: 'error',
      error: err.message 
    });
  }
});

/**
 * Metrics endpoint: Returns detailed event processing metrics
 * Useful for monitoring and alerting
 */
app.get('/metrics/events', (req: Request, res: Response) => {
  try {
    const metrics = getMetricsSnapshot();
    const trace = getTraceContext();
    res.json({
      success: true,
      data: metrics,
      traceId: trace?.traceId,
      spanId: trace?.spanId,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * Prometheus metrics endpoint: Returns metrics in Prometheus format
 * Compatible with Prometheus scraper and Grafana
 */
app.get('/metrics', (req: Request, res: Response) => {
  try {
    const metrics = getPrometheusMetrics();
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.send(metrics);
  } catch (err: any) {
    res.status(500).send(`# Error: ${err.message}`);
  }
});

/**
 * Checkpoint recovery endpoint: Returns checkpoint statistics
 */
app.get('/checkpoints/status', (req: Request, res: Response) => {
  try {
    const stats = getCheckpointStats();
    const recovery = getRecoveryInfo();
    res.json({
      success: true,
      data: {
        stats,
        recovery,
        allCheckpoints: getAllCheckpoints(),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * Event filtering status endpoint: Returns current filter and sampling config
 */
app.get('/filtering/status', (req: Request, res: Response) => {
  try {
    const filteringStats = getFilteringStats();
    res.json({
      success: true,
      data: {
        filter: getEventFilter(),
        sampling: getSamplingConfig(),
        stats: filteringStats,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * Circuit breaker status endpoint: Returns state and failure count for every
 * registered circuit breaker. Useful for dashboards and alerting.
 * A breaker in state OPEN means the corresponding external service is unhealthy.
 */
app.get('/circuit-breakers', (req: Request, res: Response) => {
  try {
    const breakers = getCircuitBreakerStatus();
    const hasOpen = breakers.some((b) => b.state === 'OPEN');
    res.status(hasOpen ? 207 : 200).json({
      success: true,
      healthy: !hasOpen,
      circuitBreakers: breakers,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * Tracing status endpoint: Returns tracing configuration, sampling stats,
 * service dependency graph, latency analysis and error correlation.
 */
app.get('/tracing/status', (req: Request, res: Response) => {
  try {
    const stats = getTracingStats();
    res.json({
      success: true,
      data: {
        stats,
        dependencyGraph: getServiceDependencyGraph(),
        latency: getLatencyAnalysis(),
        errorCorrelation: getErrorCorrelation(),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * Recent traces endpoint: Returns the most recent collected traces.
 */
app.get('/tracing/traces', (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 50, 500);
    res.json({
      success: true,
      data: getRecentTraces(limit),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * Single trace lookup endpoint: Returns a trace by its trace ID.
 */
app.get('/tracing/traces/:traceId', (req: Request, res: Response): void => {
  try {
    const trace = getTraceById(req.params.traceId as string);
    if (!trace) {
      res.status(404).json({ success: false, error: 'Trace not found' });
      return;
    }
    res.json({
      success: true,
      data: trace,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * Logging status endpoint: Returns logging configuration, retention policy
 * and aggregation statistics.
 */
app.get('/logging/status', (req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      data: {
        config: getLoggingConfig(),
        retention: getRetentionPolicy(),
        stats: getLoggingStats(),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * Log search endpoint: Full-text search across aggregated structured logs.
 * Supports query, level, service, environment, traceId and time range filters.
 */
app.get('/logging/search', (req: Request, res: Response) => {
  try {
    const { query, level, service, environment, traceId, from, to } = req.query;
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 100, 1000);
    const results = searchLogs({
      query: query as string,
      level: level as string,
      service: service as string,
      environment: environment as string,
      traceId: traceId as string,
      from: from ? new Date(from as string) : undefined,
      to: to ? new Date(to as string) : undefined,
      limit,
    });
    res.json({
      success: true,
      data: results,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

app.get('/invoices', (req: Request, res: Response) => {
  try {
    const { status, freelancer, payer, funder } = req.query;
    
    // Requirements say "?funder=" but the DB has "payer"
    // We'll treat funder and payer as interchangeable for this query
    const filterPayer = (payer as string) || (funder as string);

    const invoices = getInvoices({
      status: status as string,
      freelancer: freelancer as string,
      payer: filterPayer
    });

    res.json({ success: true, data: invoices });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/invoice/:id', (req: Request, res: Response): void => {
  try {
    const { id } = req.params;
    const invoice = getInvoiceById(id as string);
    
    if (!invoice) {
      res.status(404).json({ success: false, error: 'Invoice not found' });
      return;
    }

    res.json({ success: true, data: invoice });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default app;
