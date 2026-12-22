import pino from 'pino';

const logger = pino();

export interface TimeSeriesData {
  timestamp: Date;
  value: number;
}

export interface ForecastResult {
  timestamp: Date;
  prediction: number;
  confidence: number;
  lowerBound: number;
  upperBound: number;
}

/**
 * Simple exponential smoothing implementation
 * Good for forecasting when there's no clear trend or seasonality
 */
class ExponentialSmoothing {
  private alpha: number; // Smoothing factor (0-1)

  constructor(alpha: number = 0.3) {
    this.alpha = Math.max(0, Math.min(1, alpha));
  }

  /**
   * Calculate exponential smoothing
   */
  smooth(data: number[]): number[] {
    if (data.length === 0) return [];
    if (data.length === 1) return [data[0]];

    const smoothed: number[] = [data[0]];

    for (let i = 1; i < data.length; i++) {
      const nextValue = this.alpha * data[i] + (1 - this.alpha) * smoothed[i - 1];
      smoothed.push(nextValue);
    }

    return smoothed;
  }

  /**
   * Forecast next n values
   */
  forecast(data: number[], steps: number): number[] {
    const smoothed = this.smooth(data);
    const forecasted: number[] = [];

    for (let i = 0; i < steps; i++) {
      forecasted.push(smoothed[smoothed.length - 1]);
    }

    return forecasted;
  }
}

/**
 * ARIMA-like simple trend analysis
 * Detects and projects linear trends
 */
class TrendAnalysis {
  /**
   * Calculate linear regression slope and intercept
   */
  static calculateTrend(data: number[]): {
    slope: number;
    intercept: number;
    r2: number;
  } {
    const n = data.length;
    if (n < 2) {
      return { slope: 0, intercept: data[0] || 0, r2: 0 };
    }

    // Calculate means
    const meanX = (n - 1) / 2;
    const meanY = data.reduce((a, b) => a + b, 0) / n;

    // Calculate slope
    let numerator = 0;
    let denominator = 0;

    for (let i = 0; i < n; i++) {
      const devX = i - meanX;
      const devY = data[i] - meanY;
      numerator += devX * devY;
      denominator += devX * devX;
    }

    const slope = denominator !== 0 ? numerator / denominator : 0;
    const intercept = meanY - slope * meanX;

    // Calculate R²
    let ssRes = 0;
    let ssTot = 0;

    for (let i = 0; i < n; i++) {
      const predicted = intercept + slope * i;
      const residual = data[i] - predicted;
      const deviation = data[i] - meanY;
      ssRes += residual * residual;
      ssTot += deviation * deviation;
    }

    const r2 = ssTot !== 0 ? 1 - ssRes / ssTot : 0;

    return { slope, intercept, r2: Math.max(0, r2) };
  }

  /**
   * Forecast using linear trend
   */
  static forecast(data: number[], steps: number): number[] {
    const { slope, intercept } = this.calculateTrend(data);
    const forecasted: number[] = [];

    for (let i = 0; i < steps; i++) {
      const nextIndex = data.length + i;
      forecasted.push(intercept + slope * nextIndex);
    }

    return forecasted;
  }
}

/**
 * Calculate confidence intervals based on historical volatility
 */
class ConfidenceInterval {
  /**
   * Calculate standard deviation
   */
  static calculateStdDev(data: number[]): number {
    if (data.length < 2) return 0;

    const mean = data.reduce((a, b) => a + b, 0) / data.length;
    const squaredDiffs = data.map((d) => (d - mean) ** 2);
    const variance = squaredDiffs.reduce((a, b) => a + b, 0) / (data.length - 1);

    return Math.sqrt(variance);
  }

  /**
   * Calculate coefficient of variation (CV)
   * Useful for relative volatility measurement
   */
  static calculateCV(data: number[]): number {
    const mean = data.reduce((a, b) => a + b, 0) / data.length;
    if (mean === 0) return 0;

    const stdDev = this.calculateStdDev(data);
    return stdDev / Math.abs(mean);
  }

