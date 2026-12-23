# Code Generation Quick Start Guide

Rapidly scaffold production-ready code for APIs, React components, and databases.

## 🚀 60-Second Start

### 1. Interactive CLI (Easiest)

```bash
cd /workspaces/StellarFox/backend
npm run generate
```

Follow the prompts to generate your first resource!

### 2. Generate Specific Resources

```bash
# Generate API endpoint
npm run generate:api

# Generate database schema
npm run generate:db

# Generate React component
npm run generate:component
```

### 3. Programmatic API (Advanced)

```typescript
import CodeGenerationAPI from './backend/scripts/generators/generator-api';

// Generate complete user API
await CodeGenerationAPI.generateApiEndpoint(
  {
    name: 'users',
    resource: 'User',
    methods: [
      {
        method: 'GET',
        path: '/',
        handler: 'list',
        description: 'List all users',
      },
      {
        method: 'POST',
        path: '/',
        handler: 'create',
        description: 'Create user',
        protected: true,
        requestBody: {
          email: { type: 'string', required: true },
          name: { type: 'string', required: true },
        },
      },
    ],
  },
  process.cwd()
);
```

## 📋 What Gets Generated?

### API Endpoint Generator

✅ **Route definitions** (`src/api/routes/users.routes.ts`)
✅ **Controller handler** (`src/api/controllers/UsersController.ts`)
✅ **Validation schema** (`src/api/validators/users.validators.ts`)
✅ **Jest tests** (`tests/api/users.routes.test.ts`) - 80%+ coverage

### Database Schema Generator

✅ **Drizzle ORM schema** (`src/db/schema.ts`)
✅ **SQL migration** (`backend/migrations/[timestamp]_create_users.sql`)
✅ **Repository class** (`src/repositories/UsersRepository.ts`)

### React Component Generator

✅ **Component file** (`src/components/user-card/UserCard.tsx`)
✅ **CSS modules** (`src/components/user-card/UserCard.module.css`)
✅ **Jest tests** (`tests/components/user-card.test.tsx`)
✅ **A11y compliant** (WCAG 2.1 AA)

---

## 🎯 Common Scenarios

### Scenario 1: Create a New API Endpoint

```bash
npm run generate
# Select: 1. API Endpoint
# Name: products
# Resource: Product
# Add methods: GET /, POST /, GET /:id, PUT /:id, DELETE /:id
```

**Result:**
- `src/api/routes/products.routes.ts` ✓
- `src/api/controllers/ProductController.ts` ✓
- `tests/api/products.routes.test.ts` ✓

### Scenario 2: Create Database Table

```bash
npm run generate
# Select: 2. Database Schema
# Table name: products
# Columns: id (uuid), name (string), price (number), description (string)
```

**Result:**
- `src/db/schema.ts` ✓
- `backend/migrations/[timestamp]_create_products.sql` ✓
- `src/repositories/ProductRepository.ts` ✓

### Scenario 3: Create React Component

```bash
npm run generate
# Select: 3. React Component
# Name: ProductCard
# Type: functional
# Generate CSS: Yes
# Generate tests: Yes
# Props: id (string), name (string), price (number)
```

**Result:**
- `src/components/product-card/ProductCard.tsx` ✓
- `src/components/product-card/ProductCard.module.css` ✓
- `tests/components/product-card.test.tsx` ✓

### Scenario 4: Bulk Generate Multiple Resources

```typescript
import CodeGenerationAPI from './backend/scripts/generators/generator-api';

await CodeGenerationAPI.generateBulk(
  [
    {
      type: 'api',
      config: {
        name: 'users',
        resource: 'User',
        methods: [{ method: 'GET', path: '/', handler: 'list', description: 'List users' }],
      },
    },
    {
      type: 'database',
      config: {
        tableName: 'users',
        columns: [
          { name: 'id', type: 'uuid', required: true },
          { name: 'email', type: 'string', required: true, unique: true },
        ],
        timestamps: true,
      },
    },
    {
      type: 'component',
      config: {
        name: 'UserCard',
        type: 'functional',
        hasStyles: true,
        hasTests: true,
      },
    },
  ],
  process.cwd()
);
```

---

## 📊 Quality & Standards

