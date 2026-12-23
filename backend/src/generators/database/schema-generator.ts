/**
 * Database Schema Generator - creates Drizzle ORM schema
 */

import { BaseGenerator } from '../core/base-generator.js';
import { GeneratorConfig, ValidationError } from '../core/types.js';

export type FieldType = 'string' | 'number' | 'boolean' | 'date' | 'json' | 'uuid' | 'text';

export interface Field {
  name: string;
  type: FieldType;
  nullable?: boolean;
  unique?: boolean;
  primaryKey?: boolean;
  default?: string | number | boolean;
  references?: {
    table: string;
    column: string;
  };
}

export interface SchemaConfig extends GeneratorConfig {
  tableName: string;
  displayName: string;
  description?: string;
  fields: Field[];
  timestamps?: boolean; // Add createdAt, updatedAt
  softDelete?: boolean; // Add deletedAt
  basePath?: string;
}

export class SchemaGenerator extends BaseGenerator {
  private config!: SchemaConfig;

  constructor(config: Partial<SchemaConfig> = {}) {
    super(config);
    this.config = {
      language: 'typescript',
      includeTests: false,
      includeComments: true,
      displayName: '',
      fields: [],
      timestamps: true,
      softDelete: false,
      basePath: 'src/db',
      formatting: {
        indentation: 'spaces',
        indentSize: 2,
        semicolons: true,
        trailingComma: 'es5',
      },
      ...config,
    } as SchemaConfig;
  }

  protected validate(): ValidationError[] {
    const errors: ValidationError[] = [];

    if (!this.config.tableName || !/^[a-z_][a-z0-9_]*$/.test(this.config.tableName)) {
      errors.push({
        field: 'tableName',
        message: 'Must be lowercase with underscores, start with letter',
        type: 'invalid',
      });
    }

    if (!this.config.displayName) {
      errors.push({
        field: 'displayName',
        message: 'Display name is required',
        type: 'required',
      });
    }

    if (!this.config.fields || this.config.fields.length === 0) {
      errors.push({
        field: 'fields',
        message: 'At least one field is required',
        type: 'required',
      });
    }

    // Validate field names
    this.config.fields?.forEach((field) => {
      if (!field.name || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(field.name)) {
        errors.push({
          field: `fields.${field.name}`,
          message: 'Invalid field name',
          type: 'invalid',
        });
      }
    });

    return errors;
  }

  protected async generate(): Promise<void> {
    const schemaContent = this.generateSchema();
    const repositoryContent = this.generateRepository();
    const typesContent = this.generateTypes();

    const tableName = this.config.tableName;
    const displayName = this.toPascalCase(this.config.displayName);

    const schemaPath = `${this.config.basePath}/schema/${tableName}.ts`;
    const repositoryPath = `src/repositories/${tableName}.repository.ts`;
    const typesPath = `src/types/${tableName}.types.ts`;

    this.addFile(schemaPath, schemaContent, 'Drizzle ORM schema definition');
    this.addFile(repositoryPath, repositoryContent, 'Repository for data access');
    this.addFile(typesPath, typesContent, 'TypeScript types');

    if (this.config.includeTests) {
      const testContent = this.generateTest();
      this.addFile(
        `src/__tests__/repositories/${tableName}.test.ts`,
        testContent,
        'Repository tests'
      );
    }
  }

  private generateSchema(): string {
    const indent = this.getIndent();
    const tableName = this.config.tableName;
    const typeName = this.toPascalCase(this.config.displayName);

    let content = '';

    content += this.generateJsDoc(`${tableName} table schema`, {
      description: this.config.description || `Schema for ${this.config.displayName}`,
    });

    content += `import { pgTable, text, integer, boolean, timestamp, uuid, serial, varchar, jsonb } from 'drizzle-orm/pg-core';\n`;
    content += `import { relations } from 'drizzle-orm';\n\n`;

    content += `export const ${tableName}Table = pgTable('${tableName}', {\n`;

    // Add ID field if not present
    if (!this.config.fields.some((f) => f.primaryKey)) {
      content += `${indent}id: uuid('id').primaryKey().defaultRandom(),\n`;
    }

    // Add fields
    this.config.fields.forEach((field) => {
      const fieldDef = this.generateFieldDefinition(field);
      content += `${indent}${fieldDef},\n`;
    });

    // Add timestamps
    if (this.config.timestamps) {
      content += `${indent}createdAt: timestamp('created_at').defaultNow().notNull(),\n`;
      content += `${indent}updatedAt: timestamp('updated_at').defaultNow(),\n`;
    }

    // Add soft delete
    if (this.config.softDelete) {
      content += `${indent}deletedAt: timestamp('deleted_at'),\n`;
    }

    content += `});\n\n`;

    // Export type
    content += `export type ${typeName} = typeof ${tableName}Table.$inferSelect;\n`;
    content += `export type ${typeName}Insert = typeof ${tableName}Table.$inferInsert;\n`;

    return this.formatContent(content);
  }

