import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentRunContext,
  createAgentRunContext,
  FileArtifactStore,
  JiraConnector,
  JiraRequirementArtifact,
} from '../../../src/qe-platform';

test.describe('Live Jira Integration Proof (SCRUM-38)', () => {
  let testBaseDir: string;
  let artifactStore: FileArtifactStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testBaseDir = path.join(process.cwd(), `temp-live-jira-artifacts-${uniqueId}`);
    artifactStore = new FileArtifactStore(testBaseDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testBaseDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  test('should execute live end-to-end requirement ingestion and evidence write-back against Product Jira issue APP-3', async () => {
    // Check environment credentials
    const baseUrl = process.env.JIRA_BASE_URL || process.env.JIRA_HOST;
    const email = process.env.JIRA_EMAIL;
    const apiToken = process.env.JIRA_API_TOKEN;

    if (!baseUrl || !email || !apiToken || apiToken.includes('mock') || baseUrl.includes('rajeshyemul')) {
      test.skip(true, 'Live Jira credentials must be configured to run live integration test');
      return;
    }

    // =========================================================================
    // STEP 1: Create Real AgentRunContext (Dual-Jira Identity Anchor)
    // =========================================================================
    const runContext: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'jira-integration-test',
      environment: 'integration',
    });

    expect(runContext.runId).toMatch(/^RUN-\d{8}-\d{6}-[a-z0-9]{6}$/);
    expect(runContext.platformProject).toBe('SCRUM');
    expect(runContext.targetProject).toBe('APP');
    expect(runContext.targetIssue).toBe('APP-3');

    // =========================================================================
    // STEP 2: Live Fetch APP-3 from Atlassian Product Jira REST API
    // =========================================================================
    const jiraConnector = new JiraConnector();
    const reqArtifact: JiraRequirementArtifact = await jiraConnector.fetchRequirement(
      runContext,
      'APP-3'
    );

    // =========================================================================
    // STEP 3: Verify JiraRequirementArtifact & ADF Mapper Translation
    // =========================================================================
    expect(reqArtifact.metadata.artifactType).toBe('jira-requirement');
    expect(reqArtifact.metadata.runId).toBe(runContext.runId);
    expect(reqArtifact.metadata.createdBy).toBe('jira-integration-test');

    expect(reqArtifact.payload.issueKey).toBe('APP-3');
    expect(reqArtifact.payload.summary).toBe('Admin Room Management - Create Hotel Room');
    expect(reqArtifact.payload.priority).toBeDefined();
    expect(reqArtifact.payload.priority?.length).toBeGreaterThan(0);
    expect(reqArtifact.payload.labels).toContain('admin');
    expect(reqArtifact.payload.labels).toContain('rooms');

    // Verify Acceptance Criteria extracted cleanly from live ADF tree
    expect(reqArtifact.payload.acceptanceCriteria.length).toBeGreaterThanOrEqual(5);
    expect(reqArtifact.payload.acceptanceCriteria[0]).toContain('AC1:');
    expect(reqArtifact.payload.acceptanceCriteria[1]).toContain('AC2:');

    // =========================================================================
    // STEP 4: Persist Artifact into FileArtifactStore
    // =========================================================================
    const artifactPath = await artifactStore.save(reqArtifact);
    expect(fs.existsSync(artifactPath)).toBe(true);

    const loadedArtifact = await artifactStore.load<JiraRequirementArtifact>(
      reqArtifact.metadata.artifactId
    );
    expect(loadedArtifact).toBeDefined();
    expect(loadedArtifact?.payload.issueKey).toBe('APP-3');

    // =========================================================================
    // STEP 5: Live Write-Back: Post Execution Evidence Comment to APP-3 in Jira
    // =========================================================================
    const commentMessage = `🤖 Agentic QE Platform [${runContext.runId}]: Live requirement ingestion proof verified successfully against story APP-3.`;
    const commentRes = await jiraConnector.postComment('APP-3', commentMessage);

    expect(commentRes.commentId).toBeDefined();
    expect(commentRes.commentId.length).toBeGreaterThan(0);
  });
});
