/**
 * Event Aggregation Service
 * 
 * Provides analytics and aggregation capabilities for indexed events.
 * Supports materialized views, time-series analysis, and efficient reporting.
 */

import { pool } from '../config/db';
import { logger } from '../utils/logger';

export interface TimeSeriesPoint {
  timestamp: Date;
  value: number;
}

export interface EventTimeSeries {
  metric: string;
  unit: string;
  dataPoints: TimeSeriesPoint[];
  aggregationBucket: 'hour' | 'day' | 'week';
}

export interface ContractEventStats {
  contractAddress: string;
  totalEvents: number;
  eventsPerHour: number;
  eventsPerDay: number;
  eventTypes: { [type: string]: number };
  topSenders: Array<{ address: string; count: number }>;
  duplicateRate: number;
  errorRate: number;
  latestLedger: number;
  latestEventTime: Date;
  oldestEventTime: Date;
}

export interface EventTypeStats {
  eventType: string;
  contractAddress: string;
  totalOccurrences: number;
  averagePayloadSize: number;
  topicsDistribution: { [topic: string]: number };
  firstSeen: Date;
  lastSeen: Date;
}

/**
 * Event Aggregation Service
 */
export class EventAggregationService {
  private static readonly EVENTS_TABLE = 'blockchain_events_v2';
  private static readonly AGGREGATES_TABLE = 'event_aggregates';
  private static readonly METRICS_TABLE = 'indexing_metrics';

  /**
   * Gets comprehensive statistics for a specific contract.
   * 
   * @param contractAddress Contract address to analyze
   * @returns Contract event statistics
   */
  async getContractStats(contractAddress: string): Promise<ContractEventStats> {
    const query = `
      SELECT
        COUNT(*) as total_events,
        COUNT(*) FILTER (WHERE ledger_close_time > NOW() - INTERVAL '1 hour') as events_per_hour_raw,
        COUNT(*) FILTER (WHERE ledger_close_time > NOW() - INTERVAL '1 day') as events_per_day_raw,
        JSONB_OBJECT_AGG(event_type, event_count) as event_types,
        MAX(ledger_sequence) as latest_ledger,
        MAX(ledger_close_time) as latest_event_time,
        MIN(ledger_close_time) as oldest_event_time,
        SUM(CASE WHEN is_duplicate THEN 1 ELSE 0 END) as duplicate_count,
        SUM(CASE WHEN processing_status = 'failed' THEN 1 ELSE 0 END) as error_count
      FROM (
        SELECT
          *,
          COUNT(*) OVER (PARTITION BY event_type) as event_count
        FROM ${EventAggregationService.EVENTS_TABLE}
        WHERE contract_address = $1
      ) subquery
      GROUP BY contract_address
    `;

    try {
      const result = await pool.query(query, [contractAddress]);
      
      if (result.rows.length === 0) {
        return {
          contractAddress,
          totalEvents: 0,
          eventsPerHour: 0,
          eventsPerDay: 0,
          eventTypes: {},
          topSenders: [],
          duplicateRate: 0,
          errorRate: 0,
          latestLedger: 0,
          latestEventTime: new Date(),
          oldestEventTime: new Date(),
        };
      }

      const row = result.rows[0];
      const totalEvents = parseInt(row.total_events, 10);
      const duplicateCount = parseInt(row.duplicate_count || 0, 10);
      const errorCount = parseInt(row.error_count || 0, 10);

      // Get top senders separately for efficiency
      const sendersQuery = `
        SELECT
          tx_sender,
          COUNT(*) as count
        FROM ${EventAggregationService.EVENTS_TABLE}
        WHERE contract_address = $1
        GROUP BY tx_sender
        ORDER BY count DESC
        LIMIT 10
      `;

      const sendersResult = await pool.query(sendersQuery, [contractAddress]);
      const topSenders = sendersResult.rows.map(r => ({
        address: r.tx_sender,
        count: parseInt(r.count, 10),
      }));

      return {
        contractAddress,
        totalEvents,
        eventsPerHour: parseInt(row.events_per_hour_raw || 0, 10),
        eventsPerDay: parseInt(row.events_per_day_raw || 0, 10),
        eventTypes: row.event_types || {},
        topSenders,
        duplicateRate: totalEvents > 0 ? duplicateCount / totalEvents : 0,
        errorRate: totalEvents > 0 ? errorCount / totalEvents : 0,
        latestLedger: row.latest_ledger || 0,
        latestEventTime: row.latest_event_time ? new Date(row.latest_event_time) : new Date(),
        oldestEventTime: row.oldest_event_time ? new Date(row.oldest_event_time) : new Date(),
      };
    } catch (error) {
      logger.error('Error getting contract stats:', error, { contractAddress });
      throw error;
    }
  }

