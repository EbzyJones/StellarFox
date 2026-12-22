/**
 * Generator Tests
 * Verify all code generators work correctly
 * Run: npm test -- scripts/generators/test.generator.ts
 */

import { ApiEndpointGenerator } from './api-endpoint.generator';
import { DatabaseSchemaGenerator } from './database-schema.generator';
import { ReactComponentGenerator } from '../../frontend/scripts/generators/react-component.generator';
import CodeGenerationAPI from './generator-api';
import path from 'path';
import fs from 'fs';

describe('Code Generators', () => {
  const testOutputDir = path.join(__dirname, '../../..', '__test_output__');

  beforeAll(() => {
    if (!fs.existsSync(testOutputDir)) {
      fs.mkdirSync(testOutputDir, { recursive: true });
    }
  });

  afterAll(() => {
    // Cleanup
    if (fs.existsSync(testOutputDir)) {
      fs.rmSync(testOutputDir, { recursive: true });
    }
  });

  describe('API Endpoint Generator', () => {
    it('should generate API route file', async () => {
      const generator = new ApiEndpointGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'users',
        resource: 'User',
        methods: [
          {
            method: 'GET',
            path: '/',
            handler: 'list',
            description: 'List users',
          },
          {
            method: 'POST',
            path: '/',
            handler: 'create',
            description: 'Create user',
            protected: true,
          },
        ],
      });

      const files = generator.getGeneratedFiles();
      expect(files.length).toBeGreaterThan(0);
      expect(files.some((f) => f.path.includes('routes'))).toBe(true);
    });

    it('should include authentication middleware for protected routes', async () => {
      const generator = new ApiEndpointGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'admin',
        resource: 'Admin',
        methods: [
          {
            method: 'POST',
            path: '/',
            handler: 'create',
            description: 'Create admin',
            admin: true,
          },
        ],
      });

      const files = generator.getGeneratedFiles();
      const routeFile = files.find((f) => f.type === 'route');
      expect(routeFile?.content).toContain('requireAdmin');
    });

    it('should generate validation schemas', async () => {
      const generator = new ApiEndpointGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'products',
        resource: 'Product',
        methods: [
          {
            method: 'POST',
            path: '/',
            handler: 'create',
            description: 'Create product',
            requestBody: {
              name: { type: 'string', required: true },
              price: { type: 'number', required: true },
            },
          },
        ],
      });

      const files = generator.getGeneratedFiles();
      const validatorFile = files.find((f) => f.type === 'controller' && f.path.includes('validators'));
      expect(validatorFile).toBeDefined();
      expect(validatorFile?.content).toContain('z.object');
    });
  });

  describe('Database Schema Generator', () => {
    it('should generate Drizzle ORM schema', async () => {
      const generator = new DatabaseSchemaGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        tableName: 'users',
        columns: [
          { name: 'id', type: 'integer', required: true },
          { name: 'email', type: 'string', required: true, unique: true },
          { name: 'name', type: 'string', required: true },
        ],
        timestamps: true,
      });

      const files = generator.getGeneratedFiles();
      expect(files.some((f) => f.path.includes('schema.ts'))).toBe(true);
    });

    it('should generate migration file', async () => {
      const generator = new DatabaseSchemaGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        tableName: 'products',
        columns: [
          { name: 'id', type: 'integer', required: true },
          { name: 'name', type: 'string', required: true },
          { name: 'price', type: 'number', required: true },
        ],
      });

      const files = generator.getGeneratedFiles();
      const migrationFile = files.find((f) => f.path.includes('.sql'));
      expect(migrationFile).toBeDefined();
      expect(migrationFile?.content).toContain('CREATE TABLE');
    });

    it('should generate repository with CRUD operations', async () => {
      const generator = new DatabaseSchemaGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        tableName: 'orders',
        columns: [{ name: 'id', type: 'integer', required: true }],
      });

      const files = generator.getGeneratedFiles();
      const repositoryFile = files.find((f) => f.path.includes('Repository'));
      expect(repositoryFile?.content).toContain('create');
      expect(repositoryFile?.content).toContain('findById');
      expect(repositoryFile?.content).toContain('update');
      expect(repositoryFile?.content).toContain('delete');
    });

    it('should include indexes', async () => {
      const generator = new DatabaseSchemaGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        tableName: 'users',
        columns: [
          { name: 'id', type: 'integer', required: true },
          { name: 'email', type: 'string', required: true },
        ],
        indexes: [{ columns: ['email'], unique: true }],
      });

      const files = generator.getGeneratedFiles();
      const migrationFile = files.find((f) => f.path.includes('.sql'));
      expect(migrationFile?.content).toContain('INDEX');
    });
  });

  describe('React Component Generator', () => {
    it('should generate functional component', async () => {
      const generator = new ReactComponentGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'UserCard',
        type: 'functional',
        hasStyles: false,
        hasTests: false,
      });

      const files = generator.getGeneratedFiles();
      expect(files.some((f) => f.path.includes('UserCard.tsx'))).toBe(true);
    });

    it('should generate component with props interface', async () => {
      const generator = new ReactComponentGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'ProductCard',
        props: [
          { name: 'id', type: 'string', required: true },
          { name: 'name', type: 'string', required: true },
          { name: 'price', type: 'number', required: true },
        ],
      });

      const files = generator.getGeneratedFiles();
      const componentFile = files.find((f) => f.type === 'component');
      expect(componentFile?.content).toContain('interface Props');
      expect(componentFile?.content).toContain('id: string');
    });

    it('should generate CSS module styles', async () => {
      const generator = new ReactComponentGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'Dashboard',
        hasStyles: true,
        hasTests: false,
      });

      const files = generator.getGeneratedFiles();
      const styleFile = files.find((f) => f.type === 'style');
      expect(styleFile).toBeDefined();
      expect(styleFile?.content).toContain('.container');
    });

    it('should generate Jest tests', async () => {
      const generator = new ReactComponentGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'Button',
        hasTests: true,
      });

      const files = generator.getGeneratedFiles();
      const testFile = files.find((f) => f.type === 'test');
      expect(testFile?.content).toContain('describe');
      expect(testFile?.content).toContain('render');
    });
  });

  describe('Code Generation API', () => {
    it('should generate API endpoint through API', async () => {
      const result = await CodeGenerationAPI.generateApiEndpoint(
        {
          name: 'api_test',
          resource: 'ApiTest',
          methods: [
            {
              method: 'GET',
              path: '/',
              handler: 'list',
              description: 'List items',
            },
          ],
        },
        testOutputDir
      );

      expect(result.success).toBe(true);
      expect(result.files.length).toBeGreaterThan(0);
    });

    it('should generate database schema through API', async () => {
      const result = await CodeGenerationAPI.generateDatabaseSchema(
        {
          tableName: 'api_test_table',
          columns: [{ name: 'id', type: 'integer', required: true }],
        },
        testOutputDir
      );

      expect(result.success).toBe(true);
      expect(result.files.length).toBeGreaterThan(0);
    });

    it('should handle bulk generation', async () => {
      const results = await CodeGenerationAPI.generateBulk(
        [
          {
            type: 'api',
            config: {
              name: 'bulk_api',
              resource: 'BulkApi',
              methods: [
                {
                  method: 'GET',
                  path: '/',
                  handler: 'list',
                  description: 'List',
                },
              ],
            },
          },
          {
            type: 'database',
            config: {
              tableName: 'bulk_table',
              columns: [{ name: 'id', type: 'integer', required: true }],
            },
          },
        ],
        testOutputDir
      );

      expect(results.length).toBe(2);
      expect(results.every((r) => r.success)).toBe(true);
    });
  });

  describe('Code Quality', () => {
    it('should generate TypeScript code', async () => {
      const generator = new ApiEndpointGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'quality_test',
        resource: 'QualityTest',
        methods: [
          {
            method: 'GET',
            path: '/',
            handler: 'list',
            description: 'List',
          },
        ],
      });

      const files = generator.getGeneratedFiles();
      const controllerFile = files.find((f) => f.type === 'controller' && f.path.includes('Controller'));
      expect(controllerFile?.content).toContain('Request');
      expect(controllerFile?.content).toContain('Response');
      expect(controllerFile?.content).toContain('NextFunction');
    });

    it('should include proper error handling', async () => {
      const generator = new ApiEndpointGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'error_test',
        resource: 'ErrorTest',
        methods: [
          {
            method: 'POST',
            path: '/',
            handler: 'create',
            description: 'Create',
          },
        ],
      });

      const files = generator.getGeneratedFiles();
      const controllerFile = files.find((f) => f.type === 'controller' && f.path.includes('Controller'));
      expect(controllerFile?.content).toContain('try');
      expect(controllerFile?.content).toContain('catch');
      expect(controllerFile?.content).toContain('next(error)');
    });

    it('should include logging', async () => {
      const generator = new ApiEndpointGenerator({
        outputDir: testOutputDir,
        overwrite: true,
      });

      await generator.generate({
        name: 'logging_test',
        resource: 'LoggingTest',
        methods: [
          {
            method: 'POST',
            path: '/',
            handler: 'create',
            description: 'Create',
          },
        ],
      });

      const files = generator.getGeneratedFiles();
      const controllerFile = files.find((f) => f.type === 'controller' && f.path.includes('Controller'));
      expect(controllerFile?.content).toContain('logger');
    });
  });
});
