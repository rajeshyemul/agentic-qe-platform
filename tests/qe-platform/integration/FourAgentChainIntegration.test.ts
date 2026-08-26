import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentRunContext,
  ApprovalArtifact,
  ApprovalGateManager,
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
  TestPlanArtifact,
  TestPlanPayload,
} from '../../../src/qe-platform';

test.describe('4-Node Pipeline Chain Integration Test (Jira -> ReqAnalysis -> Planner -> Human Approval)', () => {
  let testDir: string;
  let artifactStore: FileArtifactStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-4agent-chain-${uniqueId}`);
    artifactStore = new FileArtifactStore(testDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory removal errors
    }
  });

  test('should execute complete 4-node pipeline chain with unbroken 4-level parent lineage (Jira -> Analysis -> TestPlan -> Approval)', async () => {
    // =========================================================================
    // STEP 1: Establish Run Context
    // =========================================================================
    const runContext: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'four-node-chain-test',
      environment: 'qa',
      repository: 'ts-pw-e2e-agentic-platform',
      branch: 'main',
    });

    // =========================================================================
    // STEP 2: Ingest Requirement into JiraRequirementArtifact (ART-001)
    // =========================================================================
    const jiraArtifact: JiraRequirementArtifact = createArtifact({
      context: runContext,
      artifactType: 'jira-requirement',
      payload: {
        issueKey: 'APP-3',
        summary: 'Admin Room Creation',
        description: 'As an admin user, I want to create new hotel rooms.',
        acceptanceCriteria: ['AC1: Mandatory room name', 'AC2: CSV bulk upload'],
        priority: 'High',
        labels: ['admin', 'rooms'],
      },
    });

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
        {
          id: 'SC-APP-3-002',
          acceptanceCriteriaRef: 'AC2',
          title: 'Reject CSV bulk room upload',
          description: 'Verify CSV upload',
          steps: ['Inspect page'],
          expectedResult: 'No upload button found',
          classification: 'REJECTED_UNSUPPORTED',
          approval: 'PENDING',
          evidence: [
            {
              observationId: 'OBS-002',
              source: 'PLAYWRIGHT_MCP',
              type: 'NEGATIVE_OBSERVATION',
              strength: 'OBSERVATION',
              url: 'https://automationintesting.online/admin/#/rooms',
              toolOperation: 'queryElements',
              target: 'input[type="file"]',
              observedValue: '0 matching upload controls',
              timestamp: new Date().toISOString(),
            },
          ],
          rationale: 'Requirement specifies CSV bulk upload, but 0 upload controls exist in scope.',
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
    // STEP 6: Prove Unbroken 4-Node Lineage & Auditability
    // =========================================================================

    // 1. Identical runId continuity across all 4 artifacts
    expect(jiraArtifact.metadata.runId).toBe(runContext.runId);
    expect(analysisArtifact.metadata.runId).toBe(runContext.runId);
    expect(testPlanArtifact.metadata.runId).toBe(runContext.runId);
    expect(approvalArtifact.metadata.runId).toBe(runContext.runId);

    // 2. Unbroken parentArtifactId chain across 4 nodes:
    // ART-004 (Approval) parent -> ART-003 (TestPlan)
    expect(approvalArtifact.metadata.parentArtifactId).toBe(testPlanArtifact.metadata.artifactId);
    // ART-003 (TestPlan) parent -> ART-002 (ReqAnalysis)
    expect(testPlanArtifact.metadata.parentArtifactId).toBe(analysisArtifact.metadata.artifactId);
    // ART-002 (ReqAnalysis) parent -> ART-001 (JiraRequirement)
    expect(analysisArtifact.metadata.parentArtifactId).toBe(jiraArtifact.metadata.artifactId);

    // 3. FileArtifactStore lists all 4 artifacts for this runId
    const storedArtifacts = await artifactStore.listByRunId(runContext.runId);
    expect(storedArtifacts.length).toBe(4);

    const artifactTypes = storedArtifacts.map((a) => a.metadata.artifactType);
    expect(artifactTypes).toContain('jira-requirement');
    expect(artifactTypes).toContain('requirement-analysis');
    expect(artifactTypes).toContain('test-plan');
    expect(artifactTypes).toContain('approval');

    // 4. Reload ApprovalArtifact from disk and verify payload integrity
    const reloadedApproval = await artifactStore.load<ApprovalArtifact>(
      approvalArtifact.metadata.artifactId
    );
    expect(reloadedApproval).toBeDefined();
    expect(reloadedApproval!.metadata.parentArtifactId).toBe(testPlanArtifact.metadata.artifactId);
    expect(reloadedApproval!.payload.decision).toBe('APPROVED');
    expect(reloadedApproval!.payload.reviewer).toBe('qa-architect@company.com');
    expect(reloadedApproval!.payload.approvedScenarioIds).toEqual(['SC-APP-3-001']);
  });
});

