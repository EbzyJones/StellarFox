#!/usr/bin/env node

/**
 * Generates an aggregated mutation testing report from all packages
 * Usage: npm run test:mutation:report
 */

const fs = require('fs');
const path = require('path');

const packages = ['backend', 'frontend', 'indexer'];
const reportDir = path.join(__dirname, '..', 'reports', 'mutation-testing');
const resultsFile = path.join(reportDir, 'aggregated-results.json');

// Ensure output directory exists
if (!fs.existsSync(reportDir)) {
  fs.mkdirSync(reportDir, { recursive: true });
}

interface MutationScore {
  package: string;
  total: number;
  killed: number;
  survived: number;
  timeout: number;
  compileError: number;
  score: number;
  timestamp: string;
}

/**
 * Parse mutation report JSON
 */
function parseMutationReport(packageName) {
  const reportPath = path.join(
    __dirname,
    '..',
    packageName,
    'reports',
    'mutation-testing',
    'mutation.json'
  );

  if (!fs.existsSync(reportPath)) {
    console.warn(`⚠️  Report not found for ${packageName}: ${reportPath}`);
    return null;
  }

  try {
    const content = fs.readFileSync(reportPath, 'utf-8');
    return JSON.parse(content);
  } catch (error) {
    console.error(`❌ Error parsing ${packageName} report:`, error.message);
    return null;
  }
}

/**
 * Calculate mutation score statistics
 */
function calculateStats(report) {
  if (!report || !report.files) {
    return null;
  }

  let total = 0;
  let killed = 0;
  let survived = 0;
  let timeout = 0;
  let compileError = 0;

  Object.values(report.files).forEach((file) => {
    if (file.mutants) {
      file.mutants.forEach((mutant) => {
        total++;
        switch (mutant.status) {
          case 'Killed':
            killed++;
            break;
          case 'Survived':
            survived++;
            break;
          case 'Timeout':
            timeout++;
            break;
          case 'CompileError':
            compileError++;
            break;
        }
      });
    }
  });

  const score = total > 0 ? Math.round((killed / total) * 100) : 0;

  return {
    total,
    killed,
    survived,
    timeout,
    compileError,
    score,
  };
}

/**
 * Determine status badge
 */
function getStatusBadge(score) {
  if (score >= 85) return '✅';
  if (score >= 75) return '⚠️ ';
  return '❌';
}

/**
 * Generate HTML report
 */
