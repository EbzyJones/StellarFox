/**
 * Database Schema Generator
 * Generates Drizzle ORM table schemas with indexes, constraints, and relationships
 */

import { BaseGenerator, GeneratorOptions } from './base.generator';
import path from 'path';

export interface ColumnDefinition {
  name: string;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'date' | 'timestamp' | 'json' | 'uuid';
  required?: boolean;
  unique?: boolean;
  default?: string | number | boolean;
  references?: { table: string; column: string };
  maxLength?: number;
  unsigned?: boolean;
}

export interface SchemaConfig {
  tableName: string; // snake_case
  columns: ColumnDefinition[];
  indexes?: Array<{
    columns: string[];
    unique?: boolean;
    name?: string;
  }>;
  timestamps?: boolean; // Add created_at, updated_at
}

export class DatabaseSchemaGenerator extends BaseGenerator {
  async generate(config: SchemaConfig): Promise<void> {
    this.validateRequired(config, ['tableName', 'columns']);

    const pascalName = this.toPascalCase(config.tableName);

    // Generate schema
    const schemaContent = this.generateSchema(config, pascalName);
    await this.writeFile(
      path.join(this.outputDir, `src/db/schema.ts`),
      schemaContent
    );
    this.registerFile({
      path: `src/db/schema.ts`,
      content: schemaContent,
      type: 'schema',
    });

    // Generate migration template
    const migrationContent = this.generateMigration(config);
    await this.writeFile(
      path.join(
        this.outputDir,
        `backend/migrations/${Date.now()}_create_${config.tableName}.sql`
      ),
      migrationContent
    );
    this.registerFile({
      path: `backend/migrations/${Date.now()}_create_${config.tableName}.sql`,
      content: migrationContent,
      type: 'schema',
    });

    // Generate repository template
    const repositoryContent = this.generateRepository(config, pascalName);
    await this.writeFile(
      path.join(this.outputDir, `src/repositories/${pascalName}Repository.ts`),
      repositoryContent
    );
    this.registerFile({
      path: `src/repositories/${pascalName}Repository.ts`,
      content: repositoryContent,
      type: 'controller',
    });
  }

  private generateSchema(config: SchemaConfig, pascalName: string): string {
    // Add timestamps if enabled
    const columns = [...config.columns];
    if (config.timestamps) {
      columns.push(
        {
          name: 'created_at',
          type: 'timestamp',
          required: true,
          default: 'now()',
        },
        {
          name: 'updated_at',
          type: 'timestamp',
          required: true,
          default: 'now()',
        }
      );
    }

    // Build column definitions
    const columnDefs = columns
      .map((col) => {
        let def = `    ${col.name}: ${this.getDrizzleType(col)}`;

        // Add modifiers
        if (col.unique) def += ".unique()";
        if (col.required) def += ".notNull()";
        if (col.default) {
          if (typeof col.default === 'string' && col.default === 'now()') {
            def += ".defaultNow()";
          } else {
            def += `.default(${JSON.stringify(col.default)})`;
          }
        }
        if (col.references) {
          def += `.references(() => ${this.toPascalCase(col.references.table)}.${col.references.column})`;
        }

        def += ",";
        return def;
      })
      .join('\n');

    // Build indexes
    const indexLines = (config.indexes || [])
      .map((idx, i) => {
        const indexName = idx.name || `idx_${config.tableName}_${idx.columns.join('_')}`;
        const unique = idx.unique ? 'uniqueIndex' : 'index';
        return `    ${unique}('${indexName}').on(${idx.columns.map((c) => `table.${c}`).join(', ')})`;
      })
      .join(',\n');

    const indexSection = indexLines
      ? `,\n  (table) => [${indexLines}]`
      : '';

    // Find primary key
    const primaryKey = columns.find((c) => c.name === 'id');
    const pkLine = primaryKey ? `${primaryKey.name}: ${this.getDrizzleType(primaryKey)}.primaryKey(),` : '';

    return `import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  numeric,
  uuid,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

export const ${this.camelToSnake(config.tableName)} = pgTable(
  '${config.tableName}',
  {
${columnDefs}
  }${indexSection}
);

export type ${pascalName} = typeof ${this.camelToSnake(config.tableName)}.$inferSelect;
export type New${pascalName} = typeof ${this.camelToSnake(config.tableName)}.$inferInsert;
`;
  }

