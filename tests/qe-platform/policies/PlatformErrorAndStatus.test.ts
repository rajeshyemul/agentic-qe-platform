import { expect, test } from '@playwright/test';
import {
  AgentExecutionResult,
  AgentStatus,
  createPlatformError,
  PlatformError,
  PlatformErrorKind,
  TestPlanArtifact,
} from '../../../src/qe-platform';

test.describe('Platform Error & Status Model', () => {
  test('should support all AgentStatus workflow lifecycle states', () => {
    const statuses: AgentStatus[] = [
      'PENDING',
      'RUNNING',
      'WAITING_FOR_APPROVAL',
      'COMPLETED',
      'FAILED',
      'BLOCKED',
      'CANCELLED',
    ];

    expect(statuses).toHaveLength(7);
    expect(statuses).toContain('WAITING_FOR_APPROVAL');
  });

  test('should create valid PlatformError instances across all PlatformErrorKind categories', () => {
    const kinds: PlatformErrorKind[] = [
      'VALIDATION',
      'CONNECTOR',
      'ARTIFACT',
      'AGENT',
      'POLICY',
      'EXECUTION',
      'CONFIGURATION',
      'UNKNOWN',
    ];

    kinds.forEach((kind) => {
      const error: PlatformError = createPlatformError(
        `ERR_${kind}`,
        kind,
        `Test error message for ${kind}`
      );

      expect(error.code).toBe(`ERR_${kind}`);
      expect(error.kind).toBe(kind);
      expect(error.message).toContain(kind);
      expect(error.retryable).toBe(false);
    });
  });

  test('should support retryable flag for transient errors (e.g. connector timeouts vs non-retryable validation)', () => {
    const transientError = createPlatformError(
      'JIRA_TIMEOUT',
      'CONNECTOR',
      'Jira REST API request timed out',
      { retryable: true, cause: 'ETIMEDOUT' }
    );

    expect(transientError.retryable).toBe(true);
    expect(transientError.cause).toBe('ETIMEDOUT');

    const permanentError = createPlatformError(
      'INVALID_ISSUE_KEY',
      'VALIDATION',
      'Specified issue key APP-9999 does not exist',
      { retryable: false }
    );

    expect(permanentError.retryable).toBe(false);
  });

  test('should integrate PlatformError seamlessly into AgentExecutionResult', () => {
    const error = createPlatformError(
      'TS_COMPILE_FAILED',
      'VALIDATION',
      'Generated spec file has TypeScript syntax errors',
      { retryable: false, stack: 'SyntaxError: Unexpected token at line 14' }
    );

    const agentResult: AgentExecutionResult<TestPlanArtifact> = {
      status: 'FAILED',
      error,
      executedAt: new Date().toISOString(),
      executionTimeMs: 450,
    };

    expect(agentResult.status).toBe('FAILED');
    expect(agentResult.outputArtifact).toBeUndefined();
    expect(agentResult.error?.code).toBe('TS_COMPILE_FAILED');
    expect(agentResult.error?.kind).toBe('VALIDATION');
    expect(agentResult.error?.retryable).toBe(false);
  });
});
