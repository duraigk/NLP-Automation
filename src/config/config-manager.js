/**
 * Configuration Management Module
 * Centralized configuration for the automation framework
 */

export const DefaultConfig = {
  // Browser Configuration
  browser: {
    headless: false,
    slowMo: 500,
    timeout: 10000,
    viewport: {
      width: 1280,
      height: 720
    }
  },

  // Execution Configuration
  execution: {
    failFast: true,
    retries: 0,
    parallel: false,
    screenshotOnFailure: true,
    screenshotPath: './reports/screenshots'
  },

  // Parser Configuration
  parser: {
    strict: false,
    caseSensitive: false
  },

  // Locator Configuration
  locator: {
    timeout: 10000,
    retries: 3,
    fallbackStrategies: true
  },

  // Reporter Configuration
  reporter: {
    outputPath: './reports',
    generateJSON: true,
    generateHTML: true,
    verbose: true
  },

  // Debug Configuration
  debug: false,
  dryRun: false
};

/**
 * Configuration Manager
 */
export class ConfigManager {
  constructor(userConfig = {}) {
    this.config = this._mergeConfig(DefaultConfig, userConfig);
  }

  /**
   * Deep merge user config with default config
   */
  _mergeConfig(defaultConfig, userConfig) {
    const merged = { ...defaultConfig };

    for (const [key, value] of Object.entries(userConfig)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        merged[key] = this._mergeConfig(defaultConfig[key] || {}, value);
      } else {
        merged[key] = value;
      }
    }

    return merged;
  }

  /**
   * Get full configuration
   */
  getConfig() {
    return this.config;
  }

  /**
   * Get specific configuration section
   */
  get(section) {
    return this.config[section];
  }

  /**
   * Update configuration
   */
  set(key, value) {
    this.config[key] = value;
  }

  /**
   * Load configuration from command line arguments
   */
  static fromCommandLine(args) {
    const config = { ...DefaultConfig };

    if (args.includes('--headless')) {
      config.browser.headless = true;
    }

    if (args.includes('--debug')) {
      config.debug = true;
    }

    if (args.includes('--dry-run')) {
      config.dryRun = true;
    }

    if (args.includes('--fail-fast=false')) {
      config.execution.failFast = false;
    }

    const timeoutArg = args.find(arg => arg.startsWith('--timeout='));
    if (timeoutArg) {
      const timeout = parseInt(timeoutArg.split('=')[1]);
      config.browser.timeout = timeout;
      config.locator.timeout = timeout;
    }

    return new ConfigManager(config);
  }

  /**
   * Print current configuration
   */
  print() {
    console.log('\n📋 Current Configuration:');
    console.log(JSON.stringify(this.config, null, 2));
    console.log('');
  }
}

/**
 * Environment-specific configurations
 */
export const EnvironmentConfigs = {
  development: {
    browser: { headless: false, slowMo: 500 },
    debug: true
  },

  staging: {
    browser: { headless: false, slowMo: 200 },
    execution: { failFast: false }
  },

  production: {
    browser: { headless: true, slowMo: 0 },
    execution: { failFast: true, screenshotOnFailure: true },
    debug: false
  },

  ci: {
    browser: { headless: true, slowMo: 0 },
    execution: { failFast: true, screenshotOnFailure: true },
    reporter: { verbose: false },
    debug: false
  }
};