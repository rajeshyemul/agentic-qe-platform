import { AgentRunContext } from '../../models/AgentRunContext';
import { BaseArtifact, createArtifact } from '../BaseArtifact';

/** Human review gate decision outcome */
export type ApprovalDecision = 'APPROVED' | 'PARTIALLY_APPROVED' | 'REJECTED';

/**
 * Payload interface for Human Approval Gate decisions.
 */
export interface ApprovalPayload {
  /** Overall human gate decision */
  decision: ApprovalDecision;

  /** Identity of the human QE reviewer (e.g. qa-lead@company.com) */
  reviewer?: string;

  /** Array of approved scenario IDs authorized for code generation */
  approvedScenarioIds: string[];

  /** Array of excluded or rejected scenario IDs */
  excludedScenarioIds: string[];

  /** Optional QE reviewer comments/notes */
  reviewerNotes?: string;

  /** ISO 8601 approval timestamp */
  approvedAt: string;
}

/**
 * Human Approval Gate Artifact envelope.
 */
export type ApprovalArtifact = BaseArtifact<ApprovalPayload>;

/**
 * Factory helper for creating an immutable ApprovalArtifact.
 */
export function createApprovalArtifact(
  context: AgentRunContext,
  payload: ApprovalPayload,
  parentArtifactId?: string,
  customArtifactId?: string
): ApprovalArtifact {
  if (!payload.decision) {
    throw new Error('ApprovalPayload requires a valid decision (APPROVED, PARTIALLY_APPROVED, or REJECTED)');
  }

  if (!payload.reviewer || !payload.reviewer.trim()) {
    throw new Error('ApprovalPayload requires a non-empty reviewer string');
  }

  if (!Array.isArray(payload.approvedScenarioIds) || !Array.isArray(payload.excludedScenarioIds)) {
    throw new Error('ApprovalPayload requires approvedScenarioIds and excludedScenarioIds arrays');
  }

  return createArtifact<ApprovalPayload>({
    context,
    artifactType: 'approval',
    payload,
    parentArtifactId,
    customArtifactId,
  });
}
