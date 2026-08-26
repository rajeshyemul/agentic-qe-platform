import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentRunContext,
  createAgentRunContext,
  createArtifact,
  FileArtifactStore,
  JiraExtractorAgent,
  JiraRequirementArtifact,
  LLMReasoningHandler,
  RequirementAnalysisAgent,
  RequirementAnalysisArtifact,
  RequirementUnderstanding,
} from '../../../src/qe-platform';

test.describe('2-Agent Pipeline Chain Integration Test (JiraExtractor -> RequirementAnalysis)', () => {
  let testDir: string;
  let artifactStore: FileArtifactStore;

  test.beforeEach(() => {
    const uniqueId = Math.random().toString(36).substring(2, 9);
    testDir = path.join(process.cwd(), `temp-pipeline-chain-${uniqueId}`);
    artifactStore = new FileArtifactStore(testDir);
  });

  test.afterEach(async () => {
    try {
      await fs.promises.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore directory removal errors
    }
  });

  test('should execute complete 2-agent chain: JiraExtractor -> JiraRequirementArtifact -> RequirementAnalysisAgent -> RequirementAnalysisArtifact with parent lineage', async () => {
    // =========================================================================
    // STEP 1: Establish Execution Identity & Run Context
    // =========================================================================
    const runContext: AgentRunContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'pipeline-chain-test',
      environment: 'qa',
      repository: 'ts-pw-e2e-agentic-platform',
      branch: 'main',
    });

    expect(runContext.runId).toMatch(/^RUN-\d{8}-\d{6}-[a-z0-9]{6}$/);

    // =========================================================================
    // STEP 2: Agent 1 - Execute Jira Requirement Ingestion (Mocked Connector)
    // =========================================================================
    const mockJiraArtifact: JiraRequirementArtifact = createArtifact({
      context: runContext,
      artifactType: 'jira-requirement',
      payload: {
        issueKey: 'APP-3',
        summary: 'Admin Room Creation',
        description: 'As an admin user, I want to create new hotel rooms.',
        acceptanceCriteria: [
          'AC1: Room name is mandatory and unique',
          'AC2: Room price must be a positive integer',
        ],
        priority: 'High',
        labels: ['admin', 'rooms', 'smoke'],
      },
    });

    // Save Agent 1 output artifact to FileArtifactStore
    const savedJiraArtifactPath = await artifactStore.save(mockJiraArtifact);
    expect(fs.existsSync(savedJiraArtifactPath)).toBe(true);

    // Retrieve Agent 1 output artifact back from store
    const retrievedJiraArtifact = await artifactStore.load<JiraRequirementArtifact>(
      mockJiraArtifact.metadata.artifactId
    );
    expect(retrievedJiraArtifact).toBeDefined();
    expect(retrievedJiraArtifact!.metadata.artifactId).toBe(mockJiraArtifact.metadata.artifactId);
    expect(retrievedJiraArtifact!.payload.issueKey).toBe('APP-3');

    // =========================================================================
    // STEP 3: Agent 2 - Execute RequirementAnalysisAgent consuming Agent 1 Output
    // =========================================================================
    const mockUnderstanding: RequirementUnderstanding = {
      businessObjective: 'Provide an admin interface for adding hotel rooms to the catalog.',
      primaryActor: 'Administrator',
      coreRules: ['Room name is mandatory and unique', 'Room price must be a positive integer'],
      implicitEdgeCases: ['Special characters in room name', 'Zero or negative price submission'],
      ambiguitiesOrRisks: ['No spec for maximum room capacity'],
      suggestedTestDimensions: ['Validation', 'Persistence', 'UI'],
    };

    const mockLlmHandler: LLMReasoningHandler = {
      generateStructuredOutput: async <T>() => mockUnderstanding as unknown as T,
    };

    const analysisAgent = new RequirementAnalysisAgent(mockLlmHandler);

    // Explicitly pass Agent 1 output artifact to Agent 2
    const analysisResult = await analysisAgent.run(runContext, retrievedJiraArtifact!);

    expect(analysisResult.status).toBe('SUCCESS');
    expect(analysisResult.outputArtifact).toBeDefined();

    const analysisArtifact = analysisResult.outputArtifact!;

    // Save Agent 2 output artifact to FileArtifactStore
    const savedAnalysisPath = await artifactStore.save(analysisArtifact);
    expect(fs.existsSync(savedAnalysisPath)).toBe(true);

    // =========================================================================
    // STEP 4: Prove Lineage & Continuity Across the 2-Agent Chain
    // =========================================================================

    // 1. Verify runId continuity across both artifacts
    expect(mockJiraArtifact.metadata.runId).toBe(runContext.runId);
    expect(analysisArtifact.metadata.runId).toBe(runContext.runId);
    expect(analysisArtifact.metadata.runId).toBe(mockJiraArtifact.metadata.runId);

    // 2. Verify parentArtifactId continuity: Agent 2 output parent === Agent 1 output ID
    expect(analysisArtifact.metadata.parentArtifactId).toBe(mockJiraArtifact.metadata.artifactId);

    // 3. Verify store holds both artifacts for the runId
    const runArtifacts = await artifactStore.listByRunId(runContext.runId);
    expect(runArtifacts.length).toBe(2);

    const types = runArtifacts.map((a) => a.metadata.artifactType);
    expect(types).toContain('jira-requirement');
    expect(types).toContain('requirement-analysis');

    // 4. Reload Agent 2 artifact from disk and verify payload integrity
    const reloadedAnalysisArtifact = await artifactStore.load<RequirementAnalysisArtifact>(
      analysisArtifact.metadata.artifactId
    );
    expect(reloadedAnalysisArtifact).toBeDefined();

    expect(reloadedAnalysisArtifact!.metadata.parentArtifactId).toBe(mockJiraArtifact.metadata.artifactId);
    expect(reloadedAnalysisArtifact!.payload.sourceIssueKey).toBe('APP-3');
    expect(reloadedAnalysisArtifact!.payload.understanding.primaryActor).toBe('Administrator');
  });

  test('should fail cleanly when Agent 2 receives an unpersisted or undefined artifact', async () => {
    const runContext = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: 'APP-3',
      agentId: 'error-chain-test',
      environment: 'qa',
    });

    const analysisAgent = new RequirementAnalysisAgent();
    const result = await analysisAgent.run(runContext, undefined);

    expect(result.status).toBe('FAILED');
    expect(result.error).toBeDefined();
    expect(result.error!.kind).toBe('VALIDATION');
    expect(result.error!.code).toBe('MISSING_INPUT');
  });
});
