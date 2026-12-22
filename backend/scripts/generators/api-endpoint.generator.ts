/**
 * API Endpoint Generator
 * Generates complete API endpoints: route definitions, controller handlers, and comprehensive tests
 * Pattern: Express.js with TypeScript, Zod validation, error handling
 */

import { BaseGenerator, GeneratedFile, GeneratorOptions } from './base.generator';
import path from 'path';

export interface ApiEndpointConfig {
  name: string; // e.g., "users", "markets"
  resource: string; // e.g., "User", "Market" (PascalCase)
  methods: Array<{
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
    path: string; // e.g., "/", "/:id", "/:id/status"
    handler: string; // e.g., "list", "create", "update"
    description: string;
    protected?: boolean; // Requires auth
    admin?: boolean; // Requires admin
    requestBody?: Record<string, { type: string; required?: boolean }>;
    responseBody?: Record<string, { type: string }>;
  }>;
}

export class ApiEndpointGenerator extends BaseGenerator {
  async generate(config: ApiEndpointConfig): Promise<void> {
    this.validateRequired(config, ['name', 'resource', 'methods']);

    const pascalName = this.toPascalCase(config.name);
    const camelName = this.snakeToCamel(config.name);

    // Generate route handler
    const routerContent = this.generateRouter(config, pascalName, camelName);
    await this.writeFile(
      path.join(this.outputDir, `src/api/routes/${config.name}.routes.ts`),
      routerContent
    );
    this.registerFile({
      path: `src/api/routes/${config.name}.routes.ts`,
      content: routerContent,
      type: 'route',
    });

    // Generate controller
    const controllerContent = this.generateController(config, pascalName, camelName);
    await this.writeFile(
      path.join(this.outputDir, `src/api/controllers/${pascalName}Controller.ts`),
      controllerContent
    );
    this.registerFile({
      path: `src/api/controllers/${pascalName}Controller.ts`,
      content: controllerContent,
      type: 'controller',
    });

    // Generate tests
    const testContent = this.generateTests(config, pascalName, camelName);
    await this.writeFile(
      path.join(this.outputDir, `tests/api/${config.name}.routes.test.ts`),
      testContent
    );
    this.registerFile({
      path: `tests/api/${config.name}.routes.test.ts`,
      content: testContent,
      type: 'test',
    });

    // Generate validation schema (Zod)
    const schemaContent = this.generateValidationSchema(config, pascalName);
    await this.writeFile(
      path.join(this.outputDir, `src/api/validators/${config.name}.validators.ts`),
      schemaContent
    );
    this.registerFile({
      path: `src/api/validators/${config.name}.validators.ts`,
      content: schemaContent,
      type: 'controller',
    });
  }

  private generateRouter(
    config: ApiEndpointConfig,
    pascalName: string,
    camelName: string
  ): string {
    const middlewareLines = config.methods
      .filter((m) => m.protected || m.admin)
      .map((m) => {
        if (m.admin) return `import { requireAdmin } from '../../middleware/auth';`;
        return `import { requireAuth } from '../../middleware/auth';`;
      })
      .filter((v, i, a) => a.indexOf(v) === i);

    const routeLines = config.methods
      .map((method) => {
        const middlewareStr = method.admin
          ? ', requireAdmin'
          : method.protected
            ? ', requireAuth'
            : '';
        const methodLower = method.method.toLowerCase();
        const handlerCall = `${pascalName}Controller.${method.handler}`;
        return `router.${methodLower}('${method.path}'${middlewareStr}, ${handlerCall})`;
      })
      .join(';\n  ');

    return `import { Router } from 'express';
import ${pascalName}Controller from '../controllers/${pascalName}Controller';
${middlewareLines.join('\n')}

const router = Router();

/**
 * ${config.resource} Routes
 * Base path: /api/${config.name}
 */

${routeLines};

export default router;
`;
  }

  private generateController(
    config: ApiEndpointConfig,
    pascalName: string,
    camelName: string
  ): string {
    const methodImplementations = config.methods
      .map((method) => {
        const params = this.extractParams(method.path);
        const paramDocs = params.length > 0 ? `\n   * @param {${params.join(', ')}} req.params` : '';

        return `
  /**
   * ${method.description}
   * ${method.method} /api/${config.name}${method.path}
   ${paramDocs}
   */
  static async ${method.handler}(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      // TODO: Implement ${method.handler}
      // Extract from req.body, req.params, req.query as needed
      
      res.status(200).json({
        success: true,
        message: '${method.handler} not yet implemented',
      });
    } catch (error) {
      next(error);
    }
  }
`;
      })
      .join('\n');

    return `import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../utils/AppError';
import { logger } from '../../utils/logger';

class ${pascalName}Controller {
${methodImplementations}
}

export default new ${pascalName}Controller();
`;
  }

  private generateTests(
    config: ApiEndpointConfig,
    pascalName: string,
    camelName: string
  ): string {
    const testCases = config.methods
      .map((method) => {
        const params = this.extractParams(method.path);
        const paramUrl = params.length > 0 ? `/${params.map((p) => `\${${camelName}.${p}}`).join('/')}` : '';
        const testName = `${method.method} ${method.path}`;

        return `
  describe('${testName}', () => {
    it('should ${method.handler} successfully', async () => {
      const response = await request(app)
        .${method.method.toLowerCase()}('/api/${config.name}${method.path}')
        .expect(200);

      expect(response.body.success).toBe(true);
    });

    it('should handle errors gracefully', async () => {
      const response = await request(app)
        .${method.method.toLowerCase()}('/api/${config.name}${method.path}')
        .expect(500);

      expect(response.body.success).toBe(false);
    });
  });
`;
      })
      .join('\n');

    return `import request from 'supertest';
import app from '../../../src/index';
import { beforeAll, afterAll, describe, it, expect } from '@jest/globals';

describe('${pascalName} Routes', () => {
  beforeAll(async () => {
    // Setup test database/mocks
  });

  afterAll(async () => {
    // Cleanup
  });
${testCases}
});
`;
  }

  private generateValidationSchema(config: ApiEndpointConfig, pascalName: string): string {
    const schemas = config.methods
      .filter((m) => m.requestBody)
      .map((method) => {
        const bodyFields = Object.entries(method.requestBody || {})
          .map(([key, schema]) => {
            const required = schema.required !== false;
            const optional = required ? '' : '.optional()';
            return `  ${key}: z.${schema.type}()${optional},`;
          })
          .join('\n');

        return `export const ${method.handler}Schema = z.object({
${bodyFields}
});`;
      })
      .join('\n\n');

    return `import { z } from 'zod';

${schemas}
`;
  }

  private extractParams(path: string): string[] {
    const regex = /:(\w+)/g;
    const matches: string[] = [];
    let match;
    while ((match = regex.exec(path)) !== null) {
      matches.push(match[1]);
    }
    return matches;
  }
}
