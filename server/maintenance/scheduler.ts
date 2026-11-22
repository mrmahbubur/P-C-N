import { runSystemHealthChecks, getRecentErrors, recordSystemError } from './monitor';
import { runAiDiagnostics } from './ai-diagnostics';
import { executeOperationalRecovery } from './repair-engine';
import { notifyOwner } from './owner-notifications';
import { MaintenanceSchedulerState } from './types';

let isRunning = false;
let executionLock = false;

const state: MaintenanceSchedulerState = {
  isRunning: false,
  consecutiveFailures: 0,
};

let fiveMinInterval: NodeJS.Timeout | null = null;
let fifteenMinInterval: NodeJS.Timeout | null = null;

export function startMaintenanceScheduler(): void {
  if (isRunning) return;
  isRunning = true;
  state.isRunning = true;

  console.log('[Maintenance Scheduler] Autonomous AI maintenance scheduler started.');

  // Run initial health verification
  setTimeout(() => {
    execute5MinHealthRoutine();
  }, 5000);

  // 1. Every 5 minutes: Lightweight availability & endpoint health checks
  fiveMinInterval = setInterval(() => {
    execute5MinHealthRoutine();
  }, 5 * 60 * 1000);

  // 2. Every 15 minutes: Review critical errors & Level A recovery
  fifteenMinInterval = setInterval(() => {
    execute15MinErrorReview();
  }, 15 * 60 * 1000);
}

export function stopMaintenanceScheduler(): void {
  if (fiveMinInterval) clearInterval(fiveMinInterval);
  if (fifteenMinInterval) clearInterval(fifteenMinInterval);
  isRunning = false;
  state.isRunning = false;
  console.log('[Maintenance Scheduler] Autonomous AI maintenance scheduler stopped.');
}

export function getSchedulerState(): MaintenanceSchedulerState {
  return { ...state };
}

async function execute5MinHealthRoutine(): Promise<void> {
  if (executionLock) return;
  executionLock = true;

  try {
    const health = await runSystemHealthChecks();
    state.lastHealthCheck = health.timestamp;

    if (health.overallStatus === 'unhealthy') {
      state.consecutiveFailures += 1;
      console.warn(`[Maintenance Scheduler] System degraded or unhealthy. Failures count: ${state.consecutiveFailures}`);

      if (state.consecutiveFailures >= 2) {
        notifyOwner(
          'OUTAGE',
          'System Subsystem Degraded',
          `Health checks reported status "${health.overallStatus}". Triggering operational diagnostics.`,
          'Review deep health diagnostics endpoint'
        );
      }
    } else {
      state.consecutiveFailures = 0;
    }
  } catch (err: any) {
    recordSystemError('Scheduler5Min', err, 'high');
  } finally {
    executionLock = false;
  }
}

async function execute15MinErrorReview(): Promise<void> {
  if (executionLock) return;
  executionLock = true;

  try {
    state.lastErrorReview = new Date().toISOString();
    const unresolvedErrors = getRecentErrors(true);

    if (unresolvedErrors.length === 0) {
      return;
    }

    console.log(`[Maintenance Scheduler] Found ${unresolvedErrors.length} unresolved errors. Inspecting...`);

    // Level A Operational Recovery attempt
    const hasConnectionError = unresolvedErrors.some(
      (e) => e.component.includes('Network') || e.message.includes('timeout') || e.message.includes('connect')
    );

    if (hasConnectionError) {
      console.log('[Maintenance Scheduler] Applying Level A operational recovery for connection timeout...');
      await executeOperationalRecovery('reconnect_persistence_listeners');
    }

    // Trigger AI Diagnostic only if critical errors exist
    const hasCritical = unresolvedErrors.some((e) => e.severity === 'critical' || e.severity === 'high');
    if (hasCritical) {
      const health = await runSystemHealthChecks();
      const diag = await runAiDiagnostics(health, unresolvedErrors, false);
      state.lastAiDiagnosis = diag.timestamp;

      console.log(`[Maintenance Scheduler] AI Diagnosis completed: ${diag.rootCauseAnalysis}`);

      if (diag.requiresOwnerApproval) {
        notifyOwner(
          'APPROVAL_REQUIRED',
          `Level C Fix Required: ${diag.affectedComponent}`,
          diag.rootCauseAnalysis,
          diag.remediationPlan.join('; ')
        );
      }
    }
  } catch (err: any) {
    recordSystemError('Scheduler15Min', err, 'high');
  } finally {
    executionLock = false;
  }
}
