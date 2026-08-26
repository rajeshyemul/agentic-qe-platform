import { expect, test } from '@playwright/test';
import {
  BaseArtifact,
  createAgentRunContext,
  createArtifact,
  generateArtifactId,
} from '../../../src/qe-platform';

test.describe('BaseArtifact Contract & Factory', () => {
  test('should generate structured artifact IDs', () => {
    const id = generateArtifactId('test-plan', 'APP-101');
    expect(id).toMatch(/^ART-test-plan-APP-101-[a-z0-9]{6}$/);
  });

  test('should create a valid BaseArtifact bound to an AgentRunContext', () => {
    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'test-case-agent',
    });

    interface SamplePayload {
      title: string;
      scenariosCount: number;
    }

    const payload: SamplePayload = {
      title: 'Create Room Test Scenarios',
      scenariosCount: 5,
    };

    const artifact: BaseArtifact<SamplePayload> = createArtifact({
      context,
      artifactType: 'test-plan',
      payload,
    });

    expect(artifact.metadata.artifactId).toMatch(/^ART-test-plan-APP-101-/);
    expect(artifact.metadata.artifactType).toBe('test-plan');
    expect(artifact.metadata.schemaVersion).toBe('1.0');
    expect(artifact.metadata.runId).toBe(context.runId);
    expect(artifact.metadata.createdBy).toBe('test-case-agent');
    expect(artifact.metadata.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

    expect(artifact.payload.title).toBe('Create Room Test Scenarios');
    expect(artifact.payload.scenariosCount).toBe(5);
  });

  test('should support custom schemaVersion, customArtifactId, and customCreatedAt', () => {
    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'ROOM',
      targetIssue: 'ROOM-102',
      agentId: 'code-gen-agent',
    });

    const customTime = '2026-08-14T16:00:00.000Z';
    const artifact = createArtifact({
      context,
      artifactType: 'code-generation',
      payload: { generatedFiles: ['tests/example/createRoom.test.ts'] },
      schemaVersion: '2.0',
      customArtifactId: 'CODE-ROOM-102-CUSTOM-01',
      customCreatedAt: customTime,
    });

    expect(artifact.metadata.artifactId).toBe('CODE-ROOM-102-CUSTOM-01');
    expect(artifact.metadata.schemaVersion).toBe('2.0');
    expect(artifact.metadata.createdAt).toBe(customTime);
    expect(artifact.payload.generatedFiles).toEqual(['tests/example/createRoom.test.ts']);
  });

  test('should preserve typed payloads of different shapes (objects, arrays, primitives)', () => {
    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-200',
      agentId: 'execution-agent',
    });

    const stringArrayArtifact = createArtifact<string[]>({
      context,
      artifactType: 'logs',
      payload: ['log line 1', 'log line 2'],
    });

    expect(stringArrayArtifact.payload).toEqual(['log line 1', 'log line 2']);

    const primitiveArtifact = createArtifact<number>({
      context,
      artifactType: 'exit-code',
      payload: 0,
    });

    expect(primitiveArtifact.payload).toBe(0);
  });
});
