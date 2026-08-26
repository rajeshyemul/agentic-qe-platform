import { HealerAgent } from '../agents/HealerAgent';
import { JiraExtractorAgent } from '../agents/JiraExtractorAgent';
import { PlannerAgent } from '../agents/PlannerAgent';
import { RequirementAnalysisAgent } from '../agents/RequirementAnalysisAgent';
import { TestExecutionAgent } from '../agents/TestExecutionAgent';
import { TestGeneratorAgent } from '../agents/TestGeneratorAgent';
import { ApprovalArtifact } from '../artifacts/schemas/ApprovalArtifact';
import { CodeGenerationArtifact } from '../artifacts/schemas/CodeGenerationArtifact';
import { ExecutionArtifact } from '../artifacts/schemas/ExecutionArtifact';
import { FailureDiagnosisArtifact } from '../artifacts/schemas/FailureDiagnosisArtifact';
import { JiraRequirementArtifact } from '../artifacts/schemas/JiraRequirementArtifact';
import { RequirementAnalysisArtifact } from '../artifacts/schemas/RequirementAnalysisArtifact';
import { TestPlanArtifact } from '../artifacts/schemas/TestPlanArtifact';
import { FileArtifactStore } from '../artifacts/FileArtifactStore';
import { ApprovalGateManager, HumanApprovalInput } from '../governance/ApprovalGateManager';
import { createAgentRunContext } from '../models/AgentRunContext';
import { createPlatformError } from '../policies/PlatformError';
import { AgentRuntime } from '../runtime/AgentRuntime';
import { PipelineRunState, PipelineStage, RunLifecycleStatus, validateStateTransition } from './RunState';
import { FileRunStateStore, RunStateStore } from './RunStateStore';

export interface OrchestratorOptions {
  artifactStore?: FileArtifactStore;
  stateStore?: RunStateStore;
  runtime?: AgentRuntime;
  jiraExtractorAgent?: JiraExtractorAgent;
  requirementAnalysisAgent?: RequirementAnalysisAgent;
  plannerAgent?: PlannerAgent;
  approvalGateManager?: ApprovalGateManager;
  testGeneratorAgent?: TestGeneratorAgent;
  testExecutionAgent?: TestExecutionAgent;
  healerAgent?: HealerAgent;
}

/**
 * QE Platform Orchestrator — Deterministic Workflow Engine and Lifecycle Manager.
 * Coordinates all 7 pipeline stages (Jira -> ReqAnalysis -> TestPlan -> Approval -> CodeGen -> Execution -> Healer)
 * with explicit state transitions, state persistence, exact artifact resolution, and human pause/resume semantics.
 */
export class QEPlatformOrchestrator {
  private readonly artifactStore: FileArtifactStore;
  private readonly stateStore: RunStateStore;
  private readonly jiraExtractorAgent: JiraExtractorAgent;
  private readonly requirementAnalysisAgent: RequirementAnalysisAgent;
  private readonly plannerAgent: PlannerAgent;
  private readonly approvalGateManager: ApprovalGateManager;
  private readonly testGeneratorAgent: TestGeneratorAgent;
  private readonly testExecutionAgent: TestExecutionAgent;
  private readonly healerAgent: HealerAgent;

  constructor(options: OrchestratorOptions = {}) {
    const runtime = options.runtime || new AgentRuntime();
    this.artifactStore = options.artifactStore || new FileArtifactStore();
    this.stateStore = options.stateStore || new FileRunStateStore();

    this.jiraExtractorAgent = options.jiraExtractorAgent || new JiraExtractorAgent();
    this.requirementAnalysisAgent = options.requirementAnalysisAgent || new RequirementAnalysisAgent(runtime);
    this.plannerAgent = options.plannerAgent || new PlannerAgent(runtime);
    this.approvalGateManager = options.approvalGateManager || new ApprovalGateManager();
    this.testGeneratorAgent = options.testGeneratorAgent || new TestGeneratorAgent(runtime);
    this.testExecutionAgent = options.testExecutionAgent || new TestExecutionAgent(runtime);
    this.healerAgent = options.healerAgent || new HealerAgent(runtime);
  }

