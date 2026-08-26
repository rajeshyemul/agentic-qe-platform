import { ExecutionArtifact } from '../artifacts/schemas/ExecutionArtifact';
import { FailureDiagnosisArtifact } from '../artifacts/schemas/FailureDiagnosisArtifact';
import { LLMReasoningHandler } from '../llm/LLMReasoningHandler';
import { AgentRunContext } from '../models/AgentRunContext';
import { createPlatformError } from '../policies/PlatformError';
import { AgentRuntime } from '../runtime/AgentRuntime';
import { AgentExecutionResult } from './AgentExecutionResult';
import { BaseAgent } from './BaseAgent';

/**
 * Intelligent AI Healer Agent responsible for diagnosing test execution failures from an ExecutionArtifact (ART-006)
 * and producing an immutable FailureDiagnosisArtifact (ART-007).
 *
 * Implements BaseAgent<ExecutionArtifact, FailureDiagnosisArtifact>.
 * Diagnosis First: Output is structured reasoning and remediation proposals. Zero autonomous code mutations.
 */
export class HealerAgent
  implements BaseAgent<ExecutionArtifact, FailureDiagnosisArtifact>
{
  readonly agentId = 'healer-agent';
  private readonly runtime: AgentRuntime;

  constructor(
    runtimeOrLlm?: AgentRuntime | LLMReasoningHandler,
    configPath = 'config/agents/healer.yaml'
  ) {
    if (runtimeOrLlm && 'executeFailureDiagnosis' in runtimeOrLlm) {
      this.runtime = runtimeOrLlm as AgentRuntime;
    } else {
      this.runtime = new AgentRuntime(configPath, runtimeOrLlm as LLMReasoningHandler);
    }
  }

  /**
   * Executes AI-driven root cause failure diagnosis using input ExecutionArtifact (ART-006).
   *
   * @param context Execution run context
   * @param inputArtifact Input ExecutionArtifact (ART-006) produced by TestExecutionAgent
   */
  async run(
    context: AgentRunContext,
    inputArtifact?: ExecutionArtifact
  ): Promise<AgentExecutionResult<FailureDiagnosisArtifact>> {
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
          'HealerAgent requires a valid inputArtifact (ExecutionArtifact)',
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    if (
      !inputArtifact.metadata ||
      inputArtifact.metadata.artifactType !== 'execution' ||
      !inputArtifact.payload
    ) {
      return {
        status: 'FAILED',
        error: createPlatformError(
          'INVALID_INPUT_ARTIFACT',
          'VALIDATION',
          'Input artifact must be a valid ExecutionArtifact (ART-006)',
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
          'CROSS_RUN_DIAGNOSIS_FORBIDDEN',
          'VALIDATION',
          `Cross-run diagnosis attempt detected! Context runId (${context.runId}) does not match artifact runId (${inputArtifact.metadata.runId})`,
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    if (inputArtifact.payload.executionCategory === 'PASSED') {
      return {
        status: 'FAILED',
        error: createPlatformError(
          'NO_FAILURE_TO_DIAGNOSE',
          'VALIDATION',
          'ExecutionArtifact category is PASSED; zero test failures exist to diagnose',
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    const result = await this.runtime.executeFailureDiagnosis(context, inputArtifact);
    return {
      ...result,
      executedAt: new Date().toISOString(),
    };
  }
}

