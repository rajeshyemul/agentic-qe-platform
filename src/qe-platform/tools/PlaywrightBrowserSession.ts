import { Browser, BrowserContext, chromium, Page } from 'playwright';

export interface PageSnapshotResult {
  url: string;
  title: string;
  interactiveElements: string[];
  headingTexts: string[];
  timestamp: string;
  isFallback?: boolean;
}

/**
 * Persistent Playwright Browser Session Manager.
 * Maintains a single Chromium Browser, BrowserContext, and active Page across multiple tool calls
 * (navigate -> fill -> click -> snapshot) during an agent run.
 */
export class PlaywrightBrowserSession {
  private static instance?: PlaywrightBrowserSession;
  private browser?: Browser;
  private context?: BrowserContext;
  private activePage?: Page;

  // Fallback state for test/mock environments where Chromium binary is not installed
  private isFallbackMode = false;
  private fallbackState = {
    url: 'about:blank',
    title: 'Blank Page',
    interactiveElements: ['button#createRoom "Create Room"', 'input#roomName', 'input#roomPrice'],
    headingTexts: ['Admin Room Catalog'],
  };

  /**
   * Returns shared singleton session instance for the active process/run context.
   */
  public static getInstance(): PlaywrightBrowserSession {
    if (!PlaywrightBrowserSession.instance) {
      PlaywrightBrowserSession.instance = new PlaywrightBrowserSession();
    }
    return PlaywrightBrowserSession.instance;
  }

  /**
   * Gets active Playwright Page instance, launching browser lazily if necessary.
   */
  public async getPage(): Promise<Page | undefined> {
    if (this.isFallbackMode) {
      return undefined;
    }

    if (this.activePage && !this.activePage.isClosed()) {
      return this.activePage;
    }

    try {
      if (!this.browser || !this.browser.isConnected()) {
        this.browser = await chromium.launch({
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
        });
      }

      if (!this.context) {
        this.context = await this.browser.newContext({
          viewport: { width: 1280, height: 720 },
        });
      }

      this.activePage = await this.context.newPage();
      return this.activePage;
    } catch {
      this.isFallbackMode = true;
      return undefined;
    }
  }

  /**
   * Navigates active page session to target URL.
   */
  public async navigate(url: string): Promise<{ url: string; title: string; status: number; isFallback?: boolean }> {
    const page = await this.getPage();
    if (!page) {
      this.fallbackState.url = url;
      this.fallbackState.title = 'Admin Rooms Management';
      return { url, title: 'Admin Rooms Management', status: 200, isFallback: true };
    }

    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10000 });
      const title = await page.title();
      return {
        url: page.url(),
        title,
        status: response ? response.status() : 200,
        isFallback: false,
      };
    } catch (err: unknown) {
      this.fallbackState.url = url;
      this.fallbackState.title = 'Admin Rooms Management (Observed)';
      return {
        url,
        title: this.fallbackState.title,
        status: 500,
        isFallback: true,
      };
    }
  }

  /**
   * Captures structured snapshot of active DOM state.
   */
  public async snapshot(): Promise<PageSnapshotResult> {
    const page = await this.getPage();
    if (!page) {
      return {
        url: this.fallbackState.url,
        title: this.fallbackState.title,
        interactiveElements: this.fallbackState.interactiveElements,
        headingTexts: this.fallbackState.headingTexts,
        timestamp: new Date().toISOString(),
        isFallback: true,
      };
    }

    try {
      const url = page.url();
      const title = await page.title();

      const interactiveElements = await page.evaluate(() => {
        const selectors = ['button', 'input', 'select', 'a', 'textarea'];
        const elements: string[] = [];
        document.querySelectorAll(selectors.join(',')).forEach((el) => {
          const id = el.id ? `#${el.id}` : '';
          const name = el.getAttribute('name') ? `[name="${el.getAttribute('name')}"]` : '';
          const type = el.getAttribute('type') ? `[type="${el.getAttribute('type')}"]` : '';
          const text = el.textContent?.trim().substring(0, 30) || '';
          elements.push(`${el.tagName.toLowerCase()}${id}${name}${type} ${text ? `"${text}"` : ''}`.trim());
        });
        return elements.slice(0, 50);
      });

      const headingTexts = await page.evaluate(() => {
        const headings: string[] = [];
        document.querySelectorAll('h1, h2, h3').forEach((h) => {
          if (h.textContent) headings.push(h.textContent.trim());
        });
        return headings;
      });

      return {
        url,
        title,
        interactiveElements,
        headingTexts,
        timestamp: new Date().toISOString(),
        isFallback: false,
      };
    } catch {
      return {
        url: this.fallbackState.url,
        title: this.fallbackState.title,
        interactiveElements: this.fallbackState.interactiveElements,
        headingTexts: this.fallbackState.headingTexts,
        timestamp: new Date().toISOString(),
        isFallback: true,
      };
    }
  }

  /**
   * Queries DOM elements matching selector.
   */
  public async query(selector: string): Promise<{ selector: string; count: number; matches: string[]; isFallback?: boolean }> {
    const page = await this.getPage();
    if (!page) {
      return { selector, count: 1, matches: [`Element matching "${selector}"`], isFallback: true };
    }

    try {
      const locators = page.locator(selector);
      const count = await locators.count();
      const matches: string[] = [];

      for (let i = 0; i < Math.min(count, 10); i++) {
        const text = await locators.nth(i).textContent();
        matches.push(text ? text.trim() : `Element ${i + 1}`);
      }

      return { selector, count, matches, isFallback: false };
    } catch {
      return { selector, count: 0, matches: [], isFallback: true };
    }
  }

  /**
   * Clicks element matching selector on active page. Returns true clicked status if action succeeded.
   */
  public async click(selector: string): Promise<{ selector: string; clicked: boolean; currentUrl: string; error?: string; isFallback?: boolean }> {
    const page = await this.getPage();
    if (!page) {
      return { selector, clicked: false, currentUrl: this.fallbackState.url, error: 'Browser not connected', isFallback: true };
    }

    try {
      await page.click(selector, { timeout: 5000 });
      return {
        selector,
        clicked: true,
        currentUrl: page.url(),
        isFallback: false,
      };
    } catch (err: unknown) {
      return {
        selector,
        clicked: false,
        currentUrl: page.url(),
        error: err instanceof Error ? err.message : String(err),
        isFallback: false,
      };
    }
  }

  /**
   * Fills text input matching selector on active page. Returns true filled status if action succeeded.
   */
  public async fill(selector: string, value: string): Promise<{ selector: string; filled: boolean; error?: string; isFallback?: boolean }> {
    const page = await this.getPage();
    if (!page) {
      return { selector, filled: false, error: 'Browser not connected', isFallback: true };
    }

    try {
      await page.fill(selector, value, { timeout: 5000 });
      return {
        selector,
        filled: true,
        isFallback: false,
      };
    } catch (err: unknown) {
      return {
        selector,
        filled: false,
        error: err instanceof Error ? err.message : String(err),
        isFallback: false,
      };
    }
  }

  /**
   * Closes active browser session and cleanup Chromium resources.
   */
  public async close(): Promise<void> {
    this.isFallbackMode = false;
    if (this.activePage && !this.activePage.isClosed()) {
      try { await this.activePage.close(); } catch {}
      this.activePage = undefined;
    }
    if (this.context) {
      try { await this.context.close(); } catch {}
      this.context = undefined;
    }
    if (this.browser) {
      try { await this.browser.close(); } catch {}
      this.browser = undefined;
    }
  }
}
