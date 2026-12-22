import React, { useState, useEffect } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

interface DashboardMetrics {
  currentBlockNumber: number;
  activeAddresses: number;
  transactionsPerSecond: number;
  networkUtilization: number;
  avgBlockTime: number;
  transactions24h: number;
  averageGasPrice: string;
  medianGasPrice: string;
}

interface TimeSeriesData {
  timestamp: string;
  value: number;
}

interface ForecastData {
  timestamp: string;
  prediction: number;
  lowerBound: number;
  upperBound: number;
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82CA9D'];

export const BlockchainAnalyticsDashboard: React.FC = () => {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [volumeData, setVolumeData] = useState<TimeSeriesData[]>([]);
  const [gasData, setGasData] = useState<TimeSeriesData[]>([]);
  const [forecastData, setForecastData] = useState<ForecastData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchDashboardData();
    const interval = setInterval(fetchDashboardData, 60000); // Refresh every minute
    return () => clearInterval(interval);
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);

      // Fetch health metrics
      const healthResponse = await fetch('/api/blockchain/health');
      if (healthResponse.ok) {
        const healthData = await healthResponse.json();
        setMetrics(healthData.data);
      }

      // Fetch 24h volume
      const volumeResponse = await fetch('/api/blockchain/metrics/volume/24h');
      if (volumeResponse.ok) {
        const volumeJson = await volumeResponse.json();
        const formattedVolume = volumeJson.data.map((d: any) => ({
          timestamp: new Date(d.hour).toLocaleTimeString(),
          value: d.count,
        }));
        setVolumeData(formattedVolume);
      }

      // Fetch gas trends
      const gasResponse = await fetch('/api/blockchain/metrics/gas-trends?days=7');
      if (gasResponse.ok) {
        const gasJson = await gasResponse.json();
        const formattedGas = gasJson.data.map((d: any) => ({
          timestamp: d.date,
          value: parseFloat(d.avg_gas_price),
        }));
        setGasData(formattedGas);
      }

      // Fetch forecasts
      if (volumeData.length > 0) {
        const forecastPayload = {
          historicalData: volumeData.map((d) => ({
            timestamp: d.timestamp,
            value: d.value,
          })),
          periods: 24,
        };

        const forecastResponse = await fetch('/api/forecast/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(forecastPayload),
        });

        if (forecastResponse.ok) {
          const forecastJson = await forecastResponse.json();
          setForecastData(forecastJson.data);
        }
      }

      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      console.error('Dashboard fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading && !metrics) {
    return (
      <div className="flex justify-center items-center h-96">
        <div className="text-xl text-gray-600">Loading analytics dashboard...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <p className="text-red-700">Error loading dashboard: {error}</p>
      </div>
    );
  }

  return (
    <div className="w-full bg-white rounded-lg shadow-lg p-6">
      <h1 className="text-3xl font-bold mb-8 text-gray-800">
        Blockchain Analytics Dashboard
      </h1>

      {/* Key Metrics Grid */}
      {metrics && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <MetricCard
            title="Current Block"
            value={metrics.currentBlockNumber.toLocaleString()}
            icon="📦"
          />
          <MetricCard
            title="Active Addresses"
            value={metrics.activeAddresses.toLocaleString()}
            icon="👥"
          />
          <MetricCard
            title="TPS"
            value={metrics.transactionsPerSecond.toFixed(2)}
            icon="⚡"
          />
          <MetricCard
            title="Network Utilization"
            value={`${metrics.networkUtilization.toFixed(1)}%`}
            icon="📊"
          />
          <MetricCard
            title="Avg Block Time"
            value={`${metrics.avgBlockTime.toFixed(2)}s`}
            icon="⏱️"
          />
          <MetricCard
            title="24h Transactions"
            value={metrics.transactions24h.toLocaleString()}
            icon="📈"
          />
          <MetricCard
            title="Avg Gas Price"
            value={formatGasPrice(metrics.averageGasPrice)}
            icon="⛽"
          />
          <MetricCard
            title="Median Gas Price"
            value={formatGasPrice(metrics.medianGasPrice)}
            icon="📍"
          />
        </div>
      )}

      {/* Transaction Volume Chart */}
      <div className="mb-8">
        <h2 className="text-2xl font-semibold mb-4 text-gray-800">
          Transaction Volume (24h)
        </h2>
        {volumeData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={volumeData}>
              <defs>
                <linearGradient id="colorVolume" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8884d8" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="#8884d8" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="timestamp" />
              <YAxis />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="value"
                stroke="#8884d8"
                fillOpacity={1}
                fill="url(#colorVolume)"
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-gray-500">No volume data available</p>
        )}
      </div>

      {/* Gas Trends Chart */}
      <div className="mb-8">
        <h2 className="text-2xl font-semibold mb-4 text-gray-800">
          Gas Price Trends (7 Days)
        </h2>
        {gasData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={gasData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="timestamp" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line
                type="monotone"
                dataKey="value"
                stroke="#ff7300"
                dot={false}
                name="Gas Price"
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-gray-500">No gas data available</p>
        )}
      </div>

      {/* Forecast Chart */}
      <div className="mb-8">
        <h2 className="text-2xl font-semibold mb-4 text-gray-800">
          Transaction Volume Forecast (24h)
        </h2>
        {forecastData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={forecastData}>
              <defs>
                <linearGradient id="colorForecast" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#82ca9d" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="#82ca9d" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="timestamp" />
              <YAxis />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="prediction"
                stroke="#82ca9d"
                fillOpacity={1}
                fill="url(#colorForecast)"
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-gray-500">No forecast data available</p>
        )}
      </div>

      {/* Footer */}
      <div className="mt-8 pt-4 border-t border-gray-200 text-sm text-gray-500">
        Last updated: {new Date().toLocaleString()}
      </div>
    </div>
  );
};

interface MetricCardProps {
  title: string;
  value: string | number;
  icon: string;
}

const MetricCard: React.FC<MetricCardProps> = ({ title, value, icon }) => (
  <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-lg p-4 border border-blue-200">
    <div className="flex items-center justify-between">
      <div>
        <p className="text-gray-600 text-sm font-medium">{title}</p>
        <p className="text-2xl font-bold text-gray-900 mt-1">{value}</p>
      </div>
      <span className="text-3xl">{icon}</span>
    </div>
  </div>
);

function formatGasPrice(price: string): string {
  if (!price) return 'N/A';
  const num = parseFloat(price);
  if (num >= 1e9) return `${(num / 1e9).toFixed(2)} GWei`;
  if (num >= 1e6) return `${(num / 1e6).toFixed(2)} MWei`;
  return `${num.toFixed(2)} Wei`;
}

export default BlockchainAnalyticsDashboard;