  /**
   * Gets statistics for a specific event type.
   * 
   * @param contractAddress Contract address
   * @param eventType Event type name
   * @returns Event type statistics
   */
  async getEventTypeStats(contractAddress: string, eventType: string): Promise<EventTypeStats> {
    const query = `
      SELECT
        COUNT(*) as total,
        AVG(octet_length(payload::text)) as avg_payload_size,
        MIN(ledger_close_time) as first_seen,
        MAX(ledger_close_time) as last_seen
      FROM ${EventAggregationService.EVENTS_TABLE}
      WHERE contract_address = $1
        AND event_type = $2
    `;

    try {
      const result = await pool.query(query, [contractAddress, eventType]);

      if (result.rows.length === 0) {
        return {
          eventType,
          contractAddress,
          totalOccurrences: 0,
          averagePayloadSize: 0,
          topicsDistribution: {},
          firstSeen: new Date(),
          lastSeen: new Date(),
        };
      }

      const row = result.rows[0];

      // Get topics distribution
      const topicsQuery = `
        SELECT
          topics::text as topic,
          COUNT(*) as count
        FROM ${EventAggregationService.EVENTS_TABLE},
        JSONB_ARRAY_ELEMENTS(topics) as topics
        WHERE contract_address = $1
          AND event_type = $2
        GROUP BY topic
        ORDER BY count DESC
        LIMIT 20
      `;

      const topicsResult = await pool.query(topicsQuery, [contractAddress, eventType]);
      const topicsDistribution: { [key: string]: number } = {};
      for (const topicRow of topicsResult.rows) {
        topicsDistribution[topicRow.topic] = parseInt(topicRow.count, 10);
      }

      return {
        eventType,
        contractAddress,
        totalOccurrences: parseInt(row.total, 10),
        averagePayloadSize: Math.round(parseFloat(row.avg_payload_size || 0)),
        topicsDistribution,
        firstSeen: new Date(row.first_seen),
        lastSeen: new Date(row.last_seen),
      };
    } catch (error) {
      logger.error('Error getting event type stats:', error, { contractAddress, eventType });
      throw error;
    }
  }

  /**
   * Gets time-series data for event volume over time.
   * 
   * @param contractAddress Contract address
   * @param eventType Optional event type filter
   * @param aggregationBucket Time aggregation granularity
   * @param hours Number of hours to retrieve
   * @returns Time series data
   */
  async getEventVolumeSeries(
    contractAddress: string,
    aggregationBucket: 'hour' | 'day' | 'week' = 'hour',
    hours: number = 24,
    eventType?: string,
  ): Promise<EventTimeSeries> {
    const bucketInterval = aggregationBucket === 'hour' ? '1 hour'
      : aggregationBucket === 'day' ? '1 day'
      : '1 week';

    let query = `
      SELECT
        DATE_TRUNC('${aggregationBucket}', ledger_close_time) as time_bucket,
        COUNT(*) as event_count
      FROM ${EventAggregationService.EVENTS_TABLE}
      WHERE contract_address = $1
        AND ledger_close_time > NOW() - INTERVAL '${hours} hours'
    `;

    const params: any[] = [contractAddress];
    let paramIndex = 2;

    if (eventType) {
      query += ` AND event_type = $${paramIndex++}`;
      params.push(eventType);
    }

    query += `
      GROUP BY DATE_TRUNC('${aggregationBucket}', ledger_close_time)
      ORDER BY time_bucket ASC
    `;

    try {
      const result = await pool.query(query, params);

      const dataPoints: TimeSeriesPoint[] = result.rows.map(row => ({
        timestamp: new Date(row.time_bucket),
        value: parseInt(row.event_count, 10),
      }));

      return {
        metric: 'event_volume',
        unit: 'events',
        dataPoints,
        aggregationBucket,
      };
    } catch (error) {
      logger.error('Error getting event volume series:', error, { contractAddress });
      throw error;
    }
  }

