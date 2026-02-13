/**
 * Main Entry Point for Plain Language Automation Framework
 * Orchestrates the complete automation flow
 */

import fs from 'fs';
import path from 'path';
import { NLPParser } from './parser/nlp-parser.js';
import { PlaywrightExecutor } from './executor/playwright-executor.js';
import { Reporter } from './reporter/reporter.js';
import { ConfigManager } from './config/config-manager.js';
import { TestSuiteParser } from './parser/test-suite-parser.js';
import { HooksParser } from './parser/hooks-parser.js';

export class AutomationFramework {
  constructor(config = {}) {
    this.configManager = new ConfigManager(config);
    this.config = this.configManager.getConfig();
    
    this.parser = new NLPParser({
      strict: this.config.parser.strict,
      debug: this.config.debug,
      baseDir: process.cwd()
    });
    
    this.suiteParser = new TestSuiteParser();
    this.hooksParser = new HooksParser();
    
    this.executor = new PlaywrightExecutor({
      headless: this.config.browser.headless,
      slowMo: this.config.browser.slowMo,
      timeout: this.config.browser.timeout,
      viewport: this.config.browser.viewport,
      failFast: this.config.execution.failFast,
      screenshotOnFailure: this.config.execution.screenshotOnFailure,
      screenshotPath: this.config.execution.screenshotPath,
      debug: this.config.debug
    });
    
    this.reporter = new Reporter({
      outputPath: this.config.reporter.outputPath,
      generateJSON: this.config.reporter.generateJSON,
      generateHTML: this.config.reporter.generateHTML,
      debug: this.config.debug
    });
  }

  /**
   * Run automation test from plain text steps
   */
  async run(testSteps, metadata = {}) {
    // Print test header
    console.log('\n' + '='.repeat(60));
    console.log('🧪 RUNNING TEST');
    console.log('='.repeat(60));
    if (metadata.testName) {
      console.log(`Test Name: ${metadata.testName}`);
    }
    console.log('='.repeat(60) + '\n');

    if (this.config.debug) {
      this.configManager.print();
    }

    try {
      // Step 1: Parse test steps
      console.log('📝 PARSING TEST STEPS');
      const baseDir = metadata.sourceFile ? path.dirname(metadata.sourceFile) : process.cwd();
      const parseResults = this.parser.parseSteps(testSteps, baseDir);
      
      console.log(`   ✅ Successfully parsed ${parseResults.parsedSteps}/${parseResults.totalSteps} steps`);
      
      if (parseResults.failedSteps > 0) {
        console.log(`   ⚠️  ${parseResults.failedSteps} steps failed to parse`);
        parseResults.errors.forEach(err => {
          console.log(`      Step ${err.stepNumber}: ${err.error}`);
        });
      }

      if (parseResults.intents.length === 0) {
        throw new Error('No valid steps to execute');
      }

      // Dry-run mode: only parse, don't execute
      if (this.config.dryRun) {
        console.log('\n🔍 DRY-RUN MODE: Skipping execution\n');
        console.log('Parsed Intents:');
        console.log(JSON.stringify(parseResults.intents, null, 2));
        return { parseResults, dryRun: true };
      }

      // Step 2: Execute intents
      console.log('\n⚡ EXECUTING AUTOMATION');
      console.log(`   🌐 Launching browser...`);
      await this.executor.initialize();
      console.log(`   🎯 Running ${parseResults.intents.length} test steps...`);
      
      const executionResults = await this.executor.executeIntents(parseResults.intents);
      
      console.log(`   ✅ Automation complete - ${executionResults.passedSteps}/${executionResults.totalSteps} steps passed`);

      // Step 3: Generate report
      console.log('\n📊 GENERATING REPORTS');
      const reportData = await this.reporter.generateReport(
        executionResults,
        parseResults,
        metadata
      );
      
      console.log(`   ✅ Reports saved successfully:`);
      if (reportData.filePaths.json) {
        console.log(`      📄 JSON Report: ${reportData.filePaths.json}`);
      }
      if (reportData.filePaths.html) {
        console.log(`      🌐 HTML Report: ${reportData.filePaths.html}`);
      }

      // Print summary
      this.reporter.printSummary(executionResults);

      return {
        parseResults,
        executionResults,
        reportData
      };

    } catch (error) {
      console.error('\n❌ Fatal Error:', error.message);
      if (this.config.debug) {
        console.error(error.stack);
      }
      throw error;
    } finally {
      // Cleanup
      await this.executor.cleanup();
    }
  }

