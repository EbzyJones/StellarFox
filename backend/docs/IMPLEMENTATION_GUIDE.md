# API Documentation System - Implementation Guide

## Architecture Overview

The automated API documentation system consists of four main components:

```
┌─────────────────────────────────────────────────────────────┐
│                   API Documentation System                   │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  1. Document Scanner (docScanner.ts)                         │
│     ├─ Extracts route metadata from files                    │
│     ├─ Parses JSDoc comments                                 │
│     ├─ Scans webhooks and WebSocket definitions              │
│     └─ Calculates coverage metrics                           │
│                                                               │
│  2. Code Example Generator (codeExampleGenerator.ts)         │
│     ├─ Generates cURL examples                               │
│     ├─ Generates JavaScript/TypeScript examples              │
│     ├─ Generates Python examples                             │
│     ├─ Generates Go examples                                 │
│     ├─ Generates PHP examples                                │
│     └─ Generates C# examples                                 │
│                                                               │
│  3. Webhook/WebSocket Documentation (webhookDocGenerator.ts) │
│     ├─ Webhook events catalog                                │
│     ├─ WebSocket channels catalog                            │
│     └─ Markdown generation                                   │
│                                                               │
│  4. Synchronization Service (documentationSync.service.ts)   │
│     ├─ Monitors route file changes                           │
│     ├─ Updates OpenAPI spec                                  │
│     ├─ Tracks coverage trends                                │
│     └─ Generates reports                                     │
│                                                               │
│  5. Documentation Routes (documentation.routes.ts)           │
│     ├─ /api/docs/coverage                                    │
│     ├─ /api/docs/routes                                      │
│     ├─ /api/docs/examples                                    │
│     ├─ /api/docs/webhooks                                    │
│     └─ /api/docs/websockets                                  │
│                                                               │
│  6. UI Layers                                                │
│     ├─ Swagger UI (swagger.ts)                               │
│     ├─ ReDoc (redoc.ts)                                      │
│     └─ OpenAPI spec (openapi.yaml)                           │
│                                                               │
└─────────────────────────────────────────────────────────────┘
```

## Component Details

### 1. Document Scanner (docScanner.ts)

**Purpose**: Extract route and webhook metadata from source files

**Key Functions**:
- `extractJSDocTags()` - Parse JSDoc comments
- `extractRouteFromFile()` - Find routes and extract metadata
- `scanRouteDirectory()` - Batch scan all route files
- `extractWebhooksFromFile()` - Find webhook definitions
- `calculateCoverage()` - Compute documentation metrics

**Usage**:
```typescript
import { generateAPIDocumentation } from './utils/docScanner';

const docs = generateAPIDocumentation(srcDir);
console.log(`Coverage: ${docs.coverage.percentage}%`);
console.log(`Undocumented: ${docs.coverage.undocumented}`);
```

### 2. Code Example Generator (codeExampleGenerator.ts)

**Purpose**: Generate multi-language code examples for every endpoint

**Supported Languages**:
- cURL / Bash
- JavaScript / TypeScript
- Python
- Go
- PHP
- C#

**Key Functions**:
- `generateAllExamples()` - Generate examples in all languages
- `generateExample()` - Generate example in specific language
- `generateCurlExample()`, `generatePythonExample()`, etc.

**Usage**:
```typescript
import { generateAllExamples } from './utils/codeExampleGenerator';

const route = { method: 'GET', path: '/api/markets', ... };
const examples = generateAllExamples(route);

// Returns array of CodeExample objects
// Each with { language, label, code }
```

### 3. Webhook Documentation (webhookDocGenerator.ts)

**Purpose**: Catalog webhooks and WebSocket channels with examples

**Key Constants**:
- `WEBHOOK_EVENTS` - All webhook events (market.created, bet.placed, etc.)
- `WEBSOCKET_SUBSCRIPTIONS` - All WebSocket channels

**Key Functions**:
- `generateWebhookMarkdown()` - Generate webhook guide
- `generateWebSocketMarkdown()` - Generate WebSocket guide
- `generateWebhookAndWebSocketDocs()` - Generate both

**Example**:
```typescript
const events = WEBHOOK_EVENTS['market.created'];
// {
//   name: 'Market Created',
//   event: 'market.created',
//   description: '...',
//   triggers: [...],
//   schema: {...},
//   example: {...},
//   retryPolicy: {...}
// }
```

### 4. Synchronization Service (documentationSync.service.ts)

**Purpose**: Keep documentation synchronized with code changes

**Key Methods**:
- `start()` - Begin periodic synchronization
- `stop()` - Stop synchronization
- `sync()` - Perform one sync cycle
- `getStatus()` - Get current status
- `verifyEndpointDocumented()` - Check if endpoint is documented
- `getUndocumentedEndpoints()` - List missing documentation

