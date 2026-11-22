export type RepairLevel = 'LEVEL_A' | 'LEVEL_B' | 'LEVEL_C';

export interface HealthCheckResult {
  service: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  latencyMs: number;
  message?: string;
  details?: Record<string, any>;
}

export interface SystemHealthReport {
  timestamp: string;
  overallStatus: 'healthy' | 'degraded' | 'unhealthy';
  uptimeSeconds: number;
  memoryUsageMb: {
    rss: number;
    heapTotal: number;
    heapUsed: number;
    external: number;
  };
  checks: HealthCheckResult[];
  activeErrorsCount: number;
  recentRecoveriesCount: number;
}

export interface ErrorLogEntry {
  id: string;
  timestamp: string;
  component: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  stack?: string;
  resolved: boolean;
  recoveryAttempted?: boolean;
}

export interface DiagnosticReport {
  id: string;
  timestamp: string;
  affectedComponent: string;
  rootCauseAnalysis: string;
  issueClassification: 'temporary_network' | 'configuration_error' | 'code_defect' | 'resource_exhaustion';
  recommendedRepairLevel: RepairLevel;
  remediationPlan: string[];
  safeToAutoDeploy: boolean;
  requiresOwnerApproval: boolean;
  aiModelUsed: string;
}

export interface SingleTestResult {
  module: 'Authentication' | 'Messaging' | 'Contacts' | 'Calls' | 'Status' | 'Attachments' | 'Health';
  testName: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

export interface TestSuiteSummary {
  timestamp: string;
  totalTests: number;
  passedCount: number;
  failedCount: number;
  durationMs: number;
  allPassed: boolean;
  results: SingleTestResult[];
}

export interface RepairActionResult {
  id: string;
  timestamp: string;
  level: RepairLevel;
  actionName: string;
  status: 'success' | 'failure' | 'rejected_by_policy' | 'pending_approval';
  details: string;
  rollbackAvailable?: boolean;
}

export interface MaintenanceSchedulerState {
  isRunning: boolean;
  lastHealthCheck?: string;
  lastErrorReview?: string;
  lastAiDiagnosis?: string;
  lastTestSuiteRun?: string;
  consecutiveFailures: number;
}
