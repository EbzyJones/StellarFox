import type { Request, Response, NextFunction } from 'express';

/**
 * Request ID + trace context middleware.
 *
 * Assigns a unique request ID to every incoming request for distributed
 * tracing and cross-service troubleshooting, and initializes a trace
 * context (root span) so that 100% of requests are traced.
 *
 * Behaviour:
 *  1. Reads `X-Request-ID` from the incoming request if present (allows
 *     upstream proxies / gateways to propagate a correlation ID).
 *  2. Falls back to a freshly generated UUID v4 when no header is provided.
 *  3. Stores the ID on `req.requestId` for use in controllers / services.
 *  4. Reflects the ID back to the client via the `X-Request-ID` response
 *     header so clients can correlate logs.
 *  5. Parses an incoming W3C `traceparent` header (or derives a trace ID
 *     from the request ID when absent), starts a root span, stores
 *     `traceId` / `spanId` on the request, propagates `traceparent` on the
 *     response, and finishes the span when the response completes.
 */

export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  sampled: boolean;
  startTime: number;
}

export interface TracedRequest extends Request {
  requestId: string;
  traceId: string;
  spanId: string;
  traceContext: TraceContext;
}

const TRACEPARENT_RE = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < bytes; i++) {
      buf[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateTraceId(): string {
  // 16 bytes -> 32 hex chars; ensure it is not all zeros
  let id = randomHex(16);
  if (/^0+$/.test(id)) id = '1' + id.slice(1);
  return id;
}

function generateSpanId(): string {
  // 8 bytes -> 16 hex chars; ensure it is not all zeros
  let id = randomHex(8);
  if (/^0+$/.test(id)) id = '1' + id.slice(1);
  return id;
}

function parseTraceparent(header: string | string[] | undefined): {
  traceId: string;
  parentSpanId: string;
  sampled: boolean;
} | null {
  const raw = Array.isArray(header) ? header[0] : header;
  if (typeof raw !== 'string') return null;
  const match = TRACEPARENT_RE.exec(raw.trim());
  if (!match) return null;

  const [, version, traceId, parentSpanId, flags] = match;
  // W3C: version ff is invalid; trace-id and parent-id must not be all zeros
  if (version.toLowerCase() === 'ff') return null;
  if (/^0+$/.test(traceId) || /^0+$/.test(parentSpanId)) return null;

  const flagsNum = parseInt(flags, 16);
  return {
    traceId: traceId.toLowerCase(),
    parentSpanId: parentSpanId.toLowerCase(),
    sampled: (flagsNum & 0x01) === 0x01,
  };
}

function formatTraceparent(traceId: string, spanId: string, sampled: boolean): string {
  const flags = sampled ? '01' : '00';
  return `00-${traceId}-${spanId}-${flags}`;
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.headers['x-request-id'];
  const requestId =
    typeof incoming === 'string' && incoming.trim().length > 0
      ? incoming.trim()
      : crypto.randomUUID();

  // Attach to request object for downstream use
  (req as TracedRequest).requestId = requestId;

  // Reflect back in response header
  res.setHeader('X-Request-ID', requestId);

  // --- Trace context initialization -------------------------------------
  const incomingTraceparent = parseTraceparent(req.headers['traceparent']);

  const traceId = incomingTraceparent ? incomingTraceparent.traceId : generateTraceId();
  const spanId = generateSpanId();
  const parentSpanId = incomingTraceparent?.parentSpanId;
  const sampled = incomingTraceparent ? incomingTraceparent.sampled : true;

  const traceContext: TraceContext = {
    traceId,
    spanId,
    parentSpanId,
    sampled,
    startTime: Date.now(),
  };

  const tracedReq = req as TracedRequest;
  tracedReq.traceId = traceId;
  tracedReq.spanId = spanId;
  tracedReq.traceContext = traceContext;

  // Propagate trace context to downstream services and back to the client
  res.setHeader('traceparent', formatTraceparent(traceId, spanId, sampled));

  // Finish the root span when the response completes (or the connection closes)
  let finished = false;
  const finishSpan = (): void => {
    if (finished) return;
    finished = true;

    const durationMs = Date.now() - traceContext.startTime;
    const statusCode = res.statusCode;

    // Emit a lightweight span record for the trace collector. Consumers can
    // subscribe via the process-level event bus without coupling this
    // middleware to a specific tracing backend.
    try {
      const emitter = (globalThis as { __traceEmitter?: { emit?: (event: string, payload: unknown) => void } })
        .__traceEmitter;
      if (emitter && typeof emitter.emit === 'function') {
        emitter.emit('span:finish', {
          name: `${req.method} ${req.route?.path ?? req.path}`,
          traceId,
          spanId,
          parentSpanId,
          sampled,
          startTime: traceContext.startTime,
          durationMs,
          statusCode,
          error: statusCode >= 500,
          attributes: {
            'http.method': req.method,
            'http.url': req.originalUrl ?? req.url,
            'http.status_code': statusCode,
            'request.id': requestId,
          },
        });
      }
    } catch {
      // Tracing must never break request handling
    }
  };

  res.once('finish', finishSpan);
  res.once('close', finishSpan);

  next();
}