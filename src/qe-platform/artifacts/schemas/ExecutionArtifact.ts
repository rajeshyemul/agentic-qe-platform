import { AgentRunContext } from '../../models/AgentRunContext';
import { BaseArtifact, createArtifact } from '../BaseArtifact';

export type ScenarioStatus = 'PASSED' | 'FAILED' | 'SKIPPED' | 'NOT_EXECUTED';
export type ExecutionCategory = 'PASSED' | 'TEST_FAILURE' | 'INFRASTRUCTURE_FAILURE' | 'EXECUTION_ERROR';

export interface ScenarioExecutionResult {
  /** Target scenario identifier (e.g. SC-APP-3-001) */
  scenarioId: string;

  /** Individual scenario status */
  status: ScenarioStatus;

  /** Scenario execution duration in milliseconds */
  durationMs: number;

  /** Spec file containing test */
  testFile: string;

  /** Test title string */
  testTitle: string;

  /** Failure error message if failed */
  errorMessage?: string;

  /** Stack trace if failed */
  stackTrace?: string;

  /** Path to screenshot attachment */
  screenshotPath?: string;

  /** Path to Playwright trace zip attachment */
  tracePath?: string;

  /** Path to video recording attachment */
  videoPath?: string;
}

export interface ExecutionResultPayload {
  /** Target product issue key (e.g. APP-3) */
  targetIssueKey: string;

  /** Unique execution run identifier (e.g. EXEC-20260826-001) */
  executionId: string;

  /** CLI command executed (e.g. npx playwright test) */
  command: string;

  /** Working directory where test executed */
  workingDirectory: string;

  /** Execution start timestamp ISO 8601 */
  startedAt: string;

  /** Execution completion timestamp ISO 8601 */
  completedAt: string;

  /** Exit code returned by test runner process */
  exitCode: number;

  /** Execution failure classification category */
  executionCategory: ExecutionCategory;

  /** Test framework name (e.g. Playwright) */
  framework: string;

  /** Test framework version */
  frameworkVersion: string;

  /** Browser engine used (e.g. chromium, firefox, webkit) */
  browser: string;

  /** Browser version */
  browserVersion: string;

  /** Sha256 checksum of materialized source code executed */
  sourceCodeHash: string;

  /** List of materialized code files executed */
  generatedFiles: string[];

  /** List of spec files executed */
  executedSpecFiles: string[];

  /** Scenario-level execution results */
  scenarios: ScenarioExecutionResult[];

  /** High-level execution summary */
  summary: {
    totalScenarios: number;
    passedCount: number;
    failedCount: number;
    skippedCount: number;
    totalDurationMs: number;
  };

  /** Process standard output */
  stdout: string;

  /** Process standard error */
  stderr: string;
}

/**
 * Execution Artifact envelope (ART-006).
 */
export type ExecutionArtifact = BaseArtifact<ExecutionResultPayload>;

/**
 * Factory helper for creating an immutable ExecutionArtifact (ART-006).
 */
export function createExecutionArtifact(
  context: AgentRunContext,
  payload: ExecutionResultPayload,
  parentArtifactId: string,
  customArtifactId?: string
): ExecutionArtifact {
  if (!parentArtifactId || !parentArtifactId.trim()) {
    throw new Error('ExecutionArtifact requires a non-empty parentArtifactId (ART-005)');
  }

  if (!payload || !payload.targetIssueKey || !payload.executionId || !Array.isArray(payload.scenarios)) {
    throw new Error('ExecutionArtifact requires a valid ExecutionResultPayload with scenarios');
  }

  return createArtifact<ExecutionResultPayload>({
    context,
    artifactType: 'execution',
    payload,
    parentArtifactId,
    customArtifactId,
  });
}
