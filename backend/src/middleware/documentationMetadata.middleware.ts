/**
 * Documentation Metadata Middleware
 * Injects documentation metadata into API responses for discovery
 */

import { Request, Response, NextFunction } from 'express';
import { getDocumentationSyncService } from '../services/documentationSync.service';

export interface ResponseWithDocMetadata {
  _meta?: {
    endpoint: {
      method: string;
      path: string;
      documented: boolean;
      summary?: string;
      description?: string;
      docsUrl?: string;
    };
    links?: {
      documentation?: string;
      examples?: string;
    };
  };
}

/**
 * Middleware to add documentation metadata to responses
 */
export function documentationMetadataMiddleware(req: Request, res: Response, next: NextFunction) {
  const docService = getDocumentationSyncService();

  // Store original json method
  const originalJson = res.json.bind(res);

  // Override json method to inject metadata
  res.json = function (data: any) {
    // Don't add metadata to documentation endpoints themselves
    if (req.path.startsWith('/api/docs')) {
      return originalJson(data);
    }

    if (docService && typeof data === 'object' && data !== null) {
      const docInfo = docService.verifyEndpointDocumented(req.method, req.path);

      // Add documentation metadata
      (data as ResponseWithDocMetadata)._meta = {
        endpoint: {
          method: req.method,
          path: req.path,
          documented: docInfo.documented,
          summary: docInfo.summary,
          description: docInfo.description,
          docsUrl: `${process.env.API_BASE_URL || 'http://localhost:3001'}/api/docs`,
        },
        links: {
          documentation: `${process.env.API_BASE_URL || 'http://localhost:3001'}/api/docs/routes/${req.method.toLowerCase()}/${req.path.substring(1).replace(/\//g, '_')}`,
          examples: `${process.env.API_BASE_URL || 'http://localhost:3001'}/api/docs/examples/${req.method.toLowerCase()}/${req.path.substring(1).replace(/\//g, '_')}`,
        },
      };
    }

    return originalJson(data);
  } as typeof res.json;

  next();
}

/**
 * Middleware to add X-Documented header to responses
 */
export function documentationHeaderMiddleware(req: Request, res: Response, next: NextFunction) {
  const docService = getDocumentationSyncService();

  if (docService) {
    const docInfo = docService.verifyEndpointDocumented(req.method, req.path);
    res.set('X-Endpoint-Documented', docInfo.documented ? 'true' : 'false');
    res.set('X-Docs-URL', `${process.env.API_BASE_URL || 'http://localhost:3001'}/api/docs`);
  }

  next();
}
