import { expect, test } from '@playwright/test';
import {
  ApprovalArtifact,
  CodeGenerationArtifact,
  CodeGenerationPayload,
  createAgentRunContext,
  createApprovalArtifact,
  LLMReasoningHandler,
  TestGeneratorAgent,
} from '../../../src/qe-platform';

test.describe('TestGeneratorAgent Unit Tests', () => {
  const mockContext = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'test-generator-test',
    environment: 'qa',
  });

  const mockApprovalArtifact: ApprovalArtifact = createApprovalArtifact(
    mockContext,
    {
      decision: 'APPROVED',
      reviewer: 'qa-lead@company.com',
      approvedScenarioIds: ['SC-APP-3-001'],
      excludedScenarioIds: [],
      reviewerNotes: 'Approved for code generation',
      approvedAt: new Date().toISOString(),
    },
    'ART-test-plan-APP-3-333333',
    'ART-approval-APP-3-444444'
  );

  const mockRejectedApprovalArtifact: ApprovalArtifact = createApprovalArtifact(
    mockContext,
    {
      decision: 'REJECTED',
      reviewer: 'qa-lead@company.com',
      approvedScenarioIds: [],
      excludedScenarioIds: ['SC-APP-3-001'],
      reviewerNotes: 'Rejected for scope issues',
      approvedAt: new Date().toISOString(),
    },
    'ART-test-plan-APP-3-333333',
    'ART-approval-APP-3-444445'
  );

  const mockPayload: CodeGenerationPayload = {
    issueKey: 'APP-3',
    authorizedScenarioIds: ['SC-APP-3-001'],
    proposedChanges: [
      {
        filePath: 'tests/generated/APP-3-adminRooms.spec.ts',
        changeType: 'CREATE',
        reason: 'Generate Playwright E2E spec for authorized room creation scenario',
        content: `
import { test, expect } from '@playwright/test';

test.describe('APP-3 Admin Room Creation', () => {
  test('SC-APP-3-001 Create room with valid mandatory fields', async ({ page }) => {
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

  test('should successfully convert ApprovalArtifact into framework-aware CodeGenerationArtifact proposal', async () => {
    const mockLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => mockPayload as unknown as T,
    };

    const mockRuntime = new (require('../../../src/qe-platform').AgentRuntime)(
      'config/agents/test_generator.yaml',
      mockLlmHandler
    );

    const agent = new TestGeneratorAgent(mockRuntime);
    const result = await agent.run(mockContext, mockApprovalArtifact);

    // Default mock handler returns structured output
    expect(result.status).toBe('SUCCESS');
    const artifact: CodeGenerationArtifact = result.outputArtifact!;

    expect(artifact).toBeDefined();
    expect(artifact.metadata.runId).toBe(mockContext.runId);
    expect(artifact.metadata.parentArtifactId).toBe('ART-approval-APP-3-444444');
    expect(artifact.payload.authorizedScenarioIds).toEqual(['SC-APP-3-001']);
    expect(artifact.payload.proposedChanges.length).toBeGreaterThan(0);
    expect(artifact.payload.validationPassed).toBe(true);
  });

  test('should fail cleanly with VALIDATION error when inputArtifact is missing', async () => {
    const agent = new TestGeneratorAgent();
    const result = await agent.run(mockContext, undefined);

    expect(result.status).toBe('FAILED');
    expect(result.error).toBeDefined();
    expect(result.error!.kind).toBe('VALIDATION');
    expect(result.error!.code).toBe('MISSING_INPUT');
  });

  test('should fail cleanly with VALIDATION error on REJECTED approval decision', async () => {
    const agent = new TestGeneratorAgent();
    const result = await agent.run(mockContext, mockRejectedApprovalArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.error).toBeDefined();
    expect(result.error!.kind).toBe('VALIDATION');
    expect(result.error!.code).toBe('UNAUTHORIZED_CODE_GENERATION_FORBIDDEN');
  });

  test('should enforce machine-verifiable zero-invention subset check when LLM generates unauthorized scenario IDs', async () => {
    const illegalPayload: CodeGenerationPayload = {
      issueKey: 'APP-3',
      authorizedScenarioIds: ['SC-APP-3-001', 'SC-APP-3-999'], // SC-APP-3-999 is NOT in mockApprovalArtifact!
      proposedChanges: [
        {
          filePath: 'tests/generated/APP-3-adminRooms.spec.ts',
          changeType: 'CREATE',
          reason: 'Invented scenario',
          content: '// Code',
        },
      ],
      generatedSpecs: ['tests/generated/APP-3-adminRooms.spec.ts'],
      generatedPageObjects: [],
      validationPassed: true,
    };

    const mockIllegalLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => illegalPayload as unknown as T,
    };

    const mockRuntime = new (require('../../../src/qe-platform').AgentRuntime)(
      'config/agents/test_generator.yaml',
      mockIllegalLlmHandler
    );

    const agent = new TestGeneratorAgent(mockRuntime);
    const result = await agent.run(mockContext, mockApprovalArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.error!.kind).toBe('VALIDATION');
    expect(result.error!.code).toBe('GENERATED_SCENARIO_NOT_AUTHORIZED');
  });

  test('should enforce workspace path safety boundary check when proposed file path attempts to escape workspace', async () => {
    const pathEscapePayload: CodeGenerationPayload = {
      issueKey: 'APP-3',
      authorizedScenarioIds: ['SC-APP-3-001'],
      proposedChanges: [
        {
          filePath: '../../etc/passwd', // Illegal path escape!
          changeType: 'CREATE',
          reason: 'Malicious path escape',
          content: 'root',
        },
      ],
      generatedSpecs: [],
      generatedPageObjects: [],
      validationPassed: true,
    };

    const mockEscapeLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => pathEscapePayload as unknown as T,
    };

    const mockRuntime = new (require('../../../src/qe-platform').AgentRuntime)(
      'config/agents/test_generator.yaml',
      mockEscapeLlmHandler
    );

    const agent = new TestGeneratorAgent(mockRuntime);
    const result = await agent.run(mockContext, mockApprovalArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.error!.kind).toBe('VALIDATION');
    expect(result.error!.code).toBe('PATH_ESCAPE_FORBIDDEN');
  });
});
