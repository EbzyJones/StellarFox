import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { blockchainAnalyticsService } from '../services/blockchainAnalytics.service';
import { validateRequest } from '../middleware/validation.middleware';
import pino from 'pino';

const logger = pino();
const router = Router();

// Validation schemas
const recordTransactionSchema = z.object({
  txHash: z.string(),
  from: z.string(),
  to: z.string(),
  value: z.string(),
  gasUsed: z.number(),
  gasPrice: z.string(),
  nonce: z.number(),
  blockNumber: z.number(),
  blockTimestamp: z.coerce.date(),
  status: z.enum(['success', 'failed', 'pending']),
  contractAddress: z.string().optional(),
  methodId: z.string().optional(),
  transactionType: z.string(),
  errorMessage: z.string().optional(),
});

const recordNetworkMetricsSchema = z.object({
  blockNumber: z.number(),
  timestamp: z.coerce.date(),
  chainId: z.number(),
  activeAddresses: z.number(),
  totalTransactions: z.number(),
  transactionsPerSecond: z.number(),
  averageGasPrice: z.string(),
  medianGasPrice: z.string(),
  networkCapacity: z.number(),
  networkUtilization: z.number(),
  avgBlockTime: z.number(),
});

const recordGasMetricsSchema = z.object({
  timestamp: z.coerce.date(),
  averageGas: z.string(),
  medianGas: z.string(),
  maxGas: z.string(),
  minGas: z.string(),
  standardDeviation: z.string(),
  gasLimit: z.string(),
  gasUsed: z.string(),
  safeLowGasPrice: z.string(),
  standardGasPrice: z.string(),
  fastGasPrice: z.string(),
  instantGasPrice: z.string(),
});

const recordUserMetricsSchema = z.object({
  timestamp: z.coerce.date(),
  newAddresses: z.number(),
  activeAddresses: z.number(),
  uniqueAddressesLastDay: z.number(),
  uniqueAddressesLastWeek: z.number(),
  uniqueAddressesLastMonth: z.number(),
  whale_count: z.number(),
  whale_total_balance: z.string(),
  large_holder_count: z.number(),
  contract_creators: z.number(),
  contract_interactions: z.number(),
});

const recordMarketMetricsSchema = z.object({
  timestamp: z.coerce.date(),
  totalVolume24h: z.string(),
  totalVolumeAllTime: z.string(),
  averageTransactionValue: z.string(),
  largestTransaction: z.string(),
  transactionCount24h: z.number(),
  transactionCount7d: z.number(),
  transactionCount30d: z.number(),
  failureRate24h: z.number(),
  topDapp: z.string().optional(),
  topDappVolume: z.string().optional(),
});

/**
 * POST /api/blockchain/transactions
 * Record a single blockchain transaction
 */
router.post(
  '/transactions',
  validateRequest('body', recordTransactionSchema),
  async (req: Request, res: Response) => {
    try {
      const result = await blockchainAnalyticsService.recordTransaction(req.body);
      res.json({ success: true, data: result });
    } catch (error) {
      logger.error(error, 'Error recording transaction');
      res.status(500).json({ error: 'Failed to record transaction' });
    }
  },
);

/**
 * POST /api/blockchain/transactions/batch
 * Record multiple blockchain transactions
 */
router.post(
  '/transactions/batch',
  async (req: Request, res: Response) => {
    try {
      const { transactions } = req.body;

      if (!Array.isArray(transactions)) {
        return res.status(400).json({
          error: 'transactions array is required',
        });
      }

      await blockchainAnalyticsService.recordTransactionsBatch(transactions);
      res.json({
        success: true,
        message: `${transactions.length} transactions recorded`,
      });
    } catch (error) {
      logger.error(error, 'Error recording transactions batch');
      res.status(500).json({ error: 'Failed to record transactions batch' });
    }
  },
);

/**
 * POST /api/blockchain/metrics/network
 * Record network metrics snapshot
 */
