import * as path from 'path';
import { AgentExecutionResult } from '../agents/AgentExecutionResult';
import { ApprovalArtifact } from '../artifacts/schemas/ApprovalArtifact';
import { CodeGenerationArtifact, CodeGenerationPayload, createCodeGenerationArtifact } from '../artifacts/schemas/CodeGenerationArtifact';
import { createExecutionArtifact, ExecutionArtifact, ExecutionResultPayload } from '../artifacts/schemas/ExecutionArtifact';
import { createFailureDiagnosisArtifact, FailureDiagnosisArtifact, FailureDiagnosisPayload } from '../artifacts/schemas/FailureDiagnosisArtifact';
import { createJiraRequirementArtifact, JiraRequirementArtifact } from '../artifacts/schemas/JiraRequirementArtifact';
import { createRequirementAnalysisArtifact, RequirementAnalysisArtifact, RequirementUnderstanding } from '../artifacts/schemas/RequirementAnalysisArtifact';
import { createTestPlanArtifact, TestPlanArtifact, TestPlanPayload } from '../artifacts/schemas/TestPlanArtifact';
import { AgentConfigLoader } from '../config/AgentConfigLoader';
import { LLMReasoningHandler } from '../llm/LLMReasoningHandler';
import { MockLLMReasoningHandler } from '../llm/MockLLMReasoningHandler';
import { OpenAIReasoningHandler } from '../llm/OpenAIReasoningHandler';
import { AgentRunContext } from '../models/AgentRunContext';
import { createPlatformError, PlatformError } from '../policies/PlatformError';
import { FrameworkInspectorTool } from '../tools/FrameworkInspectorTool';
import { JiraMcpTool } from '../tools/JiraMcpTool';
import { PlaywrightMCPTool } from '../tools/PlaywrightMCPTool';
import { PlaywrightRunnerTool } from '../tools/PlaywrightRunnerTool';
import { CodeProposalMaterializer } from '../workspace/CodeProposalMaterializer';
import { ToolCallingEngine } from './ToolCallingEngine';

export class AgentRuntime {
  private readonly configPath: string;
  private readonly llmHandler: LLMReasoningHandler;
  private readonly jiraTool: JiraMcpTool;
  private readonly playwrightTool: PlaywrightMCPTool;
  private readonly frameworkInspectorTool: FrameworkInspectorTool;
  private readonly playwrightRunnerTool: PlaywrightRunnerTool;
  private readonly materializer: CodeProposalMaterializer;
  private readonly toolCallingEngine: ToolCallingEngine;

  constructor(
    configPath = 'config/agents/jira_extractor.yaml',
    llmHandler?: LLMReasoningHandler,
    jiraTool?: JiraMcpTool,
    playwrightTool?: PlaywrightMCPTool,
    frameworkInspectorTool?: FrameworkInspectorTool,
    playwrightRunnerTool?: PlaywrightRunnerTool
  ) {
    this.configPath = configPath;
    this.jiraTool = jiraTool || new JiraMcpTool();
    this.playwrightTool = playwrightTool || new PlaywrightMCPTool();
    this.frameworkInspectorTool = frameworkInspectorTool || new FrameworkInspectorTool();
    this.playwrightRunnerTool = playwrightRunnerTool || new PlaywrightRunnerTool();
    this.materializer = new CodeProposalMaterializer();
    this.toolCallingEngine = new ToolCallingEngine();

    if (llmHandler) {
      this.llmHandler = llmHandler;
    } else if (process.env.OPENAI_API_KEY) {
      this.llmHandler = new OpenAIReasoningHandler();
    } else {
      this.llmHandler = new MockLLMReasoningHandler();
    }

    this.registerCapabilities();
  }

