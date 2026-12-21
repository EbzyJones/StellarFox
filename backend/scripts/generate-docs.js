#!/usr/bin/env node

/**
 * CLI tool to generate and validate API documentation
 * Usage:
 *   node scripts/generate-docs.js --output docs/api.md
 *   node scripts/generate-docs.js --format html
 *   node scripts/generate-docs.js --validate --threshold 95
 */

const path = require('path');
const fs = require('fs');

// Simple implementations of the TypeScript functions
const scanRouteDirectory = (routesDir) => {
  const allRoutes = [];
  if (!fs.existsSync(routesDir)) {
    console.warn(`Routes directory not found: ${routesDir}`);
    return allRoutes;
  }

  const files = fs.readdirSync(routesDir);
  for (const file of files) {
    if (!file.endsWith('.routes.ts')) continue;

    const filePath = path.join(routesDir, file);
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const routeRegex = /router\.(get|post|put|patch|delete|options)\s*\(\s*['"](.*?)['"],/g;
      let match;

      while ((match = routeRegex.exec(content)) !== null) {
        const method = match[1].toUpperCase();
        const routePath = match[2];

        allRoutes.push({
          path: routePath,
          method,
          file: path.relative(routesDir, filePath),
        });
      }
    } catch (err) {
      console.error(`Failed to scan route file ${filePath}:`, err.message);
    }
  }

  return allRoutes;
};

const calculateCoverage = (routes) => {
  const total = routes.length;
  const documented = 0; // Simplified for this example
  return {
    total,
    documented,
    percentage: total > 0 ? Math.round((documented / total) * 100) : 0,
  };
};

// Parse command line arguments
const args = process.argv.slice(2);
const options = {
  output: null,
  format: 'markdown',
  validate: false,
  threshold: 95,
};

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--output' && args[i + 1]) {
    options.output = args[i + 1];
    i++;
  } else if (args[i] === '--format' && args[i + 1]) {
    options.format = args[i + 1];
    i++;
  } else if (args[i] === '--validate') {
    options.validate = true;
  } else if (args[i] === '--threshold' && args[i + 1]) {
    options.threshold = parseInt(args[i + 1], 10);
    i++;
  }
}

// Generate documentation
const srcDir = path.join(__dirname, '../src');
const routesDir = path.join(srcDir, 'routes');
const routes = scanRouteDirectory(routesDir);
const coverage = calculateCoverage(routes);

console.log(`\n📚 API Documentation Generator\n`);
console.log(`Found ${routes.length} routes`);
console.log(`Coverage: ${coverage.percentage}%\n`);

// Generate markdown report
let report = `# API Documentation\n\n`;
report += `## Overview\n`;
report += `- Total Endpoints: ${coverage.total}\n`;
report += `- Documented: ${coverage.documented}\n`;
report += `- Coverage: ${coverage.percentage}%\n\n`;

if (coverage.percentage >= options.threshold) {
  report += `✅ **PASS**: Documentation coverage is ${coverage.percentage}% (threshold: ${options.threshold}%)\n\n`;
} else {
  report += `❌ **FAIL**: Documentation coverage is ${coverage.percentage}% (below threshold: ${options.threshold}%)\n\n`;
}

report += `## Routes by Method\n\n`;

const byMethod = {};
for (const route of routes) {
  if (!byMethod[route.method]) byMethod[route.method] = [];
  byMethod[route.method].push(route);
}

for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
  if (byMethod[method]) {
    report += `### ${method}\n`;
    for (const route of byMethod[method]) {
      report += `- ${route.path} (${route.file})\n`;
    }
    report += `\n`;
  }
}

// Output results
if (options.output) {
  const outputDir = path.dirname(options.output);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  fs.writeFileSync(options.output, report, 'utf-8');
  console.log(`✅ Documentation written to: ${options.output}\n`);
} else {
  console.log(report);
}

// Validate coverage if requested
if (options.validate) {
  const passed = coverage.percentage >= options.threshold;
  console.log(`\n${passed ? '✅ VALIDATION PASSED' : '❌ VALIDATION FAILED'}\n`);
  process.exit(passed ? 0 : 1);
}
