/**
 * OpenAPI Client Generator
 * Generates TypeScript API clients from OpenAPI/Swagger specs
 * Pattern: Axios-based with proper typing and error handling
 */

import { BaseGenerator, GeneratorOptions } from './base.generator';
import path from 'path';

export interface OpenAPISpec {
  openapi: string;
  info: {
    title: string;
    version: string;
    description?: string;
  };
  servers?: Array<{ url: string; description?: string }>;
  paths: Record<
    string,
    Record<
      string,
      {
        summary?: string;
        description?: string;
        parameters?: Array<{
          name: string;
          in: 'path' | 'query' | 'header';
          required?: boolean;
          schema: { type: string };
        }>;
        requestBody?: {
          content: {
            'application/json': { schema: any };
          };
        };
        responses: Record<
          string,
          {
            description: string;
            content?: { 'application/json': { schema: any } };
          }
        >;
      }
    >
  >;
}

export class OpenAPIClientGenerator extends BaseGenerator {
  async generate(spec: OpenAPISpec, clientName?: string): Promise<void> {
    this.validateRequired(spec, ['openapi', 'paths']);

    const name = clientName || this.toPascalCase(spec.info.title);
    const baseUrl = spec.servers?.[0]?.url || 'http://localhost:3000';

    // Generate types from schemas
    const typesContent = this.generateTypes(spec, name);
    await this.writeFile(
      path.join(this.outputDir, `src/api/clients/${name}.types.ts`),
      typesContent
    );
    this.registerFile({
      path: `src/api/clients/${name}.types.ts`,
      content: typesContent,
      type: 'client',
    });

    // Generate client class
    const clientContent = this.generateClient(spec, name, baseUrl);
    await this.writeFile(
      path.join(this.outputDir, `src/api/clients/${name}Client.ts`),
      clientContent
    );
    this.registerFile({
      path: `src/api/clients/${name}Client.ts`,
      content: clientContent,
      type: 'client',
    });

    // Generate hooks (React)
    const hooksContent = this.generateHooks(spec, name);
    await this.writeFile(
      path.join(this.outputDir, `frontend/src/hooks/use${name}.ts`),
      hooksContent
    );
    this.registerFile({
      path: `frontend/src/hooks/use${name}.ts`,
      content: hooksContent,
      type: 'client',
    });
  }

  private generateTypes(spec: OpenAPISpec, name: string): string {
    const schemas = this.extractSchemas(spec);

    const typeDefinitions = Object.entries(schemas)
      .map(([typeName, schema]) => {
        return this.generateTypeFromSchema(typeName, schema);
      })
      .join('\n\n');

    return `/**
 * Auto-generated types from OpenAPI spec: ${spec.info.title}
 * Version: ${spec.info.version}
 */

${typeDefinitions}
`;
  }

  private generateClient(spec: OpenAPISpec, name: string, baseUrl: string): string {
    const methods = this.generateClientMethods(spec, name);

    return `import axios, { AxiosInstance, AxiosError } from 'axios';
import * as Types from './${name}.types';

export class ${name}Client {
  private axiosInstance: AxiosInstance;
  private baseUrl: string;

  constructor(baseUrl: string = '${baseUrl}', token?: string) {
    this.baseUrl = baseUrl;
    this.axiosInstance = axios.create({
      baseURL: baseUrl,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: \`Bearer \${token}\` }),
      },
    });

    // Add error interceptor
    this.axiosInstance.interceptors.response.use(
      (response) => response,
      (error: AxiosError) => {
        console.error('API Error:', error.response?.status, error.response?.data);
        return Promise.reject(error);
      }
    );
  }

  setToken(token: string): void {
    this.axiosInstance.defaults.headers.common['Authorization'] = \`Bearer \${token}\`;
  }

  clearToken(): void {
    delete this.axiosInstance.defaults.headers.common['Authorization'];
  }

${methods}
}

export default new ${name}Client();
`;
  }

  private generateClientMethods(spec: OpenAPISpec, name: string): string {
    const methods: string[] = [];

    Object.entries(spec.paths).forEach(([path, pathItem]) => {
      Object.entries(pathItem).forEach(([method, operation]: [string, any]) => {
        if (
          !['get', 'post', 'put', 'delete', 'patch'].includes(method.toLowerCase())
        ) {
          return;
        }

        const methodName = this.generateMethodName(operation.operationId || '', path, method);
        const params = this.extractParamsFromPath(path);
        const queryParams = operation.parameters?.filter((p: any) => p.in === 'query') || [];
        const pathParams = operation.parameters?.filter((p: any) => p.in === 'path') || [];

        const paramStr = this.generateParamString(pathParams, queryParams, operation);
        const pathStr = this.generatePathString(path, params);
        const responseType = this.extractResponseType(operation);

        methods.push(`
  /**
   * ${operation.summary || operation.description || methodName}
   * \${method.toUpperCase()} ${path}
   */
  async ${methodName}(${paramStr}): Promise<${responseType}> {
    const response = await this.axiosInstance.${method.toLowerCase()}<${responseType}>(\`${pathStr}\`${
          operation.requestBody ? ', data' : ''
        });
    return response.data;
  }
`);
      });
    });

    return methods.join('\n');
  }

