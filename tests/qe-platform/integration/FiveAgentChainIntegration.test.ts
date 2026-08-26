import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentRunContext,
  ApprovalArtifact,
  ApprovalGateManager,
  CodeGenerationArtifact,
  CodeGenerationPayload,
  createAgentRunContext,
  createArtifact,
  FileArtifactStore,
  HumanApprovalInput,
  JiraRequirementArtifact,
  LLMReasoningHandler,
  PlannerAgent,
  RequirementAnalysisAgent,
  RequirementAnalysisArtifact,
  RequirementUnderstanding,
  TestGeneratorAgent,
  TestPlanArtifact,
  TestPlanPayload,
} from '../../../src/qe-platform';

test.describe('5-Node Pipeline Chain Integration Test (Jira -> ReqAnalysis -> Planner -> Approval -> CodeGenerator)', () => {
  let testDir: string;
  let artifactStore: FileArtifactStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-5agent-chain-${uniqueId}`);
    artifactStore = new FileArtifactStore(testDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory removal errors
    }
  });

  test('should execute complete 5-node pipeline chain with unbroken 5-level parent lineage (Jira -> Analysis -> TestPlan -> Approval -> CodeGen)', async () => {
    // =========================================================================
    // STEP 1: Establish AgentRunContext
    // =========================================================================
    const runContext: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'five-node-chain-test',
      environment: 'qa',
      repository: 'ts-pw-e2e-agentic-platform',
      branch: 'main',
    });

    // =========================================================================
    // STEP 2: Execute JiraExtractorAgent to produce JiraRequirementArtifact (ART-001)
    // =========================================================================
    const mockJiraConnector = new (require('../../../src/qe-platform').JiraConnector)(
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

    const jiraExtractorAgent = new (require('../../../src/qe-platform').JiraExtractorAgent)(mockJiraConnector);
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

    const analysisAgent = new RequirementAnalysisAgent(mockAnalysisLlmHandler);
    const analysisResult = await analysisAgent.run(runContext, jiraArtifact);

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
          title: 'Create room with mandatory fields',
          description: 'Verify room creation',
          steps: ['Enter room name', 'Click Create'],
          expectedResult: 'Room created',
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
              target: 'button#createRoom',
              observedValue: 'Clicked Create',
              timestamp: new Date().toISOString(),
            },
          ],
          rationale: 'Observed click interaction.',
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
    // STEP 5: Execute Human Approval Gate (ART-004, parent = ART-003)
    // =========================================================================
    const approvalManager = new ApprovalGateManager();
    const humanInput: HumanApprovalInput = {
      reviewer: 'qa-architect@company.com',
      decision: 'APPROVED',
      approvedScenarioIds: ['SC-APP-3-001'],
      excludedScenarioIds: [],
      reviewerNotes: 'Approved VERIFIED scenario SC-APP-3-001 for automation generation.',
    };

    const approvalArtifact: ApprovalArtifact = await approvalManager.processApproval(
      runContext,
      testPlanArtifact,
      humanInput
    );

    await artifactStore.save(approvalArtifact);

    // =========================================================================
    // STEP 6: Execute TestGeneratorAgent (ART-005, parent = ART-004)
    // =========================================================================
    const mockCodeGenPayload: CodeGenerationPayload = {
      issueKey: 'APP-3',
      authorizedScenarioIds: ['SC-APP-3-001'],
      proposedChanges: [
        {
          filePath: 'tests/generated/APP-3-adminRooms.spec.ts',
          changeType: 'CREATE',
          reason: 'Generate Playwright E2E spec for authorized scenario SC-APP-3-001',
          content: `
import { test, expect } from '@playwright/test';

test.describe('APP-3 Admin Room Creation', () => {
  test('SC-APP-3-001 Create room with mandatory fields', async ({ page }) => {
    // Traceability: issues: [{ id: "APP-3" }], tmsLinks: [{ id: "SC-APP-3-001" }]
    await page.goto('/admin/#/rooms');
  });
});
          `.trim(),
        },
      ],
      generatedSpecs: ['tests/generated/APP-3-adminRooms.spec.ts'],
      generatedPageObjects: ['AdminRoomsPage'],
      validationPassed: true,
    };

    const mockGeneratorLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => mockCodeGenPayload as unknown as T,
    };

    const mockRuntime = new (require('../../../src/qe-platform').AgentRuntime)(
      'config/agents/test_generator.yaml',
      mockGeneratorLlmHandler
    );

    const testGeneratorAgent = new TestGeneratorAgent(mockRuntime);
    const generatorResult = await testGeneratorAgent.run(runContext, approvalArtifact);

    expect(generatorResult.status).toBe('SUCCESS');
    const codeGenArtifact: CodeGenerationArtifact = generatorResult.outputArtifact!;
    await artifactStore.save(codeGenArtifact);

    // =========================================================================
    // STEP 7: Prove Unbroken 5-Node Lineage, Subset Check & Persistence
    // =========================================================================

    // 1. Shared runId continuity across all 5 artifacts
    expect(jiraArtifact.metadata.runId).toBe(runContext.runId);
    expect(analysisArtifact.metadata.runId).toBe(runContext.runId);
    expect(testPlanArtifact.metadata.runId).toBe(runContext.runId);
    expect(approvalArtifact.metadata.runId).toBe(runContext.runId);
    expect(codeGenArtifact.metadata.runId).toBe(runContext.runId);

    // 2. Unbroken 5-level parentArtifactId chain:
    // ART-005 (CodeGen) parent -> ART-004 (Approval)
    expect(codeGenArtifact.metadata.parentArtifactId).toBe(approvalArtifact.metadata.artifactId);
    // ART-004 (Approval) parent -> ART-003 (TestPlan)
    expect(approvalArtifact.metadata.parentArtifactId).toBe(testPlanArtifact.metadata.artifactId);
    // ART-003 (TestPlan) parent -> ART-002 (ReqAnalysis)
    expect(testPlanArtifact.metadata.parentArtifactId).toBe(analysisArtifact.metadata.artifactId);
    // ART-002 (ReqAnalysis) parent -> ART-001 (JiraRequirement)
    expect(analysisArtifact.metadata.parentArtifactId).toBe(jiraArtifact.metadata.artifactId);

    // 3. Machine-verifiable authorized scenario subset check
    for (const genId of codeGenArtifact.payload.authorizedScenarioIds) {
      expect(approvalArtifact.payload.approvedScenarioIds).toContain(genId);
    }

    // 4. FileArtifactStore lists all 5 artifacts for this runId
    const storedArtifacts = await artifactStore.listByRunId(runContext.runId);
    expect(storedArtifacts.length).toBe(5);

    const artifactTypes = storedArtifacts.map((a) => a.metadata.artifactType);
    expect(artifactTypes).toContain('jira-requirement');
    expect(artifactTypes).toContain('requirement-analysis');
    expect(artifactTypes).toContain('test-plan');
    expect(artifactTypes).toContain('approval');
    expect(artifactTypes).toContain('code-generation');

    // 5. Reload CodeGenerationArtifact from disk and verify proposal payload integrity
    const reloadedCodeGen = await artifactStore.load<CodeGenerationArtifact>(
      codeGenArtifact.metadata.artifactId
    );
    expect(reloadedCodeGen).toBeDefined();
    expect(reloadedCodeGen!.metadata.parentArtifactId).toBe(approvalArtifact.metadata.artifactId);
    expect(reloadedCodeGen!.payload.proposedChanges.length).toBe(1);
    expect(reloadedCodeGen!.payload.proposedChanges[0].filePath).toBe('tests/generated/APP-3-adminRooms.spec.ts');
    expect(reloadedCodeGen!.payload.validationPassed).toBe(true);
  });
});

