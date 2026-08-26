import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { ProposedFileChange } from '../artifacts/schemas/CodeGenerationArtifact';
import { createPlatformError } from '../policies/PlatformError';

export interface MaterializationResult {
  materializedDir: string;
  materializedFiles: string[];
  sourceCodeHash: string;
}

/**
 * Materializes proposed code changes into an isolated execution workspace directory
 * (.runs/<runId>/execution/), ensuring the primary repository working tree remains unmutated.
 */
export class CodeProposalMaterializer {
  /**
   * Materializes proposed file changes into isolated target execution directory.
   *
   * @param runId Active execution run identifier
   * @param proposedChanges Code proposals from CodeGenerationArtifact
   * @param baseDir Optional base root directory (defaults to process.cwd())
   */
  public async materialize(
    runId: string,
    proposedChanges: ProposedFileChange[],
    baseDir = process.cwd()
  ): Promise<MaterializationResult> {
    if (!runId || !runId.trim()) {
      throw createPlatformError(
        'INVALID_RUN_ID',
        'VALIDATION',
        'Materialization requires a non-empty runId',
        { retryable: false }
      );
    }

    if (!Array.isArray(proposedChanges)) {
      throw createPlatformError(
        'INVALID_PROPOSED_CHANGES',
        'VALIDATION',
        'proposedChanges must be an array of ProposedFileChange objects',
        { retryable: false }
      );
    }

    const isolatedDir = path.join(baseDir, '.runs', runId, 'execution');
    await fs.promises.mkdir(isolatedDir, { recursive: true });

    const materializedFiles: string[] = [];
    const hash = crypto.createHash('sha256');

    for (const change of proposedChanges) {
      if (!change.filePath || !change.filePath.trim()) {
        throw createPlatformError(
          'INVALID_PROPOSED_CHANGE',
          'VALIDATION',
          'Proposed file change contains empty filePath',
          { retryable: false }
        );
      }

      // Check workspace path escape boundary
      const relativePath = path.normalize(change.filePath).replace(/^(\.\/|\/)+/, '');
      const targetPath = path.resolve(isolatedDir, relativePath);

      if (!targetPath.startsWith(isolatedDir) || relativePath.startsWith('..')) {
        throw createPlatformError(
          'PATH_ESCAPE_FORBIDDEN',
          'VALIDATION',
          `Proposed file path "${change.filePath}" escapes allowed isolated workspace boundary`,
          { retryable: false }
        );
      }

      if (change.changeType === 'MODIFY' && !fs.existsSync(targetPath)) {
        // Safe creation of parent directories for modified or created file
      }

      const content = change.content || '';
      await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.promises.writeFile(targetPath, content, 'utf8');

      materializedFiles.push(relativePath);
      hash.update(`${relativePath}:${content}\n`);
    }

    const sourceCodeHash = hash.digest('hex');

    return {
      materializedDir: isolatedDir,
      materializedFiles,
      sourceCodeHash,
    };
  }
}
