import { AgentRunContext } from '../../models/AgentRunContext';
import { BaseArtifact, createArtifact } from '../BaseArtifact';

/**
 * Payload interface representing ingested product requirement details from Jira.
 */
export interface JiraRequirementPayload {
  /** Target product issue key (e.g. APP-101) */
  issueKey: string;

  /** Issue summary / title */
  summary: string;

  /** Full issue description text */
  description: string;

  /** Extracted acceptance criteria list */
  acceptanceCriteria: string[];

  /** Issue priority (e.g. Highest, High, Medium) */
  priority?: string;

  /** Issue labels */
  labels: string[];
}

/**
 * Ingested Jira Requirement Artifact envelope.
 */
export type JiraRequirementArtifact = BaseArtifact<JiraRequirementPayload>;

/**
 * Factory helper for creating an immutable JiraRequirementArtifact.
 */
export function createJiraRequirementArtifact(
  context: AgentRunContext,
  payload: JiraRequirementPayload,
  parentArtifactId?: string,
  customArtifactId?: string
): JiraRequirementArtifact {
  if (!payload.issueKey || !payload.issueKey.trim()) {
    throw new Error('JiraRequirementPayload requires a non-empty issueKey');
  }

  return createArtifact<JiraRequirementPayload>({
    context,
    artifactType: 'jira-requirement',
    payload,
    parentArtifactId,
    customArtifactId,
  });
}
