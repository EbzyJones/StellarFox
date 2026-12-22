# Event Indexing Quick Start Guide

Get the blockchain event indexing system up and running in 10 minutes.

## Prerequisites

- PostgreSQL 12+ running
- Node.js 18+
- Stellar Soroban RPC endpoint access

## Step 1: Run Database Migration

```bash
# Navigate to backend directory
cd backend

# Run the event indexing schema migration
npm run migrate up 1761400000000_event-indexing-schema

# Verify migration
npm run migrate status
```

## Step 2: Configure Environment

Add to `.env`:

```env
# Event Indexing Configuration
EVENT_INDEXING_ENABLED=true
EVENT_CAPTURE_POLL_INTERVAL_MS=5000
EVENT_CAPTURE_BATCH_SIZE=100
EVENT_CAPTURE_MAX_RETRIES=5
EVENT_CAPTURE_BACKOFF_MULTIPLIER=1.5

# Contracts to Index (comma-separated)
EVENT_CAPTURE_CONTRACTS=GCVXVV23UC5NZ4Z2Z5KGU7RMVP5HGW47GQHE5BJQFTMK2Z5Z5Z5Z5Z5

# Retention Policy
EVENT_RETENTION_DAYS=365
EVENT_RETENTION_AGGREGATES=true

# Stellar RPC
SOROBAN_RPC_URL=https://soroban-testnet.stellar.org
```

## Step 3: Initialize Event Capture

Add to `src/index.ts` (or your server initialization file):

```typescript
import { createAndStartEventCapture, setEventCaptureService } from './services/eventCapture.service';

// In your app startup function
async function startEventCapture() {
  try {
    const captureConfig = {
      contractAddresses: (process.env.EVENT_CAPTURE_CONTRACTS || '')
        .split(',')
        .filter(a => a.trim()),
      pollIntervalMs: parseInt(process.env.EVENT_CAPTURE_POLL_INTERVAL_MS || '5000', 10),
      batchSizeLimit: parseInt(process.env.EVENT_CAPTURE_BATCH_SIZE || '100', 10),
      maxRetries: parseInt(process.env.EVENT_CAPTURE_MAX_RETRIES || '5', 10),
      backoffMultiplier: parseFloat(process.env.EVENT_CAPTURE_BACKOFF_MULTIPLIER || '1.5'),
      respectLedgerReorgs: true,
    };

    const eventCapture = await createAndStartEventCapture(captureConfig);
    setEventCaptureService(eventCapture);
    
    console.log('✓ Event capture started');
  } catch (error) {
    console.error('Failed to start event capture:', error);
    // Don't fail server startup - event capture is not critical
  }
}

// Call during server initialization
startEventCapture();
```

## Step 4: Register API Routes

In your Express app setup:

```typescript
import eventsRouter from './api/routes/events.routes';
import aggregationRouter from './api/routes/eventAggregation.routes';

// Add routes
app.use('/api/events', eventsRouter);
app.use('/api/analytics', aggregationRouter);
```

## Step 5: Test the Setup

### Check Health
```bash
curl http://localhost:3000/api/events/health/status
```

Expected response:
```json
{
  "success": true,
  "data": {
    "totalEvents": 0,
    "unprocessedEvents": 0,
    "duplicateEvents": 0,
    "averageLatencyMs": 0,
    "indexingLag": {
      "ledger": 0,
      "minutes": 0
    }
  }
}
```

### Query Events (after a few minutes)
```bash
# Get recent events for a contract
curl 'http://localhost:3000/api/events?contractAddress=GCVX...&limit=10'

# Get events by type
curl 'http://localhost:3000/api/events?contractAddress=GCVX...&eventType=market_created&limit=10'

# Get time-range events
curl 'http://localhost:3000/api/events?contractAddress=GCVX...&startTime=2024-12-20T00:00:00Z&endTime=2024-12-21T00:00:00Z'
```

### Check Analytics
```bash
# Contract statistics
curl 'http://localhost:3000/api/analytics/contracts/GCVX.../stats'

# Quality metrics
curl 'http://localhost:3000/api/analytics/quality-metrics'

# Event volume over time
curl 'http://localhost:3000/api/analytics/contracts/GCVX.../volume-series?bucket=hour&hours=24'
```

