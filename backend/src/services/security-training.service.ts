import { EventEmitter } from 'events';

export type TrainingCategory =
  | 'phishing'
  | 'social_engineering'
  | 'secure_coding'
  | 'incident_response';

export type TrainingFrequency = 'quarterly' | 'annual' | 'monthly';

export type CampaignStatus = 'draft' | 'scheduled' | 'active' | 'completed' | 'cancelled';

export type SimulationType =
  | 'phishing_email'
  | 'spear_phishing'
  | 'smishing'
  | 'vishing'
  | 'pretexting'
  | 'baiting';

export interface TrainingModule {
  id: string;
  title: string;
  description: string;
  category: TrainingCategory;
  durationMinutes: number;
  contentUrl?: string;
  passingScore: number;
  required: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TrainingAssignment {
  id: string;
  moduleId: string;
  userId: string;
  assignedAt: Date;
  dueAt: Date;
  completedAt?: Date;
  score?: number;
  passed?: boolean;
  attempts: number;
}

export interface QuarterlySchedule {
  id: string;
  quarter: number;
  year: number;
  startDate: Date;
  endDate: Date;
  moduleIds: string[];
  status: 'planned' | 'active' | 'completed';
}

export interface SimulationCampaign {
  id: string;
  name: string;
  type: SimulationType;
  status: CampaignStatus;
  targetUserIds: string[];
  scheduledAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  templateId?: string;
  results: SimulationResult[];
}

export interface SimulationResult {
  userId: string;
  deliveredAt?: Date;
  openedAt?: Date;
  clickedAt?: Date;
  submittedCredentialsAt?: Date;
  reportedAt?: Date;
  trainingAssigned: boolean;
}

export interface KnowledgeTest {
  id: string;
  moduleId: string;
  title: string;
  questions: KnowledgeTestQuestion[];
  passingScore: number;
  createdAt: Date;
}

export interface KnowledgeTestQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  points: number;
}

export interface KnowledgeTestAttempt {
  id: string;
  testId: string;
  userId: string;
  answers: number[];
  score: number;
  passed: boolean;
  startedAt: Date;
  completedAt: Date;
}

export interface AwarenessMetrics {
  periodStart: Date;
  periodEnd: Date;
  totalUsers: number;
  assignedCount: number;
  completedCount: number;
  passRate: number;
  averageScore: number;
  meetsPassRateTarget: boolean;
  simulationClickRate: number;
  simulationReportRate: number;
  simulationCredentialSubmissionRate: number;
}

export interface SecurityTrainingConfig {
  passRateTarget: number;
  defaultPassingScore: number;
  quarterlyTrainingEnabled: boolean;
  simulationEnabled: boolean;
  reminderDaysBeforeDue: number;
}

const DEFAULT_CONFIG: SecurityTrainingConfig = {
  passRateTarget: 0.95,
  defaultPassingScore: 80,
  quarterlyTrainingEnabled: true,
  simulationEnabled: true,
  reminderDaysBeforeDue: 3,
};

const QUARTER_MONTHS: Record<number, [number, number]> = {
  1: [0, 2],
  2: [3, 5],
  3: [6, 8],
  4: [9, 11],
};

function generateId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

function startOfQuarter(year: number, quarter: number): Date {
  const [startMonth] = QUARTER_MONTHS[quarter];
  return new Date(Date.UTC(year, startMonth, 1, 0, 0, 0, 0));
}

function endOfQuarter(year: number, quarter: number): Date {
  const [, endMonth] = QUARTER_MONTHS[quarter];
  return new Date(Date.UTC(year, endMonth + 1, 0, 23, 59, 59, 999));
}

function getQuarterForDate(date: Date): { year: number; quarter: number } {
  const year = date.getUTCFullYear();
  const quarter = Math.floor(date.getUTCMonth() / 3) + 1;
  return { year, quarter };
}

export class SecurityTrainingService extends EventEmitter {
  private readonly config: SecurityTrainingConfig;
  private readonly modules = new Map<string, TrainingModule>();
  private readonly assignments = new Map<string, TrainingAssignment>();
  private readonly schedules = new Map<string, QuarterlySchedule>();
  private readonly campaigns = new Map<string, SimulationCampaign>();
  private readonly tests = new Map<string, KnowledgeTest>();
  private readonly attempts = new Map<string, KnowledgeTestAttempt>();