  private generateFieldDefinition(field: Field): string {
    let definition = `${field.name}: `;

    // Field type mapping
    switch (field.type) {
      case 'string':
        definition += `varchar('${field.name}', { length: 255 })`;
        break;
      case 'text':
        definition += `text('${field.name}')`;
        break;
      case 'number':
        definition += `integer('${field.name}')`;
        break;
      case 'boolean':
        definition += `boolean('${field.name}')`;
        break;
      case 'date':
        definition += `timestamp('${field.name}')`;
        break;
      case 'uuid':
        definition += `uuid('${field.name}')`;
        break;
      case 'json':
        definition += `jsonb('${field.name}')`;
        break;
      default:
        definition += `text('${field.name}')`;
    }

    // Modifiers
    if (field.primaryKey) {
      definition += '.primaryKey()';
    }
    if (!field.nullable) {
      definition += '.notNull()';
    }
    if (field.unique) {
      definition += '.unique()';
    }
    if (field.default !== undefined) {
      const defaultValue =
        typeof field.default === 'string' ? `'${field.default}'` : field.default;
      definition += `.default(${defaultValue})`;
    }
    if (field.references) {
      definition += `.references(() => ${field.references.table}Table.${field.references.column})`;
    }

    return definition;
  }

  private generateRepository(): string {
    const indent = this.getIndent();
    const tableName = this.config.tableName;
    const typeName = this.toPascalCase(this.config.displayName);
    const className = `${typeName}Repository`;

    let content = '';

    content += this.generateJsDoc(`${typeName} Repository`, {
      description: `Handles database operations for ${this.config.displayName}`,
    });

    content += `import { db } from '../db/client.js';\n`;
    content += `import { ${tableName}Table, ${typeName}, ${typeName}Insert } from '../db/schema/${tableName}.js';\n`;
    content += `import { eq, and } from 'drizzle-orm';\n\n`;

    content += `export class ${className} {\n`;

    // Create
    content += `${indent}${this.generateJsDoc('Create a new record', {
      async: 'true',
      param: 'data - Record data',
      returns: 'Promise<Record>',
    })}`;
    content += `${indent}async create(data: ${typeName}Insert): Promise<${typeName}> {\n`;
    content += `${indent}${indent}const result = await db.insert(${tableName}Table).values(data).returning();\n`;
    content += `${indent}${indent}return result[0];\n`;
    content += `${indent}}\n\n`;

    // Find by ID
    content += `${indent}${this.generateJsDoc('Find record by ID', {
      async: 'true',
      param: 'id - Record ID',
      returns: 'Promise<Record | undefined>',
    })}`;
    content += `${indent}async findById(id: string): Promise<${typeName} | undefined> {\n`;
    content += `${indent}${indent}const result = await db.select().from(${tableName}Table).where(eq(${tableName}Table.id, id)).limit(1);\n`;
    content += `${indent}${indent}return result[0];\n`;
    content += `${indent}}\n\n`;

    // Find all
    content += `${indent}${this.generateJsDoc('Find all records', {
      async: 'true',
      returns: 'Promise<Record[]>',
    })}`;
    content += `${indent}async findAll(limit: number = 100, offset: number = 0): Promise<${typeName}[]> {\n`;
    content += `${indent}${indent}return db.select().from(${tableName}Table).limit(limit).offset(offset);\n`;
    content += `${indent}}\n\n`;

    // Update
    content += `${indent}${this.generateJsDoc('Update a record', {
      async: 'true',
      param: 'id - Record ID',
      param2: 'data - Partial record data',
      returns: 'Promise<Record | undefined>',
    })}`;
    content += `${indent}async update(id: string, data: Partial<${typeName}Insert>): Promise<${typeName} | undefined> {\n`;
    content += `${indent}${indent}const result = await db.update(${tableName}Table).set(data).where(eq(${tableName}Table.id, id)).returning();\n`;
    content += `${indent}${indent}return result[0];\n`;
    content += `${indent}}\n\n`;

    // Delete
    content += `${indent}${this.generateJsDoc('Delete a record', {
      async: 'true',
      param: 'id - Record ID',
      returns: 'Promise<boolean>',
    })}`;
    content += `${indent}async delete(id: string): Promise<boolean> {\n`;
    content += `${indent}${indent}const result = await db.delete(${tableName}Table).where(eq(${tableName}Table.id, id));\n`;
    content += `${indent}${indent}return true;\n`;
    content += `${indent}}\n\n`;

    // Count
    content += `${indent}${this.generateJsDoc('Count records', {
      async: 'true',
      returns: 'Promise<number>',
    })}`;
    content += `${indent}async count(): Promise<number> {\n`;
    content += `${indent}${indent}const result = await db.select({ count: sql\`count(*)\`.as('count') }).from(${tableName}Table);\n`;
    content += `${indent}${indent}return result[0]?.count ?? 0;\n`;
    content += `${indent}}\n`;

    content += `}\n`;

    return this.formatContent(content);
  }

