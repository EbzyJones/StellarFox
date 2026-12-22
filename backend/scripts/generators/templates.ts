/**
 * Code Templates
 * Pre-built, well-tested templates for common patterns
 * Ensures 80%+ code quality by default
 */

export const templates = {
  // ============ API Patterns ============

  apiControllerMethod: `
  /**
   * {{description}}
   * {{method}} /api/{{resource}}/{{endpoint}}
   */
  static async {{handler}}(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      // Input validation
      const validated = validate{{handler}}Schema.parse(req.body);

      // Business logic
      const result = await {{serviceClass}}.{{handler}}(validated);

      // Response
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
`,

  apiServiceMethod: `
  /**
   * {{description}}
   */
  static async {{handler}}(input: {{inputType}}): Promise<{{outputType}}> {
    try {
      logger.debug('{{serviceClass}}.{{handler}}', { input });

      // TODO: Implement business logic
      const result = null;

      return result;
    } catch (error) {
      logger.error('{{serviceClass}}.{{handler}} error', { error });
      throw new AppError('Failed to {{handler}}', 500, 'SERVICE_ERROR');
    }
  }
`,

  apiTestSuite: `
describe('{{resource}} Routes', () => {
  let app: Express;
  let db: any;

  beforeAll(async () => {
    // Setup test database
  });

  afterAll(async () => {
    // Cleanup
  });

  describe('POST /api/{{resource}}', () => {
    it('should create {{resource}} successfully', async () => {
      const response = await request(app)
        .post('/api/{{resource}}')
        .send({{mockData}})
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('id');
    });

    it('should validate input', async () => {
      const response = await request(app)
        .post('/api/{{resource}}')
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    it('should handle server errors', async () => {
      // Mock database error
      const response = await request(app)
        .post('/api/{{resource}}')
        .send({{mockData}})
        .expect(500);

      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/{{resource}}', () => {
    it('should list {{resource}} successfully', async () => {
      const response = await request(app)
        .get('/api/{{resource}}')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });

    it('should support pagination', async () => {
      const response = await request(app)
        .get('/api/{{resource}}?page=1&limit=10')
        .expect(200);

      expect(response.body.pagination).toBeDefined();
    });
  });
});
`,

  // ============ Database Patterns ============

  repositoryClass: `
export class {{Resource}}Repository {
  async create(data: Create{{Resource}}Input): Promise<{{Resource}}> {
    return db.{{resource}}.create({ data });
  }

  async findById(id: string): Promise<{{Resource}} | null> {
    return db.{{resource}}.findUnique({ where: { id } });
  }

  async findAll(options?: FindOptions): Promise<{{Resource}}[]> {
    return db.{{resource}}.findMany({
      skip: options?.skip,
      take: options?.take,
      orderBy: options?.orderBy,
    });
  }

  async update(id: string, data: Partial<{{Resource}}>): Promise<{{Resource}}> {
    return db.{{resource}}.update({ where: { id }, data });
  }

  async delete(id: string): Promise<void> {
    await db.{{resource}}.delete({ where: { id } });
  }

  async count(): Promise<number> {
    return db.{{resource}}.count();
  }
}
`,

  migrationFile: `
import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  return knex.schema.createTable('{{tableName}}', (table) => {
    table.increments('id').primary();
    {{columnDefinitions}}
    table.timestamps(true, true);
  });
}

export async function down(knex: Knex): Promise<void> {
  return knex.schema.dropTable('{{tableName}}');
}
`,

  // ============ React Patterns ============

  reactFunctionalComponent: `
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import styles from './{{Component}}.module.css';

interface {{Component}}Props {
  {{props}}
}

export const {{Component}}: React.FC<{{Component}}Props> = ({ {{destructured}} }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    // TODO: Initialize component
  }, []);

  const handleAction = useCallback(async () => {
    try {
      setLoading(true);
      // TODO: Implement action
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Unknown error'));
    } finally {
      setLoading(false);
    }
  }, []);

  if (loading) return <div className={styles.loading}>Loading...</div>;
  if (error) return <div className={styles.error}>Error: {error.message}</div>;

  return (
    <div className={styles.container}>
      {/* TODO: Implement {{Component}} */}
    </div>
  );
};

export default {{Component}};
`,

  reactHook: `
import { useState, useEffect, useCallback, useRef } from 'react';

interface {{Hook}}Options {
  {{options}}
}

export function {{hook}}(options?: {{Hook}}Options) {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    // TODO: Initialize hook
  }, [options]);

  const {{action}} = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      // TODO: Implement action
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Unknown error'));
    } finally {
      setLoading(false);
    }
  }, []);

  return { state, loading, error, {{action}} };
}
`,

  reactComponentTest: `
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {{Component}}, { {{Component}}Props } from './{{Component}}';

describe('{{Component}}', () => {
  const defaultProps: {{Component}}Props = {
    {{defaultProps}}
  };

  it('renders successfully', () => {
    render(<{{Component}} {...defaultProps} />);
    expect(screen.getByRole('*')).toBeInTheDocument();
  });

  it('handles user interactions', async () => {
    render(<{{Component}} {...defaultProps} />);
    const element = screen.getByRole('*');
    
    await userEvent.click(element);
    await waitFor(() => {
      expect(element).toHaveProperty('*');
    });
  });

  it('displays loading state', () => {
    render(<{{Component}} {...defaultProps}} loading={true} />);
    expect(screen.getByText('Loading')).toBeInTheDocument();
  });

  it('displays error state', () => {
    render(<{{Component}} {...defaultProps}} error={new Error('Test error')} />);
    expect(screen.getByText(/error/i)).toBeInTheDocument();
  });

  it('meets accessibility standards', () => {
    const { container } = render(<{{Component}} {...defaultProps}} />);
    expect(container).toBeAccessible();
  });
});
`,

  reactModuleStyles: `
.container {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.5rem;
  border-radius: 0.5rem;
  background-color: var(--background);
  color: var(--foreground);
  transition: all 0.3s ease;
}

.container:hover {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100px;
  color: var(--muted-foreground);
}

.error {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100px;
  padding: 1rem;
  background-color: var(--destructive);
  color: var(--destructive-foreground);
  border-radius: 0.5rem;
}

@media (max-width: 768px) {
  .container {
    padding: 1rem;
    gap: 0.75rem;
  }
}
`,

  // ============ Type Definitions ============

  typesDefinition: `
/**
 * Generated types for {{resource}}
 */

export interface {{Resource}} {
  id: string;
  {{fields}}
  createdAt: Date;
  updatedAt: Date;
}

export interface Create{{Resource}}Input {
  {{createFields}}
}

export interface Update{{Resource}}Input {
  {{updateFields}}
}

export type {{Resource}}ListResponse = {
  data: {{Resource}}[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
};
`,

  // ============ Error Handling ============

  errorHandler: `
export class {{Resource}}Error extends AppError {
  constructor(message: string, code?: string) {
    super(message, 400, code || '{{RESOURCE}}_ERROR');
  }

  static notFound(): {{Resource}}Error {
    return new {{Resource}}Error('{{Resource}} not found', '{{RESOURCE}}_NOT_FOUND');
  }

  static alreadyExists(): {{Resource}}Error {
    return new {{Resource}}Error('{{Resource}} already exists', '{{RESOURCE}}_EXISTS');
  }

  static invalidInput(details: string): {{Resource}}Error {
    return new {{Resource}}Error(\`Invalid input: \${details}\`, '{{RESOURCE}}_INVALID');
  }
}
`,

  // ============ Middleware ============

  authMiddleware: `
export async function requireAuth(
  req: Request & { userId?: string },
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      return res.status(401).json({ success: false, message: 'Missing token' });
    }

    const decoded = verifyToken(token);
    req.userId = decoded.userId;
    next();
  } catch (error) {
    res.status(401).json({ success: false, message: 'Invalid token' });
  }
}
`,
};

export function getTemplate(templateName: keyof typeof templates): string {
  return templates[templateName];
}
