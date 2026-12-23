/**
 * API Endpoint Generator - creates Express route with handler and test
 */

import { BaseGenerator } from '../core/base-generator.js';
import { GeneratorConfig, ValidationError } from '../core/types.js';

export interface EndpointConfig extends GeneratorConfig {
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  path: string;
  description: string;
  requiresAuth: boolean;
  requiresAdmin: boolean;
  requestBody?: {
    type: string;
    schema?: Record<string, unknown>;
  };
  responseType: string;
  tags?: string[];
  basePath?: string; // e.g., '/api'
}

export class EndpointGenerator extends BaseGenerator {
  private config!: EndpointConfig;

  constructor(config: Partial<EndpointConfig> = {}) {
    super(config);
    this.config = {
      language: 'typescript',
      includeTests: true,
      includeComments: true,
      method: 'GET',
      path: '/',
      description: 'API Endpoint',
      requiresAuth: false,
      requiresAdmin: false,
      responseType: 'any',
      tags: [],
      basePath: '/api',
      formatting: {
        indentation: 'spaces',
        indentSize: 2,
        semicolons: true,
        trailingComma: 'es5',
      },
      ...config,
    } as EndpointConfig;
  }

  protected validate(): ValidationError[] {
    const errors: ValidationError[] = [];

    if (!this.config.name || !/^[a-zA-Z][a-zA-Z0-9]*$/.test(this.config.name)) {
      errors.push({
        field: 'name',
        message: 'Must start with letter and contain only alphanumeric characters',
        type: 'invalid',
      });
    }

    if (!this.config.path || !this.config.path.startsWith('/')) {
      errors.push({
        field: 'path',
        message: 'Must start with /',
        type: 'invalid',
      });
    }

    if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(this.config.method)) {
      errors.push({
        field: 'method',
        message: 'Invalid HTTP method',
        type: 'invalid',
      });
    }

