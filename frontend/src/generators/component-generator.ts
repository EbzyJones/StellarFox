/**
 * React Component Generator - creates component with styles and test
 */

export type ComponentType = 'functional' | 'page' | 'form' | 'list' | 'card' | 'modal';
export type StylesType = 'css' | 'scss' | 'tailwind' | 'module.css';

export interface ComponentProp {
  name: string;
  type: string;
  required?: boolean;
  default?: string;
  description?: string;
}

export interface ComponentConfig {
  name: string;
  type: ComponentType;
  description: string;
  props?: ComponentProp[];
  styles?: StylesType;
  includeTests?: boolean;
  includeStories?: boolean;
  basePath?: string;
}

export interface GeneratedFile {
  path: string;
  content: string;
  description: string;
}

export class ComponentGenerator {
  private config: ComponentConfig;

  constructor(config: Partial<ComponentConfig> = {}) {
    this.config = {
      name: 'Component',
      type: 'functional',
      description: 'A new component',
      props: [],
      styles: 'tailwind',
      includeTests: true,
      includeStories: false,
      basePath: 'src/components',
      ...config,
    };
  }

  generate(): GeneratedFile[] {
    const files: GeneratedFile[] = [];

    // Component file
    files.push({
      path: `${this.config.basePath}/${this.config.name}/${this.config.name}.tsx`,
      content: this.generateComponent(),
      description: 'React component',
    });

    // Styles
    if (this.config.styles === 'tailwind') {
      // Tailwind doesn't need a separate file
    } else if (this.config.styles === 'module.css') {
      files.push({
        path: `${this.config.basePath}/${this.config.name}/${this.config.name}.module.css`,
        content: this.generateStyles(),
        description: 'Component styles',
      });
    } else {
      files.push({
        path: `${this.config.basePath}/${this.config.name}/${this.config.name}.${this.config.styles}`,
        content: this.generateStyles(),
        description: 'Component styles',
      });
    }

    // Tests
    if (this.config.includeTests) {
      files.push({
        path: `${this.config.basePath}/${this.config.name}/${this.config.name}.test.tsx`,
        content: this.generateTest(),
        description: 'Component tests',
      });
    }

    // Stories
    if (this.config.includeStories) {
      files.push({
        path: `${this.config.basePath}/${this.config.name}/${this.config.name}.stories.tsx`,
        content: this.generateStories(),
        description: 'Storybook stories',
      });
    }

    // Index file
    files.push({
      path: `${this.config.basePath}/${this.config.name}/index.ts`,
      content: this.generateIndex(),
      description: 'Component exports',
    });

    return files;
  }

  private generateComponent(): string {
    const propTypes = this.generatePropTypes();
    const className = this.toCamelCase(this.config.name, true);

    let content = `'use client';\n\n`;
    content += `import React from 'react';\n`;

    if (this.config.styles === 'module.css') {
      content += `import styles from './${this.config.name}.module.css';\n`;
    }

    content += `\n`;

    // Props interface
    if (this.config.props && this.config.props.length > 0) {
      content += `export interface ${className}Props {\n`;
      this.config.props.forEach((prop) => {
        if (prop.description) {
          content += `  /** ${prop.description} */\n`;
        }
        const optional = prop.required ? '' : '?';
        content += `  ${prop.name}${optional}: ${prop.type};\n`;
      });
      content += `}\n\n`;
    }

    // Component
    content += `/**\n`;
    content += ` * ${this.config.name}\n`;
    content += ` * ${this.config.description}\n`;
    content += ` */\n`;

    if (this.config.props && this.config.props.length > 0) {
      content += `export const ${className}: React.FC<${className}Props> = ({\n`;
      this.config.props.forEach((prop) => {
        content += `  ${prop.name}${prop.default ? ` = ${prop.default}` : ''},\n`;
      });
      content += `}) => {\n`;
    } else {
      content += `export const ${className}: React.FC = () => {\n`;
    }

    // Component body based on type
    switch (this.config.type) {
      case 'page':
        content += this.generatePageBody();
        break;
      case 'form':
        content += this.generateFormBody();
        break;
      case 'list':
        content += this.generateListBody();
        break;
      case 'card':
        content += this.generateCardBody();
        break;
      case 'modal':
        content += this.generateModalBody();
        break;
      case 'functional':
      default:
        content += this.generateFunctionalBody();
    }

    content += `};\n`;

    if (this.config.type === 'page') {
      content += `\nexport default ${className};\n`;
    }

    return content;
  }