  /**
   * Extract test/suite name from first line of file (if it's a comment)
   */
  _extractNameFromFile(testContent) {
    const lines = testContent.trim().split('\n');
    if (lines.length > 0) {
      const firstLine = lines[0].trim();
      // Check if first line is a comment
      if (firstLine.startsWith('#')) {
        // Remove the # and trim whitespace
        return firstLine.substring(1).trim();
      }
    }
    return null;
  }

  /**
   * Run automation from file (supports single test or test suite with hooks)
   */
  async runFromFile(filePath, metadata = {}) {
    console.log(`📂 Loading test steps from: ${filePath}\n`);
    
    if (!fs.existsSync(filePath)) {
      throw new Error(`Test file not found: ${filePath}`);
    }

    const testContent = fs.readFileSync(filePath, 'utf-8');
    
    // Extract name from first line if not provided via metadata
    const extractedName = this._extractNameFromFile(testContent);
    const testName = metadata.testName || extractedName || path.basename(filePath, path.extname(filePath));
    
    // Check if file contains hooks
    const hasHooks = this.hooksParser.hasHooks(testContent);
    
    if (hasHooks) {
      // Parse with hooks
      const parsedData = this.hooksParser.parseWithHooks(testContent);
      
      if (parsedData.hasMultipleScenarios) {
        // Test suite with hooks
        return await this.runTestSuiteWithHooks(parsedData, filePath, { ...metadata, testName });
      } else {
        // Single test with hooks
        return await this.runTestWithHooks(parsedData, filePath, { ...metadata, testName });
      }
    } else {
      // Legacy support: Check if file contains test suite markers (old format without hooks)
      const suiteInfo = this.suiteParser.parseTestSuite(testContent);
      
      if (suiteInfo.hasMultipleScenarios) {
        return await this.runTestSuite(suiteInfo, filePath, { ...metadata, testName });
      } else {
        // Single test case (old format)
        const fileMetadata = {
          testName,
          sourceFile: filePath,
          ...metadata
        };
        return await this.run(testContent, fileMetadata);
      }
    }
  }

  /**
   * Run multiple test scenarios from a test suite
   */
  async runTestSuite(suiteInfo, filePath, metadata = {}) {
    const suiteResults = {
      suiteName: metadata.testName || path.basename(filePath, path.extname(filePath)),
      sourceFile: filePath,
      totalScenarios: suiteInfo.totalScenarios,
      passedScenarios: 0,
      failedScenarios: 0,
      scenarios: [],
      totalExecutionTime: 0,
      startTime: Date.now()
    };

    // Print test suite header
    console.log('\n' + '='.repeat(60));
    console.log('🧪 RUNNING TEST SUITE');
    console.log('='.repeat(60));
    console.log(`Suite Name:      ${suiteResults.suiteName}`);
    console.log(`Total Scenarios: ${suiteInfo.totalScenarios}`);
    console.log('='.repeat(60) + '\n');

    // Initialize browser once for all scenarios
    await this.executor.initialize();

    for (let i = 0; i < suiteInfo.scenarios.length; i++) {
      const scenario = suiteInfo.scenarios[i];
      const scenarioNumber = i + 1;

      console.log(`\n📌 Scenario ${scenarioNumber}/${suiteInfo.totalScenarios}: ${scenario.name}`);
      console.log('-'.repeat(60));

      try {
        const testSteps = scenario.steps.join('\n');
        
        // Parse steps
        const parseResults = this.parser.parseSteps(testSteps);
        console.log(`   📝 Parsed ${parseResults.parsedSteps}/${parseResults.totalSteps} steps`);

        if (parseResults.intents.length === 0) {
          throw new Error('No valid steps to execute');
        }

        // Execute (reuse existing browser)
        const executionResults = await this.executor.executeIntents(parseResults.intents);
        
        // Determine scenario status
        const scenarioStatus = executionResults.failedSteps === 0 ? 'PASSED' : 'FAILED';
        
        if (scenarioStatus === 'PASSED') {
          suiteResults.passedScenarios++;
          console.log(`   ✅ PASSED - All ${executionResults.totalSteps} steps executed successfully`);
        } else {
          suiteResults.failedScenarios++;
          console.log(`   ❌ FAILED - ${executionResults.passedSteps}/${executionResults.totalSteps} steps passed, ${executionResults.failedSteps} failed`);
        }

        // Store scenario result
        suiteResults.scenarios.push({
          name: scenario.name,
          status: scenarioStatus,
          parseResults,
          executionResults
        });

      } catch (error) {
        console.log(`   ❌ Scenario FAILED: ${error.message}`);
        suiteResults.failedScenarios++;
        suiteResults.scenarios.push({
          name: scenario.name,
          status: 'FAILED',
          error: error.message
        });
      }
    }

    // Cleanup browser
    await this.executor.cleanup();

    suiteResults.totalExecutionTime = Date.now() - suiteResults.startTime;

    // Print suite summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 TEST SUITE SUMMARY');
    console.log('='.repeat(60));
    console.log(`Suite Name:    ${suiteResults.suiteName}`);
    console.log(`Total Scenarios: ${suiteResults.totalScenarios}`);
    console.log(`✅ Passed:      ${suiteResults.passedScenarios}`);
    console.log(`❌ Failed:      ${suiteResults.failedScenarios}`);
    console.log(`⏱️  Duration:    ${(suiteResults.totalExecutionTime / 1000).toFixed(2)}s`);
    console.log(`📈 Success:     ${((suiteResults.passedScenarios / suiteResults.totalScenarios) * 100).toFixed(1)}%`);
    console.log('='.repeat(60) + '\n');

    // Generate consolidated report
    await this._generateSuiteReport(suiteResults, metadata);

    return suiteResults;
  }