## Common Use Cases

### 1. Get All Market Creation Events

```bash
curl 'http://localhost:3000/api/events?contractAddress=GCVX...&eventType=market_created&limit=100'
```

### 2. Monitor Events from Last Hour

```bash
START_TIME=$(date -u -d '1 hour ago' +%Y-%m-%dT%H:%M:%SZ)
END_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ)

curl "http://localhost:3000/api/events?contractAddress=GCVX...&startTime=$START_TIME&endTime=$END_TIME"
```

### 3. Get Event Statistics for Dashboard

```bash
curl 'http://localhost:3000/api/analytics/contracts/GCVX.../stats'
```

### 4. Compare Activity Across Contracts

```bash
curl 'http://localhost:3000/api/analytics/compare-activity?contracts=GCVX...,GBXY...,GCZZ...'
```

### 5. Monitor Indexing Quality

```bash
curl 'http://localhost:3000/api/analytics/quality-metrics'
```

## Troubleshooting

### No Events Appearing

1. **Check if contracts are configured**:
   ```bash
   echo $EVENT_CAPTURE_CONTRACTS
   ```

2. **Verify RPC connectivity**:
   ```bash
   curl https://soroban-testnet.stellar.org/
   ```

3. **Check logs for capture errors**:
   ```bash
   npm run dev 2>&1 | grep -i "event capture\|error"
   ```

4. **Verify database connection**:
   ```bash
   psql $DATABASE_URL -c "SELECT COUNT(*) FROM blockchain_events_v2;"
   ```

### Slow Queries

1. **Verify indexes exist**:
   ```bash
   psql $DATABASE_URL -c "SELECT * FROM pg_indexes WHERE tablename = 'blockchain_events_v2';"
   ```

2. **Analyze table**:
   ```bash
   psql $DATABASE_URL -c "ANALYZE blockchain_events_v2;"
   ```

3. **Check query plan**:
   ```bash
   psql $DATABASE_URL -c "EXPLAIN ANALYZE SELECT * FROM blockchain_events_v2 WHERE contract_address = 'GCVX...' LIMIT 100;"
   ```

### High Memory Usage

- Reduce `EVENT_CAPTURE_BATCH_SIZE`
- Lower `EVENT_CAPTURE_POLL_INTERVAL_MS`
- Increase `EVENT_RETENTION_DAYS` cleanup frequency

## Monitoring

### Key Metrics to Watch

1. **Indexing Latency** (should be <5 min):
   ```bash
   curl 'http://localhost:3000/api/events/health/status' | jq '.data.indexingLag'
   ```

2. **Error Rate** (should be <0.1%):
   ```bash
   curl 'http://localhost:3000/api/analytics/quality-metrics' | jq '.data.errorRate'
   ```

3. **Duplicate Rate** (should be <0.1%):
   ```bash
   curl 'http://localhost:3000/api/analytics/quality-metrics' | jq '.data.duplicateRate'
   ```

4. **Query Performance** (should be <500ms p99):
   ```bash
   # Monitor response times in logs
   npm run dev 2>&1 | grep "queryLatencyMs"
   ```

### Set Up Alerts

Example using curl and cron (every 5 minutes):

```bash
#!/bin/bash

# Check indexing lag
LAG=$(curl -s 'http://localhost:3000/api/events/health/status' | jq '.data.indexingLag.minutes')

if [ "$LAG" -gt 5 ]; then
  echo "ALERT: Indexing lag is ${LAG} minutes (threshold: 5 minutes)"
  # Send notification (email, Slack, etc.)
fi
```

## Next Steps

1. **Monitor Production**: Set up alerts for indexing lag, error rates, and query performance
2. **Implement Event Processing**: Create handlers to process indexed events
3. **Scale Infrastructure**: Monitor database size and query performance as event volume grows
4. **Custom Analytics**: Build dashboards using the analytics API endpoints
5. **Retention Management**: Configure retention policies per contract as needed

## Support

For detailed documentation, see: [EVENT_INDEXING_GUIDE.md](./EVENT_INDEXING_GUIDE.md)

For API reference, see: [EVENT_INDEXING_GUIDE.md#api-reference](./EVENT_INDEXING_GUIDE.md#api-reference)
