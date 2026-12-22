/**
 * Automated API documentation scanner
 * Extracts route metadata, JSDoc comments, and generates documentation
 */

import fs from 'fs';
import path from 'path';
import { logger } from './logger';

export interface PathParameter {
  name: string;
  type: string;
  description: string;
  required: boolean;
}

export interface QueryParameter {
  name: string;
  type: string;
  description: string;
  required: boolean;
  example?: any;
}

export interface RequestBody {
  type: string;
  schema?: Record<string, any>;
  example?: Record<string, any>;
  description?: string;
}

export interface ResponseSchema {
  statusCode: number;
  description: string;
  schema?: Record<string, any>;
  example?: Record<string, any>;
}

export interface RouteMetadata {
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';
  summary?: string;
  description?: string;
  tags?: string[];
  operationId?: string;
  deprecated?: boolean;
  security?: string[];
  pathParameters?: PathParameter[];
  queryParameters?: QueryParameter[];
  requestBody?: RequestBody;
  responses?: ResponseSchema[];
  examples?: Record<string, any>;
  webhooks?: WebhookMetadata[];
  fileLocation?: string;
  lineNumber?: number;
}

export interface WebhookMetadata {
  name: string;
  event: string;
  description?: string;
  schema?: Record<string, any>;
  example?: Record<string, any>;
}

export interface APIDocumentation {
  routes: RouteMetadata[];
  webhooks: WebhookMetadata[];
  schemas: Record<string, Record<string, any>>;
  coverage: {
    total: number;
    documented: number;
    percentage: number;
    undocumented: string[];
  };
}

/**
 * Extract JSDoc tags from a code block
 */
export function extractJSDocTags(content: string): Record<string, string[]> {
  const tags: Record<string, string[]> = {};
  const jsDocRegex = /\/\*\*([\s\S]*?)\*\//g;
  let match;

  while ((match = jsDocRegex.exec(content)) !== null) {
    const jsdocContent = match[1];
    const tagRegex = /@(\w+)\s+(.+?)(?=@\w+|$)/gs;
    let tagMatch;

    while ((tagMatch = tagRegex.exec(jsdocContent)) !== null) {
      const tagName = tagMatch[1];
      const tagValue = tagMatch[2].trim();
      if (!tags[tagName]) tags[tagName] = [];
      tags[tagName].push(tagValue);
    }
  }

  return tags;
}

/**
 * Extract route information from a route file
 */
export function extractRouteFromFile(
  filePath: string,
  content: string,
): RouteMetadata[] {
  const routes: RouteMetadata[] = [];

  // Match router.METHOD patterns
  const routeRegex =
    /router\.(get|post|put|patch|delete|options)\s*\(\s*['"](.*?)['"],\s*(?:.*?)=>\s*{/g;
  let match;
  let lineNumber = 1;

  while ((match = routeRegex.exec(content)) !== null) {
    const method = match[1].toUpperCase() as RouteMetadata['method'];
    const path = match[2];
    const beforeText = content.substring(0, match.index);
    lineNumber = beforeText.split('\n').length;

    // Extract JSDoc before this route
    const beforeMatch = beforeText.match(/\/\*\*([\s\S]*?)\*\/\s*$/);
    const jsDoc = beforeMatch ? beforeMatch[0] : '';

    const tags = extractJSDocTags(jsDoc);

    routes.push({
      path,
      method,
      summary: tags['summary']?.[0] || `${method} ${path}`,
      description: tags['description']?.[0],
      tags: tags['tags'] || [],
      operationId: tags['operationId']?.[0] || `${method.toLowerCase()}_${path.replace(/[^a-zA-Z0-9]/g, '_')}`,
      deprecated: tags['deprecated']?.[0] === 'true',
      security: tags['security'] || [],
      fileLocation: filePath,
      lineNumber,
    });
  }

  return routes;
}

/**
 * Scan all route files in a directory
 */
export function scanRouteDirectory(routesDir: string): RouteMetadata[] {
  const allRoutes: RouteMetadata[] = [];

  if (!fs.existsSync(routesDir)) {
    logger.warn(`Routes directory not found: ${routesDir}`);
    return allRoutes;
  }

  const files = fs.readdirSync(routesDir);
  for (const file of files) {
    if (!file.endsWith('.routes.ts')) continue;

    const filePath = path.join(routesDir, file);
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const routes = extractRouteFromFile(filePath, content);
      allRoutes.push(...routes);
    } catch (err) {
      logger.error(`Failed to scan route file ${filePath}:`, err);
    }
  }

  return allRoutes;
}

/**
 * Extract webhook definitions from files
 */
export function extractWebhooksFromFile(
  filePath: string,
  content: string,
): WebhookMetadata[] {
  const webhooks: WebhookMetadata[] = [];

  // Look for webhook definitions
  const webhookRegex = /\/\*\*\s*@webhook\s+([\s\S]*?)\*\//g;
  let match;

  while ((match = webhookRegex.exec(content)) !== null) {
    const webhookContent = match[1];
    const lines = webhookContent.split('\n');

    let name = '';
    let event = '';
    let description = '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('@name')) {
        name = trimmed.replace('@name', '').trim();
      } else if (trimmed.startsWith('@event')) {
        event = trimmed.replace('@event', '').trim();
      } else if (trimmed.startsWith('@description')) {
        description = trimmed.replace('@description', '').trim();
      }
    }

    if (name && event) {
      webhooks.push({
        name,
        event,
        description,
      });
    }
  }

  return webhooks;
}

