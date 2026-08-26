import { expect, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import {
  AgentRunContext,
  CodeGenerationArtifact,
  CodeProposalMaterializer,
  createAgentRunContext,
  createArtifact,
  TestExecutionAgent,
} from '../../../src/qe-platform';

test.describe('Test Execution Workspace Isolation Test', () => {
  const runContext: AgentRunContext = createAgentRunContext({
    platformProject: 'SCRUM',
    targetProject: 'APP',
    targetIssue: 'APP-3',
    agentId: 'test-execution-isolation',
  });

  const testFileRelPath = 'tests/isolation-test-spec.spec.ts';
  const repoFilePath = path.join(process.cwd(), testFileRelPath);
  const isolatedDir = path.join(process.cwd(), '.runs', runContext.runId, 'execution');

  test.afterEach(async () => {
    const runDir = path.join(process.cwd(), '.runs', runContext.runId);
    if (fs.existsSync(runDir)) {
      await fs.promises.rm(runDir, { recursive: true, force: true });
    }
  });

  test('should materialize code proposals in isolated workspace without mutating repository working tree', async () => {
    // 1. Ensure file does NOT exist in primary repository working tree
    expect(fs.existsSync(repoFilePath)).toBe(false);

    const materializer = new CodeProposalMaterializer();
    const result = await materializer.materialize(runContext.runId, [
      {
        filePath: testFileRelPath,
        changeType: 'CREATE',
        reason: 'Authorized test creation',
        content: "console.log('Isolated test code');",
      },
    ]);

    // 2. Assert materialization occurred inside .runs/<runId>/execution/
    expect(result.materializedDir).toBe(isolatedDir);
    expect(result.materializedFiles).toContain(testFileRelPath);
    expect(result.sourceCodeHash).toBeDefined();

    const isolatedFile = path.join(isolatedDir, testFileRelPath);
    expect(fs.existsSync(isolatedFile)).toBe(true);

    // 3. Verify Primary Repository Working Tree Remains 100% Untouched
    expect(fs.existsSync(repoFilePath)).toBe(false);
  });

  test('should execute TestExecutionAgent and preserve clean primary repository state', async () => {
    const codeArtifact: CodeGenerationArtifact = createArtifact({
      context: runContext,
      artifactType: 'code-generation',
      parentArtifactId: 'ART-approval-APP-3-222222',
      payload: {
        issueKey: 'APP-3',
        authorizedScenarioIds: ['SC-APP-3-001'],
        generatedPageObjects: [],
        generatedSpecs: ['tests/isolation-agent-spec.spec.ts'],
        proposedChanges: [
          {
            filePath: 'tests/isolation-agent-spec.spec.ts',
            changeType: 'CREATE',
            reason: 'Authorized test creation',
            content: "import { test } from '@playwright/test'; test('dummy', () => {});",
          },
        ],
        validationPassed: true,
        validationErrors: [],
      },
    });

    const agent = new TestExecutionAgent();
    const result = await agent.run(runContext, codeArtifact);

    expect(result.status).toBe('SUCCESS');
    expect(result.outputArtifact).toBeDefined();

    // Verify Primary Repository Root did NOT get mutated
    const repoCheck = path.join(process.cwd(), 'tests/isolation-agent-spec.spec.ts');
    expect(fs.existsSync(repoCheck)).toBe(false);
  });
});

