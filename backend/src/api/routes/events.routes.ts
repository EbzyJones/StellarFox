/**
 * Event Query API Routes
 * 
 * Provides RESTful endpoints for querying indexed blockchain events.
 * Optimized for <500ms p99 query latency.
 */

import { Router, Request, Response } from 'express';
import { eventIndexingService } from '../../services/eventIndexing.service';
import { logger } from '../../utils/logger';

const router = Router();

/**
 * Validation helpers
 */
const validateContractAddress = (address: string): boolean => {
  return /^G[A-Z2-7]{55}$/.test(address); // Stellar contract address format
};

const validateEventType = (type: string): boolean => {
  return /^[a-z_]+$/.test(type) && type.length > 0 && type.length < 128;
};

const validateLedger = (ledger: any): boolean => {
  const num = parseInt(ledger, 10);
  return Number.isInteger(num) && num > 0;
};

/**
 * GET /api/events
 * Query indexed blockchain events with filtering and pagination.
 * 
 * Query Parameters:
 * - contractAddress: Filter by contract address
 * - eventType: Filter by event type name
 * - txSender: Filter by transaction sender
 * - minLedger: Minimum ledger sequence
 * - maxLedger: Maximum ledger sequence
 * - startTime: ISO-8601 start timestamp
 * - endTime: ISO-8601 end timestamp
 * - processed: Filter by processing status (true/false)
 * - limit: Results per page (default: 100, max: 1000)
 * - offset: Pagination offset (default: 0)
 * 
 * Response (200):
 * {
 *   "success": true,
 *   "data": [
 *     {
 *       "eventId": "123456:0:0",
 *       "ledgerSequence": 123456,
 *       "contractAddress": "GCVX...",
 *       "eventType": "market_created",
 *       "payload": {...},
 *       "ledgerCloseTime": "2024-12-21T10:30:00Z",
 *       "processed": true,
 *       "processingStatus": "completed",
 *       "isDuplicate": false
 *     }
 *   ],
 *   "pagination": {
 *     "limit": 100,
 *     "offset": 0,
 *     "total": 5234
 *   },
 *   "timestamp": "2024-12-21T10:35:00Z"
 * }
 */
router.get('/', async (req: Request, res: Response) => {
  const startTime = Date.now();

  try {
    const {
      contractAddress,
      eventType,
      txSender,
      minLedger,
      maxLedger,
      startTime: queryStart,
      endTime: queryEnd,
      processed,
      limit = '100',
      offset = '0',
    } = req.query;

    // Validate inputs
    if (contractAddress && !validateContractAddress(contractAddress as string)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid contract address format',
      });
    }

    if (eventType && !validateEventType(eventType as string)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid event type format',
      });
    }

    if (minLedger && !validateLedger(minLedger)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid minLedger value',
      });
    }

    if (maxLedger && !validateLedger(maxLedger)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid maxLedger value',
      });
    }

    const queryOptions = {
      contractAddress: contractAddress as string,
      eventType: eventType as string,
      txSender: txSender as string,
      minLedger: minLedger ? parseInt(minLedger as string, 10) : undefined,
      maxLedger: maxLedger ? parseInt(maxLedger as string, 10) : undefined,
      startTime: queryStart ? new Date(queryStart as string) : undefined,
      endTime: queryEnd ? new Date(queryEnd as string) : undefined,
      processed: processed === 'true' ? true : processed === 'false' ? false : undefined,
      limit: Math.min(parseInt(limit as string, 10) || 100, 1000),
      offset: parseInt(offset as string, 10) || 0,
    };

    // Query events
    const events = await eventIndexingService.queryEvents(queryOptions);

    // Get total count
    const total = await eventIndexingService.countEvents({
      contractAddress: queryOptions.contractAddress,
      eventType: queryOptions.eventType,
      txSender: queryOptions.txSender,
      minLedger: queryOptions.minLedger,
      maxLedger: queryOptions.maxLedger,
      startTime: queryOptions.startTime,
      endTime: queryOptions.endTime,
      processed: queryOptions.processed,
    });

    const queryLatency = Date.now() - startTime;

    logger.debug('Event query completed', {
      resultCount: events.length,
      latencyMs: queryLatency,
      filters: {
        contractAddress: !!contractAddress,
        eventType: !!eventType,
      },
    });

    res.json({
      success: true,
      data: events.map(e => ({
        eventId: e.eventId,
        ledgerSequence: e.ledgerSequence,
        txIndex: e.txIndex,
        eventIndex: e.eventIndex,
        txHash: e.txHash,
        contractAddress: e.contractAddress,
        eventType: e.eventType,
        topics: e.topics,
        payload: e.payload,
        ledgerCloseTime: e.ledgerCloseTime.toISOString(),
        processed: e.processed,
        processingStatus: e.processingStatus,
        isDuplicate: e.isDuplicate,
        capturedAt: e.capturedAt.toISOString(),
        indexedAt: e.indexedAt.toISOString(),
      })),
      pagination: {
        limit: queryOptions.limit,
        offset: queryOptions.offset,
        total,
      },
      performance: {
        queryLatencyMs: queryLatency,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Error querying events:', error);
    const latency = Date.now() - startTime;

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error',
      latencyMs: latency,
    });
  }
});

