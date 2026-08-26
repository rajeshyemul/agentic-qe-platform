import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  ApprovalGateManager,
  createAgentRunContext,
  createTestPlanArtifact,
  FileArtifactStore,
  HumanApprovalInput,
  TestPlanArtifact,
  TestPlanPayload,
} from '../../../src/qe-platform';

test.describe('ApprovalGateManager Governance Unit Tests', () => {
  let testDir: string;
  let artifactStore: FileArtifactStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-approval-test-${uniqueId}`);
    artifactStore = new FileArtifactStore(testDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory removal errors
    }
  });

  const mockContext = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'human-approval-test',
    environment: 'qa',
  });

  const mockTestPlanPayload: TestPlanPayload = {
    issueKey: 'APP-3',
    scenarios: [
      {
        id: 'SC-APP-3-001',
        title: 'Create room with valid fields',
        description: 'Verify room creation',
        steps: ['Enter room details', 'Click Create'],
        expectedResult: 'Room created',
        classification: 'VERIFIED',
        approval: 'PENDING',
      },
      {
        id: 'SC-APP-3-002',
        title: 'CSV bulk upload',
        description: 'Verify CSV upload',
        steps: ['Inspect upload button'],
        expectedResult: 'No upload button found',
        classification: 'REJECTED_UNSUPPORTED',
        approval: 'PENDING',
      },
      {
        id: 'SC-APP-3-003',
        title: 'Plausible max capacity validation',
        description: 'Verify capacity limit',
        steps: ['Enter 9999 capacity'],
        expectedResult: 'Capacity checked',
        classification: 'ASSUMPTION_REQUIRES_REVIEW',
        approval: 'PENDING',
      },
    ],
  };

  const mockTestPlanArtifact: TestPlanArtifact = createTestPlanArtifact(
    mockContext,
    mockTestPlanPayload,
    'ART-requirement-analysis-APP-3-222222',
    'ART-test-plan-APP-3-333333'
  );

  test('should successfully process APPROVED decision for all eligible VERIFIED scenarios', async () => {
    const manager = new ApprovalGateManager();
    const input: HumanApprovalInput = {
      reviewer: 'qa-lead@company.com',
      decision: 'APPROVED',
      approvedScenarioIds: ['SC-APP-3-001'],
      excludedScenarioIds: [],
      reviewerNotes: 'Approved all verified scenarios for automation generation.',
    };

    const approvalArtifact = await manager.processApproval(mockContext, mockTestPlanArtifact, input);

    expect(approvalArtifact).toBeDefined();
    expect(approvalArtifact.metadata.runId).toBe(mockContext.runId);
    expect(approvalArtifact.metadata.parentArtifactId).toBe('ART-test-plan-APP-3-333333');
    expect(approvalArtifact.payload.decision).toBe('APPROVED');
    expect(approvalArtifact.payload.reviewer).toBe('qa-lead@company.com');
    expect(approvalArtifact.payload.approvedScenarioIds).toEqual(['SC-APP-3-001']);
    expect(approvalArtifact.payload.excludedScenarioIds).toEqual([]);

    // Verify immutability & persistence in FileArtifactStore
    const savedPath = await artifactStore.save(approvalArtifact);
    expect(fs.existsSync(savedPath)).toBe(true);

    // Overwrite attempt MUST fail
    await expect(artifactStore.save(approvalArtifact)).rejects.toThrow(/already exists/i);
  });

  test('should successfully process PARTIALLY_APPROVED decision with explicit approved and excluded arrays', async () => {
    const multiVerifiedPayload: TestPlanPayload = {
      issueKey: 'APP-3',
      scenarios: [
        {
          id: 'SC-01',
          title: 'Title 1',
          description: 'Desc 1',
          steps: [],
          expectedResult: 'Result 1',
          classification: 'VERIFIED',
          approval: 'PENDING',
        },
        {
          id: 'SC-02',
          title: 'Title 2',
          description: 'Desc 2',
          steps: [],
          expectedResult: 'Result 2',
          classification: 'VERIFIED',
          approval: 'PENDING',
        },
      ],
    };

    const multiArtifact = createTestPlanArtifact(mockContext, multiVerifiedPayload, 'ART-002');
    const manager = new ApprovalGateManager();

    const input: HumanApprovalInput = {
      reviewer: 'qa-engineer@company.com',
      decision: 'PARTIALLY_APPROVED',
      approvedScenarioIds: ['SC-01'],
      excludedScenarioIds: ['SC-02'],
      reviewerNotes: 'Approved SC-01 only for initial smoke test batch.',
    };

    const approvalArtifact = await manager.processApproval(mockContext, multiArtifact, input);

    expect(approvalArtifact.payload.decision).toBe('PARTIALLY_APPROVED');
    expect(approvalArtifact.payload.approvedScenarioIds).toEqual(['SC-01']);
    expect(approvalArtifact.payload.excludedScenarioIds).toEqual(['SC-02']);
  });

  test('should successfully process REJECTED decision with empty approvedScenarioIds', async () => {
    const manager = new ApprovalGateManager();
    const input: HumanApprovalInput = {
      reviewer: 'qa-manager@company.com',
      decision: 'REJECTED',
      approvedScenarioIds: [],
      excludedScenarioIds: ['SC-APP-3-001', 'SC-APP-3-002', 'SC-APP-3-003'],
      reviewerNotes: 'Rejected test plan pending scope revision.',
    };

    const approvalArtifact = await manager.processApproval(mockContext, mockTestPlanArtifact, input);

    expect(approvalArtifact.payload.decision).toBe('REJECTED');
    expect(approvalArtifact.payload.approvedScenarioIds).toEqual([]);
  });

  test('should throw VALIDATION error if decision is REJECTED but approvedScenarioIds is non-empty', async () => {
    const manager = new ApprovalGateManager();
    const input: HumanApprovalInput = {
      reviewer: 'qa-lead@company.com',
      decision: 'REJECTED',
      approvedScenarioIds: ['SC-APP-3-001'],
      excludedScenarioIds: [],
    };

    await expect(manager.processApproval(mockContext, mockTestPlanArtifact, input)).rejects.toMatchObject({
      kind: 'VALIDATION',
      code: 'INVALID_DECISION_CONSISTENCY',
    });
  });

  test('should throw VALIDATION error if reviewer attempts to approve REJECTED_UNSUPPORTED or ASSUMPTION scenario', async () => {
    const manager = new ApprovalGateManager();
    const input: HumanApprovalInput = {
      reviewer: 'qa-lead@company.com',
      decision: 'PARTIALLY_APPROVED',
      approvedScenarioIds: ['SC-APP-3-002'], // SC-APP-3-002 is REJECTED_UNSUPPORTED!
      excludedScenarioIds: ['SC-APP-3-001'],
    };

    await expect(manager.processApproval(mockContext, mockTestPlanArtifact, input)).rejects.toMatchObject({
      kind: 'VALIDATION',
      code: 'UNSUPPORTED_SCENARIO_APPROVAL_FORBIDDEN',
    });
  });

  test('should throw VALIDATION error on cross-run approval attempt', async () => {
    const crossContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'cross-run-test',
      environment: 'qa',
    });

    const manager = new ApprovalGateManager();
    const input: HumanApprovalInput = {
      reviewer: 'qa-lead@company.com',
      decision: 'APPROVED',
      approvedScenarioIds: ['SC-APP-3-001'],
      excludedScenarioIds: [],
    };

    // Cross-run context runId !== mockTestPlanArtifact runId
    await expect(manager.processApproval(crossContext, mockTestPlanArtifact, input)).rejects.toMatchObject({
      kind: 'VALIDATION',
      code: 'CROSS_RUN_APPROVAL_FORBIDDEN',
    });
  });

  test('should reject approval of an empty test plan containing 0 scenarios', async () => {
    const emptyArtifact = createTestPlanArtifact(
      mockContext,
      { issueKey: 'APP-3', scenarios: [] },
      'ART-req-analysis-111',
      'ART-test-plan-empty'
    );

    const manager = new ApprovalGateManager();
    const input: HumanApprovalInput = {
      reviewer: 'qa-lead@company.com',
      decision: 'APPROVED',
      approvedScenarioIds: [],
      excludedScenarioIds: [],
    };

    await expect(manager.processApproval(mockContext, emptyArtifact, input)).rejects.toMatchObject({
      kind: 'VALIDATION',
      code: 'EMPTY_TEST_PLAN_APPROVAL_FORBIDDEN',
    });
  });
});

