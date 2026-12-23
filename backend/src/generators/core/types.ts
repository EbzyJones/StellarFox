/**
 * Core types for code generation system
 */

export interface GeneratorConfig {
  language: 'typescript' | 'javascript';
  framework?: 'express' | 'next' | 'react';
  includeTests: boolean;
  includeComments: boolean;
  formatting?: {
    indentation: 'spaces' | 'tabs';
    indentSize: number;
    semicolons: boolean;
    trailingComma: 'es5' | 'none' | 'all';
  };
}

export interface GeneratedFile {
  path: string;
  content: string;
  description: string;
}

export interface GeneratorResult {
  success: boolean;
  files: GeneratedFile[];
  warnings: string[];
  errors: string[];
  metadata: {
    generatedAt: string;
    generatorVersion: string;
    duration: number; // milliseconds
  };
}

export interface ScaffoldOptions {
  force?: boolean;
  dryRun?: boolean;
  verbose?: boolean;
}

export interface ValidationError {
  field: string;
  message: string;
  type: 'required' | 'invalid' | 'constraint';
}

export interface PromptChoice {
  name: string;
  value: string;
  description?: string;
}
