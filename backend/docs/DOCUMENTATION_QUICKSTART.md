# API Documentation Quick Start

## 🚀 Getting Started (5 minutes)

### 1. Access Interactive Documentation

**Swagger UI** (default):
- Browse: http://localhost:3001/api/docs
- Try endpoints directly
- Download OpenAPI spec

**ReDoc** (mobile-friendly):
- Browse: http://localhost:3001/api/redoc
- Better for reading
- Cleaner organization

### 2. Check Documentation Coverage

```bash
# See current coverage
curl http://localhost:3001/api/docs/coverage

# Get full report
curl http://localhost:3001/api/docs/report?format=json
```

**Example response:**
```json
{
  "success": true,
  "coverage": {
    "total": 92,
    "documented": 87,
    "percentage": 94.6,
    "status": "good"
  }
}
```

### 3. Get Code Examples

For any endpoint, get examples in multiple languages:

```bash
# All languages
curl http://localhost:3001/api/docs/examples/GET/api_markets

# Specific language
curl "http://localhost:3001/api/docs/examples/GET/api_markets?language=python"
curl "http://localhost:3001/api/docs/examples/GET/api_markets?language=javascript"
```

## 📚 Common Use Cases

### Find Endpoints by Tag

```bash
curl "http://localhost:3001/api/docs/routes?tag=Markets"
```

### Find All POST Endpoints

```bash
curl "http://localhost:3001/api/docs/routes?method=POST"
```

### Get Documentation for Specific Endpoint

```bash
curl http://localhost:3001/api/docs/routes/GET/api_markets
```

## 🔗 Webhook Events

### List All Webhook Events

```bash
curl http://localhost:3001/api/docs/webhooks
```

### Get Specific Event

```bash
curl http://localhost:3001/api/docs/webhooks/market.created
```

**Example response:**
```json
{
  "success": true,
  "event": {
    "name": "Market Created",
    "event": "market.created",
    "description": "Fired when a new market is created",
    "example": {
      "event": "market.created",
      "timestamp": "2024-01-15T10:30:00Z",
      "data": {
        "id": 1,
        "market_id": "mkt_abc123",
        "fighter_a": "Fighter A",
        "fighter_b": "Fighter B"
      }
    }
  }
}
```

## 🔌 WebSocket Channels

### List All WebSocket Subscriptions

```bash
curl http://localhost:3001/api/docs/websockets
```

### Get Specific Channel

```bash
curl http://localhost:3001/api/docs/websockets/market_updates
```

### Subscribe to Real-Time Updates

```javascript
const ws = new WebSocket('wss://api.bankerchanger.com/ws');

ws.onopen = () => {
  ws.send(JSON.stringify({
    type: 'subscribe',
    channel: 'market_updates:1',
    token: 'your_jwt_token'
  }));
};

ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  console.log('Update:', msg);
};
```

## 📋 Documentation Tasks

### Add Documentation to New Endpoint

```typescript
/**
 * @summary Create a new market
 * @description Create a new prediction market with specified fighters and details
 * @tags Markets
 * @security bearerAuth
 * @requestBody
 *   required: true
 *   content:
 *     application/json:
 *       schema:
 *         type: object
 *         properties:
 *           fighter_a:
 *             type: string
 *           fighter_b:
 *             type: string
 *           scheduled_at:
 *             type: string
 *             format: date-time
 * @responses
 *   201:
 *     description: Market created successfully
 *   400:
 *     description: Validation error
 */
router.post('/markets', async (req, res) => {
  // Implementation
});
```

### Validate Documentation Coverage

```bash
# Check if coverage meets threshold (95%)
npm run generate:docs -- --validate --threshold 95

# Output: ✅ VALIDATION PASSED or ❌ VALIDATION FAILED
```

### Generate Documentation Report

```bash
# Generate Markdown report
npm run generate:docs -- --output docs/api-report.md

# View in terminal
npm run generate:docs
```

