# Blockchain Analytics - Integration Checklist

## Pre-Deployment Verification

### Code Verification
- [ ] All TypeScript files compile successfully
- [ ] No linting errors in new services
- [ ] Types are properly exported
- [ ] Import paths are correct
- [ ] No circular dependencies

### Database Setup
- [ ] PostgreSQL database running
- [ ] Database connection configured in .env
- [ ] Drizzle ORM configured
- [ ] New tables created (via migration or manual)

```sql
-- Verify tables exist
SELECT table_name FROM information_schema.tables 
WHERE table_schema = 'public' AND table_name LIKE 'blockchain%';
```

### API Integration
- [ ] Routes registered in main index.ts
- [ ] Rate limiting configured
- [ ] CORS properly configured
- [ ] Error handlers in place

### Dependencies
- [ ] No new npm packages required (uses existing: drizzle, pino, zod)
- [ ] All imports resolve correctly
- [ ] TypeScript version compatible

## Deployment Steps

### Step 1: Run Database Migrations

```bash
# If using migration system
npm run db:migrate

# Or run SQL directly
psql -U $DB_USER -d $DB_NAME -f migration.sql
```

### Step 2: Verify Routes Are Registered

```bash
# Check routes are accessible
curl http://localhost:3000/api/blockchain/health
# Should return error or empty data initially

curl http://localhost:3000/api/forecast/trends/analyze
# Should accept POST requests
```

### Step 3: Set Up Indexer Service

Create `src/services/BlockchainIndexer.ts`:

```typescript
import { blockchainAnalyticsService } from './blockchainAnalytics.service';
import pino from 'pino';

const logger = pino();

export class BlockchainIndexer {
  private lastBlock = 0;

  async start(rpcUrl: string) {
    const rpcClient = new JsonRpcProvider(rpcUrl);
    
    setInterval(async () => {
      try {
        const blockNumber = await rpcClient.getBlockNumber();
        if (blockNumber === this.lastBlock) return;
        
        const block = await rpcClient.getBlock(blockNumber);
        const transactions = [];
        
        for (const txHash of block.transactions) {
          const tx = await rpcClient.getTransaction(txHash);
          const receipt = await rpcClient.getTransactionReceipt(txHash);
          
          transactions.push({
            txHash: tx.hash,
            from: tx.from,
            to: tx.to || '',
            value: tx.value.toString(),
            gasUsed: receipt?.gasUsed || 0,
            gasPrice: tx.gasPrice?.toString() || '0',
            nonce: tx.nonce || 0,
            blockNumber: blockNumber,
            blockTimestamp: new Date(block.timestamp * 1000),
            status: receipt?.status === 1 ? 'success' : 'failed',
            transactionType: tx.to ? 'transfer' : 'contract_creation',
          });
        }
        
        if (transactions.length > 0) {
          await blockchainAnalyticsService.recordTransactionsBatch(transactions);
          logger.info({ block: blockNumber, txs: transactions.length }, 'Block indexed');
        }
        
        this.lastBlock = blockNumber;
      } catch (error) {
        logger.error({ error }, 'Indexing error');
      }
    }, 12000); // Every 12 seconds
  }
}

// In your startup code:
const indexer = new BlockchainIndexer();
indexer.start(process.env.RPC_URL || 'http://localhost:8545');
```

### Step 4: Set Up Metrics Collection

Create `src/cron/blockchainMetrics.cron.ts`:

```typescript
import { blockchainAnalyticsService } from '../services/blockchainAnalytics.service';
import pino from 'pino';

const logger = pino();

export async function startBlockchainMetricsCron() {
  // Run every 5 minutes
  setInterval(async () => {
    try {
      const metrics = await calculateNetworkMetrics();
      
      await blockchainAnalyticsService.recordNetworkMetrics({
        blockNumber: metrics.blockNumber,
        timestamp: new Date(),
        chainId: metrics.chainId,
        activeAddresses: metrics.activeAddresses,
        totalTransactions: metrics.totalTransactions,
        transactionsPerSecond: metrics.tps,
        averageGasPrice: metrics.averageGasPrice,
        medianGasPrice: metrics.medianGasPrice,
        networkCapacity: metrics.networkCapacity,
        networkUtilization: metrics.networkUtilization,
        avgBlockTime: metrics.avgBlockTime,
      });
      
      logger.info({ blockNumber: metrics.blockNumber }, 'Metrics recorded');
    } catch (error) {
      logger.error({ error }, 'Error recording metrics');
    }
  }, 300000); // Every 5 minutes
}

async function calculateNetworkMetrics() {
  // Implement based on your blockchain RPC
  // This is a placeholder
  return {
    blockNumber: 0,
    chainId: 1,
    activeAddresses: 0,
    totalTransactions: 0,
    tps: 0,
    averageGasPrice: '0',
    medianGasPrice: '0',
    networkCapacity: 100,
    networkUtilization: 0,
    avgBlockTime: 12,
  };
}
```

