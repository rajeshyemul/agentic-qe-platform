/**
 * Strongly typed AgentRunContext interface representing execution context,
 * identity, traceability anchors, and environment metadata for an Agentic QE run.
 */
export interface AgentRunContext {
  /** Unique execution run identifier (e.g., RUN-20260814-163000-a1b2c3) */
  runId: string;

  /** Platform engineering Jira project key (e.g., SCRUM) */
  platformProject: string;

  /** Target product application Jira project key (e.g., APP, ROOM, BANK) */
  targetProject: string;

  /** Target product requirement issue key (e.g., APP-101) */
  targetIssue: string;

  /** Active agent identifier (e.g., test-case-agent, code-gen-agent, execution-agent) */
  agentId: string;

  /** Target execution environment (e.g., qa, staging, dev) */
  environment: string;

  /** Optional Git repository name (e.g., ts-pw-e2e-agentic-platform) */
  repository?: string;

  /** Optional Git feature branch name (e.g., agentic/APP-101) */
  branch?: string;

  /** ISO 8601 execution start timestamp (e.g., 2026-08-14T16:30:00.000Z) */
  startedAt: string;

  /** Optional parent run identifier for child/sub-agent execution runs */
  parentRunId?: string;
}

/**
 * Input payload for creating a new AgentRunContext via factory.
 */
export interface CreateAgentRunContextInput {
  /** Platform engineering Jira project key (e.g., SCRUM) */
  platformProject: string;

  /** Target product application Jira project key (e.g., APP) */
  targetProject: string;

  /** Target product requirement issue key (e.g., APP-101) */
  targetIssue: string;

  /** Active agent identifier (e.g., test-case-agent) */
  agentId: string;

  /** Target execution environment (e.g., qa) */
  environment?: string;

  /** Optional Git repository name */
  repository?: string;

  /** Optional Git feature branch name */
  branch?: string;

  /** Optional parent run ID for nested sub-agent runs */
  parentRunId?: string;

  /** Optional custom runId override (for testing or explicit run tracking) */
  customRunId?: string;

  /** Optional custom timestamp override (for testing) */
  customStartedAt?: string;
}

/**
 * Generates a unique, structured run identifier formatted as:
 * RUN-YYYYMMDD-HHMMSS-xxxxxx
 */
export function generateRunId(date: Date = new Date()): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  const mm = pad(date.getUTCMonth() + 1);
  const dd = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const min = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  const rand = Math.random().toString(36).substring(2, 8);

  return `RUN-${yyyy}${mm}${dd}-${hh}${min}${ss}-${rand}`;
}

/**
 * Factory function to instantiate a new strongly typed AgentRunContext.
 * Automatically generates a unique runId and ISO 8601 timestamp if not provided.
 */
export function createAgentRunContext(input: CreateAgentRunContextInput): AgentRunContext {
  const now = input.customStartedAt ? new Date(input.customStartedAt) : new Date();

  return {
    runId: input.customRunId || generateRunId(now),
    platformProject: input.platformProject,
    targetProject: input.targetProject,
    targetIssue: input.targetIssue,
    agentId: input.agentId,
    environment: input.environment || 'qa',
    repository: input.repository,
    branch: input.branch,
    startedAt: input.customStartedAt || now.toISOString(),
    parentRunId: input.parentRunId,
  };
}
