/**
 * Code Generation System
 * Complete scaffolding for API endpoints, React components, database schemas
 * 
 * Usage:
 * - CLI: npm run generate
 * - Programmatic: import CodeGenerationAPI from './generator-api'
 * - Docs: See GENERATORS.md
 */

export { BaseGenerator } from './base.generator';
export type { GeneratorOptions, GeneratedFile } from './base.generator';

export { ApiEndpointGenerator } from './api-endpoint.generator';
export type { ApiEndpointConfig } from './api-endpoint.generator';

export { DatabaseSchemaGenerator } from './database-schema.generator';
export type { SchemaConfig, ColumnDefinition } from './database-schema.generator';

export { ReactComponentGenerator } from '../../frontend/scripts/generators/react-component.generator';
export type { ComponentConfig } from '../../frontend/scripts/generators/react-component.generator';

export { OpenAPIClientGenerator } from './openapi-client.generator';
export type { OpenAPISpec } from './openapi-client.generator';

export { CodeGenerationAPI } from './generator-api';
export type { GenerationResult } from './generator-api';

export { getTemplate } from './templates';
export { templates } from './templates';

// Quick start example
export async function quickStart() {
  const { CodeGenerationAPI } = require('./generator-api');

  console.log('🚀 Code Generation Quick Start\n');

  const result = await CodeGenerationAPI.generateApiEndpoint(
    {
      name: 'example',
      resource: 'Example',
      methods: [
        {
          method: 'GET',
          path: '/',
          handler: 'list',
          description: 'List examples',
        },
      ],
    },
    process.cwd()
  );

  console.log('Generated:', result);
}

// Export all for convenience
export default {
  CodeGenerationAPI,
  BaseGenerator,
  ApiEndpointGenerator,
  DatabaseSchemaGenerator,
  ReactComponentGenerator,
  OpenAPIClientGenerator,
  templates,
  getTemplate,
};
