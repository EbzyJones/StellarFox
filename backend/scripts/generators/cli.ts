#!/usr/bin/env node

/**
 * Code Generation CLI
 * Interactive command-line interface for scaffolding code
 * Usage: npx ts-node scripts/generators/cli.ts
 */

import readline from 'readline';
import path from 'path';
import { ApiEndpointGenerator } from './api-endpoint.generator';
import { DatabaseSchemaGenerator } from './database-schema.generator';
import { ReactComponentGenerator } from '../../frontend/scripts/generators/react-component.generator';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function question(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => {
      resolve(answer.trim());
    });
  });
}

function log(message: string, type: 'info' | 'success' | 'error' = 'info'): void {
  const prefix = {
    info: '📝',
    success: '✅',
    error: '❌',
  };
  console.log(`${prefix[type]} ${message}`);
}

async function selectGenerator(): Promise<string> {
  console.log('\n🔧 Code Generator\n');
  console.log('Select generator:');
  console.log('1. API Endpoint (route + handler + test)');
  console.log('2. Database Schema (table + migration + repo)');
  console.log('3. React Component (component + styles + test)');
  console.log('4. API Client (from OpenAPI spec)');
  console.log('0. Exit\n');

  const choice = await question('Enter your choice (0-4): ');
  return choice;
}

async function generateApiEndpoint(): Promise<void> {
  log('Creating API Endpoint...', 'info');

  const name = await question('Resource name (e.g., "users", "markets"): ');
  const resource = await question(
    'Resource class name (e.g., "User", "Market"): '
  );

  const methods = [];
  let addMore = true;

  while (addMore) {
    console.log('\nAdd endpoint:');
    const method = await question(
      'HTTP method (GET/POST/PUT/DELETE/PATCH): '
    );
    const path = await question('Path (e.g., "/", "/:id", "/:id/status"): ');
    const handler = await question('Handler name (e.g., "list", "create"): ');
    const description = await question('Description: ');
    const isProtected = await question('Requires authentication? (y/n): ');

    methods.push({
      method: method.toUpperCase() as 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH',
      path,
      handler,
      description,
      protected: isProtected.toLowerCase() === 'y',
    });

    const more = await question('Add another endpoint? (y/n): ');
    addMore = more.toLowerCase() === 'y';
  }

  try {
    const generator = new ApiEndpointGenerator({
      outputDir: process.cwd(),
      overwrite: true,
    });

    await generator.generate({
      name,
      resource,
      methods,
    });

    log(`API endpoint generated successfully!`, 'success');
    generator.getGeneratedFiles().forEach((file) => {
      log(`  ${file.path}`, 'success');
    });
  } catch (error) {
    log(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
  }
}

async function generateDatabaseSchema(): Promise<void> {
  log('Creating Database Schema...', 'info');

  const tableName = await question('Table name (snake_case, e.g., "user_profiles"): ');
  const withTimestamps = await question('Include timestamps (created_at, updated_at)? (y/n): ');

  const columns = [];
  let addMore = true;

  while (addMore) {
    console.log('\nAdd column:');
    const colName = await question('Column name (snake_case): ');
    const colType = await question(
      'Type (string/number/integer/boolean/date/timestamp/json/uuid): '
    );
    const isRequired = await question('Required? (y/n): ');
    const isUnique = await question('Unique? (y/n): ');

    columns.push({
      name: colName,
      type: colType.toLowerCase() as
        | 'string'
        | 'number'
        | 'integer'
        | 'boolean'
        | 'date'
        | 'timestamp'
        | 'json'
        | 'uuid',
      required: isRequired.toLowerCase() === 'y',
      unique: isUnique.toLowerCase() === 'y',
    });

    const more = await question('Add another column? (y/n): ');
    addMore = more.toLowerCase() === 'y';
  }

  try {
    const generator = new DatabaseSchemaGenerator({
      outputDir: process.cwd(),
      overwrite: true,
    });

    await generator.generate({
      tableName,
      columns,
      timestamps: withTimestamps.toLowerCase() === 'y',
    });

    log(`Database schema generated successfully!`, 'success');
    generator.getGeneratedFiles().forEach((file) => {
      log(`  ${file.path}`, 'success');
    });
  } catch (error) {
    log(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
  }
}

async function generateReactComponent(): Promise<void> {
  log('Creating React Component...', 'info');

  const name = await question('Component name (PascalCase, e.g., "UserCard"): ');
  const type = await question('Type (functional/page, default: functional): ') || 'functional';
  const hasStyles = await question('Generate CSS module? (y/n): ');
  const hasTests = await question('Generate tests? (y/n): ');
  const hasChildren = await question('Accepts children? (y/n): ');

  const props = [];
  const addProps = await question('Add props? (y/n): ');

  if (addProps.toLowerCase() === 'y') {
    let addMore = true;
    while (addMore) {
      console.log('\nAdd prop:');
      const propName = await question('Prop name: ');
      const propType = await question(
        'Type (string/number/boolean/object/array/custom type): '
      );
      const isRequired = await question('Required? (y/n): ');
      const description = await question('Description: ');

      props.push({
        name: propName,
        type: propType,
        required: isRequired.toLowerCase() === 'y',
        description,
      });

      const more = await question('Add another prop? (y/n): ');
      addMore = more.toLowerCase() === 'y';
    }
  }

  try {
    const generator = new ReactComponentGenerator({
      outputDir: process.cwd(),
      overwrite: true,
    });

    await generator.generate({
      name,
      type: (type as 'functional' | 'page') || 'functional',
      hasStyles: hasStyles.toLowerCase() === 'y',
      hasTests: hasTests.toLowerCase() === 'y',
      children: hasChildren.toLowerCase() === 'y',
      props,
    });

    log(`React component generated successfully!`, 'success');
    generator.getGeneratedFiles().forEach((file) => {
      log(`  ${file.path}`, 'success');
    });
  } catch (error) {
    log(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
  }
}

async function main(): Promise<void> {
  let exit = false;

  while (!exit) {
    const choice = await selectGenerator();

    switch (choice) {
      case '1':
        await generateApiEndpoint();
        break;
      case '2':
        await generateDatabaseSchema();
        break;
      case '3':
        await generateReactComponent();
        break;
      case '4':
        log('OpenAPI client generation - Implementation in progress', 'info');
        break;
      case '0':
        exit = true;
        break;
      default:
        log('Invalid choice', 'error');
    }

    if (!exit) {
      const again = await question('\nGenerate another? (y/n): ');
      exit = again.toLowerCase() !== 'y';
    }
  }

  console.log('\n👋 Goodbye!\n');
  rl.close();
}

main().catch(console.error);
