/**
 * Event Aggregation API Routes
 * 
 * Provides endpoints for event analytics, reporting, and time-series analysis.
 */

import { Router, Request, Response } from 'express';
import { eventAggregationService } from '../../services/eventAggregation.service';
import { logger } from '../../utils/logger';

const router = Router();

const validateContractAddress = (address: string): boolean => {
  return /^G[A-Z2-7]{55}$/.test(address);
};

/**
 * GET /api/analytics/contracts/:contractAddress/stats
 * Get comprehensive statistics for a contract.
 * 
 * Response (200):
 * {
 *   "success": true,
 *   "data": {
 *     "contractAddress": "GCVX...",
 *     "totalEvents": 123456,
 *     "eventsPerHour": 234,
 *     "eventsPerDay": 5616,
 *     "eventTypes": {
 *       "market_created": 1234,
 *       "market_resolved": 234,
 *       "bet_placed": 94234
 *     },
 *     "topSenders": [
 *       { "address": "GA...", "count": 5234 },
 *       ...
 *     ],
 *     "duplicateRate": 0.001,
 *     "errorRate": 0.0001,
 *     "latestLedger": 50234,
 *     "latestEventTime": "2024-12-21T10:35:00Z",
 *     "oldestEventTime": "2024-01-01T00:00:00Z"
 *   }
 * }
 */
router.get('/contracts/:contractAddress/stats', async (req: Request, res: Response) => {
  try {
    const { contractAddress } = req.params;

    if (!validateContractAddress(contractAddress)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid contract address format',
      });
    }

    const stats = await eventAggregationService.getContractStats(contractAddress);

    res.json({
      success: true,
      data: {
        ...stats,
        latestEventTime: stats.latestEventTime.toISOString(),
        oldestEventTime: stats.oldestEventTime.toISOString(),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Error getting contract stats:', error);

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * GET /api/analytics/contracts/:contractAddress/event-types/:eventType
 * Get statistics for a specific event type.
 * 
 * Response (200):
 * {
 *   "success": true,
 *   "data": {
 *     "eventType": "market_created",
 *     "contractAddress": "GCVX...",
 *     "totalOccurrences": 1234,
 *     "averagePayloadSize": 456,
 *     "topicsDistribution": {
 *       "topic1": 500,
 *       "topic2": 734
 *     },
 *     "firstSeen": "2024-01-01T00:00:00Z",
 *     "lastSeen": "2024-12-21T10:35:00Z"
 *   }
 * }
 */
router.get('/contracts/:contractAddress/event-types/:eventType', async (req: Request, res: Response) => {
  try {
    const { contractAddress, eventType } = req.params;

    if (!validateContractAddress(contractAddress)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid contract address format',
      });
    }

    const stats = await eventAggregationService.getEventTypeStats(contractAddress, eventType);

    res.json({
      success: true,
      data: {
        ...stats,
        firstSeen: stats.firstSeen.toISOString(),
        lastSeen: stats.lastSeen.toISOString(),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Error getting event type stats:', error);

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * GET /api/analytics/contracts/:contractAddress/volume-series
 * Get time-series event volume data.
 * 
 * Query Parameters:
 * - bucket: 'hour' | 'day' | 'week' (default: 'hour')
 * - hours: Number of hours to retrieve (default: 24, max: 8760)
 * - eventType: Optional event type filter
 * 
 * Response (200):
 * {
 *   "success": true,
 *   "data": {
 *     "metric": "event_volume",
 *     "unit": "events",
 *     "aggregationBucket": "hour",
 *     "dataPoints": [
 *       { "timestamp": "2024-12-20T10:00:00Z", "value": 234 },
 *       { "timestamp": "2024-12-20T11:00:00Z", "value": 256 },
 *       ...
 *     ]
 *   }
 * }
 */
router.get('/contracts/:contractAddress/volume-series', async (req: Request, res: Response) => {
  try {
    const { contractAddress } = req.params;
    const { bucket = 'hour', hours = '24', eventType } = req.query;

    if (!validateContractAddress(contractAddress)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid contract address format',
      });
    }

    const validBuckets = ['hour', 'day', 'week'];
    if (!validBuckets.includes(bucket as string)) {
      return res.status(400).json({
        success: false,
        error: `Invalid bucket. Must be one of: ${validBuckets.join(', ')}`,
      });
    }

    const hoursNum = Math.min(parseInt(hours as string, 10) || 24, 8760);

    const series = await eventAggregationService.getEventVolumeSeries(
      contractAddress,
      bucket as any,
      hoursNum,
      eventType as string
    );

    res.json({
      success: true,
      data: {
        ...series,
        dataPoints: series.dataPoints.map(p => ({
          timestamp: p.timestamp.toISOString(),
          value: p.value,
        })),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Error getting volume series:', error);

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * GET /api/analytics/compare-activity
 * Compare event volume across multiple contracts.
 * 
 * Query Parameters:
 * - contracts: Comma-separated list of contract addresses (required)
 * - hours: Number of hours to compare (default: 24)
 * 
 * Response (200):
 * {
 *   "success": true,
 *   "data": [
 *     {
 *       "contractAddress": "GCVX...",
 *       "eventCount": 123456,
 *       "eventsPerHour": 234,
 *       "uniqueEventTypes": 12
 *     },
 *     ...
 *   ]
 * }
 */
router.get('/compare-activity', async (req: Request, res: Response) => {
  try {
    const { contracts, hours = '24' } = req.query;

    if (!contracts) {
      return res.status(400).json({
        success: false,
        error: 'contracts parameter is required (comma-separated)',
      });
    }

    const contractList = (contracts as string).split(',').map(c => c.trim());

    // Validate all addresses
    for (const address of contractList) {
      if (!validateContractAddress(address)) {
        return res.status(400).json({
          success: false,
          error: `Invalid contract address: ${address}`,
        });
      }
    }

    const hoursNum = Math.min(parseInt(hours as string, 10) || 24, 8760);

    const comparison = await eventAggregationService.compareContractActivity(
      contractList,
      hoursNum
    );

    res.json({
      success: true,
      data: comparison,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Error comparing activity:', error);

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * GET /api/analytics/quality-metrics
 * Get event indexing quality metrics.
 * 
 * Query Parameters:
 * - contractAddress: Optional filter by contract
 * 
 * Response (200):
 * {
 *   "success": true,
 *   "data": {
 *     "duplicateRate": 0.001,
 *     "errorRate": 0.0001,
 *     "averageIndexingLatencyMs": 234,
 *     "percentile99LatencyMs": 456,
 *     "totalEventsSampled": 50000
 *   }
 * }
 */
router.get('/quality-metrics', async (req: Request, res: Response) => {
  try {
    const { contractAddress } = req.query;

    if (contractAddress && !validateContractAddress(contractAddress as string)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid contract address format',
      });
    }

    const metrics = await eventAggregationService.getQualityMetrics(contractAddress as string);

    res.json({
      success: true,
      data: metrics,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Error getting quality metrics:', error);

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

export default router;
