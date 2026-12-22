import { db } from '../db';
import {
  blockchainTransactions,
  blockchainNetworkMetrics,
  blockchainGasMetrics,
  blockchainUserMetrics,
  blockchainMarketMetrics,
} from '../db/schema';
import { eq, and, gte, lte, sql, desc } from 'drizzle-orm';
import pino from 'pino';

const logger = pino();

export interface BlockchainTransaction {
  txHash: string;
  from: string;
  to: string;
  value: string;
  gasUsed: number;
  gasPrice: string;
  nonce: number;
  blockNumber: number;
  blockTimestamp: Date;
  status: 'success' | 'failed' | 'pending';
  contractAddress?: string;
  methodId?: string;
  transactionType: string;
  errorMessage?: string;
}

export interface NetworkMetricsSnapshot {
  blockNumber: number;
  timestamp: Date;
  chainId: number;
  activeAddresses: number;
  totalTransactions: number;
  transactionsPerSecond: number;
  averageGasPrice: string;
  medianGasPrice: string;
  networkCapacity: number;
  networkUtilization: number;
  avgBlockTime: number;
}

export interface GasMetricsSnapshot {
  timestamp: Date;
  averageGas: string;
  medianGas: string;
  maxGas: string;
  minGas: string;
  standardDeviation: string;
  gasLimit: string;
  gasUsed: string;
  safeLowGasPrice: string;
  standardGasPrice: string;
  fastGasPrice: string;
  instantGasPrice: string;
}

export interface UserMetricsSnapshot {
  timestamp: Date;
  newAddresses: number;
  activeAddresses: number;
  uniqueAddressesLastDay: number;
  uniqueAddressesLastWeek: number;
  uniqueAddressesLastMonth: number;
  whale_count: number;
  whale_total_balance: string;
  large_holder_count: number;
  contract_creators: number;
  contract_interactions: number;
}

export interface MarketMetricsSnapshot {
  timestamp: Date;
  totalVolume24h: string;
  totalVolumeAllTime: string;
  averageTransactionValue: string;
  largestTransaction: string;
  transactionCount24h: number;
  transactionCount7d: number;
  transactionCount30d: number;
  failureRate24h: number;
  topDapp?: string;
  topDappVolume?: string;
}

export class BlockchainAnalyticsService {
  /**
   * Record a blockchain transaction
   */
  async recordTransaction(tx: BlockchainTransaction) {
    try {
      const result = await db.insert(blockchainTransactions).values({
        tx_hash: tx.txHash,
        from_address: tx.from,
        to_address: tx.to,
        value: tx.value,
        gas_used: tx.gasUsed,
        gas_price: tx.gasPrice,
        nonce: tx.nonce,
        block_number: tx.blockNumber,
        block_timestamp: tx.blockTimestamp,
        status: tx.status,
        contract_address: tx.contractAddress,
        method_id: tx.methodId,
        transaction_type: tx.transactionType,
        error_message: tx.errorMessage,
        indexed_at: new Date(),
      });

      logger.info(
        { txHash: tx.txHash, blockNumber: tx.blockNumber },
        'Transaction recorded',
      );
      return result;
    } catch (error) {
      logger.error({ error, txHash: tx.txHash }, 'Failed to record transaction');
      throw error;
    }
  }

  /**
   * Batch insert transactions for performance
   */
  async recordTransactionsBatch(transactions: BlockchainTransaction[]) {
    if (transactions.length === 0) return;

    try {
      const values = transactions.map((tx) => ({
        tx_hash: tx.txHash,
        from_address: tx.from,
        to_address: tx.to,
        value: tx.value,
        gas_used: tx.gasUsed,
        gas_price: tx.gasPrice,
        nonce: tx.nonce,
        block_number: tx.blockNumber,
        block_timestamp: tx.blockTimestamp,
        status: tx.status,
        contract_address: tx.contractAddress,
        method_id: tx.methodId,
        transaction_type: tx.transactionType,
        error_message: tx.errorMessage,
        indexed_at: new Date(),
      }));

      await db.insert(blockchainTransactions).values(values);
      logger.info(
        { count: transactions.length },
        'Transactions batch recorded',
      );
    } catch (error) {
      logger.error(
        { error, count: transactions.length },
        'Failed to record transactions batch',
      );
      throw error;
    }
  }