router.post(
  '/metrics/network',
  validateRequest('body', recordNetworkMetricsSchema),
  async (req: Request, res: Response) => {
    try {
      const result = await blockchainAnalyticsService.recordNetworkMetrics(req.body);
      res.json({ success: true, data: result });
    } catch (error) {
      logger.error(error, 'Error recording network metrics');
      res.status(500).json({ error: 'Failed to record network metrics' });
    }
  },
);

/**
 * POST /api/blockchain/metrics/gas
 * Record gas metrics snapshot
 */
router.post(
  '/metrics/gas',
  validateRequest('body', recordGasMetricsSchema),
  async (req: Request, res: Response) => {
    try {
      const result = await blockchainAnalyticsService.recordGasMetrics(req.body);
      res.json({ success: true, data: result });
    } catch (error) {
      logger.error(error, 'Error recording gas metrics');
      res.status(500).json({ error: 'Failed to record gas metrics' });
    }
  },
);

/**
 * POST /api/blockchain/metrics/users
 * Record user metrics snapshot
 */
router.post(
  '/metrics/users',
  validateRequest('body', recordUserMetricsSchema),
  async (req: Request, res: Response) => {
    try {
      const result = await blockchainAnalyticsService.recordUserMetrics(req.body);
      res.json({ success: true, data: result });
    } catch (error) {
      logger.error(error, 'Error recording user metrics');
      res.status(500).json({ error: 'Failed to record user metrics' });
    }
  },
);

/**
 * POST /api/blockchain/metrics/market
 * Record market metrics snapshot
 */
router.post(
  '/metrics/market',
  validateRequest('body', recordMarketMetricsSchema),
  async (req: Request, res: Response) => {
    try {
      const result = await blockchainAnalyticsService.recordMarketMetrics(req.body);
      res.json({ success: true, data: result });
    } catch (error) {
      logger.error(error, 'Error recording market metrics');
      res.status(500).json({ error: 'Failed to record market metrics' });
    }
  },
);

/**
 * GET /api/blockchain/transactions
 * Get transactions by date range
 */
