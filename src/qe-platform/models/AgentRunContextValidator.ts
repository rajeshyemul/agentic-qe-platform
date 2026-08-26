import { AgentRunContext } from './AgentRunContext';

/**
 * Field-level validation error details.
 */
export interface ContextValidationError {
  /** The target field that failed validation */
  field: keyof AgentRunContext | string;

  /** Descriptive validation failure message */
  message: string;
}

/**
 * Structured result returned by AgentRunContextValidator.
 */
export interface ContextValidationResult {
  /** True if the context satisfies all structural validation rules */
  valid: boolean;

  /** Array of structural validation errors */
  errors: ContextValidationError[];

  /** Optional warning messages */
  warnings: string[];
}

/**
 * Performs structural validation on an AgentRunContext instance.
 * Checks for non-empty required fields, valid ISO-8601 timestamps,
 * and valid optional field formats without invoking external network/Jira APIs.
 */
export function validateAgentRunContext(context: AgentRunContext): ContextValidationResult {
  const errors: ContextValidationError[] = [];
  const warnings: string[] = [];

  if (!context) {
    return {
      valid: false,
      errors: [{ field: 'context', message: 'AgentRunContext cannot be null or undefined' }],
      warnings: [],
    };
  }

  // Required Field Checks
  if (!context.runId || typeof context.runId !== 'string' || context.runId.trim() === '') {
    errors.push({ field: 'runId', message: 'runId is required and must be a non-empty string' });
  }

  if (!context.platformProject || typeof context.platformProject !== 'string' || context.platformProject.trim() === '') {
    errors.push({ field: 'platformProject', message: 'platformProject is required and must be a non-empty string' });
  }

  if (!context.targetProject || typeof context.targetProject !== 'string' || context.targetProject.trim() === '') {
    errors.push({ field: 'targetProject', message: 'targetProject is required and must be a non-empty string' });
  }

  if (!context.targetIssue || typeof context.targetIssue !== 'string' || context.targetIssue.trim() === '') {
    errors.push({ field: 'targetIssue', message: 'targetIssue is required and must be a non-empty string' });
  }

  if (!context.agentId || typeof context.agentId !== 'string' || context.agentId.trim() === '') {
    errors.push({ field: 'agentId', message: 'agentId is required and must be a non-empty string' });
  }

  if (!context.environment || typeof context.environment !== 'string' || context.environment.trim() === '') {
    errors.push({ field: 'environment', message: 'environment is required and must be a non-empty string' });
  }

  // StartedAt ISO-8601 Date Format Check
  if (!context.startedAt || typeof context.startedAt !== 'string' || context.startedAt.trim() === '') {
    errors.push({ field: 'startedAt', message: 'startedAt is required and must be a valid ISO-8601 string' });
  } else {
    const timestampMs = Date.parse(context.startedAt);
    if (Number.isNaN(timestampMs)) {
      errors.push({ field: 'startedAt', message: `startedAt contains an invalid date format: "${context.startedAt}"` });
    }
  }

  // Optional Field Checks (if supplied, must be non-empty)
  if (context.repository !== undefined) {
    if (typeof context.repository !== 'string' || context.repository.trim() === '') {
      errors.push({ field: 'repository', message: 'repository, if supplied, must be a non-empty string' });
    }
  }

  if (context.branch !== undefined) {
    if (typeof context.branch !== 'string' || context.branch.trim() === '') {
      errors.push({ field: 'branch', message: 'branch, if supplied, must be a non-empty string' });
    }
  }

  if (context.parentRunId !== undefined) {
    if (typeof context.parentRunId !== 'string' || context.parentRunId.trim() === '') {
      errors.push({ field: 'parentRunId', message: 'parentRunId, if supplied, must be a non-empty string' });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