  /**
   * Get confidence bounds for forecasted values
   * Uses 1.96 for 95% confidence interval
   */
  static getConfidenceBounds(
    forecast: number[],
    historicalData: number[],
    confidenceLevel: number = 0.95,
  ): { lower: number[]; upper: number[]; confidence: number } {
    const stdDev = this.calculateStdDev(historicalData);
    const mean = historicalData.reduce((a, b) => a + b, 0) / historicalData.length;

    // Z-score for 95% confidence interval
    const zScore = confidenceLevel === 0.95 ? 1.96 : 1.645;

    // Margin of error as percentage of mean
    const marginPercent = (stdDev / Math.abs(mean)) * zScore * 100;

    const lower = forecast.map((f) => f * (1 - marginPercent / 100));
    const upper = forecast.map((f) => f * (1 + marginPercent / 100));

    return {
      lower,
      upper,
      confidence: confidenceLevel,
    };
  }
}

export class ForecastingService {
  /**
   * Forecast transaction volume using exponential smoothing
   */
  static forecastTransactionVolume(
    historicalData: TimeSeriesData[],
    forecastPeriods: number = 24,
  ): ForecastResult[] {
    if (historicalData.length < 2) {
      logger.warn(
        'Insufficient data for forecasting (minimum 2 points required)',
      );
      return [];
    }

    const values = historicalData.map((d) => d.value);

    // Use exponential smoothing for the forecast
    const smoothing = new ExponentialSmoothing(0.3);
    const forecasted = smoothing.forecast(values, forecastPeriods);

    // Calculate confidence intervals
    const bounds = ConfidenceInterval.getConfidenceBounds(
      forecasted,
      values,
      0.95,
    );

    // Generate timestamps
    const lastTimestamp = historicalData[historicalData.length - 1].timestamp;
    const intervalMs = historicalData.length > 1
      ? (historicalData[historicalData.length - 1].timestamp.getTime() -
          historicalData[historicalData.length - 2].timestamp.getTime())
      : 3600000; // default 1 hour

    const results: ForecastResult[] = [];
    for (let i = 0; i < forecasted.length; i++) {
      const nextTimestamp = new Date(
        lastTimestamp.getTime() + (i + 1) * intervalMs,
      );
      results.push({
        timestamp: nextTimestamp,
        prediction: forecasted[i],
        confidence: bounds.confidence,
        lowerBound: bounds.lower[i],
        upperBound: bounds.upper[i],
      });
    }

    return results;
  }

  /**
   * Forecast gas prices using trend analysis
   */
  static forecastGasPrices(
    historicalData: TimeSeriesData[],
    forecastPeriods: number = 24,
  ): ForecastResult[] {
    if (historicalData.length < 2) {
      logger.warn('Insufficient data for gas price forecasting');
      return [];
    }

    const values = historicalData.map((d) => d.value);

    // Use trend analysis for gas prices (they tend to have trends)
    const forecasted = TrendAnalysis.forecast(values, forecastPeriods);

    // Ensure non-negative values for gas prices
    const positiveForecasted = forecasted.map((f) => Math.max(0, f));

    // Calculate confidence intervals
    const bounds = ConfidenceInterval.getConfidenceBounds(
      positiveForecasted,
      values,
      0.95,
    );

    // Generate timestamps
    const lastTimestamp = historicalData[historicalData.length - 1].timestamp;
    const intervalMs = historicalData.length > 1
      ? (historicalData[historicalData.length - 1].timestamp.getTime() -
          historicalData[historicalData.length - 2].timestamp.getTime())
      : 3600000;

    const results: ForecastResult[] = [];
    for (let i = 0; i < positiveForecasted.length; i++) {
      const nextTimestamp = new Date(
        lastTimestamp.getTime() + (i + 1) * intervalMs,
      );
      results.push({
        timestamp: nextTimestamp,
        prediction: positiveForecasted[i],
        confidence: bounds.confidence,
        lowerBound: Math.max(0, bounds.lower[i]),
        upperBound: bounds.upper[i],
      });
    }

    return results;
  }

