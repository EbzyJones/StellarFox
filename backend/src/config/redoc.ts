/**
 * ReDoc (interactive API documentation) setup
 * Alternative to Swagger UI with better mobile support and cleaner UI
 */

import type { Express } from 'express';
import { OPENAPI_PATH } from './swagger';
import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger';

const REDOC_VERSION = '2.1.5';

function getReDocHTML(specUrl: string): string {
  return `<!DOCTYPE html>
<html>
  <head>
    <title>BANKERCHANGER API - ReDoc</title>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link href="https://fonts.googleapis.com/css?family=Montserrat:300,400,700|Roboto:300,400,700" rel="stylesheet">
    <style>
      body {
        margin: 0;
        padding: 0;
      }
    </style>
  </head>
  <body>
    <redoc spec-url='${specUrl}'></redoc>
    <script src="https://cdn.jsdelivr.net/npm/redoc@${REDOC_VERSION}/bundles/redoc.standalone.js"></script>
  </body>
</html>`;
}

export function setupReDoc(app: Express): void {
  // ReDoc UI
  app.get('/api/redoc', (_req, res) => {
    res.set('Content-Type', 'text/html');
    res.send(getReDocHTML('/api/docs/openapi.json'));
  });

  logger.info('ReDoc documentation available at /api/redoc');
}
