import { EventEmitter } from 'events';
import { createHash } from 'crypto';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AlertSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type AlertState = 'firing' | 'resolved' | 'acknowledged' | 'silenced';

export type MetricSource = 'metrics' | 'logs' | 'traces';

export type ComparisonOperator = '>' | '>=' | '<' | '<=' | '==' | '!=';

export type NotificationChannel = 'slack' | 'pagerduty' | 'sms';

export interface AlertRule {
  id: string;
  name: string;
  description?: string;
  source: MetricSource;
  /** Metric name, log pattern, or trace attribute to evaluate. */
  metric: string;
  operator: ComparisonOperator;
  threshold: number;
  /** Evaluation window in seconds over which the aggregate is computed. */
  windowSeconds: number;
  /** Aggregation applied over the window. */
  aggregation: 'avg' | 'sum' | 'min' | 'max' | 'count' | 'p95' | 'p99';
  severity: AlertSeverity;
  /** Minimum number of consecutive evaluations that must breach before firing. */
  forEvaluations: number;
  /** Suppression window (seconds) after a firing to avoid duplicate alerts. */
  suppressionWindowSeconds: number;
  /** Optional label matchers (key=value) that must all match. */
  labels?: Record<string, string>;
  /** Optional runbook identifier or URL. */
  runbook?: string;
  /** Optional runbook action hooks executed on fire. */
  runbookActions?: RunbookAction[];
  /** Routing group used to resolve notification targets. */
  routingGroup?: string;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface RunbookAction {
  id: string;
  type: 'webhook' | 'script' | 'command';
  target: string;
  payload?: Record<string, unknown>;
  timeoutMs?: number;
  /** Only run when the alert severity is at least this level. */
  minSeverity?: AlertSeverity;
}

export interface AlertEvent {
  id: string;
  ruleId: string;
  ruleName: string;
  severity: AlertSeverity;
  state: AlertState;
  source: MetricSource;
  metric: string;
  value: number;
  threshold: number;
  operator: ComparisonOperator;
  labels: Record<string, string>;
  message: string;
  /** Correlation key used to group related alerts. */
  correlationKey: string;
  /** Fingerprint used for deduplication. */
  fingerprint: string;
  firedAt: Date;
  resolvedAt?: Date;
  acknowledgedAt?: Date;
  acknowledgedBy?: string;
  silencedUntil?: Date;
  escalationLevel: number;
  runbook?: string;
  metadata?: Record<string, unknown>;
}

export interface Silence {
  id: string;
  /** Matchers that determine which alerts are silenced. */
  matchers: Record<string, string>;
  ruleId?: string;
  severity?: AlertSeverity;
  startsAt: Date;
  endsAt: Date;
  createdBy: string;
  comment?: string;
}

export interface EscalationPolicy {
  id: string;
  name: string;
  /** Ordered escalation steps. */
  steps: EscalationStep[];
}

export interface EscalationStep {
  level: number;
  /** Delay in seconds after the alert fires before this step triggers. */
  delaySeconds: number;
  channels: NotificationChannel[];
  /** Target identifiers per channel (e.g. Slack channel, PagerDuty service, phone numbers). */
  targets: Partial<Record<NotificationChannel, string[]>>;
}

export interface RoutingRule {
  id: string;
  /** Match on severity. */
  severity?: AlertSeverity[];
  /** Match on labels. */
  labels?: Record<string, string>;
  /** Match on routing group. */
  routingGroup?: string;
  policyId: string;
  priority: number;
}

export interface NotificationPayload {
  alert: AlertEvent;
  channel: NotificationChannel;
  targets: string[];
  escalationLevel: number;
  title: string;
  body: string;
  runbook?: string;
}

export interface NotificationResult {
  channel: NotificationChannel;
  target: string;
  success: boolean;
  attempts: number;
  error?: string;
  deliveredAt?: Date;
}

export interface MetricSample {
  metric: string;
  source: MetricSource;
  value: number;
  timestamp: Date;
  labels: Record<string, string>;
}

export interface AlertEngineConfig {
  /** Evaluation interval in milliseconds. */
  evaluationIntervalMs: number;
  /** Redis-like store used for dedup/correlation state. */
  store: AlertStateStore;
  /** Metric provider used to fetch samples for evaluation. */
  metricProvider: MetricProvider;
  /** Notification adapters keyed by channel. */
  adapters: Partial<Record<NotificationChannel, NotificationAdapter>>;
  /** Escalation policies keyed by id. */
  escalationPolicies: Record<string, EscalationPolicy>;
  /** Routing rules. */
  routingRules: RoutingRule[];
  /** Maximum retry attempts for notification delivery. */
  maxDeliveryAttempts: number;
  /** Base retry delay in milliseconds (exponential backoff). */
  retryBaseDelayMs: number;
  /** Maximum time budget for delivery in milliseconds (target < 60s). */
  deliveryBudgetMs: number;
  /** Logger. */
  logger?: AlertLogger;
}

export interface AlertLogger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
  debug?(message: string, meta?: Record<string, unknown>): void;
}

