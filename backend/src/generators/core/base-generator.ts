/**
 * Base generator class providing common functionality
 */

import { GeneratorConfig, GeneratedFile, GeneratorResult, ValidationError } from './types.js';

export abstract class BaseGenerator {
  protected config: GeneratorConfig;
  protected files: GeneratedFile[] = [];
  protected warnings: string[] = [];
  protected errors: string[] = [];
  protected startTime: number = 0;

  constructor(config: Partial<GeneratorConfig> = {}) {
    this.config = {
      language: 'typescript',
      includeTests: true,
      includeComments: true,
      formatting: {
        indentation: 'spaces',
        indentSize: 2,
        semicolons: true,
        trailingComma: 'es5',
      },
      ...config,
    };
  }

  /**
   * Validate input data before generation
   */
  protected abstract validate(): ValidationError[];

  /**
   * Generate code
   */
  protected abstract generate(): Promise<void>;

  /**
   * Run the generator
   */
  async run(): Promise<GeneratorResult> {
    this.startTime = Date.now();
    this.files = [];
    this.warnings = [];
    this.errors = [];

    // Validate
    const validationErrors = this.validate();
    if (validationErrors.length > 0) {
      this.errors.push(...validationErrors.map((e) => `${e.field}: ${e.message}`));
      return this.getResult();
    }

    // Generate
    try {
      await this.generate();
    } catch (error) {
      this.errors.push(`Generation failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    return this.getResult();
  }

  /**
   * Get generation result
   */
  protected getResult(): GeneratorResult {
    return {
      success: this.errors.length === 0,
      files: this.files,
      warnings: this.warnings,
      errors: this.errors,
      metadata: {
        generatedAt: new Date().toISOString(),
        generatorVersion: '1.0.0',
        duration: Date.now() - this.startTime,
      },
    };
  }

  /**
   * Add a generated file
   */
  protected addFile(path: string, content: string, description: string = ''): void {
    this.files.push({ path, content, description });
  }

  /**
   * Add a warning message
   */
  protected addWarning(message: string): void {
    this.warnings.push(message);
  }

  /**
   * Format content based on config
   */
  protected formatContent(content: string): string {
    const indent = this.config.formatting?.indentation === 'tabs'
      ? '\t'
      : ' '.repeat(this.config.formatting?.indentSize || 2);

    let formatted = content;

    // Handle indentation
    formatted = formatted.replace(/    /g, indent);

    // Handle semicolons
    if (!this.config.formatting?.semicolons) {
      formatted = formatted.replace(/;(\n|$)/g, '$1');
    }

    return formatted;
  }

  /**
   * Get indentation string
   */
  protected getIndent(level: number = 1): string {
    const indentChar = this.config.formatting?.indentation === 'tabs' ? '\t' : ' ';
    const indentSize = this.config.formatting?.indentSize || 2;
    return indentChar.repeat(level * indentSize);
  }

  /**
   * Generate JSDoc comment block
   */
  protected generateJsDoc(description: string, tags: Record<string, string> = {}): string {
    if (!this.config.includeComments) return '';

    const lines = [`/**`, ` * ${description}`];

    Object.entries(tags).forEach(([tag, value]) => {
      lines.push(` * @${tag} ${value}`);
    });

    lines.push(` */`);
    return lines.join('\n') + '\n';
  }

  /**
   * Generate inline comment
   */
  protected generateComment(text: string): string {
    if (!this.config.includeComments) return '';
    return `// ${text}\n`;
  }
}