/**
 * Scan webhook directory
 */
export function scanWebhookDirectory(webhooksDir: string): WebhookMetadata[] {
  const allWebhooks: WebhookMetadata[] = [];

  if (!fs.existsSync(webhooksDir)) {
    return allWebhooks;
  }

  const files = fs.readdirSync(webhooksDir);
  for (const file of files) {
    if (!file.endsWith('.ts')) continue;

    const filePath = path.join(webhooksDir, file);
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const webhooks = extractWebhooksFromFile(filePath, content);
      allWebhooks.push(...webhooks);
    } catch (err) {
      logger.error(`Failed to scan webhook file ${filePath}:`, err);
    }
  }

  return allWebhooks;
}

/**
 * Calculate documentation coverage
 */
export function calculateCoverage(routes: RouteMetadata[]): {
  total: number;
  documented: number;
  percentage: number;
  undocumented: string[];
} {
  const total = routes.length;
  const documented = routes.filter((r) => r.summary || r.description).length;
  const undocumented = routes
    .filter((r) => !r.summary && !r.description)
    .map((r) => `${r.method} ${r.path}`);

  return {
    total,
    documented,
    percentage: total > 0 ? Math.round((documented / total) * 100) : 0,
    undocumented,
  };
}

/**
 * Generate full API documentation
 */
export function generateAPIDocumentation(
  srcDir: string,
): APIDocumentation {
  const routesDir = path.join(srcDir, 'routes');
  const webhooksDir = path.join(srcDir, 'webhooks');

  const routes = scanRouteDirectory(routesDir);
  const webhooks = scanWebhookDirectory(webhooksDir);
  const coverage = calculateCoverage(routes);

  return {
    routes,
    webhooks,
    schemas: {},
    coverage,
  };
}

/**
 * Generate documentation report
 */
export function generateDocumentationReport(docs: APIDocumentation): string {
  const { routes, webhooks, coverage } = docs;

  let report = `# API Documentation Report\n\n`;
  report += `## Coverage\n`;
  report += `- Total Endpoints: ${coverage.total}\n`;
  report += `- Documented: ${coverage.documented}\n`;
  report += `- Coverage: ${coverage.percentage}%\n\n`;

  if (coverage.percentage >= 95) {
    report += `✅ Excellent coverage (95%+)\n\n`;
  } else if (coverage.percentage >= 80) {
    report += `⚠️  Good coverage (80%+)\n\n`;
  } else {
    report += `❌ Needs improvement (${coverage.percentage}%)\n\n`;
  }

  if (coverage.undocumented.length > 0) {
    report += `## Undocumented Endpoints\n`;
    for (const endpoint of coverage.undocumented) {
      report += `- ${endpoint}\n`;
    }
    report += `\n`;
  }

  report += `## Routes by Tag\n`;
  const tagGroups = routes.reduce(
    (acc, route) => {
      const tag = (route.tags?.[0] || 'Uncategorized') as string;
      if (!acc[tag]) acc[tag] = [];
      acc[tag].push(route);
      return acc;
    },
    {} as Record<string, RouteMetadata[]>,
  );

  for (const [tag, tagRoutes] of Object.entries(tagGroups)) {
    report += `\n### ${tag}\n`;
    for (const route of tagRoutes) {
      const status = route.summary || route.description ? '✓' : '✗';
      report += `- ${status} ${route.method} ${route.path}\n`;
    }
  }

  if (webhooks.length > 0) {
    report += `\n## Webhooks (${webhooks.length})\n`;
    for (const webhook of webhooks) {
      report += `- ${webhook.event}: ${webhook.description || 'No description'}\n`;
    }
  }

  return report;
}
