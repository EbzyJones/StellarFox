/**
 * Metrics Server for Indexer
 * 
 * Provides HTTP endpoints for exporting metrics in both JSON and Prometheus formats.
 * Allows monitoring and observability of the blockchain event indexer.
 */

import express, { Express, Request, Response } from 'express';
import { getMetricsSnapshot, getPrometheusMetrics, exportPrometheusMetrics } from './metrics';

export interface MetricsServerConfig {
  port: number;
  host?: string;
  /** Environment dimension attached to every exported metric (e.g. production, staging). */
  environment?: string;
  /** Service name dimension attached to every exported metric. */
  serviceName?: string;
}

/**
 * Normalize an incoming trace context header into a single string value.
 * Accepts the W3C `traceparent` header or a plain `x-trace-id` header.
 */
function resolveTraceId(req: Request): string | undefined {
  const traceparent = req.header('traceparent');
  if (traceparent) {
    // W3C traceparent: version-traceid-parentid-flags
    const parts = traceparent.split('-');
    if (parts.length >= 2 && parts[1]) {
      return parts[1];
    }
  }
  const traceId = req.header('x-trace-id');
  return traceId || undefined;
}

/**
 * Attach trace and environment dimensions to a metrics snapshot so downstream
 * aggregation pipelines can correlate metrics with traces and environments.
 */
function withDimensions<T extends Record<string, any>>(
  snapshot: T,
  dimensions: { environment?: string; serviceName?: string; traceId?: string },
): T {
  const labels: Record<string, string> = {};
  if (dimensions.environment) labels.environment = dimensions.environment;
  if (dimensions.serviceName) labels.service = dimensions.serviceName;
  if (dimensions.traceId) labels.trace_id = dimensions.traceId;

  return {
    ...snapshot,
    labels: {
      ...(snapshot.labels ?? {}),
      ...labels,
    },
    dimensions: {
      ...(snapshot.dimensions ?? {}),
      ...labels,
    },
  };
}

/**
 * Create and start a metrics HTTP server
 * @param config Configuration for the metrics server
 * @returns Express app instance
 */
export function createMetricsServer(config: MetricsServerConfig): Express {
  const app = express();
  const { port, host = 'localhost', environment, serviceName = 'indexer' } = config;

  // ── Health check endpoint ────────────────────────────────────────────────
  app.get('/health', (_, res) => {
    res.json({ status: 'healthy', timestamp: new Date().toISOString() });
  });

  // ── JSON metrics endpoint ────────────────────────────────────────────────
  app.get('/metrics/json', (req, res) => {
    const snapshot = getMetricsSnapshot();
    res.json(
      withDimensions(snapshot, {
        environment,
        serviceName,
        traceId: resolveTraceId(req),
      }),
    );
  });

  // ── Trace-aware JSON metrics endpoint ────────────────────────────────────
  app.get('/metrics/trace', (req, res) => {
    const traceId = resolveTraceId(req);
    if (!traceId) {
      res.status(400).json({ error: 'Missing trace context (traceparent or x-trace-id header)' });
      return;
    }
    const snapshot = getMetricsSnapshot();
    res.json(
      withDimensions(snapshot, {
        environment,
        serviceName,
        traceId,
      }),
    );
  });

  // ── Prometheus text format endpoint ──────────────────────────────────────
  app.get('/metrics', async (req, res) => {
    res.set('Content-Type', 'text/plain; charset=utf-8');
    const traceId = resolveTraceId(req);
    if (traceId) {
      res.set('X-Trace-Id', traceId);
    }
    try {
      const metrics = await exportPrometheusMetrics();
      res.send(metrics);
    } catch (error) {
      console.error('Error exporting Prometheus metrics:', error);
      res.status(500).send('Error exporting metrics');
    }
  });

  // ── Custom Prometheus metrics endpoint (text format) ─────────────────────
  app.get('/metrics/indexer', (req, res) => {
    res.set('Content-Type', 'text/plain; charset=utf-8');
    const traceId = resolveTraceId(req);
    if (traceId) {
      res.set('X-Trace-Id', traceId);
    }
    res.send(getPrometheusMetrics());
  });

  // ── 404 handler ──────────────────────────────────────────────────────────
  app.use((_, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Start the server
  app.listen(port, host, () => {
    console.log(`Metrics server listening on http://${host}:${port}`);
  });

  return app;
}

/**
 * Example usage in indexer:
 * 
 * ```typescript
 * import { createMetricsServer } from './metricsServer';
 * 
 * // Start metrics server on port 9090
 * const metricsApp = createMetricsServer({ port: 9090 });
 * ```
 * 
 * Endpoints:
 * - GET /health -> health check
 * - GET /metrics -> Prometheus format
 * - GET /metrics/json -> JSON format (with environment/service/trace labels)
 * - GET /metrics/trace -> Trace-aware JSON snapshot (requires traceparent or x-trace-id)
 * - GET /metrics/indexer -> Custom indexer metrics in Prometheus format
 */
