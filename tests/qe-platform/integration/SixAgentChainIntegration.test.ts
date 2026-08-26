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
  FileArtifactStore,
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

test.describe('6-Node Pipeline Chain Integration Test (Jira -> Analysis -> TestPlan -> Approval -> CodeGen -> Execution)', () => {
  let testDir: string;
  let artifactStore: FileArtifactStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-six-agent-chain-${uniqueId}`);
    artifactStore = new FileArtifactStore(testDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory removal errors
    }
  });

  test('should execute complete 6-node pipeline chain with unbroken 6-level parent lineage (ART-001 -> ART-002 -> ART-003 -> ART-004 -> ART-005 -> ART-006)', async () => {
    // =========================================================================
    // STEP 1: Establish AgentRunContext
    // =========================================================================
    const runContext: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'six-node-chain-test',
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
        executionId: 'EXEC-SIX-NODE-001',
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
        sourceCodeHash: '9f8e7d6c5b4a',
        generatedFiles: ['tests/admin/create-room.spec.ts'],
        executedSpecFiles: ['tests/admin/create-room.spec.ts'],
        scenarios: [
          {
            scenarioId: 'SC-APP-3-001',
            status: 'PASSED' as const,
            durationMs: 310,
            testFile: 'tests/admin/create-room.spec.ts',
            testTitle: 'Create room with valid mandatory fields',
          },
        ],
        summary: {
          totalScenarios: 1,
          passedCount: 1,
          failedCount: 0,
          skippedCount: 0,
          totalDurationMs: 310,
        },
        stdout: '1 passed',
        stderr: '',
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
    // STEP 8: Verify Complete 6-Node Lineage & Governance Integrity
    // =========================================================================
    // 1. Shared Run Identity across all 6 artifacts
    expect(jiraArtifact.metadata.runId).toBe(runContext.runId);
    expect(analysisArtifact.metadata.runId).toBe(runContext.runId);
    expect(testPlanArtifact.metadata.runId).toBe(runContext.runId);
    expect(approvalArtifact.metadata.runId).toBe(runContext.runId);
    expect(codeGenArtifact.metadata.runId).toBe(runContext.runId);
    expect(executionArtifact.metadata.runId).toBe(runContext.runId);

    // 2. Unbroken 6-Level Parent Lineage Chain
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

    // 4. Execution Payload Integrity
    expect(executionArtifact.payload.targetIssueKey).toBe('APP-3');
    expect(executionArtifact.payload.executionCategory).toBe('PASSED');
    expect(executionArtifact.payload.sourceCodeHash).toBe('9f8e7d6c5b4a');
    expect(executionArtifact.payload.scenarios[0].scenarioId).toBe('SC-APP-3-001');

    // Clean up isolated run materialization directory
    const runDir = path.join(process.cwd(), '.runs', runContext.runId);
    if (fs.existsSync(runDir)) {
      await fs.promises.rm(runDir, { recursive: true, force: true });
    }
  });
});
