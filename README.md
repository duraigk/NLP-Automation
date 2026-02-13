# Plain Language Automation

## Audience
- Developers (primary): automation engineers who implement or extend the framework
- QA/Test writers (secondary): authors of plain-English test steps
- DevOps/CI engineers (tertiary): integrate execution and reports into pipelines

## What is this
A lightweight framework that converts plain English test steps into executable Playwright automation. This repository provides a parser, intent schema, Playwright executor, and reporter that together turn human-readable steps into reproducible browser tests.

## Quickstart (Local)
Prerequisites
- Node.js 18+ (LTS recommended)
- npm
- Optional: GitHub CLI (gh) for repo management

Install
1. Clone the repository
   git clone https://github.com/Vignesh-Bharani/Plain-Language-Automaiton.git
   cd "Plain-Language-Automaiton"

2. Install dependencies
   npm install

3. Install Playwright browsers
   npm run install:browsers

Run a single test (CLI)
- Syntax
  node src/index.js <test-file-path> [--name "Custom Name"]

- Example
  node src/index.js tests/sample-test.txt --name "Login Test"

Run a test suite
  node src/index.js tests/simple-suite.txt

## Programmatic usage

```javascript
// Example: programmatic usage
import { AutomationFramework } from './src/index.js';

const framework = new AutomationFramework({ outputPath: './reports', debug: true });

(async () => {
  const steps = [
    'Open "https://the-internet.herokuapp.com/login"',
    'Enter "tomsmith" into "Username"',
    'Enter "SuperSecretPassword!" into "Password"',
    'Click "Login"',
    'Verify "Secure Area" is visible'
  ];

  const result = await framework.run(steps, { testName: 'Programmatic Login' });
  console.log('Report path:', result.reportPath);
})();
```

## Project structure
- src/ — core implementation (parser, schema, executor, reporter)
- docs/ — reference docs (STEPS_PATTERN, ARCHITECTURE, API, troubleshooting)
- tests/ — sample plain-English test files
- reports/ — runtime output (json, html, screenshots)

## Programmatic API (summary)
See docs/API.md for full details, including method signatures, options, and example responses.

Highlights:
- new AutomationFramework(config)
- run(testStepsArray, metadata)
- runFromFile(filePath, metadata)

## Configuration
Default configuration lives in src/config/config-manager.js. Example config values:

```json
{
  "outputPath": "./reports",
  "generateJSON": true,
  "generateHTML": true,
  "debug": false,
  "failFast": true
}
```

## Architecture (short)
- Parser (nlp-parser.js / test-suite-parser.js): converts text -> intent JSON
- Schema (intent-schema.js): validates intent objects
- Executor (playwright-executor.js): runs intents in Playwright
- Reporter (reporter.js): writes JSON + HTML reports and screenshots

Mermaid diagram

```mermaid
flowchart TD
  File[Plain English Test File] --> Parser[NLP + Suite Parser]
  Parser --> Schema[Intent Schema Validation]
  Schema --> Executor[Playwright Executor]
  Executor --> Reporter[Reporter JSON HTML Screenshots]
  Reporter --> Output[reports/]
```

## Troubleshooting (quick)
- No reports: ensure write permission to ./reports and that outputPath is correct
- Parser errors: check step syntax against docs/STEPS_PATTERN.md
- Missing screenshots: confirm executor is configured to capture on error

## Contributing & Docs checklist
- Keep docs/STEPS_PATTERN.md and docs/ARCHITECTURE.md up to date
- Add a small markdown note near any parser changes explaining new step patterns
- CI: add a job to lint docs (markdownlint) and to run a smoke test that generates a report

For full API documentation, troubleshooting steps, and suggested inline docblocks for maintainers, see the following files in docs/.
