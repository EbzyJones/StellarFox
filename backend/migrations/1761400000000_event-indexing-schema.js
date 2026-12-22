/* eslint-disable camelcase */

/**
 * Event Indexing and Querying Schema
 * 
 * Implements high-performance event storage, indexing, and querying for blockchain events.
 * Requirements:
 * - Real-time capture: <5 minute indexing latency
 * - Query latency: <500ms p99
 * - Event capture: 100% coverage
 * - Historical retention: Configurable
 */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // ─────────────────────────────────────────────────────────────────────────────
  // Core Events Table with Composite Indexing
  // ─────────────────────────────────────────────────────────────────────────────
  pgm.createTable('blockchain_events_v2', {
    id: { type: 'bigserial', primaryKey: true },
    
    // Event Identity: Global unique identifier
    event_id: { type: 'text', notNull: true, unique: true }, // ledger:tx:event format
    
    // Location in Blockchain
    ledger_sequence: { type: 'integer', notNull: true },
    tx_index: { type: 'integer', notNull: true },
    event_index: { type: 'integer', notNull: true },
    
    // Transaction Details
    tx_hash: { type: 'text', notNull: true },
    tx_sender: { type: 'text' },
    
    // Contract Details
    contract_address: { type: 'text', notNull: true },
    event_type: { type: 'text', notNull: true },
    topics: { type: 'jsonb', default: '[]' },
    
    // Event Payload
    payload: { type: 'jsonb', notNull: true },
    
    // Timestamps
    ledger_close_time: { type: 'timestamptz', notNull: true },
    captured_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
    indexed_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
    
    // Processing Status
    processed: { type: 'boolean', notNull: true, default: false },
    processing_status: {
      type: 'text',
      notNull: true,
      default: 'pending',
      check: "processing_status IN ('pending', 'processing', 'completed', 'failed')"
    },
    processing_error: { type: 'text' },
    processed_at: { type: 'timestamptz' },
    
    // Data Quality Tracking
    is_duplicate: { type: 'boolean', notNull: true, default: false },
    is_reorg: { type: 'boolean', notNull: true, default: false },
    batch_id: { type: 'text' }, // Groups events from same polling batch
    
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Composite Indexes for Query Performance (<500ms p99)
  // ─────────────────────────────────────────────────────────────────────────────
  
  // Index 1: Contract + Type (most common filter)
  pgm.createIndex('blockchain_events_v2', ['contract_address', 'event_type'], {
    name: 'idx_events_contract_type'
  });
  
  // Index 2: Time range queries (ledger-based)
  pgm.createIndex('blockchain_events_v2', ['ledger_sequence'], {
    name: 'idx_events_ledger'
  });
  
  // Index 3: Time range queries (timestamp-based)
  pgm.createIndex('blockchain_events_v2', ['ledger_close_time'], {
    name: 'idx_events_timestamp'
  });
  
  // Index 4: Processing status
  pgm.createIndex('blockchain_events_v2', ['processed', 'processing_status'], {
    name: 'idx_events_processing'
  });
  
  // Index 5: Transaction hash lookup
  pgm.createIndex('blockchain_events_v2', ['tx_hash'], {
    name: 'idx_events_tx_hash'
  });
  
  // Index 6: Batch processing
  pgm.createIndex('blockchain_events_v2', ['batch_id'], {
    name: 'idx_events_batch'
  });
  
  // Index 7: Composite for common aggregations
  pgm.createIndex('blockchain_events_v2', ['contract_address', 'event_type', 'ledger_close_time'], {
    name: 'idx_events_contract_type_time'
  });
  
  // Index 8: Deduplication check (avoid doubles)
  pgm.createIndex('blockchain_events_v2', ['event_id', 'is_duplicate'], {
    name: 'idx_events_dedup'
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Event Query Cache Table (materialized views accelerator)
  // ─────────────────────────────────────────────────────────────────────────────
  pgm.createTable('event_aggregates', {
    id: { type: 'bigserial', primaryKey: true },
    
    // Aggregation Key
    contract_address: { type: 'text', notNull: true },
    event_type: { type: 'text', notNull: true },
    time_bucket: { type: 'text', notNull: true }, // e.g., '2024-12-21T00:00:00Z'
    bucket_size: { type: 'text', notNull: true }, // 'hour', 'day'
    
    // Aggregated Metrics
    event_count: { type: 'integer', notNull: true, default: 0 },
    unique_senders: { type: 'integer', notNull: true, default: 0 },
    unique_topics: { type: 'integer', notNull: true, default: 0 },
    duplicate_count: { type: 'integer', notNull: true, default: 0 },
    error_count: { type: 'integer', notNull: true, default: 0 },
    
    // Time Range
    min_ledger_sequence: { type: 'integer' },
    max_ledger_sequence: { type: 'integer' },
    min_ledger_close_time: { type: 'timestamptz' },
    max_ledger_close_time: { type: 'timestamptz' },
    
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
  });

  // Index for aggregate lookups
  pgm.createIndex('event_aggregates', ['contract_address', 'event_type', 'time_bucket'], {
    unique: true,
    name: 'idx_aggregates_contract_type_bucket'
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Event Processing Deduplication Table
  // ─────────────────────────────────────────────────────────────────────────────
  pgm.createTable('processed_events', {
    id: { type: 'bigserial', primaryKey: true },
    event_id: { type: 'text', notNull: true, unique: true },
    ledger_sequence: { type: 'integer', notNull: true },
    tx_index: { type: 'integer', notNull: true },
    event_index: { type: 'integer', notNull: true },
    event_data: { type: 'jsonb', notNull: true },
    processed_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
  });

  pgm.createIndex('processed_events', ['event_id'], {
    name: 'idx_processed_event_id'
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Historical Retention Configuration Table
  // ─────────────────────────────────────────────────────────────────────────────
  pgm.createTable('retention_config', {
    id: { type: 'serial', primaryKey: true },
    contract_address: { type: 'text', notNull: true, unique: true },
    retention_days: { type: 'integer', notNull: true, default: 365 },
    retention_ledgers: { type: 'integer' },
    keep_aggregates: { type: 'boolean', notNull: true, default: true },
    description: { type: 'text' },
    enabled: { type: 'boolean', notNull: true, default: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Event Indexing Metrics Table
  // ─────────────────────────────────────────────────────────────────────────────
  pgm.createTable('indexing_metrics', {
    id: { type: 'bigserial', primaryKey: true },
    metric_name: { type: 'text', notNull: true },
    metric_type: { type: 'text', notNull: true }, // 'gauge', 'counter', 'histogram'
    value: { type: 'numeric', notNull: true },
    dimensions: { type: 'jsonb', default: '{}' },
    recorded_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
  });

  pgm.createIndex('indexing_metrics', ['metric_name', 'recorded_at'], {
    name: 'idx_metrics_name_time'
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Event Filtering Rules Table
  // ─────────────────────────────────────────────────────────────────────────────
  pgm.createTable('event_filters', {
    id: { type: 'serial', primaryKey: true },
    filter_name: { type: 'text', notNull: true, unique: true },
    description: { type: 'text' },
    contract_addresses: { type: 'text[]', default: '{}' },
    event_types: { type: 'text[]', default: '{}' },
    tx_senders: { type: 'text[]', default: '{}' },
    min_ledger: { type: 'integer' },
    max_ledger: { type: 'integer' },
    enabled: { type: 'boolean', notNull: true, default: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('NOW()') },
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // Event Query Performance Optimization
  // ─────────────────────────────────────────────────────────────────────────────
  
  // Partial index for unprocessed events (most queries want processed events)
  pgm.createIndex('blockchain_events_v2', ['contract_address', 'event_type'], {
    name: 'idx_events_unprocessed',
    where: 'processed = false'
  });

  // Partial index for recent events (most common query)
  pgm.createIndex('blockchain_events_v2', ['contract_address', 'ledger_sequence'], {
    name: 'idx_events_recent',
    where: 'ledger_close_time > NOW() - INTERVAL \'7 days\''
  });
};

exports.down = (pgm) => {
  pgm.dropTable('event_filters');
  pgm.dropTable('indexing_metrics');
  pgm.dropTable('retention_config');
  pgm.dropTable('processed_events');
  pgm.dropTable('event_aggregates');
  pgm.dropTable('blockchain_events_v2');
};