  private generatePageBody(): string {
    const className = this.config.styles === 'module.css' ? `styles.container` : `'flex flex-col gap-4'`;
    return `  return (\n    <div className={${className}}>\n      <h1>${this.config.name}</h1>\n      {/* Content */}\n    </div>\n  );\n`;
  }

  private generateFormBody(): string {
    const className = this.config.styles === 'module.css' ? `styles.form` : `'space-y-4'`;
    return `  return (\n    <form className={${className}}>\n      {/* Form fields */}\n      <button type="submit">Submit</button>\n    </form>\n  );\n`;
  }

  private generateListBody(): string {
    const className = this.config.styles === 'module.css' ? `styles.list` : `'space-y-2'`;
    return `  return (\n    <ul className={${className}}>\n      {/* List items */}\n    </ul>\n  );\n`;
  }

  private generateCardBody(): string {
    const className = this.config.styles === 'module.css' ? `styles.card` : `'rounded-lg border p-4'`;
    return `  return (\n    <div className={${className}}>\n      {/* Card content */}\n    </div>\n  );\n`;
  }

  private generateModalBody(): string {
    return `  return (\n    <dialog className="fixed inset-0 flex items-center justify-center">\n      <div className="rounded-lg bg-white p-6 shadow-lg">\n        {/* Modal content */}\n        <button>Close</button>\n      </div>\n    </dialog>\n  );\n`;
  }

  private generateFunctionalBody(): string {
    return `  return (\n    <div>\n      {/* Component content */}\n    </div>\n  );\n`;
  }

  private generateStyles(): string {
    const className = this.toCamelCase(this.config.name);

    if (this.config.styles === 'module.css') {
      let content = `.container {\n  display: flex;\n  flex-direction: column;\n  gap: 1rem;\n}\n\n`;
      content += `.${className} {\n  /* Add styles here */\n}\n`;
      return content;
    } else if (this.config.styles === 'scss') {
      let content = `.container {\n  display: flex;\n  flex-direction: column;\n  gap: 1rem;\n}\n\n`;
      content += `.${className} {\n  // Add styles here\n}\n`;
      return content;
    }

    return '/* Tailwind CSS - styles defined in component */\n';
  }

  private generateTest(): string {
    const className = this.toCamelCase(this.config.name, true);

    let content = `import { describe, it, expect } from '@jest/globals';\n`;
    content += `import { render, screen } from '@testing-library/react';\n`;
    content += `import { ${className} } from './${this.config.name}';\n\n`;

    content += `describe('${className}', () => {\n`;
    content += `  it('should render', () => {\n`;
    content += `    render(<${className} />);\n`;
    content += `    expect(screen.getByText('${this.config.name}')).toBeInTheDocument();\n`;
    content += `  });\n`;
    content += `});\n`;

    return content;
  }

  private generateStories(): string {
    const className = this.toCamelCase(this.config.name, true);

    let content = `import type { Meta, StoryObj } from '@storybook/react';\n`;
    content += `import { ${className} } from './${this.config.name}';\n\n`;

    content += `const meta = {\n`;
    content += `  title: 'Components/${className}',\n`;
    content += `  component: ${className},\n`;
    content += `  parameters: {\n`;
    content += `    layout: 'centered',\n`;
    content += `  },\n`;
    content += `} satisfies Meta<typeof ${className}>;\n\n`;

    content += `export default meta;\n`;
    content += `type Story = StoryObj<typeof meta>;\n\n`;

    content += `export const Default: Story = {};\n`;

    return content;
  }

  private generateIndex(): string {
    const className = this.toCamelCase(this.config.name, true);
    return `export { ${className} } from './${this.config.name}';\nexport type { ${className}Props } from './${this.config.name}';\n`;
  }

  private generatePropTypes(): string {
    if (!this.config.props || this.config.props.length === 0) {
      return '';
    }

    return this.config.props
      .map((prop) => `${prop.name}: ${prop.type}`)
      .join(', ');
  }

  private toCamelCase(str: string, pascalCase: boolean = false): string {
    const result = str
      .split(/[\s_-]+/)
      .map((word, index) => {
        const lower = word.toLowerCase();
        return index === 0 && !pascalCase
          ? lower
          : lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join('');
    return pascalCase ? result.charAt(0).toUpperCase() + result.slice(1) : result;
  }
}
