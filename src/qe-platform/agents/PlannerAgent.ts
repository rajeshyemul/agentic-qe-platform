import { RequirementAnalysisArtifact } from '../artifacts/schemas/RequirementAnalysisArtifact';
import { TestPlanArtifact } from '../artifacts/schemas/TestPlanArtifact';
import { LLMReasoningHandler } from '../llm/LLMReasoningHandler';
import { AgentRunContext } from '../models/AgentRunContext';
import { createPlatformError } from '../policies/PlatformError';
import { AgentRuntime } from '../runtime/AgentRuntime';
import { PlaywrightMCPTool } from '../tools/PlaywrightMCPTool';
import { AgentExecutionResult } from './AgentExecutionResult';
import { BaseAgent } from './BaseAgent';

/**
 * AI Agent responsible for exploring live web application state via Playwright MCP
 * and producing evidence-classified TestPlanArtifacts.
 *
 * Implements BaseAgent<RequirementAnalysisArtifact, TestPlanArtifact>.
 */
export class PlannerAgent
  implements BaseAgent<RequirementAnalysisArtifact, TestPlanArtifact>
{
  readonly agentId = 'planner-agent';
  private readonly runtime: AgentRuntime;
  private readonly configPath: string;

  constructor(
    runtimeOrLlm?: AgentRuntime | LLMReasoningHandler,
    playwrightTool?: PlaywrightMCPTool,
    configPath = 'config/agents/planner.yaml'
  ) {
    this.configPath = configPath;
    if (runtimeOrLlm && 'executePlanner' in runtimeOrLlm) {
      this.runtime = runtimeOrLlm as AgentRuntime;
    } else {
      this.runtime = new AgentRuntime(configPath, runtimeOrLlm as LLMReasoningHandler, undefined, playwrightTool);
    }
  }

  /**
   * Executes live browser exploration and produces an evidence-classified TestPlanArtifact (ART-003).
   *
   * @param context Active AgentRunContext
   * @param inputArtifact RequirementAnalysisArtifact (ART-002) produced by RequirementAnalysisAgent
   */
  async run(
    context: AgentRunContext,
    inputArtifact?: RequirementAnalysisArtifact
  ): Promise<AgentExecutionResult<TestPlanArtifact>> {
    const startTime = Date.now();

    if (!context || !context.runId) {
      return {
        status: 'FAILED',
        error: createPlatformError(
          'INVALID_RUN_CONTEXT',
          'VALIDATION',
          'AgentRunContext must be defined and contain a valid runId',
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    if (!inputArtifact) {
      return {
        status: 'FAILED',
        error: createPlatformError(
          'MISSING_INPUT',
          'VALIDATION',
          'PlannerAgent requires a valid inputArtifact (RequirementAnalysisArtifact)',
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    if (
      !inputArtifact.metadata ||
      inputArtifact.metadata.artifactType !== 'requirement-analysis' ||
      !inputArtifact.payload
    ) {
      return {
        status: 'FAILED',
        error: createPlatformError(
          'INVALID_INPUT_ARTIFACT',
          'VALIDATION',
          'Input artifact must be a valid RequirementAnalysisArtifact (ART-002)',
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    if (inputArtifact.metadata.runId !== context.runId) {
      return {
        status: 'FAILED',
        error: createPlatformError(
          'CROSS_RUN_PLANNING_FORBIDDEN',
          'VALIDATION',
          `Cross-run planning attempt detected! Context runId (${context.runId}) does not match artifact runId (${inputArtifact.metadata.runId})`,
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    const result = await this.runtime.executePlanner(
      context,
      inputArtifact,
      this.configPath
    );
    return {
      ...result,
      executedAt: new Date().toISOString(),
    };
  }
}
