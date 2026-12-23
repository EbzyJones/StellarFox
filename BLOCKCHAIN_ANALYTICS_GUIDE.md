# Blockchain Analytics System - Complete Implementation Guide

## Overview

The Blockchain Analytics System provides comprehensive, real-time monitoring and historical analysis of blockchain network metrics, transaction data, user activity, and market insights. The system includes:

- **Real-time Transaction Tracking**: Capture and index all blockchain transactions
- **Network Metrics Monitoring**: Track network health, capacity, and performance
- **Gas Price Analysis**: Monitor gas usage trends and pricing
- **User Metrics**: Track active addresses, whale accounts, and user behavior
- **Market Metrics**: Monitor trading volume, transaction patterns, and DApp activity
- **Forecasting Engine**: Predict future trends using exponential smoothing and linear regression
- **Anomaly Detection**: Identify unusual patterns in network behavior
- **Real-time Dashboards**: Visualize all metrics in interactive charts

## Architecture

### Data Flow

```
Blockchain RPC Node
       ↓
Indexer Service
       ↓
Analytics Service
       ↓
PostgreSQL Database
       ↓
API Routes → Frontend Dashboard
```

### Database Schema

#### blockchainTransactions
Stores all on-chain transactions with full details.

```sql
CREATE TABLE blockchain_transactions (
  id BIGSERIAL PRIMARY KEY,
  tx_hash TEXT UNIQUE NOT NULL,
  from_address TEXT NOT NULL,
  to_address TEXT NOT NULL,
  value TEXT NOT NULL,
  gas_used INTEGER,
  gas_price TEXT,
  block_number INTEGER NOT NULL,
  block_timestamp TIMESTAMP WITH TIME ZONE NOT NULL,
  status TEXT NOT NULL, -- 'success', 'failed', 'pending'
  contract_address TEXT,
  method_id TEXT,
  transaction_type TEXT NOT NULL,
  error_message TEXT,
  indexed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX ON blockchain_transactions(tx_hash);
CREATE INDEX ON blockchain_transactions(from_address);
CREATE INDEX ON blockchain_transactions(to_address);
CREATE INDEX ON blockchain_transactions(block_timestamp);
CREATE INDEX ON blockchain_transactions(status);
```

#### blockchainNetworkMetrics
Periodic snapshots of network state.

```sql
CREATE TABLE blockchain_network_metrics (
  id BIGSERIAL PRIMARY KEY,
  block_number INTEGER NOT NULL,
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  chain_id INTEGER NOT NULL,
  active_addresses INTEGER,
  total_transactions INTEGER,
  transactions_per_second NUMERIC,
  average_gas_price TEXT,
  median_gas_price TEXT,
  network_capacity INTEGER,
  network_utilization NUMERIC,
  avg_block_time NUMERIC
);

CREATE INDEX ON blockchain_network_metrics(timestamp);
CREATE INDEX ON blockchain_network_metrics(block_number);
```

#### blockchainGasMetrics
Gas price and usage statistics.

```sql
CREATE TABLE blockchain_gas_metrics (
  id BIGSERIAL PRIMARY KEY,
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  average_gas TEXT,
  median_gas TEXT,
  max_gas TEXT,
  min_gas TEXT,
  standard_deviation TEXT,
  gas_limit TEXT,
  gas_used TEXT,
  safe_low_gas_price TEXT,
  standard_gas_price TEXT,
  fast_gas_price TEXT,
  instant_gas_price TEXT
);

CREATE INDEX ON blockchain_gas_metrics(timestamp);
```

#### blockchainUserMetrics
User and address activity metrics.

```sql
CREATE TABLE blockchain_user_metrics (
  id BIGSERIAL PRIMARY KEY,
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  new_addresses INTEGER,
  active_addresses INTEGER,
  unique_addresses_last_day INTEGER,
  unique_addresses_last_week INTEGER,
  unique_addresses_last_month INTEGER,
  whale_count INTEGER,
  whale_total_balance TEXT,
  large_holder_count INTEGER,
  contract_creators INTEGER,
  contract_interactions INTEGER
);

CREATE INDEX ON blockchain_user_metrics(timestamp);
```

#### blockchainMarketMetrics
Market trading and transaction metrics.

