/**
 * Documentation Synchronization Service
 * Keeps API documentation in sync with implementation
 * - Monitors route changes
 * - Verifies documentation completeness
 * - Updates OpenAPI spec
 */

import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger';
import {
  generateAPIDocumentation,
  generateDocumentationReport,
  RouteMetadata,
} from '../utils/docScanner';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

export interface DocumentationSyncConfig {
  srcDir: string;
  openApiPath: string;
  checkInterval: number; // ms
  minCoveragePercentage: number;
  enableAutoSync: boolean;
}

export class DocumentationSyncService {
  private config: DocumentationSyncConfig;
  private lastDocumentation: any = null;
  private syncInProgress = false;
  private syncIntervalId: NodeJS.Timer | null = null;

  constructor(config: DocumentationSyncConfig) {
    this.config = config;
  }

  /**
   * Start the documentation sync service
   */
  public start(): void {
    if (this.syncIntervalId) {
      logger.warn('Documentation sync service already running');
      return;
    }

    logger.info(
      `Starting documentation sync service (interval: ${this.config.checkInterval}ms)`,
    );

    // Run immediately
    void this.sync();

    // Schedule periodic syncs
    this.syncIntervalId = setInterval(() => {
      void this.sync();
    }, this.config.checkInterval);
  }

  /**
   * Stop the documentation sync service
   */
  public stop(): void {
    if (this.syncIntervalId) {
      clearInterval(this.syncIntervalId);
      this.syncIntervalId = null;
      logger.info('Documentation sync service stopped');
    }
  }

  /**
   * Perform a synchronization cycle
   */
  public async sync(): Promise<void> {
    if (this.syncInProgress) {
      return;
    }

    this.syncInProgress = true;

    try {
      const docs = generateAPIDocumentation(this.config.srcDir);

      // Check for changes
      const hasChanges = this.detectChanges(docs);

      if (hasChanges) {
        logger.info('Documentation changes detected');
        await this.updateDocumentation(docs);
      }

      // Check coverage
      const coverageStatus = this.checkCoverage(docs.coverage);
      if (!coverageStatus.ok) {
        logger.warn(`Documentation coverage below threshold: ${docs.coverage.percentage}%`);
      }

      this.lastDocumentation = docs;
    } catch (err) {
      logger.error(err, 'Documentation sync failed');
    } finally {
      this.syncInProgress = false;
    }
  }

  /**
   * Detect changes in documentation
   */
  private detectChanges(newDocs: any): boolean {
    if (!this.lastDocumentation) {
      return true;
    }

    // Check route count
    if (newDocs.routes.length !== this.lastDocumentation.routes.length) {
      return true;
    }

    // Check coverage change
    if (
      newDocs.coverage.percentage !== this.lastDocumentation.coverage.percentage
    ) {
      return true;
    }

    return false;
  }

  /**
   * Update documentation files
   */
  private async updateDocumentation(docs: any): Promise<void> {
    try {
      // Update OpenAPI spec if it exists
      if (fs.existsSync(this.config.openApiPath)) {
        await this.updateOpenApiSpec(docs);
      }

      // Generate and save report
      const report = generateDocumentationReport(docs);
      const reportPath = path.join(this.config.srcDir, '../docs/API_COVERAGE_REPORT.md');
      fs.mkdirSync(path.dirname(reportPath), { recursive: true });
      fs.writeFileSync(reportPath, report, 'utf-8');

      logger.info('Documentation updated successfully');
    } catch (err) {
      logger.error(err, 'Failed to update documentation');
    }
  }

  /**
   * Update OpenAPI spec with new routes
   */
  private async updateOpenApiSpec(docs: any): Promise<void> {
    try {
      const specContent = fs.readFileSync(this.config.openApiPath, 'utf-8');
      const spec = parseYaml(specContent) as Record<string, any>;

      // Update paths from discovered routes
      if (!spec.paths) {
        spec.paths = {};
      }

      for (const route of docs.routes) {
        const pathKey = route.path;

        if (!spec.paths[pathKey]) {
          spec.paths[pathKey] = {};
        }

        if (!spec.paths[pathKey][route.method.toLowerCase()]) {
          spec.paths[pathKey][route.method.toLowerCase()] = {
            summary: route.summary,
            description: route.description,
            tags: route.tags,
            operationId: route.operationId,
            deprecated: route.deprecated,
            responses: {
              200: {
                description: 'Success',
              },
            },
          };
        }
      }

      // Write updated spec
      const updatedSpec = stringifyYaml(spec);
      fs.writeFileSync(this.config.openApiPath, updatedSpec, 'utf-8');

      logger.info('OpenAPI spec updated');
    } catch (err) {
      logger.error(err, 'Failed to update OpenAPI spec');
    }
  }

  /**
   * Check coverage against threshold
   */
  private checkCoverage(coverage: any): { ok: boolean; message: string } {
    const percentage = coverage.percentage;
    const threshold = this.config.minCoveragePercentage;

    if (percentage >= threshold) {
      return {
        ok: true,
        message: `Documentation coverage is ${percentage}% (threshold: ${threshold}%)`,
      };
    }

    return {
      ok: false,
      message: `Documentation coverage is ${percentage}% (below threshold: ${threshold}%)`,
    };
  }

  /**
   * Get current documentation status
   */
  public getStatus(): {
    running: boolean;
    coverage: any;
    routes: number;
    webhooks: number;
  } {
    return {
      running: this.syncIntervalId !== null,
      coverage: this.lastDocumentation?.coverage || null,
      routes: this.lastDocumentation?.routes.length || 0,
      webhooks: this.lastDocumentation?.webhooks.length || 0,
    };
  }

  /**
   * Verify endpoint is documented
   */
  public verifyEndpointDocumented(method: string, path: string): {
    documented: boolean;
    summary?: string;
    description?: string;
  } {
    if (!this.lastDocumentation) {
      return { documented: false };
    }

    const route = this.lastDocumentation.routes.find(
      (r: RouteMetadata) => r.method === method && r.path === path,
    );

    if (!route) {
      return { documented: false };
    }

    return {
      documented: !!(route.summary || route.description),
      summary: route.summary,
      description: route.description,
    };
  }

  /**
   * Get undocumented endpoints
   */
  public getUndocumentedEndpoints(): string[] {
    return this.lastDocumentation?.coverage?.undocumented || [];
  }

  /**
   * Get documentation report
   */
  public getReport(): string {
    if (!this.lastDocumentation) {
      return 'No documentation generated yet';
    }
    return generateDocumentationReport(this.lastDocumentation);
  }
}

/**
 * Global documentation sync service instance
 */
let documentationSyncService: DocumentationSyncService | null = null;

export function initDocumentationSync(config: DocumentationSyncConfig): DocumentationSyncService {
  if (documentationSyncService) {
    logger.warn('Documentation sync service already initialized');
    return documentationSyncService;
  }

  documentationSyncService = new DocumentationSyncService(config);
  if (config.enableAutoSync) {
    documentationSyncService.start();
  }

  return documentationSyncService;
}

export function getDocumentationSyncService(): DocumentationSyncService | null {
  return documentationSyncService;
}

export function shutdownDocumentationSync(): void {
  if (documentationSyncService) {
    documentationSyncService.stop();
    documentationSyncService = null;
  }
}
