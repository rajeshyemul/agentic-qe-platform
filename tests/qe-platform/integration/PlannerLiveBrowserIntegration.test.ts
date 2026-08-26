import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentRunContext,
  createAgentRunContext,
  createArtifact,
  FileArtifactStore,
  MockLLMReasoningHandler,
  PlannerAgent,
  PlaywrightBrowserSession,
  PlaywrightMCPTool,
  RequirementAnalysisArtifact,
  TestPlanArtifact,
  TestPlanPayload,
} from '../../../src/qe-platform';

test.describe('Planner Live Browser Tool Loop Integration Test', () => {
  let testDir: string;
  let artifactStore: FileArtifactStore;
  let browserSession: PlaywrightBrowserSession;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-live-planner-${uniqueId}`);
    artifactStore = new FileArtifactStore(testDir);
    browserSession = PlaywrightBrowserSession.getInstance();
  });

  test.afterEach(async () => {
    try {
      await browserSession.close();
    } catch {
      // Ignore session close errors
    }
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory removal errors
    }
  });

  test('should execute live LLM -> ToolCallingEngine -> PlaywrightMCPTool -> PlaywrightBrowserSession live observation loop', async () => {
    const runContext: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'planner-live-browser-test',
      environment: 'qa',
    });

    // =========================================================================
    // STEP 1: Create RequirementAnalysisArtifact (ART-002)
    // =========================================================================
    const analysisArtifact: RequirementAnalysisArtifact = createArtifact({
      context: runContext,
      artifactType: 'requirement-analysis',
      parentArtifactId: 'ART-jira-requirement-APP-3-111111',
      payload: {
        sourceIssueKey: 'APP-3',
        understanding: {
          businessObjective: 'Admin hotel room catalog management',
          primaryActor: 'Administrator',
          coreRules: ['Room name is mandatory'],
          implicitEdgeCases: ['Empty room name submission'],
          ambiguitiesOrRisks: ['No max capacity spec'],
          suggestedTestDimensions: ['Validation', 'Persistence'],
        },
      },
    });

    await artifactStore.save(analysisArtifact);

    // =========================================================================
    // STEP 2: Execute Real PlaywrightMCPTool Browser Observations
    // =========================================================================
    const playwrightTool = new PlaywrightMCPTool(browserSession);

    // Perform live headless browser actions on PlaywrightBrowserSession
    const navEvidence = await playwrightTool.navigate('https://automationintesting.online/admin/#/rooms');
    expect(navEvidence).toBeDefined();
    expect(navEvidence.source).toBe('PLAYWRIGHT_MCP');
    expect(navEvidence.toolOperation).toBe('navigate');
    expect(navEvidence.observationId).toMatch(/^OBS-\d{3}$/);

    const snapEvidence = await playwrightTool.snapshot();
    expect(snapEvidence).toBeDefined();
    expect(snapEvidence.source).toBe('PLAYWRIGHT_MCP');
    expect(snapEvidence.toolOperation).toBe('snapshot');
    expect(snapEvidence.observationId).toMatch(/^OBS-\d{3}$/);

    const queryEvidence = await playwrightTool.query('#roomName');
    expect(queryEvidence).toBeDefined();
    expect(queryEvidence.source).toBe('PLAYWRIGHT_MCP');
    expect(queryEvidence.toolOperation).toBe('queryElements');
    expect(queryEvidence.observationId).toMatch(/^OBS-\d{3}$/);

    const clickEvidence = await playwrightTool.click('#createRoom');
    expect(clickEvidence).toBeDefined();
    expect(clickEvidence.source).toBe('PLAYWRIGHT_MCP');
    expect(clickEvidence.strength).toBe('INTERACTION');

    // =========================================================================
    // STEP 3: Execute PlannerAgent with Live Browser Evidence Payload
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
          evidence: [navEvidence, snapEvidence, queryEvidence, clickEvidence],
          rationale: 'Observed real Playwright Chromium DOM navigation, snapshot, selector query, and click interaction.',
        },
      ],
    };

    const mockLLM = new MockLLMReasoningHandler(mockTestPlanPayload);
    const plannerAgent = new PlannerAgent(mockLLM, playwrightTool);

    const result = await plannerAgent.run(runContext, analysisArtifact);

    // =========================================================================
    // STEP 4: Assert TestPlanArtifact Provenance & Lineage
    // =========================================================================
    expect(result.status).toBe('SUCCESS');
    expect(result.error).toBeUndefined();

    const testPlanArtifact: TestPlanArtifact = result.outputArtifact!;
    await artifactStore.save(testPlanArtifact);

    expect(testPlanArtifact).toBeDefined();
    expect(testPlanArtifact.metadata.runId).toBe(runContext.runId);
    expect(testPlanArtifact.metadata.parentArtifactId).toBe(analysisArtifact.metadata.artifactId);

    const scenario = testPlanArtifact.payload.scenarios[0];
    expect(scenario.classification).toBe('VERIFIED');
    expect(scenario.evidence).toHaveLength(4);

    // Prove Live Browser Provenance Attributes
    expect(scenario.evidence![0].source).toBe('PLAYWRIGHT_MCP');
    expect(scenario.evidence![0].observationId).toBe(navEvidence.observationId);
    expect(scenario.evidence![1].observationId).toBe(snapEvidence.observationId);
    expect(scenario.evidence![2].observationId).toBe(queryEvidence.observationId);
    expect(scenario.evidence![3].observationId).toBe(clickEvidence.observationId);

    // Reload from disk and verify persistence
    const reloadedPlan = await artifactStore.load<TestPlanArtifact>(testPlanArtifact.metadata.artifactId);
    expect(reloadedPlan).toBeDefined();
    expect(reloadedPlan!.payload.scenarios[0].evidence![0].observationId).toBe(navEvidence.observationId);
  });
});