```sql
CREATE TABLE blockchain_market_metrics (
  id BIGSERIAL PRIMARY KEY,
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  total_volume_24h TEXT,
  total_volume_all_time TEXT,
  average_transaction_value TEXT,
  largest_transaction TEXT,
  transaction_count_24h INTEGER,
  transaction_count_7d INTEGER,
  transaction_count_30d INTEGER,
  failure_rate_24h NUMERIC,
  top_dapp TEXT,
  top_dapp_volume TEXT
);

CREATE INDEX ON blockchain_market_metrics(timestamp);
```

## API Endpoints

### Transaction Recording

#### POST /api/blockchain/transactions
Record a single blockchain transaction.

```bash
curl -X POST http://localhost:3000/api/blockchain/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "txHash": "0xabc123...",
    "from": "0x1234...",
    "to": "0x5678...",
    "value": "1000000000000000000",
    "gasUsed": 21000,
    "gasPrice": "50000000000",
    "nonce": 1,
    "blockNumber": 12345678,
    "blockTimestamp": "2024-01-01T00:00:00Z",
    "status": "success",
    "transactionType": "transfer"
  }'
```

#### POST /api/blockchain/transactions/batch
Record multiple transactions at once (recommended for performance).

```bash
curl -X POST http://localhost:3000/api/blockchain/transactions/batch \
  -H "Content-Type: application/json" \
  -d '{
    "transactions": [
      { "txHash": "0xabc...", ... },
      { "txHash": "0xdef...", ... }
    ]
  }'
```

### Metrics Recording

#### POST /api/blockchain/metrics/network
Record network metrics snapshot.

```bash
curl -X POST http://localhost:3000/api/blockchain/metrics/network \
  -H "Content-Type: application/json" \
  -d '{
    "blockNumber": 12345678,
    "timestamp": "2024-01-01T00:00:00Z",
    "chainId": 1,
    "activeAddresses": 500000,
    "totalTransactions": 50000000,
    "transactionsPerSecond": 15.5,
    "averageGasPrice": "50000000000",
    "medianGasPrice": "45000000000",
    "networkCapacity": 85,
    "networkUtilization": 0.85,
    "avgBlockTime": 12.5
  }'
```

#### POST /api/blockchain/metrics/gas
Record gas metrics snapshot.

```bash
curl -X POST http://localhost:3000/api/blockchain/metrics/gas \
  -H "Content-Type: application/json" \
  -d '{
    "timestamp": "2024-01-01T00:00:00Z",
    "averageGas": "21000",
    "medianGas": "21000",
    "maxGas": "30000000",
    "minGas": "1000",
    "standardDeviation": "5000",
    "gasLimit": "30000000",
    "gasUsed": "15000000",
    "safeLowGasPrice": "30000000000",
    "standardGasPrice": "50000000000",
    "fastGasPrice": "75000000000",
    "instantGasPrice": "100000000000"
  }'
```

#### POST /api/blockchain/metrics/users
Record user metrics snapshot.

```bash
curl -X POST http://localhost:3000/api/blockchain/metrics/users \
  -H "Content-Type: application/json" \
  -d '{
    "timestamp": "2024-01-01T00:00:00Z",
    "newAddresses": 5000,
    "activeAddresses": 500000,
    "uniqueAddressesLastDay": 100000,
    "uniqueAddressesLastWeek": 350000,
    "uniqueAddressesLastMonth": 450000,
    "whale_count": 100,
    "whale_total_balance": "1000000000000000000000000",
    "large_holder_count": 1000,
    "contract_creators": 50,
    "contract_interactions": 25000
  }'
```

#### POST /api/blockchain/metrics/market
Record market metrics snapshot.

```bash
curl -X POST http://localhost:3000/api/blockchain/metrics/market \
  -H "Content-Type: application/json" \
  -d '{
    "timestamp": "2024-01-01T00:00:00Z",
    "totalVolume24h": "50000000000000000000000",
    "totalVolumeAllTime": "500000000000000000000000",
    "averageTransactionValue": "1000000000000000000",
    "largestTransaction": "1000000000000000000000",
    "transactionCount24h": 50000,
    "transactionCount7d": 350000,
    "transactionCount30d": 1500000,
    "failureRate24h": 0.01,
    "topDapp": "UniswapV3",
    "topDappVolume": "10000000000000000000000"
  }'
```

### Querying Data

#### GET /api/blockchain/transactions
Get transactions by date range.

```bash
curl "http://localhost:3000/api/blockchain/transactions?startDate=2024-01-01&endDate=2024-01-02&limit=100&offset=0"
```

