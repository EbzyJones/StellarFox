/**
 * React Component Generator
 * Generates complete React components: component file, styles, and tests
 * Pattern: Functional components with hooks, TypeScript, Tailwind/CSS modules
 */

import { BaseGenerator, GeneratorOptions } from '../../backend/scripts/generators/base.generator';
import path from 'path';

export interface ComponentConfig {
  name: string; // e.g., "UserCard", "BetForm" (PascalCase)
  type?: 'functional' | 'page'; // Default: functional
  props?: Array<{
    name: string;
    type: string;
    required?: boolean;
    description?: string;
  }>;
  hooks?: Array<{
    name: string;
    type: 'useState' | 'useEffect' | 'useCallback' | 'useMemo' | 'custom';
  }>;
  hasStyles?: boolean;
  hasTests?: boolean;
  description?: string;
  children?: boolean; // Accepts children prop
}

export class ReactComponentGenerator extends BaseGenerator {
  async generate(config: ComponentConfig): Promise<void> {
    this.validateRequired(config, ['name']);

    const componentName = config.name;
    const fileName = this.toKebabCase(componentName);
    const isFunctional = config.type !== 'page';

    // Generate component file
    const componentContent = this.generateComponent(config, componentName);
    const componentPath = isFunctional
      ? `src/components/${fileName}/${componentName}.tsx`
      : `src/app/${fileName}/page.tsx`;

    await this.writeFile(
      path.join(this.outputDir, componentPath),
      componentContent
    );
    this.registerFile({
      path: componentPath,
      content: componentContent,
      type: 'component',
    });

    // Generate styles if enabled
    if (config.hasStyles) {
      const stylesContent = this.generateStyles(componentName);
      const stylesPath = isFunctional
        ? `src/components/${fileName}/${componentName}.module.css`
        : `src/app/${fileName}/page.module.css`;

      await this.writeFile(
        path.join(this.outputDir, stylesPath),
        stylesContent
      );
      this.registerFile({
        path: stylesPath,
        content: stylesContent,
        type: 'style',
      });
    }

    // Generate tests if enabled
    if (config.hasTests) {
      const testContent = this.generateTests(config, componentName);
      const testPath = isFunctional
        ? `tests/components/${fileName}.test.tsx`
        : `tests/app/${fileName}.test.tsx`;

      await this.writeFile(
        path.join(this.outputDir, testPath),
        testContent
      );
      this.registerFile({
        path: testPath,
        content: testContent,
        type: 'test',
      });
    }
  }

  private generateComponent(config: ComponentConfig, componentName: string): string {
    const propInterface = this.generatePropInterface(config);
    const hooksSetup = this.generateHooks(config);
    const propsString = config.props && config.props.length > 0 ? `Props` : '';
    const destructureProps = this.generateDestructureProps(config);

    const childrenProp = config.children
      ? `  children?: React.ReactNode;`
      : '';

    return `'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
${config.hasStyles ? `import styles from './${componentName}.module.css';` : ''}

${propInterface}

export const ${componentName}: React.FC${propsString ? `<${propsString}>` : ''} = (${destructureProps || '{}'}) => {
${hooksSetup}

  return (
    <div${config.hasStyles ? ` className={styles.container}` : ''}>
      {/* TODO: Implement ${componentName} */}
      <p>Component ${componentName} - Not yet implemented</p>
    </div>
  );
};

export default ${componentName};
`;
  }

  private generatePropInterface(config: ComponentConfig): string {
    if (!config.props || config.props.length === 0) {
      return '';
    }

    const propLines = config.props
      .map((prop) => {
        const required = prop.required ? '' : '?';
        const comment = prop.description ? `\n  /** ${prop.description} */` : '';
        return `${comment}\n  ${prop.name}${required}: ${prop.type};`;
      })
      .join('\n');

    const childrenProp = config.children ? `\n  /** Child elements */\n  children?: React.ReactNode;` : '';

    return `interface Props {
${propLines}${childrenProp}
}
`;
  }

  private generateHooks(config: ComponentConfig): string {
    if (!config.hooks || config.hooks.length === 0) {
      return '';
    }

    const hooksCode = config.hooks
      .map((hook) => {
        switch (hook.type) {
          case 'useState':
            return `  const [${hook.name}, set${this.capitalize(hook.name)}] = useState(null);`;

          case 'useEffect':
            return `
  useEffect(() => {
    // TODO: Implement ${hook.name}
  }, []);`;

          case 'useCallback':
            return `
  const ${hook.name} = useCallback(() => {
    // TODO: Implement ${hook.name}
  }, []);`;

          case 'useMemo':
            return `
  const ${hook.name} = useMemo(() => {
    // TODO: Implement ${hook.name}
  }, []);`;

          default:
            return `  // TODO: Import and use ${hook.name}`;
        }
      })
      .join('\n');

    return hooksCode + '\n';
  }

  private generateDestructureProps(config: ComponentConfig): string {
    if (!config.props || config.props.length === 0) {
      return '';
    }

    return config.props.map((p) => p.name).join(', ');
  }

  private generateStyles(componentName: string): string {
    return `.container {
  /* Add styles here */
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1rem;
  border-radius: 0.5rem;
  background-color: var(--background);
  color: var(--foreground);
}

@media (max-width: 768px) {
  .container {
    padding: 0.75rem;
    gap: 0.75rem;
  }
}
`;
  }

  private generateTests(config: ComponentConfig, componentName: string): string {
    const testCases = config.props
      ? config.props.map((prop) => {
          return `
  it('should render with ${prop.name} prop', () => {
    const props: Props = {
      ${prop.name}: ${this.getMockValue(prop.type)},
    };
    render(<${componentName} {...props} />);
    expect(screen.getByText(/component/i)).toBeInTheDocument();
  });`;
        })
      : [];

    return `import React from 'react';
import { render, screen } from '@testing-library/react';
import { ${componentName }, Props } from './${componentName}';

describe('${componentName}', () => {
  it('should render successfully', () => {
    render(<${componentName} />);
    expect(screen.getByText(/component/i)).toBeInTheDocument();
  });

${testCases.join('\n')}

  it('should be accessible', () => {
    const { container } = render(<${componentName} />);
    expect(container).toBeInTheDocument();
  });
});
`;
  }

  private capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  private getMockValue(type: string): string {
    if (type.includes('string')) return '"test"';
    if (type.includes('number')) return '123';
    if (type.includes('boolean')) return 'true';
    if (type.includes('[]')) return '[]';
    if (type.includes('object')) return '{}';
    return 'null';
  }

  private toKebabCase(str: string): string {
    return str.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`).toLowerCase();
  }
}
