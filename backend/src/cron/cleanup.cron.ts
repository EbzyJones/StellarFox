import cron from 'node-cron';
import { logger } from '../utils/logger';
import {
  deleteExpiredSessions,
  deleteExpiredResetTokens,
  deleteExpiredPredictions,
  softDeleteOldNotifications,
  archiveFailedDistributions,
  cleanupOldBlockchainEvents,
  runQuarterlySecurityTrainingCampaign,
  runQuarterlyPenetrationTest,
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

  // Quarterly (Jan/Apr/Jul/Oct, 1st at 05:00) — security awareness training campaign
  // Dispatches quarterly training modules (phishing, social engineering, secure coding,
  // incident response) and schedules simulated phishing attacks for awareness measurement.
  // Lock TTL: 6 hours (longer than the campaign dispatch window)
  const securityTrainingCampaignWithLock = withDistributedLock('securityTrainingCampaign', 6 * 60 * 60, async () => {
    const result = await runQuarterlySecurityTrainingCampaign();
    logger.info({ ...result }, 'securityTrainingCampaign: completed');
  });

  cron.schedule('0 5 1 1,4,7,10 *', securityTrainingCampaignWithLock);

  // Quarterly (Jan/Apr/Jul/Oct, 1st at 06:00) — automated penetration test run
  // Covers network, application, infrastructure and social engineering test scopes,
  // records findings for remediation tracking and continuous improvement.
  // Lock TTL: 12 hours (longer than the automated test run window)
  const penetrationTestWithLock = withDistributedLock('penetrationTest', 12 * 60 * 60, async () => {
    const result = await runQuarterlyPenetrationTest();
    logger.info({ ...result }, 'penetrationTest: completed');
  });

  cron.schedule('0 6 1 1,4,7,10 *', penetrationTestWithLock);

  logger.info(
    'Cleanup cron jobs scheduled (sessions/tokens: hourly, notifications: daily, distributions/blockchain-events: weekly/daily, security-training/penetration-test: quarterly)',
  );
}