  /**
   * Record network metrics snapshot
   */
  async recordNetworkMetrics(metrics: NetworkMetricsSnapshot) {
    try {
      const result = await db.insert(blockchainNetworkMetrics).values({
        block_number: metrics.blockNumber,
        timestamp: metrics.timestamp,
        chain_id: metrics.chainId,
        active_addresses: metrics.activeAddresses,
        total_transactions: metrics.totalTransactions,
        transactions_per_second: metrics.transactionsPerSecond,
        average_gas_price: metrics.averageGasPrice,
        median_gas_price: metrics.medianGasPrice,
        network_capacity: metrics.networkCapacity,
        network_utilization: metrics.networkUtilization,
        avg_block_time: metrics.avgBlockTime,
      });

      logger.info(
        {
          blockNumber: metrics.blockNumber,
          timestamp: metrics.timestamp,
        },
        'Network metrics recorded',
      );
      return result;
    } catch (error) {
      logger.error(
        { error, blockNumber: metrics.blockNumber },
        'Failed to record network metrics',
      );
      throw error;
    }
  }

  /**
   * Record gas metrics snapshot
   */
  async recordGasMetrics(metrics: GasMetricsSnapshot) {
    try {
      const result = await db.insert(blockchainGasMetrics).values({
        timestamp: metrics.timestamp,
        average_gas: metrics.averageGas,
        median_gas: metrics.medianGas,
        max_gas: metrics.maxGas,
        min_gas: metrics.minGas,
        standard_deviation: metrics.standardDeviation,
        gas_limit: metrics.gasLimit,
        gas_used: metrics.gasUsed,
        safe_low_gas_price: metrics.safeLowGasPrice,
        standard_gas_price: metrics.standardGasPrice,
        fast_gas_price: metrics.fastGasPrice,
        instant_gas_price: metrics.instantGasPrice,
      });

      logger.info(
        { timestamp: metrics.timestamp },
        'Gas metrics recorded',
      );
      return result;
    } catch (error) {
      logger.error(
        { error, timestamp: metrics.timestamp },
        'Failed to record gas metrics',
      );
      throw error;
    }
  }

  /**
   * Record user metrics snapshot
   */
  async recordUserMetrics(metrics: UserMetricsSnapshot) {
    try {
      const result = await db.insert(blockchainUserMetrics).values({
        timestamp: metrics.timestamp,
        new_addresses: metrics.newAddresses,
        active_addresses: metrics.activeAddresses,
        unique_addresses_last_day: metrics.uniqueAddressesLastDay,
        unique_addresses_last_week: metrics.uniqueAddressesLastWeek,
        unique_addresses_last_month: metrics.uniqueAddressesLastMonth,
        whale_count: metrics.whale_count,
        whale_total_balance: metrics.whale_total_balance,
        large_holder_count: metrics.large_holder_count,
        contract_creators: metrics.contract_creators,
        contract_interactions: metrics.contract_interactions,
      });

      logger.info(
        { timestamp: metrics.timestamp },
        'User metrics recorded',
      );
      return result;
    } catch (error) {
      logger.error(
        { error, timestamp: metrics.timestamp },
        'Failed to record user metrics',
      );
      throw error;
    }
  }

  /**
   * Record market metrics snapshot
   */
  async recordMarketMetrics(metrics: MarketMetricsSnapshot) {
    try {
      const result = await db.insert(blockchainMarketMetrics).values({
        timestamp: metrics.timestamp,
        total_volume_24h: metrics.totalVolume24h,
        total_volume_all_time: metrics.totalVolumeAllTime,
        average_transaction_value: metrics.averageTransactionValue,
        largest_transaction: metrics.largestTransaction,
        transaction_count_24h: metrics.transactionCount24h,
        transaction_count_7d: metrics.transactionCount7d,
        transaction_count_30d: metrics.transactionCount30d,
        failure_rate_24h: metrics.failureRate24h,
        top_dapp: metrics.topDapp,
        top_dapp_volume: metrics.topDappVolume,
      });

      logger.info(
        { timestamp: metrics.timestamp },
        'Market metrics recorded',
      );
      return result;
    } catch (error) {
      logger.error(
        { error, timestamp: metrics.timestamp },
        'Failed to record market metrics',
      );
      throw error;
    }
  }

