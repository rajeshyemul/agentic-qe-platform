import { CodeGenerationArtifact } from '../artifacts/schemas/CodeGenerationArtifact';
import { ExecutionArtifact } from '../artifacts/schemas/ExecutionArtifact';
import { AgentRunContext } from '../models/AgentRunContext';
import { createPlatformError } from '../policies/PlatformError';
import { AgentRuntime } from '../runtime/AgentRuntime';
import { PlaywrightRunnerTool } from '../tools/PlaywrightRunnerTool';
import { AgentExecutionResult } from './AgentExecutionResult';
import { BaseAgent } from './BaseAgent';

/**
 * AI Agent responsible for executing authorized Playwright automation proposals
 * in an isolated execution workspace and producing an ExecutionArtifact (ART-006).
 *
 * Implements BaseAgent<CodeGenerationArtifact, ExecutionArtifact>.
 * Has ZERO code mutation authority and performs ZERO self-healing or retries.
 */
export class TestExecutionAgent
  implements BaseAgent<CodeGenerationArtifact, ExecutionArtifact>
{
  readonly agentId = 'test-execution-agent';
  private readonly runtime: AgentRuntime;

  constructor(
    runtimeOrRunner?: AgentRuntime | PlaywrightRunnerTool,
    configPath = 'config/agents/test_execution.yaml'
  ) {
    if (runtimeOrRunner && 'executeTestExecution' in runtimeOrRunner) {
      this.runtime = runtimeOrRunner as AgentRuntime;
    } else if (runtimeOrRunner && 'execute' in runtimeOrRunner) {
      this.runtime = new AgentRuntime(
        configPath,
        undefined,
        undefined,
        undefined,
        undefined,
        runtimeOrRunner as PlaywrightRunnerTool
      );
    } else {
      this.runtime = new AgentRuntime(configPath);
    }
  }

  /**
   * Executes authorized code proposal deterministically inside an isolated workspace directory.
   *
   * @param context Execution run context
   * @param inputArtifact Input CodeGenerationArtifact (ART-005) produced by TestGeneratorAgent
   */
  async run(
    context: AgentRunContext,
    inputArtifact?: CodeGenerationArtifact
  ): Promise<AgentExecutionResult<ExecutionArtifact>> {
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
          'MISSING_INPUT_ARTIFACT',
          'VALIDATION',
          'TestExecutionAgent requires a valid inputArtifact (CodeGenerationArtifact)',
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    if (
      !inputArtifact.metadata ||
      inputArtifact.metadata.artifactType !== 'code-generation' ||
      !inputArtifact.payload
    ) {
      return {
        status: 'FAILED',
        error: createPlatformError(
          'INVALID_INPUT_ARTIFACT',
          'VALIDATION',
          'Input artifact must be a valid CodeGenerationArtifact (ART-005)',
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
          'CROSS_RUN_EXECUTION_FORBIDDEN',
          'VALIDATION',
          `Cross-run execution attempt detected! Context runId (${context.runId}) does not match artifact runId (${inputArtifact.metadata.runId})`,
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    const result = await this.runtime.executeTestExecution(context, inputArtifact);
    return {
      ...result,
      executedAt: new Date().toISOString(),
    };
  }
}

