import { expect, test } from '@playwright/test';
import {
  createAgentRunContext,
  JiraConnector,
  JiraExtractorAgent,
  JiraRequirementArtifact,
} from '../../../src/qe-platform';

test.describe('JiraExtractorAgent (SCRUM-40 / Jira Ingestion Agent)', () => {
  const context = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'jira-extractor-agent',
  });

  const validConfig = {
    baseUrl: 'https://rajeshyemul.atlassian.net',
    email: 'rajesh.yemul@gmail.com',
    apiToken: 'mock-token-12345',
  };

  const mockIssueResponse = {
    key: 'APP-3',
    fields: {
      summary: 'Admin Room Management - Create Hotel Room',
      description: 'As a hotel administrator, I want to create new hotel rooms.',
      priority: { name: 'High' },
      labels: ['admin', 'rooms'],
    },
  };

  test('should return FAILED status with VALIDATION error if targetIssue is missing or empty', async () => {
    const invalidContext = { ...context, targetIssue: '' };
    const agent = new JiraExtractorAgent();

    const result = await agent.run(invalidContext);

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error?.code).toBe('INVALID_TARGET_ISSUE');
    expect(result.error?.kind).toBe('VALIDATION');
    expect(result.executionTimeMs).toBeGreaterThanOrEqual(0);
  });

  test('should return FAILED status with CONNECTOR error when JiraConnector throws error (e.g. 404)', async () => {
    const mockConnector = new JiraConnector(validConfig, async () => {
      return { statusCode: 404, data: JSON.stringify({ errorMessages: ['Issue not found'] }) };
    });

    const agent = new JiraExtractorAgent(mockConnector);
    const result = await agent.run(context);

    expect(result.status).toBe('FAILED');
    expect(result.outputArtifact).toBeUndefined();
    expect(result.error?.code).toBe('JIRA_ISSUE_NOT_FOUND');
    expect(result.error?.kind).toBe('CONNECTOR');
  });

  test('should execute Level 1 retrieval producing JiraRequirementArtifact (ART-001)', async () => {
    const mockConnector = new JiraConnector(validConfig, async () => {
      return { statusCode: 200, data: JSON.stringify(mockIssueResponse) };
    });

    const agent = new JiraExtractorAgent(mockConnector);
    const result = await agent.run(context);

    expect(result.status).toBe('SUCCESS');
    expect(result.error).toBeUndefined();
    expect(result.outputArtifact).toBeDefined();

    const artifact = result.outputArtifact as JiraRequirementArtifact;
    expect(artifact.metadata.artifactType).toBe('jira-requirement');
    expect(artifact.metadata.runId).toBe(context.runId);

    expect(artifact.payload.issueKey).toBe('APP-3');
    expect(artifact.payload.summary).toBe('Admin Room Management - Create Hotel Room');
    expect(artifact.payload.priority).toBe('High');
    expect(artifact.payload.labels).toContain('admin');
  });
});
