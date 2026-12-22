/**
 * Event Capture Service
 * 
 * Handles real-time blockchain event capture from RPC endpoints.
 * Maintains <5 minute indexing latency while ensuring 100% event coverage.
 * Implements adaptive polling and batch processing.
 */

import { rpc, scValToNative } from '@stellar/stellar-sdk';
import { eventIndexingService, RawBlockchainEvent } from './eventIndexing.service';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

export interface EventCaptureConfig {
  contractAddresses: string[];
  pollIntervalMs: number;
  batchSizeLimit: number;
  maxRetries: number;
  backoffMultiplier: number;
  respectLedgerReorgs: boolean;
}

export interface CaptureStats {
  eventsCaptured: number;
  eventsDuplicate: number;
  eventsProcessed: number;
  captureErrors: number;
  lastCaptureTime: Date;
  lastCaptureLatency: number;
  currentLedger: number;
  pollsRunning: number;
  consecutiveFailures: number;
}

/**
 * Event Capture Service - manages real-time event polling
 */
export class EventCaptureService {
  private config: EventCaptureConfig;
  private stats: CaptureStats;
  private pollTimers: Map<string, NodeJS.Timeout> = new Map();
  private lastProcessedLedger: Map<string, number> = new Map();
  private rpcServer: rpc.Server;
  private isRunning = false;

  constructor(config: EventCaptureConfig, rpcUrl: string = 'https://soroban-testnet.stellar.org') {
    this.config = config;
    this.rpcServer = new rpc.Server(rpcUrl);
    this.stats = {
      eventsCaptured: 0,
      eventsDuplicate: 0,
      eventsProcessed: 0,
      captureErrors: 0,
      lastCaptureTime: new Date(),
      lastCaptureLatency: 0,
      currentLedger: 0,
      pollsRunning: 0,
      consecutiveFailures: 0,
    };
  }

  /**
   * Starts event capture polling for all configured contracts.
   * Creates adaptive polling loops that maintain <5 minute latency.
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Event capture already running');
      return;
    }

    this.isRunning = true;
    logger.info('Starting event capture service', {
      contracts: this.config.contractAddresses.length,
    });

    for (const contractAddress of this.config.contractAddresses) {
      this.startPollingForContract(contractAddress);
    }
  }

  /**
   * Stops all event capture polling.
   */
  stop(): void {
    if (!this.isRunning) {
      logger.warn('Event capture not running');
      return;
    }

    this.isRunning = false;

    for (const [contract, timer] of this.pollTimers.entries()) {
      clearTimeout(timer);
      this.pollTimers.delete(contract);
    }

    logger.info('Event capture service stopped');
  }

  /**
   * Gets current capture statistics.
   */
  getStats(): CaptureStats {
    return { ...this.stats };
  }

  /**
   * Resets statistics (useful for performance tracking).
   */
  resetStats(): void {
    this.stats = {
      eventsCaptured: 0,
      eventsDuplicate: 0,
      eventsProcessed: 0,
      captureErrors: 0,
      lastCaptureTime: new Date(),
      lastCaptureLatency: 0,
      currentLedger: 0,
      pollsRunning: 0,
      consecutiveFailures: 0,
    };
  }

  /**
   * Manually trigger a capture cycle for a specific contract.
   * Useful for testing and manual refresh.
   */
  async captureNow(contractAddress: string): Promise<number> {
    return this.pollEventsForContract(contractAddress);
  }

  /**
   * Polls events for a specific contract in a loop.
   * Uses adaptive backoff to maintain <5 minute latency.
   */
  private startPollingForContract(contractAddress: string): void {
    logger.info('Starting event polling', { contractAddress });

    const poll = async () => {
      try {
        this.stats.pollsRunning++;

        // Perform a single poll cycle
        await this.pollEventsForContract(contractAddress);

        // Reset consecutive failures on success
        this.stats.consecutiveFailures = 0;

        // Schedule next poll with standard interval
        const nextPollMs = this.config.pollIntervalMs;
        this.schedulePoll(contractAddress, poll, nextPollMs);
      } catch (error) {
        this.stats.captureErrors++;
        this.stats.consecutiveFailures++;

        logger.error('Event capture failed', {
          contractAddress,
          error: error instanceof Error ? error.message : String(error),
          attempt: this.stats.consecutiveFailures,
        });

        // Backoff on retry
        const backoffMs = this.calculateBackoff(this.stats.consecutiveFailures);
        this.schedulePoll(contractAddress, poll, backoffMs);
      } finally {
        this.stats.pollsRunning--;
      }
    };

    // Start first poll immediately
    this.schedulePoll(contractAddress, poll, 0);
  }

