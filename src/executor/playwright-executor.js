/**
 * Playwright Executor Module
 * Executes intent JSON using Playwright browser automation
 */

import { chromium } from '@playwright/test';
import { LocatorStrategy } from '../locators/locator-strategy.js';
import { expect } from '@playwright/test';

export class PlaywrightExecutor {
  constructor(config = {}) {
    this.config = {
      headless: config.headless !== undefined ? config.headless : false,
      slowMo: config.slowMo || 500,
      timeout: config.timeout || 10000,
      viewport: config.viewport || { width: 1280, height: 720 },
      failFast: config.failFast !== undefined ? config.failFast : true,
      screenshotOnFailure: config.screenshotOnFailure !== undefined ? config.screenshotOnFailure : true,
      screenshotPath: config.screenshotPath || './reports/screenshots',
      debug: config.debug || false
    };
    
    this.browser = null;
    this.context = null;
    this.page = null;
    this.locatorStrategy = null;
    this.executionResults = [];
  }

  /**
   * Initialize browser and context
   */
  async initialize() {
    if (this.config.debug) {
      console.log('[Executor] Initializing browser...');
    }
    
    this.browser = await chromium.launch({
      headless: this.config.headless,
      slowMo: this.config.slowMo
    });
    
    this.context = await this.browser.newContext({
      viewport: this.config.viewport
    });
    
    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(this.config.timeout);
    
    this.locatorStrategy = new LocatorStrategy(this.page, {
      timeout: this.config.timeout,
      debug: this.config.debug
    });
    
    if (this.config.debug) {
      console.log('[Executor] Browser initialized successfully');
    }
  }

  /**
   * Execute a list of intents
   */
  async executeIntents(intents) {
    if (!this.browser) {
      await this.initialize();
    }

    const results = {
      totalSteps: intents.length,
      passedSteps: 0,
      failedSteps: 0,
      skippedSteps: 0,
      executionTime: 0,
      steps: []
    };

    const startTime = Date.now();

    for (const intent of intents) {
      const stepResult = await this.executeIntent(intent);
      results.steps.push(stepResult);

      if (stepResult.status === 'passed') {
        results.passedSteps++;
        console.log(`      ✓ Step ${stepResult.stepNumber}: ${stepResult.rawText}`);
      } else if (stepResult.status === 'failed') {
        results.failedSteps++;
        console.log(`      ✗ Step ${stepResult.stepNumber}: ${stepResult.rawText}`);
        console.log(`        Error: ${stepResult.error}`);
        if (stepResult.screenshot) {
          console.log('        📸 Screenshot captured');
        }

        if (this.config.failFast) {
          console.log('      ⚠️  Fail-fast enabled - stopping execution\n');
          break;
        }
      } else if (stepResult.status === 'skipped') {
        results.skippedSteps++;
        console.log(`      ⊘ Step ${stepResult.stepNumber}: ${stepResult.rawText} (skipped)`);
      }
    }

    results.executionTime = Date.now() - startTime;
    this.executionResults = results;

    return results;
  }

  /**
   * Execute a single intent
   */
  async executeIntent(intent) {
    const stepResult = {
      stepNumber: intent.stepNumber,
      action: intent.action,
      rawText: intent.rawText,
      status: 'pending',
      startTime: Date.now(),
      endTime: null,
      duration: null,
      error: null,
      screenshot: null
    };

    try {
      if (this.config.debug) {
        console.log(`\n[Executor] Executing step ${intent.stepNumber}: ${intent.rawText}`);
      }

      switch (intent.action) {
        case 'open':
          await this._executeOpen(intent);
          break;
        case 'type':
          await this._executeType(intent);
          break;
        case 'click':
          await this._executeClick(intent);
          break;
        case 'verify':
          await this._executeVerify(intent);
          break;
        case 'wait':
          await this._executeWait(intent);
          break;
        default:
          throw new Error(`Unsupported action: ${intent.action}`);
      }

      stepResult.status = 'passed';
      
      if (this.config.debug) {
        console.log(`[Executor] Step ${intent.stepNumber} passed`);
      }

    } catch (error) {
      stepResult.status = 'failed';
      stepResult.error = error.message;

      // Capture screenshot on failure
      if (this.config.screenshotOnFailure) {
        stepResult.screenshot = await this._captureScreenshot(intent.stepNumber);
      }
    } finally {
      stepResult.endTime = Date.now();
      stepResult.duration = stepResult.endTime - stepResult.startTime;
    }

    return stepResult;
  }

