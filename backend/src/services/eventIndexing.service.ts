/**
 * Event Indexing Service
 * 
 * Handles real-time blockchain event capture, storage, deduplication,
 * and efficient indexing for sub-500ms query performance.
 * 
 * Requirements:
 * - Real-time capture: <5 minute indexing latency
 * - Query latency: <500ms p99
 * - Event capture: 100% coverage with deduplication
 * - Historical retention: Configurable
 */

import { pool } from '../config/db';
import { logger } from '../utils/logger';

export interface RawBlockchainEvent {
  eventId: string; // ledger:tx:event
  ledgerSequence: number;
  txIndex: number;
  eventIndex: number;
  txHash: string;
  txSender?: string;
  contractAddress: string;
  eventType: string;
  topics: string[];
  payload: Record<string, any>;
  ledgerCloseTime: Date;
  capturedAt?: Date;
}

export interface IndexedEvent {
  id: bigint;
  eventId: string;
  ledgerSequence: number;
  txIndex: number;
  eventIndex: number;
  txHash: string;
  contractAddress: string;
  eventType: string;
  topics: string[];
  payload: Record<string, any>;
  ledgerCloseTime: Date;
  processed: boolean;
  processingStatus: 'pending' | 'processing' | 'completed' | 'failed';
  processingError?: string;
  isDuplicate: boolean;
  batchId?: string;
  capturedAt: Date;
  indexedAt: Date;
}

export interface EventQueryOptions {
  contractAddress?: string;
  eventType?: string;
  txSender?: string;
  minLedger?: number;
  maxLedger?: number;
  startTime?: Date;
  endTime?: Date;
  processed?: boolean;
  limit?: number;
  offset?: number;
}

export interface EventAggregation {
  eventCount: number;
  uniqueSenders: number;
  uniqueTopics: number;
  duplicateCount: number;
  errorCount: number;
  minLedger: number;
  maxLedger: number;
  timeRange: { start: Date; end: Date };
}

/**
 * Core Event Indexing Service
 */
export class EventIndexingService {
  private static readonly TABLE = 'blockchain_events_v2';
  private static readonly DEDUP_TABLE = 'processed_events';
  private static readonly AGGREGATE_TABLE = 'event_aggregates';
  private static readonly METRICS_TABLE = 'indexing_metrics';

