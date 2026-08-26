import { BaseArtifact } from './BaseArtifact';

/**
 * Standard persistence store contract for saving, loading, and listing Agentic QE artifacts.
 */
export interface ArtifactStore {
  /**
   * Persists an artifact to storage.
   *
   * @param artifact BaseArtifact instance to persist
   * @returns Promise resolving to the stored artifact path or locator
   * @throws Error if an artifact with the same artifactId already exists in the run
   */
  save<T extends BaseArtifact>(artifact: T): Promise<string>;

  /**
   * Loads a persisted artifact by its unique artifactId.
   *
   * @param artifactId Unique artifact identifier
   * @returns Promise resolving to the typed BaseArtifact, or undefined if not found
   * @throws Error if the artifact file exists but contains malformed data
   */
  load<T extends BaseArtifact>(artifactId: string): Promise<T | undefined>;

  /**
   * Lists all persisted artifacts associated with a specific run ID.
   *
   * @param runId Unique execution run identifier (AgentRunContext.runId)
   * @returns Promise resolving to an array of BaseArtifact instances
   */
  listByRunId(runId: string): Promise<BaseArtifact[]>;
}
