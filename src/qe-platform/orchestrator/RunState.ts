import { createPlatformError } from '../policies/PlatformError';

export type PipelineStage =
  | 'INGESTION'
  | 'REQUIREMENT_ANALYSIS'
  | 'PLANNING'
  | 'HUMAN_APPROVAL'
  | 'CODE_GENERATION'
  | 'TEST_EXECUTION'
  | 'FAILURE_DIAGNOSIS';

export type RunLifecycleStatus =
  | 'INITIALIZED'
  | 'PLANNING_IN_PROGRESS'
  | 'AWAITING_HUMAN_APPROVAL'
  | 'GENERATING_CODE'
  | 'EXECUTING_TESTS'
  | 'EXECUTION_COMPLETED'
  | 'DIAGNOSING_FAILURE'
  | 'COMPLETED_SUCCESS'
  | 'COMPLETED_FAILURE'
  | 'STOPPED_REJECTED';

export interface StageExecutionRecord {
  stageName: PipelineStage;
  artifactId?: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED';
  startedAt: string;
  completedAt?: string;
  error?: string;
}

export interface PipelineRunState {
  runId: string;
  targetIssueKey: string;
  status: RunLifecycleStatus;
  currentStage: PipelineStage;
  startedAt: string;
  completedAt?: string;
  artifacts: {
    jiraRequirement?: string;
    requirementAnalysis?: string;
    testPlan?: string;
    approval?: string;
    codeGeneration?: string;
    execution?: string;
    failureDiagnosis?: string;
  };
  stages: Record<PipelineStage, StageExecutionRecord>;
}

/** Legal state transitions table enforcing deterministic lifecycle state machine */
const LEGAL_TRANSITIONS: Record<RunLifecycleStatus, Set<RunLifecycleStatus>> = {
  INITIALIZED: new Set(['PLANNING_IN_PROGRESS', 'COMPLETED_FAILURE']),
  PLANNING_IN_PROGRESS: new Set(['AWAITING_HUMAN_APPROVAL', 'COMPLETED_FAILURE']),
  AWAITING_HUMAN_APPROVAL: new Set(['GENERATING_CODE', 'STOPPED_REJECTED', 'COMPLETED_FAILURE']),
  GENERATING_CODE: new Set(['EXECUTING_TESTS', 'COMPLETED_FAILURE']),
  EXECUTING_TESTS: new Set(['EXECUTION_COMPLETED', 'COMPLETED_FAILURE']),
  EXECUTION_COMPLETED: new Set(['COMPLETED_SUCCESS', 'DIAGNOSING_FAILURE', 'COMPLETED_FAILURE']),
  DIAGNOSING_FAILURE: new Set(['COMPLETED_FAILURE']),
  COMPLETED_SUCCESS: new Set(),
  COMPLETED_FAILURE: new Set(),
  STOPPED_REJECTED: new Set(),
};

/**
 * Validates whether a state transition from currentStatus to targetStatus is legal.
 * Throws a PlatformError with code 'INVALID_STATE_TRANSITION' if illegal.
 */
export function validateStateTransition(
  currentStatus: RunLifecycleStatus,
  targetStatus: RunLifecycleStatus
): void {
  const allowed = LEGAL_TRANSITIONS[currentStatus];
  if (!allowed || !allowed.has(targetStatus)) {
    throw createPlatformError(
      'INVALID_STATE_TRANSITION',
      'VALIDATION',
      `Illegal pipeline lifecycle transition attempt from "${currentStatus}" to "${targetStatus}"`,
      { retryable: false }
    );
  }
}

