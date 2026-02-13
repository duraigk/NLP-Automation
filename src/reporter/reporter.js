/**
 * Reporter Module
 * Generates execution reports in JSON and HTML formats
 */

import fs from 'fs';
import path from 'path';

export class Reporter {
  constructor(config = {}) {
    this.config = {
      outputPath: config.outputPath || './reports',
      generateJSON: config.generateJSON !== undefined ? config.generateJSON : true,
      generateHTML: config.generateHTML !== undefined ? config.generateHTML : true,
      debug: config.debug || false
    };
  }

  /**
   * Clean old reports and screenshots, keeping only the most recent
   */
  _cleanOldReports() {
    try {
      const reportsDir = this.config.outputPath;
      const screenshotsDir = path.join(reportsDir, 'screenshots');

      // Get all test report files (not suite reports)
      const reportFiles = fs.readdirSync(reportsDir)
        .filter(file => {
          return file.startsWith('test-report-') && !file.startsWith('test-suite-report-') &&
                 (file.endsWith('.json') || file.endsWith('.html'));
        })
        .map(file => {
          // Extract timestamp from filename
          const timestampMatch = file.match(/test-report-(\d+)\./);
          const timestamp = timestampMatch ? parseInt(timestampMatch[1]) : 0;
          return {
            name: file,
            path: path.join(reportsDir, file),
            timestamp: timestamp
          };
        })
        .sort((a, b) => b.timestamp - a.timestamp); // Sort by newest first (timestamp descending)

      // Delete ALL existing test reports before generating new ones
      // This ensures we always have only the most recent report
      if (reportFiles.length > 0) {
        reportFiles.forEach(file => {
          try {
            fs.unlinkSync(file.path);
            if (this.config.debug) {
              console.log(`[Reporter] Removed old report: ${file.name}`);
            }
          } catch (err) {
            console.error(`[Reporter] Failed to remove ${file.name}:`, err.message);
          }
        });
      }

      // Clean old screenshots
      if (fs.existsSync(screenshotsDir)) {
        const screenshots = fs.readdirSync(screenshotsDir)
          .filter(file => file.endsWith('.png'))
          .map(file => ({
            name: file,
            path: path.join(screenshotsDir, file),
            mtime: fs.statSync(path.join(screenshotsDir, file)).mtime.getTime()
          }))
          .sort((a, b) => b.mtime - a.mtime);

        // Keep only the most recent screenshot
        if (screenshots.length > 1) {
          screenshots.slice(1).forEach(file => {
            try {
              fs.unlinkSync(file.path);
              if (this.config.debug) {
                console.log(`[Reporter] Removed old screenshot: ${file.name}`);
              }
            } catch (err) {
              console.error(`[Reporter] Failed to remove screenshot ${file.name}:`, err.message);
            }
          });
        }
      }
    } catch (err) {
      if (this.config.debug) {
        console.error('[Reporter] Error cleaning old reports:', err.message);
      }
      // Don't throw - cleanup failure shouldn't stop test execution
    }
  }