  /**
   * Execute OPEN action
   */
  async _executeOpen(intent) {
    await this.page.goto(intent.url, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle', { timeout: this.config.timeout });
  }

  /**
   * Execute TYPE action
   */
  async _executeType(intent) {
    const value = intent.value ?? '';
    const identifier = intent?.target?.identifier ?? '';
    const otpHint = /otp|verification code/i.test(identifier) || /otp|verification code/i.test(intent.rawText || '');

    // Special handling: OTP widgets are often 4-8 separate single-character inputs.
    // If the author writes: Enter "123456" into "otp", try to fan-out across OTP inputs.
    if (otpHint && value.length > 1) {
      const otpInputs = this.page.locator('input.login-otp-input, input[id^="otp" i]');
      await otpInputs.first().waitFor({ state: 'visible', timeout: this.config.timeout });

      const otpCount = await otpInputs.count();
      if (otpCount > 1) {
        const digits = value.split('');
        const fillCount = Math.min(digits.length, otpCount);

        for (let i = 0; i < fillCount; i++) {
          await otpInputs.nth(i).fill(digits[i]);
        }

        // If digits exceed the number of visible otp inputs, type remaining digits.
        if (digits.length > otpCount) {
          await otpInputs.nth(otpCount - 1).focus();
          await this.page.keyboard.type(digits.slice(otpCount).join(''));
        }

        return;
      }
    }

    const element = await this.locatorStrategy.waitForElement(intent.target);

    if (this.config.debug) {
      await this.locatorStrategy.highlightElement(element);
    }

    await element.clear();
    await element.fill(value);
  }

  /**
   * Execute CLICK action
   */
  async _executeClick(intent) {
    const element = await this.locatorStrategy.waitForElement(intent.target);

    if (this.config.debug) {
      await this.locatorStrategy.highlightElement(element);
    }

    try {
      await element.click();
      return;
    } catch (error) {
      const message = String(error?.message || '');

      // Common in Ant Design Select/Dropdown:
      // a placeholder <span> is matched by text, but a nested <input role="combobox">
      // intercepts pointer events, so Playwright retries until timeout.
      const maybePointerInterception =
        /intercepts pointer events/i.test(message) || /Timeout\s+\d+ms\s+exceeded/i.test(message);

      if (!maybePointerInterception) {
        throw error;
      }

      // Fallback #1: force click the resolved element (often enough for bubbling handlers)
      try {
        await element.click({ force: true });
        return;
      } catch {
        // continue
      }

      // Fallback #2: click a likely interactive ancestor (button/combobox/input)
      try {
        const interactiveAncestor = element
          .locator('xpath=ancestor-or-self::*[self::button or self::input or @role="button" or @role="combobox"]')
          .first();

        if (await interactiveAncestor.count() > 0) {
          await interactiveAncestor.click({ force: true });
          return;
        }
      } catch {
        // continue
      }

      // Fallback #3: Ant Design select wrapper/selector
      try {
        const antSelect = element
          .locator('xpath=ancestor-or-self::div[contains(@class,"ant-select") or contains(@class,"ant-select-selector")]')
          .first();

        if (await antSelect.count() > 0) {
          await antSelect.click({ force: true });
          return;
        }
      } catch {
        // continue
      }

      throw error;
    }
  }

  /**
   * Execute VERIFY action
   */
  async _executeVerify(intent) {
    const element = await this.locatorStrategy.getElement(intent.target);

    switch (intent.verifyType) {
      case 'visible':
        await expect(element).toBeVisible({ timeout: this.config.timeout });
        break;
        
      case 'exists':
        const count = await element.count();
        if (count === 0) {
          throw new Error(`Element "${intent.target.identifier}" does not exist`);
        }
        break;
        
      case 'contains':
        const text = await this.locatorStrategy.getElementText(intent.target);
        if (!text.includes(intent.expectedValue)) {
          throw new Error(
            `Expected text to contain "${intent.expectedValue}", but got "${text}"`
          );
        }
        break;
        
      case 'equals':
        const actualText = await this.locatorStrategy.getElementText(intent.target);
        if (actualText.trim() !== intent.expectedValue.trim()) {
          throw new Error(
            `Expected text to equal "${intent.expectedValue}", but got "${actualText}"`
          );
        }
        break;
        
      default:
        throw new Error(`Unsupported verify type: ${intent.verifyType}`);
    }
  }

  /**
   * Execute WAIT action
   */
  async _executeWait(intent) {
    if (intent.waitDuration) {
      // Wait for specific duration
      await this.page.waitForTimeout(intent.waitDuration);
    } else if (intent.target) {
      // Wait for element to appear
      await this.locatorStrategy.waitForElement(intent.target);
    } else {
      throw new Error('Wait action requires either waitDuration or target');
    }
  }

  /**
   * Capture screenshot on failure
   */
  async _captureScreenshot(stepNumber) {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `step-${stepNumber}-${timestamp}.png`;
      const path = `${this.config.screenshotPath}/${filename}`;
      
      await this.page.screenshot({ path, fullPage: true });
      
      if (this.config.debug) {
        console.log(`[Executor] Screenshot saved: ${path}`);
      }
      
      return path;
    } catch (error) {
      console.error('[Executor] Failed to capture screenshot:', error.message);
      return null;
    }
  }

  /**
   * Get execution results
   */
  getResults() {
    return this.executionResults;
  }

  /**
   * Cleanup and close browser
   */
  async cleanup() {
    if (this.config.debug) {
      console.log('[Executor] Cleaning up browser...');
    }
    
    if (this.page) {
      await this.page.close();
    }
    if (this.context) {
      await this.context.close();
    }
    if (this.browser) {
      await this.browser.close();
    }
    
    if (this.config.debug) {
      console.log('[Executor] Cleanup complete');
    }
  }
}