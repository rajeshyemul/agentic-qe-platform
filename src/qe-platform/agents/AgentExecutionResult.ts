import { BaseArtifact } from '../artifacts/BaseArtifact';
import { PlatformError } from '../policies/PlatformError';

/**
 * Standardized status outcomes for an Agentic QE agent execution run.
 * - SUCCESS: Agent completed work and produced an output artifact.
 * - FAILED: Technical or business failure occurred during processing.
 * - BLOCKED: Workflow paused / awaiting external input (e.g., human review gate).
 */
export type AgentExecutionStatus = 'SUCCESS' | 'FAILED' | 'BLOCKED';

/**
 * Backward-compatible alias for PlatformError in agent execution contexts.
 */
export type AgentExecutionError = PlatformError;

/**
 * Standardized return contract for all Agentic QE agent execution runs.
 */
export interface AgentExecutionResult<TOutputArtifact extends BaseArtifact = BaseArtifact> {
  /** Overall execution status (SUCCESS, FAILED, or BLOCKED) */
  status: AgentExecutionStatus;

  /** Strongly typed output artifact produced by this agent execution step (optional on failure/blocked) */
  outputArtifact?: TOutputArtifact;

  /** Standardized platform error information if execution status is FAILED */
  error?: PlatformError;

  /** ISO 8601 UTC timestamp recording when execution completed */
  executedAt: string;

  /** Processing duration in milliseconds */
  executionTimeMs: number;
}
