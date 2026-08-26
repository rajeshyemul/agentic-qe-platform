import { AgentRunContext } from '../../models/AgentRunContext';
import { BaseArtifact, createArtifact } from '../BaseArtifact';

/** Scenario verification classification */
export type ScenarioClassification =
  | 'VERIFIED'
  | 'ASSUMPTION_REQUIRES_REVIEW'
  | 'REJECTED_UNSUPPORTED';

/** Initial scenario approval state in generated test plan */
export type ScenarioApprovalStatus = 'PENDING';

/** Evidence Strength Classification */
export type EvidenceStrength =
  | 'PRESENCE'
  | 'OBSERVATION'
  | 'INTERACTION'
  | 'STATE_CHANGE';

/** Types of observable application evidence collected via Playwright MCP */
export type EvidenceType =
  | 'DOM_ELEMENT'
  | 'COMBOBOX_OPTIONS'
  | 'VALIDATION_MESSAGE'
  | 'URL_NAVIGATION'
  | 'VISUAL_SCREENSHOT'
  | 'NEGATIVE_OBSERVATION'
  | 'INTERACTION_RESULT'
  | 'STATE_CHANGE';

/** Single piece of concrete evidence observed in the live application with full provenance */
export interface ScenarioEvidence {
  /** Unique evidence identifier (e.g. OBS-001) */
  observationId: string;

  /** Source of observation (PLAYWRIGHT_MCP) */
  source: 'PLAYWRIGHT_MCP';

  /** Type of evidence observed */
  type: EvidenceType;

  /** Strength classification of evidence */
  strength: EvidenceStrength;

  /** Target URL where observation occurred */
  url: string;

  /** Tool operation executed (e.g. queryElements, click, getAccessibilityTree) */
  toolOperation: string;

  /** Selector, accessible role, or DOM target inspected */
  target: string;

  /** Concrete value, text content, or option array observed */
  observedValue: string | string[];

  /** ISO-8601 timestamp when evidence was captured */
  timestamp: string;

  /** Optional screenshot artifact reference ID */
  screenshotArtifactId?: string;
}

/** Explicit Exploration Scope Boundary */
export interface ExplorationScope {
  targetUrl: string;
  authenticatedRole: string;
  inspectedSelectors: string[];
  scopeBoundary: string;
}

/**
 * Individual test scenario structure within a TestPlanPayload.
 */
export interface TestScenario {
  /** Unique scenario identifier (e.g. SC-APP-3-001) */
  id: string;

  /** Requirement Acceptance Criteria reference (e.g. AC1) */
  acceptanceCriteriaRef?: string;

  /** Scenario title */
  title: string;

  /** Scenario goal & description */
  description: string;

  /** Step-by-step execution procedure */
  steps: string[];

  /** Expected behavior / assertion criteria */
  expectedResult: string;

  /** Scenario classification */
  classification: ScenarioClassification;

  /** Scenario approval status (defaults to PENDING) */
  approval: ScenarioApprovalStatus;

  /** Array of provenance-backed evidence collected via Playwright MCP */
  evidence?: ScenarioEvidence[];

  /** Reasoning rationale explaining why this classification was assigned */
  rationale?: string;
}

/**
 * Payload interface for generated test plans produced by Planner Agent.
 */
export interface TestPlanPayload {
  /** Target product issue key (e.g. APP-3) */
  issueKey: string;

  /** Explicit exploration scope boundary */
  explorationScope?: ExplorationScope;

  /** Array of evidence-classified test scenarios */
  scenarios: TestScenario[];
}

/**
 * Generated Test Plan Artifact envelope.
 */
export type TestPlanArtifact = BaseArtifact<TestPlanPayload>;

/**
 * Factory helper for creating an immutable TestPlanArtifact.
 */
export function createTestPlanArtifact(
  context: AgentRunContext,
  payload: TestPlanPayload,
  parentArtifactId?: string,
  customArtifactId?: string
): TestPlanArtifact {
  if (!payload.issueKey || !payload.issueKey.trim()) {
    throw new Error('TestPlanPayload requires a non-empty issueKey');
  }

  if (!payload.scenarios || !Array.isArray(payload.scenarios)) {
    throw new Error('TestPlanPayload requires a valid scenarios array');
  }

  return createArtifact<TestPlanPayload>({
    context,
    artifactType: 'test-plan',
    payload,
    parentArtifactId,
    customArtifactId,
  });
}
