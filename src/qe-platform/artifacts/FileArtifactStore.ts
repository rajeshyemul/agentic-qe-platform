import * as fs from 'fs';
import * as path from 'path';
import { ArtifactStore } from './ArtifactStore';
import { BaseArtifact } from './BaseArtifact';

/**
 * Filesystem-backed implementation of ArtifactStore.
 * Organizes artifacts on disk as formatted JSON files under:
 * `{baseDir}/{runId}/{artifactId}.json`
 */
export class FileArtifactStore implements ArtifactStore {
  private readonly baseDir: string;

  /**
   * Constructs a FileArtifactStore instance.
   * @param baseDir Target storage directory (defaults to '.qe-artifacts')
   */
  constructor(baseDir: string = '.qe-artifacts') {
    this.baseDir = path.isAbsolute(baseDir)
      ? baseDir
      : path.join(process.cwd(), baseDir);
  }

  /**
   * Persists an artifact to disk under `.qe-artifacts/{runId}/{artifactId}.json`.
   * Forbids overwriting existing artifact files to enforce immutability.
   */
  async save<T extends BaseArtifact>(artifact: T): Promise<string> {
    if (!artifact || !artifact.metadata || !artifact.metadata.runId || !artifact.metadata.artifactId) {
      throw new Error('Cannot save invalid artifact: missing metadata, runId, or artifactId');
    }

    const { runId, artifactId } = artifact.metadata;
    const runDir = path.join(this.baseDir, runId);
    const filePath = path.join(runDir, `${artifactId}.json`);

    await fs.promises.mkdir(runDir, { recursive: true });

    try {
      await fs.promises.access(filePath, fs.constants.F_OK);
      // File exists - forbid silent overwrite to preserve artifact immutability
      throw new Error(
        `Artifact with ID "${artifactId}" already exists in run "${runId}". Overwriting is forbidden.`
      );
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string };
      if (error.code !== 'ENOENT') {
        // Re-throw if error is our custom overwrite exception
        throw err;
      }
    }

    const serialized = JSON.stringify(artifact, null, 2);
    await fs.promises.writeFile(filePath, serialized, 'utf8');

    return filePath;
  }

  /**
   * Loads a persisted artifact by its unique artifactId across all run partitions.
   */
  async load<T extends BaseArtifact>(artifactId: string): Promise<T | undefined> {
    if (!artifactId || artifactId.trim() === '') {
      return undefined;
    }

    try {
      await fs.promises.access(this.baseDir, fs.constants.F_OK);
    } catch {
      return undefined;
    }

    const runDirs = await fs.promises.readdir(this.baseDir, { withFileTypes: true });

    for (const dir of runDirs) {
      if (dir.isDirectory()) {
        const filePath = path.join(this.baseDir, dir.name, `${artifactId}.json`);
        try {
          const content = await fs.promises.readFile(filePath, 'utf8');
          try {
            return JSON.parse(content) as T;
          } catch (parseErr) {
            throw new Error(
              `Failed to parse artifact file at "${filePath}": ${(parseErr as Error).message}`
            );
          }
        } catch (readErr: unknown) {
          const error = readErr as { code?: string; message?: string };
          if (error.code !== 'ENOENT') {
            throw readErr;
          }
        }
      }
    }

    return undefined;
  }

  /**
   * Lists all artifacts associated with a given run ID.
   */
  async listByRunId(runId: string): Promise<BaseArtifact[]> {
    if (!runId || runId.trim() === '') {
      return [];
    }

    const runDir = path.join(this.baseDir, runId);
    try {
      await fs.promises.access(runDir, fs.constants.F_OK);
    } catch {
      return [];
    }

    const files = await fs.promises.readdir(runDir);
    const artifacts: BaseArtifact[] = [];

    for (const file of files) {
      if (file.endsWith('.json')) {
        const filePath = path.join(runDir, file);
        const content = await fs.promises.readFile(filePath, 'utf8');
        try {
          const parsed = JSON.parse(content) as BaseArtifact;
          artifacts.push(parsed);
        } catch (parseErr) {
          throw new Error(
            `Failed to parse artifact file at "${filePath}": ${(parseErr as Error).message}`
          );
        }
      }
    }

    return artifacts;
  }
}
