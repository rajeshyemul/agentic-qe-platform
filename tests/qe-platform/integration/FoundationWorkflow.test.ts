import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentExecutionResult,
  AgentRunContext,
  AgentStatus,
  ApprovalArtifact,
  BaseAgent,
  createAgentRunContext,
  createArtifact,
  createPlatformError,
  FileArtifactStore,
  JiraRequirementArtifact,
  PlatformError,
  TestPlanArtifact,
} from '../../../src/qe-platform';

test.describe('Milestone 1 Foundation Integration Test (SCRUM-34)', () => {
  let testBaseDir: string;
  let artifactStore: FileArtifactStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testBaseDir = path.join(process.cwd(), `temp-foundation-artifacts-${uniqueId}`);
    artifactStore = new FileArtifactStore(testBaseDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testBaseDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  test('should execute complete end-to-end foundation workflow across all contracts', async () => {
    // =========================================================================
    // STEP 1: Establish Run Context & Traceability Anchors (SCRUM-28)
    // =========================================================================
    const runContext: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'test-case-agent',
      environment: 'qa',
      repository: 'ts-pw-e2e-agentic-platform',
      branch: 'agentic/APP-101',
    });

    expect(runContext.runId).toMatch(/^RUN-\d{8}-\d{6}-[a-z0-9]{6}$/);
    expect(runContext.platformProject).toBe('SCRUM');
    expect(runContext.targetProject).toBe('APP');
    expect(runContext.targetIssue).toBe('APP-101');

    // =========================================================================
    // STEP 2: Ingest Product Requirement into JiraRequirementArtifact (SCRUM-29 & 30)
    // =========================================================================
    const reqArtifact: JiraRequirementArtifact = createArtifact({
      context: runContext,
      artifactType: 'jira-requirement',
      payload: {
        issueKey: 'APP-101',
        summary: 'Admin user can create hotel rooms',
        description: 'As an admin, I want to add new rooms to the catalog with name, type, and price.',
        acceptanceCriteria: [
          'AC1: Room name is mandatory and unique',
          'AC2: Room price must be a positive integer',
        ],
        priority: 'High',
        labels: ['admin', 'rooms', 'smoke'],
      },
    });

    expect(reqArtifact.metadata.runId).toBe(runContext.runId);
    expect(reqArtifact.metadata.createdBy).toBe('test-case-agent');
    expect(reqArtifact.payload.issueKey).toBe('APP-101');

    // Persist requirement artifact
    await artifactStore.save(reqArtifact);

    // =========================================================================
    // STEP 3: Execute Mock Test Case Agent implementing BaseAgent (SCRUM-31)
    // =========================================================================
    class MockTestCaseGenerationAgent implements BaseAgent<JiraRequirementArtifact, TestPlanArtifact> {
      readonly agentId = 'mock-test-case-agent';

      async run(
        context: AgentRunContext,
        inputArtifact?: JiraRequirementArtifact
      ): Promise<AgentExecutionResult<TestPlanArtifact>> {
        const startTime = Date.now();

        if (!inputArtifact) {
          return {
            status: 'FAILED',
            error: createPlatformError(
              'MISSING_INPUT',
              'VALIDATION',
              'Test Case Agent requires a JiraRequirementArtifact input'
            ),
            executedAt: new Date().toISOString(),
            executionTimeMs: Date.now() - startTime,
          };
        }

        const testPlanPayload = {
          issueKey: inputArtifact.payload.issueKey,
          scenarios: [
            {
              id: `${inputArtifact.payload.issueKey}-SC01`,
              title: 'Create room with valid required fields',
              description: 'Enters valid name, type, price and verifies creation',
              steps: ['Navigate to admin/rooms', 'Fill form', 'Click submit'],
              expectedResult: 'Room is displayed in room list',
              classification: 'VERIFIED' as const,
              approval: 'PENDING' as const,
            },
            {
              id: `${inputArtifact.payload.issueKey}-SC02`,
              title: 'Create room with duplicate name',
              description: 'Enters duplicate room name and verifies error',
              steps: ['Fill duplicate name', 'Click submit'],
              expectedResult: 'Error message is shown',
              classification: 'VERIFIED' as const,
              approval: 'PENDING' as const,
            },
          ],
        };

        const testPlanArtifact: TestPlanArtifact = createArtifact({
          context,
          artifactType: 'test-plan',
          payload: testPlanPayload,
        });

        return {
          status: 'SUCCESS',
          outputArtifact: testPlanArtifact,
          executedAt: new Date().toISOString(),
          executionTimeMs: Date.now() - startTime,
        };
      }
    }

    const testCaseAgent = new MockTestCaseGenerationAgent();
    const agentResult = await testCaseAgent.run(runContext, reqArtifact);

    expect(agentResult.status).toBe('SUCCESS');
    expect(agentResult.outputArtifact).toBeDefined();
    expect(agentResult.error).toBeUndefined();

    const generatedTestPlan = agentResult.outputArtifact!;
    expect(generatedTestPlan.metadata.runId).toBe(runContext.runId);
    expect(generatedTestPlan.payload.scenarios).toHaveLength(2);

    // =========================================================================
    // STEP 4: Persist & Load TestPlanArtifact via FileArtifactStore (SCRUM-32)
    // =========================================================================
    const testPlanFilePath = await artifactStore.save(generatedTestPlan);
    expect(fs.existsSync(testPlanFilePath)).toBe(true);

    const loadedTestPlan = await artifactStore.load<TestPlanArtifact>(
      generatedTestPlan.metadata.artifactId
    );

    expect(loadedTestPlan).toBeDefined();
    expect(loadedTestPlan?.metadata.artifactId).toBe(generatedTestPlan.metadata.artifactId);
    expect(loadedTestPlan?.metadata.runId).toBe(runContext.runId);
    expect(loadedTestPlan?.payload.scenarios[0].id).toBe('APP-101-SC01');

    // =========================================================================
    // STEP 5: Simulate Human Review Gate Decision -> ApprovalArtifact (SCRUM-30 & 32)
    // =========================================================================
    const approvalArtifact: ApprovalArtifact = createArtifact({
      context: runContext,
      artifactType: 'approval',
      payload: {
        decision: 'PARTIALLY_APPROVED',
        approvedScenarioIds: ['APP-101-SC01'],
        excludedScenarioIds: ['APP-101-SC02'],
        reviewerNotes: 'Approved SC01 for MVP. Excluded SC02 until backend duplicate check API is ready.',
        approvedAt: new Date().toISOString(),
      },
    });

    await artifactStore.save(approvalArtifact);

    // =========================================================================
    // STEP 6: Verify Run Traceability & Multi-Artifact Retrieval (SCRUM-32)
    // =========================================================================
    const runArtifacts = await artifactStore.listByRunId(runContext.runId);
    expect(runArtifacts).toHaveLength(3);

    const artifactTypes = runArtifacts.map((a) => a.metadata.artifactType);
    expect(artifactTypes).toContain('jira-requirement');
    expect(artifactTypes).toContain('test-plan');
    expect(artifactTypes).toContain('approval');

    runArtifacts.forEach((a) => {
      expect(a.metadata.runId).toBe(runContext.runId);
    });

    // =========================================================================
    // STEP 7: Simulate Validation Error & PlatformError/AgentStatus Integration (SCRUM-31 & 33)
    // =========================================================================
    const validationError: PlatformError = createPlatformError(
      'TS_COMPILATION_ERROR',
      'VALIDATION',
      'Generated Page Object file src/pages/RoomPage.ts has syntax errors',
      { retryable: false, cause: 'Missing closing brace at line 45' }
    );

    const failedExecutionResult: AgentExecutionResult = {
      status: 'FAILED',
      error: validationError,
      executedAt: new Date().toISOString(),
      executionTimeMs: 310,
    };

    const workflowStatus: AgentStatus = 'FAILED';

    expect(failedExecutionResult.status).toBe('FAILED');
    expect(failedExecutionResult.error?.kind).toBe('VALIDATION');
    expect(failedExecutionResult.error?.retryable).toBe(false);
    expect(workflowStatus).toBe('FAILED');
  });
});
