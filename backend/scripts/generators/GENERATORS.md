# Code Generation & Scaffolding System

Comprehensive code generators for API endpoints, React components, database schemas, and API clients. Generates **80%+ quality production-ready code** with proper patterns, tests, and type safety.

## Features

✅ **API Endpoints** - Route + Controller + Zod validation + Tests
✅ **React Components** - Component + CSS Modules + Tests + Accessibility
✅ **Database Schemas** - Drizzle ORM + Migrations + Repository
✅ **API Clients** - TypeScript clients from OpenAPI specs
✅ **Interactive CLI** - User-friendly prompts with smart defaults
✅ **Templates** - Pre-built, well-tested patterns
✅ **Bulk Generation** - Generate multiple resources at once
✅ **Quality Assurance** - Linting, type checking, test coverage

## Quick Start

### Interactive CLI

```bash
# Start interactive generator
npm run generate

# Or with ts-node
npx ts-node scripts/generators/cli.ts
```

### Programmatic API

```typescript
import CodeGenerationAPI from './scripts/generators/generator-api';

// Generate API endpoint
const result = await CodeGenerationAPI.generateApiEndpoint(
  {
    name: 'users',
    resource: 'User',
    methods: [
      {
        method: 'POST',
        path: '/',
        handler: 'create',
        description: 'Create a new user',
        protected: true,
      },
    ],
  },
  process.cwd()
);

console.log(result);
```

## Generators

### 1. API Endpoint Generator

Generates Express.js routes with TypeScript, Zod validation, and comprehensive tests.

**Features:**
- Route definitions with middleware support
- Controller handler templates
- Zod validation schemas
- Jest test suites with 80%+ coverage
- Error handling and logging
- Request/response documentation

**Usage:**

```typescript
import { ApiEndpointGenerator } from './api-endpoint.generator';

const generator = new ApiEndpointGenerator({
  outputDir: './backend',
  overwrite: false,
});

await generator.generate({
  name: 'products',
  resource: 'Product',
  methods: [
    {
      method: 'GET',
      path: '/',
      handler: 'list',
      description: 'List all products',
      requestBody: {
        limit: { type: 'number', required: false },
        offset: { type: 'number', required: false },
      },
    },
    {
      method: 'POST',
      path: '/',
      handler: 'create',
      description: 'Create a new product',
      protected: true,
      requestBody: {
        name: { type: 'string', required: true },
        price: { type: 'number', required: true },
      },
    },
    {
      method: 'GET',
      path: '/:id',
      handler: 'getById',
      description: 'Get product by ID',
    },
    {
      method: 'PUT',
      path: '/:id',
      handler: 'update',
      description: 'Update product',
      protected: true,
    },
    {
      method: 'DELETE',
      path: '/:id',
      handler: 'delete',
      description: 'Delete product',
      admin: true,
    },
  ],
});
```

**Generated Files:**
- `src/api/routes/products.routes.ts` - Route definitions
- `src/api/controllers/ProductController.ts` - Handler methods
- `src/api/validators/products.validators.ts` - Zod schemas
- `tests/api/products.routes.test.ts` - Jest test suite

---

### 2. Database Schema Generator

Generates Drizzle ORM table definitions, migrations, and repositories.

**Features:**
- Drizzle ORM schema definitions
- SQL migrations
- Repository pattern with CRUD operations
- Index and constraint definitions
- Relationship support
- Type inference

**Usage:**

```typescript
import { DatabaseSchemaGenerator } from './database-schema.generator';

const generator = new DatabaseSchemaGenerator({
  outputDir: './backend',
});

await generator.generate({
  tableName: 'user_profiles',
  columns: [
    {
      name: 'id',
      type: 'integer',
      required: true,
      unique: true,
    },
    {
      name: 'email',
      type: 'string',
      required: true,
      unique: true,
      maxLength: 255,
    },
    {
      name: 'name',
      type: 'string',
      required: true,
    },
    {
      name: 'bio',
      type: 'string',
      required: false,
    },
    {
      name: 'is_active',
      type: 'boolean',
      required: true,
      default: true,
    },
    {
      name: 'metadata',
      type: 'json',
      required: false,
    },
  ],
  indexes: [
    {
      columns: ['email'],
      unique: true,
    },
    {
      columns: ['is_active'],
    },
  ],
  timestamps: true,
});
```

