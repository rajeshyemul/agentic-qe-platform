import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  ApprovalArtifact,
  ApprovalGateManager,
  CodeGenerationArtifact,
  ExecutionArtifact,
  FailureDiagnosisArtifact,
  FileArtifactStore,
  FileRunStateStore,
  HealerAgent,
  JiraConnector,
  JiraExtractorAgent,
  JiraRequirementArtifact,
  LLMReasoningHandler,
  PlannerAgent,
  QEPlatformOrchestrator,
  RequirementAnalysisAgent,
  RequirementAnalysisArtifact,
  RequirementUnderstanding,
  TestExecutionAgent,
  TestGeneratorAgent,
  TestPlanArtifact,
  TestPlanPayload,
  validateStateTransition,
} from '../../../src/qe-platform';

test.describe('QEPlatformOrchestrator Lifecycle & Workflow Tests', () => {
  let testDir: string;
  let artifactStore: FileArtifactStore;
  let stateStore: FileRunStateStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-orchestrator-test-${uniqueId}`);
    artifactStore = new FileArtifactStore(testDir);
    stateStore = new FileRunStateStore(process.cwd());
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory cleanup errors
    }
  });

  function createMockPipeline(options: { executionPass?: boolean } = {}) {
    const isPass = options.executionPass !== false;

    // Stage 1 Mock Connector
    const mockJiraConnector = new JiraConnector(
      { baseUrl: 'https://rajeshyemul.atlassian.net', email: 'test@example.com', apiToken: 'mock-token' },
      async () => ({
        statusCode: 200,
        data: JSON.stringify({
          key: 'APP-3',
          fields: {
            summary: 'Admin Room Creation',
            description: 'As an admin user, I want to create new hotel rooms.',
            priority: { name: 'High' },
            labels: ['admin', 'rooms'],
          },
        }),
      })
    );
    const jiraExtractorAgent = new JiraExtractorAgent(mockJiraConnector);

    // Stage 2 Mock Agent
    const mockUnderstanding: RequirementUnderstanding = {
      businessObjective: 'Admin hotel room catalog management',
      primaryActor: 'Administrator',
      coreRules: ['Room name is mandatory'],
      implicitEdgeCases: ['Empty name submission'],
      ambiguitiesOrRisks: ['No max capacity spec'],
      suggestedTestDimensions: ['Validation', 'Persistence'],
    };
    const mockAnalysisLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => mockUnderstanding as unknown as T,
    };
    const requirementAnalysisAgent = new RequirementAnalysisAgent(mockAnalysisLlmHandler);

    // Stage 3 Mock Agent
    const mockTestPlanPayload: TestPlanPayload = {
      issueKey: 'APP-3',
      explorationScope: {
        targetUrl: 'https://automationintesting.online/admin/#/rooms',
        authenticatedRole: 'admin',
        inspectedSelectors: ['#roomName', '#createRoom'],
        scopeBoundary: 'Admin Rooms Management UI',
      },
      scenarios: [
        {
          id: 'SC-APP-3-001',
          acceptanceCriteriaRef: 'AC1',
          title: 'Create room with valid mandatory fields',
          description: 'Verify room creation when mandatory fields are entered.',
          steps: ['Enter room name', 'Click Create'],
          expectedResult: 'Room is created and listed',
          classification: 'VERIFIED',
          approval: 'PENDING',
          evidence: [
            {
              observationId: 'OBS-001',
              source: 'PLAYWRIGHT_MCP',
              type: 'INTERACTION_RESULT',
              strength: 'INTERACTION',
              url: 'https://automationintesting.online/admin/#/rooms',
              toolOperation: 'click',
              target: '#createRoom',
              observedValue: 'Clicked create room button',
              timestamp: new Date().toISOString(),
            },
          ],
        },
      ],
    };
    const mockPlannerLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => mockTestPlanPayload as unknown as T,
    };
    const plannerAgent = new PlannerAgent(mockPlannerLlmHandler);

    // Stage 4 Governance Manager
    const approvalGateManager = new ApprovalGateManager();

    // Stage 5 Mock Agent
    const mockCodeGenLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() =>
        ({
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
        }) as unknown as T,
    };
    const testGeneratorAgent = new TestGeneratorAgent(mockCodeGenLlmHandler);

    // Stage 6 Mock Runner Tool
    const mockRunnerTool = {
      execute: async () => ({
        targetIssueKey: 'APP-3',
        executionId: 'EXEC-ORCH-001',
        command: 'npx playwright test',
        workingDirectory: path.join(process.cwd(), '.runs', 'EXEC-WORK', 'execution'),
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        exitCode: isPass ? 0 : 1,
        executionCategory: isPass ? ('PASSED' as const) : ('TEST_FAILURE' as const),
        framework: 'Playwright',
        frameworkVersion: '1.59.1',
        browser: 'chromium',
        browserVersion: '121.0',
        sourceCodeHash: '9f8e7d6c5b4a',
        generatedFiles: ['tests/admin/create-room.spec.ts'],
        executedSpecFiles: ['tests/admin/create-room.spec.ts'],
        scenarios: [
          {
            scenarioId: 'SC-APP-3-001',
            status: isPass ? ('PASSED' as const) : ('FAILED' as const),
            durationMs: 310,
            testFile: 'tests/admin/create-room.spec.ts',
            testTitle: 'Create room with valid mandatory fields',
            errorMessage: isPass ? undefined : 'locator.click: Timeout 5000ms exceeded',
          },
        ],
        summary: {
          totalScenarios: 1,
          passedCount: isPass ? 1 : 0,
          failedCount: isPass ? 0 : 1,
          skippedCount: 0,
          totalDurationMs: 310,
        },
        stdout: isPass ? '1 passed' : '',
        stderr: isPass ? '' : 'locator.click: Timeout 5000ms exceeded',
      }),
    };
    const executionRuntime = new (require('../../../src/qe-platform').AgentRuntime)(
      'config/agents/test_execution.yaml',
      undefined,
      undefined,
      undefined,
      undefined,
      mockRunnerTool
    );
    const testExecutionAgent = new TestExecutionAgent(executionRuntime);

    // Stage 7 Mock Healer
    const mockHealerLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() =>
        ({
          targetIssueKey: 'APP-3',
          failedScenarioId: 'SC-APP-3-001',
          testFile: 'tests/admin/create-room.spec.ts',
          failureCategory: 'LOCATOR_STALE_OR_MISSING',
          confidenceScore: 'HIGH',
          rootCauseAnalysis: {
            summary: 'Selector #createRoom timed out.',
            expectedBehavior: '#createRoom button present',
            actualBehavior: 'Timeout waiting for #createRoom',
          },
          evidenceReferences: {
            consoleLogSnippet: 'Timeout 5000ms exceeded',
          },
        }) as unknown as T,
    };
    const healerAgent = new HealerAgent(mockHealerLlmHandler);

    return {
      artifactStore,
      stateStore,
      jiraExtractorAgent,
      requirementAnalysisAgent,
      plannerAgent,
      approvalGateManager,
      testGeneratorAgent,
      testExecutionAgent,
      healerAgent,
    };
  }

  test('should execute Stages 1-3 and pause at AWAITING_HUMAN_APPROVAL with state persisted on disk', async () => {
    const orchestrator = new QEPlatformOrchestrator(createMockPipeline());

    const state = await orchestrator.startPipeline('APP-3');

    expect(state.targetIssueKey).toBe('APP-3');
    expect(state.status).toBe('AWAITING_HUMAN_APPROVAL');
    expect(state.currentStage).toBe('HUMAN_APPROVAL');

    expect(state.artifacts.jiraRequirement).toBeDefined();
    expect(state.artifacts.requirementAnalysis).toBeDefined();
    expect(state.artifacts.testPlan).toBeDefined();
    expect(state.artifacts.approval).toBeUndefined();

    // Verify State Persisted on Disk at .runs/<runId>/state.json
    const diskState = await stateStore.load(state.runId);
    expect(diskState).toBeDefined();
    expect(diskState?.runId).toBe(state.runId);
    expect(diskState?.status).toBe('AWAITING_HUMAN_APPROVAL');

    // Clean up run directory
    await fs.promises.rm(path.join(process.cwd(), '.runs', state.runId), { recursive: true, force: true });
  });

  test('should enforce deterministic state machine transition rules and reject illegal transitions', () => {
    expect(() => validateStateTransition('INITIALIZED', 'EXECUTING_TESTS')).toThrow();
    expect(() => validateStateTransition('AWAITING_HUMAN_APPROVAL', 'DIAGNOSING_FAILURE')).toThrow();
    expect(() => validateStateTransition('COMPLETED_SUCCESS', 'PLANNING_IN_PROGRESS')).toThrow();
  });

  test('should enforce idempotency and reject duplicate approval submissions on active or completed runs', async () => {
    const pipelineOptions = createMockPipeline();
    const orchestrator = new QEPlatformOrchestrator(pipelineOptions);

    const state = await orchestrator.startPipeline('APP-3');

    // First Approval Submission (Valid)
    const approvedState = await orchestrator.submitHumanApproval(state.runId, {
      reviewer: 'QA Lead',
      decision: 'APPROVED',
      approvedScenarioIds: ['SC-APP-3-001'],
      excludedScenarioIds: [],
    });

    expect(approvedState.status).toBe('COMPLETED_SUCCESS');

    // Second Duplicate Approval Submission (Should Fail cleanly due to Idempotency Guard)
    await expect(
      orchestrator.submitHumanApproval(state.runId, {
        reviewer: 'QA Lead',
        decision: 'APPROVED',
        approvedScenarioIds: ['SC-APP-3-001'],
        excludedScenarioIds: [],
      })
    ).rejects.toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
      kind: 'VALIDATION',
    });

    // Clean up run directory
    await fs.promises.rm(path.join(process.cwd(), '.runs', state.runId), { recursive: true, force: true });
  });

  test('should handle REJECTED approval decision cleanly and stop run at STOPPED_REJECTED without code generation', async () => {
    const orchestrator = new QEPlatformOrchestrator(createMockPipeline());
    const state = await orchestrator.startPipeline('APP-3');

    const rejectedState = await orchestrator.submitHumanApproval(state.runId, {
      reviewer: 'QA Lead',
      decision: 'REJECTED',
      approvedScenarioIds: [],
      excludedScenarioIds: ['SC-APP-3-001'],
      reviewerNotes: 'Scope rejected due to missing capacity spec',
    });

    expect(rejectedState.status).toBe('STOPPED_REJECTED');
    expect(rejectedState.artifacts.approval).toBeDefined();
    expect(rejectedState.artifacts.codeGeneration).toBeUndefined();
    expect(rejectedState.artifacts.execution).toBeUndefined();

    // Clean up run directory
    await fs.promises.rm(path.join(process.cwd(), '.runs', state.runId), { recursive: true, force: true });
  });

  test('should execute complete pipeline to COMPLETED_SUCCESS for passing test execution', async () => {
    const orchestrator = new QEPlatformOrchestrator(createMockPipeline({ executionPass: true }));
    const state = await orchestrator.startPipeline('APP-3');

    const finalState = await orchestrator.submitHumanApproval(state.runId, {
      reviewer: 'QA Lead',
      decision: 'APPROVED',
      approvedScenarioIds: ['SC-APP-3-001'],
      excludedScenarioIds: [],
    });

    expect(finalState.status).toBe('COMPLETED_SUCCESS');
    expect(finalState.artifacts.jiraRequirement).toBeDefined();
    expect(finalState.artifacts.requirementAnalysis).toBeDefined();
    expect(finalState.artifacts.testPlan).toBeDefined();
    expect(finalState.artifacts.approval).toBeDefined();
    expect(finalState.artifacts.codeGeneration).toBeDefined();
    expect(finalState.artifacts.execution).toBeDefined();
    expect(finalState.artifacts.failureDiagnosis).toBeUndefined(); // Zero healer artifacts for passing runs

    // Clean up run directory
    await fs.promises.rm(path.join(process.cwd(), '.runs', state.runId), { recursive: true, force: true });
  });

  test('should execute HealerAgent (ART-007) and finish with COMPLETED_FAILURE when Stage 6 returns TEST_FAILURE', async () => {
    const orchestrator = new QEPlatformOrchestrator(createMockPipeline({ executionPass: false }));
    const state = await orchestrator.startPipeline('APP-3');

    const finalState = await orchestrator.submitHumanApproval(state.runId, {
      reviewer: 'QA Lead',
      decision: 'APPROVED',
      approvedScenarioIds: ['SC-APP-3-001'],
      excludedScenarioIds: [],
    });

    expect(finalState.status).toBe('COMPLETED_FAILURE');
    expect(finalState.artifacts.execution).toBeDefined();
    expect(finalState.artifacts.failureDiagnosis).toBeDefined(); // Healer artifact produced

    // Clean up run directory
    await fs.promises.rm(path.join(process.cwd(), '.runs', state.runId), { recursive: true, force: true });
  });

  test('True Pause -> Persist -> Reload -> Resume Test: fresh orchestrator instance loads state from disk and resumes cleanly', async () => {
    const options = createMockPipeline({ executionPass: true });

    // Instance 1: Start pipeline and pause at AWAITING_HUMAN_APPROVAL
    const orchestrator1 = new QEPlatformOrchestrator(options);
    const initialRunState = await orchestrator1.startPipeline('APP-3');
    const runId = initialRunState.runId;

    expect(initialRunState.status).toBe('AWAITING_HUMAN_APPROVAL');

    // Simulate process teardown / fresh restart: Instantiate Instance 2
    const orchestrator2 = new QEPlatformOrchestrator(options);

    // Instance 2 resumes from disk-persisted state
    const resumedState = await orchestrator2.submitHumanApproval(runId, {
      reviewer: 'QA Lead',
      decision: 'APPROVED',
      approvedScenarioIds: ['SC-APP-3-001'],
      excludedScenarioIds: [],
    });

    expect(resumedState.runId).toBe(runId);
    expect(resumedState.status).toBe('COMPLETED_SUCCESS');
    expect(resumedState.artifacts.codeGeneration).toBeDefined();
    expect(resumedState.artifacts.execution).toBeDefined();

    // Clean up run directory
    await fs.promises.rm(path.join(process.cwd(), '.runs', runId), { recursive: true, force: true });
  });
});