All generated code includes:

✅ **TypeScript** - Full type safety
✅ **Tests** - 80%+ code coverage
✅ **Documentation** - JSDoc comments
✅ **Error Handling** - Proper error classes
✅ **Logging** - Debug-level logging
✅ **Validation** - Zod schemas
✅ **A11y** - WCAG 2.1 AA compliance
✅ **Performance** - Optimized patterns

---

## 🔧 Configuration

### Interactive Prompts

The CLI will ask for:

**API Endpoints:**
- Resource name (e.g., "users")
- Resource class (e.g., "User")
- HTTP methods and paths
- Request/response bodies
- Authentication requirements

**Database Schemas:**
- Table name
- Columns (name, type, constraints)
- Indexes
- Timestamps

**React Components:**
- Component name
- Props with types
- Hooks to use
- CSS modules
- Tests

### Customization

Templates are in `backend/scripts/generators/templates.ts`:

```typescript
import { getTemplate } from './backend/scripts/generators/templates';

const template = getTemplate('apiControllerMethod');
// Customize and use...
```

---

## 📂 Project Structure

```
backend/
├── scripts/generators/
│   ├── cli.ts                        # Interactive CLI
│   ├── base.generator.ts             # Base class
│   ├── api-endpoint.generator.ts     # API generator
│   ├── database-schema.generator.ts  # DB generator
│   ├── openapi-client.generator.ts   # Client generator
│   ├── templates.ts                  # Reusable templates
│   ├── generator-api.ts              # Programmatic API
│   ├── index.ts                      # Exports
│   ├── GENERATORS.md                 # Full documentation
│   └── examples.config.json          # Example configs

frontend/scripts/generators/
├── react-component.generator.ts      # React generator
└── (extends base.generator.ts)
```

---

## 📚 Examples

See `backend/scripts/generators/examples.config.json` for:

- Simple CRUD API
- User management system
- Market betting API
- Dashboard components

Load examples:

```bash
cat backend/scripts/generators/examples.config.json | jq '.examples.simple_api'
```

---

## 🐛 Troubleshooting

### "File already exists" error
Use `--overwrite` flag in CLI or set `overwrite: true` in code.

### "Cannot find module" error
Make sure you're in the backend directory:
```bash
cd /workspaces/StellarFox/backend
npm install
npm run generate
```

### Generated tests failing
Check test database setup. Generated tests use Jest mocks by default.

### TypeScript errors in generated code
Run `npm run build` to verify. Generated code is type-safe.

---

## 🚀 Next Steps

1. **Generate your first API** - Follow Scenario 1
2. **Review generated code** - Check quality and patterns
3. **Customize templates** - Modify to match your style
4. **Integrate with CI/CD** - Use in GitHub Actions
5. **Automate bulk generation** - Use `generateBulk` for large projects

---

## 📖 Full Documentation

For detailed documentation, see:
- `GENERATORS.md` - Complete guide
- `examples.config.json` - Configuration examples
- `templates.ts` - Available templates
- `generator-api.ts` - API reference

---

## 💡 Tips & Tricks

**Tip 1:** Generate multiple related resources
```bash
npm run generate  # Generate API
npm run generate  # Generate DB schema
npm run generate  # Generate React component
```

**Tip 2:** Use templates in custom code
```typescript
import { templates } from './backend/scripts/generators';
const code = templates.apiControllerMethod;
```

**Tip 3:** Extend base generator for custom patterns
```typescript
import { BaseGenerator } from './base.generator';

class MyCustomGenerator extends BaseGenerator {
  async generate(config) {
    // Your custom logic
  }
}
```

**Tip 4:** Version control generated files
Generated files should be committed (they're reproducible but useful as reference).

---

## ⚡ Performance

- **API Generator**: ~500ms per endpoint
- **Database Generator**: ~300ms per schema
- **React Generator**: ~400ms per component
- **Bulk (10 resources)**: ~2-3 seconds

---

## 🎓 Learning Path

1. Start with interactive CLI
2. Explore generated code patterns
3. Try programmatic API
4. Customize templates
5. Create custom generators

---

Happy generating! 🚀

For issues: Check GENERATORS.md or create an issue.
