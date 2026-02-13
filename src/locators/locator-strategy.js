/**
 * Smart Locator Strategy Module
 * Implements semantic locator selection with fallback logic
 */

export class LocatorStrategy {
  constructor(page, config = {}) {
    this.page = page;
    this.config = {
      timeout: config.timeout || 10000,
      retries: config.retries || 3,
      debug: config.debug || false
    };
  }

  /**
   * Get element using semantic locators with fallback strategy
   */
  async getElement(target) {
    const strategies = this._buildLocatorStrategies(target);
    
    for (let i = 0; i < strategies.length; i++) {
      const strategy = strategies[i];
      try {
        if (this.config.debug) {
          console.log(`[Locator] Trying strategy ${i + 1}: ${strategy.method}`);
        }
        
        const element = await strategy.locator;
        
        // Check if element exists
        const count = await element.count();
        if (count > 0) {
          if (this.config.debug) {
            console.log(`[Locator] Success with strategy: ${strategy.method}`);
          }
          return element.first();
        }
      } catch (error) {
        if (this.config.debug) {
          console.log(`[Locator] Strategy ${strategy.method} failed: ${error.message}`);
        }
        continue;
      }
    }
    
    throw new Error(`Unable to locate element with identifier: "${target.identifier}"`);
  }

  /**
   * Build locator strategies based on target information
   * Priority: role > label > text > placeholder > test-id > fallback
   */
  _buildLocatorStrategies(target) {
    const strategies = [];
    const identifier = target.identifier;
    const type = target.type;

    // Power-user escape hatch: allow raw CSS selectors in steps.
    // Examples:
    //   Click "css=.sidebar-trigger-custom"
    //   Click "button.sidebar-trigger-custom"
    // Useful for icon-only controls with no accessible name/text.
    const cssPrefix = 'css=';
    const rawCssSelector = identifier?.toLowerCase().startsWith(cssPrefix)
      ? identifier.slice(cssPrefix.length)
      : null;
    const looksLikeCssSelector = !!rawCssSelector || /[.#\[\]=:>]/.test(identifier);

    if (looksLikeCssSelector) {
      strategies.push({
        method: rawCssSelector ? 'CSS selector (raw via css=)' : 'CSS selector (raw)',
        locator: this.page.locator(rawCssSelector || identifier)
      });
    }

    // Strategy 1: getByRole (most semantic)
    if (type === 'button') {
      strategies.push({
        method: 'getByRole(button)',
        locator: this.page.getByRole('button', { name: identifier })
      });
    } else if (type === 'link') {
      strategies.push({
        method: 'getByRole(link)',
        locator: this.page.getByRole('link', { name: identifier })
      });
    } else if (type === 'heading') {
      strategies.push({
        method: 'getByRole(heading)',
        locator: this.page.getByRole('heading', { name: identifier })
      });
    }

    // Strategy 2: getByLabel (for inputs)
    if (type === 'input' || target.label) {
      strategies.push({
        method: 'getByLabel',
        locator: this.page.getByLabel(identifier, { exact: false })
      });
    }

    // Strategy 3: getByPlaceholder (for inputs)
    if (type === 'input') {
      strategies.push({
        method: 'getByPlaceholder',
        locator: this.page.getByPlaceholder(identifier, { exact: false })
      });
    }

    // Strategy 4: getByText (general purpose)
    strategies.push({
      method: 'getByText',
      locator: this.page.getByText(identifier, { exact: false })
    });

    // Strategy 5: getByTestId (if identifier looks like test-id)
    // Skip when the author provided an explicit CSS selector.
    if (!looksLikeCssSelector && (identifier.includes('-') || identifier.includes('_'))) {
      const testId = identifier.toLowerCase().replace(/\s+/g, '-');
      strategies.push({
        method: 'getByTestId',
        locator: this.page.getByTestId(testId)
      });
    }

    // Strategy 6: CSS selector with common patterns
    // Skip when the author provided an explicit CSS selector.
    if (!looksLikeCssSelector) {
      strategies.push({
        method: 'CSS selector (id)',
        locator: this.page.locator(`#${identifier.replace(/\s+/g, '-').toLowerCase()}`)
      });

      strategies.push({
        method: 'CSS selector (class)',
        locator: this.page.locator(`.${identifier.replace(/\s+/g, '-').toLowerCase()}`)
      });
    }

    // Strategy 7: Attribute-based selectors
    if (type === 'button') {
      strategies.push({
        method: 'button[type]',
        locator: this.page.locator(`button:has-text("${identifier}")`)
      });
    }

    if (type === 'input') {
      strategies.push({
        method: 'input[name]',
        locator: this.page.locator(`input[name*="${identifier.toLowerCase()}"]`)
      });
    }

    // Strategy 8: Fallback - any element containing text
    strategies.push({
      method: 'contains text',
      locator: this.page.locator(`*:has-text("${identifier}")`)
    });

    return strategies;
  }

  /**
   * Wait for element to be visible
   */
  async waitForElement(target, options = {}) {
    const timeout = options.timeout || this.config.timeout;
    const strategies = this._buildLocatorStrategies(target);

    // IMPORTANT: do not call getElement() here.
    // getElement() checks `count()` immediately and throws if nothing exists yet.
    // For "wait" flows we need Playwright's built-in waiting so the element can appear later.
    for (let i = 0; i < strategies.length; i++) {
      const strategy = strategies[i];

      try {
        if (this.config.debug) {
          console.log(`[Locator] Waiting with strategy ${i + 1}: ${strategy.method}`);
        }

        const locator = strategy.locator;
        const candidate = locator.first();

        // For inputs, prefer an editable element (avoid matching surrounding text spans/divs).
        if (target.type === 'input') {
          const editableDescendant = candidate.locator(
            'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"], [role="searchbox"], [role="spinbutton"]'
          );

          if (await editableDescendant.count() > 0) {
            await editableDescendant.first().waitFor({ state: 'visible', timeout });
            return editableDescendant.first();
          }
        }

        await candidate.waitFor({ state: 'visible', timeout });
        return candidate;
      } catch (error) {
        if (this.config.debug) {
          console.log(`[Locator] Wait strategy ${strategy.method} failed: ${error.message}`);
        }
        continue;
      }
    }

    throw new Error(`Unable to locate element with identifier: "${target.identifier}"`);
  }

  /**
   * Check if element exists (without throwing error)
   */
  async elementExists(target) {
    try {
      const element = await this.getElement(target);
      return (await element.count()) > 0;
    } catch {
      return false;
    }
  }

  /**
   * Get element text content
   */
  async getElementText(target) {
    const element = await this.getElement(target);
    return await element.textContent();
  }

  /**
   * Highlight element for debugging
   */
  async highlightElement(element) {
    if (this.config.debug) {
      await element.evaluate(el => {
        el.style.outline = '3px solid red';
        setTimeout(() => {
          el.style.outline = '';
        }, 1000);
      });
    }
  }
}