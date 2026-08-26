import { expect, test } from '@playwright/test';
import {
  AgentRunContext,
  createAgentRunContext,
  createArtifact,
  createExecutionArtifact,
  ExecutionArtifact,
  FailureDiagnosisArtifact,
  HealerAgent,
  LLMReasoningHandler,
} from '../../../src/qe-platform';

test.describe('HealerAgent Unit Tests', () => {
  const runContext: AgentRunContext = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'healer-agent-test',
  });

  const failedExecutionArtifact: ExecutionArtifact = createExecutionArtifact(
    runContext,
    {
      targetIssueKey: 'APP-3',
      executionId: 'EXEC-TEST-FAIL-001',
      command: 'npx playwright test',
      workingDirectory: '/tmp/execution',
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      exitCode: 1,
      executionCategory: 'TEST_FAILURE',
      framework: 'Playwright',
      frameworkVersion: '1.59.1',
      browser: 'chromium',
      browserVersion: '121.0',
      sourceCodeHash: 'a1b2c3d4e5f6',
      generatedFiles: ['tests/admin/create-room.spec.ts'],
      executedSpecFiles: ['tests/admin/create-room.spec.ts'],
      scenarios: [
        {
          scenarioId: 'SC-APP-3-001',
          status: 'FAILED',
          durationMs: 5200,
          testFile: 'tests/admin/create-room.spec.ts',
          testTitle: 'Create room with valid mandatory fields',
          errorMessage: 'locator.click: Timeout 5000ms exceeded waiting for #createRoom',
          stackTrace: 'Error: locator.click: Timeout 5000ms exceeded\n    at AdminRoomsPage.createRoom (tests/admin/create-room.spec.ts:14:24)',
        },
      ],
      summary: {
        totalScenarios: 1,
        passedCount: 0,
        failedCount: 1,
        skippedCount: 0,
        totalDurationMs: 5200,
      },
      stdout: '',
      stderr: 'locator.click: Timeout 5000ms exceeded waiting for #createRoom',
    },
    'ART-code-gen-APP-3-111111'
  );

  const passedExecutionArtifact: ExecutionArtifact = createExecutionArtifact(
    runContext,
    {
      targetIssueKey: 'APP-3',
      executionId: 'EXEC-TEST-PASS-001',
      command: 'npx playwright test',
      workingDirectory: '/tmp/execution',
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      exitCode: 0,
      executionCategory: 'PASSED',
      framework: 'Playwright',
      frameworkVersion: '1.59.1',
      browser: 'chromium',
      browserVersion: '121.0',
      sourceCodeHash: 'a1b2c3d4e5f6',
      generatedFiles: ['tests/admin/create-room.spec.ts'],
      executedSpecFiles: ['tests/admin/create-room.spec.ts'],
      scenarios: [
        {
          scenarioId: 'SC-APP-3-001',
          status: 'PASSED',
          durationMs: 250,
          testFile: 'tests/admin/create-room.spec.ts',
          testTitle: 'Create room with valid mandatory fields',
        },
      ],
      summary: {
        totalScenarios: 1,
        passedCount: 1,
        failedCount: 0,
        skippedCount: 0,
        totalDurationMs: 250,
      },
      stdout: '1 passed',
      stderr: '',
    },
    'ART-code-gen-APP-3-111111'
  );

  test('should return FAILED status with VALIDATION error when inputArtifact is missing', async () => {
    const agent = new HealerAgent();
    const result = await agent.run(runContext, undefined);

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error?.code).toBe('MISSING_INPUT_ARTIFACT');
    expect(result.error?.kind).toBe('VALIDATION');
  });

  test('should return FAILED status with VALIDATION error when inputArtifact is wrong type', async () => {
    const invalidArtifact = createArtifact({
      context: runContext,
      artifactType: 'test-plan',
      parentArtifactId: 'ART-req-123',
      payload: { issueKey: 'APP-3', explorationScope: {}, scenarios: [] },
    });

    const agent = new HealerAgent();
    const result = await agent.run(runContext, invalidArtifact as unknown as ExecutionArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error?.code).toBe('INVALID_INPUT_ARTIFACT');
    expect(result.error?.kind).toBe('VALIDATION');
  });

  test('should return FAILED status with VALIDATION error on cross-run diagnosis attempt', async () => {
    const crossRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'healer-test',
      customRunId: 'RUN-2026-DIFFERENT',
    });
    const agent = new HealerAgent();
    const result = await agent.run(crossRunContext, failedExecutionArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error?.code).toBe('CROSS_RUN_DIAGNOSIS_FORBIDDEN');
    expect(result.error?.kind).toBe('VALIDATION');
  });

  test('should return FAILED status with VALIDATION error when ExecutionArtifact status is PASSED (zero failures to diagnose)', async () => {
    const agent = new HealerAgent();
    const result = await agent.run(runContext, passedExecutionArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error?.code).toBe('NO_FAILURE_TO_DIAGNOSE');
    expect(result.error?.kind).toBe('VALIDATION');
  });

  test('should diagnose failed execution artifact and produce FailureDiagnosisArtifact (ART-007) preserving lineage', async () => {
    const mockLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() =>
        ({
          targetIssueKey: 'APP-3',
          failedScenarioId: 'SC-APP-3-001',
          testFile: 'tests/admin/create-room.spec.ts',
          failureCategory: 'LOCATOR_STALE_OR_MISSING',
          confidenceScore: 'HIGH',
          rootCauseAnalysis: {
            summary: 'Button selector #createRoom timed out after 5000ms due to ID change in application DOM.',
            expectedBehavior: '#createRoom button should be present and clickable.',
            actualBehavior: 'Playwright encountered TimeoutError waiting for #createRoom selector.',
            errorSnippet: 'locator.click: Timeout 5000ms exceeded waiting for #createRoom',
          },
          evidenceReferences: {
            stackLine: 'tests/admin/create-room.spec.ts:14:24',
            consoleLogSnippet: 'locator.click: Timeout 5000ms exceeded waiting for #createRoom',
          },
          proposedRemediation: {
            remediationType: 'LOCATOR_UPDATE',
            summary: 'Update selector from #createRoom to button[data-testid="create-room-btn"]',
            proposedChanges: [
              {
                filePath: 'src/support/locators/AdminRoomsPageLocators.ts',
                changeType: 'MODIFY',
                reason: 'Update stale selector #createRoom to data-testid attribute selector',
                content: 'export const createRoomBtn = \'button[data-testid="create-room-btn"]\';',
              },
            ],
          },
        }) as unknown as T,
    };

    const agent = new HealerAgent(mockLlmHandler);
    const result = await agent.run(runContext, failedExecutionArtifact);

    expect(result.status).toBe('SUCCESS');
    expect(result.error).toBeUndefined();
    expect(result.outputArtifact).toBeDefined();

    const artifact: FailureDiagnosisArtifact = result.outputArtifact!;
    expect(artifact.metadata.artifactType).toBe('failure-diagnosis');
    expect(artifact.metadata.runId).toBe(runContext.runId);
    expect(artifact.metadata.parentArtifactId).toBe(failedExecutionArtifact.metadata.artifactId);

    expect(artifact.payload.targetIssueKey).toBe('APP-3');
    expect(artifact.payload.failedScenarioId).toBe('SC-APP-3-001');
    expect(artifact.payload.failureCategory).toBe('LOCATOR_STALE_OR_MISSING');
    expect(artifact.payload.confidenceScore).toBe('HIGH');
    expect(artifact.payload.proposedRemediation?.remediationType).toBe('LOCATOR_UPDATE');
  });
});

