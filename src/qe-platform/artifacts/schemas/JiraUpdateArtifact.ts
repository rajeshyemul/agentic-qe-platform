import { BaseArtifact } from '../BaseArtifact';

/**
 * Payload interface representing Jira updates applied by Jira Result Update Agent.
 */
export interface JiraUpdatePayload {
  /** Generated Jira comment ID */
  commentId: string;

  /** Key-value pairs of updated Jira fields */
  updatedFields: Record<string, string>;

  /** Target issue status transition applied (e.g. PR REVIEW, DONE) */
  transition: string;
}

/**
 * Jira Update Artifact envelope.
 */
export type JiraUpdateArtifact = BaseArtifact<JiraUpdatePayload>;
