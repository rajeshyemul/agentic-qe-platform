import { expect, test } from '@playwright/test';
import {
  createAgentRunContext,
  JiraRequirementMapper,
  RawJiraIssue,
} from '../../../src/qe-platform';

test.describe('JiraRequirementMapper (SCRUM-35)', () => {
  const context = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'jira-connector',
  });

  test('should parse ADF document with paragraphs into plain text description', () => {
    const adfDoc = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'As a hotel administrator, I want to create new hotel rooms' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'so that guests can view and book them.' }],
        },
      ],
    };

    const parsedText = JiraRequirementMapper.parseADFToText(adfDoc);
    expect(parsedText).toBe('As a hotel administrator, I want to create new hotel rooms so that guests can view and book them.');
  });

  test('should extract acceptance criteria bullet list items from ADF document', () => {
    const adfDoc = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Room creation requirements' }],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'AC1: Room number must be mandatory, non-empty, and unique' }] }],
            },
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'AC2: Room type must be selectable from list' }] }],
            },
          ],
        },
      ],
    };

    const criteria = JiraRequirementMapper.extractAcceptanceCriteriaFromADF(adfDoc);
    expect(criteria).toHaveLength(2);
    expect(criteria[0]).toBe('AC1: Room number must be mandatory, non-empty, and unique');
    expect(criteria[1]).toBe('AC2: Room type must be selectable from list');
  });

  test('should support string fallback for plain string descriptions', () => {
    const plainString = 'As an admin, I want to login. AC1: Login with valid credentials. AC2: Invalid credentials display error.';

    const parsedText = JiraRequirementMapper.parseADFToText(plainString);
    expect(parsedText).toBe(plainString);

    const criteria = JiraRequirementMapper.extractAcceptanceCriteriaFromADF(plainString);
    expect(criteria).toHaveLength(2);
    expect(criteria[0]).toBe('AC1: Login with valid credentials.');
    expect(criteria[1]).toBe('AC2: Invalid credentials display error.');
  });

  test('should map APP-3 shaped raw Jira REST response into clean JiraRequirementPayload', () => {
    const rawApp3Issue: RawJiraIssue = {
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
              type: 'heading',
              attrs: { level: 3 },
              content: [{ type: 'text', text: 'Acceptance Criteria' }],
            },
            {
              type: 'bulletList',
              content: [
                {
                  type: 'listItem',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'AC1: Room number must be mandatory, non-empty, and unique' }] }],
                },
                {
                  type: 'listItem',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'AC2: Room type must be selectable from [Single, Double, Twin, Family, Suite]' }] }],
                },
                {
                  type: 'listItem',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'AC3: Accessible dropdown must accept [true, false]' }] }],
                },
              ],
            },
          ],
        },
        priority: { name: 'High' },
        labels: ['admin', 'rooms', 'smoke', 'target-feature'],
      },
    };

    const payload = JiraRequirementMapper.mapJiraIssueToPayload(rawApp3Issue);

    expect(payload.issueKey).toBe('APP-3');
    expect(payload.summary).toBe('Admin Room Management - Create Hotel Room');
    expect(payload.priority).toBe('High');
    expect(payload.labels).toEqual(['admin', 'rooms', 'smoke', 'target-feature']);
    expect(payload.description).toContain('As a hotel administrator, I want to create new hotel rooms.');
    expect(payload.acceptanceCriteria).toHaveLength(3);
    expect(payload.acceptanceCriteria[0]).toBe('AC1: Room number must be mandatory, non-empty, and unique');
  });

  test('should default missing priority to Medium and missing labels to empty array', () => {
    const rawIssueMinimal: RawJiraIssue = {
      key: 'APP-2',
      fields: {
        summary: 'Admin User Login',
        description: 'Plain text description',
        priority: null,
      },
    };

    const payload = JiraRequirementMapper.mapJiraIssueToPayload(rawIssueMinimal);

    expect(payload.issueKey).toBe('APP-2');
    expect(payload.priority).toBe('Medium');
    expect(payload.labels).toEqual([]);
  });

  test('should throw sensible Error if raw Jira issue is missing key or invalid', () => {
    expect(() => JiraRequirementMapper.mapJiraIssueToPayload({} as RawJiraIssue)).toThrow(
      'Invalid Jira issue response: missing issue key'
    );
    expect(() => JiraRequirementMapper.mapJiraIssueToPayload(null as unknown as RawJiraIssue)).toThrow(
      'Invalid Jira issue response: rawIssue must be a valid object'
    );
  });

  test('should map raw Jira issue to JiraRequirementArtifact bound to AgentRunContext', () => {
    const rawIssue: RawJiraIssue = {
      key: 'APP-3',
      fields: {
        summary: 'Admin Room Management',
        description: 'Room management requirement',
        priority: { name: 'High' },
        labels: ['rooms'],
      },
    };

    const artifact = JiraRequirementMapper.mapJiraIssueToArtifact(context, rawIssue);

    expect(artifact.metadata.artifactType).toBe('jira-requirement');
    expect(artifact.metadata.runId).toBe(context.runId);
    expect(artifact.payload.issueKey).toBe('APP-3');
    expect(artifact.payload.summary).toBe('Admin Room Management');
  });
});
