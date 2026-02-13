/**
 * NLP Parser Module
 * Converts plain English steps into structured Intent JSON
 */

import fs from 'fs';
import path from 'path';
import { GrammarRules, inferElementType } from '../grammar/grammar-rules.js';
import { validateIntent } from '../schema/intent-schema.js';

export class NLPParser {
  constructor(config = {}) {
    this.config = {
      strict: config.strict || false,
      debug: config.debug || false,
      baseDir: config.baseDir || process.cwd()
    };
  }

  /**
   * Parse multiple test steps from text input
   */
  parseSteps(inputText, baseDir = null) {
    const lines = inputText
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0 && !line.startsWith('#'));

    const intents = [];
    const errors = [];
    const actualBaseDir = baseDir || this.config.baseDir;

    lines.forEach((line, index) => {
      try {
        // Check if this is a "Call" statement to include another file
        // Supports: Call "file.txt" or Call "file.txt" with param1="value1", param2="value2"
        const callWithParamsMatch = line.match(/^Call\s+"([^"]+)"\s+with\s+(.+)$/i);
        const callSimpleMatch = line.match(/^Call\s+"([^"]+)"$/i);
        
        if (callWithParamsMatch) {
          // Call with parameters
          const includeFile = callWithParamsMatch[1];
          const paramsString = callWithParamsMatch[2];
          const params = this._parseParameters(paramsString);
          const includedIntents = this._includeFile(includeFile, actualBaseDir, index + 1, params);
          intents.push(...includedIntents);
          return;
        } else if (callSimpleMatch) {
          // Call without parameters
          const includeFile = callSimpleMatch[1];
          const includedIntents = this._includeFile(includeFile, actualBaseDir, index + 1, {});
          intents.push(...includedIntents);
          return;
        }

        const intent = this.parseStep(line, index + 1);
        if (intent) {
          intents.push(intent);
        } else {
          errors.push({
            stepNumber: index + 1,
            rawText: line,
            error: 'Unable to parse step - no matching grammar pattern'
          });
        }
      } catch (error) {
        errors.push({
          stepNumber: index + 1,
          rawText: line,
          error: error.message
        });
      }
    });

    return {
      intents,
      totalSteps: lines.length,
      parsedSteps: intents.length,
      failedSteps: errors.length,
      errors
    };
  }

  /**
   * Parse parameters from "with" clause
   * Format: param1="value1", param2="value2"
   */
  _parseParameters(paramsString) {
    const params = {};
    // Match param="value" or param='value'
    const paramPattern = /(\w+)\s*=\s*["']([^"']*)["']/g;
    let match;
    
    while ((match = paramPattern.exec(paramsString)) !== null) {
      const paramName = match[1];
      const paramValue = match[2];
      params[paramName] = paramValue;
    }
    
    return params;
  }

  /**
   * Replace parameter placeholders in text
   * Replaces ${paramName} with actual values
   */
  _replaceParameters(text, params) {
    let result = text;
    
    // Replace ${paramName} with param value
    for (const [key, value] of Object.entries(params)) {
      const placeholder = `\${${key}}`;
      result = result.split(placeholder).join(value);
    }
    
    return result;
  }

  /**
   * Include and parse steps from another file
   */
  _includeFile(filename, baseDir, lineNumber, params = {}) {
    try {
      // Resolve file path - check multiple locations
      let filePath = null;
      
      // Try relative to baseDir
      const relativePath = path.join(baseDir, filename);
      if (fs.existsSync(relativePath)) {
        filePath = relativePath;
      } else if (fs.existsSync(filename)) {
        // Try as absolute or relative to current dir
        filePath = filename;
      } else {
        // Try in tests directory
        const testsPath = path.join(baseDir, 'tests', filename);
        if (fs.existsSync(testsPath)) {
          filePath = testsPath;
        }
      }

      if (!filePath) {
        throw new Error(`File not found: ${filename}`);
      }

      if (this.config.debug) {
        const paramInfo = Object.keys(params).length > 0 
          ? ` with params: ${JSON.stringify(params)}`
          : '';
        console.log(`   📎 Including steps from: ${filePath}${paramInfo}`);
      }

      // Read and parse the included file
      let fileContent = fs.readFileSync(filePath, 'utf-8');
      
      // Replace parameters if provided
      if (Object.keys(params).length > 0) {
        fileContent = this._replaceParameters(fileContent, params);
      }
      
      const includeBaseDir = path.dirname(filePath);
      const result = this.parseSteps(fileContent, includeBaseDir);

      if (result.failedSteps > 0) {
        throw new Error(`Included file has ${result.failedSteps} parsing errors`);
      }

      return result.intents;
    } catch (error) {
      throw new Error(`Failed to include "${filename}" at line ${lineNumber}: ${error.message}`);
    }
  }

  /**
   * Parse multiple test steps from text input (kept for compatibility)
   */
  _originalParseSteps(inputText) {
    const lines = inputText
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0 && !line.startsWith('#'));

    const intents = [];
    const errors = [];

    lines.forEach((line, index) => {
      try {
        const intent = this.parseStep(line, index + 1);
        if (intent) {
          intents.push(intent);
        } else {
          errors.push({
            stepNumber: index + 1,
            rawText: line,
            error: 'Unable to parse step - no matching grammar pattern'
          });
        }
      } catch (error) {
        errors.push({
          stepNumber: index + 1,
          rawText: line,
          error: error.message
        });
      }
    });

    return {
      intents,
      errors,
      totalSteps: lines.length,
      parsedSteps: intents.length,
      failedSteps: errors.length
    };
  }

  /**
   * Parse a single step into an intent object
   */
  parseStep(stepText, stepNumber = 1) {
    const timestamp = new Date().toISOString();

    // Try each action type
    for (const [action, patterns] of Object.entries(GrammarRules)) {
      for (const pattern of patterns) {
        const match = stepText.match(pattern);
        if (match) {
          const intent = this._buildIntent(action, match, stepText, stepNumber, timestamp);
          
          // Validate intent
          const validation = validateIntent(intent);
          if (!validation.isValid && this.config.strict) {
            throw new Error(`Invalid intent: ${validation.errors.join(', ')}`);
          }
          
          if (this.config.debug) {
            console.log(`[Parser] Matched action: ${action}`);
            console.log(`[Parser] Intent:`, JSON.stringify(intent, null, 2));
          }
          
          return intent;
        }
      }
    }

    return null;
  }

  /**
   * Build intent object based on action type and regex match
   */
  _buildIntent(action, match, rawText, stepNumber, timestamp) {
    const baseIntent = {
      stepNumber,
      action,
      rawText,
      timestamp
    };

    switch (action) {
      case 'open':
        return {
          ...baseIntent,
          url: match[1]
        };

      case 'type':
        return {
          ...baseIntent,
          value: match[1],
          target: {
            identifier: match[2],
            type: inferElementType(match[2]),
            label: match[2]
          }
        };

      case 'click':
        return {
          ...baseIntent,
          target: {
            identifier: match[1],
            type: inferElementType(match[1]),
            role: inferElementType(match[1]) === 'button' ? 'button' : null
          }
        };

      case 'verify':
        // Handle different verify patterns
        if (match[2]) {
          // Pattern with "contains" or "equals"
          return {
            ...baseIntent,
            target: {
              identifier: match[1],
              type: 'text'
            },
            verifyType: rawText.toLowerCase().includes('contains') ? 'contains' : 'equals',
            expectedValue: match[2]
          };
        } else {
          // Simple visibility check
          return {
            ...baseIntent,
            target: {
              identifier: match[1],
              type: inferElementType(match[1])
            },
            verifyType: rawText.toLowerCase().includes('exists') ? 'exists' : 'visible'
          };
        }

      case 'wait':
        // Check if waiting for element or duration
        if (/\d+/.test(match[1])) {
          // Waiting for duration
          return {
            ...baseIntent,
            waitDuration: parseInt(match[1]) * 1000 // Convert to milliseconds
          };
        } else {
          // Waiting for element
          return {
            ...baseIntent,
            target: {
              identifier: match[1],
              type: inferElementType(match[1])
            },
            waitType: 'element'
          };
        }

      default:
        throw new Error(`Unknown action type: ${action}`);
    }
  }

  /**
   * Parse YAML format test case
   */
  parseYAML(yamlContent) {
    // For MVP, we'll use the same line-based parsing
    // In production, use js-yaml library
    return this.parseSteps(yamlContent);
  }

  /**
   * Get supported grammar patterns
   */
  getSupportedGrammar() {
    const grammar = {};
    for (const [action, patterns] of Object.entries(GrammarRules)) {
      grammar[action] = patterns.map(p => p.source);
    }
    return grammar;
  }
}

/**
 * Utility function for quick parsing
 */
export function parseTestSteps(inputText, config = {}) {
  const parser = new NLPParser(config);
  return parser.parseSteps(inputText);
}