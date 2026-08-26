import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { FileRunStateStore, PipelineRunState } from '../../../src/qe-platform';

test.describe('FileRunStateStore Unit & Security Tests', () => {
  let testDir: string;
  let store: FileRunStateStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-store-test-${uniqueId}`);
    store = new FileRunStateStore(testDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory removal errors
    }
  });

  const mockState: PipelineRunState = {
    runId: 'RUN-STORE-001',
    targetIssueKey: 'APP-3',
    status: 'AWAITING_HUMAN_APPROVAL',
    currentStage: 'HUMAN_APPROVAL',
    startedAt: new Date().toISOString(),
    artifacts: {},
    stages: {
      INGESTION: { stageName: 'INGESTION', status: 'COMPLETED', startedAt: new Date().toISOString() },
      REQUIREMENT_ANALYSIS: { stageName: 'REQUIREMENT_ANALYSIS', status: 'COMPLETED', startedAt: new Date().toISOString() },
      PLANNING: { stageName: 'PLANNING', status: 'COMPLETED', startedAt: new Date().toISOString() },
      HUMAN_APPROVAL: { stageName: 'HUMAN_APPROVAL', status: 'RUNNING', startedAt: new Date().toISOString() },
      CODE_GENERATION: { stageName: 'CODE_GENERATION', status: 'PENDING', startedAt: new Date().toISOString() },
      TEST_EXECUTION: { stageName: 'TEST_EXECUTION', status: 'PENDING', startedAt: new Date().toISOString() },
      FAILURE_DIAGNOSIS: { stageName: 'FAILURE_DIAGNOSIS', status: 'PENDING', startedAt: new Date().toISOString() },
    },
  };

  test('should save and load PipelineRunState to disk atomically', async () => {
    await store.save(mockState);

    const loaded = await store.load('RUN-STORE-001');
    expect(loaded).toBeDefined();
    expect(loaded?.runId).toBe('RUN-STORE-001');
    expect(loaded?.status).toBe('AWAITING_HUMAN_APPROVAL');
  });

  test('should reject unsafe runId path traversal attempts with SECURITY error', async () => {
    const maliciousState: PipelineRunState = {
      ...mockState,
      runId: '../../etc/passwd',
    };

    await expect(store.save(maliciousState)).rejects.toMatchObject({
      kind: 'SECURITY',
      code: 'INVALID_RUN_ID',
    });

    await expect(store.load('../../etc/passwd')).rejects.toMatchObject({
      kind: 'SECURITY',
      code: 'INVALID_RUN_ID',
    });
  });

  test('should serialize concurrent state writes for the same runId safely', async () => {
    const runId = 'RUN-CONCURRENT-001';
    const state1 = { ...mockState, runId, status: 'PLANNING_IN_PROGRESS' as const };
    const state2 = { ...mockState, runId, status: 'AWAITING_HUMAN_APPROVAL' as const };

    // Trigger concurrent saves
    await Promise.all([store.save(state1), store.save(state2)]);

    const finalLoaded = await store.load(runId);
    expect(finalLoaded).toBeDefined();
    expect(finalLoaded?.runId).toBe(runId);
  });
});
