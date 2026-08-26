import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentRunContext,
  ApprovalArtifact,
  ApprovalGateManager,
  CodeGenerationArtifact,
  createAgentRunContext,
  ExecutionArtifact,
  FailureDiagnosisArtifact,
  FileArtifactStore,
  HealerAgent,
  JiraConnector,
  JiraExtractorAgent,
  JiraRequirementArtifact,
  LLMReasoningHandler,
  PlannerAgent,
  RequirementAnalysisAgent,
  RequirementAnalysisArtifact,
  RequirementUnderstanding,
  TestExecutionAgent,
  TestGeneratorAgent,
  TestPlanArtifact,
  TestPlanPayload,
} from '../../../src/qe-platform';

test.describe('7-Node Pipeline Chain Integration Test (Jira -> Analysis -> TestPlan -> Approval -> CodeGen -> Execution -> Healer)', () => {
  let testDir: string;
  let artifactStore: FileArtifactStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-seven-agent-chain-${uniqueId}`);
    artifactStore = new FileArtifactStore(testDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory removal errors
    }
  });

  test('should execute complete 7-node pipeline chain with unbroken 7-level parent lineage (ART-001 -> ART-002 -> ART-003 -> ART-004 -> ART-005 -> ART-006 -> ART-007)', async () => {
    // =========================================================================
    // STEP 1: Establish AgentRunContext
    // =========================================================================
    const runContext: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'seven-node-chain-test',
      environment: 'qa',
    });

    // =========================================================================
    // STEP 2: Execute JiraExtractorAgent (ART-001)
    // =========================================================================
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
    const jiraResult = await jiraExtractorAgent.run(runContext);

    expect(jiraResult.status).toBe('SUCCESS');
    const jiraArtifact: JiraRequirementArtifact = jiraResult.outputArtifact!;
    await artifactStore.save(jiraArtifact);

    // =========================================================================
    // STEP 3: Execute RequirementAnalysisAgent (ART-002, parent = ART-001)
    // =========================================================================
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
    const analysisResult = await requirementAnalysisAgent.run(runContext, jiraArtifact);

    expect(analysisResult.status).toBe('SUCCESS');
    const analysisArtifact: RequirementAnalysisArtifact = analysisResult.outputArtifact!;
    await artifactStore.save(analysisArtifact);

    // =========================================================================
    // STEP 4: Execute PlannerAgent (ART-003, parent = ART-002)
    // =========================================================================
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
    const plannerResult = await plannerAgent.run(runContext, analysisArtifact);

    expect(plannerResult.status).toBe('SUCCESS');
    const testPlanArtifact: TestPlanArtifact = plannerResult.outputArtifact!;
    await artifactStore.save(testPlanArtifact);

    // =========================================================================
    // STEP 5: Execute ApprovalGateManager (ART-004, parent = ART-003)
    // =========================================================================
    const approvalGateManager = new ApprovalGateManager();
    const approvalArtifact: ApprovalArtifact = await approvalGateManager.processApproval(
      runContext,
      testPlanArtifact,
      {
        reviewer: 'QA Lead',
        decision: 'APPROVED',
        approvedScenarioIds: ['SC-APP-3-001'],
        excludedScenarioIds: [],
        reviewerNotes: 'Approved for test code generation',
      }
    );

    await artifactStore.save(approvalArtifact);

    // =========================================================================
    // STEP 6: Execute TestGeneratorAgent (ART-005, parent = ART-004)
    // =========================================================================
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
    const codeGenResult = await testGeneratorAgent.run(runContext, approvalArtifact);

    expect(codeGenResult.status).toBe('SUCCESS');
    const codeGenArtifact: CodeGenerationArtifact = codeGenResult.outputArtifact!;
    await artifactStore.save(codeGenArtifact);

    // =========================================================================
    // STEP 7: Execute TestExecutionAgent (ART-006, parent = ART-005)
    // =========================================================================
    const mockRunnerTool = {
      execute: async () => ({
        targetIssueKey: 'APP-3',
        executionId: 'EXEC-SEVEN-NODE-001',
        command: 'npx playwright test',
        workingDirectory: path.join(process.cwd(), '.runs', runContext.runId, 'execution'),
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        exitCode: 1,
        executionCategory: 'TEST_FAILURE' as const,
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
            status: 'FAILED' as const,
            durationMs: 5100,
            testFile: 'tests/admin/create-room.spec.ts',
            testTitle: 'Create room with valid mandatory fields',
            errorMessage: 'locator.click: Timeout 5000ms exceeded waiting for #createRoom',
            stackTrace: 'Error: locator.click: Timeout 5000ms exceeded\n    at createRoom (tests/admin/create-room.spec.ts:14:24)',
          },
        ],
        summary: {
          totalScenarios: 1,
          passedCount: 0,
          failedCount: 1,
          skippedCount: 0,
          totalDurationMs: 5100,
        },
        stdout: '',
        stderr: 'locator.click: Timeout 5000ms exceeded waiting for #createRoom',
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
    const executionResult = await testExecutionAgent.run(runContext, codeGenArtifact);

    expect(executionResult.status).toBe('SUCCESS');
    const executionArtifact: ExecutionArtifact = executionResult.outputArtifact!;
    await artifactStore.save(executionArtifact);

    // =========================================================================
    // STEP 8: Execute HealerAgent (ART-007, parent = ART-006)
    // =========================================================================
    const mockHealerLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() =>
        ({
          targetIssueKey: 'APP-3',
          failedScenarioId: 'SC-APP-3-001',
          testFile: 'tests/admin/create-room.spec.ts',
          failureCategory: 'LOCATOR_STALE_OR_MISSING',
          confidenceScore: 'HIGH',
          rootCauseAnalysis: {
            summary: 'Selector #createRoom timed out after 5000ms due to DOM ID change.',
            expectedBehavior: '#createRoom button present and clickable',
            actualBehavior: 'Timeout waiting for #createRoom',
            errorSnippet: 'locator.click: Timeout 5000ms exceeded waiting for #createRoom',
          },
          evidenceReferences: {
            stackLine: 'tests/admin/create-room.spec.ts:14:24',
            consoleLogSnippet: 'locator.click: Timeout 5000ms exceeded waiting for #createRoom',
          },
          proposedRemediation: {
            remediationType: 'LOCATOR_UPDATE',
            summary: 'Update selector to button[data-testid="create-room-btn"]',
            proposedChanges: [
              {
                filePath: 'src/support/locators/AdminRoomsPageLocators.ts',
                changeType: 'MODIFY',
                reason: 'Update stale selector #createRoom',
                content: 'export const createRoomBtn = \'button[data-testid="create-room-btn"]\';',
              },
            ],
          },
        }) as unknown as T,
    };

    const healerAgent = new HealerAgent(mockHealerLlmHandler);
    const healerResult = await healerAgent.run(runContext, executionArtifact);

    expect(healerResult.status).toBe('SUCCESS');
    const failureDiagnosisArtifact: FailureDiagnosisArtifact = healerResult.outputArtifact!;
    await artifactStore.save(failureDiagnosisArtifact);

    // =========================================================================
    // STEP 9: Verify Complete 7-Node Lineage & Governance Integrity
    // =========================================================================
    // 1. Shared Run Identity across all 7 artifacts
    expect(jiraArtifact.metadata.runId).toBe(runContext.runId);
    expect(analysisArtifact.metadata.runId).toBe(runContext.runId);
    expect(testPlanArtifact.metadata.runId).toBe(runContext.runId);
    expect(approvalArtifact.metadata.runId).toBe(runContext.runId);
    expect(codeGenArtifact.metadata.runId).toBe(runContext.runId);
    expect(executionArtifact.metadata.runId).toBe(runContext.runId);
    expect(failureDiagnosisArtifact.metadata.runId).toBe(runContext.runId);

    // 2. Unbroken 7-Level Parent Lineage Chain
    expect(failureDiagnosisArtifact.metadata.parentArtifactId).toBe(executionArtifact.metadata.artifactId);
    expect(executionArtifact.metadata.parentArtifactId).toBe(codeGenArtifact.metadata.artifactId);
    expect(codeGenArtifact.metadata.parentArtifactId).toBe(approvalArtifact.metadata.artifactId);
    expect(approvalArtifact.metadata.parentArtifactId).toBe(testPlanArtifact.metadata.artifactId);
    expect(testPlanArtifact.metadata.parentArtifactId).toBe(analysisArtifact.metadata.artifactId);
    expect(analysisArtifact.metadata.parentArtifactId).toBe(jiraArtifact.metadata.artifactId);

    // 3. Artifact Type Integrity
    expect(jiraArtifact.metadata.artifactType).toBe('jira-requirement');
    expect(analysisArtifact.metadata.artifactType).toBe('requirement-analysis');
    expect(testPlanArtifact.metadata.artifactType).toBe('test-plan');
    expect(approvalArtifact.metadata.artifactType).toBe('approval');
    expect(codeGenArtifact.metadata.artifactType).toBe('code-generation');
    expect(executionArtifact.metadata.artifactType).toBe('execution');
    expect(failureDiagnosisArtifact.metadata.artifactType).toBe('failure-diagnosis');

    // 4. Failure Diagnosis Payload Integrity
    expect(failureDiagnosisArtifact.payload.targetIssueKey).toBe('APP-3');
    expect(failureDiagnosisArtifact.payload.failedScenarioId).toBe('SC-APP-3-001');
    expect(failureDiagnosisArtifact.payload.failureCategory).toBe('LOCATOR_STALE_OR_MISSING');
    expect(failureDiagnosisArtifact.payload.confidenceScore).toBe('HIGH');
    expect(failureDiagnosisArtifact.payload.proposedRemediation?.remediationType).toBe('LOCATOR_UPDATE');

    // Clean up isolated run materialization directory
    const runDir = path.join(process.cwd(), '.runs', runContext.runId);
    if (fs.existsSync(runDir)) {
      await fs.promises.rm(runDir, { recursive: true, force: true });
    }
  });
});

