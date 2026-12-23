import { Router, Request, Response } from 'express';
import ForecastingService, { TimeSeriesData } from '../services/forecasting.service';
import pino from 'pino';

const logger = pino();
const router = Router();

/**
 * POST /api/forecast/transactions
 * Forecast transaction volume
 */
router.post('/transactions', async (req: Request, res: Response) => {
  try {
    const { historicalData, periods } = req.body;

    if (!Array.isArray(historicalData) || historicalData.length < 2) {
      return res.status(400).json({
        error: 'historicalData array with at least 2 points is required',
      });
    }

    // Convert to TimeSeriesData format
    const timeSeries: TimeSeriesData[] = historicalData.map((d: any) => ({
      timestamp: new Date(d.timestamp),
      value: parseFloat(d.value),
    }));

    const forecast = ForecastingService.forecastTransactionVolume(
      timeSeries,
      periods || 24,
    );

    res.json({ success: true, data: forecast });
  } catch (error) {
    logger.error(error, 'Error forecasting transactions');
    res.status(500).json({ error: 'Failed to forecast transactions' });
  }
});

/**
 * POST /api/forecast/gas-prices
 * Forecast gas prices
 */
router.post('/gas-prices', async (req: Request, res: Response) => {
  try {
    const { historicalData, periods } = req.body;

    if (!Array.isArray(historicalData) || historicalData.length < 2) {
      return res.status(400).json({
        error: 'historicalData array with at least 2 points is required',
      });
    }

    // Convert to TimeSeriesData format
    const timeSeries: TimeSeriesData[] = historicalData.map((d: any) => ({
      timestamp: new Date(d.timestamp),
      value: parseFloat(d.value),
    }));

    const forecast = ForecastingService.forecastGasPrices(
      timeSeries,
      periods || 24,
    );

    res.json({ success: true, data: forecast });
  } catch (error) {
    logger.error(error, 'Error forecasting gas prices');
    res.status(500).json({ error: 'Failed to forecast gas prices' });
  }
});

/**
 * POST /api/forecast/network-capacity
 * Forecast network capacity utilization
 */
router.post('/network-capacity', async (req: Request, res: Response) => {
  try {
    const { historicalData, periods } = req.body;

    if (!Array.isArray(historicalData) || historicalData.length < 2) {
      return res.status(400).json({
        error: 'historicalData array with at least 2 points is required',
      });
    }

    // Convert to TimeSeriesData format
    const timeSeries: TimeSeriesData[] = historicalData.map((d: any) => ({
      timestamp: new Date(d.timestamp),
      value: parseFloat(d.value),
    }));

    const forecast = ForecastingService.forecastNetworkCapacity(
      timeSeries,
      periods || 24,
    );

    res.json({ success: true, data: forecast });
  } catch (error) {
    logger.error(error, 'Error forecasting network capacity');
    res
      .status(500)
      .json({ error: 'Failed to forecast network capacity' });
  }
});

/**
 * POST /api/forecast/trends/analyze
 * Analyze trends in historical data
 */
router.post('/trends/analyze', async (req: Request, res: Response) => {
  try {
    const { historicalData } = req.body;

    if (!Array.isArray(historicalData) || historicalData.length < 2) {
      return res.status(400).json({
        error: 'historicalData array with at least 2 points is required',
      });
    }

    // Convert to TimeSeriesData format
    const timeSeries: TimeSeriesData[] = historicalData.map((d: any) => ({
      timestamp: new Date(d.timestamp),
      value: parseFloat(d.value),
    }));

    const analysis = ForecastingService.analyzeTrends(timeSeries);

    res.json({ success: true, data: analysis });
  } catch (error) {
    logger.error(error, 'Error analyzing trends');
    res.status(500).json({ error: 'Failed to analyze trends' });
  }
});

/**
 * POST /api/forecast/anomalies/detect
 * Detect anomalies in time series data
 */
router.post('/anomalies/detect', async (req: Request, res: Response) => {
  try {
    const { historicalData, threshold } = req.body;

    if (!Array.isArray(historicalData) || historicalData.length < 2) {
      return res.status(400).json({
        error: 'historicalData array with at least 2 points is required',
      });
    }

    // Convert to TimeSeriesData format
    const timeSeries: TimeSeriesData[] = historicalData.map((d: any) => ({
      timestamp: new Date(d.timestamp),
      value: parseFloat(d.value),
    }));

    const anomalies = ForecastingService.detectAnomalies(
      timeSeries,
      threshold || 2.5,
    );

    res.json({ success: true, data: anomalies });
  } catch (error) {
    logger.error(error, 'Error detecting anomalies');
    res.status(500).json({ error: 'Failed to detect anomalies' });
  }
});

/**
 * POST /api/forecast/peak-traffic
 * Predict peak traffic times
 */
router.post('/peak-traffic', async (req: Request, res: Response) => {
  try {
    const { historicalData, windowSize } = req.body;

    if (!Array.isArray(historicalData) || historicalData.length < 24) {
      return res.status(400).json({
        error: 'historicalData array with at least 24 points is required',
      });
    }

    // Convert to TimeSeriesData format
    const timeSeries: TimeSeriesData[] = historicalData.map((d: any) => ({
      timestamp: new Date(d.timestamp),
      value: parseFloat(d.value),
    }));

    const predictions = ForecastingService.predictPeakTraffic(
      timeSeries,
      windowSize || 24,
    );

    res.json({ success: true, data: predictions });
  } catch (error) {
    logger.error(error, 'Error predicting peak traffic');
    res.status(500).json({ error: 'Failed to predict peak traffic' });
  }
});

export default router;
