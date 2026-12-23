/**
 * OpenAPI Client Generator - generates TypeScript client from OpenAPI spec
 */

import { BaseGenerator } from '../core/base-generator.js';
import { GeneratorConfig, ValidationError } from '../core/types.js';

export interface OpenAPIEndpoint {
  path: string;
  method: 'get' | 'post' | 'put' | 'delete' | 'patch';
  operationId: string;
  summary?: string;
  parameters?: Array<{
    name: string;
    in: 'query' | 'path' | 'header';
    schema?: { type: string };
  }>;
  requestBody?: {
    content: {
      'application/json': {
        schema: Record<string, unknown>;
      };
    };
  };
  responses: Record<string, { description: string; content?: Record<string, unknown> }>;
}

export interface OpenAPISpec {
  openapi: string;
  info: {
    title: string;
    version: string;
  };
  paths: Record<string, Record<string, OpenAPIEndpoint>>;
  components?: {
    schemas: Record<string, Record<string, unknown>>;
  };
}

export interface ClientGeneratorConfig extends GeneratorConfig {
  spec: OpenAPISpec;
  clientName: string;
  baseUrl?: string;
  includeInterceptors?: boolean;
  includeErrorHandling?: boolean;
  basePath?: string;
}

export class OpenAPIClientGenerator extends BaseGenerator {
  private config!: ClientGeneratorConfig;

  constructor(config: Partial<ClientGeneratorConfig> = {}) {
    super(config);
    this.config = {
      language: 'typescript',
      includeTests: true,
      includeComments: true,
      spec: { openapi: '3.0.0', info: { title: '', version: '' }, paths: {} },
      clientName: 'ApiClient',
      baseUrl: 'http://localhost:3000/api',
      includeInterceptors: true,
      includeErrorHandling: true,
      basePath: 'src/client',
      formatting: {
        indentation: 'spaces',
        indentSize: 2,
        semicolons: true,
        trailingComma: 'es5',
      },
      ...config,
    } as ClientGeneratorConfig;
  }

  protected validate(): ValidationError[] {
    const errors: ValidationError[] = [];

    if (!this.config.spec || !this.config.spec.paths) {
      errors.push({
        field: 'spec',
        message: 'Valid OpenAPI spec is required',
        type: 'required',
      });
    }

    if (!this.config.clientName || !/^[a-zA-Z][a-zA-Z0-9]*$/.test(this.config.clientName)) {
      errors.push({
        field: 'clientName',
        message: 'Invalid client name',
        type: 'invalid',
      });
    }

    return errors;
  }

  protected async generate(): Promise<void> {
    const clientContent = this.generateClient();
    const typesContent = this.generateTypes();
    const hooksContent = this.generateHooks();

    const clientName = this.camelCase(this.config.clientName);

    this.addFile(
      `${this.config.basePath}/${clientName}.ts`,
      clientContent,
      'API client'
    );
    this.addFile(
      `${this.config.basePath}/types.ts`,
      typesContent,
      'API types'
    );
    this.addFile(
      `${this.config.basePath}/hooks.ts`,
      hooksContent,
      'React hooks'
    );

    if (this.config.includeTests) {
      const testContent = this.generateTest();
      this.addFile(
        `src/__tests__/client/${clientName}.test.ts`,
        testContent,
        'Client tests'
      );
    }
  }