  private registerCapabilities(): void {
    // Register Jira capability
    this.toolCallingEngine.registerTool('jira_get_issue', async (args) => {
      const issueKey = (args.issueKey as string) || 'APP-3';
      return this.jiraTool.execute({} as AgentRunContext, issueKey);
    });

    // Register Playwright browser capabilities
    this.toolCallingEngine.registerTool('playwright_navigate', async (args) => {
      return this.playwrightTool.navigate(args.url as string);
    });
    this.toolCallingEngine.registerTool('playwright_snapshot', async () => {
      return this.playwrightTool.snapshot();
    });
    this.toolCallingEngine.registerTool('playwright_query', async (args) => {
      return this.playwrightTool.query(args.selector as string);
    });
    this.toolCallingEngine.registerTool('playwright_click', async (args) => {
      return this.playwrightTool.click(args.selector as string);
    });
    this.toolCallingEngine.registerTool('playwright_fill', async (args) => {
      return this.playwrightTool.fill(args.selector as string, args.value as string);
    });

    // Register Framework Inspector capabilities (read-only)
    this.toolCallingEngine.registerTool('framework_inspect_pages', async () => {
      return (await this.frameworkInspectorTool.inspectFramework()).pageObjects;
    });
    this.toolCallingEngine.registerTool('framework_inspect_locators', async () => {
      return (await this.frameworkInspectorTool.inspectFramework()).locators;
    });
    this.toolCallingEngine.registerTool('framework_inspect_fixtures', async () => {
      return (await this.frameworkInspectorTool.inspectFramework()).fixtures;
    });

    // Register Playwright runner capability
    this.toolCallingEngine.registerTool('playwright_runner', async (args) => {
      return this.playwrightRunnerTool.execute({
        workingDirectory: (args.workingDirectory as string) || process.cwd(),
        targetIssueKey: args.targetIssueKey as string,
        sourceCodeHash: args.sourceCodeHash as string,
      });
    });
  }