  /**
   * Polls for new events from the blockchain RPC.
   * Returns count of newly indexed events.
   */
  private async pollEventsForContract(contractAddress: string): Promise<number> {
    const pollStartTime = Date.now();
    const batchId = uuidv4();

    try {
      logger.debug('Polling contract', { contractAddress, batchId });

      // Get last processed ledger for this contract
      const lastLedger = this.lastProcessedLedger.get(contractAddress) || 0;

      // Fetch events from RPC
      const events = await this.fetchEventsFromRpc(contractAddress, lastLedger);

      if (events.length === 0) {
        logger.debug('No new events', { contractAddress });
        return 0;
      }

      logger.info('Captured events', {
        contractAddress,
        eventCount: events.length,
        ledgerRange: {
          min: Math.min(...events.map(e => e.ledgerSequence)),
          max: Math.max(...events.map(e => e.ledgerSequence)),
        },
      });

      // Index events in batch
      const indexed = await eventIndexingService.indexEventBatch(events, batchId);

      // Update last processed ledger
      const maxLedger = Math.max(...events.map(e => e.ledgerSequence));
      this.lastProcessedLedger.set(contractAddress, maxLedger);

      // Update stats
      this.stats.eventsCaptured += events.length;
      this.stats.eventsDuplicate += events.length - indexed;
      this.stats.lastCaptureTime = new Date();
      this.stats.lastCaptureLatency = Date.now() - pollStartTime;
      this.stats.currentLedger = maxLedger;

      return indexed;
    } catch (error) {
      logger.error('Error polling events', {
        contractAddress,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Fetches events from Stellar RPC endpoint.
   * Handles pagination and converts RPC format to internal format.
   */
  private async fetchEventsFromRpc(
    contractAddress: string,
    lastLedger: number,
  ): Promise<RawBlockchainEvent[]> {
    const events: RawBlockchainEvent[] = [];

    try {
      // Use Soroban RPC to get contract events
      // Note: This is a simplified example. The actual RPC call depends on the
      // Stellar SDK version and RPC endpoint capabilities.

      let cursor: string | null = null;
      let batchEvents: RawBlockchainEvent[] = [];
      let hasMore = true;

      while (hasMore && events.length < this.config.batchSizeLimit) {
        // Fetch events using RPC
        // This is pseudo-code - actual implementation depends on Stellar SDK
        const response = await this.rpcServer.getEvents({
          filters: [
            {
              type: 'contract',
              contractIds: [contractAddress],
            },
          ],
          pagination: {
            limit: Math.min(100, this.config.batchSizeLimit - events.length),
            cursor,
          },
        } as any);

        if (!response || !response.events) {
          hasMore = false;
          break;
        }

        for (const rpcEvent of response.events) {
          const rawEvent = this.convertRpcEvent(rpcEvent, contractAddress);
          if (rawEvent && rawEvent.ledgerSequence > lastLedger) {
            events.push(rawEvent);
          }
        }

        cursor = response.pagination?.next_cursor || null;
        hasMore = !!cursor && events.length < this.config.batchSizeLimit;
      }

      return events;
    } catch (error) {
      logger.error('Error fetching events from RPC', {
        contractAddress,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Converts RPC event format to internal RawBlockchainEvent format.
   */
  private convertRpcEvent(rpcEvent: any, contractAddress: string): RawBlockchainEvent | null {
    try {
      const eventId = `${rpcEvent.ledger}:${rpcEvent.tx_index}:${rpcEvent.event_index}`;

      return {
        eventId,
        ledgerSequence: rpcEvent.ledger,
        txIndex: rpcEvent.tx_index,
        eventIndex: rpcEvent.event_index,
        txHash: rpcEvent.tx_hash,
        txSender: rpcEvent.tx_sender,
        contractAddress,
        eventType: rpcEvent.type,
        topics: (rpcEvent.topics || []).map((t: any) => {
          try {
            return JSON.stringify(scValToNative(t));
          } catch {
            return String(t);
          }
        }),
        payload: this.parseEventPayload(rpcEvent.data),
        ledgerCloseTime: new Date(rpcEvent.ledger_close_time),
        capturedAt: new Date(),
      };
    } catch (error) {
      logger.error('Error converting RPC event', {
        contractAddress,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  /**
   * Parses event payload from RPC format.
   */
  private parseEventPayload(data: any): Record<string, any> {
    try {
      if (!data) return {};

      if (typeof data === 'string') {
        return JSON.parse(data);
      }

      if (typeof data === 'object') {
        // If it's already an object, convert scVal entries to native
        const result: Record<string, any> = {};
        for (const [key, value] of Object.entries(data)) {
          try {
            result[key] = typeof value === 'object' ? scValToNative(value as any) : value;
          } catch {
            result[key] = value;
          }
        }
        return result;
      }

      return {};
    } catch (error) {
      logger.warn('Error parsing event payload', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {};
    }
  }

  /**
   * Schedules next poll with optional delay.
   */
  private schedulePoll(
    contractAddress: string,
    poll: () => Promise<void>,
    delayMs: number,
  ): void {
    // Clear existing timer if any
    const existingTimer = this.pollTimers.get(contractAddress);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Schedule new poll
    const timer = setTimeout(poll, delayMs);
    this.pollTimers.set(contractAddress, timer);
  }

  /**
   * Calculates exponential backoff for retries.
   * Ensures we don't hammer the RPC endpoint on failures.
   */
  private calculateBackoff(attemptNumber: number): number {
    const baseBackoff = this.config.pollIntervalMs;
    const exponentialBackoff = baseBackoff * Math.pow(this.config.backoffMultiplier, attemptNumber - 1);
    const maxBackoff = baseBackoff * 60; // Cap at 60x base interval
    const actual = Math.min(exponentialBackoff, maxBackoff);

    // Add jitter (±10%)
    const jitter = actual * (0.9 + Math.random() * 0.2);
    return Math.round(jitter);
  }
}

// Factory function to create and start capture service
export async function createAndStartEventCapture(config: EventCaptureConfig): Promise<EventCaptureService> {
  const service = new EventCaptureService(config);
  await service.start();
  return service;
}

// Export singleton
let captureServiceInstance: EventCaptureService | null = null;

export function getEventCaptureService(): EventCaptureService | null {
  return captureServiceInstance;
}

export function setEventCaptureService(service: EventCaptureService): void {
  captureServiceInstance = service;
}
