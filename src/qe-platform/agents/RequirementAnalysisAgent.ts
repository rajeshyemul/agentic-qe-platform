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
    llmHandler?: LLMReasoningHandler,
    configPath = 'config/agents/requirement_analysis.yaml'
  ) {
    this.configPath = configPath;
    this.runtime = new AgentRuntime(configPath, llmHandler);
  }

  /**
   * Executes QE requirement analysis on the provided input JiraRequirementArtifact.
   *
   * @param context Execution run context
   * @param inputArtifact Input JiraRequirementArtifact produced by JiraExtractorAgent / JiraConnector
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

