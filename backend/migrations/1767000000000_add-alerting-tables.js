/**
 * Migration: Add alerting tables
 * Creates tables for alerts, on-call schedules, and escalation policies
 */

const { pgm } = require('node-pg-migrate');

exports.up = (pgm) => {
  // Alerts table
  pgm.createTable('alerts', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    title: {
      type: 'varchar(255)',
      notNull: true,
    },
    description: {
      type: 'text',
      notNull: true,
    },
    severity: {
      type: 'varchar(50)',
      notNull: true,
      check: "severity IN ('critical', 'high', 'medium', 'low', 'info')",
    },
    source: {
      type: 'varchar(255)',
      notNull: true,
    },
    status: {
      type: 'varchar(50)',
      notNull: true,
      default: 'triggered',
      check: "status IN ('triggered', 'acknowledged', 'resolved', 'escalated')",
    },
    tags: {
      type: 'jsonb',
      default: '{}',
    },
    metadata: {
      type: 'jsonb',
      default: '{}',
    },
    external_ids: {
      type: 'jsonb',
      default: '{}',
    },
    triggered_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
    acknowledged_at: {
      type: 'timestamp',
    },
    resolved_at: {
      type: 'timestamp',
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  // Create indexes for alerts
  pgm.createIndex('alerts', 'severity');
  pgm.createIndex('alerts', 'source');
  pgm.createIndex('alerts', 'status');
  pgm.createIndex('alerts', 'triggered_at');
  pgm.createIndex('alerts', ['severity', 'status']);
  pgm.createIndex('alerts', 'tags', { using: 'gin' });

  // Alert notifications table
  pgm.createTable('alert_notifications', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    alert_id: {
      type: 'uuid',
      notNull: true,
      references: 'alerts(id)',
      onDelete: 'cascade',
    },
    channel: {
      type: 'varchar(50)',
      notNull: true,
      check: "channel IN ('email', 'sms', 'slack', 'pagerduty', 'webhook')",
    },
    recipient: {
      type: 'varchar(255)',
      notNull: true,
    },
    status: {
      type: 'varchar(50)',
      notNull: true,
      default: 'pending',
      check: "status IN ('pending', 'sent', 'failed', 'skipped')",
    },
    scheduled_for: {
      type: 'timestamp',
      notNull: true,
    },
    sent_at: {
      type: 'timestamp',
    },
    retry_count: {
      type: 'int',
      notNull: true,
      default: 0,
    },
    error: {
      type: 'text',
    },
    metadata: {
      type: 'jsonb',
      default: '{}',
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('alert_notifications', 'alert_id');
  pgm.createIndex('alert_notifications', 'status');
  pgm.createIndex('alert_notifications', 'channel');

  // On-call schedules table
  pgm.createTable('oncall_schedules', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    name: {
      type: 'varchar(255)',
      notNull: true,
    },
    type: {
      type: 'varchar(50)',
      notNull: true,
      check: "type IN ('weekly', 'biweekly', 'custom')",
    },
    timezone: {
      type: 'varchar(50)',
      notNull: true,
    },
    pagerduty_schedule_id: {
      type: 'varchar(255)',
    },
    enabled: {
      type: 'boolean',
      notNull: true,
      default: true,
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('oncall_schedules', 'enabled');

  // Schedule layers table
  pgm.createTable('schedule_layers', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    schedule_id: {
      type: 'uuid',
      notNull: true,
      references: 'oncall_schedules(id)',
      onDelete: 'cascade',
    },
    name: {
      type: 'varchar(255)',
      notNull: true,
    },
    start_date: {
      type: 'timestamp',
      notNull: true,
    },
    end_date: {
      type: 'timestamp',
    },
    rotation_turn_length: {
      type: 'int',
      notNull: true,
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('schedule_layers', 'schedule_id');

  // Schedule members table
  pgm.createTable('schedule_members', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    layer_id: {
      type: 'uuid',
      notNull: true,
      references: 'schedule_layers(id)',
      onDelete: 'cascade',
    },
    name: {
      type: 'varchar(255)',
      notNull: true,
    },
    email: {
      type: 'varchar(255)',
      notNull: true,
    },
    phone: {
      type: 'varchar(20)',
    },
    slack_id: {
      type: 'varchar(255)',
    },
    position: {
      type: 'int',
      notNull: true,
    },
    active: {
      type: 'boolean',
      notNull: true,
      default: true,
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('schedule_members', 'layer_id');
  pgm.createIndex('schedule_members', 'email');

  // Escalation policies table
  pgm.createTable('escalation_policies', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    name: {
      type: 'varchar(255)',
      notNull: true,
    },
    pagerduty_policy_id: {
      type: 'varchar(255)',
    },
    repeat_enabled: {
      type: 'boolean',
      notNull: true,
      default: true,
    },
    repeat_count: {
      type: 'int',
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  // Escalation levels table
  pgm.createTable('escalation_levels', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    policy_id: {
      type: 'uuid',
      notNull: true,
      references: 'escalation_policies(id)',
      onDelete: 'cascade',
    },
    level: {
      type: 'int',
      notNull: true,
    },
    delay_minutes: {
      type: 'int',
      notNull: true,
    },
    notify_schedules: {
      type: 'uuid[]',
      default: '{}',
    },
    notify_users: {
      type: 'uuid[]',
      default: '{}',
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('escalation_levels', 'policy_id');

  // Alert routing rules table
  pgm.createTable('alert_routing_rules', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    name: {
      type: 'varchar(255)',
      notNull: true,
    },
    enabled: {
      type: 'boolean',
      notNull: true,
      default: true,
    },
    priority: {
      type: 'int',
      notNull: true,
    },
    conditions: {
      type: 'jsonb',
      notNull: true,
      default: '[]',
    },
    actions: {
      type: 'jsonb',
      notNull: true,
      default: '[]',
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('alert_routing_rules', 'enabled');
  pgm.createIndex('alert_routing_rules', 'priority');

  // Alert silence rules table
  pgm.createTable('alert_silence_rules', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    name: {
      type: 'varchar(255)',
      notNull: true,
    },
    enabled: {
      type: 'boolean',
      notNull: true,
      default: true,
    },
    conditions: {
      type: 'jsonb',
      notNull: true,
      default: '[]',
    },
    duration: {
      type: 'int',
      notNull: true,
    },
    reason: {
      type: 'text',
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('now()'),
    },
    expires_at: {
      type: 'timestamp',
      notNull: true,
    },
  });

  pgm.createIndex('alert_silence_rules', 'enabled');
  pgm.createIndex('alert_silence_rules', 'expires_at');

  // ===========================================================================
  // Observability persistence layer
  // ===========================================================================

  // ---------------------------------------------------------------------------
  // Partition-creation helpers
  // ---------------------------------------------------------------------------

  // Creates a monthly partition for a time-partitioned table if it does not
  // already exist. `tableName` must be a partitioned parent table whose
  // partition key is the `timestamp` column.
  pgm.sql(`
    CREATE OR REPLACE FUNCTION create_monthly_partition(
      p_table_name text,
      p_partition_date timestamptz
    ) RETURNS text AS $$
    DECLARE
      v_start timestamptz := date_trunc('month', p_partition_date);
      v_end timestamptz := v_start + interval '1 month';
      v_partition_name text := format(
        '%s_%s',
        p_table_name,
        to_char(v_start, 'YYYY_MM')
      );
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relname = v_partition_name
          AND n.nspname = current_schema()
      ) THEN
        EXECUTE format(
          'CREATE TABLE %I PARTITION OF %I FOR VALUES FROM (%L) TO (%L)',
          v_partition_name,
          p_table_name,
          v_start,
          v_end
        );
      END IF;
      RETURN v_partition_name;
    END;
    $$ LANGUAGE plpgsql;
  `);

  // Creates a daily partition for a time-partitioned table if it does not
  // already exist.
  pgm.sql(`
    CREATE OR REPLACE FUNCTION create_daily_partition(
      p_table_name text,
      p_partition_date timestamptz
    ) RETURNS text AS $$
    DECLARE
      v_start timestamptz := date_trunc('day', p_partition_date);
      v_end timestamptz := v_start + interval '1 day';
      v_partition_name text := format(
        '%s_%s',
        p_table_name,
        to_char(v_start, 'YYYY_MM_DD')
      );
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relname = v_partition_name
          AND n.nspname = current_schema()
      ) THEN
        EXECUTE format(
          'CREATE TABLE %I PARTITION OF %I FOR VALUES FROM (%L) TO (%L)',
          v_partition_name,
          p_table_name,
          v_start,
          v_end
        );
      END IF;
      RETURN v_partition_name;
    END;
    $$ LANGUAGE plpgsql;
  `);

  // Ensures partitions exist for the current month and the next `p_months`
  // months for a monthly-partitioned table.
  pgm.sql(`
    CREATE OR REPLACE FUNCTION ensure_monthly_partitions(
      p_table_name text,
      p_months int DEFAULT 2
    ) RETURNS int AS $$
    DECLARE
      v_i int;
      v_count int := 0;
    BEGIN
      FOR v_i IN 0..p_months LOOP
        PERFORM create_monthly_partition(
          p_table_name,
          now() + (v_i || ' months')::interval
        );
        v_count := v_count + 1;
      END LOOP;
      RETURN v_count;
    END;
    $$ LANGUAGE plpgsql;
  `);

  // Drops partitions of a monthly-partitioned table whose range ends before
  // the retention cutoff. Returns the number of dropped partitions.
  pgm.sql(`
    CREATE OR REPLACE FUNCTION drop_expired_partitions(
      p_table_name text,
      p_retention_days int
    ) RETURNS int AS $$
    DECLARE
      v_cutoff timestamptz := now() - (p_retention_days || ' days')::interval;
      v_rec record;
      v_dropped int := 0;
    BEGIN
      FOR v_rec IN
        SELECT c.relname AS partition_name
        FROM pg_inherits i
        JOIN pg_class c ON c.oid = i.inhrelid
        JOIN pg_class p ON p.oid = i.inhparent
        JOIN pg_namespace n ON n.oid = p.relnamespace
        WHERE p.relname = p_table_name
          AND n.nspname = current_schema()
          AND pg_get_expr(c.relpartbound, c.oid) IS NOT NULL
      LOOP
        -- Partition names end with a date suffix; parse it to compare.
        IF v_rec.partition_name ~ '_(\\d{4}_\\d{2}(_\\d{2})?)$' THEN
          DECLARE
            v_suffix text := substring(v_rec.partition_name from '_(\\d{4}_\\d{2}(_\\d{2})?)$');
            v_part_start timestamptz;
          BEGIN
            IF length(v_suffix) = 7 THEN
              v_part_start := to_timestamp(v_suffix || '_01', 'YYYY_MM_DD');
            ELSE
              v_part_start := to_timestamp(v_suffix, 'YYYY_MM_DD');
            END IF;
            IF v_part_start + interval '1 month' <= v_cutoff THEN
              EXECUTE format('DROP TABLE IF EXISTS %I', v_rec.partition_name);
              v_dropped := v_dropped + 1;
            END IF;
          END;
        END IF;
      END LOOP;
      RETURN v_dropped;
    END;
    $$ LANGUAGE plpgsql;
  `);

  // ---------------------------------------------------------------------------
  // Traces (monthly partitioned)
  // ---------------------------------------------------------------------------
  pgm.createTable(
    'traces',
    {
      id: {
        type: 'uuid',
        primaryKey: true,
        default: pgm.func('gen_random_uuid()'),
      },
      trace_id: {
        type: 'varchar(64)',
        notNull: true,
      },
      root_service: {
        type: 'varchar(255)',
        notNull: true,
      },
      root_operation: {
        type: 'varchar(255)',
      },
      start_time: {
        type: 'timestamptz',
        notNull: true,
      },
      end_time: {
        type: 'timestamptz',
      },
      duration_ms: {
        type: 'double precision',
      },
      status: {
        type: 'varchar(50)',
        notNull: true,
        default: 'unset',
        check: "status IN ('unset', 'ok', 'error')",
      },
      has_error: {
        type: 'boolean',
        notNull: true,
        default: false,
      },
      span_count: {
        type: 'int',
        notNull: true,
        default: 0,
      },
      service_count: {
        type: 'int',
        notNull: true,
        default: 0,
      },
      attributes: {
        type: 'jsonb',
        notNull: true,
        default: '{}',
      },
      created_at: {
        type: 'timestamptz',
        notNull: true,
        default: pgm.func('now()'),
      },
    },
    {
      ifNotExists: false,
    }
  );

  // Convert traces to a monthly-partitioned table keyed on start_time.
  pgm.sql(`
    ALTER TABLE traces
      DROP CONSTRAINT IF EXISTS traces_pkey;
    ALTER TABLE traces
      ADD PRIMARY KEY (id, start_time);
    ALTER TABLE traces
      ALTER COLUMN start_time SET NOT NULL;
  `);
  pgm.sql(`
    CREATE TABLE traces_partitioned (LIKE traces INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)
      PARTITION BY RANGE (start_time);
  `);
  pgm.sql(`
    INSERT INTO traces_partitioned SELECT * FROM traces;
    DROP TABLE traces;
    ALTER TABLE traces_partitioned RENAME TO traces;
  `);

  pgm.createIndex('traces', 'trace_id');
  pgm.createIndex('traces', 'root_service');
  pgm.createIndex('traces', 'root_operation');
  pgm.createIndex('traces', 'start_time');
  pgm.createIndex('traces', ['root_service', 'start_time']);
  pgm.createIndex('traces', 'has_error');
  pgm.createIndex('traces', 'attributes', { using: 'gin' });

  // ---------------------------------------------------------------------------
  // Spans (monthly partitioned)
  // ---------------------------------------------------------------------------
  pgm.createTable('spans', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    trace_id: {
      type: 'varchar(64)',
      notNull: true,
    },
    span_id: {
      type: 'varchar(32)',
      notNull: true,
    },
    parent_span_id: {
      type: 'varchar(32)',
    },
    service: {
      type: 'varchar(255)',
      notNull: true,
    },
    operation: {
      type: 'varchar(255)',
      notNull: true,
    },
    start_time: {
      type: 'timestamptz',
      notNull: true,
    },
    end_time: {
      type: 'timestamptz',
    },
    duration_ms: {
      type: 'double precision',
    },
    status: {
      type: 'varchar(50)',
      notNull: true,
      default: 'unset',
      check: "status IN ('unset', 'ok', 'error')",
    },
    has_error: {
      type: 'boolean',
      notNull: true,
      default: false,
    },
    kind: {
      type: 'varchar(50)',
      default: 'internal',
      check: "kind IN ('internal', 'server', 'client', 'producer', 'consumer')",
    },
    attributes: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    events: {
      type: 'jsonb',
      notNull: true,
      default: '[]',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.sql(`
    ALTER TABLE spans
      DROP CONSTRAINT IF EXISTS spans_pkey;
    ALTER TABLE spans
      ADD PRIMARY KEY (id, start_time);
  `);
  pgm.sql(`
    CREATE TABLE spans_partitioned (LIKE spans INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)
      PARTITION BY RANGE (start_time);
  `);
  pgm.sql(`
    INSERT INTO spans_partitioned SELECT * FROM spans;
    DROP TABLE spans;
    ALTER TABLE spans_partitioned RENAME TO spans;
  `);

  pgm.createIndex('spans', 'trace_id');
  pgm.createIndex('spans', 'span_id');
  pgm.createIndex('spans', 'parent_span_id');
  pgm.createIndex('spans', 'service');
  pgm.createIndex('spans', 'operation');
  pgm.createIndex('spans', 'start_time');
  pgm.createIndex('spans', ['service', 'operation', 'start_time']);
  pgm.createIndex('spans', 'has_error');
  pgm.createIndex('spans', 'attributes', { using: 'gin' });

  // ---------------------------------------------------------------------------
  // Metric series and labeled samples
  // ---------------------------------------------------------------------------
  pgm.createTable('metric_series', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    name: {
      type: 'varchar(255)',
      notNull: true,
    },
    metric_type: {
      type: 'varchar(50)',
      notNull: true,
      check: "metric_type IN ('counter', 'gauge', 'histogram', 'summary')",
    },
    labels: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    labels_hash: {
      type: 'varchar(64)',
      notNull: true,
    },
    unit: {
      type: 'varchar(50)',
    },
    description: {
      type: 'text',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('metric_series', ['name', 'labels_hash'], { unique: true });
  pgm.createIndex('metric_series', 'name');
  pgm.createIndex('metric_series', 'metric_type');
  pgm.createIndex('metric_series', 'labels', { using: 'gin' });

  // Raw metric samples (15-second resolution, 30-day retention)
  pgm.createTable('metric_samples', {
    id: {
      type: 'bigserial',
      primaryKey: true,
    },
    series_id: {
      type: 'uuid',
      notNull: true,
      references: 'metric_series(id)',
      onDelete: 'cascade',
    },
    timestamp: {
      type: 'timestamptz',
      notNull: true,
    },
    value: {
      type: 'double precision',
      notNull: true,
    },
    count: {
      type: 'bigint',
    },
    sum: {
      type: 'double precision',
    },
    min: {
      type: 'double precision',
    },
    max: {
      type: 'double precision',
    },
    labels: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('metric_samples', ['series_id', 'timestamp']);
  pgm.createIndex('metric_samples', 'timestamp');
  pgm.createIndex('metric_samples', 'labels', { using: 'gin' });

  // 5-minute aggregated rollups (1-year retention)
  pgm.createTable('metric_rollups_5m', {
    id: {
      type: 'bigserial',
      primaryKey: true,
    },
    series_id: {
      type: 'uuid',
      notNull: true,
      references: 'metric_series(id)',
      onDelete: 'cascade',
    },
    bucket_start: {
      type: 'timestamptz',
      notNull: true,
    },
    count: {
      type: 'bigint',
      notNull: true,
      default: 0,
    },
    sum: {
      type: 'double precision',
      notNull: true,
      default: 0,
    },
    min: {
      type: 'double precision',
    },
    max: {
      type: 'double precision',
    },
    avg: {
      type: 'double precision',
    },
    p50: {
      type: 'double precision',
    },
    p95: {
      type: 'double precision',
    },
    p99: {
      type: 'double precision',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('metric_rollups_5m', ['series_id', 'bucket_start'], { unique: true });
  pgm.createIndex('metric_rollups_5m', 'bucket_start');

  // Hourly aggregated rollups (1+ year retention)
  pgm.createTable('metric_rollups_1h', {
    id: {
      type: 'bigserial',
      primaryKey: true,
    },
    series_id: {
      type: 'uuid',
      notNull: true,
      references: 'metric_series(id)',
      onDelete: 'cascade',
    },
    bucket_start: {
      type: 'timestamptz',
      notNull: true,
    },
    count: {
      type: 'bigint',
      notNull: true,
      default: 0,
    },
    sum: {
      type: 'double precision',
      notNull: true,
      default: 0,
    },
    min: {
      type: 'double precision',
    },
    max: {
      type: 'double precision',
    },
    avg: {
      type: 'double precision',
    },
    p50: {
      type: 'double precision',
    },
    p95: {
      type: 'double precision',
    },
    p99: {
      type: 'double precision',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('metric_rollups_1h', ['series_id', 'bucket_start'], { unique: true });
  pgm.createIndex('metric_rollups_1h', 'bucket_start');

  // ---------------------------------------------------------------------------
  // Logs (daily partitioned, full-text searchable)
  // ---------------------------------------------------------------------------
  pgm.createTable('logs', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    timestamp: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
    environment: {
      type: 'varchar(50)',
      notNull: true,
    },
    service: {
      type: 'varchar(255)',
      notNull: true,
    },
    level: {
      type: 'varchar(20)',
      notNull: true,
      check: "level IN ('debug', 'info', 'warn', 'error', 'fatal')",
    },
    message: {
      type: 'text',
      notNull: true,
    },
    trace_id: {
      type: 'varchar(64)',
    },
    span_id: {
      type: 'varchar(32)',
    },
    request_id: {
      type: 'varchar(128)',
    },
    user_id: {
      type: 'varchar(128)',
    },
    fields: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    search_vector: {
      type: 'tsvector',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.sql(`
    ALTER TABLE logs
      DROP CONSTRAINT IF EXISTS logs_pkey;
    ALTER TABLE logs
      ADD PRIMARY KEY (id, timestamp);
  `);
  pgm.sql(`
    CREATE TABLE logs_partitioned (LIKE logs INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)
      PARTITION BY RANGE (timestamp);
  `);
  pgm.sql(`
    INSERT INTO logs_partitioned SELECT * FROM logs;
    DROP TABLE logs;
    ALTER TABLE logs_partitioned RENAME TO logs;
  `);

  pgm.createIndex('logs', 'timestamp');
  pgm.createIndex('logs', ['environment', 'timestamp']);
  pgm.createIndex('logs', ['service', 'timestamp']);
  pgm.createIndex('logs', ['level', 'timestamp']);
  pgm.createIndex('logs', 'trace_id');
  pgm.createIndex('logs', 'request_id');
  pgm.createIndex('logs', 'fields', { using: 'gin' });
  pgm.createIndex('logs', 'search_vector', { using: 'gin' });

  // Keep the tsvector column in sync with message + structured fields.
  pgm.sql(`
    CREATE OR REPLACE FUNCTION logs_search_vector_update() RETURNS trigger AS $$
    BEGIN
      NEW.search_vector :=
        setweight(to_tsvector('english', coalesce(NEW.message, '')), 'A') ||
        setweight(to_tsvector('english', coalesce(NEW.service, '')), 'B') ||
        setweight(to_tsvector('english', coalesce(NEW.fields::text, '')), 'C');
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
  `);

  pgm.sql(`
    CREATE TRIGGER logs_search_vector_trigger
      BEFORE INSERT OR UPDATE ON logs
      FOR EACH ROW
      EXECUTE FUNCTION logs_search_vector_update();
  `);

  // ---------------------------------------------------------------------------
  // Alert lifecycle tables
  // ---------------------------------------------------------------------------

  // Alert rules
  pgm.createTable('alert_rules', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    name: {
      type: 'varchar(255)',
      notNull: true,
    },
    description: {
      type: 'text',
    },
    enabled: {
      type: 'boolean',
      notNull: true,
      default: true,
    },
    severity: {
      type: 'varchar(50)',
      notNull: true,
      check: "severity IN ('critical', 'high', 'medium', 'low', 'info')",
    },
    query: {
      type: 'text',
      notNull: true,
    },
    condition: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    threshold: {
      type: 'double precision',
    },
    for_duration_seconds: {
      type: 'int',
      notNull: true,
      default: 0,
    },
    evaluation_interval_seconds: {
      type: 'int',
      notNull: true,
      default: 60,
    },
    labels: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    annotations: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    runbook_url: {
      type: 'text',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex('alert_rules', 'enabled');
  pgm.createIndex('alert_rules', 'severity');
  pgm.createIndex('alert_rules', 'labels', { using: 'gin' });

  // Alert instances (fired alerts tied to rules)
  pgm.createTable('alert_instances', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    rule_id: {
      type: 'uuid',
      references: 'alert_rules(id)',
      onDelete: 'set null',
    },
    fingerprint: {
      type: 'varchar(64)',
      notNull: true,
    },
    title: {
      type: 'varchar(255)',
      notNull: true,
    },
    description: {
      type: 'text',
    },
    severity: {
      type: 'varchar(50)',
      notNull: true,
      check: "severity IN ('critical', 'high', 'medium', 'low', 'info')",
    },
    status: {
      type: 'varchar(50)',
      notNull: true,
      default: 'firing',
      check: "status IN ('firing', 'acknowledged', 'resolved', 'silenced', 'suppressed')",
    },
    labels: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    annotations: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    value: {
      type: 'double precision',
    },
    started_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
    acknowledged_at: {
      type: 'timestamptz',
    },
    acknowledged_by: {
      type: 'varchar(255)',
    },
    resolved_at: {
      type: 'timestamptz',
    },
    silenced_until: {
      type: 'timestamptz',
    },
    dedup_count: {
      type: 'int',
      notNull: true,
      default: 1,
    },
    last_seen_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
    updated_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('now()'),
    },
  });

  pgm.createIndex