  /**
   * Indexes a raw blockchain event into the database.
   * Handles deduplication, validation, and batch optimization.
   * 
   * @param event Raw blockchain event from RPC
   * @param batchId Optional batch identifier for grouping related events
   * @returns Indexed event record or null if duplicate
   */
  async indexEvent(event: RawBlockchainEvent, batchId?: string): Promise<IndexedEvent | null> {
    const client = await pool.connect();
    
    try {
      // Check for duplicates first (before acquiring transaction)
      const existingEvent = await this.checkDuplicate(event.eventId);
      if (existingEvent) {
        await this.recordMetric('event_duplicate_detected', 1, {
          contractAddress: event.contractAddress,
          eventType: event.eventType,
        });
        return null;
      }

      // Insert into indexed events table
      const insertQuery = `
        INSERT INTO ${EventIndexingService.TABLE} (
          event_id,
          ledger_sequence,
          tx_index,
          event_index,
          tx_hash,
          tx_sender,
          contract_address,
          event_type,
          topics,
          payload,
          ledger_close_time,
          captured_at,
          indexed_at,
          processed,
          processing_status,
          batch_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), $13, $14, $15)
        ON CONFLICT (event_id) DO NOTHING
        RETURNING *;
      `;

      const result = await client.query(insertQuery, [
        event.eventId,
        event.ledgerSequence,
        event.txIndex,
        event.eventIndex,
        event.txHash,
        event.txSender,
        event.contractAddress,
        event.eventType,
        JSON.stringify(event.topics),
        JSON.stringify(event.payload),
        event.ledgerCloseTime,
        event.capturedAt || new Date(),
        false, // processed
        'pending', // processing_status
        batchId,
      ]);

      if (result.rows.length === 0) {
        return null; // Duplicate event (conflict)
      }

      const row = result.rows[0];
      
      // Record metrics
      await this.recordMetric('event_indexed', 1, {
        contractAddress: event.contractAddress,
        eventType: event.eventType,
      });

      return this.mapRowToIndexedEvent(row);
    } catch (error) {
      logger.error('Error indexing event:', error, { eventId: event.eventId });
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Batch indexes multiple events in a single transaction.
   * Ensures atomic writes and optimizes database round-trips.
   * 
   * @param events Array of raw blockchain events
   * @param batchId Unique batch identifier
   * @returns Count of successfully indexed events
   */
  async indexEventBatch(events: RawBlockchainEvent[], batchId: string): Promise<number> {
    const client = await pool.connect();
    
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');

      // Check for duplicates in batch
      const eventIds = events.map(e => e.eventId);
      const existingQuery = `
        SELECT event_id FROM ${EventIndexingService.TABLE}
        WHERE event_id = ANY($1)
      `;
      const existingResult = await client.query(existingQuery, [eventIds]);
      const existingIds = new Set(existingResult.rows.map(r => r.event_id));

      // Filter out duplicates
      const newEvents = events.filter(e => !existingIds.has(e.eventId));

      if (newEvents.length === 0) {
        await client.query('COMMIT');
        return 0;
      }

      // Bulk insert new events
      let indexed = 0;
      for (const event of newEvents) {
        const insertQuery = `
          INSERT INTO ${EventIndexingService.TABLE} (
            event_id, ledger_sequence, tx_index, event_index, tx_hash,
            tx_sender, contract_address, event_type, topics, payload,
            ledger_close_time, captured_at, indexed_at, processed,
            processing_status, batch_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), $13, $14, $15)
        `;

        const result = await client.query(insertQuery, [
          event.eventId,
          event.ledgerSequence,
          event.txIndex,
          event.eventIndex,
          event.txHash,
          event.txSender,
          event.contractAddress,
          event.eventType,
          JSON.stringify(event.topics),
          JSON.stringify(event.payload),
          event.ledgerCloseTime,
          event.capturedAt || new Date(),
          false,
          'pending',
          batchId,
        ]);

        if (result.rowCount && result.rowCount > 0) {
          indexed++;
        }
      }

      await client.query('COMMIT');

      // Record batch metrics
      await this.recordMetric('event_batch_indexed', indexed, {
        batchId,
        totalEvents: events.length,
      });

      return indexed;
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Error indexing event batch:', error, { batchId });
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Queries indexed events with high-performance filters.
   * Uses optimized indexes for <500ms p99 latency.
   * 
   * @param options Query filters and pagination
   * @returns Array of indexed events
   */
  async queryEvents(options: EventQueryOptions): Promise<IndexedEvent[]> {
    let query = `SELECT * FROM ${EventIndexingService.TABLE} WHERE 1=1`;
    const params: any[] = [];
    let paramIndex = 1;

    // Build query with optional filters
    if (options.contractAddress) {
      query += ` AND contract_address = $${paramIndex++}`;
      params.push(options.contractAddress);
    }

    if (options.eventType) {
      query += ` AND event_type = $${paramIndex++}`;
      params.push(options.eventType);
    }

    if (options.txSender) {
      query += ` AND tx_sender = $${paramIndex++}`;
      params.push(options.txSender);
    }

    if (options.minLedger !== undefined) {
      query += ` AND ledger_sequence >= $${paramIndex++}`;
      params.push(options.minLedger);
    }

    if (options.maxLedger !== undefined) {
      query += ` AND ledger_sequence <= $${paramIndex++}`;
      params.push(options.maxLedger);
    }

    if (options.startTime) {
      query += ` AND ledger_close_time >= $${paramIndex++}`;
      params.push(options.startTime);
    }

    if (options.endTime) {
      query += ` AND ledger_close_time <= $${paramIndex++}`;
      params.push(options.endTime);
    }

    if (options.processed !== undefined) {
      query += ` AND processed = $${paramIndex++}`;
      params.push(options.processed);
    }

    // Sort by ledger sequence (ascending) for consistent ordering
    query += ` ORDER BY ledger_sequence ASC, tx_index ASC, event_index ASC`;

    // Pagination
    const limit = Math.min(options.limit || 100, 1000); // Cap at 1000
    const offset = options.offset || 0;
    query += ` LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
    params.push(limit, offset);

    try {
      const result = await pool.query(query, params);
      return result.rows.map(row => this.mapRowToIndexedEvent(row));
    } catch (error) {
      logger.error('Error querying events:', error, { options });
      throw error;
    }
  }

  /**
   * Counts events matching the given query options.
   * Useful for pagination and monitoring.
   * 
   * @param options Query filters
   * @returns Count of matching events
   */
  async countEvents(options: Omit<EventQueryOptions, 'limit' | 'offset'>): Promise<number> {
    let query = `SELECT COUNT(*) as count FROM ${EventIndexingService.TABLE} WHERE 1=1`;
    const params: any[] = [];
    let paramIndex = 1;

    // Build query with same filters as queryEvents
    if (options.contractAddress) {
      query += ` AND contract_address = $${paramIndex++}`;
      params.push(options.contractAddress);
    }

    if (options.eventType) {
      query += ` AND event_type = $${paramIndex++}`;
      params.push(options.eventType);
    }

    if (options.txSender) {
      query += ` AND tx_sender = $${paramIndex++}`;
      params.push(options.txSender);
    }

    if (options.minLedger !== undefined) {
      query += ` AND ledger_sequence >= $${paramIndex++}`;
      params.push(options.minLedger);
    }

    if (options.maxLedger !== undefined) {
      query += ` AND ledger_sequence <= $${paramIndex++}`;
      params.push(options.maxLedger);
    }

    if (options.startTime) {
      query += ` AND ledger_close_time >= $${paramIndex++}`;
      params.push(options.startTime);
    }

    if (options.endTime) {
      query += ` AND ledger_close_time <= $${paramIndex++}`;
      params.push(options.endTime);
    }

    if (options.processed !== undefined) {
      query += ` AND processed = $${paramIndex++}`;
      params.push(options.processed);
    }

    try {
      const result = await pool.query(query, params);
      return parseInt(result.rows[0].count, 10);
    } catch (error) {
      logger.error('Error counting events:', error, { options });
      throw error;
    }
  }

  /**
   * Retrieves aggregated event metrics for a contract and time period.
   * Supports efficient reporting and analytics.
   * 
   * @param contractAddress Contract address to aggregate for
   * @param startTime Start time for aggregation window
   * @param endTime End time for aggregation window
   * @returns Aggregated event metrics
   */
  async aggregateEvents(
    contractAddress: string,
    startTime: Date,
    endTime: Date,
  ): Promise<EventAggregation> {
    const query = `
      SELECT
        COUNT(*) as event_count,
        COUNT(DISTINCT tx_sender) as unique_senders,
        COUNT(DISTINCT topics) as unique_topics,
        SUM(CASE WHEN is_duplicate THEN 1 ELSE 0 END) as duplicate_count,
        SUM(CASE WHEN processing_status = 'failed' THEN 1 ELSE 0 END) as error_count,
        MIN(ledger_sequence) as min_ledger,
        MAX(ledger_sequence) as max_ledger,
        MIN(ledger_close_time) as min_time,
        MAX(ledger_close_time) as max_time
      FROM ${EventIndexingService.TABLE}
      WHERE contract_address = $1
        AND ledger_close_time >= $2
        AND ledger_close_time <= $3
    `;

    try {
      const result = await pool.query(query, [contractAddress, startTime, endTime]);
      const row = result.rows[0];

      return {
        eventCount: parseInt(row.event_count, 10),
        uniqueSenders: parseInt(row.unique_senders, 10),
        uniqueTopics: parseInt(row.unique_topics, 10),
        duplicateCount: parseInt(row.duplicate_count || 0, 10),
        errorCount: parseInt(row.error_count || 0, 10),
        minLedger: row.min_ledger,
        maxLedger: row.max_ledger,
        timeRange: {
          start: new Date(row.min_time),
          end: new Date(row.max_time),
        },
      };
    } catch (error) {
      logger.error('Error aggregating events:', error, { contractAddress });
      throw error;
    }
  }

  /**
   * Marks an event as processed and records its processing status.
   * 
   * @param eventId Event identifier
   * @param status Processing status
   * @param error Optional error message if failed
   */
  async markEventProcessed(
    eventId: string,
    status: 'completed' | 'failed',
    error?: string,
  ): Promise<void> {
    const query = `
      UPDATE ${EventIndexingService.TABLE}
      SET processed = true,
          processing_status = $2,
          processing_error = $3,
          processed_at = NOW()
      WHERE event_id = $1
    `;

    try {
      await pool.query(query, [eventId, status, error || null]);
    } catch (error) {
      logger.error('Error marking event processed:', error, { eventId });
      throw error;
    }
  }

  /**
   * Checks if an event has already been indexed (deduplication).
   * 
   * @param eventId Event identifier
   * @returns true if event exists
   */
  private async checkDuplicate(eventId: string): Promise<boolean> {
    const query = `
      SELECT EXISTS(
        SELECT 1 FROM ${EventIndexingService.TABLE}
        WHERE event_id = $1
      ) as exists
    `;

    try {
      const result = await pool.query(query, [eventId]);
      return result.rows[0].exists;
    } catch (error) {
      logger.error('Error checking duplicate:', error, { eventId });
      throw error;
    }
  }

  /**
   * Records an indexing metric for monitoring and alerting.
   * 
   * @param metricName Name of the metric
   * @param value Metric value
   * @param dimensions Optional dimensions for grouping
   */
  private async recordMetric(
    metricName: string,
    value: number,
    dimensions?: Record<string, any>,
  ): Promise<void> {
    const query = `
      INSERT INTO ${EventIndexingService.METRICS_TABLE} (
        metric_name,
        metric_type,
        value,
        dimensions,
        recorded_at
      ) VALUES ($1, $2, $3, $4, NOW())
    `;

    try {
      await pool.query(query, [
        metricName,
        'counter',
        value,
        JSON.stringify(dimensions || {}),
      ]);
    } catch (error) {
      logger.warn('Error recording metric:', error, { metricName });
      // Don't throw - metrics are not critical
    }
  }

  /**
   * Maps database row to IndexedEvent object.
   * 
   * @param row Database row
   * @returns IndexedEvent object
   */
  private mapRowToIndexedEvent(row: any): IndexedEvent {
    return {
      id: BigInt(row.id),
      eventId: row.event_id,
      ledgerSequence: row.ledger_sequence,
      txIndex: row.tx_index,
      eventIndex: row.event_index,
      txHash: row.tx_hash,
      contractAddress: row.contract_address,
      eventType: row.event_type,
      topics: row.topics || [],
      payload: row.payload,
      ledgerCloseTime: new Date(row.ledger_close_time),
      processed: row.processed,
      processingStatus: row.processing_status,
      processingError: row.processing_error,
      isDuplicate: row.is_duplicate,
      batchId: row.batch_id,
      capturedAt: new Date(row.captured_at),
      indexedAt: new Date(row.indexed_at),
    };
  }

  /**
   * Performs cleanup of old events based on retention policy.
   * Runs periodically to manage storage.
   * 
   * @param contractAddress Optional contract to clean (all if not specified)
   */
  async performRetentionCleanup(contractAddress?: string): Promise<number> {
    let deleteQuery = `DELETE FROM ${EventIndexingService.TABLE} WHERE 1=1`;
    const params: any[] = [];
    let paramIndex = 1;

    if (contractAddress) {
      deleteQuery += ` AND contract_address = $${paramIndex++}`;
      params.push(contractAddress);
    }

    // Delete events older than retention period
    deleteQuery += ` AND ledger_close_time < NOW() - INTERVAL '1 year'`;

    try {
      const result = await pool.query(deleteQuery, params);
      return result.rowCount || 0;
    } catch (error) {
      logger.error('Error performing retention cleanup:', error);
      throw error;
    }
  }

  /**
   * Gets indexing health and performance statistics.
   * 
   * @returns Health status object
   */
  async getIndexingHealth(): Promise<{
    totalEvents: number;
    unprocessedEvents: number;
    duplicateEvents: number;
    failedEvents: number;
    averageLatencyMs: number;
    indexingLag: { ledger: number; minutes: number };
  }> {
    const query = `
      SELECT
        COUNT(*) as total_events,
        SUM(CASE WHEN processed = false THEN 1 ELSE 0 END) as unprocessed_events,
        SUM(CASE WHEN is_duplicate = true THEN 1 ELSE 0 END) as duplicate_events,
        SUM(CASE WHEN processing_status = 'failed' THEN 1 ELSE 0 END) as failed_events,
        AVG(EXTRACT(EPOCH FROM (indexed_at - captured_at)) * 1000) as avg_latency_ms,
        (SELECT ledger_sequence FROM ${EventIndexingService.TABLE} 
         ORDER BY ledger_sequence DESC LIMIT 1) as latest_ledger
      FROM ${EventIndexingService.TABLE}
      WHERE captured_at > NOW() - INTERVAL '1 hour'
    `;

    try {
      const result = await pool.query(query);
      const row = result.rows[0];

      return {
        totalEvents: parseInt(row.total_events, 10),
        unprocessedEvents: parseInt(row.unprocessed_events || 0, 10),
        duplicateEvents: parseInt(row.duplicate_events || 0, 10),
        failedEvents: parseInt(row.failed_events || 0, 10),
        averageLatencyMs: parseFloat(row.avg_latency_ms || 0),
        indexingLag: {
          ledger: row.latest_ledger,
          minutes: 0, // Would need to fetch current ledger to calculate
        },
      };
    } catch (error) {
      logger.error('Error getting indexing health:', error);
      throw error;
    }
  }
}

// Export singleton instance
export const eventIndexingService = new EventIndexingService();
