import { rpc, scValToNative } from "@stellar/stellar-sdk";
import { getCursor, saveCursor, upsertInvoice } from "./db";
import { updateLastLedger } from "./health";
import { logger } from "./logger";
import dotenv from "dotenv";
import { randomBytes } from "crypto";

dotenv.config();

// ─── Tracing ─────────────────────────────────────────────────────────────────

const TRACEPARENT_HEADER = "traceparent";
const TRACESTATE_HEADER = "tracestate";

interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  traceFlags: number;
  traceState?: string;
}

interface Span {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startTime: number;
  endTime?: number;
  durationMs?: number;
  attributes: Record<string, any>;
  status: "ok" | "error";
  errorMessage?: string;
}

function generateTraceId(): string {
  return randomBytes(16).toString("hex");
}

function generateSpanId(): string {
  return randomBytes(8).toString("hex");
}

function parseTraceparent(header: string | undefined | null): TraceContext | null {
  if (!header) return null;
  const parts = header.trim().split("-");
  if (parts.length < 4) return null;
  const [version, traceId, spanId, flags] = parts;
  if (version !== "00") return null;
  if (!/^[0-9a-f]{32}$/.test(traceId) || /^0+$/.test(traceId)) return null;
  if (!/^[0-9a-f]{16}$/.test(spanId) || /^0+$/.test(spanId)) return null;
  const traceFlags = parseInt(flags, 16);
  if (Number.isNaN(traceFlags)) return null;
  return { traceId, spanId, traceFlags };
}

function formatTraceparent(ctx: TraceContext): string {
  const flags = ctx.traceFlags.toString(16).padStart(2, "0");
  return `00-${ctx.traceId}-${ctx.spanId}-${flags}`;
}

function extractTraceContext(carrier: Record<string, any> | undefined | null): TraceContext | null {
  if (!carrier) return null;
  const header =
    carrier[TRACEPARENT_HEADER] ??
    carrier.traceparent ??
    carrier.headers?.[TRACEPARENT_HEADER] ??
    carrier.headers?.traceparent;
  const parsed = parseTraceparent(header);
  if (!parsed) return null;
  const traceState = carrier[TRACESTATE_HEADER] ?? carrier.tracestate ?? carrier.headers?.[TRACESTATE_HEADER];
  if (traceState) parsed.traceState = String(traceState);
  return parsed;
}

function startSpan(
  name: string,
  parent: TraceContext | null,
  attributes: Record<string, any> = {},
): Span {
  const traceId = parent?.traceId ?? generateTraceId();
  const spanId = generateSpanId();
  const span: Span = {
    traceId,
    spanId,
    parentSpanId: parent?.spanId,
    name,
    startTime: Date.now(),
    attributes: { ...attributes },
    status: "ok",
  };
  return span;
}

function endSpan(span: Span, error?: unknown): Span {
  span.endTime = Date.now();
  span.durationMs = span.endTime - span.startTime;
  if (error) {
    span.status = "error";
    span.errorMessage = error instanceof Error ? error.message : String(error);
  }
  // Emit structured span log for trace collection
  logger.info(
    {
      traceId: span.traceId,
      spanId: span.spanId,
      parentSpanId: span.parentSpanId,
      spanName: span.name,
      durationMs: span.durationMs,
      status: span.status,
      errorMessage: span.errorMessage,
      ...span.attributes,
    },
    "trace span completed",
  );
  return span;
}

function spanToContext(span: Span): TraceContext {
  return {
    traceId: span.traceId,
    spanId: span.spanId,
    traceFlags: 1,
  };
}