  public async executeJiraExtractor(
    context: AgentRunContext
  ): Promise<AgentExecutionResult<JiraRequirementArtifact>> {
    const startTime = Date.now();

    try {
      const targetIssue = context.targetIssue || 'APP-3';

      const requirementData = (await this.jiraTool.execute(context, targetIssue)) as {
        issueKey: string;
        summary: string;
        description: string;
        acceptanceCriteria: string[];
      };

      const artifact = createJiraRequirementArtifact(context, {
        issueKey: requirementData.issueKey,
        summary: requirementData.summary,
        description: requirementData.description,
        acceptanceCriteria: requirementData.acceptanceCriteria,
        priority: 'High',
        labels: ['admin'],
      });

      return {
        status: 'SUCCESS',
        outputArtifact: artifact,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      const platformErr = (err as PlatformError).kind
        ? (err as PlatformError)
        : createPlatformError(
            'AGENT_RUNTIME_FAILED',
            'AGENT',
            `AgentRuntime Jira extraction failed: ${err instanceof Error ? err.message : String(err)}`,
            { retryable: false, cause: String(err) }
          );

      return {
        status: 'FAILED',
        error: platformErr,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }
  }

  public async executeRequirementAnalysis(
    context: AgentRunContext,
    inputArtifact?: JiraRequirementArtifact,
    configPathOverride?: string
  ): Promise<AgentExecutionResult<RequirementAnalysisArtifact>> {
    const startTime = Date.now();

    try {
      if (!inputArtifact) {
        throw createPlatformError(
          'MISSING_INPUT',
          'VALIDATION',
          'RequirementAnalysisAgent requires a valid inputArtifact (JiraRequirementArtifact)',
          { retryable: false }
        );
      }

      if (!inputArtifact.payload || !inputArtifact.payload.issueKey || !inputArtifact.payload.summary) {
        throw createPlatformError(
          'INVALID_INPUT_ARTIFACT',
          'VALIDATION',
          'Input JiraRequirementArtifact has missing or invalid payload structure',
          { retryable: false }
        );
      }

      const targetConfigPath = configPathOverride || 'config/agents/requirement_analysis.yaml';
      const config = AgentConfigLoader.loadFromFile(targetConfigPath);

      const understanding = await this.toolCallingEngine.generateWithTools<RequirementUnderstanding>(
        config.instructions,
        inputArtifact.payload,
        config.tools || [],
        this.llmHandler
      );

      if (!understanding || !understanding.businessObjective || !understanding.primaryActor) {
        throw createPlatformError(
          'INVALID_LLM_OUTPUT',
          'VALIDATION',
          'LLM reasoning returned incomplete RequirementUnderstanding object',
          { retryable: false }
        );
      }

      const parentArtifactId = inputArtifact.metadata.artifactId;
      const artifact = createRequirementAnalysisArtifact(
        context,
        {
          sourceIssueKey: inputArtifact.payload.issueKey,
          understanding,
        },
        parentArtifactId
      );

      return {
        status: 'SUCCESS',
        outputArtifact: artifact,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      const platformErr = (err as PlatformError).kind
        ? (err as PlatformError)
        : createPlatformError(
            'AGENT_RUNTIME_FAILED',
            'AGENT',
            `AgentRuntime requirement analysis execution failed: ${err instanceof Error ? err.message : String(err)}`,
            { retryable: false, cause: String(err) }
          );

      return {
        status: 'FAILED',
        error: platformErr,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }
  }

  public async executePlanner(
    context: AgentRunContext,
    inputArtifact?: RequirementAnalysisArtifact,
    configPathOverride?: string
  ): Promise<AgentExecutionResult<TestPlanArtifact>> {
    const startTime = Date.now();

    try {
      if (!inputArtifact) {
        throw createPlatformError(
          'MISSING_INPUT',
          'VALIDATION',
          'PlannerAgent requires a valid inputArtifact (RequirementAnalysisArtifact)',
          { retryable: false }
        );
      }

      if (!inputArtifact.payload || !inputArtifact.payload.sourceIssueKey || !inputArtifact.payload.understanding) {
        throw createPlatformError(
          'INVALID_INPUT_ARTIFACT',
          'VALIDATION',
          'Input RequirementAnalysisArtifact has missing or invalid payload structure',
          { retryable: false }
        );
      }

      const targetConfigPath = configPathOverride || 'config/agents/planner.yaml';
      const config = AgentConfigLoader.loadFromFile(targetConfigPath);

      const testPlanPayload = await this.toolCallingEngine.generateWithTools<TestPlanPayload>(
        config.instructions,
        inputArtifact.payload,
        config.tools || [],
        this.llmHandler,
        this.playwrightTool.getToolDefinitions()
      );

      if (!testPlanPayload || !testPlanPayload.issueKey || !Array.isArray(testPlanPayload.scenarios)) {
        throw createPlatformError(
          'INVALID_LLM_OUTPUT',
          'VALIDATION',
          'LLM reasoning returned incomplete TestPlanPayload object',
          { retryable: false }
        );
      }

      for (const scenario of testPlanPayload.scenarios) {
        if (!scenario.approval) {
          scenario.approval = 'PENDING';
        }
        if (!scenario.evidence) {
          scenario.evidence = [];
        }

        if (scenario.classification === 'VERIFIED') {
          const hasBehavioralEvidence = scenario.evidence.some(
            (ev) =>
              ev.strength === 'INTERACTION' ||
              ev.strength === 'STATE_CHANGE' ||
              ev.type === 'VALIDATION_MESSAGE' ||
              ev.type === 'INTERACTION_RESULT' ||
              ev.type === 'STATE_CHANGE'
          );

          if (!hasBehavioralEvidence) {
            scenario.classification = 'ASSUMPTION_REQUIRES_REVIEW';
            scenario.rationale = `Downgraded to ASSUMPTION_REQUIRES_REVIEW: Scenario relies strictly on DOM element presence without observed behavioral interaction or state change evidence. ${scenario.rationale || ''}`.trim();
          }
        }
      }

      const parentArtifactId = inputArtifact.metadata.artifactId;
      const artifact = createTestPlanArtifact(context, testPlanPayload, parentArtifactId);

      return {
        status: 'SUCCESS',
        outputArtifact: artifact,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      const platformErr = (err as PlatformError).kind
        ? (err as PlatformError)
        : createPlatformError(
            'AGENT_RUNTIME_FAILED',
            'AGENT',
            `AgentRuntime planner execution failed: ${err instanceof Error ? err.message : String(err)}`,
            { retryable: false, cause: String(err) }
          );

      return {
        status: 'FAILED',
        error: platformErr,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }
  }

  public async executeTestGenerator(
    context: AgentRunContext,
    inputArtifact?: ApprovalArtifact,
    configPathOverride?: string
  ): Promise<AgentExecutionResult<CodeGenerationArtifact>> {
    const startTime = Date.now();

    try {
      if (!inputArtifact) {
        throw createPlatformError(
          'MISSING_INPUT',
          'VALIDATION',
          'TestGeneratorAgent requires a valid inputArtifact (ApprovalArtifact)',
          { retryable: false }
        );
      }

      if (!inputArtifact.metadata || inputArtifact.metadata.artifactType !== 'approval' || !inputArtifact.payload) {
        throw createPlatformError(
          'INVALID_INPUT_ARTIFACT',
          'VALIDATION',
          'Input artifact must be a valid ApprovalArtifact',
          { retryable: false }
        );
      }

      const { decision, approvedScenarioIds } = inputArtifact.payload;
      if (decision === 'REJECTED' || !approvedScenarioIds || approvedScenarioIds.length === 0) {
        throw createPlatformError(
          'UNAUTHORIZED_CODE_GENERATION_FORBIDDEN',
          'VALIDATION',
          `Code generation is forbidden for REJECTED decision or empty approvedScenarioIds. Decision: "${decision}"`,
          { retryable: false }
        );
      }

      const targetConfigPath = configPathOverride || 'config/agents/test_generator.yaml';
      const config = AgentConfigLoader.loadFromFile(targetConfigPath);
      const frameworkContext = await this.frameworkInspectorTool.inspectFramework();

      const codeGenPayload = await this.toolCallingEngine.generateWithTools<CodeGenerationPayload>(
        config.instructions,
        {
          approvalPayload: inputArtifact.payload,
          frameworkContext,
        },
        config.tools || [],
        this.llmHandler,
        this.frameworkInspectorTool.getToolDefinitions()
      );

      if (!codeGenPayload || !Array.isArray(codeGenPayload.proposedChanges)) {
        throw createPlatformError(
          'INVALID_LLM_OUTPUT',
          'VALIDATION',
          'LLM reasoning returned incomplete CodeGenerationPayload object',
          { retryable: false }
        );
      }

      if (!codeGenPayload.issueKey) {
        codeGenPayload.issueKey = context.targetIssue || 'APP-3';
      }

      const approvedSet = new Set(approvedScenarioIds);

      // 1. Validate authorizedScenarioIds list
      if (Array.isArray(codeGenPayload.authorizedScenarioIds) && codeGenPayload.authorizedScenarioIds.length > 0) {
        for (const id of codeGenPayload.authorizedScenarioIds) {
          if (!approvedSet.has(id)) {
            throw createPlatformError(
              'GENERATED_SCENARIO_NOT_AUTHORIZED',
              'VALIDATION',
              `Generated code payload includes scenario ID "${id}" which is not authorized by ApprovalArtifact`,
              { retryable: false }
            );
          }
        }
      } else {
        codeGenPayload.authorizedScenarioIds = approvedScenarioIds;
      }

      // 2. Direct Code Inspection: Extract scenario IDs from generated TypeScript code content
      for (const change of codeGenPayload.proposedChanges) {
        if (change.content) {
          const scenarioMatches = change.content.match(/\bSC-[A-Z0-9]+-[0-9]+-[0-9]+\b/g);
          if (scenarioMatches) {
            for (const matchedId of scenarioMatches) {
              if (!approvedSet.has(matchedId)) {
                throw createPlatformError(
                  'GENERATED_SCENARIO_NOT_AUTHORIZED',
                  'VALIDATION',
                  `Generated code content in "${change.filePath}" contains scenario ID "${matchedId}" which is not authorized by ApprovalArtifact`,
                  { retryable: false }
                );
              }
            }
          }
        }
      }

      const projectRoot = process.cwd();
      for (const change of codeGenPayload.proposedChanges) {
        if (!change.filePath || change.filePath.trim() === '') {
          throw createPlatformError(
            'INVALID_PROPOSED_CHANGE',
            'VALIDATION',
            'Proposed file change contains empty filePath',
            { retryable: false }
          );
        }

        const resolvedPath = path.isAbsolute(change.filePath)
          ? change.filePath
          : path.resolve(projectRoot, change.filePath);

        if (!resolvedPath.startsWith(projectRoot) || change.filePath.includes('..')) {
          throw createPlatformError(
            'PATH_ESCAPE_FORBIDDEN',
            'VALIDATION',
            `Proposed file path "${change.filePath}" escapes allowed repository workspace boundary`,
            { retryable: false }
          );
        }
      }

      codeGenPayload.validationPassed = true;

      const parentArtifactId = inputArtifact.metadata.artifactId;
      const artifact = createCodeGenerationArtifact(context, codeGenPayload, parentArtifactId);

      return {
        status: 'SUCCESS',
        outputArtifact: artifact,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      const platformErr = (err as PlatformError).kind
        ? (err as PlatformError)
        : createPlatformError(
            'AGENT_RUNTIME_FAILED',
            'AGENT',
            `AgentRuntime test generator execution failed: ${err instanceof Error ? err.message : String(err)}`,
            { retryable: false, cause: String(err) }
          );

      return {
        status: 'FAILED',
        error: platformErr,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }
  }

  public async executeTestExecution(
    context: AgentRunContext,
    inputArtifact?: CodeGenerationArtifact,
    configPathOverride?: string
  ): Promise<AgentExecutionResult<ExecutionArtifact>> {
    const startTime = Date.now();

    try {
      if (!inputArtifact) {
        throw createPlatformError(
          'MISSING_INPUT',
          'VALIDATION',
          'TestExecutionAgent requires a valid inputArtifact (CodeGenerationArtifact)',
          { retryable: false }
        );
      }

      if (!inputArtifact.metadata || inputArtifact.metadata.artifactType !== 'code-generation' || !inputArtifact.payload) {
        throw createPlatformError(
          'INVALID_INPUT_ARTIFACT',
          'VALIDATION',
          'Input artifact must be a valid CodeGenerationArtifact (ART-005)',
          { retryable: false }
        );
      }

      const targetConfigPath = configPathOverride || 'config/agents/test_execution.yaml';
      const config = AgentConfigLoader.loadFromFile(targetConfigPath);

      // 1. Materialize proposed code into isolated workspace (.runs/<runId>/execution/)
      const materialization = await this.materializer.materialize(
        context.runId,
        inputArtifact.payload.proposedChanges
      );

      // 2. Execute Playwright runner deterministically inside isolated workspace
      const specFiles = inputArtifact.payload.proposedChanges
        .map((c) => c.filePath)
        .filter((f) => f.endsWith('.spec.ts') || f.endsWith('.test.ts'));

      const executionPayload: ExecutionResultPayload = await this.playwrightRunnerTool.execute({
        workingDirectory: materialization.materializedDir,
        targetIssueKey: inputArtifact.payload.issueKey || context.targetIssue || 'APP-3',
        sourceCodeHash: materialization.sourceCodeHash,
        generatedFiles: materialization.materializedFiles,
        specFiles: specFiles.length > 0 ? specFiles : ['tests/admin/create-room.spec.ts'],
      });

      // 3. Construct and return ExecutionArtifact preserving parent artifact lineage (ART-005)
      const parentArtifactId = inputArtifact.metadata.artifactId;
      const artifact = createExecutionArtifact(context, executionPayload, parentArtifactId);

      return {
        status: 'SUCCESS',
        outputArtifact: artifact,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      const platformErr = (err as PlatformError).kind
        ? (err as PlatformError)
        : createPlatformError(
            'AGENT_RUNTIME_FAILED',
            'AGENT',
            `AgentRuntime test execution failed: ${err instanceof Error ? err.message : String(err)}`,
            { retryable: false, cause: String(err) }
          );

      return {
        status: 'FAILED',
        error: platformErr,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }
  }

  public async executeFailureDiagnosis(
    context: AgentRunContext,
    inputArtifact?: ExecutionArtifact,
    configPathOverride?: string
  ): Promise<AgentExecutionResult<FailureDiagnosisArtifact>> {
    const startTime = Date.now();

    try {
      if (!inputArtifact) {
        throw createPlatformError(
          'MISSING_INPUT',
          'VALIDATION',
          'HealerAgent requires a valid inputArtifact (ExecutionArtifact)',
          { retryable: false }
        );
      }

      if (!inputArtifact.metadata || inputArtifact.metadata.artifactType !== 'execution' || !inputArtifact.payload) {
        throw createPlatformError(
          'INVALID_INPUT_ARTIFACT',
          'VALIDATION',
          'Input artifact must be a valid ExecutionArtifact (ART-006)',
          { retryable: false }
        );
      }

      const targetConfigPath = configPathOverride || 'config/agents/healer.yaml';
      const config = AgentConfigLoader.loadFromFile(targetConfigPath);

      const diagnosisPayload = await this.toolCallingEngine.generateWithTools<FailureDiagnosisPayload>(
        config.instructions,
        inputArtifact.payload,
        config.tools || [],
        this.llmHandler
      );

      if (!diagnosisPayload || !diagnosisPayload.targetIssueKey || !diagnosisPayload.failedScenarioId || !diagnosisPayload.failureCategory) {
        throw createPlatformError(
          'INVALID_LLM_OUTPUT',
          'VALIDATION',
          'LLM reasoning returned incomplete FailureDiagnosisPayload object',
          { retryable: false }
        );
      }

      const parentArtifactId = inputArtifact.metadata.artifactId;
      const artifact = createFailureDiagnosisArtifact(context, diagnosisPayload, parentArtifactId);

      return {
        status: 'SUCCESS',
        outputArtifact: artifact,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      const platformErr = (err as PlatformError).kind
        ? (err as PlatformError)
        : createPlatformError(
            'AGENT_RUNTIME_FAILED',
            'AGENT',
            `AgentRuntime failure diagnosis failed: ${err instanceof Error ? err.message : String(err)}`,
            { retryable: false, cause: String(err) }
          );

      return {
        status: 'FAILED',
        error: platformErr,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }
  }
}