export interface AlertStateStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  /** Set only if not exists; returns true if set. */
  setNX(key: string, value: string, ttlSeconds?: number): Promise<boolean>;
  /** Increment a counter with TTL; returns new value. */
  incr(key: string, ttlSeconds?: number): Promise<number>;
  /** Add to a sorted set with score. */
  zadd(key: string, score: number, member: string): Promise<void>;
  /** Range by score. */
  zrangeByScore(key: string, min: number, max: number): Promise<string[]>;
  /** Remove from sorted set. */
  zrem(key: string, member: string): Promise<void>;
}

export interface MetricProvider {
  /** Fetch aggregated samples for a metric over a window. */
  query(params: {
    source: MetricSource;
    metric: string;
    windowSeconds: number;
    labels?: Record<string, string>;
    now: Date;
  }): Promise<MetricSample[]>;
}

export interface NotificationAdapter {
  send(payload: NotificationPayload): Promise<void>;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SEVERITY_RANK: Record<AlertSeverity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

const DEFAULT_EVALUATION_INTERVAL_MS = 15_000;
const DEFAULT_MAX_DELIVERY_ATTEMPTS = 5;
const DEFAULT_RETRY_BASE_DELAY_MS = 1_000;
const DEFAULT_DELIVERY_BUDGET_MS = 55_000;

const KEY_PREFIX = 'alert:';
const KEY_FINGERPRINT = `${KEY_PREFIX}fp:`;
const KEY_CONSECUTIVE = `${KEY_PREFIX}consec:`;
const KEY_SUPPRESS = `${KEY_PREFIX}suppress:`;
const KEY_CORRELATION = `${KEY_PREFIX}corr:`;
const KEY_ESCALATION = `${KEY_PREFIX}esc:`;
const KEY_ACTIVE = `${KEY_PREFIX}active`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

function computeFingerprint(rule: AlertRule, labels: Record<string, string>): string {
  const relevantLabels: Record<string, string> = {};
  for (const key of Object.keys(labels).sort()) {
    relevantLabels[key] = labels[key];
  }
  const raw = stableStringify({
    ruleId: rule.id,
    metric: rule.metric,
    source: rule.source,
    labels: relevantLabels,
  });
  return createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

function computeCorrelationKey(rule: AlertRule, labels: Record<string, string>): string {
  // Correlate by routing group + common service/host labels when present.
  const parts: string[] = [];
  if (rule.routingGroup) parts.push(`rg:${rule.routingGroup}`);
  if (labels.service) parts.push(`svc:${labels.service}`);
  if (labels.host) parts.push(`host:${labels.host}`);
  if (labels.cluster) parts.push(`cluster:${labels.cluster}`);
  if (parts.length === 0) parts.push(`rule:${rule.id}`);
  return parts.join('|');
}

function compare(value: number, operator: ComparisonOperator, threshold: number): boolean {
  switch (operator) {
    case '>':
      return value > threshold;
    case '>=':
      return value >= threshold;
    case '<':
      return value < threshold;
    case '<=':
      return value <= threshold;
    case '==':
      return value === threshold;
    case '!=':
      return value !== threshold;
    default:
      return false;
  }
}

function aggregate(samples: MetricSample[], aggregation: AlertRule['aggregation']): number | null {
  if (samples.length === 0) return null;
  const values = samples.map((s) => s.value).filter((v) => Number.isFinite(v));
  if (values.length === 0) return null;

  switch (aggregation) {
    case 'avg':
      return values.reduce((a, b) => a + b, 0) / values.length;
    case 'sum':
      return values.reduce((a, b) => a + b, 0);
    case 'min':
      return Math.min(...values);
    case 'max':
      return Math.max(...values);
    case 'count':
      return values.length;
    case 'p95':
      return percentile(values, 95);
    case 'p99':
      return percentile(values, 99);
    default:
      return null;
  }
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, idx))];
}

