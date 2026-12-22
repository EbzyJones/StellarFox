/**
 * API Documentation Routes
 * Serves dynamic documentation for endpoints, examples, webhooks, and WebSockets
 */

import { Router, Request, Response } from 'express';
import path from 'path';
import { generateAPIDocumentation, generateDocumentationReport } from '../utils/docScanner';
import { generateAllExamples, generateExample } from '../utils/codeExampleGenerator';
import {
  generateWebhookAndWebSocketDocs,
  WEBHOOK_EVENTS,
  WEBSOCKET_SUBSCRIPTIONS,
} from '../utils/webhookDocGenerator';
import { logger } from '../utils/logger';

const router = Router();

/**
 * Cache documentation for 5 minutes
 */
let cachedDocs: any = null;
let cachedAt = 0;
const CACHE_DURATION_MS = 5 * 60 * 1000;

function getCachedDocs(srcDir: string) {
  const now = Date.now();
  if (cachedDocs && now - cachedAt < CACHE_DURATION_MS) {
    return cachedDocs;
  }

  cachedDocs = generateAPIDocumentation(srcDir);
  cachedAt = now;
  return cachedDocs;
}

/**
 * GET /api/docs/coverage
 * Returns documentation coverage statistics
 */
router.get('/coverage', (req: Request, res: Response) => {
  try {
    const srcDir = path.join(__dirname, '..');
    const docs = getCachedDocs(srcDir);
    const { coverage } = docs;

    res.json({
      success: true,
      coverage: {
        total: coverage.total,
        documented: coverage.documented,
        percentage: coverage.percentage,
        status:
          coverage.percentage >= 95
            ? 'excellent'
            : coverage.percentage >= 80
              ? 'good'
              : 'needs-improvement',
      },
      message: `Documentation coverage is ${coverage.percentage}%`,
    });
  } catch (err) {
    logger.error(err, 'Failed to generate coverage report');
    res.status(500).json({
      success: false,
      message: 'Failed to generate coverage report',
    });
  }
});

/**
 * GET /api/docs/report
 * Returns full documentation report
 */
router.get('/report', (req: Request, res: Response) => {
  try {
    const srcDir = path.join(__dirname, '..');
    const docs = getCachedDocs(srcDir);
    const report = generateDocumentationReport(docs);

    if (req.query.format === 'json') {
      res.json({
        success: true,
        coverage: docs.coverage,
        routes: docs.routes,
        webhooks: docs.webhooks,
      });
    } else {
      res.type('text/markdown');
      res.send(report);
    }
  } catch (err) {
    logger.error(err, 'Failed to generate report');
    res.status(500).json({
      success: false,
      message: 'Failed to generate report',
    });
  }
});

/**
 * GET /api/docs/routes
 * Returns all documented routes with metadata
 */
router.get('/routes', (req: Request, res: Response) => {
  try {
    const srcDir = path.join(__dirname, '..');
    const docs = getCachedDocs(srcDir);

    const filter = {
      tag: req.query.tag as string | undefined,
      method: (req.query.method as string | undefined)?.toUpperCase(),
    };

    let routes = docs.routes;

    if (filter.tag) {
      routes = routes.filter((r: any) => r.tags?.includes(filter.tag));
    }

    if (filter.method) {
      routes = routes.filter((r: any) => r.method === filter.method);
    }

    res.json({
      success: true,
      count: routes.length,
      routes,
    });
  } catch (err) {
    logger.error(err, 'Failed to retrieve routes');
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve routes',
    });
  }
});

/**
 * GET /api/docs/routes/:method/:pathPattern
 * Returns documentation for a specific endpoint with code examples
 */
router.get('/routes/:method/:pathPattern', (req: Request, res: Response) => {
  try {
    const srcDir = path.join(__dirname, '..');
    const docs = getCachedDocs(srcDir);
    const method = req.params.method.toUpperCase();
    const pathPattern = `/${req.params.pathPattern}`;

    // Find matching route (handle wildcard patterns)
    const route = docs.routes.find(
      (r: any) =>
        r.method === method &&
        (r.path === pathPattern || r.path.startsWith(pathPattern.replace(/:\w+/, ':'))),
    );

    if (!route) {
      return res.status(404).json({
        success: false,
        message: `Route not found: ${method} ${pathPattern}`,
      });
    }

    // Generate code examples
    const examples = generateAllExamples(route);

    res.json({
      success: true,
      route: {
        ...route,
        examples,
      },
    });
  } catch (err) {
    logger.error(err, 'Failed to retrieve route documentation');
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve route documentation',
    });
  }
});