  /**
   * Get transactions by date range
   */
  async getTransactionsByDateRange(
    startDate: Date,
    endDate: Date,
    limit: number = 1000,
    offset: number = 0,
  ) {
    try {
      const transactions = await db
        .select()
        .from(blockchainTransactions)
        .where(
          and(
            gte(blockchainTransactions.block_timestamp, startDate),
            lte(blockchainTransactions.block_timestamp, endDate),
          ),
        )
        .orderBy(desc(blockchainTransactions.block_timestamp))
        .limit(limit)
        .offset(offset);

      return transactions;
    } catch (error) {
      logger.error(
        { error, startDate, endDate },
        'Failed to get transactions by date range',
      );
      throw error;
    }
  }

  /**
   * Get transactions by address
   */
  async getTransactionsByAddress(
    address: string,
    limit: number = 100,
    offset: number = 0,
  ) {
    try {
      const transactions = await db
        .select()
        .from(blockchainTransactions)
        .where(
          sql`(${blockchainTransactions.from_address} = ${address} OR ${blockchainTransactions.to_address} = ${address})`,
        )
        .orderBy(desc(blockchainTransactions.block_timestamp))
        .limit(limit)
        .offset(offset);

      return transactions;
    } catch (error) {
      logger.error(
        { error, address },
        'Failed to get transactions by address',
      );
      throw error;
    }
  }

  /**
   * Get latest network metrics
   */
  async getLatestNetworkMetrics(limit: number = 24) {
    try {
      const metrics = await db
        .select()
        .from(blockchainNetworkMetrics)
        .orderBy(desc(blockchainNetworkMetrics.timestamp))
        .limit(limit);

      return metrics.reverse(); // Return in ascending order
    } catch (error) {
      logger.error({ error }, 'Failed to get latest network metrics');
      throw error;
    }
  }

  /**
   * Get latest gas metrics
   */
  async getLatestGasMetrics(limit: number = 24) {
    try {
      const metrics = await db
        .select()
        .from(blockchainGasMetrics)
        .orderBy(desc(blockchainGasMetrics.timestamp))
        .limit(limit);

      return metrics.reverse(); // Return in ascending order
    } catch (error) {
      logger.error({ error }, 'Failed to get latest gas metrics');
      throw error;
    }
  }

  /**
   * Get latest user metrics
   */
  async getLatestUserMetrics(limit: number = 24) {
    try {
      const metrics = await db
        .select()
        .from(blockchainUserMetrics)
        .orderBy(desc(blockchainUserMetrics.timestamp))
        .limit(limit);

      return metrics.reverse(); // Return in ascending order
    } catch (error) {
      logger.error({ error }, 'Failed to get latest user metrics');
      throw error;
    }
  }

  /**
   * Get latest market metrics
   */
  async getLatestMarketMetrics(limit: number = 24) {
    try {
      const metrics = await db
        .select()
        .from(blockchainMarketMetrics)
        .orderBy(desc(blockchainMarketMetrics.timestamp))
        .limit(limit);

      return metrics.reverse(); // Return in ascending order
    } catch (error) {
      logger.error({ error }, 'Failed to get latest market metrics');
      throw error;
    }
  }

  /**
   * Get transaction volume by hour for the last 24 hours
   */
  async getTransactionVolume24h() {
    try {
      const startDate = new Date();
      startDate.setHours(startDate.getHours() - 24);

      const volume = await db
        .select({
          hour: sql<string>`DATE_TRUNC('hour', ${blockchainTransactions.block_timestamp})`,
          count: sql<number>`COUNT(*)`,
          total_volume: sql<string>`SUM(CAST(${blockchainTransactions.value} AS numeric))`,
        })
        .from(blockchainTransactions)
        .where(gte(blockchainTransactions.block_timestamp, startDate))
        .groupBy(sql`DATE_TRUNC('hour', ${blockchainTransactions.block_timestamp})`)
        .orderBy(sql`DATE_TRUNC('hour', ${blockchainTransactions.block_timestamp})`);

      return volume;
    } catch (error) {
      logger.error({ error }, 'Failed to get transaction volume 24h');
      throw error;
    }
  }

