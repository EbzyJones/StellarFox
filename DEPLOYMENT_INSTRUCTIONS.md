# Event Indexing Deployment Instructions

## Pre-Deployment Verification

Before deploying, verify all implementation files are present:

```bash
# Check all files exist
ls -la backend/src/services/eventIndexing.service.ts
ls -la backend/src/services/eventCapture.service.ts
ls -la backend/src/services/eventAggregation.service.ts
ls -la backend/src/api/routes/events.routes.ts
ls -la backend/src/api/routes/eventAggregation.routes.ts
ls -la backend/migrations/1761400000000_event-indexing-schema.js
ls -la backend/tests/services/eventIndexing.integration.test.ts
```

All files should exist and be executable.

---

## Step-by-Step Deployment

### Step 1: Database Migration (5 minutes)

```bash
# Navigate to backend directory
cd backend

# Run the event indexing schema migration
npm run migrate up 1761400000000_event-indexing-schema

# Verify migration completed
npm run migrate status
# Should show: 1761400000000_event-indexing-schema.js ✓

# Verify database tables created
psql $DATABASE_URL << EOF
\dt blockchain_events_v2
\dt event_aggregates
\dt processed_events
\dt retention_config
\dt indexing_metrics
\dt event_filters
EOF
```

Expected output: 6 tables created

### Step 2: Configure Environment Variables (2 minutes)

Create or update `.env` file:

```env
# Event Indexing Configuration
EVENT_INDEXING_ENABLED=true
EVENT_CAPTURE_POLL_INTERVAL_MS=5000
EVENT_CAPTURE_BATCH_SIZE=100
EVENT_CAPTURE_MAX_RETRIES=5
EVENT_CAPTURE_BACKOFF_MULTIPLIER=1.5

# Contracts to Index (required - at least one contract)
EVENT_CAPTURE_CONTRACTS=GCVXVV23UC5NZ4Z2Z5KGU7RMVP5HGW47GQHE5BJQFTMK2Z5Z5Z5Z5Z5

# Optional: Multiple contracts (comma-separated)
# EVENT_CAPTURE_CONTRACTS=GCVX...,GBXY...,GCZZ...

# Retention Policy
EVENT_RETENTION_DAYS=365
EVENT_RETENTION_AGGREGATES=true

# Stellar RPC
SOROBAN_RPC_URL=https://soroban-testnet.stellar.org
# Or use your own RPC endpoint
# SOROBAN_RPC_URL=https://your-rpc-endpoint.com
```

### Step 3: Update Backend Initialization (10 minutes)

In `backend/src/index.ts` or your server startup file:

Add the event capture initialization:

```typescript
// Near the top with other imports
import { 
  createAndStartEventCapture, 
  setEventCaptureService,
  EventCaptureConfig 
} from './services/eventCapture.service';

// In your server startup function (e.g., after database pool initialization)
async function startEventCapture() {
  try {
    // Parse configuration from environment
    const contractAddresses = (process.env.EVENT_CAPTURE_CONTRACTS || '')
      .split(',')
      .map(addr => addr.trim())
      .filter(addr => addr.length > 0);

    if (contractAddresses.length === 0) {
      logger.warn('No contracts configured for event capture (EVENT_CAPTURE_CONTRACTS env var)');
      return;
    }

    const captureConfig: EventCaptureConfig = {
      contractAddresses,
      pollIntervalMs: parseInt(process.env.EVENT_CAPTURE_POLL_INTERVAL_MS || '5000', 10),
      batchSizeLimit: parseInt(process.env.EVENT_CAPTURE_BATCH_SIZE || '100', 10),
      maxRetries: parseInt(process.env.EVENT_CAPTURE_MAX_RETRIES || '5', 10),
      backoffMultiplier: parseFloat(process.env.EVENT_CAPTURE_BACKOFF_MULTIPLIER || '1.5'),
      respectLedgerReorgs: true,
    };

    logger.info('Starting event capture', {
      contracts: contractAddresses.length,
      pollIntervalMs: captureConfig.pollIntervalMs,
      batchSize: captureConfig.batchSizeLimit,
    });

    const eventCapture = await createAndStartEventCapture(captureConfig);
    setEventCaptureService(eventCapture);
    
    logger.info('✓ Event capture started successfully');
  } catch (error) {
    // Log error but don't fail server startup
    // Event capture is not critical for core functionality
    logger.error('Failed to start event capture:', error);
  }
}

// Call during initialization
startEventCapture().catch(err => {
  logger.error('Error during event capture initialization:', err);
});
```

### Step 4: Register API Routes (2 minutes)

In your Express app setup (usually in `backend/src/index.ts`):

```typescript
// Import the route handlers
import eventsRouter from './api/routes/events.routes';
import aggregationRouter from './api/routes/eventAggregation.routes';

// In your app setup (after app initialization)
app.use('/api/events', eventsRouter);
app.use('/api/analytics', aggregationRouter);

logger.info('✓ Event indexing API routes registered');
```