  /**
   * Run single test with hooks support
   */
  async runTestWithHooks(parsedData, filePath, metadata = {}) {
    const testName = metadata.testName || path.basename(filePath, path.extname(filePath));
    
    // Print test header
    console.log('\n' + '='.repeat(60));
    console.log('🧪 RUNNING TEST (With Hooks)');
    console.log('='.repeat(60));
    console.log(`Test Name: ${testName}`);
    console.log('='.repeat(60) + '\n');

    let allResults = {
      testName,
      sourceFile: filePath,
      hooks: {
        preSuite: { executed: false, results: null },
        preTest: { executed: false, results: null },
        postTest: { executed: false, results: null },
        postSuite: { executed: false, results: null }
      },
      test: null,
      startTime: Date.now(),
      totalExecutionTime: 0
    };

    try {
      // Initialize browser
      await this.executor.initialize();

      // Execute Pre-Suite hook (if present)
      if (parsedData.hooks.preSuite.length > 0) {
        console.log('🪝 EXECUTING PRE-SUITE HOOK');
        allResults.hooks.preSuite.results = await this._executeHook(parsedData.hooks.preSuite, 'Pre-Suite');
        allResults.hooks.preSuite.executed = true;
      }

      // Execute Pre-Test hook (if present)
      if (parsedData.hooks.preTest.length > 0) {
        console.log('\n🪝 EXECUTING PRE-TEST HOOK');
        allResults.hooks.preTest.results = await this._executeHook(parsedData.hooks.preTest, 'Pre-Test');
        allResults.hooks.preTest.executed = true;
      }

      // Execute main test
      console.log('\n⚡ EXECUTING MAIN TEST');
      const testSteps = parsedData.scenarios.length > 0 
        ? parsedData.scenarios[0].steps.join('\n')
        : '';

      if (testSteps) {
        const parseResults = this.parser.parseSteps(testSteps);
        console.log(`   📝 Parsed ${parseResults.parsedSteps}/${parseResults.totalSteps} steps`);

        if (parseResults.intents.length > 0) {
          const executionResults = await this.executor.executeIntents(parseResults.intents);
          console.log(`   ✅ Test complete - ${executionResults.passedSteps}/${executionResults.totalSteps} steps passed`);

          allResults.test = {
            parseResults,
            executionResults,
            status: executionResults.failedSteps === 0 ? 'PASSED' : 'FAILED'
          };
        }
      }

      // Execute Post-Test hook (if present)
      if (parsedData.hooks.postTest.length > 0) {
        console.log('\n🪝 EXECUTING POST-TEST HOOK');
        allResults.hooks.postTest.results = await this._executeHook(parsedData.hooks.postTest, 'Post-Test');
        allResults.hooks.postTest.executed = true;
      }

      // Execute Post-Suite hook (if present)
      if (parsedData.hooks.postSuite.length > 0) {
        console.log('\n🪝 EXECUTING POST-SUITE HOOK');
        allResults.hooks.postSuite.results = await this._executeHook(parsedData.hooks.postSuite, 'Post-Suite');
        allResults.hooks.postSuite.executed = true;
      }

    } catch (error) {
      console.error(`\n❌ Test execution failed: ${error.message}`);
      allResults.error = error.message;
    } finally {
      await this.executor.close();
    }

    allResults.totalExecutionTime = Date.now() - allResults.startTime;

    // Print summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 TEST SUMMARY');
    console.log('='.repeat(60));
    console.log(`Test Name: ${testName}`);
    if (allResults.test) {
      console.log(`Status:    ${allResults.test.status}`);
      console.log(`Steps:     ${allResults.test.executionResults.passedSteps}/${allResults.test.executionResults.totalSteps} passed`);
    }
    console.log(`Duration:  ${(allResults.totalExecutionTime / 1000).toFixed(2)}s`);
    console.log('='.repeat(60) + '\n');

    // Generate report
    console.log('\n📊 GENERATING REPORTS');
    const reportData = await this.reporter.generateReport(
      allResults.test?.parseResults || { intents: [], totalSteps: 0, parsedSteps: 0, failedSteps: 0, errors: [] },
      allResults.test?.executionResults || { results: [], totalSteps: 0, passedSteps: 0, failedSteps: 0, skippedSteps: 0 },
      { ...metadata, testName, withHooks: true, hookResults: allResults.hooks }
    );

    console.log(`   📄 JSON Report: ${reportData.jsonPath || 'Not generated'}`);
    console.log(`   🌐 HTML Report: ${reportData.htmlPath || 'Not generated'}\n`);

    return allResults;
  }

