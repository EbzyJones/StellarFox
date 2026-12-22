/**
 * Code Generation API
 * Programmatic API for code generation - integrate with other tools
 */

import { ApiEndpointGenerator } from './api-endpoint.generator';
import { DatabaseSchemaGenerator } from './database-schema.generator';
import { ReactComponentGenerator } from '../../frontend/scripts/generators/react-component.generator';
import { OpenAPIClientGenerator } from './openapi-client.generator';

export interface GenerationResult {
  success: boolean;
  files: Array<{
    path: string;
    type: string;
    size: number;
  }>;
  errors?: string[];
  warnings?: string[];
}

export class CodeGenerationAPI {
  /**
   * Generate a complete API endpoint with route, handler, and tests
   */
  static async generateApiEndpoint(
    config: any,
    outputDir: string
  ): Promise<GenerationResult> {
    try {
      const generator = new ApiEndpointGenerator({
        outputDir,
        overwrite: false,
        formatCode: true,
      });

      await generator.generate(config);

      const files = generator.getGeneratedFiles().map((file) => ({
        path: file.path,
        type: file.type,
        size: file.content.length,
      }));

      return {
        success: true,
        files,
      };
    } catch (error) {
      return {
        success: false,
        files: [],
        errors: [error instanceof Error ? error.message : 'Unknown error'],
      };
    }
  }

  /**
   * Generate a database schema with migration and repository
   */
  static async generateDatabaseSchema(
    config: any,
    outputDir: string
  ): Promise<GenerationResult> {
    try {
      const generator = new DatabaseSchemaGenerator({
        outputDir,
        overwrite: false,
        formatCode: true,
      });

      await generator.generate(config);

      const files = generator.getGeneratedFiles().map((file) => ({
        path: file.path,
        type: file.type,
        size: file.content.length,
      }));

      return {
        success: true,
        files,
      };
    } catch (error) {
      return {
        success: false,
        files: [],
        errors: [error instanceof Error ? error.message : 'Unknown error'],
      };
    }
  }

  /**
   * Generate a React component with styles and tests
   */
  static async generateReactComponent(
    config: any,
    outputDir: string
  ): Promise<GenerationResult> {
    try {
      const generator = new ReactComponentGenerator({
        outputDir,
        overwrite: false,
        formatCode: true,
      });

      await generator.generate(config);

      const files = generator.getGeneratedFiles().map((file) => ({
        path: file.path,
        type: file.type,
        size: file.content.length,
      }));

      return {
        success: true,
        files,
      };
    } catch (error) {
      return {
        success: false,
        files: [],
        errors: [error instanceof Error ? error.message : 'Unknown error'],
      };
    }
  }

  /**
   * Generate TypeScript API client from OpenAPI spec
   */
  static async generateOpenAPIClient(
    spec: any,
    clientName: string,
    outputDir: string
  ): Promise<GenerationResult> {
    try {
      const generator = new OpenAPIClientGenerator({
        outputDir,
        overwrite: false,
        formatCode: true,
      });

      await generator.generate(spec, clientName);

      const files = generator.getGeneratedFiles().map((file) => ({
        path: file.path,
        type: file.type,
        size: file.content.length,
      }));

      return {
        success: true,
        files,
      };
    } catch (error) {
      return {
        success: false,
        files: [],
        errors: [error instanceof Error ? error.message : 'Unknown error'],
      };
    }
  }

  /**
   * Generate multiple resources in bulk
   */
  static async generateBulk(
    resources: Array<{
      type: 'api' | 'database' | 'component' | 'client';
      config: any;
    }>,
    outputDir: string
  ): Promise<Array<GenerationResult & { resource: string }>> {
    const results = [];

    for (const resource of resources) {
      let result: GenerationResult;

      switch (resource.type) {
        case 'api':
          result = await this.generateApiEndpoint(resource.config, outputDir);
          break;
        case 'database':
          result = await this.generateDatabaseSchema(resource.config, outputDir);
          break;
        case 'component':
          result = await this.generateReactComponent(resource.config, outputDir);
          break;
        case 'client':
          result = await this.generateOpenAPIClient(
            resource.config.spec,
            resource.config.name,
            outputDir
          );
          break;
        default:
          result = {
            success: false,
            files: [],
            errors: [`Unknown resource type: ${resource.type}`],
          };
      }

      results.push({
        ...result,
        resource: resource.type,
      });
    }

    return results;
  }
}

export default CodeGenerationAPI;
