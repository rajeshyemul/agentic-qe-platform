import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  createAgentRunContext,
  createArtifact,
  FileArtifactStore,
  TestPlanArtifact,
} from '../../../src/qe-platform';

test.describe('FileArtifactStore Persistence', () => {
  let testBaseDir: string;
  let store: FileArtifactStore;

  test.beforeEach(async () => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testBaseDir = path.join(process.cwd(), `temp-test-artifacts-${uniqueId}`);
    store = new FileArtifactStore(testBaseDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testBaseDir, { recursive: true, force: true });
    } catch {
      // ignore clean up errors
    }
  });

  test('should save artifact as JSON under .qe-artifacts/{runId}/{artifactId}.json', async () => {
    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'test-case-agent',
    });

    const artifact: TestPlanArtifact = createArtifact({
      context,
      artifactType: 'test-plan',
      payload: {
        issueKey: 'APP-101',
        scenarios: [
          {
            id: 'APP-101-SC01',
            title: 'Test Create Room',
            description: 'Procedure details',
            steps: ['Step 1'],
            expectedResult: 'Pass',
            classification: 'VERIFIED',
            approval: 'PENDING',
          },
        ],
      },
    });

    const filePath = await store.save(artifact);

    expect(filePath).toContain(artifact.metadata.runId);
    expect(filePath).toContain(`${artifact.metadata.artifactId}.json`);
    expect(fs.existsSync(filePath)).toBe(true);

    const fileContent = await fs.promises.readFile(filePath, 'utf8');
    const readJson = JSON.parse(fileContent);
    expect(readJson.metadata.artifactId).toBe(artifact.metadata.artifactId);
    expect(readJson.payload.issueKey).toBe('APP-101');
  });

  test('should perform full round-trip save and load maintaining metadata and payload shape', async () => {
    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-102',
      agentId: 'test-case-agent',
    });

    const artifact: TestPlanArtifact = createArtifact({
      context,
      artifactType: 'test-plan',
      payload: {
        issueKey: 'APP-102',
        scenarios: [],
      },
    });

    await store.save(artifact);

    const loaded = await store.load<TestPlanArtifact>(artifact.metadata.artifactId);

    expect(loaded).toBeDefined();
    expect(loaded?.metadata).toEqual(artifact.metadata);
    expect(loaded?.payload).toEqual(artifact.payload);
  });

  test('should return undefined when loading non-existent artifact', async () => {
    const loaded = await store.load('NON-EXISTENT-ART-ID');
    expect(loaded).toBeUndefined();
  });

  test('should throw error when attempting to load malformed JSON file', async () => {
    const runDir = path.join(testBaseDir, 'RUN-MALFORMED');
    await fs.promises.mkdir(runDir, { recursive: true });
    const malformedFile = path.join(runDir, 'ART-BAD-JSON.json');
    await fs.promises.writeFile(malformedFile, '{ malformed json content...', 'utf8');

    await expect(store.load('ART-BAD-JSON')).rejects.toThrow(/Failed to parse artifact file/);
  });

  test('should list all artifacts for a run and exclude artifacts from other runs', async () => {
    const context1 = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'test-agent',
    });

    const context2 = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-102',
      agentId: 'test-agent',
    });

    const artifact1 = createArtifact({ context: context1, artifactType: 'jira-requirement', payload: {} });
    const artifact2 = createArtifact({ context: context1, artifactType: 'test-plan', payload: {} });
    const artifactOtherRun = createArtifact({ context: context2, artifactType: 'jira-requirement', payload: {} });

    await store.save(artifact1);
    await store.save(artifact2);
    await store.save(artifactOtherRun);

    const run1Artifacts = await store.listByRunId(context1.runId);

    expect(run1Artifacts).toHaveLength(2);
    const ids = run1Artifacts.map((a) => a.metadata.artifactId);
    expect(ids).toContain(artifact1.metadata.artifactId);
    expect(ids).toContain(artifact2.metadata.artifactId);
    expect(ids).not.toContain(artifactOtherRun.metadata.artifactId);
  });

  test('should forbid overwriting an existing artifact ID to enforce immutability', async () => {
    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-101',
      agentId: 'test-agent',
    });

    const artifact = createArtifact({
      context,
      artifactType: 'test-plan',
      payload: { v: 1 },
      customArtifactId: 'IMMUTABLE-ART-001',
    });

    await store.save(artifact);

    const duplicateArtifact = createArtifact({
      context,
      artifactType: 'test-plan',
      payload: { v: 2 },
      customArtifactId: 'IMMUTABLE-ART-001',
    });

    await expect(store.save(duplicateArtifact)).rejects.toThrow(/Overwriting is forbidden/);
  });
});
