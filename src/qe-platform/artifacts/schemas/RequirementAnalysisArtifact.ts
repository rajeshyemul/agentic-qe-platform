import { AgentRunContext } from '../../models/AgentRunContext';
import { BaseArtifact, createArtifact } from '../BaseArtifact';

/**
 * Structured QE understanding derived by the JiraExtractorAgent from raw requirements.
 */
export interface RequirementUnderstanding {
  businessObjective: string;
  primaryActor: string;
  coreRules: string[];
  implicitEdgeCases: string[];
  ambiguitiesOrRisks: string[];
  suggestedTestDimensions: string[];
}

/**
 * Payload carried inside a RequirementAnalysisArtifact.
 */
export interface RequirementAnalysisPayload {
  sourceIssueKey: string;
  understanding: RequirementUnderstanding;
}

/**
 * Platform artifact contract representing AI-derived QE analysis of a requirement.
 * Linked to source JiraRequirementArtifact via metadata.parentArtifactId.
 */
export type RequirementAnalysisArtifact = BaseArtifact<RequirementAnalysisPayload>;

/**
 * Factory helper for creating an immutable RequirementAnalysisArtifact.
 */
export function createRequirementAnalysisArtifact(
  context: AgentRunContext,
  payload: RequirementAnalysisPayload,
  parentArtifactId?: string,
  customArtifactId?: string
): RequirementAnalysisArtifact {
  if (!payload.sourceIssueKey || !payload.sourceIssueKey.trim()) {
    throw new Error('RequirementAnalysisPayload requires a non-empty sourceIssueKey');
  }

  if (!payload.understanding || !payload.understanding.businessObjective) {
    throw new Error('RequirementAnalysisPayload requires a valid understanding object with businessObjective');
  }

  return createArtifact<RequirementAnalysisPayload>({
    context,
    artifactType: 'requirement-analysis',
    payload,
    parentArtifactId,
    customArtifactId,
  });
}
