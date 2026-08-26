import { expect, test } from '@playwright/test';
import {
  createAgentRunContext,
  createArtifact,
  LLMReasoningHandler,
  PlannerAgent,
  RequirementAnalysisArtifact,
  TestPlanPayload,
} from '../../../src/qe-platform';

test.describe('PlannerAgent Unit Tests', () => {
  const mockContext = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'planner-agent',
    environment: 'qa',
  });

  const mockAnalysisArtifact: RequirementAnalysisArtifact = createArtifact({
    context: mockContext,
    artifactType: 'requirement-analysis',
    payload: {
      sourceIssueKey: 'APP-3',
      understanding: {
        businessObjective: 'Admin room management catalog creation',
        primaryActor: 'Administrator',
        coreRules: ['Room name is mandatory', 'Price must be positive integer'],
        implicitEdgeCases: ['Empty room name submission', 'Negative price submission'],
        ambiguitiesOrRisks: ['No spec for maximum room capacity'],
        suggestedTestDimensions: ['Validation', 'Persistence', 'UI'],
      },
    },
    customArtifactId: 'ART-requirement-analysis-APP-3-222222',
  });

  test('should successfully analyze RequirementAnalysisArtifact and produce evidence-classified TestPlanArtifact', async () => {
    const mockTestPlanPayload: TestPlanPayload = {
      issueKey: 'APP-3',
      explorationScope: {
        targetUrl: 'https://automationintesting.online/admin/#/rooms',
        authenticatedRole: 'admin',
        inspectedSelectors: ['#roomName', '#roomPrice', '#createRoom', 'div.alert-danger'],
        scopeBoundary: 'Admin Rooms Management UI controls',
      },
      scenarios: [
        {
          id: 'SC-APP-3-001',
          acceptanceCriteriaRef: 'AC1',
          title: 'Create room with valid mandatory fields',
          description: 'Verify room creation when valid room name and positive price are provided.',
          steps: ['Navigate to admin rooms', 'Enter room name', 'Enter price', 'Click Create'],
          expectedResult: 'Room is created successfully and appears in room list',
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
              observedValue: 'Clicked Create Room button',
              timestamp: new Date().toISOString(),
            },
            {
              observationId: 'OBS-002',
              source: 'PLAYWRIGHT_MCP',
              type: 'STATE_CHANGE',
              strength: 'STATE_CHANGE',
              url: 'https://automationintesting.online/admin/#/rooms',
              toolOperation: 'queryElements',
              target: 'div.room-list-item:has-text("Suite 101")',
              observedValue: 'Suite 101 displayed in active room catalog',
              timestamp: new Date().toISOString(),
            },
          ],
          rationale: 'Verified through observed click interaction and room list state change.',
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
          rationale: 'Requirement specifies CSV bulk upload, but 0 upload controls exist in live application scope.',
        },
      ],
    };

    const mockLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => mockTestPlanPayload as unknown as T,
    };

    const agent = new PlannerAgent(mockLlmHandler);
    const result = await agent.run(mockContext, mockAnalysisArtifact);

    expect(result.status).toBe('SUCCESS');
    expect(result.outputArtifact).toBeDefined();

    const output = result.outputArtifact!;
    expect(output.metadata.runId).toBe(mockContext.runId);
    expect(output.metadata.parentArtifactId).toBe('ART-requirement-analysis-APP-3-222222');
    expect(output.metadata.createdBy).toBe('planner-agent');
    expect(output.payload.issueKey).toBe('APP-3');
    expect(output.payload.scenarios.length).toBe(2);

    const sc1 = output.payload.scenarios[0];
    expect(sc1.classification).toBe('VERIFIED');
    expect(sc1.evidence![0].source).toBe('PLAYWRIGHT_MCP');

    const sc2 = output.payload.scenarios[1];
    expect(sc2.classification).toBe('REJECTED_UNSUPPORTED');
    expect(sc2.evidence![0].type).toBe('NEGATIVE_OBSERVATION');
  });

  test('should automatically downgrade VERIFIED classification to ASSUMPTION_REQUIRES_REVIEW if only PRESENCE evidence is provided', async () => {
    const mockTestPlanWithPresenceOnly: TestPlanPayload = {
      issueKey: 'APP-3',
      explorationScope: {
        targetUrl: 'https://automationintesting.online/admin/#/rooms',
        authenticatedRole: 'admin',
        inspectedSelectors: ['#roomName'],
        scopeBoundary: 'Admin Rooms UI',
      },
      scenarios: [
        {
          id: 'SC-APP-3-003',
          acceptanceCriteriaRef: 'AC1',
          title: 'Mandatory room price validation',
          description: 'Verify room price is mandatory.',
          steps: ['Leave room price empty and click create'],
          expectedResult: 'Validation error shown',
          classification: 'VERIFIED', // Claims VERIFIED, but evidence is PRESENCE only!
          approval: 'PENDING',
          evidence: [
            {
              observationId: 'OBS-010',
              source: 'PLAYWRIGHT_MCP',
              type: 'DOM_ELEMENT',
              strength: 'PRESENCE',
              url: 'https://automationintesting.online/admin/#/rooms',
              toolOperation: 'queryElements',
              target: 'input#roomPrice',
              observedValue: 'Price input field exists in DOM',
              timestamp: new Date().toISOString(),
            },
          ],
          rationale: 'Input field observed in DOM.',
        },
      ],
    };

    const mockLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => mockTestPlanWithPresenceOnly as unknown as T,
    };

    const agent = new PlannerAgent(mockLlmHandler);
    const result = await agent.run(mockContext, mockAnalysisArtifact);

    expect(result.status).toBe('SUCCESS');
    expect(result.outputArtifact).toBeDefined();

    const output = result.outputArtifact!;
    const sc = output.payload.scenarios[0];

    // Assert that runtime automatically downgraded classification to ASSUMPTION_REQUIRES_REVIEW
    expect(sc.classification).toBe('ASSUMPTION_REQUIRES_REVIEW');
    expect(sc.rationale).toContain('Downgraded to ASSUMPTION_REQUIRES_REVIEW');
  });

  test('should fail cleanly with VALIDATION error when inputArtifact is missing', async () => {
    const agent = new PlannerAgent();
    const result = await agent.run(mockContext, undefined);

    expect(result.status).toBe('FAILED');
    expect(result.error).toBeDefined();
    expect(result.error!.kind).toBe('VALIDATION');
    expect(result.error!.code).toBe('MISSING_INPUT');
  });

  test('should fail cleanly with AGENT error when LLM handler throws an exception', async () => {
    const throwingLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async () => {
        throw new Error('Playwright MCP connection lost');
      },
    };

    const agent = new PlannerAgent(throwingLlmHandler);
    const result = await agent.run(mockContext, mockAnalysisArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.error).toBeDefined();
    expect(result.error!.kind).toBe('AGENT');
    expect(result.error!.code).toBe('AGENT_RUNTIME_FAILED');
    expect(result.error!.message).toContain('Playwright MCP connection lost');
  });
});
