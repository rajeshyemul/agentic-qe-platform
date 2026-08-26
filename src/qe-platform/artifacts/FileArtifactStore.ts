import * as fs from 'fs';
import * as path from 'path';
import { ArtifactStore } from './ArtifactStore';
import { BaseArtifact } from './BaseArtifact';

/**
 * Filesystem-backed implementation of ArtifactStore.
 * Organizes artifacts on disk as formatted JSON files under:
 * `{baseDir}/{runId}/{artifactId}.json`
 * Implements atomic writes, path traversal sanitization, and artifact immutability.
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
   * Asserts string safety against path traversal attacks.
   */
  private validatePathIdentifier(id: string, name: string): string {
    if (!id || !id.trim() || /[\/\\]|\.\./.test(id)) {
      throw new Error(`Invalid or unsafe ${name} "${id}" detected (path traversal characters forbidden)`);
    }
    return id.trim();
  }

  /**
   * Persists an artifact to disk under `.qe-artifacts/{runId}/{artifactId}.json`.
   * Forbids overwriting existing artifact files to enforce immutability.
   */
  async save<T extends BaseArtifact>(artifact: T): Promise<string> {
    if (!artifact || !artifact.metadata || !artifact.metadata.runId || !artifact.metadata.artifactId) {
      throw new Error('Cannot save invalid artifact: missing metadata, runId, or artifactId');
    }

    const runId = this.validatePathIdentifier(artifact.metadata.runId, 'runId');
    const artifactId = this.validatePathIdentifier(artifact.metadata.artifactId, 'artifactId');

    const runDir = path.join(this.baseDir, runId);
    const filePath = path.join(runDir, `${artifactId}.json`);
    const tmpFilePath = path.join(runDir, `${artifactId}.json.tmp.${Date.now()}`);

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

    // Atomic write: Write to temp file then rename
    await fs.promises.writeFile(tmpFilePath, serialized, 'utf8');
    await fs.promises.rename(tmpFilePath, filePath);

    return filePath;
  }

  /**
   * Loads a persisted artifact by its unique artifactId across all run partitions.
   */
  async load<T extends BaseArtifact>(artifactId: string): Promise<T | undefined> {
    if (!artifactId || artifactId.trim() === '') {
      return undefined;
    }

    const safeArtifactId = this.validatePathIdentifier(artifactId, 'artifactId');

    try {
      await fs.promises.access(this.baseDir, fs.constants.F_OK);
    } catch {
      return undefined;
    }

    const runDirs = await fs.promises.readdir(this.baseDir, { withFileTypes: true });

    for (const dir of runDirs) {
      if (dir.isDirectory()) {
        const filePath = path.join(this.baseDir, dir.name, `${safeArtifactId}.json`);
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

    const safeRunId = this.validatePathIdentifier(runId, 'runId');
    const runDir = path.join(this.baseDir, safeRunId);

    try {
      await fs.promises.access(runDir, fs.constants.F_OK);
    } catch {
      return [];
    }

    const files = await fs.promises.readdir(runDir);
    const artifacts: BaseArtifact[] = [];

    for (const file of files) {
      if (file.endsWith('.json') && !file.includes('.tmp.')) {
        const filePath = path.join(runDir, file);
        try {
          const content = await fs.promises.readFile(filePath, 'utf8');
          artifacts.push(JSON.parse(content) as BaseArtifact);
        } catch {
          // Ignore malformed files
        }
      }
    }

    return artifacts;
  }
}