### Step 5: Test Each Endpoint

```bash
# 1. Test health endpoint
curl http://localhost:3000/api/blockchain/health
# Expected: { "data": null } or error (no data yet)

# 2. Test transaction recording
curl -X POST http://localhost:3000/api/blockchain/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "txHash": "0xtest123",
    "from": "0x1234",
    "to": "0x5678",
    "value": "1000000000",
    "gasUsed": 21000,
    "gasPrice": "1000000000",
    "nonce": 0,
    "blockNumber": 1,
    "blockTimestamp": "2024-01-01T00:00:00Z",
    "status": "success",
    "transactionType": "transfer"
  }'
# Expected: { "success": true, "data": {...} }

# 3. Test batch transaction recording
curl -X POST http://localhost:3000/api/blockchain/transactions/batch \
  -H "Content-Type: application/json" \
  -d '{
    "transactions": [
      { "txHash": "0xtest1", ... },
      { "txHash": "0xtest2", ... }
    ]
  }'
# Expected: { "success": true, "message": "2 transactions recorded" }

# 4. Test metrics recording
curl -X POST http://localhost:3000/api/blockchain/metrics/network \
  -H "Content-Type: application/json" \
  -d '{
    "blockNumber": 1,
    "timestamp": "2024-01-01T00:00:00Z",
    "chainId": 1,
    "activeAddresses": 1000,
    "totalTransactions": 10000,
    "transactionsPerSecond": 10,
    "averageGasPrice": "1000000000",
    "medianGasPrice": "1000000000",
    "networkCapacity": 100,
    "networkUtilization": 50,
    "avgBlockTime": 12
  }'
# Expected: { "success": true, "data": {...} }

# 5. Test queries
curl "http://localhost:3000/api/blockchain/metrics/network/latest?limit=10"
# Expected: { "success": true, "data": [...] }

# 6. Test forecast
curl -X POST http://localhost:3000/api/forecast/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "historicalData": [
      { "timestamp": "2024-01-01T00:00:00Z", "value": 100 },
      { "timestamp": "2024-01-01T01:00:00Z", "value": 120 },
      { "timestamp": "2024-01-01T02:00:00Z", "value": 110 }
    ],
    "periods": 24
  }'
# Expected: { "success": true, "data": [ { "timestamp": ..., "prediction": ..., ... } ] }
```

## Performance Testing

### Load Test - Transaction Recording

```bash
# Record 1000 transactions
for i in {1..1000}; do
  curl -X POST http://localhost:3000/api/blockchain/transactions \
    -H "Content-Type: application/json" \
    -d "{
      \"txHash\": \"0x$(printf '%063x' $i)\",
      \"from\": \"0x1234\",
      \"to\": \"0x5678\",
      \"value\": \"1000000000\",
      \"gasUsed\": 21000,
      \"gasPrice\": \"1000000000\",
      \"nonce\": $i,
      \"blockNumber\": 1,
      \"blockTimestamp\": \"2024-01-01T00:00:00Z\",
      \"status\": \"success\",
      \"transactionType\": \"transfer\"
    }" &
done
wait

# Or use batch (much faster)
# Create batch with 1000 transactions and POST to /transactions/batch
```

### Query Performance Test

```bash
# Measure query time
time curl "http://localhost:3000/api/blockchain/metrics/network/latest?limit=24"

# Should complete in < 100ms
```

### Forecast Performance Test

```bash
# Generate forecast with large dataset
time curl -X POST http://localhost:3000/api/forecast/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "historicalData": [...1000 data points...],
    "periods": 24
  }'

# Should complete in < 10ms
```