function labelsMatch(
  required: Record<string, string> | undefined,
  actual: Record<string, string>,
): boolean {
  if (!required) return true;
  for (const [k, v] of Object.entries(required)) {
    if (actual[k] !== v) return false;
  }
  return true;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function severityAtLeast(actual: AlertSeverity, min: AlertSeverity): boolean {
  return SEVERITY_RANK[actual] >= SEVERITY_RANK[min];
}

function buildMessage(rule: AlertRule, value: number, labels: Record<string, string>): string {
  const labelStr = Object.entries(labels)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
  const suffix = labelStr ? ` [${labelStr}]` : '';
  return `${rule.name}: ${rule.metric} ${rule.aggregation} = ${value} ${rule.operator} ${rule.threshold}${suffix}`;
}

// ---------------------------------------------------------------------------
// Alert Engine
// ---------------------------------------------------------------------------

export class AlertService extends EventEmitter {
  private readonly config: AlertEngineConfig;
  private readonly logger: AlertLogger;
  private readonly rules = new Map<string, AlertRule>();
  private readonly silences = new Map<string, Silence>();
  private readonly activeAlerts = new Map<string, AlertEvent>();
  private readonly escalationTimers = new Map<string, NodeJS.Timeout>();
  private evaluationTimer: NodeJS.Timeout | null = null;
  private running = false;
  private evaluating = false;

  constructor(config: AlertEngineConfig) {
    super();
    this.config = {
      evaluationIntervalMs: config.evaluationIntervalMs ?? DEFAULT_EVALUATION_INTERVAL_MS,
      maxDeliveryAttempts: config.maxDeliveryAttempts ?? DEFAULT_MAX_DELIVERY_ATTEMPTS,
      retryBaseDelayMs: config.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
      deliveryBudgetMs: config.deliveryBudgetMs ?? DEFAULT_DELIVERY_BUDGET_MS,
      ...config,
    };
    this.logger = config.logger ?? {
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
      debug: () => undefined,
    };
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  start(): void {
    if (this.running) return;
    this.running = true;
    this.logger.info('AlertService starting', {
      intervalMs: this.config.evaluationIntervalMs,
      rules: this.rules.size,
    });
    this.evaluationTimer = setInterval(() => {
      void this.evaluateAll();
    }, this.config.evaluationIntervalMs);
    // Run an initial evaluation immediately.
    void this.evaluateAll();
  }

  stop(): void {
    this.running = false;
    if (this.evaluationTimer) {
      clearInterval(this.evaluationTimer);
      this.evaluationTimer = null;
    }
    for (const timer of this.escalationTimers.values()) {
      clearTimeout(timer);
    }
    this.escalationTimers.clear();
    this.logger.info('AlertService stopped');
  }

  // -------------------------------------------------------------------------
  // Rule management
  // -------------------------------------------------------------------------

  registerRule(rule: AlertRule): void {
    this.rules.set(rule.id, rule);
    this.logger.info('Alert rule registered', { ruleId: rule.id, name: rule.name });
  }

  unregisterRule(ruleId: string): void {
    this.rules.delete(ruleId);
    this.logger.info('Alert rule unregistered', { ruleId });
  }

  getRule(ruleId: string): AlertRule | undefined {
    return this.rules.get(ruleId);
  }

  listRules(): AlertRule[] {
    return Array.from(this.rules.values());
  }

  // -------------------------------------------------------------------------
  // Silence management
  // -------------------------------------------------------------------------

  createSilence(silence: Silence): void {
    this.silences.set(silence.id, silence);
    this.logger.info('Silence created', { silenceId: silence.id, endsAt: silence.endsAt });
  }

  deleteSilence(silenceId: string): void {
    this.silences.delete(silenceId);
  }

  listSilences(): Silence[] {
    return Array.from(this.silences.values());
  }

  private isSilenced(rule: AlertRule, labels: Record<string, string>, now: Date): Silence | null {
    for (const silence of this.silences.values()) {
      if (now < silence.startsAt || now > silence.endsAt) continue;
      if (silence.ruleId && silence.ruleId !== rule.id) continue;
      if (silence.severity && silence.severity !== rule.severity) continue;
      if (!labelsMatch(silence.matchers, labels)) continue;
      return silence;
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Evaluation
  // -------------------------------------------------------------------------

  async evaluateAll(): Promise<void> {
    if (this.evaluating) return;
    this.evaluating = true;
    try {
      const now = new Date();
      const enabledRules = Array.from(this.rules.values()).filter((r) => r.enabled);
      await Promise.all(
        enabledRules.map((rule) =>
          this.evaluateRule(rule, now).catch((err) => {
            this.logger.error('Rule evaluation failed', {
              ruleId: rule.id,
              error: err instanceof Error ? err.message : String(err),
            });
          }),
        ),
      );
    } finally {
      this.evaluating = false;
    }
  }

  private async evaluateRule(rule: AlertRule, now: Date): Promise<void> {
    const samples = await this.config.metricProvider.query({
      source: rule.source,
      metric: rule.metric,
      windowSeconds: rule.windowSeconds,
      labels: rule.labels,
      now,
    });

    const filtered = samples.filter((s) => labelsMatch(rule.labels, s.labels));
    if (filtered.length === 0) {
      // No data: do not fire, but reset consecutive counters for known fingerprints.
      return;
    }

    // Group samples by label set so each distinct series is evaluated independently.
    const groups = new Map<string, { labels: Record<string, string>; samples: MetricSample[] }>();
    for (const sample of filtered) {
      const key = stableStringify(sample.labels);
      const existing = groups.get(key);
      if (existing) {
        existing.samples.push(sample);
      } else {
        groups.set(key, { labels: sample.labels, samples: [sample] });
      }
    }

    for (const group of groups.values()) {
      const value = aggregate(group.samples, rule.aggregation);
      if (value === null) continue;
      await this.evaluateSeries(rule, group.labels, value, now);
    }
  }

  private async evaluateSeries(
    rule: AlertRule,
    labels: Record<string, string>,
    value: number,
    now: Date,
  ): Promise<void> {
    const fingerprint = computeFingerprint(rule, labels);
    const breached = compare(value, rule.operator, rule.threshold);
    const consecKey = `${KEY_CONSECUTIVE}${fingerprint}`;

    if (!breached) {
      // Reset consecutive breach counter.
      await this.config.store.del(consecKey);
      // If there is an active firing alert for this fingerprint, resolve it.
      const active = this.activeAlerts.get(fingerprint);
      if (active && active.state === 'firing') {
        await this.resolveAlert(active, now);
      }
      return;
    }

    // Breached: increment consecutive counter.
    const consecutive = await this.config.store.incr(
      consecKey,
      Math.max(rule.windowSeconds * 2, 300),
    );

    if (consecutive < rule.forEvaluations) {
      this.logger.debug?.('Breach below forEvaluations threshold', {
        ruleId: rule.id,
        fingerprint,
        consecutive,
        required: rule.forEvaluations,
      });
      return;
    }

    // Suppression window check to keep false positives low.
    const suppressKey = `${KEY_SUPPRESS}${fingerprint}`;
    const suppressed = await this.config.store.get(suppressKey);
    if (suppressed) {
      this.logger.debug?.('Alert suppressed within window', { ruleId: rule.id, fingerprint });
      return;
    }

    // Silence check.
    const silence = this.isSilenced(rule, labels, now);
    if (silence) {
      this.logger.info('Alert silenced', {
        ruleId: rule.id,
        fingerprint,
        silenceId: silence.id,
      });
      return;
    }

    // Deduplication: if an active firing alert already exists, update value only.
    const existing = this.activeAlerts.get(fingerprint);
    if (existing && existing.state === 'firing') {
      existing.value = value;
      existing.message = buildMessage(rule, value, labels);
      return;
    }

    await this.fireAlert(rule, labels, value, fingerprint, now);
  }

  // -------------------------------------------------------------------------
  // Firing / resolving
  // -------------------------------------------------------------------------

  private async fireAlert(
    rule: AlertRule,
    labels: Record<string, string>,
    value: number,
    fingerprint: string,
    now: Date,
  ): Promise<void> {
    const correlationKey = computeCorrelationKey(rule, labels);
    const alert: AlertEvent = {
      id: `${rule.id}:${fingerprint}:${now.getTime()}`,
      ruleId: rule.id,
      ruleName: rule.name,
      severity: rule.severity,
      state: 'firing',
      source: rule.source,
      metric: rule.metric,
      value,
      threshold: rule.threshold,
      operator: rule.operator,
      labels,
      message: buildMessage(rule, value, labels),
      correlationKey,
      fingerprint,
      firedAt: now,
      escalationLevel: 0,
      runbook: rule.runbook,
    };

    this.activeAlerts.set(fingerprint, alert);

    // Set suppression window so the same fingerprint cannot re-fire immediately.
    const suppressKey = `${KEY_SUPPRESS}${fingerprint}`;
    await this.config.store.set(
      suppressKey,
      alert.id,
      Math.max(rule.suppressionWindowSeconds, 1),
    );

    // Record in correlation set for grouping.
    const corrKey = `${KEY_CORRELATION}${correlationKey}`;
    await this.config.store.zadd(corrKey, now.getTime(), alert.id);
    await this.config.store.set(
      `${KEY_FINGERPRINT}${fingerprint}`,
      JSON.stringify({ alertId: alert.id, correlationKey }),
      Math.max(rule.suppressionWindowSeconds * 2, 600),
    );

    this.logger.info('Alert firing', {
      alertId: alert.id,
      ruleId: rule.id,
      severity: rule.severity,
      value,
      threshold: rule.threshold,
    });

    this.emit('alert:fired', alert);

    // Execute runbook actions (non-blocking, best effort).
    if (rule.runbookActions && rule.runbookActions.length > 0) {
      void this.executeRunbookActions(rule, alert);
    }

    // Dispatch notifications and schedule escalation.
    await this.dispatchAlert(alert, rule);
  }

  private async resolveAlert(alert: AlertEvent, now: Date): Promise<void> {
    alert.state = 'resolved';
    alert.resolvedAt = now;
    this.activeAlerts.delete(alert.fingerprint);

    // Clear escalation timers.
    const timer = this.escalationTimers.get(alert.id);
    if (timer) {
      clearTimeout(timer);
      this.escalationTimers.delete(alert.id);
    }

    this.logger.info('Alert resolved', { alertId: alert.id, ruleId: alert.ruleId });
    this.emit('alert:resolved', alert);

    // Notify resolution on the channels that were used at the current escalation level.
    const rule = this.rules.get(alert.ruleId);
    if (rule) {
      const policy = this.resolvePolicy(rule, alert.labels);
      if (policy) {
        const step = policy.steps.find((s) => s.level === alert.escalationLevel) ?? policy.steps[0];
        if (step) {
          await this.sendToStep(alert, step, true);
        }
      }
    }
  }

  acknowledgeAlert(fingerprint: string, acknowledgedBy: string): AlertEvent | null {
    const alert = this.activeAlerts.get(fingerprint);
    if (!alert) return null;
    alert.state = 'acknowledged';
    alert.acknowledgedAt = new Date();
    alert.acknowledgedBy = acknowledgedBy;

    const timer = this.escalationTimers.get(alert.id);
    if (timer) {
      clearTimeout(timer);
      this.escalationTimers.delete(alert.id);
    }

    this.logger.info('Alert acknowledged', {
      alertId: alert.id,
      acknowledgedBy,
    });
    this.emit('alert:acknowledged', alert);
    return alert;
  }

  getActiveAlerts(): AlertEvent[] {
    return Array.from(this.activeAlerts.values());
  }

  // -------------------------------------------------------------------------
  // Routing & escalation
  // -------------------------------------------------------------------------

  private resolvePolicy(rule: AlertRule, labels: Record<string, string>): EscalationPolicy | null {
    const candidates = this.config.routingRules
      .filter((r) => {
        if (r.severity && !r.severity.includes(rule.severity)) return false;
        if (r.routingGroup && r.routingGroup !== rule.routingGroup) return false;
        if (r.labels && !labelsMatch(r.labels, labels)) return false;
        return true;
      })
      .sort((a, b) => b.priority - a.priority);

    for (const candidate of candidates) {
      const policy = this.config.escalationPolicies[candidate.policyId];
      if (policy) return policy;
    }
    return null;
  }

  private async dispatchAlert(alert: AlertEvent, rule: AlertRule): Promise<void> {
    const policy = this.resolvePolicy(rule, alert.labels);
    if (!policy || policy.steps.length === 0) {
      this.logger.warn('No escalation policy resolved for alert', {
        alertId: alert.id,
        ruleId: rule.id,
      });
      return;
    }

    const sortedSteps = [...policy.steps].sort((a, b) => a.level - b.level);
    const firstStep = sortedSteps[0];

    // Immediately notify the first step (level 0) to meet <1 minute latency.
    alert.escalationLevel = firstStep.level;
    await this.sendToStep(alert, firstStep, false);

    // Schedule subsequent escalation steps.
    for (const step of sortedSteps.slice(1)) {
      this.scheduleEscalation(alert, step);
    }
  }

  private scheduleEscalation(alert: AlertEvent, step: EscalationStep): void {
    const delayMs = Math.max(0, step.delaySeconds * 1000);
    const timer = setTimeout(() => {
      void (async () => {
        // Only escalate if still firing (not resolved or acknowledged).
        const current = this.activeAlerts.get(alert.fingerprint);
        if (!current || current.state !== 'firing') {
          this.escalationTimers.delete(alert.id);
          return;
        }
        current.escalationLevel = step.level;
        this.logger.info('Escalating alert', {
          alertId: current.id,
          level: step.level,
        });
        this.emit('alert:escalated', current, step.level);
        await this.sendToStep(current, step, false);
        this.escalationTimers.delete(alert.id);
      })().catch((err) => {
        this.logger.error('Escalation failed', {
          alertId: alert.id,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }, delayMs);

    this.escalationTimers.set(alert.id, timer);
  }

  private async sendToStep(
    alert: AlertEvent,
    step: EscalationStep,
    isResolution: boolean,
  ): Promise<NotificationResult[]> {
    const results: NotificationResult[] = [];
    const title = isResolution
      ? `[RESOLVED] ${alert.ruleName}`
      : `[${alert.severity.toUpperCase()}] ${alert.ruleName}`;
    const body = isResolution
      ? `Alert resolved: ${alert.message}`
      : alert.message;

    const tasks: Promise<NotificationResult>[] = [];
    for (const channel of step.channels) {
      const targets = step.targets[channel] ?? [];
      if (targets.length === 0) continue;
      const adapter = this.config.adapters[channel];
      if (!adapter) {
        this.logger.warn('No adapter configured for channel', { channel });
        continue;
      }
      for (const target of targets) {
        const payload: NotificationPayload = {
          alert,
          channel,
          targets: [target],
          escalationLevel: step.level,
          title,
          body,
          runbook: alert.runbook,
        };
        tasks.push(this.deliverWithRetry(adapter, payload));
      }
    }

    const settled = await Promise.all(tasks);
    results.push(...settled);
    return results;
  }

  private async deliverWithRetry(
    adapter: NotificationAdapter,
    payload: NotificationPayload,
  ): Promise<NotificationResult> {
    const target = payload.targets[0];
    const start = Date.now();
    let attempt = 0;
    let lastError: string | undefined;

    while (attempt < this.config.maxDeliveryAttempts) {
      attempt += 1;
      try {
        await adapter.send(payload);
        const deliveredAt = new Date();
        this.logger.info('Notification delivered', {
          channel: payload.channel,
          target,
          alertId: payload.alert.id,
          attempts: attempt,
          latencyMs: deliveredAt.getTime() - start,
        });
        return {
          channel: payload.channel,
          target,
          success: true,
          attempts: attempt,
          deliveredAt,
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        this.logger.warn('Notification attempt failed', {
          channel: payload.channel,
          target,
          attempt,
          error: lastError,
        });

        // Respect the delivery budget to keep latency under one minute.
        const elapsed = Date.now() - start;
        const backoff = this.config.retryBaseDelayMs * Math.pow(2, attempt - 1);
        if (attempt >= this.config.maxDeliveryAttempts) break;
        if (elapsed + backoff > this.config.deliveryBudgetMs) {
          this.logger.warn('Delivery budget exceeded, aborting retries', {
            channel: payload.channel,
            target,
            elapsed,
          });
          break;
        }
        await sleep(backoff);
      }
    }

    this.logger.error('Notification delivery failed', {
      channel: payload.channel,
      target,
      alertId: payload.alert.id,
      attempts: attempt,
      error: lastError,
    });
    return {
      channel: payload.channel,
      target,
      success: false,
      attempts: attempt,
      error: lastError,
    };
  }

  // -------------------------------------------------------------------------
  // Runbook automation
  // -------------------------------------------------------------------------

  private async executeRunbookActions(rule: AlertRule, alert: AlertEvent): Promise<void> {
    const actions = rule.runbookActions ?? [];
    for (const action of actions) {
      if (action.minSeverity && !severityAtLeast(alert.severity, action.minSeverity)) {
        continue;
      }
      try {
        await this.runAction(action, alert);
        this.logger.info('Runbook action executed', {
          alertId: alert.id,
          actionId: action.id,
          type: action.type,
        });
        this.emit('runbook:action', alert, action);
      } catch (err) {
        this.logger.error('Runbook action failed', {
          alertId: alert.id,
          actionId: action.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  private async runAction(action: RunbookAction, alert: AlertEvent): Promise<void> {
    const timeoutMs = action.timeoutMs ?? 10_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      if (action.type === 'webhook') {
        const response = await fetch(action.target, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            alert: {
              id: alert.id,
              ruleId: alert.ruleId,
              severity: alert.severity,
              message: alert.message,
              labels: alert.labels,
              firedAt: alert.firedAt.toISOString(),
            },
            ...action.payload,
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Webhook responded with ${response.status}`);
        }
        return;
      }
      // 'script' and 'command' actions are delegated to an external executor hook.
      this.emit('runbook:execute', {
        action,
        alert,
        timeoutMs,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  // -------------------------------------------------------------------------
  // Correlation
  // -------------------------------------------------------------------------

  async getCorrelatedAlerts(correlationKey: string, windowSeconds = 300): Promise<AlertEvent[]> {
    const now = Date.now();
    const corrKey = `${KEY_CORRELATION}${correlationKey}`;
    const ids = await this.config.store.zrangeByScore(
      corrKey,
      now - windowSeconds * 1000,
      now,
    );
    const correlated: AlertEvent[] = [];
    for (const id of ids) {
      for (const alert of this.activeAlerts.values()) {
        if (alert.id === id) {
          correlated.push(alert);
          break;
        }
      }
    }
    return correlated;
  }

  async pruneCorrelation(correlationKey: string, olderThanSeconds = 3600): Promise<void> {
    const cutoff = Date.now() - olderThanSeconds * 1000;
    const corrKey = `${KEY_CORRELATION}${correlationKey}`;
    const stale = await this.config.store.zrangeByScore(corrKey, 0, cutoff);
    for (const member of stale) {
      await this.config.store.zrem(corrKey, member);
    }
  }
}

// ---------------------------------------------------------------------------
// Notification Adapters
// ---------------------------------------------------------------------------

export class SlackAdapter implements NotificationAdapter {
  constructor(
    private readonly webhookUrl: string,
    private readonly logger?: AlertLogger,
  ) {}

  async send(payload: NotificationPayload): Promise<void> {
    const color = severityColor(payload.alert.severity);
    const body = {
      text: payload.title,
      attachments: [
        {
          color,
          title: payload.title,
          text: payload.body,
          fields: [
            { title: 'Severity', value: payload.alert.severity, short: true },
            { title: 'Rule', value: payload.alert.ruleName, short: true },
            { title: 'Value', value: String(payload.alert.value), short: true },
            { title: 'Threshold', value: String(payload.alert.threshold), short: true },
          ],
          footer: payload.runbook ? `Runbook: ${payload.runbook}` : undefined,
          ts: Math.floor(payload.alert.firedAt.getTime() / 1000),
        },
      ],
    };

    const response = await fetch(this.webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`Slack webhook failed with ${response.status}`);
    }
  }
}

export class PagerDutyAdapter implements NotificationAdapter {
  constructor(
    private readonly routingKey: string,
    private readonly apiBaseUrl = 'https://events.pagerduty.com/v2/enqueue',
  ) {}

  async send(payload: NotificationPayload): Promise<void> {
    const isResolved = payload.alert.state === 'resolved';
    const body = {
      routing_key: this.routingKey,
      event_action: isResolved ? 'resolve' : 'trigger',
      dedup_key: payload.alert.fingerprint,
      payload: {
        summary: payload.title,
        source: payload.alert.labels.host ?? payload.alert.labels.service ?? 'alert-service',
        severity: mapSeverityToPagerDuty(payload.alert.severity),
        timestamp: payload.alert.firedAt.toISOString(),
        custom_details: {
          message: payload.body,
          rule: payload.alert.ruleName,
          value: payload.alert.value,
          threshold: payload.alert.threshold,
          labels: payload.alert.labels,
          runbook: payload.runbook,
        },
      },
    };

    const response = await fetch(this.apiBaseUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`PagerDuty enqueue failed with ${response.status}`);
    }
  }
}

export class SmsAdapter implements NotificationAdapter {