#### GET /api/blockchain/transactions/address/:address
Get transactions for a specific address.

```bash
curl "http://localhost:3000/api/blockchain/transactions/address/0x1234...?limit=100&offset=0"
```

#### GET /api/blockchain/metrics/network/latest
Get latest network metrics.

```bash
curl "http://localhost:3000/api/blockchain/metrics/network/latest?limit=24"
```

#### GET /api/blockchain/metrics/gas/latest
Get latest gas metrics.

```bash
curl "http://localhost:3000/api/blockchain/metrics/gas/latest?limit=24"
```

#### GET /api/blockchain/metrics/users/latest
Get latest user metrics.

```bash
curl "http://localhost:3000/api/blockchain/metrics/users/latest?limit=24"
```

#### GET /api/blockchain/metrics/market/latest
Get latest market metrics.

```bash
curl "http://localhost:3000/api/blockchain/metrics/market/latest?limit=24"
```

#### GET /api/blockchain/metrics/volume/24h
Get transaction volume for the last 24 hours (hourly breakdown).

```bash
curl "http://localhost:3000/api/blockchain/metrics/volume/24h"
```

#### GET /api/blockchain/metrics/status
Get transaction status breakdown.

```bash
curl "http://localhost:3000/api/blockchain/metrics/status?startDate=2024-01-01&endDate=2024-01-02"
```

#### GET /api/blockchain/metrics/top-addresses
Get top addresses by transaction count.

```bash
curl "http://localhost:3000/api/blockchain/metrics/top-addresses?limit=10&days=7"
```

#### GET /api/blockchain/metrics/gas-trends
Get gas usage trends over time.

```bash
curl "http://localhost:3000/api/blockchain/metrics/gas-trends?days=7"
```

#### GET /api/blockchain/health
Get current network health metrics.

```bash
curl "http://localhost:3000/api/blockchain/health"
```

### Forecasting

#### POST /api/forecast/transactions
Forecast transaction volume.

```bash
curl -X POST http://localhost:3000/api/forecast/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "historicalData": [
      { "timestamp": "2024-01-01T00:00:00Z", "value": 100 },
      { "timestamp": "2024-01-01T01:00:00Z", "value": 120 },
      ...
    ],
    "periods": 24
  }'
```

#### POST /api/forecast/gas-prices
Forecast gas prices.

```bash
curl -X POST http://localhost:3000/api/forecast/gas-prices \
  -H "Content-Type: application/json" \
  -d '{
    "historicalData": [...],
    "periods": 24
  }'
```

#### POST /api/forecast/network-capacity
Forecast network capacity utilization.

```bash
curl -X POST http://localhost:3000/api/forecast/network-capacity \
  -H "Content-Type: application/json" \
  -d '{
    "historicalData": [...],
    "periods": 24
  }'
```

#### POST /api/forecast/trends/analyze
Analyze trends in historical data.

```bash
curl -X POST http://localhost:3000/api/forecast/trends/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "historicalData": [...]
  }'

# Returns:
# {
#   "trend": "increasing|decreasing|stable",
#   "trendStrength": 0.5,
#   "slope": 10.5,
#   "r2": 0.95,
#   "volatility": 0.15
# }
```

#### POST /api/forecast/anomalies/detect
Detect anomalies in time series data.

```bash
curl -X POST http://localhost:3000/api/forecast/anomalies/detect \
  -H "Content-Type: application/json" \
  -d '{
    "historicalData": [...],
    "threshold": 2.5
  }'
```

#### POST /api/forecast/peak-traffic
Predict peak traffic times.

```bash
curl -X POST http://localhost:3000/api/forecast/peak-traffic \
  -H "Content-Type: application/json" \
  -d '{
    "historicalData": [...],
    "windowSize": 24
  }'
```

## Forecasting Algorithms

### Exponential Smoothing
Used for transaction volume and network capacity forecasting.

**Formula**: `S_t = α * X_t + (1 - α) * S_{t-1}`

- **Alpha (α)**: Smoothing factor (default: 0.3)
- **Lower α**: More weight on historical data (smoother)
- **Higher α**: More weight on recent data (more responsive)

### Linear Regression (Trend Analysis)
Used for gas price forecasting.

**Formula**: `y = mx + b`

Where:
- `m` = slope (trend direction)
- `b` = intercept
- `R²` = model fit quality (0-1)

### Confidence Intervals
95% confidence interval using z-score of 1.96.