  /**
   * Analyze trends in historical data
   */
  static analyzeTrends(historicalData: TimeSeriesData[]): {
    trend: 'increasing' | 'decreasing' | 'stable';
    trendStrength: number;
    slope: number;
    r2: number;
    volatility: number;
  } {
    if (historicalData.length < 2) {
      return {
        trend: 'stable',
        trendStrength: 0,
        slope: 0,
        r2: 0,
        volatility: 0,
      };
    }

    const values = historicalData.map((d) => d.value);
    const { slope, r2 } = TrendAnalysis.calculateTrend(values);

    // Calculate volatility
    const volatility = ConfidenceInterval.calculateCV(values);

    // Determine trend direction
    const trend = slope > 0 ? 'increasing' : slope < 0 ? 'decreasing' : 'stable';

    return {
      trend,
      trendStrength: Math.abs(slope),
      slope,
      r2,
      volatility,
    };
  }

  /**
   * Calculate anomalies in time series data
   */
  static detectAnomalies(
    historicalData: TimeSeriesData[],
    threshold: number = 2.5, // Standard deviations
  ): { timestamp: Date; value: number; zscore: number; isAnomaly: boolean }[] {
    if (historicalData.length < 2) {
      return [];
    }

    const values = historicalData.map((d) => d.value);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const stdDev = ConfidenceInterval.calculateStdDev(values);

    return historicalData.map((data, index) => {
      const zscore = stdDev !== 0 ? (data.value - mean) / stdDev : 0;
      const isAnomaly = Math.abs(zscore) > threshold;

      return {
        timestamp: data.timestamp,
        value: data.value,
        zscore,
        isAnomaly,
      };
    });
  }

  /**
   * Forecast network capacity utilization
   */
  static forecastNetworkCapacity(
    historicalData: TimeSeriesData[],
    forecastPeriods: number = 24,
  ): ForecastResult[] {
    if (historicalData.length < 2) {
      return [];
    }

    const values = historicalData
      .map((d) => Math.min(100, Math.max(0, d.value))) // Normalize to 0-100
      .slice(-100); // Use last 100 data points for stability

    // Use exponential smoothing with higher alpha for responsiveness
    const smoothing = new ExponentialSmoothing(0.4);
    const forecasted = smoothing.forecast(values, forecastPeriods);

    // Clamp to realistic bounds (0-100)
    const clampedForecasted = forecasted.map((f) => Math.min(100, Math.max(0, f)));

    // Calculate confidence intervals
    const bounds = ConfidenceInterval.getConfidenceBounds(
      clampedForecasted,
      values,
      0.95,
    );

    // Generate timestamps
    const lastTimestamp = historicalData[historicalData.length - 1].timestamp;
    const intervalMs = 3600000; // Assume hourly data

    const results: ForecastResult[] = [];
    for (let i = 0; i < clampedForecasted.length; i++) {
      const nextTimestamp = new Date(lastTimestamp.getTime() + (i + 1) * intervalMs);
      results.push({
        timestamp: nextTimestamp,
        prediction: clampedForecasted[i],
        confidence: bounds.confidence,
        lowerBound: Math.max(0, bounds.lower[i]),
        upperBound: Math.min(100, bounds.upper[i]),
      });
    }

    return results;
  }

  /**
   * Predict peak traffic times
   */
  static predictPeakTraffic(
    historicalData: TimeSeriesData[],
    windowSize: number = 24, // hours
  ): { timestamp: Date; peakValue: number; expectedDecrease: number }[] {
    if (historicalData.length < windowSize) {
      return [];
    }

    // Group by hour of day
    const hourlyPatterns: Map<number, number[]> = new Map();

    for (const data of historicalData) {
      const hour = data.timestamp.getHours();
      if (!hourlyPatterns.has(hour)) {
        hourlyPatterns.set(hour, []);
      }
      hourlyPatterns.get(hour)!.push(data.value);
    }

    // Calculate average for each hour
    const predictions: { timestamp: Date; peakValue: number; expectedDecrease: number }[] = [];

    for (const [hour, values] of hourlyPatterns) {
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const stdDev = ConfidenceInterval.calculateStdDev(values);

      // Next occurrence of this hour
      const now = new Date();
      let nextOccurrence = new Date(now);
      nextOccurrence.setHours(hour, 0, 0, 0);

      if (nextOccurrence <= now) {
        nextOccurrence.setDate(nextOccurrence.getDate() + 1);
      }

      predictions.push({
        timestamp: nextOccurrence,
        peakValue: mean + stdDev,
        expectedDecrease: stdDev,
      });
    }

    return predictions.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  }
}

export default ForecastingService;
