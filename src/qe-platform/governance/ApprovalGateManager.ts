import {
  ApprovalArtifact,
  ApprovalDecision,
  createApprovalArtifact,
} from '../artifacts/schemas/ApprovalArtifact';
import { TestPlanArtifact } from '../artifacts/schemas/TestPlanArtifact';
import { AgentRunContext } from '../models/AgentRunContext';
import { createPlatformError } from '../policies/PlatformError';

export interface HumanApprovalInput {
  reviewer: string;
  decision: ApprovalDecision;
  approvedScenarioIds: string[];
  excludedScenarioIds: string[];
  reviewerNotes?: string;
}

/**
 * Deterministic Governance Manager for Human Approval Gate.
 * Enforces strict validation invariants, cross-run protection, and eligibility rules
 * for downstream code generation.
 */
export class ApprovalGateManager {
  /**
   * Processes human approval decision against a TestPlanArtifact, enforcing validation invariants.
   *
   * @param context Active AgentRunContext
   * @param testPlanArtifact Target TestPlanArtifact being evaluated
   * @param input Human reviewer decision input
   */
  public async processApproval(
    context: AgentRunContext,
    testPlanArtifact: TestPlanArtifact,
    input: HumanApprovalInput
  ): Promise<ApprovalArtifact> {
    // 1. Validate Context & Input Presence
    if (!context || !context.runId) {
      throw createPlatformError(
        'INVALID_RUN_CONTEXT',
        'VALIDATION',
        'AgentRunContext must be defined and contain a valid runId',
        { retryable: false }
      );
    }

    if (!testPlanArtifact || !testPlanArtifact.metadata || !testPlanArtifact.payload) {
      throw createPlatformError(
        'INVALID_TEST_PLAN_ARTIFACT',
        'VALIDATION',
        'TestPlanArtifact must be a valid BaseArtifact with metadata and payload',
        { retryable: false }
      );
    }

    if (!input || !input.reviewer || !input.reviewer.trim()) {
      throw createPlatformError(
        'MISSING_REVIEWER',
        'VALIDATION',
        'Human approval decision requires a non-empty reviewer identity',
        { retryable: false }
      );
    }

    // 2. Enforce Cross-Run Approval Protection
    if (context.runId !== testPlanArtifact.metadata.runId) {
      throw createPlatformError(
        'CROSS_RUN_APPROVAL_FORBIDDEN',
        'VALIDATION',
        `Cannot approve TestPlanArtifact from run "${testPlanArtifact.metadata.runId}" using context run "${context.runId}"`,
        { retryable: false }
      );
    }

    // 3. Map All Scenarios & Determine Eligibility
    const scenarios = testPlanArtifact.payload.scenarios || [];
    if (scenarios.length === 0 && input.decision !== 'REJECTED') {
      throw createPlatformError(
        'EMPTY_TEST_PLAN_APPROVAL_FORBIDDEN',
        'VALIDATION',
        'Cannot approve a TestPlanArtifact containing 0 test scenarios',
        { retryable: false }
      );
    }

    const allScenarioIds = new Set(scenarios.map((s) => s.id));
    const eligibleScenarios = scenarios.filter((s) => s.classification === 'VERIFIED');
    const eligibleScenarioIds = new Set(eligibleScenarios.map((s) => s.id));

    const approvedSet = new Set(input.approvedScenarioIds || []);
    const excludedSet = new Set(input.excludedScenarioIds || []);

    // 4. Validate Scenario ID Existence & Ineligibility Rules
    for (const approvedId of approvedSet) {
      if (!allScenarioIds.has(approvedId)) {
        throw createPlatformError(
          'UNRECOGNIZED_SCENARIO_ID',
          'VALIDATION',
          `Scenario ID "${approvedId}" does not exist in target TestPlanArtifact`,
          { retryable: false }
        );
      }

      if (!eligibleScenarioIds.has(approvedId)) {
        const scenario = scenarios.find((s) => s.id === approvedId);
        throw createPlatformError(
          'UNSUPPORTED_SCENARIO_APPROVAL_FORBIDDEN',
          'VALIDATION',
          `Scenario "${approvedId}" classified as "${scenario?.classification}" is ineligible for automation approval`,
          { retryable: false }
        );
      }
    }

    for (const excludedId of excludedSet) {
      if (!allScenarioIds.has(excludedId)) {
        throw createPlatformError(
          'UNRECOGNIZED_SCENARIO_ID',
          'VALIDATION',
          `Excluded scenario ID "${excludedId}" does not exist in target TestPlanArtifact`,
          { retryable: false }
        );
      }
    }

    // 5. Enforce Decision Consistency Rules
    if (input.decision === 'APPROVED') {
      if (approvedSet.size !== eligibleScenarioIds.size) {
        throw createPlatformError(
          'INVALID_DECISION_CONSISTENCY',
          'VALIDATION',
          `Decision APPROVED requires all ${eligibleScenarioIds.size} eligible VERIFIED scenarios to be approved`,
          { retryable: false }
        );
      }

      if (excludedSet.size > 0) {
        throw createPlatformError(
          'INVALID_DECISION_CONSISTENCY',
          'VALIDATION',
          'Decision APPROVED requires excludedScenarioIds to be empty',
          { retryable: false }
        );
      }
    } else if (input.decision === 'PARTIALLY_APPROVED') {
      if (approvedSet.size === 0) {
        throw createPlatformError(
          'INVALID_DECISION_CONSISTENCY',
          'VALIDATION',
          'Decision PARTIALLY_APPROVED requires at least one approved scenario ID',
          { retryable: false }
        );
      }

      for (const approvedId of approvedSet) {
        if (excludedSet.has(approvedId)) {
          throw createPlatformError(
            'INVALID_DECISION_CONSISTENCY',
            'VALIDATION',
            `Scenario ID "${approvedId}" cannot be both approved and excluded`,
            { retryable: false }
          );
        }
      }
    } else if (input.decision === 'REJECTED') {
      if (approvedSet.size > 0) {
        throw createPlatformError(
          'INVALID_DECISION_CONSISTENCY',
          'VALIDATION',
          'Decision REJECTED requires approvedScenarioIds to be empty',
          { retryable: false }
        );
      }
    }

    // 6. Construct ApprovalArtifact bound to parent TestPlanArtifact
    const parentArtifactId = testPlanArtifact.metadata.artifactId;
    return createApprovalArtifact(
      context,
      {
        decision: input.decision,
        reviewer: input.reviewer.trim(),
        approvedScenarioIds: Array.from(approvedSet),
        excludedScenarioIds: Array.from(excludedSet),
        reviewerNotes: input.reviewerNotes,
        approvedAt: new Date().toISOString(),
      },
      parentArtifactId
    );
  }
}

