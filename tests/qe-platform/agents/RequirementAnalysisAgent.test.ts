import { expect, test } from '@playwright/test';
import {
  createAgentRunContext,
  createArtifact,
  JiraRequirementArtifact,
  LLMReasoningHandler,
  RequirementAnalysisAgent,
  RequirementUnderstanding,
} from '../../../src/qe-platform';

test.describe('RequirementAnalysisAgent Unit Tests', () => {
  const mockContext = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'requirement-analysis-agent',
    environment: 'qa',
    repository: 'ts-pw-e2e-agentic-platform',
    branch: 'main',
  });

  const mockJiraArtifact: JiraRequirementArtifact = createArtifact({
    context: mockContext,
    artifactType: 'jira-requirement',
    payload: {
      issueKey: 'APP-3',
      summary: 'Admin Room Creation',
      description: 'As an admin I want to add new rooms to the catalog.',
      acceptanceCriteria: ['AC1: Room name is mandatory', 'AC2: Price must be positive integer'],
      priority: 'High',
      labels: ['admin', 'rooms'],
    },
    customArtifactId: 'ART-jira-requirement-APP-3-111111',
  });

  test('should successfully analyze JiraRequirementArtifact and produce RequirementAnalysisArtifact', async () => {
    const mockUnderstanding: RequirementUnderstanding = {
      businessObjective: 'Enable administrator to create hotel rooms with typed validation.',
      primaryActor: 'Administrator',
      coreRules: ['Room name is mandatory', 'Price must be positive integer'],
      implicitEdgeCases: ['Empty room name submission', 'Negative or decimal room price'],
      ambiguitiesOrRisks: ['Unspecified maximum room price boundary'],
      suggestedTestDimensions: ['Validation', 'Persistence', 'UI'],
    };

    const mockLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => mockUnderstanding as unknown as T,
    };

    const agent = new RequirementAnalysisAgent(mockLlmHandler);
    const result = await agent.run(mockContext, mockJiraArtifact);

    expect(result.status).toBe('SUCCESS');
    expect(result.outputArtifact).toBeDefined();
    expect(result.error).toBeUndefined();

    const output = result.outputArtifact!;
    expect(output.metadata.runId).toBe(mockContext.runId);
    expect(output.metadata.parentArtifactId).toBe('ART-jira-requirement-APP-3-111111');
    expect(output.metadata.createdBy).toBe('requirement-analysis-agent');
    expect(output.payload.sourceIssueKey).toBe('APP-3');
    expect(output.payload.understanding.businessObjective).toBe(mockUnderstanding.businessObjective);
    expect(output.payload.understanding.primaryActor).toBe('Administrator');
  });

  test('should fail cleanly with VALIDATION error when inputArtifact is missing', async () => {
    const agent = new RequirementAnalysisAgent();
    const result = await agent.run(mockContext, undefined);

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error).toBeDefined();
    expect(result.error!.kind).toBe('VALIDATION');
    expect(result.error!.code).toBe('MISSING_INPUT');
    expect(result.error!.retryable).toBe(false);
  });

  test('should fail cleanly with VALIDATION error when inputArtifact has invalid structure', async () => {
    const malformedArtifact = {
      metadata: mockJiraArtifact.metadata,
      payload: {
        issueKey: '',
        summary: '',
        description: '',
        acceptanceCriteria: [],
        labels: [],
      },
    } as unknown as JiraRequirementArtifact;

    const agent = new RequirementAnalysisAgent();
    const result = await agent.run(mockContext, malformedArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.error).toBeDefined();
    expect(result.error!.kind).toBe('VALIDATION');
    expect(result.error!.code).toBe('INVALID_INPUT_ARTIFACT');
  });

  test('should fail cleanly with VALIDATION error when LLM output is incomplete', async () => {
    const incompleteLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => ({ businessObjective: '' }) as unknown as T,
    };

    const agent = new RequirementAnalysisAgent(incompleteLlmHandler);
    const result = await agent.run(mockContext, mockJiraArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.error).toBeDefined();
    expect(result.error!.kind).toBe('VALIDATION');
    expect(result.error!.code).toBe('INVALID_LLM_OUTPUT');
  });

  test('should fail cleanly with AGENT error when LLM reasoning handler throws an exception', async () => {
    const throwingLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async () => {
        throw new Error('LLM API connection timeout');
      },
    };

    const agent = new RequirementAnalysisAgent(throwingLlmHandler);
    const result = await agent.run(mockContext, mockJiraArtifact);

    expect(result.status).toBe('FAILED');
    expect(result.error).toBeDefined();
    expect(result.error!.kind).toBe('AGENT');
    expect(result.error!.code).toBe('AGENT_RUNTIME_FAILED');
    expect(result.error!.message).toContain('LLM API connection timeout');
  });
});

