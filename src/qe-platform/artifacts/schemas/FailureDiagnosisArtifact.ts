import { AgentRunContext } from '../../models/AgentRunContext';
import { BaseArtifact, createArtifact } from '../BaseArtifact';
import { ProposedFileChange } from './CodeGenerationArtifact';

export type FailureCategory =
  | 'LOCATOR_STALE_OR_MISSING'
  | 'TIMING_OR_ASYNC'
  | 'APPLICATION_DEFECT'
  | 'TEST_DATA_OR_STATE'
  | 'ENVIRONMENT_OR_INFRASTRUCTURE';

export type ConfidenceScore = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ProposedRemediation {
  remediationType: 'LOCATOR_UPDATE' | 'TIMING_FIX' | 'APPLICATION_DEFECT_REPORTED' | 'DATA_RESET';
  summary: string;
  proposedChanges?: ProposedFileChange[];
}

/**
 * Payload interface for failure diagnosis & proposed AI healing.
 */
export interface FailureDiagnosisPayload {
  /** Target product issue key (e.g. APP-3) */
  targetIssueKey: string;

  /** Failed scenario ID (e.g. SC-APP-3-001) */
  failedScenarioId: string;

  /** Spec file containing failed test */
  testFile: string;

  /** Root cause failure category */
  failureCategory: FailureCategory;

  /** AI diagnosis confidence score */
  confidenceScore: ConfidenceScore;

  /** Detailed root cause analysis breakdown */
  rootCauseAnalysis: {
    summary: string;
    expectedBehavior: string;
    actualBehavior: string;
    errorSnippet?: string;
  };

  /** Specific evidence citations backing diagnosis */
  evidenceReferences: {
    stackLine?: string;
    screenshotPath?: string;
    tracePath?: string;
    consoleLogSnippet?: string;
  };

  /** Proposed structured remediation */
  proposedRemediation?: ProposedRemediation;
}

/**
 * Failure Diagnosis Artifact envelope (ART-007).
 */
export type FailureDiagnosisArtifact = BaseArtifact<FailureDiagnosisPayload>;

/**
 * Factory helper for creating an immutable FailureDiagnosisArtifact (ART-007).
 */
export function createFailureDiagnosisArtifact(
  context: AgentRunContext,
  payload: FailureDiagnosisPayload,
  parentArtifactId: string,
  customArtifactId?: string
): FailureDiagnosisArtifact {
  if (!parentArtifactId || !parentArtifactId.trim()) {
    throw new Error('FailureDiagnosisArtifact requires a non-empty parentArtifactId (ART-006)');
  }

  if (!payload || !payload.targetIssueKey || !payload.failedScenarioId || !payload.failureCategory) {
    throw new Error('FailureDiagnosisArtifact requires a valid FailureDiagnosisPayload');
  }

  return createArtifact<FailureDiagnosisPayload>({
    context,
    artifactType: 'failure-diagnosis',
    payload,
    parentArtifactId,
    customArtifactId,
  });
}
