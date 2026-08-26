import { expect, test } from '@playwright/test';
import {
  AgentExecutionResult,
  AgentRunContext,
  BaseAgent,
  createAgentRunContext,
  createArtifact,
  JiraRequirementArtifact,
  TestPlanArtifact,
} from '../../../src/qe-platform';

test.describe('Agent Execution Contracts & BaseAgent', () => {
  const context: AgentRunContext = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-101',
    agentId: 'test-case-agent',
  });

  test('should support SUCCESS status with an output artifact', () => {
    const artifact: TestPlanArtifact = createArtifact({
      context,
      artifactType: 'test-plan',
      payload: {
        issueKey: 'APP-101',
        scenarios: [
          {
            id: 'APP-101-SC01',
            title: 'Create Room Test',
            description: 'Fills form and submits',
            steps: ['Fill form', 'Submit'],
            expectedResult: 'Room created',
            classification: 'VERIFIED',
            approval: 'PENDING',
          },
        ],
      },
    });

    const result: AgentExecutionResult<TestPlanArtifact> = {
      status: 'SUCCESS',
      outputArtifact: artifact,
      executedAt: new Date().toISOString(),
      executionTimeMs: 1250,
    };

    expect(result.status).toBe('SUCCESS');
    expect(result.outputArtifact).toBeDefined();
    expect(result.outputArtifact?.metadata.artifactType).toBe('test-plan');
    expect(result.executionTimeMs).toBe(1250);
    expect(result.error).toBeUndefined();
  });

  test('should support FAILED status with error details and optional outputArtifact', () => {
    const result: AgentExecutionResult<TestPlanArtifact> = {
      status: 'FAILED',
      error: {
        code: 'PARSE_ERROR',
        kind: 'AGENT',
        message: 'Failed to extract acceptance criteria from Jira description',
        stack: 'Error: Parse failure at line 12',
      },
      executedAt: new Date().toISOString(),
      executionTimeMs: 340,
    };

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error?.code).toBe('PARSE_ERROR');
    expect(result.error?.message).toContain('acceptance criteria');
  });

  test('should support BLOCKED status when awaiting human gate approval', () => {
    const result: AgentExecutionResult = {
      status: 'BLOCKED',
      executedAt: new Date().toISOString(),
      executionTimeMs: 150,
    };

    expect(result.status).toBe('BLOCKED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error).toBeUndefined();
  });

  test('should allow creating a mock agent implementing BaseAgent interface', async () => {
    class MockTestCaseAgent implements BaseAgent<JiraRequirementArtifact, TestPlanArtifact> {
      readonly agentId = 'mock-test-case-agent';

      async run(
        runContext: AgentRunContext,
        inputArtifact?: JiraRequirementArtifact
      ): Promise<AgentExecutionResult<TestPlanArtifact>> {
        const startTime = Date.now();

        const planArtifact: TestPlanArtifact = createArtifact({
          context: runContext,
          artifactType: 'test-plan',
          payload: {
            issueKey: inputArtifact ? inputArtifact.payload.issueKey : runContext.targetIssue,
            scenarios: [
              {
                id: `${runContext.targetIssue}-SC01`,
                title: inputArtifact ? inputArtifact.payload.summary : 'Default Title',
                description: 'Generated test scenario from requirement',
                steps: ['Step 1', 'Step 2'],
                expectedResult: 'Success',
                classification: 'VERIFIED',
                approval: 'PENDING',
              },
            ],
          },
        });

        return {
          status: 'SUCCESS',
          outputArtifact: planArtifact,
          executedAt: new Date().toISOString(),
          executionTimeMs: Date.now() - startTime,
        };
      }
    }

    const reqArtifact: JiraRequirementArtifact = createArtifact({
      context,
      artifactType: 'jira-requirement',
      payload: {
        issueKey: 'APP-101',
        summary: 'Admin Room Creation',
        description: 'Allow creating hotel rooms',
        acceptanceCriteria: ['Valid room name required'],
        labels: ['admin'],
      },
    });

    const agent = new MockTestCaseAgent();
    expect(agent.agentId).toBe('mock-test-case-agent');

    const agentResult = await agent.run(context, reqArtifact);

    expect(agentResult.status).toBe('SUCCESS');
    expect(agentResult.outputArtifact?.metadata.runId).toBe(context.runId);
    expect(agentResult.outputArtifact?.payload.issueKey).toBe('APP-101');
    expect(agentResult.outputArtifact?.payload.scenarios[0].title).toBe('Admin Room Creation');
    expect(agentResult.executionTimeMs).toBeGreaterThanOrEqual(0);
  });
});