    return errors;
  }

  protected async generate(): Promise<void> {
    const controllerContent = this.generateController();
    const routeContent = this.generateRoute();
    const testContent = this.generateTest();

    const routeName = this.config.name.toLowerCase();
    const controllerPath = `src/api/controllers/${this.camelToTitleCase(this.config.name)}Controller.ts`;
    const routePath = `src/routes/${routeName}.routes.ts`;
    const testPath = `src/__tests__/api/${routeName}.test.ts`;

    this.addFile(controllerPath, controllerContent, 'Route controller');
    this.addFile(routePath, routeContent, 'Express route');

    if (this.config.includeTests) {
      this.addFile(testPath, testContent, 'Unit and integration tests');
    }
  }

  private generateController(): string {
    const indent = this.getIndent();
    const methodName = this.camelCase(`handle_${this.config.method}_${this.config.name}`);
    const responseType = this.config.responseType;

    let content = '';

    // JSDoc
    content += this.generateJsDoc(
      this.config.description,
      {
        param: 'req - Express request',
        param2: 'res - Express response',
        param3: 'next - Express next middleware',
        returns: 'Response with data',
      }
    );

    content += `import { Router, Request, Response, NextFunction } from 'express';\n`;
    content += `import { AppError } from '../utils/AppError.js';\n`;
    content += `import { logger } from '../config/logger.js';\n`;

    if (this.config.requestBody?.schema) {
      content += `import { z } from 'zod';\n`;
    }

    content += `\n`;
    content += `export class ${this.camelToTitleCase(this.config.name)}Controller {\n`;

    // Constructor
    content += `${indent}constructor() {}\n\n`;

    // Handler method
    content += `${indent}${this.generateJsDoc(`Handle ${this.config.method} ${this.config.path}`, {
      async: 'true',
    })}`;
    content += `${indent}async ${methodName}(\n`;
    content += `${indent}${indent}req: Request,\n`;
    content += `${indent}${indent}res: Response,\n`;
    content += `${indent}${indent}next: NextFunction\n`;
    content += `${indent}): Promise<void> {\n`;

    // Request logging
    content += `${indent}${indent}try {\n`;
    content += `${indent}${indent}${indent}logger.info('${this.config.method} ${this.config.path}', { params: req.params, query: req.query });\n`;

    // Validate request body if needed
    if (this.config.requestBody?.schema) {
      content += `${indent}${indent}${indent}// Validate request body\n`;
      content += `${indent}${indent}${indent}const validated = await validateRequest(req.body);\n`;
    }

    // Success response
    content += `${indent}${indent}${indent}res.status(200).json({\n`;
    content += `${indent}${indent}${indent}${indent}success: true,\n`;
    content += `${indent}${indent}${indent}${indent}data: null, // TODO: Implement logic\n`;
    content += `${indent}${indent}${indent}});\n`;

    // Error handling
    content += `${indent}${indent}} catch (error) {\n`;
    content += `${indent}${indent}${indent}logger.error('${this.config.name} error', { error });\n`;
    content += `${indent}${indent}${indent}next(error);\n`;
    content += `${indent}${indent}}\n`;
    content += `${indent}}\n`;
    content += `}\n`;

    return this.formatContent(content);
  }

  private generateRoute(): string {
    const indent = this.getIndent();
    const controllerName = `${this.camelToTitleCase(this.config.name)}Controller`;
    const methodName = this.camelCase(`handle_${this.config.method}_${this.config.name}`);

    let content = '';

    content += `import { Router, Response, NextFunction } from 'express';\n`;
    content += `import { ${controllerName} } from '../api/controllers/${controllerName}.js';\n`;

    if (this.config.requiresAuth) {
      content += `import { requireAuth } from '../middleware/auth.middleware.js';\n`;
    }

    if (this.config.requiresAdmin) {
      content += `import { requireAdmin } from '../middleware/admin.middleware.js';\n`;
    }

    content += `\n`;
    content += `const router = Router();\n`;
    content += `const controller = new ${controllerName}();\n`;

    // OpenAPI/Swagger documentation
    content += `\n${this.generateSwaggerDoc()}\n`;

    // Route definition
    const methodLower = this.config.method.toLowerCase();
    let middleware = '';

    if (this.config.requiresAuth || this.config.requiresAdmin) {
      middleware = this.config.requiresAdmin ? ', requireAdmin' : ', requireAuth';
    }

    content += `router.${methodLower}('${this.config.path}'${middleware}, `;
    content += `controller.${methodName}.bind(controller));\n\n`;

    content += `export const ${this.camelCase(this.config.name)}Routes = router;\n`;

    return this.formatContent(content);
  }

  private generateTest(): string {
    const indent = this.getIndent();
    const controllerName = `${this.camelToTitleCase(this.config.name)}Controller`;

    let content = '';

    content += `import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';\n`;
    content += `import { ${controllerName} } from '../../api/controllers/${controllerName}.js';\n`;
    content += `import request from 'supertest';\n`;
    content += `import { createTestApp } from '../utils/test-app.js';\n`;
    content += `\n`;
    content += `describe('${this.config.name} Endpoint', () => {\n`;

    // Setup
    content += `${indent}let app: any;\n\n`;
    content += `${indent}beforeEach(async () => {\n`;
    content += `${indent}${indent}app = await createTestApp();\n`;
    content += `${indent}});\n\n`;

    content += `${indent}afterEach(async () => {\n`;
    content += `${indent}${indent}await app.close?.();\n`;
    content += `${indent}});\n\n`;

    // Test case
    content += `${indent}it('should handle ${this.config.method} request successfully', async () => {\n`;
    content += `${indent}${indent}const response = await request(app)\n`;
    content += `${indent}${indent}${indent}.${this.config.method.toLowerCase()}('${this.config.path}')\n`;

    if (this.config.requiresAuth) {
      content += `${indent}${indent}${indent}.set('Authorization', 'Bearer test-token')\n`;
    }

    content += `${indent}${indent}${indent}.expect(200);\n\n`;
    content += `${indent}${indent}expect(response.body).toHaveProperty('success', true);\n`;
    content += `${indent}${indent}expect(response.body).toHaveProperty('data');\n`;
    content += `${indent}});\n\n`;

    // Error test
    if (this.config.requiresAuth) {
      content += `${indent}it('should reject unauthorized request', async () => {\n`;
      content += `${indent}${indent}const response = await request(app)\n`;
      content += `${indent}${indent}${indent}.${this.config.method.toLowerCase()}('${this.config.path}')\n`;
      content += `${indent}${indent}${indent}.expect(401);\n`;
      content += `${indent}});\n`;
    }

    content += `});\n`;

    return this.formatContent(content);
  }

  private generateSwaggerDoc(): string {
    const tags = this.config.tags?.length ? this.config.tags : ['API'];
    const auth = this.config.requiresAuth ? `\n *       - bearerAuth: []` : '';
    const statusCode = this.config.method === 'POST' ? 201 : 200;

    return `/**
 * @swagger
 * ${this.config.basePath}${this.config.path}:
 *   ${this.config.method.toLowerCase()}:
 *     summary: ${this.config.description}
 *     tags: [${tags.join(', ')}]
 *     security:${auth}
 *     responses:
 *       ${statusCode}:
 *         description: Successful response
 *       400:
 *         description: Bad request
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Server error
 */`;
  }

  private camelCase(str: string): string {
    return str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
  }

  private camelToTitleCase(str: string): string {
    return str
      .replace(/([A-Z])/g, ' $1')
      .trim()
      .split(/[\s_]+/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join('');
  }
}