  private generateHooks(spec: OpenAPISpec, name: string): string {
    const hooks: string[] = [];

    Object.entries(spec.paths).forEach(([path, pathItem]) => {
      Object.entries(pathItem).forEach(([method, operation]: [string, any]) => {
        if (method.toLowerCase() !== 'get') return;

        const hookName = `use${this.toPascalCase(operation.operationId || path.replace(/\//g, '-'))}`;
        const responseType = this.extractResponseType(operation);

        hooks.push(`
export function ${hookName}() {
  const [data, setData] = React.useState<${responseType} | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<Error | null>(null);

  React.useEffect(() => {
    setLoading(true);
    client.${operation.operationId}()
      .then(setData)
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  return { data, loading, error };
}
`);
      });
    });

    return `import React from 'react';
import client from '../clients/${name}Client';
import * as Types from '../clients/${name}.types';

${hooks.join('\n')}
`;
  }

  private extractSchemas(spec: OpenAPISpec): Record<string, any> {
    const schemas: Record<string, any> = {};

    // Extract from components.schemas
    if (spec.info && typeof spec.info === 'object') {
      // Add basic response schemas
      schemas['PaginatedResponse'] = {
        type: 'object',
        properties: {
          data: { type: 'array' },
          total: { type: 'integer' },
          page: { type: 'integer' },
        },
      };

      schemas['ErrorResponse'] = {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          message: { type: 'string' },
          errors: { type: 'object' },
        },
      };
    }

    return schemas;
  }

  private generateTypeFromSchema(typeName: string, schema: any): string {
    if (schema.type === 'object') {
      const properties = Object.entries(schema.properties || {})
        .map(([propName, prop]: [string, any]) => {
          const type = this.getTypeScriptType(prop);
          const required = schema.required?.includes(propName) ? '' : '?';
          return `  ${propName}${required}: ${type};`;
        })
        .join('\n');

      return `export interface ${typeName} {
${properties}
}`;
    }

    if (schema.type === 'array') {
      const itemType = this.getTypeScriptType(schema.items);
      return `export type ${typeName} = ${itemType}[];`;
    }

    return `export type ${typeName} = ${this.getTypeScriptType(schema)};`;
  }

  private getTypeScriptType(schema: any): string {
    if (!schema) return 'any';

    if (schema.type === 'string') return 'string';
    if (schema.type === 'number') return 'number';
    if (schema.type === 'integer') return 'number';
    if (schema.type === 'boolean') return 'boolean';
    if (schema.type === 'array') return `${this.getTypeScriptType(schema.items)}[]`;
    if (schema.type === 'object') return 'Record<string, any>';

    if (schema.$ref) {
      return schema.$ref.split('/').pop() || 'any';
    }

    return 'any';
  }

  private generateMethodName(operationId: string, path: string, method: string): string {
    if (operationId) {
      return this.snakeToCamel(operationId);
    }

    const resource = path.split('/')[1] || 'resource';
    const action = method === 'get' ? 'get' : method === 'post' ? 'create' : 'update';
    return `${action}${this.toPascalCase(resource)}`;
  }

  private extractParamsFromPath(path: string): string[] {
    const regex = /{(\w+)}/g;
    const matches: string[] = [];
    let match;
    while ((match = regex.exec(path)) !== null) {
      matches.push(match[1]);
    }
    return matches;
  }

  private generateParamString(
    pathParams: any[],
    queryParams: any[],
    operation: any
  ): string {
    const parts: string[] = [];

    pathParams.forEach((param) => {
      parts.push(`${param.name}: string | number`);
    });

    if (operation.requestBody) {
      parts.push('data: any');
    }

    if (queryParams.length > 0) {
      const queryFields = queryParams
        .map((p) => `${p.name}?: any`)
        .join(', ');
      parts.push(`query?: { ${queryFields} }`);
    }

    return parts.length > 0 ? parts.join(', ') : '';
  }

  private generatePathString(path: string, params: string[]): string {
    let result = path;
    params.forEach((param) => {
      result = result.replace(`{${param}}`, `\${${param}}`);
    });
    return `\`${result}\``;
  }

  private extractResponseType(operation: any): string {
    const successResponse = operation.responses['200'] || operation.responses['201'];
    if (successResponse?.content?.['application/json']?.schema) {
      return 'any'; // Would parse schema here
    }
    return 'any';
  }
}