  private generateClient(): string {
    const indent = this.getIndent();
    const clientName = this.camelCase(this.config.clientName);
    const className = this.toPascalCase(this.config.clientName);

    let content = '';

    content += `import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';\n\n`;

    content += this.generateJsDoc(`${className} - API Client`, {
      description: `Generated from OpenAPI spec: ${this.config.spec.info.title}`,
    });

    content += `export class ${className} {\n`;
    content += `${indent}private axiosInstance: AxiosInstance;\n\n`;

    // Constructor
    content += `${indent}constructor(baseURL: string = '${this.config.baseUrl}', token?: string) {\n`;
    content += `${indent}${indent}this.axiosInstance = axios.create({\n`;
    content += `${indent}${indent}${indent}baseURL,\n`;
    content += `${indent}${indent}${indent}headers: {\n`;
    content += `${indent}${indent}${indent}${indent}'Content-Type': 'application/json',\n`;
    content += `${indent}${indent}${indent}${indent}...(token && { 'Authorization': \`Bearer \${token}\` }),\n`;
    content += `${indent}${indent}${indent}},\n`;
    content += `${indent}${indent}}${this.config.includeInterceptors ? `);\n${this.generateInterceptors(indent)}` : `);\n`}`;
    content += `${indent}}\n\n`;

    // Set token method
    content += `${indent}setAuthToken(token: string): void {\n`;
    content += `${indent}${indent}this.axiosInstance.defaults.headers.common['Authorization'] = \`Bearer \${token}\`;\n`;
    content += `${indent}}\n\n`;

    // Clear token method
    content += `${indent}clearAuthToken(): void {\n`;
    content += `${indent}${indent}delete this.axiosInstance.defaults.headers.common['Authorization'];\n`;
    content += `${indent}}\n\n`;

    // Generate endpoint methods
    Object.entries(this.config.spec.paths).forEach(([path, methods]) => {
      Object.entries(methods).forEach(([method, endpoint]) => {
        if (typeof endpoint === 'object' && 'operationId' in endpoint) {
          content += this.generateEndpointMethod(endpoint as OpenAPIEndpoint, indent);
        }
      });
    });

    content += `}\n\n`;
    content += `export const ${clientName} = new ${className}();\n`;

    return this.formatContent(content);
  }

  private generateEndpointMethod(endpoint: OpenAPIEndpoint, indent: string): string {
    const methodName = this.camelCase(endpoint.operationId);
    const params = endpoint.parameters || [];
    const hasRequestBody = !!endpoint.requestBody;
    const responseType = this.extractResponseType(endpoint);

    let content = '';

    content += this.generateJsDoc(endpoint.summary || `Call ${endpoint.operationId}`, {
      async: 'true',
      returns: `Promise<${responseType}>`,
    });

    // Build parameters
    let paramStr = '';
    if (params.length > 0 || hasRequestBody) {
      paramStr = 'params: { ';
      params.forEach((p) => {
        const type = p.schema?.type || 'string';
        paramStr += `${p.name}?: ${type}, `;
      });
      if (hasRequestBody) {
        paramStr += `body?: any`;
      }
      paramStr += ' }';
    }

    content += `${indent}async ${methodName}(${paramStr}): Promise<${responseType}> {\n`;
    content += `${indent}${indent}try {\n`;

    // Build URL with path parameters
    let urlStr = `'${endpoint.path}'`;
    params.filter((p) => p.in === 'path').forEach((p) => {
      urlStr = urlStr.replace(`{${p.name}}`, `\${params?.${p.name}}`);
    });

    const methodUpper = endpoint.method.toUpperCase();
    const axiosMethod = endpoint.method === 'get' || endpoint.method === 'delete' ? 'delete' : endpoint.method;

    if (axiosMethod === 'get') {
      content += `${indent}${indent}${indent}const response = await this.axiosInstance.get<${responseType}>(\n`;
      content += `${indent}${indent}${indent}${indent}${urlStr},\n`;
      if (params.filter((p) => p.in === 'query').length > 0) {
        content += `${indent}${indent}${indent}${indent}{ params: { `;
        content += params.filter((p) => p.in === 'query').map((p) => `${p.name}: params?.${p.name}`).join(', ');
        content += ` } }\n`;
      }
      content += `${indent}${indent}${indent});\n`;
    } else if (axiosMethod === 'delete') {
      content += `${indent}${indent}${indent}const response = await this.axiosInstance.delete<${responseType}>(\n`;
      content += `${indent}${indent}${indent}${indent}${urlStr}\n`;
      content += `${indent}${indent}${indent});\n`;
    } else {
      content += `${indent}${indent}${indent}const response = await this.axiosInstance.${axiosMethod}<${responseType}>(\n`;
      content += `${indent}${indent}${indent}${indent}${urlStr},\n`;
      content += `${indent}${indent}${indent}${indent}params?.body\n`;
      content += `${indent}${indent}${indent});\n`;
    }

    content += `${indent}${indent}${indent}return response.data;\n`;
    content += `${indent}${indent}} catch (error) {\n`;
    if (this.config.includeErrorHandling) {
      content += `${indent}${indent}${indent}console.error('${methodName} error:', error);\n`;
    }
    content += `${indent}${indent}${indent}throw error;\n`;
    content += `${indent}${indent}}\n`;
    content += `${indent}}\n\n`;

    return content;
  }

  private generateInterceptors(indent: string): string {
    let content = '';
    content += `${indent}${indent}// Request interceptor\n`;
    content += `${indent}${indent}this.axiosInstance.interceptors.request.use(\n`;
    content += `${indent}${indent}${indent}(config) => {\n`;
    content += `${indent}${indent}${indent}${indent}// Add custom headers or modify request\n`;
    content += `${indent}${indent}${indent}${indent}return config;\n`;
    content += `${indent}${indent}${indent}},\n`;
    content += `${indent}${indent}${indent}(error) => Promise.reject(error)\n`;
    content += `${indent}${indent});\n\n`;

    content += `${indent}${indent}// Response interceptor\n`;
    content += `${indent}${indent}this.axiosInstance.interceptors.response.use(\n`;
    content += `${indent}${indent}${indent}(response) => response,\n`;
    content += `${indent}${indent}${indent}(error) => {\n`;
    content += `${indent}${indent}${indent}${indent}// Handle errors globally\n`;
    content += `${indent}${indent}${indent}${indent}return Promise.reject(error);\n`;
    content += `${indent}${indent}${indent}}\n`;
    content += `${indent}${indent});\n`;

    return content;
  }

  private generateTypes(): string {
    let content = '';

    content += `/**\n`;
    content += ` * Generated types from OpenAPI spec\n`;
    content += ` */\n\n`;

    // Generate types from schemas
    if (this.config.spec.components?.schemas) {
      Object.entries(this.config.spec.components.schemas).forEach(([name, schema]) => {
        content += `export interface ${this.toPascalCase(name)} {\n`;
        // Simple type generation - in practice would need proper schema parsing
        content += `  [key: string]: any;\n`;
        content += `}\n\n`;
      });
    }

    // Generate endpoint response types
    const responseTypes = new Set<string>();
    Object.entries(this.config.spec.paths).forEach(([path, methods]) => {
      Object.entries(methods).forEach(([method, endpoint]) => {
        if (typeof endpoint === 'object' && 'operationId' in endpoint) {
          const responseType = this.extractResponseType(endpoint as OpenAPIEndpoint);
          responseTypes.add(responseType);
        }
      });
    });

    return this.formatContent(content);
  }

  private generateHooks(): string {
    let content = '';

    content += `import { useQuery, useMutation, UseQueryResult, UseMutationResult } from '@tanstack/react-query';\n`;
    content += `import { ${this.toPascalCase(this.config.clientName)} } from './${this.camelCase(this.config.clientName)}';\n\n`;

    content += `/**\n`;
    content += ` * Generated React hooks for API endpoints\n`;
    content += ` */\n\n`;

    // Generate hooks for each endpoint
    Object.entries(this.config.spec.paths).forEach(([path, methods]) => {
      Object.entries(methods).forEach(([method, endpoint]) => {
        if (typeof endpoint === 'object' && 'operationId' in endpoint && method === 'get') {
          const ep = endpoint as OpenAPIEndpoint;
          const hookName = `use${this.toPascalCase(ep.operationId)}`;
          const methodName = this.camelCase(ep.operationId);
          const responseType = this.extractResponseType(ep);

          content += `export function ${hookName}(${ep.parameters?.length ? 'params?: any' : ''}): UseQueryResult<${responseType}> {\n`;
          content += `${this.getIndent()}return useQuery({\n`;
          content += `${this.getIndent()}${this.getIndent()}queryKey: ['${methodName}'${ep.parameters?.length ? ', params' : ''}],\n`;
          content += `${this.getIndent()}${this.getIndent()}queryFn: () => ${this.camelCase(this.config.clientName)}.${methodName}(${ep.parameters?.length ? '{ params }' : ''}),\n`;
          content += `${this.getIndent()}});\n`;
          content += `}\n\n`;
        }
      });
    });

    return this.formatContent(content);
  }

  private generateTest(): string {
    const clientName = this.camelCase(this.config.clientName);
    const className = this.toPascalCase(this.config.clientName);

    let content = '';

    content += `import { describe, it, expect, beforeEach } from '@jest/globals';\n`;
    content += `import { ${className} } from '../../client/${clientName}';\n\n`;

    content += `describe('${className}', () => {\n`;
    content += `${this.getIndent()}let client: ${className};\n\n`;

    content += `${this.getIndent()}beforeEach(() => {\n`;
    content += `${this.getIndent()}${this.getIndent()}client = new ${className}();\n`;
    content += `${this.getIndent()}});\n\n`;

    content += `${this.getIndent()}it('should initialize', () => {\n`;
    content += `${this.getIndent()}${this.getIndent()}expect(client).toBeDefined();\n`;
    content += `${this.getIndent()}});\n`;

    content += `});\n`;

    return this.formatContent(content);
  }

  private extractResponseType(endpoint: OpenAPIEndpoint): string {
    const response200 = endpoint.responses['200'];
    if (response200?.content?.['application/json']) {
      return 'any'; // Would need proper schema parsing
    }
    return 'any';
  }

  private camelCase(str: string): string {
    return str.replace(/([A-Z])/g, (g) => g[0].toLowerCase()).replace(/_([a-z])/g, (g) => g[1].toUpperCase());
  }

  private toPascalCase(str: string): string {
    return str
      .split(/[\s_-]+/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join('');
  }
}