**Configuration**:
```typescript
const config = {
  srcDir: '/path/to/src',
  openApiPath: '/path/to/openapi.yaml',
  checkInterval: 60 * 1000,  // Every minute
  minCoveragePercentage: 95,
  enableAutoSync: true,
};

const service = initDocumentationSync(config);
```

**How It Works**:
1. Scans all route files every 60 seconds
2. Detects changes (new routes, modified docs)
3. Updates OpenAPI spec
4. Generates coverage report
5. Logs warnings if coverage < threshold

### 5. Documentation Routes (documentation.routes.ts)

**Endpoints**:

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/docs/coverage` | GET | Coverage statistics |
| `/api/docs/report` | GET | Full documentation report |
| `/api/docs/routes` | GET | List routes with filtering |
| `/api/docs/routes/:method/:path` | GET | Specific route documentation |
| `/api/docs/examples/:method/:path` | GET | Code examples for route |
| `/api/docs/webhooks` | GET | Webhook events catalog |
| `/api/docs/webhooks/:eventName` | GET | Specific webhook |
| `/api/docs/websockets` | GET | WebSocket channels |
| `/api/docs/websockets/:channel` | GET | Specific WebSocket channel |
| `/api/docs/health` | GET | System health |

**Example Responses**:

```bash
# Coverage
GET /api/docs/coverage
{
  "coverage": {
    "total": 92,
    "documented": 87,
    "percentage": 94.6,
    "status": "good"
  }
}

# Routes
GET /api/docs/routes?tag=Markets
{
  "count": 15,
  "routes": [
    {
      "path": "/api/markets",
      "method": "GET",
      "summary": "List all markets",
      "tags": ["Markets"]
    }
  ]
}

# Examples
GET /api/docs/examples/GET/api_markets?language=python
{
  "example": {
    "language": "python",
    "label": "Python",
    "code": "import requests\n..."
  }
}
```

### 6. UI Layers

**Swagger UI** (`/api/docs`):
- Interactive endpoint explorer
- Try-it-out functionality
- Parameter validation
- Response preview

**ReDoc** (`/api/redoc`):
- Mobile-friendly alternative
- Better for reading
- Cleaner organization
- Markdown support

**OpenAPI Spec** (`/api/docs/openapi.json`, `/api/docs/openapi.yaml`):
- Machine-readable specification
- Used by code generators
- API validation tools
- Client SDK generation

## Integration Steps

### Step 1: Add Documentation Scanner

```typescript
// src/utils/docScanner.ts
// Already created - no additional setup needed
```

### Step 2: Add Code Example Generator

```typescript
// src/utils/codeExampleGenerator.ts
// Already created - no additional setup needed
```

### Step 3: Add Webhook Documentation

```typescript
// src/utils/webhookDocGenerator.ts
// Already created - catalog webhook events and WebSocket channels
// Modify WEBHOOK_EVENTS and WEBSOCKET_SUBSCRIPTIONS as needed
```

### Step 4: Add Documentation Routes

```typescript
// In src/index.ts
import documentationRouter from "./routes/documentation.routes";

app.use("/api/docs", documentationRouter);
```

### Step 5: Enable ReDoc

```typescript
// In src/index.ts
import { setupReDoc } from "./config/redoc";

if (env.NODE_ENV === 'development' || env.ENABLE_SWAGGER) {
  setupSwagger(app);
  setupReDoc(app);  // Add this line
}
```

### Step 6: Initialize Sync Service

```typescript
// In src/index.ts
import { initDocumentationSync } from "./services/documentationSync.service";

if (env.NODE_ENV === 'development') {
  const docSyncConfig = {
    srcDir: path.join(__dirname, '.'),
    openApiPath: path.join(__dirname, '../openapi.yaml'),
    checkInterval: 60 * 1000,
    minCoveragePercentage: 95,
    enableAutoSync: true,
  };
  initDocumentationSync(docSyncConfig);
}
```

### Step 7: Add Documentation Metadata Middleware

```typescript
// In src/index.ts
import { 
  documentationMetadataMiddleware,
  documentationHeaderMiddleware 
} from "./middleware/documentationMetadata.middleware";

if (env.NODE_ENV === 'development') {
  app.use(documentationMetadataMiddleware);
  app.use(documentationHeaderMiddleware);
}
```

### Step 8: Add CLI Scripts

```bash
# In package.json scripts
"generate:docs": "node scripts/generate-docs.js",
"docs:check-coverage": "npm run generate:docs -- --validate --threshold 95",
"docs:report": "npm run generate:docs -- --output docs/API_COVERAGE_REPORT.md"
```

## Documenting Endpoints

### Minimal JSDoc

```typescript
/**
 * @summary Get all markets
 */