  constructor(config: Partial<SecurityTrainingConfig> = {}) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.seedDefaultCurriculum();
  }

  private seedDefaultCurriculum(): void {
    const defaults: Array<Omit<TrainingModule, 'id' | 'createdAt' | 'updatedAt'>> = [
      {
        title: 'Phishing Awareness',
        description:
          'Recognize phishing emails, suspicious links, and credential harvesting attempts.',
        category: 'phishing',
        durationMinutes: 20,
        passingScore: this.config.defaultPassingScore,
        required: true,
        version: 1,
      },
      {
        title: 'Social Engineering Defense',
        description:
          'Identify pretexting, baiting, tailgating, and other social engineering tactics.',
        category: 'social_engineering',
        durationMinutes: 25,
        passingScore: this.config.defaultPassingScore,
        required: true,
        version: 1,
      },
      {
        title: 'Secure Coding Fundamentals',
        description:
          'Apply secure coding practices: input validation, output encoding, secrets handling, and dependency hygiene.',
        category: 'secure_coding',
        durationMinutes: 30,
        passingScore: this.config.defaultPassingScore,
        required: true,
        version: 1,
      },
      {
        title: 'Incident Response Basics',
        description:
          'Understand incident detection, reporting, containment, and post-incident review.',
        category: 'incident_response',
        durationMinutes: 25,
        passingScore: this.config.defaultPassingScore,
        required: true,
        version: 1,
      },
    ];

    for (const moduleDef of defaults) {
      this.createModule(moduleDef);
    }
  }

  // ---------------------------------------------------------------------------
  // Curriculum management
  // ---------------------------------------------------------------------------

  createModule(
    input: Omit<TrainingModule, 'id' | 'createdAt' | 'updatedAt'>,
  ): TrainingModule {
    const now = new Date();
    const module: TrainingModule = {
      ...input,
      id: generateId('mod'),
      createdAt: now,
      updatedAt: now,
    };
    this.modules.set(module.id, module);
    this.emit('module:created', module);
    return module;
  }

  updateModule(
    moduleId: string,
    updates: Partial<Omit<TrainingModule, 'id' | 'createdAt'>>,
  ): TrainingModule {
    const existing = this.modules.get(moduleId);
    if (!existing) {
      throw new Error(`Training module not found: ${moduleId}`);
    }
    const updated: TrainingModule = {
      ...existing,
      ...updates,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date(),
    };
    this.modules.set(moduleId, updated);
    this.emit('module:updated', updated);
    return updated;
  }

  getModule(moduleId: string): TrainingModule | undefined {
    return this.modules.get(moduleId);
  }

  listModules(category?: TrainingCategory): TrainingModule[] {
    const all = Array.from(this.modules.values());
    return category ? all.filter((m) => m.category === category) : all;
  }

  getRequiredModules(): TrainingModule[] {
    return this.listModules().filter((m) => m.required);
  }

  // ---------------------------------------------------------------------------
  // Quarterly scheduling
  // ---------------------------------------------------------------------------

  createQuarterlySchedule(
    year: number,
    quarter: number,
    moduleIds?: string[],
  ): QuarterlySchedule {
    if (quarter < 1 || quarter > 4) {
      throw new Error(`Invalid quarter: ${quarter}`);
    }
    const existing = this.findSchedule(year, quarter);
    if (existing) {
      return existing;
    }

    const resolvedModuleIds =
      moduleIds && moduleIds.length > 0
        ? moduleIds
        : this.getRequiredModules().map((m) => m.id);

    for (const id of resolvedModuleIds) {
      if (!this.modules.has(id)) {
        throw new Error(`Training module not found: ${id}`);
      }
    }

    const schedule: QuarterlySchedule = {
      id: generateId('qtr'),
      quarter,
      year,
      startDate: startOfQuarter(year, quarter),
      endDate: endOfQuarter(year, quarter),
      moduleIds: resolvedModuleIds,
      status: 'planned',
    };
    this.schedules.set(schedule.id, schedule);
    this.emit('schedule:created', schedule);
    return schedule;
  }

  findSchedule(year: number, quarter: number): QuarterlySchedule | undefined {
    return Array.from(this.schedules.values()).find(
      (s) => s.year === year && s.quarter === quarter,
    );
  }

  getCurrentQuarterSchedule(now: Date = new Date()): QuarterlySchedule {
    const { year, quarter } = getQuarterForDate(now);
    return this.createQuarterlySchedule(year, quarter);
  }

  activateSchedule(scheduleId: string): QuarterlySchedule {
    const schedule = this.schedules.get(scheduleId);
    if (!schedule) {
      throw new Error(`Schedule not found: ${scheduleId}`);
    }
    schedule.status = 'active';
    this.schedules.set(scheduleId, schedule);
    this.emit('schedule:activated', schedule);
    return schedule;
  }

  completeSchedule(scheduleId: string): QuarterlySchedule {
    const schedule = this.schedules.get(scheduleId);
    if (!schedule) {
      throw new Error(`Schedule not found: ${scheduleId}`);
    }
    schedule.status = 'completed';
    this.schedules.set(scheduleId, schedule);
    this.emit('schedule:completed', schedule);
    return schedule;
  }

  listSchedules(): QuarterlySchedule[] {
    return Array.from(this.schedules.values());
  }

  // ---------------------------------------------------------------------------
  // Assignments
  // ---------------------------------------------------------------------------

  assignTraining(
    userId: string,
    moduleId: string,
    dueAt?: Date,
  ): TrainingAssignment {
    if (!this.modules.has(moduleId)) {
      throw new Error(`Training module not found: ${moduleId}`);
    }
    const now = new Date();
    const defaultDue = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const assignment: TrainingAssignment = {
      id: generateId('asg'),
      moduleId,
      userId,
      assignedAt: now,
      dueAt: dueAt ?? defaultDue,
      attempts: 0,
    };
    this.assignments.set(assignment.id, assignment);
    this.emit('assignment:created', assignment);
    return assignment;
  }

  assignQuarterlyTraining(
    userIds: string[],
    year: number,
    quarter: number,
  ): TrainingAssignment[] {
    const schedule = this.createQuarterlySchedule(year, quarter);
    const created: TrainingAssignment[] = [];
    for (const userId of userIds) {
      for (const moduleId of schedule.moduleIds) {
        const existing = this.findAssignment(userId, moduleId, schedule.endDate);
        if (existing) {
          created.push(existing);
          continue;
        }
        created.push(this.assignTraining(userId, moduleId, schedule.endDate));
      }
    }
    return created;
  }

  private findAssignment(
    userId: string,
    moduleId: string,
    dueBefore?: Date,
  ): TrainingAssignment | undefined {
    return Array.from(this.assignments.values()).find(
      (a) =>
        a.userId === userId &&
        a.moduleId === moduleId &&
        (!dueBefore || a.dueAt.getTime() <= dueBefore.getTime()),
    );
  }

  getAssignment(assignmentId: string): TrainingAssignment | undefined {
    return this.assignments.get(assignmentId);
  }

  listAssignmentsForUser(userId: string): TrainingAssignment[] {
    return Array.from(this.assignments.values()).filter(
      (a) => a.userId === userId,
    );
  }

  listOverdueAssignments(now: Date = new Date()): TrainingAssignment[] {
    return Array.from(this.assignments.values()).filter(
      (a) => !a.completedAt && a.dueAt.getTime() < now.getTime(),
    );
  }

  getAssignmentsDueForReminder(now: Date = new Date()): TrainingAssignment[] {
    const threshold = new Date(
      now.getTime() + this.config.reminderDaysBeforeDue * 24 * 60 * 60 * 1000,
    );
    return Array.from(this.assignments.values()).filter(
      (a) =>
        !a.completedAt &&
        a.dueAt.getTime() <= threshold.getTime() &&
        a.dueAt.getTime() >= now.getTime(),
    );
  }

  // ---------------------------------------------------------------------------
  // Knowledge tests
  // ---------------------------------------------------------------------------

  createKnowledgeTest(
    input: Omit<KnowledgeTest, 'id' | 'createdAt'>,
  ): KnowledgeTest {
    if (!this.modules.has(input.moduleId)) {
      throw new Error(`Training module not found: ${input.moduleId}`);
    }
    const test: KnowledgeTest = {
      ...input,
      id: generateId('tst'),
      createdAt: new Date(),
    };
    this.tests.set(test.id, test);
    this.emit('test:created', test);
    return test;
  }

  getKnowledgeTest(testId: string): KnowledgeTest | undefined {
    return this.tests.get(testId);
  }

  listKnowledgeTests(moduleId?: string): KnowledgeTest[] {
    const all = Array.from(this.tests.values());
    return moduleId ? all.filter((t) => t.moduleId === moduleId) : all;
  }

  scoreKnowledgeTest(
    testId: string,
    answers: number[],
  ): { score: number; passed: boolean; correctCount: number; totalPoints: number } {
    const test = this.tests.get(testId);
    if (!test) {
      throw new Error(`Knowledge test not found: ${testId}`);
    }
    if (answers.length !== test.questions.length) {
      throw new Error(
        `Expected ${test.questions.length} answers, received ${answers.length}`,
      );
    }

    let earned = 0;
    let totalPoints = 0;
    let correctCount = 0;

    test.questions.forEach((question, index) => {
      totalPoints += question.points;
      if (answers[index] === question.correctOptionIndex) {
        earned += question.points;
        correctCount += 1;
      }
    });

    const score = totalPoints > 0 ? (earned / totalPoints) * 100 : 0;
    const passed = score >= test.passingScore;
    return { score, passed, correctCount, totalPoints };
  }

  submitKnowledgeTest(
    testId: string,
    userId: string,
    answers: number[],
    assignmentId?: string,
  ): KnowledgeTestAttempt {
    const test = this.tests.get(testId);
    if (!test) {
      throw new Error(`Knowledge test not found: ${testId}`);
    }
    const { score, passed } = this.scoreKnowledgeTest(testId, answers);
    const now = new Date();
    const attempt: KnowledgeTestAttempt = {
      id: generateId('att'),
      testId,
      userId,
      answers,
      score,
      passed,
      startedAt: now,
      completedAt: now,
    };
    this.attempts.set(attempt.id, attempt);

    if (assignmentId) {
      const assignment = this.assignments.get(assignmentId);
      if (assignment && assignment.userId === userId) {
        assignment.attempts += 1;
        assignment.score = score;
        assignment.passed = passed;
        if (passed) {
          assignment.completedAt = now;
        }
        this.assignments.set(assignmentId, assignment);
        this.emit('assignment:updated', assignment);
      }
    }

    this.emit('test:attempted', attempt);
    return attempt;
  }

  listAttemptsForUser(userId: string): KnowledgeTestAttempt[] {
    return Array.from(this.attempts.values()).filter(
      (a) => a.userId === userId,
    );
  }

  // ---------------------------------------------------------------------------
  // Simulated attack campaigns
  // ---------------------------------------------------------------------------

  createSimulationCampaign(input: {
    name: string;
    type: SimulationType;
    targetUserIds: string[];
    scheduledAt?: Date;
    templateId?: string;
  }): SimulationCampaign {
    const campaign: SimulationCampaign = {
      id: generateId('cmp'),
      name: input.name,
      type: input.type,
      status: input.scheduledAt ? 'scheduled' : 'draft',
      targetUserIds: [...input.targetUserIds],
      scheduledAt: input.scheduledAt,
      templateId: input.templateId,
      results: input.targetUserIds.map((userId) => ({
        userId,
        trainingAssigned: false,
      })),
    };
    this.campaigns.set(campaign.id, campaign);
    this.emit('campaign:created', campaign);
    return campaign;
  }

  getCampaign(campaignId: string): SimulationCampaign | undefined {
    return this.campaigns.get(campaignId);
  }

  listCampaigns(status?: CampaignStatus): SimulationCampaign[] {
    const all = Array.from(this.campaigns.values());
    return status ? all.filter((c) => c.status === status) : all;
  }

  startCampaign(campaignId: string): SimulationCampaign {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) {
      throw new Error(`Simulation campaign not found: ${campaignId}`);
    }
    if (campaign.status === 'completed' || campaign.status === 'cancelled') {
      throw new Error(`Cannot start campaign in status: ${campaign.status}`);
    }
    campaign.status = 'active';
    campaign.startedAt = new Date();
    this.campaigns.set(campaignId, campaign);
    this.emit('campaign:started', campaign);
    return campaign;
  }

  completeCampaign(campaignId: string): SimulationCampaign {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) {
      throw new Error(`Simulation campaign not found: ${campaignId}`);
    }
    campaign.status = 'completed';
    campaign.completedAt = new Date();
    this.campaigns.set(campaignId, campaign);
    this.emit('campaign:completed', campaign);
    return campaign;
  }

  cancelCampaign(campaignId: string): SimulationCampaign {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) {
      throw new Error(`Simulation campaign not found: ${campaignId}`);
    }
    campaign.status = 'cancelled';
    this.campaigns.set(campaignId, campaign);
    this.emit('campaign:cancelled', campaign);
    return campaign;
  }

  recordSimulationEvent(
    campaignId: string,
    userId: string,
    event: 'delivered' | 'opened' | 'clicked' | 'submitted_credentials' | 'reported',
  ): SimulationResult {
    const campaign = this.campaigns.get(campaignId);
    if (!campaign) {
      throw new Error(`Simulation campaign not found: ${campaignId}`);
    }
    let result = campaign.results.find((r) => r.userId === userId);
    if (!result) {
      result = { userId, trainingAssigned: false };
      campaign.results.push(result);
    }
    const now = new Date();
    switch (event) {
      case 'delivered':
        result.deliveredAt = result.deliveredAt ?? now;
        break;
      case 'opened':
        result.openedAt = result.openedAt ?? now;
        break;
      case 'clicked':
        result.clickedAt = result.clickedAt ?? now;
        break;
      case 'submitted_credentials':
        result.submittedCredentialsAt = result.submittedCredentialsAt ?? now;
        break;
      case 'reported':
        result.reportedAt = result.reportedAt ?? now;
        break;
    }

    if (
      (event === 'clicked' || event === 'submitted_credentials') &&
      !result.trainingAssigned
    ) {
      const phishingModule = this.listModules('phishing')[0];
      if (phishingModule) {
        this.assignTraining(userId, phishingModule.id);
        result.trainingAssigned = true;
      }
    }

    this.campaigns.set(campaignId, campaign);
    this.emit('campaign:event', { campaignId, userId, event, result });
    return result;
  }

  // ---------------------------------------------------------------------------
  // Awareness metrics
  // ---------------------------------------------------------------------------

  calculateAwarenessMetrics(
    periodStart: Date,
    periodEnd: Date,
    totalUsers: number,
  ): AwarenessMetrics {
    const inPeriod = (date?: Date): boolean =>
      !!date &&
      date.getTime() >= periodStart.getTime() &&
      date.getTime() <= periodEnd.getTime();

    const periodAssignments = Array.from(this.assignments.values()).filter(
      (a) => inPeriod(a.assignedAt),
    );
    const completed = periodAssignments.filter((a) => !!a.completedAt);
    const passed = completed.filter((a) => a.passed === true);
    const scored = completed.filter((a) => typeof a.score === 'number');

    const passRate =
      completed.length > 0 ? passed.length / completed.length : 0;
    const averageScore =
      scored.length > 0
        ? scored.reduce((sum, a) => sum + (a.score ?? 0), 0) / scored.length
        : 0;

    const periodCampaigns = Array.from(this.campaigns.values()).filter(
      (c) =>
        inPeriod(c.startedAt) ||
        inPeriod(c.completedAt) ||
        (c.scheduledAt && inPeriod(c.scheduledAt)),
    );

    let delivered = 0;
    let clicked = 0;
    let reported = 0;
    let submitted = 0;

    for (const campaign of periodCampaigns) {
      for (const result of campaign.results) {
        if (result.deliveredAt) delivered += 1;
        if (result.clickedAt) clicked += 1;
        if (result.reportedAt) reported += 1;
        if (result.submittedCredentialsAt) submitted += 1;
      }
    }

    return {
      periodStart,
      periodEnd,
      totalUsers,
      assignedCount: periodAssignments.length,
      completedCount: completed.length,
      passRate,
      averageScore,
      meetsPassRateTarget: passRate >= this.config.passRateTarget,
      simulationClickRate: delivered > 0 ? clicked / delivered : 0,
      simulationReportRate: delivered > 0 ? reported / delivered : 0,
      simulationCredentialSubmissionRate: delivered > 0 ? submitted / delivered : 0,
    };
  }

  calculateQuarterlyAwarenessMetrics(
    year: number,
    quarter: number,
    totalUsers: number,
  ): AwarenessMetrics {
    return this.calculateAwarenessMetrics(
      startOfQuarter(year, quarter),
      endOfQuarter(year, quarter),
      totalUsers,
    );
  }

  getPassRateTarget(): number {
    return this.config.passRateTarget;
  }

  getConfig(): SecurityTrainingConfig {
    return { ...this.config };
  }
}

export default SecurityTrainingService;