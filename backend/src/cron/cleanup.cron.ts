import cron from 'node-cron';
import { logger } from '../utils/logger';
import {
  deleteExpiredSessions,
  deleteExpiredResetTokens,
  deleteExpiredPredictions,
  softDeleteOldNotifications,
  archiveFailedDistributions,
  cleanupOldBlockchainEvents,
  deleteExpiredTraces,
  rollupMetricSamples,
  pruneMetricSamples,
  purgeExpiredLogs,
} from '../services/cron.service';
import { withDistributedLock } from '../utils/distributedLock';

export function startCleanupCron(): void {
  if (process.env.CLEANUP_CRON_DISABLED === 'true') {
    logger.info('Cleanup cron jobs disabled via CLEANUP_CRON_DISABLED');
    return;
  }

  // Hourly — expired sessions
  // Lock TTL: 90 minutes (longer than cron interval)
  const cleanupSessionsWithLock = withDistributedLock('cleanupSessions', 90 * 60, async () => {
    const count = await deleteExpiredSessions();
    logger.info({ count }, 'cleanupSessions: completed');
  });

  cron.schedule('0 * * * *', cleanupSessionsWithLock);

  // Hourly — expired password-reset tokens
  // Lock TTL: 90 minutes (longer than cron interval)
  const cleanupResetTokensWithLock = withDistributedLock('cleanupResetTokens', 90 * 60, async () => {
    const count = await deleteExpiredResetTokens();
    logger.info({ count }, 'cleanupResetTokens: completed');
  });

  cron.schedule('0 * * * *', cleanupResetTokensWithLock);

  // Hourly — expired predictions
  const cleanupPredictionsWithLock = withDistributedLock('cleanupPredictions', 90 * 60, async () => {
    const count = await deleteExpiredPredictions();
    logger.info({ count }, 'cleanupPredictions: completed');
  });

  cron.schedule('0 * * * *', cleanupPredictionsWithLock);

  // Daily at 02:00 — soft-delete old notifications
  // Lock TTL: 2 hours (longer than daily interval margin)
  const cleanupNotificationsWithLock = withDistributedLock('cleanupNotifications', 2 * 60 * 60, async () => {
    const count = await softDeleteOldNotifications();
    logger.info({ count }, 'cleanupNotifications: completed');
  });

  cron.schedule('0 2 * * *', cleanupNotificationsWithLock);

  // Weekly on Sunday at 03:00 — archive failed distributions
  // Lock TTL: 3 hours (longer than weekly interval margin)
  const cleanupDistributionsWithLock = withDistributedLock('cleanupDistributions', 3 * 60 * 60, async () => {
    const count = await archiveFailedDistributions();
    logger.info({ count }, 'cleanupDistributions: completed');
  });

  cron.schedule('0 3 * * 0', cleanupDistributionsWithLock);

  // Daily at 04:00 — delete processed blockchain_events past retention
  // Set DRY_RUN=true to log counts without deleting anything.
  // Lock TTL: 2 hours (longer than daily interval margin)
  const cleanupBlockchainEventsWithLock = withDistributedLock('cleanupBlockchainEvents', 2 * 60 * 60, async () => {
    const count = await cleanupOldBlockchainEvents();
    logger.info({ count, dryRun: process.env.DRY_RUN === 'true' }, 'cleanupBlockchainEvents: completed');
  });

  cron.schedule('0 4 * * *', cleanupBlockchainEventsWithLock);

  // Every 5 minutes — roll 15-second metric samples into 5-minute and hourly aggregates
  // Lock TTL: 10 minutes (longer than cron interval)
  const rollupMetricsWithLock = withDistributedLock('rollupMetrics', 10 * 60, async () => {
    const result = await rollupMetricSamples();
    logger.info(result, 'rollupMetrics: completed');
  });

  cron.schedule('*/5 * * * *', rollupMetricsWithLock);

  // Hourly — prune raw metric samples past 30 days and aggregates past their retention windows
  // Lock TTL: 90 minutes (longer than cron interval)
  const pruneMetricsWithLock = withDistributedLock('pruneMetrics', 90 * 60, async () => {
    const result = await pruneMetricSamples();
    logger.info(result, 'pruneMetrics: completed');
  });

  cron.schedule('0 * * * *', pruneMetricsWithLock);

  // Hourly — delete raw traces/spans past retention
  // Lock TTL: 90 minutes (longer than cron interval)
  const cleanupTracesWithLock = withDistributedLock('cleanupTraces', 90 * 60, async () => {
    const count = await deleteExpiredTraces();
    logger.info({ count }, 'cleanupTraces: completed');
  });

  cron.schedule('0 * * * *', cleanupTracesWithLock);

  // Daily at 03:30 — purge logs older than the per-environment retention window (90+ days)
  // Lock TTL: 2 hours (longer than daily interval margin)
  const purgeLogsWithLock = withDistributedLock('purgeLogs', 2 * 60 * 60, async () => {
    const result = await purgeExpiredLogs();
    logger.info(result, 'purgeLogs: completed');
  });

  cron.schedule('30 3 * * *', purgeLogsWithLock);

  logger.info(
    'Cleanup cron jobs scheduled (sessions/tokens: hourly, notifications: daily, distributions/blockchain-events: weekly/daily, ' +
      'metric rollups: every 5m, metric/trace pruning: hourly, log purge: daily)',
  );
}
