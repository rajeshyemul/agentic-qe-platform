import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentRunContext,
  createAgentRunContext,
  createArtifact,
  FileArtifactStore,
  JiraRequirementArtifact,
  LLMReasoningHandler,
  PlannerAgent,
  RequirementAnalysisAgent,
  RequirementAnalysisArtifact,
  RequirementUnderstanding,
  TestPlanArtifact,
  TestPlanPayload,
} from '../../../src/qe-platform';

test.describe('3-Agent Pipeline Chain Integration Test (JiraExtractor -> RequirementAnalysis -> Planner)', () => {
  let testDir: string;
  let artifactStore: FileArtifactStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-3agent-chain-${uniqueId}`);
    artifactStore = new FileArtifactStore(testDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory removal errors
    }
  });

  test('should execute complete 3-agent chain with unbroken 3-level parent lineage (Jira -> ReqAnalysis -> TestPlan)', async () => {
    // =========================================================================
    // STEP 1: Establish Run Context
    // =========================================================================
    const runContext: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'three-agent-chain-test',
      environment: 'qa',
      repository: 'ts-pw-e2e-agentic-platform',
      branch: 'main',
    });

    // =========================================================================
    // STEP 2: Agent 1 - Jira Requirement Ingestion (ART-001)
    // =========================================================================
    const jiraArtifact: JiraRequirementArtifact = createArtifact({
      context: runContext,
      artifactType: 'jira-requirement',
      payload: {
        issueKey: 'APP-3',
        summary: 'Admin Room Creation',
        description: 'As an admin, I want to create new hotel rooms.',
        acceptanceCriteria: ['AC1: Room name mandatory', 'AC2: CSV bulk upload'],
        priority: 'High',
        labels: ['admin', 'rooms'],
      },
    });

    await artifactStore.save(jiraArtifact);

    // =========================================================================
    // STEP 3: Agent 2 - RequirementAnalysisAgent (ART-002, parent = ART-001)
    // =========================================================================
    const mockUnderstanding: RequirementUnderstanding = {
      businessObjective: 'Admin hotel room creation with mandatory fields',
      primaryActor: 'Administrator',
      coreRules: ['Room name is mandatory'],
      implicitEdgeCases: ['Empty name submission'],
      ambiguitiesOrRisks: ['No spec for maximum room price'],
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
    // STEP 4: Agent 3 - PlannerAgent (ART-003, parent = ART-002)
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
              target: 'button#createRoom',
              observedValue: 'Clicked Create',
              timestamp: new Date().toISOString(),
            },
            {
              observationId: 'OBS-002',
              source: 'PLAYWRIGHT_MCP',
              type: 'STATE_CHANGE',
              strength: 'STATE_CHANGE',
              url: 'https://automationintesting.online/admin/#/rooms',
              toolOperation: 'queryElements',
              target: 'div.room-list',
              observedValue: 'New room visible in list',
              timestamp: new Date().toISOString(),
            },
          ],
          rationale: 'Observed click interaction and state change in room list.',
        },
        {
          id: 'SC-APP-3-002',
          acceptanceCriteriaRef: 'AC2',
          title: 'Reject CSV bulk room upload',
          description: 'Verify CSV bulk room upload capability.',
          steps: ['Inspect room creation page for file upload input'],
          expectedResult: 'No CSV upload capability found',
          classification: 'REJECTED_UNSUPPORTED',
          approval: 'PENDING',
          evidence: [
            {
              observationId: 'OBS-003',
              source: 'PLAYWRIGHT_MCP',
              type: 'NEGATIVE_OBSERVATION',
              strength: 'OBSERVATION',
              url: 'https://automationintesting.online/admin/#/rooms',
              toolOperation: 'queryElements',
              target: 'input[type="file"], button:has-text("CSV")',
              observedValue: '0 matching file upload or CSV controls found on page',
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
    // STEP 5: Prove Unbroken 3-Level Lineage & Auditability
    // =========================================================================

    // 1. Shared runId continuity across all 3 artifacts
    expect(jiraArtifact.metadata.runId).toBe(runContext.runId);
    expect(analysisArtifact.metadata.runId).toBe(runContext.runId);
    expect(testPlanArtifact.metadata.runId).toBe(runContext.runId);

    // 2. Unbroken parentArtifactId chain
    // ART-003 parent -> ART-002 artifactId
    expect(testPlanArtifact.metadata.parentArtifactId).toBe(analysisArtifact.metadata.artifactId);
    // ART-002 parent -> ART-001 artifactId
    expect(analysisArtifact.metadata.parentArtifactId).toBe(jiraArtifact.metadata.artifactId);

    // 3. FileArtifactStore lists all 3 artifacts for this runId
    const storedArtifacts = await artifactStore.listByRunId(runContext.runId);
    expect(storedArtifacts.length).toBe(3);

    const artifactTypes = storedArtifacts.map((a) => a.metadata.artifactType);
    expect(artifactTypes).toContain('jira-requirement');
    expect(artifactTypes).toContain('requirement-analysis');
    expect(artifactTypes).toContain('test-plan');

    // 4. Reload TestPlanArtifact from disk and verify evidence provenance
    const reloadedPlan = await artifactStore.load<TestPlanArtifact>(
      testPlanArtifact.metadata.artifactId
    );
    expect(reloadedPlan).toBeDefined();
    expect(reloadedPlan!.metadata.parentArtifactId).toBe(analysisArtifact.metadata.artifactId);

    const verifiedScenario = reloadedPlan!.payload.scenarios.find((s) => s.classification === 'VERIFIED');
    expect(verifiedScenario).toBeDefined();
    expect(verifiedScenario!.evidence![0].source).toBe('PLAYWRIGHT_MCP');
    expect(verifiedScenario!.evidence![0].toolOperation).toBe('click');

    const rejectedScenario = reloadedPlan!.payload.scenarios.find((s) => s.classification === 'REJECTED_UNSUPPORTED');
    expect(rejectedScenario).toBeDefined();
    expect(rejectedScenario!.evidence![0].type).toBe('NEGATIVE_OBSERVATION');
  });
});
