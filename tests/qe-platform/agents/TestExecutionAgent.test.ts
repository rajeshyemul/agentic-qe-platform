import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentRunContext,
  CodeGenerationArtifact,
  createAgentRunContext,
  createArtifact,
  ExecutionArtifact,
  TestExecutionAgent,
} from '../../../src/qe-platform';

test.describe('TestExecutionAgent Unit Tests', () => {
  const runContext: AgentRunContext = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'test-execution-agent',
  });

  const validCodeArtifact: CodeGenerationArtifact = createArtifact({
    context: runContext,
    artifactType: 'code-generation',
    parentArtifactId: 'ART-approval-APP-3-111111',
    payload: {
      issueKey: 'APP-3',
      authorizedScenarioIds: ['SC-APP-3-001'],
      generatedPageObjects: [],
      generatedSpecs: ['tests/admin/create-room.spec.ts'],
      proposedChanges: [
        {
          filePath: 'tests/admin/create-room.spec.ts',
          changeType: 'CREATE',
          reason: 'Authorized test creation',
          content: "import { test } from '@playwright/test'; test('dummy', () => {});",
        },
      ],
      validationPassed: true,
      validationErrors: [],
    },
  });

  test('should return FAILED status with VALIDATION error when inputArtifact is missing', async () => {
    const agent = new TestExecutionAgent();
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

    const agent = new TestExecutionAgent();
    const result = await agent.run(runContext, invalidArtifact as unknown as CodeGenerationArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error?.code).toBe('INVALID_INPUT_ARTIFACT');
    expect(result.error?.kind).toBe('VALIDATION');
  });

  test('should return FAILED status with VALIDATION error on cross-run execution attempt', async () => {
    const crossRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'test',
      customRunId: 'RUN-2026-DIFFERENT',
    });
    const agent = new TestExecutionAgent();
    const result = await agent.run(crossRunContext, validCodeArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error?.code).toBe('CROSS_RUN_EXECUTION_FORBIDDEN');
    expect(result.error?.kind).toBe('VALIDATION');
  });

  test('should execute deterministically and produce ExecutionArtifact (ART-006) preserving parent lineage', async () => {
    const mockRunnerTool = {
      execute: async () => ({
        targetIssueKey: 'APP-3',
        executionId: 'EXEC-TEST-001',
        command: 'npx playwright test',
        workingDirectory: path.join(process.cwd(), '.runs', runContext.runId, 'execution'),
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        exitCode: 0,
        executionCategory: 'PASSED' as const,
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
            status: 'PASSED' as const,
            durationMs: 250,
            testFile: 'tests/admin/create-room.spec.ts',
            testTitle: 'Verify room creation',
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
      }),
    };

    const mockRuntime = new (require('../../../src/qe-platform').AgentRuntime)(
      'config/agents/test_execution.yaml',
      undefined,
      undefined,
      undefined,
      undefined,
      mockRunnerTool
    );

    const agent = new TestExecutionAgent(mockRuntime);
    const result = await agent.run(runContext, validCodeArtifact);

    expect(result.status).toBe('SUCCESS');
    expect(result.error).toBeUndefined();
    expect(result.outputArtifact).toBeDefined();

    const artifact: ExecutionArtifact = result.outputArtifact!;
    expect(artifact.metadata.artifactType).toBe('execution');
    expect(artifact.metadata.runId).toBe(runContext.runId);
    expect(artifact.metadata.parentArtifactId).toBe(validCodeArtifact.metadata.artifactId);

    expect(artifact.payload.targetIssueKey).toBe('APP-3');
    expect(artifact.payload.executionCategory).toBe('PASSED');
    expect(artifact.payload.sourceCodeHash).toBe('a1b2c3d4e5f6');
    expect(artifact.payload.scenarios).toHaveLength(1);
    expect(artifact.payload.scenarios[0].scenarioId).toBe('SC-APP-3-001');

    // Clean up isolated materialization directory created during test
    const cleanupDir = path.join(process.cwd(), '.runs', runContext.runId);
    if (fs.existsSync(cleanupDir)) {
      await fs.promises.rm(cleanupDir, { recursive: true, force: true });
    }
  });
});
