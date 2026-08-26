import * as fs from 'fs';
import * as path from 'path';

export interface FrameworkContext {
  pageObjects: { name: string; path: string; methods: string[] }[];
  locators: { name: string; path: string; keys: string[] }[];
  fixtures: { name: string; path: string }[];
}

/**
 * Strict READ-ONLY framework inspection tool.
 * Inspects existing repository framework structure under src/pages, src/support/locators, and src/fixtures.
 * Does NOT possess write or command execution capabilities.
 */
export class FrameworkInspectorTool {
  private readonly projectRoot: string;

  constructor(projectRoot: string = process.cwd()) {
    this.projectRoot = path.isAbsolute(projectRoot) ? projectRoot : path.join(process.cwd(), projectRoot);
  }

  /**
   * Returns available read-only tool definitions for LLM tool selection.
   */
  public getToolDefinitions() {
    return [
      {
        name: 'framework_inspect_pages',
        description: 'Read-only inspection of existing Page Object classes under src/pages',
      },
      {
        name: 'framework_inspect_locators',
        description: 'Read-only inspection of existing Locator classes under src/support/locators',
      },
      {
        name: 'framework_inspect_fixtures',
        description: 'Read-only inspection of available Playwright test fixtures under src/fixtures',
      },
    ];
  }

  /**
   * Inspects the repository framework deterministically in READ-ONLY mode.
   */
  public async inspectFramework(): Promise<FrameworkContext> {
    const pagesDir = path.join(this.projectRoot, 'src', 'pages');
    const locatorsDir = path.join(this.projectRoot, 'src', 'support', 'locators');
    const fixturesDir = path.join(this.projectRoot, 'src', 'fixtures');

    const pageObjects = await this.scanDirectory(pagesDir, 'Page');
    const locators = await this.scanDirectory(locatorsDir, 'Locators');
    const fixtures = await this.scanDirectory(fixturesDir, 'Fixture');

    return {
      pageObjects: pageObjects.map((item) => ({
        name: path.basename(item.path, path.extname(item.path)),
        path: path.relative(this.projectRoot, item.path),
        methods: item.exportedSymbols,
      })),
      locators: locators.map((item) => ({
        name: path.basename(item.path, path.extname(item.path)),
        path: path.relative(this.projectRoot, item.path),
        keys: item.exportedSymbols,
      })),
      fixtures: fixtures.map((item) => ({
        name: path.basename(item.path, path.extname(item.path)),
        path: path.relative(this.projectRoot, item.path),
      })),
    };
  }

  private async scanDirectory(
    dirPath: string,
    suffixFilter: string
  ): Promise<{ path: string; exportedSymbols: string[] }[]> {
    const results: { path: string; exportedSymbols: string[] }[] = [];

    try {
      await fs.promises.access(dirPath, fs.constants.F_OK);
      const entries = await fs.promises.readdir(dirPath, { recursive: true, withFileTypes: true });

      for (const entry of entries) {
        if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.js'))) {
          const fullPath = path.join(entry.parentPath || dirPath, entry.name);
          const content = await fs.promises.readFile(fullPath, 'utf8');

          const symbols: string[] = [];
          const methodMatches = content.match(/async\s+([a-zA-Z0-9_]+)\s*\(/g) || [];
          for (const m of methodMatches) {
            const nameMatch = m.match(/async\s+([a-zA-Z0-9_]+)/);
            if (nameMatch && nameMatch[1]) symbols.push(nameMatch[1]);
          }

          const locatorMatches = content.match(/static\s+readonly\s+([a-zA-Z0-9_]+)/g) || [];
          for (const l of locatorMatches) {
            const locMatch = l.match(/static\s+readonly\s+([a-zA-Z0-9_]+)/);
            if (locMatch && locMatch[1]) symbols.push(locMatch[1]);
          }

          results.push({ path: fullPath, exportedSymbols: symbols });
        }
      }
    } catch {
      // Return empty array if directory does not exist
    }

    return results;
  }
}

