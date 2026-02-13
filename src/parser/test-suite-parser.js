/**
 * Test Suite Parser
 * Splits a test file into multiple test scenarios
 */

export class TestSuiteParser {
  constructor() {
    this.sectionPattern = /^###\s+Test Case:\s+(.+)$/i;
  }

  /**
   * Parse a test file into multiple test scenarios
   */
  parseTestSuite(fileContent) {
    const lines = fileContent.split('\n');
    const scenarios = [];
    let currentScenario = null;
    let lineNumber = 0;

    for (const line of lines) {
      lineNumber++;
      const trimmedLine = line.trim();

      // Check if line is a test case separator
      const match = trimmedLine.match(this.sectionPattern);
      
      if (match) {
        // Save previous scenario if exists
        if (currentScenario) {
          scenarios.push(currentScenario);
        }

        // Start new scenario
        currentScenario = {
          name: match[1].trim(),
          steps: [],
          startLine: lineNumber
        };
      } else if (currentScenario) {
        // Add step to current scenario (skip empty lines and comments)
        if (trimmedLine && !trimmedLine.startsWith('#')) {
          currentScenario.steps.push(trimmedLine);
        }
      } else {
        // Before any scenario marker, add to default scenario
        if (!scenarios.length || scenarios[0].name !== 'Default') {
          scenarios.unshift({
            name: 'Default',
            steps: [],
            startLine: 1
          });
        }
        if (trimmedLine && !trimmedLine.startsWith('#')) {
          scenarios[0].steps.push(trimmedLine);
        }
      }
    }

    // Add last scenario
    if (currentScenario) {
      scenarios.push(currentScenario);
    }

    // Filter out empty scenarios
    const validScenarios = scenarios.filter(s => s.steps.length > 0);

    return {
      hasMultipleScenarios: validScenarios.length > 1,
      scenarios: validScenarios,
      totalScenarios: validScenarios.length
    };
  }

  /**
   * Check if file contains test suite markers
   */
  isTestSuite(fileContent) {
    return this.sectionPattern.test(fileContent);
  }
}