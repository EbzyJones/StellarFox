import { Pool, PoolClient, QueryConfig, QueryResult, QueryResultRow } from 'pg';
import { trace, context, SpanKind, SpanStatusCode, Span, Attributes } from '@opentelemetry/api';

const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://bankerchanger:bankerchanger@localhost:5432/bankerchanger';

const parseNumber = (value: string | undefined, defaultValue: number): number => {
  if (value) {
    const num = Number(value);
    if (!isNaN(num) && num > 0) {
      return num;
    }
  }
  return defaultValue;
};

const tracer = trace.getTracer('bankerchanger-db', '1.0.0');

const TRACE_CONTEXT_KEY = 'bankerchanger.traceContext';

const extractSqlText = (query: string | QueryConfig): string => {
  if (typeof query === 'string') {
    return query;
  }
  return query.text ?? '';
};

const summarizeSql = (sql: string): string => {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  return normalized.length > 200 ? `${normalized.slice(0, 200)}...` : normalized;
};

const extractOperation = (sql: string): string => {
  const match = sql.trim().match(/^([a-zA-Z]+)/);
  return match ? match[1].toUpperCase() : 'UNKNOWN';
};

const buildDbAttributes = (sql: string): Attributes => ({
  'db.system': 'postgresql',
  'db.name': 'bankerchanger',
  'db.operation': extractOperation(sql),
  'db.statement': summarizeSql(sql),
});

const serializeTraceContext = (): string | undefined => {
  const activeSpan = trace.getSpan(context.active());
  if (!activeSpan) {
    return undefined;
  }
  const spanContext = activeSpan.spanContext();
  if (!spanContext || !spanContext.traceId) {
    return undefined;
  }
  return JSON.stringify({
    traceId: spanContext.traceId,
    spanId: spanContext.spanId,
    traceFlags: spanContext.traceFlags,
  });
};

export const pool = new Pool({
  connectionString: DATABASE_URL,
  max: parseNumber(process.env.DB_POOL_MAX, 10),
  idleTimeoutMillis: parseNumber(process.env.DB_POOL_IDLE_TIMEOUT_MS, 30000),
  connectionTimeoutMillis: parseNumber(process.env.DB_POOL_CONNECTION_TIMEOUT_MS, 5000),
});

const originalConnect = pool.connect.bind(pool);

const instrumentedConnect = async (): Promise<PoolClient> => {
  const acquisitionSpan = tracer.startSpan('db.pool.acquire', {
    kind: SpanKind.CLIENT,
    attributes: {
      'db.system': 'postgresql',
      'db.name': 'bankerchanger',
      'db.pool.max': parseNumber(process.env.DB_POOL_MAX, 10),
    },
  });

  try {
    const client = await context.with(
      trace.setSpan(context.active(), acquisitionSpan),
      () => originalConnect(),
    );

    acquisitionSpan.setStatus({ code: SpanStatusCode.OK });
    acquisitionSpan.end();

    const traceContext = serializeTraceContext();
    if (traceContext) {
      (client as unknown as Record<string, unknown>)[TRACE_CONTEXT_KEY] = traceContext;
    }

    return client;
  } catch (error) {
    acquisitionSpan.recordException(error as Error);
    acquisitionSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: error instanceof Error ? error.message : String(error),
    });
    acquisitionSpan.end();
    throw error;
  }
};

(pool as unknown as { connect: typeof instrumentedConnect }).connect = instrumentedConnect;

const originalQuery = pool.query.bind(pool);