  /**
   * Get transaction status breakdown
   */
  async getTransactionStatusBreakdown(startDate: Date, endDate: Date) {
    try {
      const breakdown = await db
        .select({
          status: blockchainTransactions.status,
          count: sql<number>`COUNT(*)`,
          percentage: sql<number>`COUNT(*) * 100.0 / (SELECT COUNT(*) FROM ${blockchainTransactions} WHERE block_timestamp >= ${startDate} AND block_timestamp <= ${endDate})`,
        })
        .from(blockchainTransactions)
        .where(
          and(
            gte(blockchainTransactions.block_timestamp, startDate),
            lte(blockchainTransactions.block_timestamp, endDate),
          ),
        )
        .groupBy(blockchainTransactions.status);

      return breakdown;
    } catch (error) {
      logger.error(
        { error, startDate, endDate },
        'Failed to get transaction status breakdown',
      );
      throw error;
    }
  }

  /**
   * Get top addresses by transaction count
   */
  async getTopAddressesByTransactionCount(
    limit: number = 10,
    days: number = 7,
  ) {
    try {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      const topAddresses = await db
        .select({
          address: sql<string>`${blockchainTransactions.from_address}`,
          transaction_count: sql<number>`COUNT(*)`,
          total_volume: sql<string>`SUM(CAST(${blockchainTransactions.value} AS numeric))`,
        })
        .from(blockchainTransactions)
        .where(gte(blockchainTransactions.block_timestamp, startDate))
        .groupBy(blockchainTransactions.from_address)
        .orderBy(sql`COUNT(*) DESC`)
        .limit(limit);

      return topAddresses;
    } catch (error) {
      logger.error(
        { error, limit, days },
        'Failed to get top addresses',
      );
      throw error;
    }
  }

  /**
   * Get gas usage trends
   */
  async getGasUsageTrends(days: number = 7) {
    try {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      const trends = await db
        .select({
          date: sql<string>`DATE(${blockchainTransactions.block_timestamp})`,
          avg_gas_price: sql<string>`AVG(${blockchainTransactions.gas_price}::numeric)`,
          avg_gas_used: sql<string>`AVG(${blockchainTransactions.gas_used}::numeric)`,
          total_gas_spent: sql<string>`SUM(CAST(${blockchainTransactions.gas_price}::numeric * ${blockchainTransactions.gas_used}::numeric AS numeric))`,
          transaction_count: sql<number>`COUNT(*)`,
        })
        .from(blockchainTransactions)
        .where(
          and(
            gte(blockchainTransactions.block_timestamp, startDate),
            eq(blockchainTransactions.status, 'success'),
          ),
        )
        .groupBy(sql`DATE(${blockchainTransactions.block_timestamp})`)
        .orderBy(sql`DATE(${blockchainTransactions.block_timestamp})`);

      return trends;
    } catch (error) {
      logger.error({ error, days }, 'Failed to get gas usage trends');
      throw error;
    }
  }

  /**
   * Get network health metrics
   */
  async getNetworkHealthMetrics() {
    try {
      const latestMetrics = await db
        .select()
        .from(blockchainNetworkMetrics)
        .orderBy(desc(blockchainNetworkMetrics.timestamp))
        .limit(1);

      if (latestMetrics.length === 0) {
        return null;
      }

      const latest = latestMetrics[0];

      // Calculate 24-hour trends
      const startDate = new Date();
      startDate.setHours(startDate.getHours() - 24);

      const transactions24h = await db
        .select({
          count: sql<number>`COUNT(*)`,
        })
        .from(blockchainTransactions)
        .where(gte(blockchainTransactions.block_timestamp, startDate));

      return {
        currentBlockNumber: latest.block_number,
        activeAddresses: latest.active_addresses,
        transactionsPerSecond: latest.transactions_per_second,
        networkUtilization: latest.network_utilization,
        avgBlockTime: latest.avg_block_time,
        transactions24h: transactions24h[0]?.count || 0,
        averageGasPrice: latest.average_gas_price,
        medianGasPrice: latest.median_gas_price,
      };
    } catch (error) {
      logger.error({ error }, 'Failed to get network health metrics');
      throw error;
    }
  }
}

export const blockchainAnalyticsService = new BlockchainAnalyticsService();