/**
 * GET /api/docs/examples/:method/:pathPattern
 * Returns code examples for a specific endpoint
 */
router.get('/examples/:method/:pathPattern', (req: Request, res: Response) => {
  try {
    const srcDir = path.join(__dirname, '..');
    const docs = getCachedDocs(srcDir);
    const method = req.params.method.toUpperCase();
    const pathPattern = `/${req.params.pathPattern}`;
    const language = (req.query.language as string) || 'all';

    const route = docs.routes.find(
      (r: any) =>
        r.method === method &&
        (r.path === pathPattern || r.path.startsWith(pathPattern.replace(/:\w+/, ':'))),
    );

    if (!route) {
      return res.status(404).json({
        success: false,
        message: `Route not found: ${method} ${pathPattern}`,
      });
    }

    if (language === 'all') {
      res.json({
        success: true,
        examples: generateAllExamples(route),
      });
    } else {
      const example = generateExample(route, language);
      if (!example) {
        return res.status(400).json({
          success: false,
          message: `Unsupported language: ${language}`,
          supported: ['curl', 'javascript', 'python', 'go', 'php', 'csharp'],
        });
      }
      res.json({
        success: true,
        example,
      });
    }
  } catch (err) {
    logger.error(err, 'Failed to generate examples');
    res.status(500).json({
      success: false,
      message: 'Failed to generate examples',
    });
  }
});

/**
 * GET /api/docs/webhooks
 * Returns webhook documentation
 */
router.get('/webhooks', (req: Request, res: Response) => {
  try {
    const { webhooks } = generateWebhookAndWebSocketDocs();

    if (req.query.format === 'markdown') {
      res.type('text/markdown');
      res.send(webhooks);
    } else {
      res.json({
        success: true,
        events: WEBHOOK_EVENTS,
      });
    }
  } catch (err) {
    logger.error(err, 'Failed to retrieve webhook documentation');
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve webhook documentation',
    });
  }
});

/**
 * GET /api/docs/webhooks/:eventName
 * Returns documentation for a specific webhook event
 */
router.get('/webhooks/:eventName', (req: Request, res: Response) => {
  try {
    const event = WEBHOOK_EVENTS[req.params.eventName];

    if (!event) {
      return res.status(404).json({
        success: false,
        message: `Webhook event not found: ${req.params.eventName}`,
        available: Object.keys(WEBHOOK_EVENTS),
      });
    }

    res.json({
      success: true,
      event,
    });
  } catch (err) {
    logger.error(err, 'Failed to retrieve webhook event documentation');
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve webhook event documentation',
    });
  }
});

/**
 * GET /api/docs/websockets
 * Returns WebSocket documentation
 */
router.get('/websockets', (req: Request, res: Response) => {
  try {
    const { websockets } = generateWebhookAndWebSocketDocs();

    if (req.query.format === 'markdown') {
      res.type('text/markdown');
      res.send(websockets);
    } else {
      res.json({
        success: true,
        subscriptions: WEBSOCKET_SUBSCRIPTIONS,
      });
    }
  } catch (err) {
    logger.error(err, 'Failed to retrieve WebSocket documentation');
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve WebSocket documentation',
    });
  }
});

/**
 * GET /api/docs/websockets/:channelName
 * Returns documentation for a specific WebSocket channel
 */
router.get('/websockets/:channelName', (req: Request, res: Response) => {
  try {
    const subscription = WEBSOCKET_SUBSCRIPTIONS[req.params.channelName];

    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: `WebSocket subscription not found: ${req.params.channelName}`,
        available: Object.keys(WEBSOCKET_SUBSCRIPTIONS),
      });
    }

    res.json({
      success: true,
      subscription,
    });
  } catch (err) {
    logger.error(err, 'Failed to retrieve WebSocket subscription documentation');
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve WebSocket subscription documentation',
    });
  }
});

/**
 * GET /api/docs/health
 * Health check for documentation system
 */
router.get('/health', (req: Request, res: Response) => {
  try {
    const srcDir = path.join(__dirname, '..');
    const docs = getCachedDocs(srcDir);

    res.json({
      success: true,
      status: 'healthy',
      coverage: docs.coverage.percentage,
      routes: docs.routes.length,
      webhooks: Object.keys(WEBHOOK_EVENTS).length,
      websockets: Object.keys(WEBSOCKET_SUBSCRIPTIONS).length,
      cacheAge: Date.now() - cachedAt,
    });
  } catch (err) {
    logger.error(err, 'Documentation health check failed');
    res.status(500).json({
      success: false,
      status: 'unhealthy',
      message: 'Documentation system error',
    });
  }
});

export default router;