const instrumentedQuery = <R extends QueryResultRow = QueryResultRow>(
  query: string | QueryConfig,
  values?: unknown[],
  callback?: (err: Error, result: QueryResult<R>) => void,
): Promise<QueryResult<R>> | void => {
  const sql = extractSqlText(query);
  const querySpan = tracer.startSpan('db.query', {
    kind: SpanKind.CLIENT,
    attributes: buildDbAttributes(sql),
  });

  const runQuery = (): Promise<QueryResult<R>> => {
    return context.with(trace.setSpan(context.active(), querySpan), () => {
      if (typeof query === 'string') {
        return originalQuery<R>(query, values as never);
      }
      return originalQuery<R>(query as never);
    });
  };

  if (typeof callback === 'function') {
    runQuery()
      .then((result) => {
        querySpan.setStatus({ code: SpanStatusCode.OK });
        querySpan.end();
        callback(null as unknown as Error, result);
      })
      .catch((error: Error) => {
        querySpan.recordException(error);
        querySpan.setStatus({
          code: SpanStatusCode.ERROR,
          message: error.message,
        });
        querySpan.end();
        callback(error, undefined as unknown as QueryResult<R>);
      });
    return;
  }

  return runQuery()
    .then((result) => {
      querySpan.setStatus({ code: SpanStatusCode.OK });
      querySpan.end();
      return result;
    })
    .catch((error: Error) => {
      querySpan.recordException(error);
      querySpan.setStatus({
        code: SpanStatusCode.ERROR,
        message: error.message,
      });
      querySpan.end();
      throw error;
    });
};

(pool as unknown as { query: typeof instrumentedQuery }).query = instrumentedQuery;

const wrapClientQuery = (client: PoolClient): void => {
  const originalClientQuery = client.query.bind(client);

  const wrappedClientQuery = <R extends QueryResultRow = QueryResultRow>(
    query: string | QueryConfig,
    values?: unknown[],
    callback?: (err: Error, result: QueryResult<R>) => void,
  ): Promise<QueryResult<R>> | void => {
    const sql = extractSqlText(query);
    const querySpan = tracer.startSpan('db.query', {
      kind: SpanKind.CLIENT,
      attributes: buildDbAttributes(sql),
    });

    const runQuery = (): Promise<QueryResult<R>> => {
      return context.with(trace.setSpan(context.active(), querySpan), () => {
        if (typeof query === 'string') {
          return originalClientQuery<R>(query, values as never);
        }
        return originalClientQuery<R>(query as never);
      });
    };

    if (typeof callback === 'function') {
      runQuery()
        .then((result) => {
          querySpan.setStatus({ code: SpanStatusCode.OK });
          querySpan.end();
          callback(null as unknown as Error, result);
        })
        .catch((error: Error) => {
          querySpan.recordException(error);
          querySpan.setStatus({
            code: SpanStatusCode.ERROR,
            message: error.message,
          });
          querySpan.end();
          callback(error, undefined as unknown as QueryResult<R>);
        });
      return;
    }

    return runQuery()
      .then((result) => {
        querySpan.setStatus({ code: SpanStatusCode.OK });
        querySpan.end();
        return result;
      })
      .catch((error: Error) => {
        querySpan.recordException(error);
        querySpan.setStatus({
          code: SpanStatusCode.ERROR,
          message: error.message,
        });
        querySpan.end();
        throw error;
      });
  };

  (client as unknown as { query: typeof wrappedClientQuery }).query = wrappedClientQuery;
};

const originalConnectInstrumented = instrumentedConnect;

const instrumentedConnectWithClientWrapping = async (): Promise<PoolClient> => {
  const client = await originalConnectInstrumented();
  wrapClientQuery(client);
  return client;
};

(pool as unknown as { connect: typeof instrumentedConnectWithClientWrapping }).connect =
  instrumentedConnectWithClientWrapping;

pool.on('connect', (client: PoolClient) => {
  const span = tracer.startSpan('db.pool.connection.established', {
    kind: SpanKind.INTERNAL,
    attributes: {
      'db.system': 'postgresql',
      'db.name': 'bankerchanger',
    },
  });
  span.setStatus({ code: SpanStatusCode.OK });
  span.end();
  void client;
});

pool.on('error', (error: Error) => {
  const span = tracer.startSpan('db.pool.error', {
    kind: SpanKind.INTERNAL,
    attributes: {
      'db.system': 'postgresql',
      'db.name': 'bankerchanger',
    },
  });
  span.recordException(error);
  span.setStatus({
    code: SpanStatusCode.ERROR,
    message: error.message,
  });
  span.end();
});

export const withTraceContext = <T>(span: Span, fn: () => T): T => {
  return context.with(trace.setSpan(context.active(), span), fn);
};