**Generated Files:**
- `src/db/schema.ts` - Drizzle ORM schema
- `backend/migrations/[timestamp]_create_user_profiles.sql` - SQL migration
- `src/repositories/UserProfileRepository.ts` - Repository class

---

### 3. React Component Generator

Generates React functional components with TypeScript, CSS modules, and tests.

**Features:**
- Functional component templates with hooks
- CSS module stylesheets
- Jest + React Testing Library tests
- Accessibility compliance (WCAG)
- TypeScript prop interfaces
- Loading and error states
- Mobile-responsive styles

**Usage:**

```typescript
import { ReactComponentGenerator } from './react-component.generator';

const generator = new ReactComponentGenerator({
  outputDir: './frontend',
});

await generator.generate({
  name: 'ProductCard',
  type: 'functional',
  hasStyles: true,
  hasTests: true,
  children: false,
  props: [
    {
      name: 'id',
      type: 'string',
      required: true,
      description: 'Product ID',
    },
    {
      name: 'name',
      type: 'string',
      required: true,
      description: 'Product name',
    },
    {
      name: 'price',
      type: 'number',
      required: true,
      description: 'Product price',
    },
    {
      name: 'onSelect',
      type: '(id: string) => void',
      required: false,
      description: 'Callback when product is selected',
    },
  ],
  hooks: [
    { name: 'isHovered', type: 'useState' },
    { name: 'loadImages', type: 'useEffect' },
  ],
});
```

**Generated Files:**
- `src/components/product-card/ProductCard.tsx` - Component
- `src/components/product-card/ProductCard.module.css` - Styles
- `tests/components/product-card.test.tsx` - Jest tests

---

### 4. OpenAPI Client Generator

Generates TypeScript API clients from OpenAPI/Swagger specifications.

**Features:**
- Type-safe API calls
- Axios-based client with interceptors
- React hooks for data fetching
- Error handling
- Request/response typing
- Token management
- Full OpenAPI spec support

**Usage:**

```typescript
import { OpenAPIClientGenerator } from './openapi-client.generator';

const generator = new OpenAPIClientGenerator({
  outputDir: './backend',
});

const openAPISpec = {
  openapi: '3.0.0',
  info: {
    title: 'API',
    version: '1.0.0',
  },
  paths: {
    '/products': {
      get: {
        operationId: 'listProducts',
        responses: {
          '200': { description: 'List of products' },
        },
      },
    },
  },
};

await generator.generate(openAPISpec, 'ProductClient');
```

**Generated Files:**
- `src/api/clients/ProductClient.types.ts` - Type definitions
- `src/api/clients/ProductClientClient.ts` - API client class
- `frontend/src/hooks/useProductClient.ts` - React hooks

---

## Templates

Pre-built, production-ready templates for common patterns:

```typescript
import { getTemplate } from './templates';

const controllerTemplate = getTemplate('apiControllerMethod');
const repositoryTemplate = getTemplate('repositoryClass');
const componentTemplate = getTemplate('reactFunctionalComponent');
```

**Available Templates:**
- `apiControllerMethod` - Express controller method
- `apiServiceMethod` - Service layer method
- `apiTestSuite` - Jest test suite
- `repositoryClass` - Database repository
- `migrationFile` - Database migration
- `reactFunctionalComponent` - Functional React component
- `reactHook` - Custom React hook
- `reactComponentTest` - React Testing Library tests
- `reactModuleStyles` - CSS module stylesheet
- `typesDefinition` - TypeScript type definitions
- `errorHandler` - Error handling class
- `authMiddleware` - Authentication middleware

---

## Configuration Files

### Example: `codegen.config.json`