  private generateTypes(): string {
    const typeName = this.toPascalCase(this.config.displayName);

    let content = '';

    content += this.generateJsDoc(`${typeName} types`, {
      description: `Type definitions for ${this.config.displayName}`,
    });

    content += `export interface ${typeName}DTO {\n`;

    this.config.fields.forEach((field) => {
      const tsType = this.mapFieldType(field.type);
      const optional = field.nullable ? '?' : '';
      content += `${this.getIndent()}${field.name}${optional}: ${tsType};\n`;
    });

    if (this.config.timestamps) {
      content += `${this.getIndent()}createdAt: Date;\n`;
      content += `${this.getIndent()}updatedAt: Date;\n`;
    }

    if (this.config.softDelete) {
      content += `${this.getIndent()}deletedAt?: Date;\n`;
    }

    content += `}\n`;

    return this.formatContent(content);
  }

  private generateTest(): string {
    const tableName = this.config.tableName;
    const typeName = this.toPascalCase(this.config.displayName);
    const className = `${typeName}Repository`;

    let content = '';

    content += `import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';\n`;
    content += `import { ${className} } from '../../repositories/${tableName}.repository.js';\n`;
    content += `import { db } from '../../db/client.js';\n\n`;

    content += `describe('${className}', () => {\n`;
    content += `${this.getIndent()}let repository: ${className};\n\n`;

    content += `${this.getIndent()}beforeEach(() => {\n`;
    content += `${this.getIndent()}${this.getIndent()}repository = new ${className}();\n`;
    content += `${this.getIndent()}});\n\n`;

    content += `${this.getIndent()}it('should create a record', async () => {\n`;
    content += `${this.getIndent()}${this.getIndent()}const result = await repository.create({ /* data */ });\n`;
    content += `${this.getIndent()}${this.getIndent()}expect(result).toBeDefined();\n`;
    content += `${this.getIndent()}${this.getIndent()}expect(result.id).toBeDefined();\n`;
    content += `${this.getIndent()}});\n\n`;

    content += `${this.getIndent()}it('should find record by id', async () => {\n`;
    content += `${this.getIndent()}${this.getIndent()}// TODO: Implement test\n`;
    content += `${this.getIndent()}});\n`;

    content += `});\n`;

    return this.formatContent(content);
  }

  private mapFieldType(fieldType: FieldType): string {
    const mapping: Record<FieldType, string> = {
      string: 'string',
      text: 'string',
      number: 'number',
      boolean: 'boolean',
      date: 'Date',
      uuid: 'string',
      json: 'Record<string, unknown>',
    };
    return mapping[fieldType] || 'unknown';
  }

  private toPascalCase(str: string): string {
    return str
      .split(/[\s_-]+/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join('');
  }
}
