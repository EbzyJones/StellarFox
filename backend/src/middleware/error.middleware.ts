import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { recordException, getActiveTraceContext } from '../observability/tracing';
import { reportErrorEvent } from '../observability/alerting';

const isProd = process.env.NODE_ENV === 'production';

interface TraceCorrelation {
  traceId?: string;
  spanId?: string;
}

function getTraceCorrelation(req: Request): TraceCorrelation {
  const active = getActiveTraceContext();
  const reqTrace = (req as Request & { traceId?: string; spanId?: string });
  const traceId = active?.traceId ?? reqTrace.traceId;
  const spanId = active?.spanId ?? reqTrace.spanId;
  return {
    ...(traceId && { traceId }),
    ...(spanId && { spanId }),
  };
}

function recordAndAlert(
  err: unknown,
  req: Request,
  statusCode: number,
  message: string,
  code?: string,
): TraceCorrelation {
  const trace = getTraceCorrelation(req);
  const requestId = (req as Request & { requestId?: string }).requestId;
  const stack = err instanceof Error ? err.stack : undefined;

  // Mark the active span as errored and attach exception attributes
  recordException(err instanceof Error ? err : new Error(message), {
    'error.type': err instanceof Error ? err.name : 'Error',
    'error.message': message,
    'error.stack': stack,
    'http.status_code': statusCode,
    ...(code && { 'error.code': code }),
    ...(requestId && { 'request.id': requestId }),
  });

  // Feed the error into alert correlation so it can be tied to traces and alerts
  reportErrorEvent({
    message,
    statusCode,
    ...(code && { code }),
    ...(requestId && { requestId }),
    ...trace,
    service: process.env.SERVICE_NAME ?? 'backend',
    timestamp: new Date().toISOString(),
    ...(stack && { stack }),
  });

  return trace;
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = (_req as Request & { requestId?: string }).requestId;

  if (err instanceof AppError) {
    const trace = recordAndAlert(err, _req, err.statusCode, err.message, err.code);

    if (err.statusCode >= 500) {
      logger.error({
        message: err.message,
        statusCode: err.statusCode,
        code: err.code,
        details: err.details,
        requestId,
        ...trace,
        ...(!isProd && { stack: err.stack }),
      });
    }
    
    // Never include stack trace in response body for any environment
    // Stack traces are only logged server-side
    res.status(err.statusCode).json({
      error: {
        statusCode: err.statusCode,
        message: err.message,
        ...(err.code && { code: err.code }),
        ...(err.details !== undefined && { details: err.details }),
        ...(requestId && { requestId }),
        ...(trace.traceId && { traceId: trace.traceId }),
      },
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  const trace = recordAndAlert(err, _req, 500, message);

  logger.error({
    message,
    requestId,
    ...trace,
    ...(!isProd && { stack: err instanceof Error ? err.stack : undefined }),
  });

  // In production, return generic error message
  // In development, include the actual error message but never the stack trace in response body
  res.status(500).json({
    error: {
      statusCode: 500,
      message: isProd ? 'Internal server error' : message,
      ...(requestId && { requestId }),
      ...(trace.traceId && { traceId: trace.traceId }),
    },
  });
}