**Formula**: `CI = forecast ± (z * σ / mean) * forecast`

Where:
- `σ` = standard deviation
- `z` = z-score (1.96 for 95% confidence)
- `mean` = historical mean value

### Anomaly Detection
Z-score based detection with configurable threshold.

**Formula**: `z = (x - mean) / stddev`

**Default threshold**: 2.5 standard deviations (99.4% confidence)

## Integration Guide

### 1. Set Up Indexer Service

Create a service to continuously index blockchain data:

```typescript
import { blockchainAnalyticsService } from './services/blockchainAnalytics.service';

async function indexBlockchain() {
  // Get latest block number
  const blockNumber = await rpcClient.getBlockNumber();
  
  // Get all transactions in the block
  const block = await rpcClient.getBlock(blockNumber);
  
  // Record transactions
  for (const txHash of block.transactions) {
    const tx = await rpcClient.getTransaction(txHash);
    const receipt = await rpcClient.getTransactionReceipt(txHash);
    
    await blockchainAnalyticsService.recordTransaction({
      txHash: tx.hash,
      from: tx.from,
      to: tx.to,
      value: tx.value.toString(),
      gasUsed: receipt.gasUsed,
      gasPrice: tx.gasPrice.toString(),
      nonce: tx.nonce,
      blockNumber: tx.blockNumber,
      blockTimestamp: new Date(block.timestamp * 1000),
      status: receipt.status === 1 ? 'success' : 'failed',
      transactionType: tx.to ? 'transfer' : 'contract_creation',
    });
  }
}

// Run every 12 seconds (average block time)
setInterval(indexBlockchain, 12000);
```

### 2. Set Up Metrics Collection

Create a cron job to collect network metrics:

```typescript
import { blockchainAnalyticsService } from './services/blockchainAnalytics.service';

async function collectMetrics() {
  const blockNumber = await rpcClient.getBlockNumber();
  const block = await rpcClient.getBlock(blockNumber);
  
  // Calculate metrics
  const metrics = await calculateNetworkMetrics(blockNumber);
  
  await blockchainAnalyticsService.recordNetworkMetrics({
    blockNumber,
    timestamp: new Date(),
    chainId: 1,
    activeAddresses: metrics.activeAddresses,
    totalTransactions: metrics.totalTransactions,
    transactionsPerSecond: metrics.tps,
    averageGasPrice: metrics.avgGasPrice,
    medianGasPrice: metrics.medianGasPrice,
    networkCapacity: metrics.capacity,
    networkUtilization: metrics.utilization,
    avgBlockTime: metrics.avgBlockTime,
  });
}

// Run every 5 minutes
setInterval(collectMetrics, 300000);
```

### 3. Set Up Forecasting Cron

```typescript
import ForecastingService from './services/forecasting.service';
import { db } from './db';
import { blockchainMarketMetrics } from './db/schema';

async function generateForecasts() {
  // Get last 7 days of transaction volume data
  const volumeData = await db
    .select()
    .from(blockchainMarketMetrics)
    .where(gte(blockchainMarketMetrics.timestamp, 
      new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)))
    .orderBy(blockchainMarketMetrics.timestamp);
  
  // Convert to time series
  const timeSeries = volumeData.map(d => ({
    timestamp: d.timestamp,
    value: parseFloat(d.transaction_count_24h),
  }));
  
  // Generate forecast
  const forecast = ForecastingService.forecastTransactionVolume(timeSeries, 24);
  
  // Store or broadcast forecast
  console.log('24h Transaction Volume Forecast:', forecast);
}

// Run every hour
setInterval(generateForecasts, 3600000);
```

## Performance Optimization

### Database Indexing

Ensure these indexes exist for optimal query performance:

```sql
-- Transaction queries
CREATE INDEX ON blockchain_transactions(block_timestamp DESC);
CREATE INDEX ON blockchain_transactions(from_address);
CREATE INDEX ON blockchain_transactions(to_address);
CREATE INDEX ON blockchain_transactions((block_timestamp, status));

-- Metrics queries
CREATE INDEX ON blockchain_network_metrics(timestamp DESC);
CREATE INDEX ON blockchain_gas_metrics(timestamp DESC);
CREATE INDEX ON blockchain_user_metrics(timestamp DESC);
CREATE INDEX ON blockchain_market_metrics(timestamp DESC);

-- Composite indexes for common queries
CREATE INDEX ON blockchain_transactions(block_timestamp DESC, status);
```