  /**
   * Compares event volume across multiple contracts.
   * Useful for understanding relative activity.
   * 
   * @param contractAddresses Array of contract addresses
   * @param hours Number of hours to compare
   * @returns Comparison data
   */
  async compareContractActivity(
    contractAddresses: string[],
    hours: number = 24,
  ): Promise<
    Array<{
      contractAddress: string;
      eventCount: number;
      eventsPerHour: number;
      uniqueEventTypes: number;
    }>
  > {
    const query = `
      SELECT
        contract_address,
        COUNT(*) as event_count,
        COUNT(*) / ${Math.max(1, Math.round(hours / 24))} as events_per_hour,
        COUNT(DISTINCT event_type) as unique_event_types
      FROM ${EventAggregationService.EVENTS_TABLE}
      WHERE contract_address = ANY($1)
        AND ledger_close_time > NOW() - INTERVAL '${hours} hours'
      GROUP BY contract_address
      ORDER BY event_count DESC
    `;

    try {
      const result = await pool.query(query, [contractAddresses]);

      return result.rows.map(row => ({
        contractAddress: row.contract_address,
        eventCount: parseInt(row.event_count, 10),
        eventsPerHour: parseFloat(row.events_per_hour),
        uniqueEventTypes: parseInt(row.unique_event_types, 10),
      }));
    } catch (error) {
      logger.error('Error comparing contract activity:', error);
      throw error;
    }
  }

  /**
   * Gets quality metrics for event indexing (duplicates, errors, latency).
   * 
   * @param contractAddress Optional contract filter
   * @returns Quality metrics
   */
  async getQualityMetrics(contractAddress?: string): Promise<{
    duplicateRate: number;
    errorRate: number;
    averageIndexingLatencyMs: number;
    percentile99LatencyMs: number;
    totalEventsSampled: number;
  }> {
    let query = `
      SELECT
        COUNT(*) as total_events,
        SUM(CASE WHEN is_duplicate THEN 1 ELSE 0 END) as duplicate_count,
        SUM(CASE WHEN processing_status = 'failed' THEN 1 ELSE 0 END) as error_count,
        AVG(EXTRACT(EPOCH FROM (indexed_at - captured_at)) * 1000) as avg_latency_ms,
        PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (indexed_at - captured_at)) * 1000) as p99_latency_ms
      FROM ${EventAggregationService.EVENTS_TABLE}
      WHERE captured_at > NOW() - INTERVAL '24 hours'
    `;

    const params: any[] = [];

    if (contractAddress) {
      query += ` AND contract_address = $1`;
      params.push(contractAddress);
    }

    try {
      const result = await pool.query(query, params);
      const row = result.rows[0];

      const totalEvents = parseInt(row.total_events, 10);
      const duplicateCount = parseInt(row.duplicate_count || 0, 10);
      const errorCount = parseInt(row.error_count || 0, 10);

      return {
        duplicateRate: totalEvents > 0 ? duplicateCount / totalEvents : 0,
        errorRate: totalEvents > 0 ? errorCount / totalEvents : 0,
        averageIndexingLatencyMs: parseFloat(row.avg_latency_ms || 0),
        percentile99LatencyMs: parseFloat(row.p99_latency_ms || 0),
        totalEventsSampled: totalEvents,
      };
    } catch (error) {
      logger.error('Error getting quality metrics:', error);
      throw error;
    }
  }

  /**
   * Performs maintenance on aggregation data (optional).
   * Cleans up old data and refreshes materialized views.
   * 
   * @param contractAddress Optional contract to maintain
   */
  async performMaintenance(contractAddress?: string): Promise<{ rowsDeleted: number }> {
    // Delete old event aggregates (older than 1 year)
    let deleteQuery = `
      DELETE FROM ${EventAggregationService.AGGREGATES_TABLE}
      WHERE updated_at < NOW() - INTERVAL '1 year'
    `;

    const params: any[] = [];

    if (contractAddress) {
      deleteQuery += ` AND contract_address = $1`;
      params.push(contractAddress);
    }

    try {
      const result = await pool.query(deleteQuery, params);
      logger.info('Event aggregation maintenance completed', {
        rowsDeleted: result.rowCount,
        contractAddress,
      });

      return { rowsDeleted: result.rowCount || 0 };
    } catch (error) {
      logger.error('Error performing aggregation maintenance:', error);
      throw error;
    }
  }
}

// Export singleton
export const eventAggregationService = new EventAggregationService();