function generateHtmlReport(allScores) {
  const totalMutations = allScores.reduce((sum, s) => sum + s.total, 0);
  const totalKilled = allScores.reduce((sum, s) => sum + s.killed, 0);
  const overallScore = totalMutations > 0 ? Math.round((totalKilled / totalMutations) * 100) : 0;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mutation Testing Report - StellarFox</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      min-height: 100vh;
      padding: 40px 20px;
    }

    .container {
      max-width: 1200px;
      margin: 0 auto;
      background: white;
      border-radius: 12px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
      overflow: hidden;
    }

    .header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 40px 30px;
      text-align: center;
    }

    .header h1 {
      font-size: 2.5em;
      margin-bottom: 10px;
    }

    .header p {
      font-size: 1.1em;
      opacity: 0.9;
    }

    .content {
      padding: 40px 30px;
    }

    .summary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 20px;
      margin-bottom: 40px;
    }

    .summary-card {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 25px;
      border-radius: 8px;
      text-align: center;
      box-shadow: 0 4px 15px rgba(102, 126, 234, 0.3);
    }

    .summary-card h3 {
      font-size: 0.9em;
      opacity: 0.9;
      margin-bottom: 10px;
      text-transform: uppercase;
      letter-spacing: 1px;
    }

    .summary-card .value {
      font-size: 2.5em;
      font-weight: bold;
    }

    .summary-card .unit {
      font-size: 0.8em;
      opacity: 0.9;
    }

    .table-wrapper {
      overflow-x: auto;
      margin-bottom: 40px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.95em;
    }

    th {
      background: #f5f5f5;
      padding: 15px;
      text-align: left;
      font-weight: 600;
      color: #333;
      border-bottom: 2px solid #ddd;
    }

    td {
      padding: 15px;
      border-bottom: 1px solid #eee;
    }

    tr:hover {
      background: #f9f9f9;
    }

    .badge {
      display: inline-block;
      padding: 6px 12px;
      border-radius: 20px;
      font-weight: 600;
      font-size: 0.85em;
    }

    .badge.excellent {
      background: #d4edda;
      color: #155724;
    }

    .badge.good {
      background: #fff3cd;
      color: #856404;
    }

    .badge.poor {
      background: #f8d7da;
      color: #721c24;
    }

    .progress-bar {
      width: 100%;
      height: 8px;
      background: #e9ecef;
      border-radius: 4px;
      overflow: hidden;
      margin-top: 5px;
    }

    .progress-fill {
      height: 100%;
      background: linear-gradient(90deg, #667eea 0%, #764ba2 100%);
      border-radius: 4px;
      transition: width 0.3s ease;
    }

    .footer {
      background: #f5f5f5;
      padding: 20px 30px;
      text-align: center;
      color: #666;
      font-size: 0.9em;
      border-top: 1px solid #eee;
    }

    .details {
      margin-top: 10px;
      font-size: 0.85em;
      color: #666;
    }

    .recommendation {
      background: #f0f4ff;
      border-left: 4px solid #667eea;
      padding: 15px;
      margin-bottom: 20px;
      border-radius: 4px;
    }

    .recommendation h4 {
      color: #667eea;
      margin-bottom: 8px;
    }

    @media (max-width: 768px) {
      .summary {
        grid-template-columns: 1fr;
      }

      .header h1 {
        font-size: 1.8em;
      }

      table {
        font-size: 0.85em;
      }

      th, td {
        padding: 10px;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🧬 Mutation Testing Report</h1>
      <p>StellarFox - Code Quality Analysis</p>
    </div>

    <div class="content">
      ${
        overallScore >= 85
          ? `<div class="recommendation">
        <h4>✅ Excellent Mutation Score!</h4>
        <p>Your test suite is comprehensive and catches most code mutations. Continue maintaining high quality standards.</p>
      </div>`
          : overallScore >= 75
            ? `<div class="recommendation">
        <h4>⚠️ Good Mutation Score - Room for Improvement</h4>
        <p>Your tests cover the main scenarios but could benefit from more edge case and error handling tests.</p>
      </div>`
            : `<div class="recommendation">
        <h4>❌ Mutation Score Needs Improvement</h4>
        <p>Your test suite is not catching many mutations. Focus on adding tests for edge cases, error conditions, and boundary values.</p>
      </div>`
      }

      <div class="summary">
        <div class="summary-card">
          <h3>Overall Score</h3>
          <div class="value">${overallScore}<span class="unit">%</span></div>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${overallScore}%"></div>
          </div>
        </div>
        <div class="summary-card">
          <h3>Mutations Killed</h3>
          <div class="value">${totalKilled}</div>
          <div class="unit">out of ${totalMutations}</div>
        </div>
        <div class="summary-card">
          <h3>Survived Mutations</h3>
          <div class="value">${totalMutations - totalKilled}</div>
          <div class="unit">need investigation</div>
        </div>
      </div>

      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Package</th>
              <th>Score</th>
              <th>Killed</th>
              <th>Survived</th>
              <th>Timeout</th>
              <th>Compile Error</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            ${allScores
              .map((score) => {
                let badgeClass = 'poor';
                if (score.score >= 85) badgeClass = 'excellent';
                else if (score.score >= 75) badgeClass = 'good';

                return `
              <tr>
                <td>${score.package}</td>
                <td>
                  <span class="badge ${badgeClass}">${score.score}%</span>
                  <div class="progress-bar">
                    <div class="progress-fill" style="width: ${score.score}%"></div>
                  </div>
                </td>
                <td>${score.killed}</td>
                <td>${score.survived}</td>
                <td>${score.timeout}</td>
                <td>${score.compileError}</td>
                <td>
                  <div class="details">
                    Total: ${score.total} mutations
                  </div>
                </td>
              </tr>
            `;
              })
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="recommendation">
        <h4>📊 Next Steps</h4>
        <ul style="margin-left: 20px; margin-top: 10px;">
          <li>Review survived mutations in package reports</li>
          <li>Add tests for edge cases and error conditions</li>
          <li>Use parameterized tests to cover more scenarios</li>
          <li>Ensure error paths are tested thoroughly</li>
          <li>Run mutation tests regularly in CI/CD</li>
        </ul>
      </div>
    </div>

    <div class="footer">
      <p>Generated on ${new Date().toLocaleString()}</p>
      <p>See individual package reports for detailed mutation information</p>
    </div>
  </div>
</body>
</html>`;

  return html;
}

/**
 * Main execution
 */
function main() {
  console.log('🧬 Generating aggregated mutation testing report...\n');

  const allScores = [];
  let hasError = false;

  packages.forEach((pkg) => {
    const report = parseMutationReport(pkg);
    if (!report) {
      hasError = true;
      return;
    }

    const stats = calculateStats(report);
    if (!stats) {
      hasError = true;
      return;
    }

    const score = {
      package: pkg.charAt(0).toUpperCase() + pkg.slice(1),
      ...stats,
      timestamp: new Date().toISOString(),
    };

    allScores.push(score);

    console.log(
      `${getStatusBadge(stats.score)} ${score.package.padEnd(10)} | Score: ${String(stats.score).padStart(3)}% | Killed: ${String(stats.killed).padStart(4)} | Survived: ${String(stats.survived).padStart(4)} | Total: ${stats.total}`
    );
  });

  if (allScores.length === 0) {
    console.error('\n❌ No mutation reports found. Run "npm run test:mutation" first.');
    process.exit(1);
  }

  console.log('\n');

  // Calculate overall stats
  const totalMutations = allScores.reduce((sum, s) => sum + s.total, 0);
  const totalKilled = allScores.reduce((sum, s) => sum + s.killed, 0);
  const overallScore = totalMutations > 0 ? Math.round((totalKilled / totalMutations) * 100) : 0;

  console.log(`Overall Mutation Score: ${overallScore}%`);
  console.log(`Total Mutations: ${totalMutations}`);
  console.log(`Mutations Killed: ${totalKilled}`);
  console.log(`Mutations Survived: ${totalMutations - totalKilled}\n`);

  // Save JSON results
  const jsonResults = {
    generated: new Date().toISOString(),
    overall: {
      score: overallScore,
      totalMutations,
      killed: totalKilled,
      survived: totalMutations - totalKilled,
    },
    packages: allScores,
  };

  fs.writeFileSync(resultsFile, JSON.stringify(jsonResults, null, 2));
  console.log(`📄 Results saved to: ${resultsFile}`);

  // Generate HTML report
  const htmlPath = path.join(reportDir, 'index.html');
  const html = generateHtmlReport(allScores);
  fs.writeFileSync(htmlPath, html);
  console.log(`📊 HTML report generated: ${htmlPath}`);

  // Exit with appropriate code
  if (hasError) {
    console.warn('\n⚠️  Some reports were missing or could not be parsed.');
    process.exit(1);
  }

  if (overallScore < 85) {
    console.log(
      '\n⚠️  Mutation score is below target (85%). Consider improving tests for weak areas.'
    );
  }

  console.log(
    '\n✅ Report generation complete! Open the HTML report to view detailed results.'
  );
}

main();
