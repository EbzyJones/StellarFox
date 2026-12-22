/**
 * Event Indexing Integration Tests
 * 
 * Tests the complete event indexing pipeline including capture, storage, and querying.
 */

import { pool } from '../../src/config/db';
import {
  eventIndexingService,
  RawBlockchainEvent,
  EventQueryOptions,
} from '../../src/services/eventIndexing.service';
import { EventCaptureService } from '../../src/services/eventCapture.service';
import { eventAggregationService } from '../../src/services/eventAggregation.service';

describe('Event Indexing Integration Tests', () => {
  const TEST_CONTRACT = 'GCVXVV23UC5NZ4Z2Z5KGU7RMVP5HGW47GQHE5BJQFTMK2Z5Z5Z5Z5Z5';
  const TEST_EVENT_TYPE = 'test_event';

  beforeAll(async () => {
    // Create test tables
    await pool.query(`
      CREATE TABLE IF NOT EXISTS blockchain_events_v2 (
        id BIGSERIAL PRIMARY KEY,
        event_id TEXT UNIQUE NOT NULL,
        ledger_sequence INTEGER NOT NULL,
        tx_index INTEGER NOT NULL,
        event_index INTEGER NOT NULL,
        tx_hash TEXT NOT NULL,
        tx_sender TEXT,
        contract_address TEXT NOT NULL,
        event_type TEXT NOT NULL,
        topics JSONB DEFAULT '[]',
        payload JSONB NOT NULL,
        ledger_close_time TIMESTAMPTZ NOT NULL,
        captured_at TIMESTAMPTZ NOT NULL,
        indexed_at TIMESTAMPTZ NOT NULL,
        processed BOOLEAN DEFAULT false,
        processing_status TEXT DEFAULT 'pending',
        processing_error TEXT,
        is_duplicate BOOLEAN DEFAULT false,
        is_reorg BOOLEAN DEFAULT false,
        batch_id TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS indexing_metrics (
        id BIGSERIAL PRIMARY KEY,
        metric_name TEXT NOT NULL,
        metric_type TEXT NOT NULL,
        value NUMERIC NOT NULL,
        dimensions JSONB DEFAULT '{}',
        recorded_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS processed_events (
        id BIGSERIAL PRIMARY KEY,
        event_id TEXT UNIQUE NOT NULL,
        ledger_sequence INTEGER NOT NULL,
        tx_index INTEGER NOT NULL,
        event_index INTEGER NOT NULL,
        event_data JSONB NOT NULL,
        processed_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Create indexes
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_events_contract_type 
      ON blockchain_events_v2(contract_address, event_type);
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_events_ledger 
      ON blockchain_events_v2(ledger_sequence);
    `);
  });

  afterAll(async () => {
    // Drop test tables
    await pool.query('DROP TABLE IF EXISTS blockchain_events_v2 CASCADE');
    await pool.query('DROP TABLE IF EXISTS indexing_metrics CASCADE');
    await pool.query('DROP TABLE IF EXISTS processed_events CASCADE');
    await pool.end();
  });

  describe('Event Indexing', () => {
    it('should index a single event', async () => {
      const event: RawBlockchainEvent = {
        eventId: '100000:0:0',
        ledgerSequence: 100000,
        txIndex: 0,
        eventIndex: 0,
        txHash: '0xabc123',
        txSender: 'GXYZ...',
        contractAddress: TEST_CONTRACT,
        eventType: TEST_EVENT_TYPE,
        topics: ['topic1', 'topic2'],
        payload: { field1: 'value1', field2: 42 },
        ledgerCloseTime: new Date(),
        capturedAt: new Date(),
      };

      const indexed = await eventIndexingService.indexEvent(event);

      expect(indexed).toBeDefined();
      expect(indexed?.eventId).toBe(event.eventId);
      expect(indexed?.ledgerSequence).toBe(100000);
      expect(indexed?.processed).toBe(false);
      expect(indexed?.processingStatus).toBe('pending');
    });

    it('should detect duplicate events', async () => {
      const event: RawBlockchainEvent = {
        eventId: '100001:0:0',
        ledgerSequence: 100001,
        txIndex: 0,
        eventIndex: 0,
        txHash: '0xabc124',
        txSender: 'GXYZ...',
        contractAddress: TEST_CONTRACT,
        eventType: TEST_EVENT_TYPE,
        topics: [],
        payload: { data: 'test' },
        ledgerCloseTime: new Date(),
      };

      // Index first time
      const first = await eventIndexingService.indexEvent(event);
      expect(first).toBeDefined();

      // Index second time (should return null for duplicate)
      const second = await eventIndexingService.indexEvent(event);
      expect(second).toBeNull();
    });

    it('should batch index multiple events', async () => {
      const events: RawBlockchainEvent[] = [];
      for (let i = 0; i < 10; i++) {
        events.push({
          eventId: `100100:0:${i}`,
          ledgerSequence: 100100,
          txIndex: 0,
          eventIndex: i,
          txHash: `0xbatch${i}`,
          txSender: 'GXYZ...',
          contractAddress: TEST_CONTRACT,
          eventType: TEST_EVENT_TYPE,
          topics: [],
          payload: { index: i },
          ledgerCloseTime: new Date(),
        });
      }

      const batchId = 'test-batch-1';
      const indexed = await eventIndexingService.indexEventBatch(events, batchId);

      expect(indexed).toBe(10);
    });

    it('should handle batch with duplicates', async () => {
      const events: RawBlockchainEvent[] = [];
      
      // Create first batch
      for (let i = 0; i < 5; i++) {
        events.push({
          eventId: `100200:0:${i}`,
          ledgerSequence: 100200,
          txIndex: 0,
          eventIndex: i,
          txHash: `0xbatch2-${i}`,
          txSender: 'GXYZ...',
          contractAddress: TEST_CONTRACT,
          eventType: TEST_EVENT_TYPE,
          topics: [],
          payload: { index: i },
          ledgerCloseTime: new Date(),
        });
      }

      // Index first batch
      await eventIndexingService.indexEventBatch(events, 'batch-2a');

      // Try to index same events again
      const duplicateCount = await eventIndexingService.indexEventBatch(events, 'batch-2b');

      expect(duplicateCount).toBe(0);
    });
  });

  describe('Event Querying', () => {
    beforeAll(async () => {
      // Insert test events
      const events: RawBlockchainEvent[] = [];
      for (let i = 0; i < 50; i++) {
        events.push({
          eventId: `110000:${Math.floor(i / 10)}:${i % 10}`,
          ledgerSequence: 110000 + Math.floor(i / 10),
          txIndex: Math.floor(i / 10),
          eventIndex: i % 10,
          txHash: `0xquery${i}`,
          txSender: `GSENDER${i % 5}...`,
          contractAddress: TEST_CONTRACT,
          eventType: i % 2 === 0 ? 'event_a' : 'event_b',
          topics: [`topic${i % 3}`],
          payload: { eventNum: i },
          ledgerCloseTime: new Date(Date.now() - (50 - i) * 1000),
        });
      }

      await eventIndexingService.indexEventBatch(events, 'query-test-batch');
    });

    it('should query events by contract address', async () => {
      const events = await eventIndexingService.queryEvents({
        contractAddress: TEST_CONTRACT,
        limit: 100,
      });

      expect(events.length).toBeGreaterThan(0);
      expect(events.every(e => e.contractAddress === TEST_CONTRACT)).toBe(true);
    });

    it('should query events by event type', async () => {
      const events = await eventIndexingService.queryEvents({
        contractAddress: TEST_CONTRACT,
        eventType: 'event_a',
        limit: 100,
      });

      expect(events.length).toBeGreaterThan(0);
      expect(events.every(e => e.eventType === 'event_a')).toBe(true);
    });

    it('should query events by ledger range', async () => {
      const events = await eventIndexingService.queryEvents({
        contractAddress: TEST_CONTRACT,
        minLedger: 110000,
        maxLedger: 110002,
        limit: 100,
      });

      expect(events.every(e => e.ledgerSequence >= 110000 && e.ledgerSequence <= 110002)).toBe(true);
    });

    it('should respect pagination', async () => {
      const page1 = await eventIndexingService.queryEvents({
        contractAddress: TEST_CONTRACT,
        limit: 10,
        offset: 0,
      });

      const page2 = await eventIndexingService.queryEvents({
        contractAddress: TEST_CONTRACT,
        limit: 10,
        offset: 10,
      });

      expect(page1.length).toBeLessThanOrEqual(10);
      expect(page2.length).toBeLessThanOrEqual(10);

      // Pages should have different events
      const page1Ids = new Set(page1.map(e => e.eventId));
      const page2Ids = new Set(page2.map(e => e.eventId));
      expect(page1Ids).not.toEqual(page2Ids);
    });

    it('should count events correctly', async () => {
      const total = await eventIndexingService.countEvents({
        contractAddress: TEST_CONTRACT,
      });

      expect(total).toBeGreaterThan(0);
    });

    it('should support time-based filtering', async () => {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

      const recent = await eventIndexingService.queryEvents({
        contractAddress: TEST_CONTRACT,
        startTime: oneHourAgo,
        endTime: now,
        limit: 100,
      });

      expect(recent.length).toBeGreaterThan(0);
    });
  });

  describe('Event Aggregation', () => {
    beforeAll(async () => {
      // Insert events for aggregation tests
      const events: RawBlockchainEvent[] = [];
      for (let i = 0; i < 100; i++) {
        events.push({
          eventId: `120000:${Math.floor(i / 20)}:${i % 20}`,
          ledgerSequence: 120000 + Math.floor(i / 20),
          txIndex: Math.floor(i / 20),
          eventIndex: i % 20,
          txHash: `0xagg${i}`,
          txSender: `GSENDER${i % 10}...`,
          contractAddress: TEST_CONTRACT,
          eventType: `event_${i % 3}`,
          topics: [`topic${i % 5}`],
          payload: { eventNum: i },
          ledgerCloseTime: new Date(Date.now() - (100 - i) * 1000),
        });
      }

      await eventIndexingService.indexEventBatch(events, 'agg-test-batch');
    });

    it('should aggregate events', async () => {
      const startTime = new Date(Date.now() - 60 * 60 * 1000);
      const endTime = new Date();

      const agg = await eventIndexingService.aggregateEvents(
        TEST_CONTRACT,
        startTime,
        endTime,
      );

      expect(agg.eventCount).toBeGreaterThan(0);
      expect(agg.uniqueSenders).toBeGreaterThan(0);
      expect(agg.minLedger).toBeLessThanOrEqual(agg.maxLedger);
    });

    it('should get contract stats', async () => {
      const stats = await eventAggregationService.getContractStats(TEST_CONTRACT);

      expect(stats.totalEvents).toBeGreaterThan(0);
      expect(stats.contractAddress).toBe(TEST_CONTRACT);
      expect(stats.eventTypes).toBeDefined();
    });

    it('should get event type stats', async () => {
      const stats = await eventAggregationService.getEventTypeStats(
        TEST_CONTRACT,
        'event_0'
      );

      expect(stats.eventType).toBe('event_0');
      expect(stats.totalOccurrences).toBeGreaterThan(0);
    });
  });

  describe('Processing Status', () => {
    it('should mark event as processed', async () => {
      const event: RawBlockchainEvent = {
        eventId: '130000:0:0',
        ledgerSequence: 130000,
        txIndex: 0,
        eventIndex: 0,
        txHash: '0xprocess1',
        contractAddress: TEST_CONTRACT,
        eventType: TEST_EVENT_TYPE,
        topics: [],
        payload: { test: true },
        ledgerCloseTime: new Date(),
      };

      const indexed = await eventIndexingService.indexEvent(event);
      expect(indexed?.processed).toBe(false);

      // Mark as processed
      await eventIndexingService.markEventProcessed(event.eventId, 'completed');

      // Query and verify
      const events = await eventIndexingService.queryEvents({
        contractAddress: TEST_CONTRACT,
        limit: 1,
      });

      const found = events.find(e => e.eventId === event.eventId);
      expect(found?.processed).toBe(true);
      expect(found?.processingStatus).toBe('completed');
    });

    it('should mark event as failed with error', async () => {
      const event: RawBlockchainEvent = {
        eventId: '130001:0:0',
        ledgerSequence: 130001,
        txIndex: 0,
        eventIndex: 0,
        txHash: '0xprocess2',
        contractAddress: TEST_CONTRACT,
        eventType: TEST_EVENT_TYPE,
        topics: [],
        payload: { test: true },
        ledgerCloseTime: new Date(),
      };

      await eventIndexingService.indexEvent(event);
      await eventIndexingService.markEventProcessed(event.eventId, 'failed', 'Test error');

      // Verify error is recorded
      const result = await pool.query(
        'SELECT processing_error FROM blockchain_events_v2 WHERE event_id = $1',
        [event.eventId]
      );

      expect(result.rows[0].processing_error).toBe('Test error');
    });
  });

  describe('Health Monitoring', () => {
    it('should get indexing health', async () => {
      const health = await eventIndexingService.getIndexingHealth();

      expect(health).toHaveProperty('totalEvents');
      expect(health).toHaveProperty('unprocessedEvents');
      expect(health).toHaveProperty('duplicateEvents');
      expect(health).toHaveProperty('averageLatencyMs');
      expect(health).toHaveProperty('indexingLag');
    });
  });

  describe('Performance', () => {
    it('should query 1000 events in <500ms', async () => {
      // Insert test events
      const events: RawBlockchainEvent[] = [];
      for (let i = 0; i < 1000; i++) {
        events.push({
          eventId: `140000:${Math.floor(i / 50)}:${i % 50}`,
          ledgerSequence: 140000 + Math.floor(i / 50),
          txIndex: Math.floor(i / 50),
          eventIndex: i % 50,
          txHash: `0xperf${i}`,
          contractAddress: TEST_CONTRACT,
          eventType: `event_${i % 10}`,
          topics: [],
          payload: { index: i },
          ledgerCloseTime: new Date(),
        });
      }

      await eventIndexingService.indexEventBatch(events, 'perf-test-batch');

      const start = Date.now();
      const results = await eventIndexingService.queryEvents({
        contractAddress: TEST_CONTRACT,
        limit: 1000,
      });
      const duration = Date.now() - start;

      expect(duration).toBeLessThan(500);
      expect(results.length).toBeGreaterThan(0);
    });
  });
});
