import { GoogleGenAI } from '@google/genai';
import { DiagnosticReport, ErrorLogEntry, RepairLevel, SystemHealthReport } from './types';

// Rate limit AI calls to protect quota (max 1 diagnosis per 10 minutes unless forced)
let lastAiRunTimestamp = 0;
const MIN_AI_INTERVAL_MS = 10 * 60 * 1000;

export async function runAiDiagnostics(
  healthReport: SystemHealthReport,
  recentErrors: ErrorLogEntry[],
  force = false
): Promise<DiagnosticReport> {
  const now = Date.now();
  if (!force && now - lastAiRunTimestamp < MIN_AI_INTERVAL_MS) {
    return generateDeterministicDiagnostic(healthReport, recentErrors, 'Rate limit preserved AI quota');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return generateDeterministicDiagnostic(
      healthReport,
      recentErrors,
      'Deterministic rule engine (GEMINI_API_KEY not configured)'
    );
  }

  try {
    const ai = new GoogleGenAI();
    lastAiRunTimestamp = now;

    // Sanitize error payloads before sending to AI
    const sanitizedErrors = recentErrors.slice(0, 10).map((e) => ({
      component: e.component,
      severity: e.severity,
      message: e.message.slice(0, 200),
      timestamp: e.timestamp,
    }));

    const prompt = `You are the Autonomous AI Maintenance and Diagnostic Engine for "M R S — Private Communication Network".
Analyze the provided system health report and recent error logs:

SYSTEM HEALTH:
- Overall status: ${healthReport.overallStatus}
- Uptime: ${healthReport.uptimeSeconds} seconds
- Memory: RSS ${healthReport.memoryUsageMb.rss}MB, Heap ${healthReport.memoryUsageMb.heapUsed}MB / ${healthReport.memoryUsageMb.heapTotal}MB
- Active checks: ${JSON.stringify(healthReport.checks)}

RECENT ERRORS (${sanitizedErrors.length}):
${JSON.stringify(sanitizedErrors, null, 2)}

INSTRUCTIONS:
1. Identify the primary affected component.
2. Determine the likely root cause.
3. Classify the issue: temporary_network, configuration_error, code_defect, or resource_exhaustion.
4. Classify under the approved 3-Level Repair Policy:
   - LEVEL_A: Safe, reversible operational recovery (clear cache, reconnect listener, restart background task, retry).
   - LEVEL_B: Low-risk verified code/config repair (requires isolated branch, automated tests, compilation check).
   - LEVEL_C: High-risk (touches user accounts, encryption keys, cryptographic rules, auth schema, or destructive migrations). MUST require owner approval!
5. Provide a step-by-step remediation plan.

Respond strictly in valid JSON format with the following keys:
{
  "affectedComponent": string,
  "rootCauseAnalysis": string,
  "issueClassification": "temporary_network" | "configuration_error" | "code_defect" | "resource_exhaustion",
  "recommendedRepairLevel": "LEVEL_A" | "LEVEL_B" | "LEVEL_C",
  "remediationPlan": string[],
  "safeToAutoDeploy": boolean,
  "requiresOwnerApproval": boolean
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text || '';
    const parsed = JSON.parse(text);

    return {
      id: `DIAG-${Date.now()}`,
      timestamp: new Date().toISOString(),
      affectedComponent: parsed.affectedComponent || 'System Core',
      rootCauseAnalysis: parsed.rootCauseAnalysis || 'Automated analysis complete.',
      issueClassification: parsed.issueClassification || 'temporary_network',
      recommendedRepairLevel: parsed.recommendedRepairLevel || 'LEVEL_A',
      remediationPlan: Array.isArray(parsed.remediationPlan) ? parsed.remediationPlan : ['Run health verification'],
      safeToAutoDeploy: Boolean(parsed.safeToAutoDeploy),
      requiresOwnerApproval: Boolean(parsed.requiresOwnerApproval),
      aiModelUsed: 'gemini-3.8-flash',
    };
  } catch (err) {
    console.warn('[AI Diagnostics] Fallback to deterministic diagnosis:', err);
    return generateDeterministicDiagnostic(healthReport, recentErrors, 'Deterministic rule engine (AI inference fallback)');
  }
}

function generateDeterministicDiagnostic(
  health: SystemHealthReport,
  errors: ErrorLogEntry[],
  sourceLabel: string
): DiagnosticReport {
  const unresolved = errors.filter((e) => !e.resolved);

  if (unresolved.length === 0 && health.overallStatus === 'healthy') {
    return {
      id: `DIAG-${Date.now()}`,
      timestamp: new Date().toISOString(),
      affectedComponent: 'All Core Systems',
      rootCauseAnalysis: 'All services operating nominally. Zero active critical exceptions.',
      issueClassification: 'temporary_network',
      recommendedRepairLevel: 'LEVEL_A',
      remediationPlan: ['Continue scheduled 5-minute health monitoring', 'Retain error buffer'],
      safeToAutoDeploy: false,
      requiresOwnerApproval: false,
      aiModelUsed: sourceLabel,
    };
  }

  const primaryError = unresolved[0];
  const isHighRisk =
    primaryError?.component.includes('Auth') ||
    primaryError?.component.includes('Crypto') ||
    primaryError?.message.includes('permission') ||
    primaryError?.message.includes('encryption');

  const repairLevel: RepairLevel = isHighRisk
    ? 'LEVEL_C'
    : primaryError?.component.includes('Network') || primaryError?.component.includes('Connection')
    ? 'LEVEL_A'
    : 'LEVEL_B';

  return {
    id: `DIAG-${Date.now()}`,
    timestamp: new Date().toISOString(),
    affectedComponent: primaryError?.component || 'Backend Service',
    rootCauseAnalysis: primaryError?.message || 'Degraded subsystem health observed in periodic check.',
    issueClassification: primaryError?.message.includes('network') ? 'temporary_network' : 'code_defect',
    recommendedRepairLevel: repairLevel,
    remediationPlan: [
      repairLevel === 'LEVEL_A'
        ? 'Execute Level A operational recovery (reset listener, retry connection)'
        : repairLevel === 'LEVEL_B'
        ? 'Prepare isolated maintenance branch, run test suite, verify compilation'
        : 'Prepare change review and notify owner for explicit approval (Level C Policy)',
    ],
    safeToAutoDeploy: repairLevel === 'LEVEL_B',
    requiresOwnerApproval: repairLevel === 'LEVEL_C',
    aiModelUsed: sourceLabel,
  };
}
