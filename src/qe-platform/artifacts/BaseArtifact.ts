import { AgentRunContext } from '../models/AgentRunContext';

/**
 * Common metadata envelope associated with every Agentic QE artifact.
 */
export interface ArtifactMetadata {
  /** Unique artifact identifier (e.g., ART-test-plan-APP-101-abc123) */
  artifactId: string;

  /** Canonical artifact type key (e.g., test-plan, execution-result) */
  artifactType: string;

  /** Semantic schema version (e.g., 1.0) */
  schemaVersion: string;

  /** Execution Run ID anchor (e.g., RUN-20260814-163000-a1b2c3) */
  runId: string;

  /** Optional parent artifact ID for lineage tracking (e.g., source JiraRequirementArtifact ID) */
  parentArtifactId?: string;

  /** Agent ID that created this artifact (e.g., test-case-agent) */
  createdBy: string;
 
  /** ISO 8601 creation timestamp (e.g., 2026-08-14T16:45:00.000Z) */
  createdAt: string;
}

/**
 * Base generic artifact interface representing what an agent execution produced.
 * Pair an immutable metadata envelope with a strongly typed data payload.
 */
export interface BaseArtifact<TPayload = unknown> {
  /** Immutable metadata envelope */
  readonly metadata: ArtifactMetadata;

  /** Typed artifact payload data */
  readonly payload: TPayload;
}

/**
 * Input parameters for creating a new BaseArtifact instance via factory.
 */
export interface CreateArtifactInput<TPayload> {
  /** The active AgentRunContext associated with this artifact */
  context: AgentRunContext;

  /** Canonical artifact type name (e.g. test-plan, code-generation) */
  artifactType: string;

  /** Strongly typed artifact payload data */
  payload: TPayload;

  /** Optional parent artifact ID for lineage tracking */
  parentArtifactId?: string;

  /** Optional semantic schema version (defaults to "1.0") */
  schemaVersion?: string;

  /** Optional custom artifact ID (e.g., TP-APP-101-001) */
  customArtifactId?: string;

  /** Optional custom creation ISO-8601 timestamp for testing */
  customCreatedAt?: string;
}

/**
 * Generates a structured artifact identifier formatted as:
 * ART-{artifactType}-{targetIssue}-{timestampRand}
 */
export function generateArtifactId(artifactType: string, targetIssue: string): string {
  const cleanType = artifactType.toLowerCase().replace(/[^a-z0-9]/g, '-');
  const cleanIssue = targetIssue.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const rand = Math.random().toString(36).substring(2, 8);
  return `ART-${cleanType}-${cleanIssue}-${rand}`;
}

/**
 * Factory function to create a new immutable BaseArtifact tied to an AgentRunContext.
 */
export function createArtifact<TPayload>(input: CreateArtifactInput<TPayload>): BaseArtifact<TPayload> {
  const now = input.customCreatedAt ? new Date(input.customCreatedAt) : new Date();

  const metadata: ArtifactMetadata = {
    artifactId: input.customArtifactId || generateArtifactId(input.artifactType, input.context.targetIssue),
    artifactType: input.artifactType,
    schemaVersion: input.schemaVersion || '1.0',
    runId: input.context.runId,
    parentArtifactId: input.parentArtifactId,
    createdBy: input.context.agentId,
    createdAt: input.customCreatedAt || now.toISOString(),
  };

  return Object.freeze({
    metadata: Object.freeze(metadata),
    payload: input.payload,
  });
}
