import { expect, test } from '@playwright/test';
import {
  AgentRunContext,
  createAgentRunContext,
  generateRunId,
} from '../../../src/qe-platform/models';

test.describe('AgentRunContext Model & Factory', () => {
  test('should generate unique structured run IDs', () => {
    const runId1 = generateRunId();
    const runId2 = generateRunId();

    expect(runId1).toMatch(/^RUN-\d{8}-\d{6}-[a-z0-9]{6}$/);
    expect(runId2).toMatch(/^RUN-\d{8}-\d{6}-[a-z0-9]{6}$/);
    expect(runId1).not.toBe(runId2);
  });

  test('should create a valid AgentRunContext using factory defaults', () => {
    const context: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'test-case-agent',
    });

    expect(context.runId).toMatch(/^RUN-/);
    expect(context.platformProject).toBe('SCRUM');
    expect(context.targetProject).toBe('APP');
    expect(context.targetIssue).toBe('APP-101');
    expect(context.agentId).toBe('test-case-agent');
    expect(context.environment).toBe('qa');
    expect(context.startedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(context.repository).toBeUndefined();
    expect(context.branch).toBeUndefined();
    expect(context.parentRunId).toBeUndefined();
  });

  test('should accept optional repository, branch, and parentRunId', () => {
    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'code-gen-agent',
      environment: 'staging',
      repository: 'ts-pw-e2e-agentic-platform',
      branch: 'agentic/APP-101',
      parentRunId: 'RUN-20260814-120000-parent1',
    });

    expect(context.environment).toBe('staging');
    expect(context.repository).toBe('ts-pw-e2e-agentic-platform');
    expect(context.branch).toBe('agentic/APP-101');
    expect(context.parentRunId).toBe('RUN-20260814-120000-parent1');
  });

  test('should support custom runId and startedAt overrides for testing', () => {
    const customTime = '2026-08-14T15:30:00.000Z';
    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'execution-agent',
      customRunId: 'RUN-20260814-CUSTOM-001',
      customStartedAt: customTime,
    });

    expect(context.runId).toBe('RUN-20260814-CUSTOM-001');
    expect(context.startedAt).toBe(customTime);
  });
});
