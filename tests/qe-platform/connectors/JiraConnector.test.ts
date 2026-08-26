import { expect, test } from '@playwright/test';
import {
  createAgentRunContext,
  JiraConnector,
  PlatformError,
} from '../../../src/qe-platform';

test.describe('JiraConnector (SCRUM-36 & SCRUM-37)', () => {
  const context = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'jira-connector',
  });

  const validConfig = {
    baseUrl: 'https://rajeshyemul.atlassian.net',
    email: 'rajesh.yemul@gmail.com',
    apiToken: 'mock-token-12345',
  };

  test('should throw VALIDATION error if issueKey is empty or missing', async () => {
    const connector = new JiraConnector(validConfig);

    await expect(connector.fetchRequirement(context, '')).rejects.toMatchObject({
      code: 'INVALID_ISSUE_KEY',
      kind: 'VALIDATION',
      retryable: false,
    });
  });

  test('should throw CONFIGURATION error if required configuration credentials are missing', async () => {
    const connector = new JiraConnector({ baseUrl: '', email: '', apiToken: '' });

    await expect(connector.fetchRequirement(context, 'APP-3')).rejects.toMatchObject({
      code: 'MISSING_JIRA_CONFIG',
      kind: 'CONFIGURATION',
      retryable: false,
    });
  });

  test('should fetch requirement and return valid JiraRequirementArtifact on HTTP 200', async () => {
    const mockIssueResponse = {
      key: 'APP-3',
      fields: {
        summary: 'Admin Room Management - Create Hotel Room',
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'As a hotel administrator, I want to create new hotel rooms.' }],
            },
            {
              type: 'bulletList',
              content: [
                {
                  type: 'listItem',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'AC1: Room number must be unique' }] }],
                },
              ],
            },
          ],
        },
        priority: { name: 'High' },
        labels: ['admin', 'rooms'],
      },
    };

    const connector = new JiraConnector(validConfig, async (url, headers, method) => {
      expect(method).toBe('GET');
      expect(url).toBe('https://rajeshyemul.atlassian.net/rest/api/3/issue/APP-3');
      expect(headers.Authorization).toContain('Basic ');
      expect(headers.Accept).toBe('application/json');
      return { statusCode: 200, data: JSON.stringify(mockIssueResponse) };
    });

    const artifact = await connector.fetchRequirement(context, 'APP-3');

    expect(artifact.metadata.artifactType).toBe('jira-requirement');
    expect(artifact.metadata.runId).toBe(context.runId);
    expect(artifact.payload.issueKey).toBe('APP-3');
    expect(artifact.payload.summary).toBe('Admin Room Management - Create Hotel Room');
    expect(artifact.payload.acceptanceCriteria).toHaveLength(1);
    expect(artifact.payload.acceptanceCriteria[0]).toBe('AC1: Room number must be unique');
  });

  test('should map HTTP 401 Unauthorized to non-retryable CONNECTOR error', async () => {
    const connector = new JiraConnector(validConfig, async () => {
      return { statusCode: 401, data: JSON.stringify({ errorMessages: ['Unauthorized'] }) };
    });

    try {
      await connector.fetchRequirement(context, 'APP-3');
      expect(true).toBe(false);
    } catch (err) {
      const pErr = err as PlatformError;
      expect(pErr.code).toBe('JIRA_AUTHENTICATION_FAILED');
      expect(pErr.kind).toBe('CONNECTOR');
      expect(pErr.retryable).toBe(false);
    }
  });

  test('should map HTTP 404 Not Found to non-retryable CONNECTOR error', async () => {
    const connector = new JiraConnector(validConfig, async () => {
      return { statusCode: 404, data: JSON.stringify({ errorMessages: ['Issue does not exist'] }) };
    });

    try {
      await connector.fetchRequirement(context, 'APP-999');
      expect(true).toBe(false);
    } catch (err) {
      const pErr = err as PlatformError;
      expect(pErr.code).toBe('JIRA_ISSUE_NOT_FOUND');
      expect(pErr.kind).toBe('CONNECTOR');
      expect(pErr.retryable).toBe(false);
    }
  });

  test('should map HTTP 500 Server Error to retryable CONNECTOR error', async () => {
    const connector = new JiraConnector(validConfig, async () => {
      return { statusCode: 500, data: 'Internal Server Error' };
    });

    try {
      await connector.fetchRequirement(context, 'APP-3');
      expect(true).toBe(false);
    } catch (err) {
      const pErr = err as PlatformError;
      expect(pErr.code).toBe('JIRA_SERVER_ERROR');
      expect(pErr.kind).toBe('CONNECTOR');
      expect(pErr.retryable).toBe(true);
    }
  });

  test('should map network failure to retryable CONNECTOR error', async () => {
    const connector = new JiraConnector(validConfig, async () => {
      throw new Error('ETIMEDOUT socket hangup');
    });

    try {
      await connector.fetchRequirement(context, 'APP-3');
      expect(true).toBe(false);
    } catch (err) {
      const pErr = err as PlatformError;
      expect(pErr.code).toBe('JIRA_NETWORK_ERROR');
      expect(pErr.kind).toBe('CONNECTOR');
      expect(pErr.retryable).toBe(true);
      expect(pErr.cause).toContain('ETIMEDOUT');
    }
  });

  test('should map malformed JSON payload to non-retryable CONNECTOR error', async () => {
    const connector = new JiraConnector(validConfig, async () => {
      return { statusCode: 200, data: '<html>Bad Gateway Page</html>' };
    });

    try {
      await connector.fetchRequirement(context, 'APP-3');
      expect(true).toBe(false);
    } catch (err) {
      const pErr = err as PlatformError;
      expect(pErr.code).toBe('JIRA_PARSE_ERROR');
      expect(pErr.kind).toBe('CONNECTOR');
      expect(pErr.retryable).toBe(false);
    }
  });

  // =========================================================================
  // SCRUM-37: POST COMMENT & TRANSITION TESTS
  // =========================================================================

  test('should post comment to Jira issue with ADF payload (SCRUM-37)', async () => {
    let capturedBody = '';

    const connector = new JiraConnector(validConfig, async (url, headers, method, body) => {
      expect(method).toBe('POST');
      expect(url).toBe('https://rajeshyemul.atlassian.net/rest/api/3/issue/APP-3/comment');
      expect(headers['Content-Type']).toBe('application/json');
      capturedBody = body || '';
      return { statusCode: 201, data: JSON.stringify({ id: '10050' }) };
    });

    const res = await connector.postComment('APP-3', 'Test execution complete: 6 scenarios passed.');

    expect(res.commentId).toBe('10050');
    expect(capturedBody).toContain('Test execution complete: 6 scenarios passed.');
    expect(capturedBody).toContain('"type":"doc"');
  });

  test('should validate postComment inputs and throw VALIDATION error on empty comment', async () => {
    const connector = new JiraConnector(validConfig);

    await expect(connector.postComment('APP-3', '')).rejects.toMatchObject({
      code: 'INVALID_COMMENT',
      kind: 'VALIDATION',
      retryable: false,
    });
  });

  test('should transition issue status by matching available transition name (SCRUM-37)', async () => {
    const mockTransitions = {
      transitions: [
        { id: '11', name: 'To Do' },
        { id: '21', name: 'In Progress' },
        { id: '41', name: 'Done' },
      ],
    };

    let postTransitionCalled = false;

    const connector = new JiraConnector(validConfig, async (url, headers, method, body) => {
      if (method === 'GET') {
        expect(url).toBe('https://rajeshyemul.atlassian.net/rest/api/3/issue/APP-3/transitions');
        return { statusCode: 200, data: JSON.stringify(mockTransitions) };
      }
      if (method === 'POST') {
        expect(url).toBe('https://rajeshyemul.atlassian.net/rest/api/3/issue/APP-3/transitions');
        expect(body).toContain('"id":"41"');
        postTransitionCalled = true;
        return { statusCode: 204, data: '' };
      }
      return { statusCode: 400, data: '' };
    });

    await connector.transitionIssue('APP-3', 'Done');
    expect(postTransitionCalled).toBe(true);
  });

  test('should throw CONNECTOR error if target transition name is not available (SCRUM-37)', async () => {
    const mockTransitions = {
      transitions: [{ id: '11', name: 'To Do' }],
    };

    const connector = new JiraConnector(validConfig, async (url, headers, method) => {
      if (method === 'GET') {
        return { statusCode: 200, data: JSON.stringify(mockTransitions) };
      }
      return { statusCode: 400, data: '' };
    });

    await expect(connector.transitionIssue('APP-3', 'In Review')).rejects.toMatchObject({
      code: 'JIRA_TRANSITION_NOT_FOUND',
      kind: 'CONNECTOR',
      retryable: false,
    });
  });

  test('should coordinate comment and transition in updateIssueStatusAndComment (SCRUM-37)', async () => {
    const mockTransitions = {
      transitions: [{ id: '41', name: 'Done' }],
    };

    let commentPosted = false;
    let transitionPosted = false;

    const connector = new JiraConnector(validConfig, async (url, headers, method) => {
      if (url.endsWith('/comment') && method === 'POST') {
        commentPosted = true;
        return { statusCode: 201, data: JSON.stringify({ id: '10099' }) };
      }
      if (url.endsWith('/transitions') && method === 'GET') {
        return { statusCode: 200, data: JSON.stringify(mockTransitions) };
      }
      if (url.endsWith('/transitions') && method === 'POST') {
        transitionPosted = true;
        return { statusCode: 204, data: '' };
      }
      return { statusCode: 400, data: '' };
    });

    const result = await connector.updateIssueStatusAndComment(
      'APP-3',
      'Execution finished cleanly',
      'Done'
    );

    expect(commentPosted).toBe(true);
    expect(transitionPosted).toBe(true);
    expect(result.commentId).toBe('10099');
    expect(result.transitioned).toBe(true);
  });
});