router.get('/markets', async (req, res) => {
  // Implementation
});
```

### Full JSDoc

```typescript
/**
 * @summary Get all markets with pagination
 * @description Retrieve a paginated list of all prediction markets
 * @tags Markets
 * @security bearerAuth
 * @param {number} page - Page number (default: 1)
 * @param {number} limit - Results per page (default: 20)
 * @returns {object} Markets list
 * @example
 *   GET /api/markets?page=1&limit=20
 *   Response: { markets: [...], total: 150 }
 */
router.get('/markets', async (req, res) => {
  // Implementation
});
```

### Swagger Annotations

```typescript
/**
 * @swagger
 * /api/markets:
 *   get:
 *     summary: List all markets
 *     tags: [Markets]
 *     parameters:
 *       - name: page
 *         in: query
 *         type: integer
 *         default: 1
 *     responses:
 *       200:
 *         description: Markets list
 *         schema:
 *           type: object
 *           properties:
 *             markets:
 *               type: array
 */
router.get('/markets', async (req, res) => {
  // Implementation
});
```

## Monitoring Coverage

### Real-time Dashboard

```bash
# Check coverage
curl http://localhost:3001/api/docs/coverage

# Get report
curl http://localhost:3001/api/docs/report?format=json

# Health check
curl http://localhost:3001/api/docs/health
```

### CLI Reports

```bash
# Generate Markdown report
npm run docs:report

# Validate coverage (CI/CD)
npm run docs:check-coverage

# Generate coverage report
npm run generate:docs
```

### Trend Tracking

Save coverage over time:
```bash
# Daily snapshot
curl http://localhost:3001/api/docs/coverage | jq '.coverage.percentage' >> coverage-history.txt
```

## Performance Optimization

1. **Caching** - 5-minute cache for documentation
2. **Lazy Loading** - Examples generated on-demand
3. **Async Sync** - Non-blocking background synchronization
4. **Memory Efficient** - Webhook/WebSocket docs served from memory

## CI/CD Integration

### GitHub Actions

```yaml
# .github/workflows/docs.yml
name: API Documentation

on: [push]

jobs:
  validate-docs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: npm install
      - run: npm run docs:check-coverage
```

### Pre-commit Hook

```bash
#!/bin/sh
# .husky/pre-commit
npm run docs:check-coverage || exit 1
```

## Troubleshooting

### Coverage Not Updating

**Problem**: Coverage percentage stays at 0%

**Solution**:
1. Ensure routes have JSDoc comments
2. Check that route files follow naming pattern: `*.routes.ts`
3. Verify source directory path is correct
4. Restart documentation sync service

### Examples Not Generating

**Problem**: Example endpoints return 404

**Solution**:
1. Verify route exists in documentation
2. Check route path pattern matches
3. Ensure route file exists and is readable
4. Check server logs for parsing errors

### OpenAPI Spec Outdated

**Problem**: Swagger UI shows old endpoints

**Solution**:
1. Clear 5-minute cache (wait or restart)
2. Manually trigger sync:
   ```typescript
   const service = getDocumentationSyncService();
   await service.sync();
   ```
3. Check OpenAPI file permissions

### High Memory Usage

**Problem**: Documentation service consuming too much memory

**Solution**:
1. Disable automatic sync in production
2. Increase cache interval
3. Clear webhook/WebSocket catalog of unused events
4. Use pagination for large route lists

## Best Practices

1. **Document Everything** - Aim for 100%, enforce 95%+
2. **Keep Examples Current** - Examples auto-generate, so keep code comments accurate
3. **Use Consistent Formatting** - Follow JSDoc format across all routes
4. **Test Documentation** - Verify generated examples work
5. **Monitor Coverage** - Add coverage checks to CI/CD
6. **Link Resources** - Cross-reference related endpoints
7. **Update Catalogs** - Keep webhook and WebSocket catalogs current

## Extension Points

### Add New Documentation Format

Modify `documentationSync.service.ts`:
```typescript
private async updateDocumentation(docs: any): Promise<void> {
  // Add custom format generation
  const customFormat = generateCustomFormat(docs);
  // Save to file
}
```

### Add New Code Language

Modify `codeExampleGenerator.ts`:
```typescript
export function generateRustExample(route: RouteMetadata): CodeExample {
  // Generate Rust example
}
```

### Add Webhook Events

Modify `webhookDocGenerator.ts`:
```typescript
export const WEBHOOK_EVENTS: Record<string, WebhookEvent> = {
  'your_event': {
    name: 'Your Event',
    event: 'your_event',
    description: '...',
    // ...
  }
}
```

## Related Documentation

- [Quick Start Guide](DOCUMENTATION_QUICKSTART.md)
- [API Documentation System](API_DOCUMENTATION_SYSTEM.md)
- [OpenAPI Specification](../openapi.yaml)