function traceparentFor(span: Span): string {
  return formatTraceparent(spanToContext(span));
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface EventBatchConfig {
  batchSize: number;
  maxRetries: number;
  baseBackoffMs: number;
  maxBackoffMs: number;
}

interface ProcessedEvent {
  type: string;
  contractId: string;
  ledgerSequence: number;
  eventType: string;
  value: any;
  processedAt: string;
  batchId: number;
  traceContext?: TraceContext;
}

interface BatchResult {
  batchId: number;
  startLedger: number;
  endLedger: number;
  eventsProcessed: number;
  errors: string[];
  durationMs: number;
}

// ─── Configuration by Batch ──────────────────────────────────────────────────

const BATCH_CONFIGS: Record<number, EventBatchConfig> = {
  1: { batchSize: 25, maxRetries: 5, baseBackoffMs: 500, maxBackoffMs: 60000 },
  2: { batchSize: 50, maxRetries: 4, baseBackoffMs: 1000, maxBackoffMs: 120000 },
  3: { batchSize: 100, maxRetries: 3, baseBackoffMs: 2000, maxBackoffMs: 300000 },
};

// ─── Event Pipeline ──────────────────────────────────────────────────────────

export async function processEventBatch(
  server: rpc.Server,
  startLedger: number,
  batchId: number,
  incomingContext?: Record<string, any> | null,
): Promise<BatchResult> {
  const config = BATCH_CONFIGS[batchId] || BATCH_CONFIGS[1];
  const startTime = Date.now();
  const errors: string[] = [];
  let eventsProcessed = 0;
  let currentLedger = startLedger;

  const parentContext = extractTraceContext(incomingContext);
  const batchSpan = startSpan("indexer.event_batch", parentContext, {
    "batch.id": batchId,
    "batch.start_ledger": startLedger,
    "batch.size": config.batchSize,
  });

  logger.info(
    {
      traceId: batchSpan.traceId,
      spanId: batchSpan.spanId,
      traceparent: traceparentFor(batchSpan),
      batchId,
      startLedger,
      batchSize: config.batchSize,
    },
    "Starting event batch processing",
  );

  try {
    // Fetch events for the batch range
    const endLedger = startLedger + config.batchSize - 1;
    const fetchSpan = startSpan("indexer.fetch_events", spanToContext(batchSpan), {
      "batch.id": batchId,
      "fetch.start_ledger": startLedger,
      "fetch.end_ledger": endLedger,
    });
    let response: Awaited<ReturnType<rpc.Server["getEvents"]>>;
    try {
      response = await server.getEvents({
        startLedger,
        endLedger,
        limit: 1000,
      });
      fetchSpan.attributes["fetch.event_count"] = response.events.length;
      endSpan(fetchSpan);
    } catch (fetchError) {
      endSpan(fetchSpan, fetchError);
      throw fetchError;
    }

    // Process events in order
    for (const event of response.events) {
      const eventSpan = startSpan("indexer.process_event", spanToContext(batchSpan), {
        "batch.id": batchId,
        "ledger.sequence": currentLedger,
        "event.contract_id": event.contractId,
        "event.type": event.type,
      });
      try {
        const parsed = parseEvent(event, currentLedger, batchId, spanToContext(eventSpan));
        if (parsed) {
          await handleEvent(parsed, eventSpan);
          eventsProcessed++;
          eventSpan.attributes["event.processed"] = true;
        }
        endSpan(eventSpan);
      } catch (error: any) {
        const errorMsg = `Failed to process event at ledger ${currentLedger}: ${error.message}`;
        errors.push(errorMsg);
        endSpan(eventSpan, error);
        logger.error(
          {
            err: error,
            traceId: eventSpan.traceId,
            spanId: eventSpan.spanId,
            ledger: currentLedger,
            batchId,
          },
          errorMsg,
        );
      }
      currentLedger++;
    }

    // Save cursor and update health
    const persistSpan = startSpan("indexer.persist_cursor", spanToContext(batchSpan), {
      "batch.id": batchId,
      "cursor.end_ledger": endLedger,
    });
    try {
      await saveCursor(endLedger);
      await updateLastLedger(endLedger);
      endSpan(persistSpan);
    } catch (persistError) {
      endSpan(persistSpan, persistError);
      throw persistError;
    }

    batchSpan.attributes["batch.events_processed"] = eventsProcessed;
    batchSpan.attributes["batch.error_count"] = errors.length;
    endSpan(batchSpan, errors.length > 0 ? new Error(errors[0]) : undefined);

    return {
      batchId,
      startLedger,
      endLedger,
      eventsProcessed,
      errors,
      durationMs: Date.now() - startTime,
    };
  } catch (error: any) {
    const errorMsg = `Batch ${batchId} failed at ledger ${currentLedger}: ${error.message}`;
    errors.push(errorMsg);
    endSpan(batchSpan, error);
    logger.error(
      {
        err: error,
        traceId: batchSpan.traceId,
        spanId: batchSpan.spanId,
        batchId,
        currentLedger,
      },
      errorMsg,
    );

    return {
      batchId,
      startLedger,
      endLedger: currentLedger - 1,
      eventsProcessed,
      errors,
      durationMs: Date.now() - startTime,
    };
  }
}

// ─── Event Parsing ───────────────────────────────────────────────────────────

function parseEvent(
  event: any,
  ledgerSequence: number,
  batchId: number,
  traceContext?: TraceContext,
): ProcessedEvent | null {
  const parseSpan = startSpan("indexer.parse_event", traceContext ?? null, {
    "batch.id": batchId,
    "ledger.sequence": ledgerSequence,
    "event.contract_id": event?.contractId,
    "event.type": event?.type,
  });
  try {
    const contractId = event.contractId;
    const eventType = event.type;
    const xdr = event.xdr;

    let value: any = null;
    try {
      if (xdr) {
        value = scValToNative(xdr);
      }
    } catch {
      value = { raw: xdr };
      parseSpan.attributes["parse.xdr_fallback"] = true;
    }

    endSpan(parseSpan);
    return {
      type: "contract_event",
      contractId,
      ledgerSequence,
      eventType,
      value,
      processedAt: new Date().toISOString(),
      batchId,
      traceContext: spanToContext(parseSpan),
    };
  } catch (error) {
    endSpan(parseSpan, error);
    logger.warn(
      {
        err: error,
        traceId: parseSpan.traceId,
        spanId: parseSpan.spanId,
        batchId,
        ledgerSequence,
      },
      "Failed to parse event",
    );
    return null;
  }
}
>>

// ─── Event Handlers ──────────────────────────────────────────────────────────

async function handleEvent(event: ProcessedEvent, parentSpan?: Span): Promise<void> {
  const { redis } = await import("./db");

  const handleSpan = startSpan(
    "indexer.handle_event",
    event.traceContext ?? (parentSpan ? spanToContext(parentSpan) : null),
    {
      "batch.id": event.batchId,
      "ledger.sequence": event.ledgerSequence,
      "event.contract_id": event.contractId,
      "event.type": event.eventType,
    },
  );

  try {
    switch (event.eventType) {
      case "invoice_created":
        await upsertInvoice({
          contractId: event.contractId,
          ledgerSequence: event.ledgerSequence,
          data: event.value,
        });
        break;

      case "invoice_paid":
        await upsertInvoice({
          contractId: event.contractId,
          ledgerSequence: event.ledgerSequence,
          data: { ...event.value, status: "paid" },
        });
        break;

      case "market_created":
      case "bet_placed":
      case "market_resolved":
      case "liquidity_added":
      case "liquidity_removed":
        // These events are published for real-time updates
        break;

      default:
        logger.debug(
          {
            traceId: handleSpan.traceId,
            spanId: handleSpan.spanId,
            eventType: event.eventType,
            batchId: event.batchId,
          },
          "Unknown event type",
        );
    }

    // Publish to WebSocket channel for real-time updates, propagating trace context
    const publishSpan = startSpan("indexer.publish_event", spanToContext(handleSpan), {
      "batch.id": event.batchId,
      "event.type": event.eventType,
    });
    try {
      await redis.publish(
        "indexer_events",
        JSON.stringify({
          type: event.eventType,
          contractId: event.contractId,
          ledgerSequence: event.ledgerSequence,
          value: event.value,
          batchId: event.batchId,
          timestamp: event.processedAt,
          traceparent: traceparentFor(publishSpan),
        }),
      );
      endSpan(publishSpan);
    } catch (publishError) {
      endSpan(publishSpan, publishError);
      throw publishError;
    }

    endSpan(handleSpan);
  } catch (error) {
    endSpan(handleSpan, error);
    throw error;
  }
}

// ─── Fault-Tolerant Batch Runner ─────────────────────────────────────────────

export async function runBatchWithRetry(
  server: rpc.Server,
  startLedger: number,
  batchId: number,
  incomingContext?: Record<string, any> | null,
): Promise<BatchResult> {
  const config = BATCH_CONFIGS[batchId] || BATCH_CONFIGS[1];
  let lastResult: BatchResult | null = null;

  const retryParent = extractTraceContext(incomingContext);
  const retrySpan = startSpan("indexer.batch_with_retry", retryParent, {
    "batch.id": batchId,
    "batch.start_ledger": startLedger,
    "batch.max_retries": config.maxRetries,
  });

  try {
    for (let attempt = 1; attempt <= config.maxRetries; attempt++) {
      const attemptSpan = startSpan("indexer.batch_attempt", spanToContext(retrySpan), {
        "batch.id": batchId,
        "batch.attempt": attempt,
      });
      try {
        lastResult = await processEventBatch(
          server,
          startLedger,
          batchId,
          { traceparent: traceparentFor(attemptSpan) },
        );
        attemptSpan.attributes["batch.errors"] = lastResult.errors.length;
        endSpan(attemptSpan, lastResult.errors.length > 0 ? new Error(lastResult.errors[0]) : undefined);
      } catch (attemptError) {
        endSpan(attemptSpan, attemptError);
        throw attemptError;
      }

      if (lastResult.errors.length === 0) {
        endSpan(retrySpan);
        return lastResult;
      }

      if (attempt < config.maxRetries) {
        const backoffMs = Math.min(
          config.baseBackoffMs * Math.pow(2, attempt - 1),
          config.maxBackoffMs,
        );
        logger.warn(
          {
            traceId: retrySpan.traceId,
            spanId: retrySpan.spanId,
            batchId,
            attempt,
            errors: lastResult.errors.length,
            backoffMs,
          },
          "Batch processing failed, retrying with backoff",
        );
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    retrySpan.attributes["batch.attempts_exhausted"] = true;
    endSpan(retrySpan, new Error("Batch processing exhausted all retries"));
    return lastResult!;
  } catch (error) {
    endSpan(retrySpan, error);
    throw error;
  }
}