router.get('/transactions', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate, limit, offset } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({
        error: 'startDate and endDate query parameters are required',
      });
    }

    const transactions = await blockchainAnalyticsService.getTransactionsByDateRange(
      new Date(startDate as string),
      new Date(endDate as string),
      parseInt(limit as string) || 1000,
      parseInt(offset as string) || 0,
    );

    res.json({ success: true, data: transactions });
  } catch (error) {
    logger.error(error, 'Error fetching transactions');
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

/**
 * GET /api/blockchain/transactions/address/:address
 * Get transactions by address
 */
router.get('/transactions/address/:address', async (req: Request, res: Response) => {
  try {
    const { address } = req.params;
    const { limit, offset } = req.query;

    const transactions = await blockchainAnalyticsService.getTransactionsByAddress(
      address,
      parseInt(limit as string) || 100,
      parseInt(offset as string) || 0,
    );

    res.json({ success: true, data: transactions });
  } catch (error) {
    logger.error(error, 'Error fetching address transactions');
    res.status(500).json({ error: 'Failed to fetch address transactions' });
  }
});

/**
 * GET /api/blockchain/metrics/network/latest
 * Get latest network metrics
 */
router.get('/metrics/network/latest', async (req: Request, res: Response) => {
  try {
    const { limit } = req.query;

    const metrics = await blockchainAnalyticsService.getLatestNetworkMetrics(
      parseInt(limit as string) || 24,
    );

    res.json({ success: true, data: metrics });
  } catch (error) {
    logger.error(error, 'Error fetching network metrics');
    res.status(500).json({ error: 'Failed to fetch network metrics' });
  }
});

/**
 * GET /api/blockchain/metrics/gas/latest
 * Get latest gas metrics
 */
router.get('/metrics/gas/latest', async (req: Request, res: Response) => {
  try {
    const { limit } = req.query;

    const metrics = await blockchainAnalyticsService.getLatestGasMetrics(
      parseInt(limit as string) || 24,
    );

    res.json({ success: true, data: metrics });
  } catch (error) {
    logger.error(error, 'Error fetching gas metrics');
    res.status(500).json({ error: 'Failed to fetch gas metrics' });
  }
});

/**
 * GET /api/blockchain/metrics/users/latest
 * Get latest user metrics
 */
router.get('/metrics/users/latest', async (req: Request, res: Response) => {
  try {
    const { limit } = req.query;

    const metrics = await blockchainAnalyticsService.getLatestUserMetrics(
      parseInt(limit as string) || 24,
    );

    res.json({ success: true, data: metrics });
  } catch (error) {
    logger.error(error, 'Error fetching user metrics');
    res.status(500).json({ error: 'Failed to fetch user metrics' });
  }
});

/**
 * GET /api/blockchain/metrics/market/latest
 * Get latest market metrics
 */
router.get('/metrics/market/latest', async (req: Request, res: Response) => {
  try {
    const { limit } = req.query;

    const metrics = await blockchainAnalyticsService.getLatestMarketMetrics(
      parseInt(limit as string) || 24,
    );

    res.json({ success: true, data: metrics });
  } catch (error) {
    logger.error(error, 'Error fetching market metrics');
    res.status(500).json({ error: 'Failed to fetch market metrics' });
  }
});

/**
 * GET /api/blockchain/metrics/volume/24h
 * Get transaction volume for last 24 hours
 */
router.get('/metrics/volume/24h', async (req: Request, res: Response) => {
  try {
    const volume = await blockchainAnalyticsService.getTransactionVolume24h();
    res.json({ success: true, data: volume });
  } catch (error) {
    logger.error(error, 'Error fetching 24h volume');
    res.status(500).json({ error: 'Failed to fetch 24h volume' });
  }
});

/**
 * GET /api/blockchain/metrics/status
 * Get transaction status breakdown
 */
router.get('/metrics/status', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      return res.status(400).json({
        error: 'startDate and endDate query parameters are required',
      });
    }

    const breakdown = await blockchainAnalyticsService.getTransactionStatusBreakdown(
      new Date(startDate as string),
      new Date(endDate as string),
    );

    res.json({ success: true, data: breakdown });
  } catch (error) {
    logger.error(error, 'Error fetching status breakdown');
    res.status(500).json({ error: 'Failed to fetch status breakdown' });
  }
});

/**
 * GET /api/blockchain/metrics/top-addresses
 * Get top addresses by transaction count
 */
router.get('/metrics/top-addresses', async (req: Request, res: Response) => {
  try {
    const { limit, days } = req.query;

    const addresses = await blockchainAnalyticsService.getTopAddressesByTransactionCount(
      parseInt(limit as string) || 10,
      parseInt(days as string) || 7,
    );

    res.json({ success: true, data: addresses });
  } catch (error) {
    logger.error(error, 'Error fetching top addresses');
    res.status(500).json({ error: 'Failed to fetch top addresses' });
  }
});

/**
 * GET /api/blockchain/metrics/gas-trends
 * Get gas usage trends
 */
router.get('/metrics/gas-trends', async (req: Request, res: Response) => {
  try {
    const { days } = req.query;

    const trends = await blockchainAnalyticsService.getGasUsageTrends(
      parseInt(days as string) || 7,
    );

    res.json({ success: true, data: trends });
  } catch (error) {
    logger.error(error, 'Error fetching gas trends');
    res.status(500).json({ error: 'Failed to fetch gas trends' });
  }
});

/**
 * GET /api/blockchain/health
 * Get network health metrics
 */
router.get('/health', async (req: Request, res: Response) => {
  try {
    const health = await blockchainAnalyticsService.getNetworkHealthMetrics();

    if (!health) {
      return res.status(404).json({ error: 'No health metrics available' });
    }

    res.json({ success: true, data: health });
  } catch (error) {
    logger.error(error, 'Error fetching health metrics');
    res.status(500).json({ error: 'Failed to fetch health metrics' });
  }
});

export default router;