### Batch Operations

Always use batch operations for recording multiple transactions:

```typescript
// Good: Batch insert
await blockchainAnalyticsService.recordTransactionsBatch(transactions);

// Avoid: Multiple inserts in a loop
for (const tx of transactions) {
  await blockchainAnalyticsService.recordTransaction(tx);
}
```

### Time-Series Data Retention

Implement data retention policies to manage storage:

```sql
-- Delete transactions older than 1 year
DELETE FROM blockchain_transactions 
WHERE block_timestamp < NOW() - INTERVAL '1 year';

-- Archive old metrics to cold storage
INSERT INTO blockchain_metrics_archive
SELECT * FROM blockchain_network_metrics
WHERE timestamp < NOW() - INTERVAL '3 months';

DELETE FROM blockchain_network_metrics
WHERE timestamp < NOW() - INTERVAL '3 months';
```

### Caching Layer

Use Redis to cache frequently accessed metrics:

```typescript
import { redis } from './config/redis';

async function getLatestNetworkMetrics() {
  const cacheKey = 'blockchain:network:metrics:latest';
  
  // Try cache first
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached);
  
  // Query database
  const metrics = await blockchainAnalyticsService.getLatestNetworkMetrics(1);
  
  // Cache for 1 minute
  await redis.setex(cacheKey, 60, JSON.stringify(metrics));
  
  return metrics;
}
```

## Monitoring & Alerting

### Key Metrics to Monitor

1. **Network Health**
   - Transactions per second
   - Average block time
   - Network utilization

2. **Gas Metrics**
   - Gas price trends
   - Gas usage patterns
   - Peak hours

3. **User Activity**
   - New address creation
   - Active addresses
   - Whale activity

4. **Market Metrics**
   - Trading volume
   - Transaction count
   - Failure rate

### Alert Thresholds

```typescript
const ALERT_THRESHOLDS = {
  networkUtilization: {
    warning: 80,
    critical: 95,
  },
  gasPrice: {
    warning: 1000, // Gwei
    critical: 2000,
  },
  failureRate: {
    warning: 0.05, // 5%
    critical: 0.10, // 10%
  },
  tps: {
    warning: 5, // Transactions per second
    critical: 1,
  },
};
```

## Frontend Integration

### Using the Dashboard Component

```typescript
import BlockchainAnalyticsDashboard from '@/components/BlockchainAnalyticsDashboard';

export default function AnalyticsPage() {
  return (
    <div className="container mx-auto p-4">
      <BlockchainAnalyticsDashboard />
    </div>
  );
}
```

### Custom Charts

```typescript
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';

export function GasPriceChart({ data }) {
  return (
    <LineChart width={600} height={300} data={data}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="timestamp" />
      <YAxis />
      <Tooltip />
      <Line type="monotone" dataKey="value" stroke="#8884d8" />
    </LineChart>
  );
}
```

## Troubleshooting

### No data appearing in dashboard

1. **Check data is being indexed**
   ```bash
   curl http://localhost:3000/api/blockchain/transactions?startDate=2024-01-01&endDate=2024-01-02
   ```

2. **Verify database connection**
   ```bash
   curl http://localhost:3000/health
   ```

3. **Check indexer service logs**
   ```bash
   docker logs blockchain-indexer
   ```

### High latency on queries

1. **Check missing indexes**
   ```sql
   EXPLAIN ANALYZE SELECT * FROM blockchain_transactions WHERE block_timestamp > NOW() - INTERVAL '1 day';
   ```

2. **Analyze query performance**
   ```sql
   SELECT schemaname, tablename, indexname FROM pg_indexes 
   WHERE tablename LIKE 'blockchain%';
   ```

3. **Consider archiving old data**

### Forecast accuracy issues

1. **Ensure sufficient historical data**
   - Minimum 24 data points recommended
   - 7+ days preferred for trend analysis

2. **Check data quality**
   - Remove outliers
   - Verify timestamps are correct

3. **Adjust alpha parameter**
   - Lower alpha (0.1-0.3) for smoother forecasts
   - Higher alpha (0.5-0.9) for responsive forecasts

## Contributing

When extending the analytics system:

1. Add new metrics tables to the schema
2. Create corresponding service methods
3. Add API routes with validation
4. Update frontend components
5. Document new features
6. Add tests

## License

MIT
