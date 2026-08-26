import { expect, test } from '@playwright/test';
import {
  ApprovalArtifact,
  CodeGenerationArtifact,
  createAgentRunContext,
  createArtifact,
  createExecutionArtifact,
  createFailureDiagnosisArtifact,
  ExecutionArtifact,
  FailureDiagnosisArtifact,
  JiraRequirementArtifact,
  JiraUpdateArtifact,
  PullRequestArtifact,
  TestPlanArtifact,
} from '../../../src/qe-platform';

test.describe('Artifact Type Schemas', () => {
  const context = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-101',
    agentId: 'test-agent',
  });

  test('should create valid JiraRequirementArtifact', () => {
    const reqArtifact: JiraRequirementArtifact = createArtifact({
      context,
      artifactType: 'jira-requirement',
      payload: {
        issueKey: 'APP-101',
        summary: 'User can create a room',
        description: 'Allow admin users to create hotel rooms',
        acceptanceCriteria: ['AC1: Name is required', 'AC2: Price must be positive'],
        priority: 'High',
        labels: ['admin-rooms', 'smoke'],
      },
    });

    expect(reqArtifact.metadata.artifactType).toBe('jira-requirement');
    expect(reqArtifact.payload.issueKey).toBe('APP-101');
    expect(reqArtifact.payload.acceptanceCriteria).toHaveLength(2);
  });

  test('should create valid TestPlanArtifact with scenarios and pending approval', () => {
    const testPlanArtifact: TestPlanArtifact = createArtifact({
      context,
      artifactType: 'test-plan',
      payload: {
        issueKey: 'APP-101',
        scenarios: [
          {
            id: 'APP-101-SC01',
            title: 'Create room with required fields',
            description: 'Fills room name, type, price, and clicks create',
            steps: ['Navigate to admin/rooms', 'Fill form', 'Click submit'],
            expectedResult: 'Room is displayed in room list',
            classification: 'VERIFIED',
            approval: 'PENDING',
          },
        ],
      },
    });

    expect(testPlanArtifact.metadata.artifactType).toBe('test-plan');
    expect(testPlanArtifact.payload.scenarios[0].classification).toBe('VERIFIED');
    expect(testPlanArtifact.payload.scenarios[0].approval).toBe('PENDING');
  });

  test('should create valid ApprovalArtifact with decision', () => {
    const approvalArtifact: ApprovalArtifact = createArtifact({
      context,
      artifactType: 'approval',
      payload: {
        decision: 'APPROVED',
        approvedScenarioIds: ['APP-101-SC01', 'APP-101-SC02'],
        excludedScenarioIds: ['APP-101-SC03'],
        reviewerNotes: 'Approved by Lead QE',
        approvedAt: new Date().toISOString(),
      },
    });

    expect(approvalArtifact.metadata.artifactType).toBe('approval');
    expect(approvalArtifact.payload.decision).toBe('APPROVED');
    expect(approvalArtifact.payload.approvedScenarioIds).toHaveLength(2);
  });

  test('should create valid CodeGenerationArtifact', () => {
    const codeGenArtifact: CodeGenerationArtifact = createArtifact({
      context,
      artifactType: 'code-generation',
      payload: {
        issueKey: 'APP-3',
        authorizedScenarioIds: ['SC-001'],
        createdFiles: ['tests/example/app101CreateRoom.test.ts'],
        modifiedFiles: ['src/pages/adminRoomsPage.ts'],
        proposedChanges: [
          {
            filePath: 'tests/example/app101CreateRoom.test.ts',
            changeType: 'CREATE',
            reason: 'Generated spec',
            content: '// test code',
          },
        ],
        generatedPageObjects: ['AdminRoomsPage'],
        generatedSpecs: ['tests/example/app101CreateRoom.test.ts'],
        validationPassed: true,
      },
    });

    expect(codeGenArtifact.metadata.artifactType).toBe('code-generation');
    expect(codeGenArtifact.payload.validationPassed).toBe(true);
    expect(codeGenArtifact.payload.createdFiles).toHaveLength(1);
  });

  test('should create valid ExecutionArtifact', () => {
    const execArtifact: ExecutionArtifact = createExecutionArtifact(
      context,
      {
        targetIssueKey: 'APP-3',
        executionId: 'EXEC-20260826-001',
        command: 'npx playwright test',
        workingDirectory: '/tmp/execution',
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        exitCode: 0,
        executionCategory: 'PASSED',
        framework: 'Playwright',
        frameworkVersion: '1.59.1',
        browser: 'chromium',
        browserVersion: '121.0',
        sourceCodeHash: 'a1b2c3d4e5f6',
        generatedFiles: ['tests/admin/create-room.spec.ts'],
        executedSpecFiles: ['tests/admin/create-room.spec.ts'],
        scenarios: [
          {
            scenarioId: 'SC-APP-3-001',
            status: 'PASSED',
            durationMs: 250,
            testFile: 'tests/admin/create-room.spec.ts',
            testTitle: 'Verify room creation',
          },
        ],
        summary: {
          totalScenarios: 1,
          passedCount: 1,
          failedCount: 0,
          skippedCount: 0,
          totalDurationMs: 250,
        },
        stdout: '1 passed',
        stderr: '',
      },
      'ART-code-gen-APP-3-111111'
    );

    expect(execArtifact.metadata.artifactType).toBe('execution');
    expect(execArtifact.payload.executionCategory).toBe('PASSED');
    expect(execArtifact.payload.scenarios[0].scenarioId).toBe('SC-APP-3-001');
  });

  test('should create valid FailureDiagnosisArtifact', () => {
    const diagnosisArtifact: FailureDiagnosisArtifact = createFailureDiagnosisArtifact(
      context,
      {
        targetIssueKey: 'APP-3',
        failedScenarioId: 'SC-APP-3-001',
        testFile: 'tests/admin/create-room.spec.ts',
        failureCategory: 'LOCATOR_STALE_OR_MISSING',
        confidenceScore: 'HIGH',
        rootCauseAnalysis: {
          summary: 'Button selector #createRoom timed out after 5000ms',
          expectedBehavior: '#createRoom button present',
          actualBehavior: 'Timeout waiting for #createRoom',
        },
        evidenceReferences: {
          consoleLogSnippet: 'Timeout 5000ms exceeded waiting for #createRoom',
        },
      },
      'ART-execution-APP-3-222222'
    );

    expect(diagnosisArtifact.metadata.artifactType).toBe('failure-diagnosis');
    expect(diagnosisArtifact.payload.failureCategory).toBe('LOCATOR_STALE_OR_MISSING');
    expect(diagnosisArtifact.payload.confidenceScore).toBe('HIGH');
  });

  test('should create valid PullRequestArtifact', () => {
    const prArtifact: PullRequestArtifact = createArtifact({
      context,
      artifactType: 'pull-request',
      payload: {
        branch: 'agentic/APP-101',
        title: 'test: automate APP-101 Create Room',
        url: 'https://github.com/org/repo/pull/42',
        number: 42,
        commitHash: 'a1b2c3d4e5f6',
        status: 'OPEN',
      },
    });

    expect(prArtifact.metadata.artifactType).toBe('pull-request');
    expect(prArtifact.payload.number).toBe(42);
    expect(prArtifact.payload.branch).toBe('agentic/APP-101');
  });

  test('should create valid JiraUpdateArtifact', () => {
    const jiraUpdateArtifact: JiraUpdateArtifact = createArtifact({
      context,
      artifactType: 'jira-update',
      payload: {
        commentId: '10045',
        updatedFields: { 'Agent Status': 'COMPLETED', 'PR URL': 'https://github.com/org/repo/pull/42' },
        transition: 'PR REVIEW',
      },
    });

    expect(jiraUpdateArtifact.metadata.artifactType).toBe('jira-update');
    expect(jiraUpdateArtifact.payload.transition).toBe('PR REVIEW');
  });
});