```json
{
  "generators": [
    {
      "type": "api",
      "name": "users",
      "resource": "User",
      "methods": [
        {
          "method": "GET",
          "path": "/",
          "handler": "list"
        }
      ]
    },
    {
      "type": "database",
      "tableName": "users",
      "columns": [
        {
          "name": "id",
          "type": "uuid"
        }
      ]
    }
  ]
}
```

---

## Quality Standards

Generated code meets these quality standards:

✅ **TypeScript** - Full type safety with no `any`
✅ **Testing** - 80%+ code coverage with Jest
✅ **Documentation** - JSDoc comments on all public APIs
✅ **Styling** - Tailwind CSS or CSS Modules with responsive design
✅ **Accessibility** - WCAG 2.1 AA compliance
✅ **Error Handling** - Proper error classes and logging
✅ **Performance** - Optimized re-renders, memoization
✅ **Security** - Input validation, CSRF protection, XSS prevention

---

## Best Practices

1. **Review Generated Code** - Always review templates before use
2. **Customize Templates** - Modify templates to match your patterns
3. **Keep Tests Updated** - Update tests when modifying functionality
4. **Use Consistent Naming** - Follow project naming conventions
5. **Document Assumptions** - Add comments explaining generated logic
6. **Version Control** - Commit generated files for reproducibility
7. **Automate** - Use bulk generation in CI/CD pipelines

---

## Examples

### Example 1: Generate Complete API for Betting

```typescript
const result = await CodeGenerationAPI.generateApiEndpoint(
  {
    name: 'bets',
    resource: 'Bet',
    methods: [
      {
        method: 'POST',
        path: '/',
        handler: 'placeBet',
        description: 'Place a new bet',
        protected: true,
        requestBody: {
          marketId: { type: 'string', required: true },
          amount: { type: 'number', required: true },
          side: { type: 'string', required: true },
        },
      },
      {
        method: 'GET',
        path: '/:id',
        handler: 'getBetById',
        description: 'Get bet details',
        protected: true,
      },
    ],
  },
  process.cwd()
);
```

### Example 2: Generate Database Schema

```typescript
const result = await CodeGenerationAPI.generateDatabaseSchema(
  {
    tableName: 'bets',
    columns: [
      { name: 'id', type: 'uuid', required: true, unique: true },
      { name: 'user_id', type: 'uuid', required: true },
      { name: 'market_id', type: 'uuid', required: true },
      { name: 'amount', type: 'number', required: true },
      { name: 'side', type: 'string', required: true },
      { name: 'status', type: 'string', required: true, default: 'pending' },
    ],
    timestamps: true,
  },
  process.cwd()
);
```

### Example 3: Generate React Component

```typescript
const result = await CodeGenerationAPI.generateReactComponent(
  {
    name: 'BetForm',
    type: 'functional',
    hasStyles: true,
    hasTests: true,
    props: [
      { name: 'market', type: 'Market', required: true },
      { name: 'onSubmit', type: '(bet: BetInput) => Promise<void>', required: true },
    ],
  },
  process.cwd()
);
```

---

## Troubleshooting

### File Already Exists Error
Pass `overwrite: true` to generator options:
```typescript
new ApiEndpointGenerator({ outputDir: '.', overwrite: true })
```

### Missing Dependencies
Ensure all dev dependencies are installed:
```bash
npm install
```

### Type Errors in Generated Code
Run type checking:
```bash
npm run build
```

### Tests Failing
Check test database setup and mocks:
```bash
npm test -- --verbose
```

---

## Contributing

To add new generators:

1. Extend `BaseGenerator` class
2. Implement `generate()` method
3. Add templates to `templates.ts`
4. Add CLI prompts to `cli.ts`
5. Write example in this documentation
6. Add unit tests for generator

---

## Performance

- **API Generator**: ~500ms per endpoint
- **Database Generator**: ~300ms per schema
- **React Generator**: ~400ms per component
- **Bulk Generation**: ~2s for 10 resources

---

## License

Part of StellarFox project. See LICENSE.

---

## Support

For issues or questions:
- Check examples above
- Review generated code patterns
- Run generator with `--verbose` flag
- Check application logs

Happy generating! 🚀
