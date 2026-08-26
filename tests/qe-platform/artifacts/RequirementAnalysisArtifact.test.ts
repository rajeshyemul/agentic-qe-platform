import { expect, test } from '@playwright/test';
import {
  createAgentRunContext,
  createArtifact,
  createRequirementAnalysisArtifact,
  JiraRequirementPayload,
  RequirementAnalysisPayload,
} from '../../../src/qe-platform';

test.describe('RequirementAnalysisArtifact Schema & Typed Envelope (SCRUM-39)', () => {
  const context = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'jira-extractor-agent',
  });

  const validPayload: RequirementAnalysisPayload = {
    sourceIssueKey: 'APP-3',
    understanding: {
      businessObjective: 'Allow hotel administrator to create a new hotel room with specified amenities and room attributes',
      primaryActor: 'Hotel Administrator',
      coreRules: [
        'Room number must be mandatory, non-empty, and unique',
        'Room type must be selectable from predefined list [Single, Double, Twin, Family, Suite]',
        'Price per night must be a positive integer',
        'Accessible flag is boolean',
        'Amenities can be optionally selected',
        'Upon submission, room is saved and rendered in admin room list table',
      ],
      implicitEdgeCases: [
        'Submitting empty room number',
        'Submitting duplicate room number',
        'Submitting negative or zero room price',
        'Rapid duplicate form submission',
        'Room number with leading or trailing whitespace',
      ],
      ambiguitiesOrRisks: [
        'Maximum price threshold is not specified in requirements',
        'Room number string formatting rules are unspecified',
      ],
      suggestedTestDimensions: [
        'Positive Functional Creation',
        'Mandatory Field Validation',
        'Duplicate Data Enforcement',
        'Boundary Price Testing',
        'UI List Persistence & Rendering',
      ],
    },
  };

  test('should create valid RequirementAnalysisArtifact bound to AgentRunContext', () => {
    const artifact = createRequirementAnalysisArtifact(context, validPayload);

    expect(artifact.metadata.artifactId).toMatch(/^ART-requirement-analysis-APP-3-[a-z0-9]{6}$/);
    expect(artifact.metadata.artifactType).toBe('requirement-analysis');
    expect(artifact.metadata.runId).toBe(context.runId);
    expect(artifact.metadata.createdBy).toBe('jira-extractor-agent');
    expect(artifact.metadata.schemaVersion).toBe('1.0');

    expect(artifact.payload.sourceIssueKey).toBe('APP-3');
    expect(artifact.payload.understanding.businessObjective).toBe(
      'Allow hotel administrator to create a new hotel room with specified amenities and room attributes'
    );
    expect(artifact.payload.understanding.primaryActor).toBe('Hotel Administrator');
    expect(artifact.payload.understanding.coreRules).toHaveLength(6);
    expect(artifact.payload.understanding.implicitEdgeCases).toHaveLength(5);
    expect(artifact.payload.understanding.suggestedTestDimensions).toHaveLength(5);
  });

  test('should preserve parentArtifactId linkage back to source JiraRequirementArtifact', () => {
    const sourceArtifact = createArtifact<JiraRequirementPayload>({
      context,
      artifactType: 'jira-requirement',
      payload: {
        issueKey: 'APP-3',
        summary: 'Admin Room Management - Create Hotel Room',
        description: 'As an admin, I want to create rooms...',
        acceptanceCriteria: ['AC1: Mandatory room number'],
        priority: 'High',
        labels: ['admin'],
      },
    });

    const analysisArtifact = createRequirementAnalysisArtifact(
      context,
      validPayload,
      sourceArtifact.metadata.artifactId
    );

    expect(analysisArtifact.metadata.parentArtifactId).toBe(sourceArtifact.metadata.artifactId);
    expect(analysisArtifact.metadata.parentArtifactId).toMatch(/^ART-jira-requirement-APP-3-[a-z0-9]{6}$/);
  });

  test('should throw error when sourceIssueKey is missing or empty', () => {
    const invalidPayload = {
      ...validPayload,
      sourceIssueKey: '',
    };

    expect(() => createRequirementAnalysisArtifact(context, invalidPayload)).toThrow(
      'RequirementAnalysisPayload requires a non-empty sourceIssueKey'
    );
  });

  test('should throw error when understanding or businessObjective is missing', () => {
    const invalidPayload = {
      sourceIssueKey: 'APP-3',
      understanding: {
        ...validPayload.understanding,
        businessObjective: '',
      },
    };

    expect(() => createRequirementAnalysisArtifact(context, invalidPayload)).toThrow(
      'RequirementAnalysisPayload requires a valid understanding object with businessObjective'
    );
  });
});
