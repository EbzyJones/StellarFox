/**
 * Base Generator - Abstract class for all code generators
 * Provides common functionality for template rendering, file writing, and validation
 */

import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const mkdir = promisify(fs.mkdir);
const writeFile = promisify(fs.writeFile);

export interface GeneratorOptions {
  outputDir: string;
  overwrite?: boolean;
  formatCode?: boolean;
}

export interface GeneratedFile {
  path: string;
  content: string;
  type: 'route' | 'controller' | 'test' | 'schema' | 'component' | 'style' | 'client';
}

export abstract class BaseGenerator {
  protected outputDir: string;
  protected overwrite: boolean;
  protected formatCode: boolean;
  protected generatedFiles: GeneratedFile[] = [];

  constructor(options: GeneratorOptions) {
    this.outputDir = options.outputDir;
    this.overwrite = options.overwrite ?? false;
    this.formatCode = options.formatCode ?? true;
  }

  /**
   * Render a template with variables
   */
  protected renderTemplate(template: string, variables: Record<string, any>): string {
    let result = template;
    Object.entries(variables).forEach(([key, value]) => {
      const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
      result = result.replace(regex, String(value));
    });
    return result;
  }

  /**
   * Ensure output directory exists
   */
  protected async ensureDir(dir: string): Promise<void> {
    try {
      await mkdir(dir, { recursive: true });
    } catch (error: any) {
      if (error.code !== 'EEXIST') {
        throw error;
      }
    }
  }

  /**
   * Write file to disk
   */
  protected async writeFile(filePath: string, content: string): Promise<void> {
    // Ensure directory exists
    await this.ensureDir(path.dirname(filePath));

    // Check if file exists
    if (fs.existsSync(filePath) && !this.overwrite) {
      throw new Error(`File already exists: ${filePath}`);
    }

    // Write file
    await writeFile(filePath, content, 'utf-8');
  }

  /**
   * Register a generated file
   */
  protected registerFile(file: GeneratedFile): void {
    this.generatedFiles.push(file);
  }

  /**
   * Convert camelCase to snake_case
   */
  protected camelToSnake(str: string): string {
    return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  }

  /**
   * Convert snake_case to camelCase
   */
  protected snakeToCamel(str: string): string {
    return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
  }

  /**
   * Convert to PascalCase
   */
  protected toPascalCase(str: string): string {
    return str
      .split(/[_-]/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join('');
  }

  /**
   * Convert to kebab-case
   */
  protected toKebabCase(str: string): string {
    return str.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`).toLowerCase();
  }

  /**
   * Validate required parameters
   */
  protected validateRequired(params: Record<string, any>, required: string[]): void {
    const missing = required.filter((key) => !params[key]);
    if (missing.length > 0) {
      throw new Error(`Missing required parameters: ${missing.join(', ')}`);
    }
  }

  /**
   * Get all generated files
   */
  getGeneratedFiles(): GeneratedFile[] {
    return this.generatedFiles;
  }

  /**
   * Generate code (implemented by subclasses)
   */
  abstract generate(config: any): Promise<void>;
}
