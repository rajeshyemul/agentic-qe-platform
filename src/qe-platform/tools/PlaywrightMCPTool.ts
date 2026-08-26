import { ScenarioEvidence } from '../artifacts/schemas/TestPlanArtifact';
import { PlaywrightBrowserSession } from './PlaywrightBrowserSession';

export interface PlaywrightObservationParams {
  url: string;
  toolOperation: string;
  target: string;
  type: ScenarioEvidence['type'];
  strength: ScenarioEvidence['strength'];
  observedValue: string | string[];
  screenshotArtifactId?: string;
}

/**
 * Capability tool wrapper interacting with live Playwright Chromium browser session.
 * Returns raw, observable application facts wrapped in ScenarioEvidence with complete provenance.
 */
export class PlaywrightMCPTool {
  private observationCounter = 0;
  private readonly session: PlaywrightBrowserSession;

  constructor(session?: PlaywrightBrowserSession) {
    this.session = session || PlaywrightBrowserSession.getInstance();
  }

  /**
   * Navigates browser to target URL and captures provenance evidence.
   */
  public async navigate(url: string): Promise<ScenarioEvidence> {
    const navResult = await this.session.navigate(url);
    return this.createObservation({
      url: navResult.url,
      toolOperation: 'navigate',
      target: url,
      type: 'DOM_ELEMENT',
      strength: 'PRESENCE',
      observedValue: `Navigated to ${navResult.url} (Status: ${navResult.status}, Title: "${navResult.title}")`,
    });
  }

  /**
   * Captures DOM accessibility snapshot on active page and creates provenance evidence.
   */
  public async snapshot(): Promise<ScenarioEvidence> {
    const snap = await this.session.snapshot();
    return this.createObservation({
      url: snap.url,
      toolOperation: 'snapshot',
      target: 'document',
      type: 'DOM_ELEMENT',
      strength: 'PRESENCE',
      observedValue: `Snapshot: ${snap.interactiveElements.length} interactive elements found. Title: "${snap.title}"`,
    });
  }

  /**
   * Queries DOM elements matching target selector and creates provenance evidence.
   */
  public async query(selector: string): Promise<ScenarioEvidence> {
    const queryRes = await this.session.query(selector);
    const hasElements = queryRes.count > 0;
    return this.createObservation({
      url: (await this.session.getPage())?.url() || (await this.session.snapshot()).url,
      toolOperation: 'queryElements',
      target: selector,
      type: hasElements ? 'DOM_ELEMENT' : 'NEGATIVE_OBSERVATION',
      strength: 'OBSERVATION',
      observedValue: hasElements
        ? `Found ${queryRes.count} elements matching "${selector}" (${queryRes.matches.join(', ')})`
        : `0 matching elements found for selector "${selector}"`,
    });
  }

  /**
   * Clicks element matching target selector and creates interaction result evidence.
   */
  public async click(selector: string): Promise<ScenarioEvidence> {
    const clickRes = await this.session.click(selector);
    return this.createObservation({
      url: clickRes.currentUrl,
      toolOperation: 'click',
      target: selector,
      type: 'INTERACTION_RESULT',
      strength: 'INTERACTION',
      observedValue: `Clicked element "${selector}". Current URL: ${clickRes.currentUrl}`,
    });
  }

  /**
   * Fills form input matching selector with value and creates interaction evidence.
   */
  public async fill(selector: string, value: string): Promise<ScenarioEvidence> {
    const fillRes = await this.session.fill(selector, value);
    return this.createObservation({
      url: (await this.session.getPage())?.url() || (await this.session.snapshot()).url,
      toolOperation: 'fill',
      target: selector,
      type: 'INTERACTION_RESULT',
      strength: 'INTERACTION',
      observedValue: `Filled input "${selector}" with value "${value}"`,
    });
  }

  /**
   * Generates a provenance-backed ScenarioEvidence item for an observed browser state.
   */
  public createObservation(params: PlaywrightObservationParams): ScenarioEvidence {
    this.observationCounter += 1;
    const observationId = `OBS-${String(this.observationCounter).padStart(3, '0')}`;

    return {
      observationId,
      source: 'PLAYWRIGHT_MCP',
      type: params.type,
      strength: params.strength,
      url: params.url,
      toolOperation: params.toolOperation,
      target: params.target,
      observedValue: params.observedValue,
      timestamp: new Date().toISOString(),
      screenshotArtifactId: params.screenshotArtifactId,
    };
  }

  /**
   * Returns available tool definitions for LLM tool selection.
   */
  public getToolDefinitions() {
    return [
      {
        name: 'playwright_navigate',
        description: 'Navigate browser to target URL (e.g. https://automationintesting.online/admin/#/rooms)',
      },
      {
        name: 'playwright_snapshot',
        description: 'Take a DOM accessibility tree snapshot of current page',
      },
      {
        name: 'playwright_query',
        description: 'Query specific CSS selectors, accessible roles, or testids on active page',
      },
      {
        name: 'playwright_click',
        description: 'Perform click interaction on specified target element',
      },
      {
        name: 'playwright_fill',
        description: 'Fill form input with specified text value',
      },
    ];
  }
}
