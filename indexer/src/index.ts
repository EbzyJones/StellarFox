import app from './server';
import { pollEvents } from './poller';
import { initWebSocketServer } from './ws';
import { initObservability, shutdownObservability } from './observability';

const PORT = process.env.PORT || 3001;

// Initialize distributed tracing, metrics, and logging before serving traffic
// so that trace context propagation and telemetry flush loops are active for
// every request handled by the indexer.
const observability = initObservability({
  serviceName: process.env.SERVICE_NAME || 'indexer',
  environment: process.env.NODE_ENV || 'development',
  version: process.env.SERVICE_VERSION || '0.0.0',
});

const httpServer = app.listen(PORT, () => {
  console.log(`Indexer REST API running on port ${PORT}`);
  // Start polling Horizon in the background
  pollEvents();
});

initWebSocketServer(httpServer);
console.log(`Indexer WebSocket stream available at ws://localhost:${PORT}/ws`);

// Graceful shutdown: stop accepting new work, then flush buffered traces,
// metrics, and logs so no telemetry is lost on process exit.
let shuttingDown = false;

async function gracefulShutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down indexer...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  } catch (err) {
    console.error('Error closing HTTP server:', err);
  }

  try {
    await observability.shutdown();
    await shutdownObservability();
  } catch (err) {
    console.error('Error flushing telemetry on shutdown:', err);
  }

  clearTimeout(forceExitTimer);
  process.exit(0);
}

process.on('SIGTERM', () => {
  void gracefulShutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void gracefulShutdown('SIGINT');
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  void gracefulShutdown('uncaughtException');
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
  void gracefulShutdown('unhandledRejection');
});