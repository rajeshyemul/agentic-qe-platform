/**
 * Standardized classification categories for errors occurring across the Agentic QE platform.
 */
export type PlatformErrorKind =
  | 'VALIDATION'
  | 'CONNECTOR'
  | 'ARTIFACT'
  | 'AGENT'
  | 'POLICY'
  | 'EXECUTION'
  | 'CONFIGURATION'
  | 'SECURITY'
  | 'UNKNOWN';

/**
 * Standardized platform error structure for consistent failure classification across agents and orchestrators.
 */
export interface PlatformError {
  /** Error code / classification identifier (e.g., JIRA_AUTH_FAILED, TS_VALIDATION_FAILED) */
  code: string;

  /** High-level error classification category */
  kind: PlatformErrorKind;

  /** Descriptive failure message */
  message: string;

  /** Optional flag indicating whether the operation is safe to retry */
  retryable?: boolean;

  /** Optional underlying cause description */
  cause?: string;

  /** Optional stack trace */
  stack?: string;
}

/**
 * Helper factory function to construct a strongly typed PlatformError object.
 */
export function createPlatformError(
  code: string,
  kind: PlatformErrorKind,
  message: string,
  options?: { retryable?: boolean; cause?: string; stack?: string }
): PlatformError {
  return {
    code,
    kind,
    message,
    retryable: options?.retryable ?? false,
    cause: options?.cause,
    stack: options?.stack,
  };
}
