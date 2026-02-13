/**
 * Hooks Parser
 * Parses and manages pre/post hooks for tests and suites
 */

export class HooksParser {
  constructor() {
    // Hook section markers
    this.hookPatterns = {
      preSuite: /^###\s+Pre-Suite$/i,
      postSuite: /^###\s+Post-Suite$/i,
      preTest: /^###\s+Pre-Test$/i,
      postTest: /^###\s+Post-Test$/i,
      testCase: /^###\s+Test Case:\s+(.+)$/i
    };
  }

  /**
   * Parse file content and extract hooks and test scenarios
   * @param {string} fileContent - Raw file content
   * @returns {object} Parsed hooks and scenarios
   */
  parseWithHooks(fileContent) {
    const lines = fileContent.split('\n');
    const hooks = {
      preSuite: [],
      postSuite: [],
      preTest: [],
      postTest: []
    };
    const scenarios = [];
    
    let currentSection = null;
    let currentScenario = null;
    let lineNumber = 0;

    for (const line of lines) {
      lineNumber++;
      const trimmedLine = line.trim();

      // Skip empty lines and comments (except hook markers which start with ###)
      if (!trimmedLine || (trimmedLine.startsWith('#') && !trimmedLine.startsWith('###'))) {
        continue;
      }

      // Check for hook markers
      if (this.hookPatterns.preSuite.test(trimmedLine)) {
        currentSection = 'preSuite';
        currentScenario = null;
        continue;
      }
      
      if (this.hookPatterns.postSuite.test(trimmedLine)) {
        currentSection = 'postSuite';
        currentScenario = null;
        continue;
      }
      
      if (this.hookPatterns.preTest.test(trimmedLine)) {
        currentSection = 'preTest';
        currentScenario = null;
        continue;
      }
      
      if (this.hookPatterns.postTest.test(trimmedLine)) {
        currentSection = 'postTest';
        currentScenario = null;
        continue;
      }

      // Check for test case marker
      const testCaseMatch = trimmedLine.match(this.hookPatterns.testCase);
      if (testCaseMatch) {
        // Save previous scenario if exists
        if (currentScenario) {
          scenarios.push(currentScenario);
        }

        // Start new scenario
        currentScenario = {
          name: testCaseMatch[1].trim(),
          steps: [],
          startLine: lineNumber
        };
        currentSection = 'testCase';
        continue;
      }

      // Add step to current section
      if (currentSection === 'preSuite') {
        hooks.preSuite.push(trimmedLine);
      } else if (currentSection === 'postSuite') {
        hooks.postSuite.push(trimmedLine);
      } else if (currentSection === 'preTest') {
        hooks.preTest.push(trimmedLine);
      } else if (currentSection === 'postTest') {
        hooks.postTest.push(trimmedLine);
      } else if (currentSection === 'testCase' && currentScenario) {
        currentScenario.steps.push(trimmedLine);
      }
    }

    // Add last scenario
    if (currentScenario) {
      scenarios.push(currentScenario);
    }

    // Filter out empty scenarios
    const validScenarios = scenarios.filter(s => s.steps.length > 0);

    return {
      hooks,
      scenarios: validScenarios,
      hasHooks: this._hasAnyHooks(hooks),
      hasMultipleScenarios: validScenarios.length > 1,
      totalScenarios: validScenarios.length
    };
  }

  /**
   * Check if file contains any hook markers
   */
  hasHooks(fileContent) {
    return Object.values(this.hookPatterns)
      .slice(0, 4) // Only check hook patterns, not testCase
      .some(pattern => pattern.test(fileContent));
  }

  /**
   * Check if parsed hooks contain any steps
   */
  _hasAnyHooks(hooks) {
    return hooks.preSuite.length > 0 ||
           hooks.postSuite.length > 0 ||
           hooks.preTest.length > 0 ||
           hooks.postTest.length > 0;
  }

  /**
   * Validate hook structure
   */
  validateHooks(hooks) {
    const errors = [];

    // Pre-Suite and Post-Suite should not contain browser-dependent steps if called outside browser context
    // This validation can be extended based on your needs

    return {
      valid: errors.length === 0,
      errors
    };
  }
}