  /**
   * Starts pipeline execution for a target issue, running Stages 1-3 (Ingestion -> Analysis -> Planning)
   * and pausing at Stage 4 with status AWAITING_HUMAN_APPROVAL.
   */
  public async startPipeline(targetIssueKey: string, customRunId?: string): Promise<PipelineRunState> {
    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: targetIssueKey,
      agentId: 'qe-orchestrator',
      customRunId,
    });

    const now = new Date().toISOString();
    const state: PipelineRunState = {
      runId: context.runId,
      targetIssueKey,
      status: 'INITIALIZED',
      currentStage: 'INGESTION',
      startedAt: now,
      artifacts: {},
      stages: {
        INGESTION: { stageName: 'INGESTION', status: 'PENDING', startedAt: now },
        REQUIREMENT_ANALYSIS: { stageName: 'REQUIREMENT_ANALYSIS', status: 'PENDING', startedAt: now },
        PLANNING: { stageName: 'PLANNING', status: 'PENDING', startedAt: now },
        HUMAN_APPROVAL: { stageName: 'HUMAN_APPROVAL', status: 'PENDING', startedAt: now },
        CODE_GENERATION: { stageName: 'CODE_GENERATION', status: 'PENDING', startedAt: now },
        TEST_EXECUTION: { stageName: 'TEST_EXECUTION', status: 'PENDING', startedAt: now },
        FAILURE_DIAGNOSIS: { stageName: 'FAILURE_DIAGNOSIS', status: 'PENDING', startedAt: now },
      },
    };

    await this.stateStore.save(state);

    try {
      // -----------------------------------------------------------------------
      // STAGE 1: INGESTION (JiraExtractorAgent -> ART-001)
      // -----------------------------------------------------------------------
      this.updateStateStatus(state, 'PLANNING_IN_PROGRESS', 'INGESTION');
      state.stages.INGESTION.status = 'RUNNING';
      await this.stateStore.save(state);

      const jiraResult = await this.jiraExtractorAgent.run(context);
      if (jiraResult.status !== 'SUCCESS' || !jiraResult.outputArtifact) {
        throw jiraResult.error || createPlatformError('STAGE_FAILED', 'AGENT', 'Stage 1 Jira extraction failed');
      }

      const art001 = jiraResult.outputArtifact as JiraRequirementArtifact;
      await this.artifactStore.save(art001);
      state.artifacts.jiraRequirement = art001.metadata.artifactId;
      state.stages.INGESTION.status = 'COMPLETED';
      state.stages.INGESTION.artifactId = art001.metadata.artifactId;
      state.stages.INGESTION.completedAt = new Date().toISOString();
      await this.stateStore.save(state);

      // -----------------------------------------------------------------------
      // STAGE 2: REQUIREMENT ANALYSIS (RequirementAnalysisAgent -> ART-002)
      // -----------------------------------------------------------------------
      state.currentStage = 'REQUIREMENT_ANALYSIS';
      state.stages.REQUIREMENT_ANALYSIS.status = 'RUNNING';
      await this.stateStore.save(state);

      const analysisResult = await this.requirementAnalysisAgent.run(context, art001);
      if (analysisResult.status !== 'SUCCESS' || !analysisResult.outputArtifact) {
        throw analysisResult.error || createPlatformError('STAGE_FAILED', 'AGENT', 'Stage 2 Requirement Analysis failed');
      }

      const art002 = analysisResult.outputArtifact as RequirementAnalysisArtifact;
      await this.artifactStore.save(art002);
      state.artifacts.requirementAnalysis = art002.metadata.artifactId;
      state.stages.REQUIREMENT_ANALYSIS.status = 'COMPLETED';
      state.stages.REQUIREMENT_ANALYSIS.artifactId = art002.metadata.artifactId;
      state.stages.REQUIREMENT_ANALYSIS.completedAt = new Date().toISOString();
      await this.stateStore.save(state);

      // -----------------------------------------------------------------------
      // STAGE 3: PLANNING (PlannerAgent -> ART-003)
      // -----------------------------------------------------------------------
      state.currentStage = 'PLANNING';
      state.stages.PLANNING.status = 'RUNNING';
      await this.stateStore.save(state);

      const plannerResult = await this.plannerAgent.run(context, art002);
      if (plannerResult.status !== 'SUCCESS' || !plannerResult.outputArtifact) {
        throw plannerResult.error || createPlatformError('STAGE_FAILED', 'AGENT', 'Stage 3 Test Planning failed');
      }

      const art003 = plannerResult.outputArtifact as TestPlanArtifact;
      await this.artifactStore.save(art003);
      state.artifacts.testPlan = art003.metadata.artifactId;
      state.stages.PLANNING.status = 'COMPLETED';
      state.stages.PLANNING.artifactId = art003.metadata.artifactId;
      state.stages.PLANNING.completedAt = new Date().toISOString();

      // PAUSE AT STAGE 4 (HUMAN_APPROVAL)
      this.updateStateStatus(state, 'AWAITING_HUMAN_APPROVAL', 'HUMAN_APPROVAL');
      state.stages.HUMAN_APPROVAL.status = 'RUNNING';
      await this.stateStore.save(state);

      return state;
    } catch (err: unknown) {
      if (state.stages && state.stages[state.currentStage] && state.stages[state.currentStage].status !== 'COMPLETED') {
        state.stages[state.currentStage].status = 'FAILED';
        state.stages[state.currentStage].error = err instanceof Error ? err.message : String(err);
      }
      state.status = 'COMPLETED_FAILURE';
      state.completedAt = new Date().toISOString();
      await this.stateStore.save(state);
      throw err;
    }
  }

  /**
   * Resumes pipeline execution upon receiving human approval input for a run awaiting approval.
   */
  public async submitHumanApproval(runId: string, input: HumanApprovalInput): Promise<PipelineRunState> {
    const state = await this.stateStore.load(runId);
    if (!state) {
      throw createPlatformError(
        'RUN_NOT_FOUND',
        'VALIDATION',
        `No persisted pipeline run state found for runId "${runId}"`,
        { retryable: false }
      );
    }

    // Idempotency Check: Asserts run is currently in AWAITING_HUMAN_APPROVAL state
    if (state.status !== 'AWAITING_HUMAN_APPROVAL') {
      throw createPlatformError(
        'INVALID_STATE_TRANSITION',
        'VALIDATION',
        `Approval submission rejected: run "${runId}" is in "${state.status}" state, not "AWAITING_HUMAN_APPROVAL"`,
        { retryable: false }
      );
    }

    if (!state.artifacts.testPlan) {
      throw createPlatformError(
        'MISSING_REQUIRED_ARTIFACT',
        'VALIDATION',
        `Run state is missing recorded testPlan artifact reference for runId "${runId}"`,
        { retryable: false }
      );
    }

    // Resolve exact TestPlanArtifact (ART-003) from store
    const art003 = await this.artifactStore.load<TestPlanArtifact>(state.artifacts.testPlan);
    if (!art003) {
      throw createPlatformError(
        'ARTIFACT_NOT_FOUND',
        'VALIDATION',
        `Recorded TestPlanArtifact "${state.artifacts.testPlan}" could not be loaded from store`,
        { retryable: false }
      );
    }

    // Lineage verification
    if (art003.metadata.runId !== runId) {
      throw createPlatformError(
        'CROSS_RUN_EXECUTION_FORBIDDEN',
        'VALIDATION',
        `Loaded TestPlanArtifact runId (${art003.metadata.runId}) does not match active runId (${runId})`,
        { retryable: false }
      );
    }

    const context = createAgentRunContext({
      platformProject: 'SCRUM',
      targetProject: 'APP',
      targetIssue: state.targetIssueKey,
      agentId: 'qe-orchestrator',
      customRunId: runId,
    });

    try {
      // -----------------------------------------------------------------------
      // STAGE 4: HUMAN APPROVAL (ApprovalGateManager -> ART-004)
      // -----------------------------------------------------------------------
      const art004: ApprovalArtifact = await this.approvalGateManager.processApproval(
        context,
        art003,
        input
      );
      await this.artifactStore.save(art004);
      state.artifacts.approval = art004.metadata.artifactId;
      state.stages.HUMAN_APPROVAL.status = 'COMPLETED';
      state.stages.HUMAN_APPROVAL.artifactId = art004.metadata.artifactId;
      state.stages.HUMAN_APPROVAL.completedAt = new Date().toISOString();

      if (art004.payload.decision === 'REJECTED') {
        this.updateStateStatus(state, 'STOPPED_REJECTED', 'HUMAN_APPROVAL');
        state.completedAt = new Date().toISOString();
        await this.stateStore.save(state);
        return state;
      }

      // -----------------------------------------------------------------------
      // STAGE 5: CODE GENERATION (TestGeneratorAgent -> ART-005)
      // -----------------------------------------------------------------------
      this.updateStateStatus(state, 'GENERATING_CODE', 'CODE_GENERATION');
      state.stages.CODE_GENERATION.status = 'RUNNING';
      await this.stateStore.save(state);

      const codeGenResult = await this.testGeneratorAgent.run(context, art004);
      if (codeGenResult.status !== 'SUCCESS' || !codeGenResult.outputArtifact) {
        throw codeGenResult.error || createPlatformError('STAGE_FAILED', 'AGENT', 'Stage 5 Code Generation failed');
      }

      const art005 = codeGenResult.outputArtifact as CodeGenerationArtifact;
      await this.artifactStore.save(art005);
      state.artifacts.codeGeneration = art005.metadata.artifactId;
      state.stages.CODE_GENERATION.status = 'COMPLETED';
      state.stages.CODE_GENERATION.artifactId = art005.metadata.artifactId;
      state.stages.CODE_GENERATION.completedAt = new Date().toISOString();

      // -----------------------------------------------------------------------
      // STAGE 6: TEST EXECUTION (TestExecutionAgent -> ART-006)
      // -----------------------------------------------------------------------
      this.updateStateStatus(state, 'EXECUTING_TESTS', 'TEST_EXECUTION');
      state.stages.TEST_EXECUTION.status = 'RUNNING';
      await this.stateStore.save(state);

      const executionResult = await this.testExecutionAgent.run(context, art005);
      if (executionResult.status !== 'SUCCESS' || !executionResult.outputArtifact) {
        throw executionResult.error || createPlatformError('STAGE_FAILED', 'AGENT', 'Stage 6 Test Execution failed');
      }

      const art006 = executionResult.outputArtifact as ExecutionArtifact;
      await this.artifactStore.save(art006);
      state.artifacts.execution = art006.metadata.artifactId;
      state.stages.TEST_EXECUTION.status = 'COMPLETED';
      state.stages.TEST_EXECUTION.artifactId = art006.metadata.artifactId;
      state.stages.TEST_EXECUTION.completedAt = new Date().toISOString();

      this.updateStateStatus(state, 'EXECUTION_COMPLETED', 'TEST_EXECUTION');
      await this.stateStore.save(state);

      if (art006.payload.executionCategory === 'PASSED') {
        this.updateStateStatus(state, 'COMPLETED_SUCCESS', 'TEST_EXECUTION');
        state.completedAt = new Date().toISOString();
        await this.stateStore.save(state);
        return state;
      }

      // -----------------------------------------------------------------------
      // STAGE 7: FAILURE DIAGNOSIS (HealerAgent -> ART-007)
      // -----------------------------------------------------------------------
      this.updateStateStatus(state, 'DIAGNOSING_FAILURE', 'FAILURE_DIAGNOSIS');
      state.stages.FAILURE_DIAGNOSIS.status = 'RUNNING';
      await this.stateStore.save(state);

      const healerResult = await this.healerAgent.run(context, art006);
      if (healerResult.status === 'SUCCESS' && healerResult.outputArtifact) {
        const art007 = healerResult.outputArtifact as FailureDiagnosisArtifact;
        await this.artifactStore.save(art007);
        state.artifacts.failureDiagnosis = art007.metadata.artifactId;
        state.stages.FAILURE_DIAGNOSIS.status = 'COMPLETED';
        state.stages.FAILURE_DIAGNOSIS.artifactId = art007.metadata.artifactId;
        state.stages.FAILURE_DIAGNOSIS.completedAt = new Date().toISOString();
      } else {
        state.stages.FAILURE_DIAGNOSIS.status = 'FAILED';
        state.stages.FAILURE_DIAGNOSIS.error = healerResult.error?.message;
      }

      this.updateStateStatus(state, 'COMPLETED_FAILURE', 'FAILURE_DIAGNOSIS');
      state.completedAt = new Date().toISOString();
      await this.stateStore.save(state);
      return state;
    } catch (err: unknown) {
      if (state.stages && state.stages[state.currentStage] && state.stages[state.currentStage].status !== 'COMPLETED') {
        state.stages[state.currentStage].status = 'FAILED';
        state.stages[state.currentStage].error = err instanceof Error ? err.message : String(err);
      }
      state.status = 'COMPLETED_FAILURE';
      state.completedAt = new Date().toISOString();
      await this.stateStore.save(state);
      throw err;
    }
  }

  /**
   * Helper method enforcing valid state machine transitions.
   */
  private updateStateStatus(
    state: PipelineRunState,
    targetStatus: RunLifecycleStatus,
    currentStage: PipelineStage
  ): void {
    validateStateTransition(state.status, targetStatus);
    state.status = targetStatus;
    state.currentStage = currentStage;
  }
}
