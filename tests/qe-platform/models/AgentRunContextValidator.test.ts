import { expect, test } from '@playwright/test';
import {
  AgentRunContext,
  createAgentRunContext,
  validateAgentRunContext,
} from '../../../src/qe-platform/models';

test.describe('AgentRunContextValidator', () => {
  test('should validate a complete valid AgentRunContext', () => {
    const context: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'test-case-agent',
      repository: 'ts-pw-e2e-agentic-platform',
      branch: 'agentic/APP-101',
    });

    const result = validateAgentRunContext(context);

    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  test('should validate a context with minimal required fields', () => {
    const context: AgentRunContext = {
      runId: 'RUN-20260814-150000-min001',
      platformProject: 'SCRUM',
      targetProject: 'ROOM',
      targetIssue: 'ROOM-102',
      agentId: 'execution-agent',
      environment: 'qa',
      startedAt: '2026-08-14T15:00:00.000Z',
    };

    const result = validateAgentRunContext(context);

    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  test('should reject missing required fields with structured error objects', () => {
    const invalidContext = {} as AgentRunContext;

    const result = validateAgentRunContext(invalidContext);

    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(6);

    const fieldsWithErrors = result.errors.map((e) => e.field);
    expect(fieldsWithErrors).toContain('runId');
    expect(fieldsWithErrors).toContain('platformProject');
    expect(fieldsWithErrors).toContain('targetProject');
    expect(fieldsWithErrors).toContain('targetIssue');
    expect(fieldsWithErrors).toContain('agentId');
    expect(fieldsWithErrors).toContain('environment');
    expect(fieldsWithErrors).toContain('startedAt');
  });

  test('should reject whitespace-only string fields', () => {
    const context: AgentRunContext = {
      runId: '   ',
      platformProject: '  ',
      targetProject: ' ',
      targetIssue: '',
      agentId: ' ',
      environment: ' ',
      startedAt: '2026-08-14T15:00:00.000Z',
    };

    const result = validateAgentRunContext(context);

    expect(result.valid).toBe(false);
    expect(result.errors.length).toBe(6);
  });

  test('should reject an invalid ISO-8601 date string', () => {
    const context: AgentRunContext = {
      runId: 'RUN-123',
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'agent-1',
      environment: 'qa',
      startedAt: 'not-a-valid-date',
    };

    const result = validateAgentRunContext(context);

    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].field).toBe('startedAt');
    expect(result.errors[0].message).toContain('invalid date format');
  });

  test('should reject empty strings for optional fields when supplied', () => {
    const context: AgentRunContext = {
      runId: 'RUN-123',
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'agent-1',
      environment: 'qa',
      startedAt: '2026-08-14T15:00:00.000Z',
      repository: '   ',
      branch: '',
      parentRunId: '  ',
    };

    const result = validateAgentRunContext(context);

    expect(result.valid).toBe(false);
    expect(result.errors.map((e) => e.field)).toEqual([
      'repository',
      'branch',
      'parentRunId',
    ]);
  });
});
