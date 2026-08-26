import { BaseArtifact } from '../BaseArtifact';

/**
 * Payload interface for GitHub Pull Requests submitted by GitHub PR Agent.
 */
export interface PullRequestPayload {
  /** Feature branch name (e.g. agentic/APP-101) */
  branch: string;

  /** Pull Request title */
  title: string;

  /** Full GitHub PR URL */
  url: string;

  /** Pull Request number */
  number: number;

  /** Git commit hash */
  commitHash: string;

  /** PR status (e.g. OPEN, MERGED) */
  status: string;
}

/**
 * Pull Request Artifact envelope.
 */
export type PullRequestArtifact = BaseArtifact<PullRequestPayload>;