## 🧪 Testing Documentation

### Test Example Code

The generated examples should work directly with your API:

```bash
# Test cURL example
curl -X GET "https://api.bankerchanger.com/api/markets" \
  -H "Authorization: Bearer YOUR_TOKEN"

# Test Python example
python3 << 'EOF'
import requests
response = requests.get("https://api.bankerchanger.com/api/markets",
  headers={"Authorization": "Bearer YOUR_TOKEN"})
print(response.json())
EOF
```

### Verify All Endpoints Documented

```bash
curl http://localhost:3001/api/docs/report?format=json | \
  jq '.coverage.undocumented'

# Should return empty array [] if 100% covered
```

## 🔍 Monitoring Documentation

### Health Check

```bash
curl http://localhost:3001/api/docs/health
```

**Response:**
```json
{
  "success": true,
  "status": "healthy",
  "coverage": 94.6,
  "routes": 92,
  "webhooks": 5,
  "websockets": 3,
  "cacheAge": 12345
}
```

### Track Coverage Changes

Monitor coverage.json over time to catch regressions:

```bash
# Export current coverage
curl http://localhost:3001/api/docs/coverage > coverage-$(date +%s).json

# Compare week-over-week
diff coverage-1234567890.json coverage-1234568000.json
```

## 📱 Developer Experience Features

### Response Metadata (Dev Mode)

Responses include documentation links:

```json
{
  "data": [...],
  "_meta": {
    "endpoint": {
      "documented": true,
      "docsUrl": "http://localhost:3001/api/docs"
    },
    "links": {
      "documentation": "...",
      "examples": "..."
    }
  }
}
```

### Response Headers

Every response includes:
- `X-Endpoint-Documented: true|false`
- `X-Docs-URL: http://localhost:3001/api/docs`

## 🚀 CI/CD Integration

### Validate in Pipeline

```yaml
# .github/workflows/docs.yml
- name: Validate API Documentation
  run: npm run generate:docs -- --validate --threshold 95
```

### Generate and Publish Docs

```bash
# Generate documentation artifacts
npm run generate:docs -- --output dist/api-docs.md

# Publish to documentation site
npx deploy-docs dist/api-docs.md
```

## 📚 Additional Resources

- **Full Guide**: [API_DOCUMENTATION_SYSTEM.md](API_DOCUMENTATION_SYSTEM.md)
- **OpenAPI Spec**: [openapi.yaml](../openapi.yaml)
- **Webhook Events**: Check `/api/docs/webhooks`
- **WebSocket Channels**: Check `/api/docs/websockets`

## ⚡ Performance Tips

- Documentation is cached for 5 minutes
- Code examples generated on-demand
- Use `?format=json` for programmatic access
- Webhook/WebSocket docs served from memory

## ❓ FAQ

**Q: How do I add documentation to an existing endpoint?**
A: Add JSDoc comments above the route handler. The system auto-detects and publishes.

**Q: Can I test examples before publishing?**
A: Yes! Copy-paste the generated examples and test locally.

**Q: What if documentation coverage drops?**
A: CI/CD validation will fail. Add JSDoc to new endpoints to restore coverage.

**Q: How often is documentation synchronized?**
A: Every 60 seconds in development, manually in production.

**Q: Can clients use the documentation API?**
A: Yes! All endpoints are public (no auth required) for discoverability.

## 🆘 Troubleshooting

**Documentation endpoint returns 404:**
- Ensure docs route is registered: `app.use("/api/docs", documentationRouter);`

**Coverage percentage doesn't update:**
- Check documentation cache: `cacheAge` in `/api/docs/health` response
- Wait 5 minutes or restart server

**Examples not generating:**
- Verify route has JSDoc comments
- Check server logs for parsing errors
- Ensure route follows standard pattern

**ReDoc not loading:**
- Check browser console for CORS issues
- Verify OpenAPI spec validity: `curl http://localhost:3001/api/docs/openapi.json | jq .`