  /**
   * Generate complete report from execution results
   */
  async generateReport(executionResults, parseResults, metadata = {}) {
    const timestamp = new Date().toISOString();
    const report = {
      metadata: {
        timestamp,
        testName: metadata.testName || 'Unnamed Test',
        environment: metadata.environment || 'default',
        ...metadata
      },
      parsing: {
        totalSteps: parseResults.totalSteps,
        parsedSteps: parseResults.parsedSteps,
        failedSteps: parseResults.failedSteps,
        errors: parseResults.errors
      },
      execution: {
        totalSteps: executionResults.totalSteps,
        passedSteps: executionResults.passedSteps,
        failedSteps: executionResults.failedSteps,
        skippedSteps: executionResults.skippedSteps,
        executionTime: executionResults.executionTime,
        steps: executionResults.steps
      },
      summary: {
        status: this._determineOverallStatus(executionResults),
        successRate: this._calculateSuccessRate(executionResults),
        duration: `${(executionResults.executionTime / 1000).toFixed(2)}s`
      }
    };

    // Ensure output directory exists
    this._ensureDirectory(this.config.outputPath);

    // Clean old reports before generating new ones
    this._cleanOldReports();

    // Generate reports
    const filePaths = {};
    
    if (this.config.generateJSON) {
      filePaths.json = await this._generateJSONReport(report);
    }
    
    if (this.config.generateHTML) {
      filePaths.html = await this._generateHTMLReport(report);
    }

    if (this.config.debug) {
      console.log('[Reporter] Reports generated:', filePaths);
    }

    return {
      report,
      filePaths
    };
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
   * Generate JSON report
   */
  async _generateJSONReport(report) {
    const dateTime = this._getDateTimeString();
    const filename = `test-report-${dateTime}.json`;
    const filepath = path.join(this.config.outputPath, filename);
    
    fs.writeFileSync(filepath, JSON.stringify(report, null, 2));
    
    if (this.config.debug) {
      console.log(`[Reporter] JSON report saved: ${filepath}`);
    }
    
    return filepath;
  }

  /**
   * Generate HTML report
   */
  async _generateHTMLReport(report) {
    const dateTime = this._getDateTimeString();
    const filename = `test-report-${dateTime}.html`;
    const filepath = path.join(this.config.outputPath, filename);
    
    const html = this._buildHTMLReport(report);
    fs.writeFileSync(filepath, html);
    
    if (this.config.debug) {
      console.log(`[Reporter] HTML report saved: ${filepath}`);
    }
    
    return filepath;
  }

  /**
   * Build HTML report content
   */
  _buildHTMLReport(report) {
    const { metadata, parsing, execution, summary } = report;
    
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Test Execution Report - ${metadata.testName}</title>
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
            max-width: 1200px;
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
            border-bottom: 1px solid #e0e0e0;
        }
        
        .summary-card {
            background: white;
            padding: 20px;
            border-radius: 6px;
            box-shadow: 0 1px 3px rgba(0,0,0,0.1);
        }
        
        .summary-card .label {
            font-size: 12px;
            color: #666;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 8px;
        }
        
        .summary-card .value {
            font-size: 24px;
            font-weight: bold;
        }
        
        .status-passed { color: #28a745; }
        .status-failed { color: #dc3545; }
        .status-skipped { color: #ffc107; }
        
        .section {
            padding: 30px;
        }
        
        .section-title {
            font-size: 20px;
            margin-bottom: 20px;
            color: #333;
            border-bottom: 2px solid #667eea;
            padding-bottom: 10px;
        }
        
        .steps-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
        }
        
        .steps-table th {
            background: #f8f9fa;
            padding: 12px;
            text-align: left;
            font-weight: 600;
            color: #666;
            border-bottom: 2px solid #e0e0e0;
            font-size: 12px;
            text-transform: uppercase;
        }
        
        .steps-table td {
            padding: 12px;
            border-bottom: 1px solid #e0e0e0;
        }
        
        .steps-table tr:hover {
            background: #f8f9fa;
        }
        
        .step-number {
            font-weight: bold;
            color: #667eea;
        }
        
        .status-badge {
            padding: 4px 12px;
            border-radius: 12px;
            font-size: 11px;
            font-weight: 600;
            text-transform: uppercase;
            display: inline-block;
        }
        
        .badge-passed {
            background: #d4edda;
            color: #155724;
        }
        
        .badge-failed {
            background: #f8d7da;
            color: #721c24;
        }
        
        .badge-skipped {
            background: #fff3cd;
            color: #856404;
        }
        
        .error-message {
            color: #dc3545;
            font-size: 12px;
            margin-top: 5px;
            padding: 8px;
            background: #f8d7da;
            border-radius: 4px;
            border-left: 3px solid #dc3545;
        }
        
        .screenshot-link {
            color: #667eea;
            text-decoration: none;
            font-size: 12px;
        }
        
        .screenshot-link:hover {
            text-decoration: underline;
        }
        
        .parsing-errors {
            background: #fff3cd;
            border-left: 4px solid #ffc107;
            padding: 15px;
            margin-bottom: 20px;
            border-radius: 4px;
        }
        
        .parsing-errors h4 {
            color: #856404;
            margin-bottom: 10px;
        }
        
        .parsing-errors ul {
            list-style: none;
            padding-left: 0;
        }
        
        .parsing-errors li {
            padding: 5px 0;
            color: #856404;
        }
        
        .footer {
            padding: 20px 30px;
            background: #f8f9fa;
            border-top: 1px solid #e0e0e0;
            text-align: center;
            color: #666;
            font-size: 12px;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🧪 ${metadata.testName}</h1>
            <div class="subtitle">
                Executed on ${new Date(metadata.timestamp).toLocaleString()} | 
                Environment: ${metadata.environment}
            </div>
        </div>
        
        <div class="summary">
            <div class="summary-card">
                <div class="label">Overall Status</div>
                <div class="value status-${summary.status.toLowerCase()}">${summary.status}</div>
            </div>
            <div class="summary-card">
                <div class="label">Success Rate</div>
                <div class="value">${summary.successRate}%</div>
            </div>
            <div class="summary-card">
                <div class="label">Total Duration</div>
                <div class="value">${summary.duration}</div>
            </div>
            <div class="summary-card">
                <div class="label">Steps Executed</div>
                <div class="value">${execution.totalSteps}</div>
            </div>
        </div>
        
        <div class="section">
            <h2 class="section-title">Parsing Summary</h2>
            <p>Total Steps: <strong>${parsing.totalSteps}</strong> | 
               Parsed: <strong class="status-passed">${parsing.parsedSteps}</strong> | 
               Failed: <strong class="status-failed">${parsing.failedSteps}</strong></p>
            
            ${parsing.errors && parsing.errors.length > 0 ? `
            <div class="parsing-errors">
                <h4>⚠️ Parsing Errors</h4>
                <ul>
                    ${parsing.errors.map(err => `
                        <li>Step ${err.stepNumber}: ${err.error} - "${err.rawText}"</li>
                    `).join('')}
                </ul>
            </div>
            ` : ''}
        </div>
        
        <div class="section">
            <h2 class="section-title">Execution Results</h2>
            <p>
                Passed: <strong class="status-passed">${execution.passedSteps}</strong> | 
                Failed: <strong class="status-failed">${execution.failedSteps}</strong> | 
                Skipped: <strong class="status-skipped">${execution.skippedSteps}</strong>
            </p>
            
            <table class="steps-table">
                <thead>
                    <tr>
                        <th>Step</th>
                        <th>Action</th>
                        <th>Description</th>
                        <th>Status</th>
                        <th>Duration</th>
                        <th>Details</th>
                    </tr>
                </thead>
                <tbody>
                    ${execution.steps.map(step => `
                        <tr>
                            <td class="step-number">#${step.stepNumber}</td>
                            <td><code>${step.action}</code></td>
                            <td>${step.rawText}</td>
                            <td>
                                <span class="status-badge badge-${step.status}">
                                    ${step.status}
                                </span>
                            </td>
                            <td>${step.duration}ms</td>
                            <td>
                                ${step.error ? `
                                    <div class="error-message">❌ ${step.error}</div>
                                ` : ''}
                                ${step.screenshot ? `
                                    <a href="${step.screenshot.replace('./reports/', './')}" class="screenshot-link" target="_blank">
                                        📸 View Screenshot
                                    </a>
                                ` : ''}
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
        
        <div class="footer">
            Generated by Plain Language Automation Framework | 
            Report ID: ${Date.now()}
        </div>
    </div>
</body>
</html>`;
  }

  /**
   * Determine overall test status
   */
  _determineOverallStatus(executionResults) {
    if (executionResults.failedSteps > 0) {
      return 'FAILED';
    } else if (executionResults.passedSteps === executionResults.totalSteps) {
      return 'PASSED';
    } else {
      return 'PARTIAL';
    }
  }

  /**
   * Calculate success rate
   */
  _calculateSuccessRate(executionResults) {
    if (executionResults.totalSteps === 0) return 0;
    return ((executionResults.passedSteps / executionResults.totalSteps) * 100).toFixed(1);
  }

  /**
   * Ensure directory exists
   */
  _ensureDirectory(dirPath) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  /**
   * Print console summary
   */
  printSummary(executionResults) {
    console.log('\n' + '='.repeat(60));
    console.log('📊 EXECUTION SUMMARY');
    console.log('='.repeat(60));
    console.log(`Total Steps:   ${executionResults.totalSteps}`);
    console.log(`✅ Passed:     ${executionResults.passedSteps}`);
    console.log(`❌ Failed:     ${executionResults.failedSteps}`);
    console.log(`⏭️  Skipped:    ${executionResults.skippedSteps}`);
    console.log(`⏱️  Duration:   ${(executionResults.executionTime / 1000).toFixed(2)}s`);
    console.log(`📈 Success:    ${this._calculateSuccessRate(executionResults)}%`);
    console.log('='.repeat(60) + '\n');
  }
}