## Monitoring & Health Checks

### Monitoring Queries

```sql
-- Check data volume
SELECT COUNT(*) as transaction_count FROM blockchain_transactions;
SELECT COUNT(*) as network_metrics FROM blockchain_network_metrics;

-- Check data freshness
SELECT MAX(block_timestamp) as latest_transaction FROM blockchain_transactions;
SELECT MAX(timestamp) as latest_metrics FROM blockchain_network_metrics;

-- Check index usage
SELECT schemaname, tablename, indexname 
FROM pg_indexes 
WHERE tablename LIKE 'blockchain%';

-- Check slow queries
SELECT mean_exec_time, calls, query 
FROM pg_stat_statements 
WHERE query LIKE '%blockchain%' 
ORDER BY mean_exec_time DESC;
```

### Alert Thresholds

```typescript
const ALERT_THRESHOLDS = {
  dataFreshness: {
    transactionMaxAge: 1800000, // 30 minutes
    metricsMaxAge: 600000, // 10 minutes
  },
  performance: {
    queryTimeout: 5000, // 5 seconds
    recordingLatency: 1000, // 1 second
  },
  storage: {
    transactionTableSize: 50 * 1024 * 1024 * 1024, // 50 GB
    totalDataSize: 100 * 1024 * 1024 * 1024, // 100 GB
  },
};
```

## Backup & Recovery

### Database Backup

```bash
# Backup analytics tables
pg_dump -U $DB_USER $DB_NAME \
  -t blockchain_transactions \
  -t blockchain_network_metrics \
  -t blockchain_gas_metrics \
  -t blockchain_user_metrics \
  -t blockchain_market_metrics \
  > analytics_backup.sql

# Restore from backup
psql -U $DB_USER $DB_NAME < analytics_backup.sql
```

### Data Archiving

```bash
# Archive transactions older than 1 year
INSERT INTO blockchain_transactions_archive 
SELECT * FROM blockchain_transactions 
WHERE block_timestamp < NOW() - INTERVAL '1 year';

DELETE FROM blockchain_transactions 
WHERE block_timestamp < NOW() - INTERVAL '1 year';
```

## Verification Checklist

### Before Production

- [ ] All endpoints responding
- [ ] Data recording working
- [ ] Queries returning correct results
- [ ] Forecasts generating
- [ ] Dashboard displaying data
- [ ] Performance within benchmarks
- [ ] Monitoring alerts configured
- [ ] Backup strategy in place
- [ ] Documentation reviewed
- [ ] Team trained on system

### After Deployment

- [ ] Monitor transaction ingestion rate
- [ ] Check forecast accuracy
- [ ] Verify query performance
- [ ] Monitor database size growth
- [ ] Check data retention policies
- [ ] Review error logs
- [ ] Validate backups work
- [ ] Test recovery procedures

## Troubleshooting

### No Data in Dashboard

```bash
# Check if transactions are being recorded
psql $DB_URL -c "SELECT COUNT(*) FROM blockchain_transactions;"

# Check if metrics are being recorded
psql $DB_URL -c "SELECT MAX(timestamp) FROM blockchain_network_metrics;"

# Check API responses
curl http://localhost:3000/api/blockchain/health -v
```

### High Query Latency

```bash
# Check missing indexes
psql $DB_URL -c "EXPLAIN ANALYZE SELECT * FROM blockchain_transactions WHERE block_timestamp > NOW() - INTERVAL '1 day' LIMIT 100;"

# If using sequential scan, check indexes
psql $DB_URL -c "\d blockchain_transactions"
```

### Forecast Not Generating

```bash
# Verify sufficient historical data
curl http://localhost:3000/api/blockchain/metrics/volume/24h | jq '. | length'
# Should have at least 2 data points

# Check forecast service logs
docker logs app-container 2>&1 | grep -i forecast
```

## Final Sign-Off

- [ ] Code review completed
- [ ] Tests passing
- [ ] Documentation approved
- [ ] Performance acceptable
- [ ] Security reviewed
- [ ] Team sign-off obtained
- [ ] Ready for production

---

**Last Updated**: 2024
**Version**: 1.0.0
**Status**: Ready for Integration