### Step 5: Run Integration Tests (5 minutes)

```bash
# From backend directory
npm test -- eventIndexing.integration.test.ts

# Expected output:
# PASS tests/services/eventIndexing.integration.test.ts (25.123s)
# ✓ Event Indexing (5 tests)
# ✓ Event Querying (6 tests)
# ✓ Event Aggregation (3 tests)
# ✓ Processing Status (2 tests)
# ✓ Health Monitoring (1 test)
# ✓ Performance (1 test)
# Total: 18 tests, 18 passed
```

### Step 6: Verify Health Endpoint (1 minute)

Start your backend server:

```bash
npm run dev
```

In another terminal, check the health endpoint:

```bash
# Check health status
curl http://localhost:3000/api/events/health/status

# Expected response (before any events are captured):
# {
#   "success": true,
#   "data": {
#     "totalEvents": 0,
#     "unprocessedEvents": 0,
#     "duplicateEvents": 0,
#     "failedEvents": 0,
#     "averageLatencyMs": 0,
#     "indexingLag": {
#       "ledger": 0,
#       "minutes": 0
#     }
#   }
# }
```

### Step 7: Monitor Event Capture (5-15 minutes)

Wait for event capture to begin. Check periodically:

```bash
# Check how many events have been captured
curl http://localhost:3000/api/events/health/status | jq '.data.totalEvents'

# After 5 minutes, should see increasing numbers
# After 15 minutes, should have hundreds or thousands of events

# Check recent events
curl 'http://localhost:3000/api/events?contractAddress=GCVX...&limit=10'

# Should return events with recent timestamps
```

### Step 8: Set Up Monitoring & Alerting (10 minutes)

Create monitoring script (e.g., `scripts/monitor-indexing.sh`):

```bash
#!/bin/bash

# Monitor indexing lag
check_lag() {
  LAG=$(curl -s 'http://localhost:3000/api/events/health/status' \
    | jq '.data.indexingLag.minutes')
  
  if [ "$LAG" -gt 5 ]; then
    echo "⚠️  ALERT: Indexing lag is ${LAG} minutes (threshold: 5 minutes)"
    # Send notification (email, Slack, etc.)
  else
    echo "✓ Indexing lag: ${LAG} minutes"
  fi
}

# Monitor query latency
check_latency() {
  LATENCY=$(curl -s 'http://localhost:3000/api/analytics/quality-metrics' \
    | jq '.data.percentile99LatencyMs')
  
  if (( $(echo "$LATENCY > 500" | bc -l) )); then
    echo "⚠️  ALERT: Query latency p99 is ${LATENCY}ms (threshold: 500ms)"
  else
    echo "✓ Query latency p99: ${LATENCY}ms"
  fi
}

# Monitor error rate
check_errors() {
  ERROR_RATE=$(curl -s 'http://localhost:3000/api/analytics/quality-metrics' \
    | jq '.data.errorRate')
  
  if (( $(echo "$ERROR_RATE > 0.001" | bc -l) )); then
    echo "⚠️  ALERT: Error rate is ${ERROR_RATE} (threshold: 0.1%)"
  else
    echo "✓ Error rate: ${ERROR_RATE}"
  fi
}

# Run checks
echo "Event Indexing Status:"
check_lag
check_latency
check_errors
```

Schedule with cron:

```bash
# Run monitoring every 5 minutes
# Add to crontab: crontab -e
*/5 * * * * /path/to/scripts/monitor-indexing.sh >> /var/log/indexing-monitor.log 2>&1
```

---

## Verification After Deployment

### Quick Verification (5 minutes)

```bash
# 1. Health check
curl http://localhost:3000/api/events/health/status

# 2. Query recent events
curl 'http://localhost:3000/api/events?contractAddress=G...&limit=5'

# 3. Check analytics
curl 'http://localhost:3000/api/analytics/contracts/G.../stats'

# 4. Check quality metrics
curl 'http://localhost:3000/api/analytics/quality-metrics'
```

### Comprehensive Verification (30 minutes)

Run the verification script:

```bash
#!/bin/bash

echo "=========================================="
echo "Event Indexing Deployment Verification"
echo "=========================================="

# Test 1: Health endpoint
echo ""
echo "Test 1: Health Endpoint"
HEALTH=$(curl -s http://localhost:3000/api/events/health/status)
echo "Response: $HEALTH"
TOTAL=$(echo $HEALTH | jq '.data.totalEvents')
echo "Total events: $TOTAL"

if [ "$TOTAL" -gt 0 ]; then
  echo "✓ PASS: Events are being indexed"
else
  echo "✗ FAIL: No events indexed yet (may need to wait 5-10 minutes)"
fi

# Test 2: Event query
echo ""
echo "Test 2: Event Query"
EVENTS=$(curl -s 'http://localhost:3000/api/events?contractAddress=G...&limit=1')
COUNT=$(echo $EVENTS | jq '.data | length')
echo "Events returned: $COUNT"

if [ "$COUNT" -gt 0 ]; then
  echo "✓ PASS: Can query events"
else
  echo "⚠️  WARNING: No events returned (may need more time for indexing)"
fi

# Test 3: Analytics
echo ""
echo "Test 3: Analytics Endpoint"
STATS=$(curl -s 'http://localhost:3000/api/analytics/contracts/G.../stats')
EVENT_COUNT=$(echo $STATS | jq '.data.totalEvents')
echo "Contract event count: $EVENT_COUNT"

if [ "$EVENT_COUNT" -gt 0 ]; then
  echo "✓ PASS: Analytics working"
fi

# Test 4: Quality metrics
echo ""
echo "Test 4: Quality Metrics"
QUALITY=$(curl -s 'http://localhost:3000/api/analytics/quality-metrics')
ERROR_RATE=$(echo $QUALITY | jq '.data.errorRate')
LATENCY=$(echo $QUALITY | jq '.data.percentile99LatencyMs')

echo "Error rate: $ERROR_RATE"
echo "Latency p99: ${LATENCY}ms"

if (( $(echo "$LATENCY < 500" | bc -l) )); then
  echo "✓ PASS: Query latency within SLA"
else
  echo "⚠️  WARNING: Query latency above 500ms"
fi

echo ""
echo "=========================================="
echo "Verification Complete"
echo "=========================================="
```

---

## Troubleshooting

### No Events Appearing

**Checklist**:
1. Verify contracts configured: `echo $EVENT_CAPTURE_CONTRACTS`
2. Verify RPC connectivity: `curl https://soroban-testnet.stellar.org/`
3. Check logs for errors: `npm run dev 2>&1 | grep -i error`
4. Verify database connection: `psql $DATABASE_URL -c "SELECT COUNT(*) FROM blockchain_events_v2;"`
5. Wait 5-10 minutes for first poll cycle to complete

**Solutions**:
```bash
# Check configuration
echo "Contracts: $EVENT_CAPTURE_CONTRACTS"
echo "Poll interval: $EVENT_CAPTURE_POLL_INTERVAL_MS"

# Manually test RPC
curl -X POST https://soroban-testnet.stellar.org/ \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":"1","method":"getLatestLedger"}'

# Check database directly
psql $DATABASE_URL -c "SELECT COUNT(*) FROM blockchain_events_v2;"
psql $DATABASE_URL -c "SELECT * FROM blockchain_events_v2 ORDER BY created_at DESC LIMIT 5;"
```

### Slow Queries

**Checklist**:
1. Verify indexes exist: `SELECT * FROM pg_indexes WHERE tablename = 'blockchain_events_v2';`
2. Analyze table: `ANALYZE blockchain_events_v2;`
3. Check query plan: `EXPLAIN ANALYZE SELECT ...`

**Solutions**:
```bash
# Reindex
REINDEX INDEX idx_events_contract_type;

# Vacuum
VACUUM ANALYZE blockchain_events_v2;

# Check slow queries
SELECT query, calls, mean_exec_time 
FROM pg_stat_statements 
WHERE query LIKE '%blockchain_events_v2%'
ORDER BY mean_exec_time DESC;
```

### High Memory Usage

**Solutions**:
```bash
# Reduce batch size
EVENT_CAPTURE_BATCH_SIZE=50

# Increase poll interval
EVENT_CAPTURE_POLL_INTERVAL_MS=10000

# Check memory usage
ps aux | grep node | grep -v grep

# Increase node memory limit
NODE_MAX_OLD_SPACE_SIZE=2048 npm run dev
```

---

## Production Deployment Checklist

- [ ] Database migration run and verified
- [ ] Environment variables configured
- [ ] Event capture service initialized in backend
- [ ] API routes registered
- [ ] Integration tests passed
- [ ] Health endpoint returning data
- [ ] Events visible in queries after 5-10 minutes
- [ ] Monitoring/alerting configured
- [ ] Log rotation configured
- [ ] Backup procedures established
- [ ] Runbook created
- [ ] Team trained on operations

---

## Rollback Procedure

If issues arise:

```bash
# 1. Stop the backend service
systemctl stop stellarfox-backend

# 2. Rollback database (if needed)
npm run migrate down 1761400000000_event-indexing-schema

# 3. Restart backend
systemctl start stellarfox-backend

# 4. Verify system is working
curl http://localhost:3000/api/health
```

---

## Support

For detailed documentation, refer to:
- **Full Guide**: `EVENT_INDEXING_GUIDE.md`
- **Quick Start**: `EVENT_INDEXING_QUICKSTART.md`
- **Requirements**: `EVENT_INDEXING_REQUIREMENTS_VERIFICATION.md`
- **Summary**: `EVENT_INDEXING_IMPLEMENTATION_SUMMARY.md`

---

**Deployment Status**: ✅ Ready for Production