  private generateMigration(config: SchemaConfig): string {
    const columnDefs = config.columns
      .map((col) => {
        let def = `  ${col.name} ${this.getSqlType(col)}`;
        if (col.required) def += " NOT NULL";
        if (col.unique) def += " UNIQUE";
        if (col.default) def += ` DEFAULT ${col.default}`;
        return def;
      })
      .join(',\n');

    const indexes = (config.indexes || [])
      .map((idx) => {
        const indexName = idx.name || `idx_${config.tableName}_${idx.columns.join('_')}`;
        const unique = idx.unique ? 'UNIQUE' : '';
        return `CREATE ${unique} INDEX ${indexName} ON ${config.tableName}(${idx.columns.join(', ')});`;
      })
      .join('\n');

    return `-- Create ${config.tableName} table
CREATE TABLE ${config.tableName} (
${columnDefs}
);

-- Create indexes
${indexes}

-- Comments
COMMENT ON TABLE ${config.tableName} IS 'Table for storing ${config.tableName} data';
`;
  }

  private generateRepository(config: SchemaConfig, pascalName: string): string {
    const tableName = this.camelToSnake(config.tableName);

    return `import { db } from '../db';
import { ${tableName}, ${pascalName}, New${pascalName} } from '../db/schema';
import { eq, desc, limit, offset } from 'drizzle-orm';

export class ${pascalName}Repository {
  async create(data: New${pascalName}): Promise<${pascalName}> {
    const [result] = await db
      .insert(${tableName})
      .values(data)
      .returning();
    return result;
  }

  async findById(id: number): Promise<${pascalName} | null> {
    const [result] = await db
      .select()
      .from(${tableName})
      .where(eq(${tableName}.id, id));
    return result || null;
  }

  async findAll(limit_val?: number, offset_val?: number): Promise<${pascalName}[]> {
    let query = db.select().from(${tableName});

    if (limit_val) {
      query = query.limit(limit_val);
    }
    if (offset_val) {
      query = query.offset(offset_val);
    }

    return query;
  }

  async update(id: number, data: Partial<${pascalName}>): Promise<${pascalName}> {
    const [result] = await db
      .update(${tableName})
      .set(data)
      .where(eq(${tableName}.id, id))
      .returning();
    return result;
  }

  async delete(id: number): Promise<void> {
    await db
      .delete(${tableName})
      .where(eq(${tableName}.id, id));
  }

  async count(): Promise<number> {
    const [result] = await db
      .select({ count: 1 })
      .from(${tableName});
    return result?.count || 0;
  }
}

export const ${camelToSnake(pascalName)}Repository = new ${pascalName}Repository();
`;
  }

  private getDrizzleType(col: ColumnDefinition): string {
    const typeMap: Record<string, string> = {
      string: 'text',
      number: 'numeric',
      integer: 'integer',
      boolean: 'boolean',
      date: 'date',
      timestamp: 'timestamp',
      json: 'jsonb',
      uuid: 'uuid',
    };

    const baseType = typeMap[col.type] || 'text';
    const isId = col.name === 'id';

    if (isId && col.type === 'integer') return 'serial';
    if (isId && col.type === 'uuid') return "uuid({ mode: 'string' })";

    return `${baseType}()`;
  }

  private getSqlType(col: ColumnDefinition): string {
    const typeMap: Record<string, string> = {
      string: 'VARCHAR(255)',
      number: 'NUMERIC(18,8)',
      integer: 'INTEGER',
      boolean: 'BOOLEAN',
      date: 'DATE',
      timestamp: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
      json: 'JSONB',
      uuid: 'UUID',
    };

    return typeMap[col.type] || 'VARCHAR(255)';
  }

  private camelToSnake(str: string): string {
    return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`).toLowerCase();
  }
}