  /**
   * Run test suite with hooks support
   */
  async runTestSuiteWithHooks(parsedData, filePath, metadata = {}) {
    const suiteName = metadata.testName || path.basename(filePath, path.extname(filePath));
    
    const suiteResults = {
      suiteName,
      sourceFile: filePath,
      totalScenarios: parsedData.totalScenarios,
      passedScenarios: 0,
      failedScenarios: 0,
      scenarios: [],
      hooks: {
        preSuite: { executed: false, results: null },
        preTest: { executed: false, count: 0 },
        postTest: { executed: false, count: 0 },
        postSuite: { executed: false, results: null }
      },
      totalExecutionTime: 0,
      startTime: Date.now()
    };

    // Print test suite header
    console.log('\n' + '='.repeat(60));
    console.log('🧪 RUNNING TEST SUITE (With Hooks)');
    console.log('='.repeat(60));
    console.log(`Suite Name:      ${suiteName}`);
    console.log(`Total Scenarios: ${parsedData.totalScenarios}`);
    console.log('='.repeat(60) + '\n');

    try {
      // Initialize browser once for all scenarios
      await this.executor.initialize();

      // Execute Pre-Suite hook (once before all scenarios)
      if (parsedData.hooks.preSuite.length > 0) {
        console.log('🪝 EXECUTING PRE-SUITE HOOK');
        suiteResults.hooks.preSuite.results = await this._executeHook(parsedData.hooks.preSuite, 'Pre-Suite');
        suiteResults.hooks.preSuite.executed = true;
        console.log('');
      }

      // Execute each scenario
      for (let i = 0; i < parsedData.scenarios.length; i++) {
        const scenario = parsedData.scenarios[i];
        const scenarioNumber = i + 1;

        console.log(`\n📌 Scenario ${scenarioNumber}/${parsedData.totalScenarios}: ${scenario.name}`);
        console.log('-'.repeat(60));

        try {
          // Execute Pre-Test hook (before each scenario)
          if (parsedData.hooks.preTest.length > 0) {
            console.log('🪝 Executing Pre-Test Hook');
            await this._executeHook(parsedData.hooks.preTest, 'Pre-Test');
            suiteResults.hooks.preTest.executed = true;
            suiteResults.hooks.preTest.count++;
          }

          // Parse and execute scenario
          const testSteps = scenario.steps.join('\n');
          const parseResults = this.parser.parseSteps(testSteps);
          console.log(`   📝 Parsed ${parseResults.parsedSteps}/${parseResults.totalSteps} steps`);

          if (parseResults.intents.length === 0) {
            throw new Error('No valid steps to execute');
          }

          const executionResults = await this.executor.executeIntents(parseResults.intents);
          
          const scenarioStatus = executionResults.failedSteps === 0 ? 'PASSED' : 'FAILED';
          
          if (scenarioStatus === 'PASSED') {
            suiteResults.passedScenarios++;
            console.log(`   ✅ PASSED - All ${executionResults.totalSteps} steps executed successfully`);
          } else {
            suiteResults.failedScenarios++;
            console.log(`   ✗ FAILED - ${executionResults.passedSteps}/${executionResults.totalSteps} steps passed, ${executionResults.failedSteps} failed`);
          }

          // Execute Post-Test hook (after each scenario)
          if (parsedData.hooks.postTest.length > 0) {
            console.log('🪝 Executing Post-Test Hook');
            await this._executeHook(parsedData.hooks.postTest, 'Post-Test');
            suiteResults.hooks.postTest.executed = true;
            suiteResults.hooks.postTest.count++;
          }

          suiteResults.scenarios.push({
            name: scenario.name,
            status: scenarioStatus,
            parseResults,
            executionResults
          });

        } catch (error) {
          console.log(`   ✗ Scenario FAILED: ${error.message}`);
          suiteResults.failedScenarios++;
          suiteResults.scenarios.push({
            name: scenario.name,
            status: 'FAILED',
            error: error.message
          });
        }
      }

      // Execute Post-Suite hook (once after all scenarios)
      if (parsedData.hooks.postSuite.length > 0) {
        console.log('\n🪝 EXECUTING POST-SUITE HOOK');
        suiteResults.hooks.postSuite.results = await this._executeHook(parsedData.hooks.postSuite, 'Post-Suite');
        suiteResults.hooks.postSuite.executed = true;
      }

    } catch (error) {
      console.error(`\n❌ Suite execution failed: ${error.message}`);
      suiteResults.error = error.message;
    } finally {
      await this.executor.close();
    }

    suiteResults.totalExecutionTime = Date.now() - suiteResults.startTime;

    // Print suite summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 TEST SUITE SUMMARY');
    console.log('='.repeat(60));
    console.log(`Suite Name:    ${suiteResults.suiteName}`);
    console.log(`Total Scenarios: ${suiteResults.totalScenarios}`);
    console.log(`✅ Passed:      ${suiteResults.passedScenarios}`);
    console.log(`✗ Failed:      ${suiteResults.failedScenarios}`);
    console.log(`⏱️  Duration:    ${(suiteResults.totalExecutionTime / 1000).toFixed(2)}s`);
    console.log(`📈 Success:     ${((suiteResults.passedScenarios / suiteResults.totalScenarios) * 100).toFixed(1)}%`);
    console.log('='.repeat(60) + '\n');

    // Generate consolidated suite report
    await this._generateSuiteReport(suiteResults, metadata);

    return suiteResults;
  }

