import { JiraRequirementArtifact } from '../artifacts/schemas/JiraRequirementArtifact';
import { RequirementAnalysisArtifact } from '../artifacts/schemas/RequirementAnalysisArtifact';
import { LLMReasoningHandler } from '../llm/LLMReasoningHandler';
import { AgentRunContext } from '../models/AgentRunContext';
import { createPlatformError } from '../policies/PlatformError';
import { AgentRuntime } from '../runtime/AgentRuntime';
import { AgentExecutionResult } from './AgentExecutionResult';
import { BaseAgent } from './BaseAgent';

/**
 * AI Agent responsible for deconstructing raw Jira requirements into structured QE analysis.
 *
 * Implements BaseAgent<JiraRequirementArtifact, RequirementAnalysisArtifact>.
 */
export class RequirementAnalysisAgent
  implements BaseAgent<JiraRequirementArtifact, RequirementAnalysisArtifact>
{
  readonly agentId = 'requirement-analysis-agent';
  private readonly runtime: AgentRuntime;
  private readonly configPath: string;

  constructor(
    runtimeOrLlm?: AgentRuntime | LLMReasoningHandler,
    configPath = 'config/agents/requirement_analysis.yaml'
  ) {
    this.configPath = configPath;
    if (runtimeOrLlm && 'executeRequirementAnalysis' in runtimeOrLlm) {
      this.runtime = runtimeOrLlm as AgentRuntime;
    } else {
      this.runtime = new AgentRuntime(configPath, runtimeOrLlm as LLMReasoningHandler);
    }
  }

  /**
   * Executes AI-driven requirement deconstruction logic bound to context and input JiraRequirementArtifact.
   *
   * @param context Active AgentRunContext
   * @param inputArtifact Raw JiraRequirementArtifact (ART-001) produced by JiraExtractorAgent
   */
  async run(
    context: AgentRunContext,
    inputArtifact?: JiraRequirementArtifact
  ): Promise<AgentExecutionResult<RequirementAnalysisArtifact>> {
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
          'RequirementAnalysisAgent requires a valid inputArtifact (JiraRequirementArtifact)',
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    if (
      !inputArtifact.metadata ||
      inputArtifact.metadata.artifactType !== 'jira-requirement' ||
      !inputArtifact.payload
    ) {
      return {
        status: 'FAILED',
        error: createPlatformError(
          'INVALID_INPUT_ARTIFACT',
          'VALIDATION',
          'Input artifact must be a valid JiraRequirementArtifact (ART-001)',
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
          'CROSS_RUN_ANALYSIS_FORBIDDEN',
          'VALIDATION',
          `Cross-run analysis attempt detected! Context runId (${context.runId}) does not match artifact runId (${inputArtifact.metadata.runId})`,
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    const result = await this.runtime.executeRequirementAnalysis(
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
