import { BaseArtifact } from '../BaseArtifact';

/** Categories of test execution failures */
export type FailureClassification =
  | 'APPLICATION_DEFECT'
  | 'LOCATOR_FAILURE'
  | 'TIMING_FAILURE'
  | 'TEST_DATA_FAILURE'
  | 'ENVIRONMENT_FAILURE';

/**
 * Payload interface for failure diagnosis & proposed AI healing.
 */
export interface FailureDiagnosisPayload {
  /** Root cause classification */
  classification: FailureClassification;

  /** Diagnostic evidence (DOM snippet, locator diff, or log snippet) */
  evidence: string;

  /** Optional proposed fix (e.g. updated locator expression) */
  proposedFix?: string;
}

/**
 * Failure Diagnosis Artifact envelope.
 */
export type FailureDiagnosisArtifact = BaseArtifact<FailureDiagnosisPayload>;