  /**
   * Execute a hook (pre/post test/suite)
   */
  async _executeHook(hookSteps, hookName) {
    const stepsText = hookSteps.join('\n');
    const parseResults = this.parser.parseSteps(stepsText);
    
    console.log(`   📝 ${hookName}: Parsed ${parseResults.parsedSteps}/${parseResults.totalSteps} steps`);

    if (parseResults.intents.length === 0) {
      console.log(`   ⚠️  ${hookName}: No valid steps to execute`);
      return { parseResults, executionResults: null };
    }

    const executionResults = await this.executor.executeIntents(parseResults.intents);
    
    if (executionResults.failedSteps === 0) {
      console.log(`   ✅ ${hookName}: All ${executionResults.totalSteps} steps passed`);
    } else {
      console.log(`   ⚠️  ${hookName}: ${executionResults.passedSteps}/${executionResults.totalSteps} steps passed, ${executionResults.failedSteps} failed`);
    }

    return { parseResults, executionResults };
  }

  /**
   * Generate readable date-time string for filenames
   */
  _getDateTimeString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    
    return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}`;
  }

  /**
   * Generate consolidated report for test suite
   */
  async _generateSuiteReport(suiteResults, metadata) {
    console.log('\n📊 GENERATING SUITE REPORT');
    
    // Ensure directory exists
    if (!fs.existsSync(this.config.reporter.outputPath)) {
      fs.mkdirSync(this.config.reporter.outputPath, { recursive: true });
    }
    
    // Clean old suite reports before generating new one
    this._cleanOldSuiteReports();
    
    const dateTime = this._getDateTimeString();
    
    const report = {
      ...suiteResults,
      metadata: {
        timestamp: new Date().toISOString(),
        environment: metadata.environment || 'development',
        ...metadata
      }
    };
    
    // Generate JSON report
    const jsonPath = `${this.config.reporter.outputPath}/test-suite-report-${dateTime}.json`;
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
    
    // Generate HTML report
    const htmlPath = `${this.config.reporter.outputPath}/test-suite-report-${dateTime}.html`;
    const htmlContent = this._buildSuiteHTMLReport(report);
    fs.writeFileSync(htmlPath, htmlContent);
    
    console.log(`   ✅ Reports saved successfully:`);
    console.log(`      📄 JSON Report: ${jsonPath}`);
    console.log(`      🌐 HTML Report: ${htmlPath}\n`);
  }

  /**
   * Build HTML report for test suite
   */
  _buildSuiteHTMLReport(report) {
    const { suiteName, totalScenarios, passedScenarios, failedScenarios, scenarios, totalExecutionTime, metadata } = report;
    const successRate = ((passedScenarios / totalScenarios) * 100).toFixed(1);
    const duration = (totalExecutionTime / 1000).toFixed(2);
    
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Test Suite Report - ${suiteName}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
            background: #f5f7fa;
            color: #333;
            padding: 20px;
            line-height: 1.6;
        }
        
        .container {
            max-width: 1400px;
            margin: 0 auto;
            background: white;
            border-radius: 8px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            overflow: hidden;
        }
        
        .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 30px;
        }
        
        .header h1 {
            font-size: 28px;
            margin-bottom: 10px;
        }
        
        .header .subtitle {
            opacity: 0.9;
            font-size: 14px;
        }
        
        .summary {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 20px;
            padding: 30px;
            background: #f8f9fa;
            border-bottom: 2px solid #e9ecef;
        }
        
        .summary-card {
            background: white;
            padding: 20px;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.05);
        }
        
        .summary-card .label {
            font-size: 12px;
            text-transform: uppercase;
            color: #6c757d;
            margin-bottom: 8px;
            font-weight: 600;
        }
        
        .summary-card .value {
            font-size: 32px;
            font-weight: bold;
            color: #212529;
        }
        
        .summary-card.success .value {
            color: #28a745;
        }
        
        .summary-card.danger .value {
            color: #dc3545;
        }
        
        .summary-card.info .value {
            color: #17a2b8;
        }
        
        .scenarios {
            padding: 30px;
        }
        
        .scenarios h2 {
            font-size: 22px;
            margin-bottom: 20px;
            color: #212529;
        }
        
        .scenario {
            background: white;
            border: 1px solid #dee2e6;
            border-radius: 8px;
            margin-bottom: 20px;
            overflow: hidden;
        }
        
        .scenario-header {
            padding: 20px;
            background: #f8f9fa;
            border-bottom: 1px solid #dee2e6;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        
        .scenario-header.passed {
            background: #d4edda;
            border-bottom-color: #c3e6cb;
        }
        
        .scenario-header.failed {
            background: #f8d7da;
            border-bottom-color: #f5c6cb;
        }
        
        .scenario-title {
            font-size: 18px;
            font-weight: 600;
            color: #212529;
        }
        
        .scenario-status {
            padding: 6px 12px;
            border-radius: 4px;
            font-size: 12px;
            font-weight: 600;
            text-transform: uppercase;
        }
        
        .scenario-status.passed {
            background: #28a745;
            color: white;
        }
        
        .scenario-status.failed {
            background: #dc3545;
            color: white;
        }
        
        .scenario-body {
            padding: 20px;
        }
        
        .scenario-stats {
            display: flex;
            gap: 20px;
            margin-bottom: 15px;
            font-size: 14px;
        }
        
        .scenario-stats .stat {
            display: flex;
            align-items: center;
            gap: 5px;
        }
        
        .scenario-stats .stat .icon {
            font-size: 16px;
        }
        
        .error-message {
            background: #fff3cd;
            border: 1px solid #ffc107;
            border-radius: 4px;
            padding: 12px;
            margin-top: 10px;
            font-size: 14px;
            color: #856404;
        }
        
        .steps-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 15px;
        }
        
        .steps-table th,
        .steps-table td {
            padding: 10px;
            text-align: left;
            border-bottom: 1px solid #dee2e6;
        }
        
        .steps-table th {
            background: #f8f9fa;
            font-weight: 600;
            font-size: 12px;
            text-transform: uppercase;
            color: #6c757d;
        }
        
        .steps-table tr:last-child td {
            border-bottom: none;
        }
        
        .step-status {
            display: inline-block;
            width: 20px;
            height: 20px;
            border-radius: 50%;
            text-align: center;
            line-height: 20px;
            font-size: 12px;
        }
        
        .step-status.passed {
            background: #28a745;
            color: white;
        }
        
        .step-status.failed {
            background: #dc3545;
            color: white;
        }
        
        .step-status.skipped {
            background: #ffc107;
            color: white;
        }
        
        .screenshot-link {
            color: #667eea;
            text-decoration: none;
            font-size: 12px;
        }
        
        .screenshot-link:hover {
            text-decoration: underline;
        }
        
        .footer {
            text-align: center;
            padding: 20px;
            background: #f8f9fa;
            border-top: 1px solid #dee2e6;
            font-size: 12px;
            color: #6c757d;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🧪 Test Suite Report</h1>
            <div class="subtitle">${suiteName}</div>
            <div class="subtitle">${new Date(metadata.timestamp).toLocaleString()}</div>
        </div>
        
        <div class="summary">
            <div class="summary-card info">
                <div class="label">Total Scenarios</div>
                <div class="value">${totalScenarios}</div>
            </div>
            <div class="summary-card success">
                <div class="label">Passed</div>
                <div class="value">${passedScenarios}</div>
            </div>
            <div class="summary-card danger">
                <div class="label">Failed</div>
                <div class="value">${failedScenarios}</div>
            </div>
            <div class="summary-card">
                <div class="label">Success Rate</div>
                <div class="value">${successRate}%</div>
            </div>
            <div class="summary-card">
                <div class="label">Duration</div>
                <div class="value">${duration}s</div>
            </div>
        </div>
        
        <div class="scenarios">
            <h2>Scenarios</h2>
            ${scenarios.map((scenario, index) => {
              const scenarioNumber = index + 1;
              const status = scenario.status.toLowerCase();
              const executionResults = scenario.executionResults || {};
              const totalSteps = executionResults.totalSteps || 0;
              const passedSteps = executionResults.passedSteps || 0;
              const failedSteps = executionResults.failedSteps || 0;
              
              return `
            <div class="scenario">
                <div class="scenario-header ${status}">
                    <div class="scenario-title">Scenario ${scenarioNumber}: ${scenario.name}</div>
                    <div class="scenario-status ${status}">${scenario.status}</div>
                </div>
                <div class="scenario-body">
                    ${totalSteps > 0 ? `
                    <div class="scenario-stats">
                        <div class="stat">
                            <span class="icon">📊</span>
                            <span>Total Steps: ${totalSteps}</span>
                        </div>
                        <div class="stat">
                            <span class="icon">✅</span>
                            <span>Passed: ${passedSteps}</span>
                        </div>
                        <div class="stat">
                            <span class="icon">❌</span>
                            <span>Failed: ${failedSteps}</span>
                        </div>
                    </div>
                    ` : ''}
                    
                    ${scenario.error ? `
                    <div class="error-message">
                        <strong>Error:</strong> ${scenario.error}
                    </div>
                    ` : ''}
                    
                    ${executionResults.steps && executionResults.steps.length > 0 ? `
                    <table class="steps-table">
                        <thead>
                            <tr>
                                <th style="width: 50px;">Step</th>
                                <th style="width: 80px;">Status</th>
                                <th>Action</th>
                                <th style="width: 100px;">Duration</th>
                                <th style="width: 120px;">Details</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${executionResults.steps.map(step => `
                            <tr>
                                <td>#${step.stepNumber}</td>
                                <td>
                                    <span class="step-status ${step.status}">${step.status === 'passed' ? '✓' : step.status === 'failed' ? '✗' : '−'}</span>
                                </td>
                                <td>${step.rawText || step.action}</td>
                                <td>${step.duration ? (step.duration / 1000).toFixed(2) + 's' : '-'}</td>
                                <td>
                                    ${step.screenshot ? `
                                        <a href="${step.screenshot.replace('./reports/', './')}" class="screenshot-link" target="_blank">
                                            📸 Screenshot
                                        </a>
                                    ` : '-'}
                                </td>
                            </tr>
                            ${step.error ? `
                            <tr>
                                <td colspan="5">
                                    <div class="error-message" style="margin: 10px 0;">
                                        ${step.error}
                                    </div>
                                </td>
                            </tr>
                            ` : ''}
                            `).join('')}
                        </tbody>
                    </table>
                    ` : ''}
                </div>
            </div>
              `;
            }).join('')}
        </div>
        
        <div class="footer">
            Generated by Plain Language Automation Framework • ${new Date().getFullYear()}
        </div>
    </div>
</body>
</html>`;
  }

  /**
   * Clean old test suite reports before generating new one
   */
  _cleanOldSuiteReports() {
    try {
      const reportsDir = this.config.reporter.outputPath;

      // Get all suite report files (JSON and HTML)
      const suiteReportFiles = fs.readdirSync(reportsDir)
        .filter(file => {
          return file.startsWith('test-suite-report-') && 
                 (file.endsWith('.json') || file.endsWith('.html'));
        })
        .map(file => ({
          name: file,
          path: path.join(reportsDir, file)
        }));

      // Delete ALL existing suite reports before generating new one
      if (suiteReportFiles.length > 0) {
        suiteReportFiles.forEach(file => {
          try {
            fs.unlinkSync(file.path);
            if (this.config.debug) {
              console.log(`[Suite] Removed old suite report: ${file.name}`);
            }
          } catch (err) {
            console.error(`[Suite] Failed to remove ${file.name}:`, err.message);
          }
        });
      }
    } catch (err) {
      if (this.config.debug) {
        console.error('[Suite] Error cleaning old suite reports:', err.message);
      }
      // Don't throw - cleanup failure shouldn't stop test execution
    }
  }

  /**
   * Validate test steps without execution
   */
  async validate(testSteps) {
    console.log('🔍 Validating test steps...\n');
    
    const parseResults = this.parser.parseSteps(testSteps);
    
    console.log(`Total Steps: ${parseResults.totalSteps}`);
    console.log(`✅ Valid: ${parseResults.parsedSteps}`);
    console.log(`❌ Invalid: ${parseResults.failedSteps}`);
    
    if (parseResults.errors.length > 0) {
      console.log('\nErrors:');
      parseResults.errors.forEach(err => {
        console.log(`  Step ${err.stepNumber}: ${err.error}`);
        console.log(`    "${err.rawText}"`);
      });
    }
    
    if (parseResults.intents.length > 0) {
      console.log('\nParsed Intents:');
      parseResults.intents.forEach(intent => {
        console.log(`  ${intent.stepNumber}. [${intent.action}] ${intent.rawText}`);
      });
    }
    
    return parseResults;
  }
}

/**
 * CLI Entry Point
 */
async function main() {
  const args = process.argv.slice(2);

  // Load configuration from command line
  const configManager = ConfigManager.fromCommandLine(process.argv);
  const config = configManager.getConfig();

  // Create framework instance
  const framework = new AutomationFramework(config);

  // Determine test file path
  const testFilePath = args.find(arg => !arg.startsWith('--')) || './tests/sample-test.txt';

  // Extract custom test name from --name flag
  const nameArg = args.find(arg => arg.startsWith('--name='));
  const customTestName = nameArg ? nameArg.split('=')[1] : null;

  try {
    const metadata = {
      environment: process.env.NODE_ENV || 'development'
    };
    
    // Add custom test name if provided
    if (customTestName) {
      metadata.testName = customTestName;
    }
    
    await framework.runFromFile(testFilePath, metadata);
  } catch (error) {
    console.error('Test execution failed:', error.message);
    process.exit(1);
  }
}

// Run if called directly
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  main().catch(console.error);
}

export default AutomationFramework;