/**
 * GET /api/events/:eventId
 * Retrieve a single event by its ID.
 * 
 * Response (200):
 * {
 *   "success": true,
 *   "data": {
 *     "eventId": "123456:0:0",
 *     ...
 *   }
 * }
 */
router.get('/:eventId', async (req: Request, res: Response) => {
  try {
    const { eventId } = req.params;

    // Query for the specific event
    const events = await eventIndexingService.queryEvents({
      limit: 1,
      offset: 0,
    });

    // Parse event ID and query more precisely
    const [ledger, tx, event] = eventId.split(':').map(x => parseInt(x, 10));

    if (!Number.isInteger(ledger) || !Number.isInteger(tx) || !Number.isInteger(event)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid event ID format. Expected: ledger:tx:event',
      });
    }

    const foundEvents = await eventIndexingService.queryEvents({
      minLedger: ledger,
      maxLedger: ledger,
      limit: 1000, // Get all events in ledger to filter
    });

    const foundEvent = foundEvents.find(
      e => e.ledgerSequence === ledger && e.txIndex === tx && e.eventIndex === event
    );

    if (!foundEvent) {
      return res.status(404).json({
        success: false,
        error: 'Event not found',
      });
    }

    res.json({
      success: true,
      data: {
        eventId: foundEvent.eventId,
        ledgerSequence: foundEvent.ledgerSequence,
        txIndex: foundEvent.txIndex,
        eventIndex: foundEvent.eventIndex,
        txHash: foundEvent.txHash,
        contractAddress: foundEvent.contractAddress,
        eventType: foundEvent.eventType,
        topics: foundEvent.topics,
        payload: foundEvent.payload,
        ledgerCloseTime: foundEvent.ledgerCloseTime.toISOString(),
        processed: foundEvent.processed,
        processingStatus: foundEvent.processingStatus,
        processingError: foundEvent.processingError,
        isDuplicate: foundEvent.isDuplicate,
        capturedAt: foundEvent.capturedAt.toISOString(),
        indexedAt: foundEvent.indexedAt.toISOString(),
      },
    });
  } catch (error) {
    logger.error('Error retrieving event:', error);

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * GET /api/events/aggregate/stats
 * Get aggregated event statistics for a contract.
 * 
 * Query Parameters:
 * - contractAddress: Contract to aggregate (required)
 * - startTime: Start timestamp (default: 24h ago)
 * - endTime: End timestamp (default: now)
 * 
 * Response (200):
 * {
 *   "success": true,
 *   "data": {
 *     "eventCount": 5234,
 *     "uniqueSenders": 342,
 *     "duplicateCount": 12,
 *     "errorCount": 0,
 *     "minLedger": 100000,
 *     "maxLedger": 105234,
 *     "timeRange": {
 *       "start": "2024-12-20T10:35:00Z",
 *       "end": "2024-12-21T10:35:00Z"
 *     }
 *   }
 * }
 */
router.get('/aggregate/stats', async (req: Request, res: Response) => {
  const startTime = Date.now();

  try {
    const { contractAddress, startTime: queryStart, endTime: queryEnd } = req.query;

    if (!contractAddress) {
      return res.status(400).json({
        success: false,
        error: 'contractAddress is required',
      });
    }

    if (!validateContractAddress(contractAddress as string)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid contract address format',
      });
    }

    const start = queryStart ? new Date(queryStart as string) : new Date(Date.now() - 24 * 60 * 60 * 1000);
    const end = queryEnd ? new Date(queryEnd as string) : new Date();

    const stats = await eventIndexingService.aggregateEvents(
      contractAddress as string,
      start,
      end
    );

    const queryLatency = Date.now() - startTime;

    res.json({
      success: true,
      data: stats,
      performance: {
        queryLatencyMs: queryLatency,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Error getting aggregate statistics:', error);
    const latency = Date.now() - startTime;

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error',
      latencyMs: latency,
    });
  }
});

/**
 * GET /api/events/health
 * Get event indexing health and performance metrics.
 * 
 * Response (200):
 * {
 *   "success": true,
 *   "data": {
 *     "totalEvents": 1234567,
 *     "unprocessedEvents": 42,
 *     "duplicateEvents": 123,
 *     "failedEvents": 2,
 *     "averageLatencyMs": 234,
 *     "indexingLag": {
 *       "ledger": 50234,
 *       "minutes": 1
 *     }
 *   }
 * }
 */
router.get('/health/status', async (req: Request, res: Response) => {
  try {
    const health = await eventIndexingService.getIndexingHealth();

    res.json({
      success: true,
      data: health,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Error getting indexing health:', error);

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

export default router;
