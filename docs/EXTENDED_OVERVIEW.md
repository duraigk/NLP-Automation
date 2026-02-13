# Extended Overview — How the Plain Language Automation Project Works

This document provides an in-depth, developer-focused explanation of how the framework converts plain-English steps into executable Playwright automation, how components interact, and how to extend or debug the system. Use this as an implementation and onboarding reference for maintainers and integrators.

Audience
- Developers (primary): framework maintainers and integrators
- QA/Test writers (secondary): for understanding limits and best practices when authoring steps
- DevOps/CI engineers (tertiary): for integrating execution, artifacts, and health checks

Table of contents
- High-level flow
- Core components and responsibilities
- Data structures: Intent JSON and Report JSON (examples)
- Parsing pipeline (detailed)
- Executor internals and action handlers
- Locator strategy and selector resolution
- Reporter internals and artifacts
- Configuration and environment
- Error handling, retries, and failFast
- Extending the framework (add an action / extend parser)
- Debugging and logging
- CI integration and recommended checks
- Performance and scaling considerations
- Security considerations

---

High-level flow

1. Read test file or accept programmatic steps
2. Parser(s) convert raw lines into Intent objects
3. Intent objects are validated against the intent schema
4. Executor runs each intent by calling the appropriate action handler (Playwright)
5. Executor emits events that the Reporter collects
6. Reporter writes JSON + HTML reports and saves screenshots for failed steps

ASCII overview

  +----------------------+    +----------------+    +-------------+
  | Plain-English File / | -> | Parser (NLP &) | -> | Intent JSON |
  | Programmatic Input   |    | Suite Parser   |    +------+------+
  +----------------------+    +----------------+           |
                                                          v
    +--------------------------------------+    +--------------------+
    | Intent Schema Validation (intent-   | -> | Playwright Executor|
    | schema.js)                          |    | (action handlers)  |
    +--------------------------------------+    +--------------------+
                                                          |
                                                          v
                                                   +--------------+
                                                   | Reporter     |
                                                   | (JSON + HTML) |
                                                   +--------------+


Core components and responsibilities

- src/parser/
  - nlp-parser.js: The main natural language parser. Converts single step text into a structured intent. Uses regex heuristics and grammar rules (src/grammar/grammar-rules.js).
  - test-suite-parser.js: Parses files containing multiple tests, suite markers (### Test Case:) and hook markers (Pre/Post Suite/Test).
  - hooks-parser.js: Parses and normalizes hook sections (Pre-Test, Post-Test).

- src/schema/intent-schema.js
  - JSON-schema-like validator (JS object) that ensures required fields exist and parameter types are correct.

- src/executor/playwright-executor.js
  - Translates intents to Playwright commands, manages browser and context lifecycle, handles retries, timeouts, and screenshots.

- src/locators/locator-strategy.js
  - Converts human-friendly locators ("Login button", "Username") into Playwright selectors (css/xpath/data-testids). Central place to tune selector strategies.

- src/reporter/reporter.js
  - Subscribes to execution events, aggregates step-level results, writes JSON report and optional HTML view, and stores screenshots.

- src/config/config-manager.js
  - Central configuration for report path, debug flags, timeouts, and other runtime options.


Intent JSON (example)

This is the canonical format produced by parser and consumed by executor.

```json
{
  "testName": "Login Test",
  "steps": [
    {
      "stepNumber": 1,
      "rawText": "Open \"https://example.com\"",
      "intent": "open",
      "params": { "url": "https://example.com" },
      "meta": {}
    },
    {
      "stepNumber": 2,
      "rawText": "Enter \"tomsmith\" into \"Username\"",
      "intent": "type",
      "params": { "locator": "Username", "value": "tomsmith" },
      "meta": {}
    },
    {
      "stepNumber": 3,
      "rawText": "Click \"Login\"",
      "intent": "click",
      "params": { "locator": "Login" },
      "meta": {}
    }
  ]
}
```

Report JSON (example)

Reporter writes a machine-friendly report that CI or dashboards can consume.

```json
{
  "metadata": { "testName": "Login Test", "timestamp": "2026-01-27T12:00:00Z", "durationMs": 3421 },
  "execution": {
    "steps": [
      { "stepNumber": 1, "action": "open", "status": "passed", "durationMs": 1200 },
      { "stepNumber": 2, "action": "type", "status": "passed", "durationMs": 700 },
      { "stepNumber": 3, "action": "click", "status": "failed", "durationMs": 1521, "error": "Element not found", "screenshot": "reports/screenshots/step-3.png" }
    ]
  },
  "summary": { "status": "FAILED", "successRate": 66.66 }
}
```

Parsing pipeline (detailed)

1. Normalization
   - Trim whitespace, normalize quotes, collapse repeated spaces.
2. Tokenization & rule matching
   - The parser checks the line against a prioritized list of regex patterns defined in src/grammar/grammar-rules.js. Each pattern extracts named groups.
3. Intent mapping
   - Matched groups are assembled into an Intent object with: intent type (open/click/type/verify/wait/call), params, and rawText.
4. Post-processing
   - Parameter interpolation (if using Call with params and variables), type normalization (convert numeric strings to numbers for wait times), and default timeouts added.
5. Suite parsing
   - test-suite-parser.js splits the file into test blocks using markers like `### Test Case:` and attaches Pre/Post hooks parsed by hooks-parser.js.
6. Validation
   - Each intent is validated against intent-schema.js. Invalid intents are recorded in parsing.errors and — depending on config.failFast — may abort or be marked as skipped.

Notes about grammars
- grammar-rules.js contains an ordered list: more specific patterns should appear before general ones to avoid misclassification.
- Keep grammar rules small and well-named. Add unit tests in tests/ for each new pattern.

Executor internals and action handlers

- Browser lifecycle
  - Browser is launched per-run by default. You can configure reuse of browser/context for multiple tests to speed up runs.
  - Executor handles headless vs headed mode based on config.

- Action handlers
  - open: page.goto(url, { timeout })
  - click: findElement(locator) -> element.click()
  - type: findElement(locator) -> element.fill(value) or element.type(value)
  - verify: findElement(locator) and assert visible/text
  - wait: sleep for specified ms or waitForSelector
  - call: include steps from another file and run them in current context (supports param substitution)

- Error handling
  - Each handler returns a step result object. On error, executor captures a screenshot and attaches path to step result.
  - Behavior on error controlled by config.failFast: abort or continue.

Locator strategy and selector resolution

- Human-friendly locators are resolved by locator-strategy.js. Typical strategy order:
  1. Data attributes: `[data-test="<locator>"]` if mapping exists
  2. ID: `#id`
  3. ARIA/label text: use Playwright text or role selectors
  4. CSS selectors provided directly
  5. Fallback: xpath or text contains

- Locator mapping file (optional): you can maintain a JSON map of label-to-selectors for fragile apps.

Reporter internals and artifacts

- Reporter subscribes to events: step:start, step:finish, test:start, test:finish
- Aggregates step-level statuses and durations
- Writes reports to configured outputPath. Typical files:
  - test-report-<timestamp>.json
  - test-report-<timestamp>.html (if generateHTML enabled)
  - reports/screenshots/<test>-step-<n>.png

- HTML report is a simple static view that references local screenshot files.

Configuration and environment

- src/config/config-manager.js exposes defaults and accepts overrides via:
  - Programmatic config object passed to AutomationFramework constructor
  - CLI flags parsed by src/index.js
  - Environment variables (optional pattern) — extend config-manager to read process.env

Key config values
- outputPath: where reports are stored
- generateJSON / generateHTML: choose output formats
- debug: verbose logging
- failFast: stop on first failure
- timeoutMs: default action timeout

Error handling, retries, and failFast

- Retries are action-level and optional. You can implement a retry wrapper around handlers (e.g., try 2 times for click with small delay).
- On failure: executor records error, captures screenshot, and either continues or aborts based on failFast.
- Parser failures are included in the report under parsing.errors — they do not crash the reporter unless configured to do so.

Extending the framework (add an action)

To add a new action (example: `hover`):

1. Parser
   - Add a grammar rule in src/grammar/grammar-rules.js that matches `Hover "<locator>"`
   - Ensure rule extracts locator into named group
   - Add a unit test in tests/ verifying parsing output

2. Schema
   - Update src/schema/intent-schema.js to allow the `hover` intent with required params (locator)

3. Executor
   - Implement a handler in src/executor/playwright-executor.js: `hover` -> findElement(locator).hover()
   - Ensure it returns standard step result shape and captures screenshot on error

4. Reporter & docs
   - Update docs/STEPS_PATTERN.md and docs/API.md with new step examples
   - Add an example in tests/ and a sample report

5. CI
   - Add/modify tests to run in CI and ensure reports are generated

Debugging and logging

- CLI: pass `--debug` to enable verbose logs written to stdout and optionally a debug log file
- Programmatic: pass { debug: true } to AutomationFramework
- Logs should include: step start/finish, resolved selectors, action durations, and error stack traces

CI integration and recommended checks

- Linting: markdownlint for docs and optionally ESLint for source
- Smoke test: run one sample test and collect JSON report as artifact
- Docs-check: ensure changes to parser or grammar rules include docs/STEPS_PATTERN.md update

Example GitHub Actions snippet (smoke + docs lint)

```yaml
name: CI
on: [push, pull_request]
jobs:
  smoke:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: '18'
      - run: npm ci
      - run: npm run install:browsers
      - run: node src/index.js tests/sample-test.txt --name "CI Smoke" --reportPath=reports/ci
      - uses: actions/upload-artifact@v3
        with:
          name: ci-reports
          path: reports/ci
  docs-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: markdownlint
        run: npx markdownlint-cli docs README.md
```

Performance and scaling considerations

- Reuse browser instances where possible to reduce startup overhead
- Run tests in parallel using multiple worker processes if tests are independent (executor must support isolated contexts)
- In CI, consider running small parallel jobs instead of a single huge job

Security considerations

- Never commit secrets or credentials. Use environment variables or secret managers in CI.
- If Call includes importing external files, ensure file paths are validated to avoid path traversal
- Limit report exposure — store reports in protected artifact storage if they contain sensitive data like screenshots

Suggested inline docblocks (where to add)

- src/index.js (module header): brief module purpose and public exports
- src/parser/nlp-parser.js: add docblocks for parseStep(), parseLine(), and exported helpers
- src/executor/playwright-executor.js: document public methods (run, runFromFile) and internal helpers (findElement, withRetries)
- src/locators/locator-strategy.js: document locator resolution order and mapping hooks
- src/reporter/reporter.js: document event contract (step:start/finish payloads)

Template docblock (copy into files)

```
/**
 * parseStep(rawText: string): Intent
 * - rawText: raw step text, e.g. 'Click "Login"'
 * Returns:
 * - Intent { intent: string, params: object, rawText: string }
 * Throws: ParseError if rule matching fails
 */
```

Testing guidance

- Add unit tests for parser rules: each grammar rule should have a test case verifying the produced intent
- Add integration smoke tests that run a short file and verify a JSON report is produced
- For flaky UI tests, use stable locators (data-test attributes) and conservative timeouts in CI

Roadmap suggestions (next improvements)

- Add a typed interface (TypeScript) for the programmatic API and the report schema
- Add an automatic docs generator for API docs (JSDoc -> HTML) or a JSON schema for intent and report formats
- Add end-to-end tests that run headless on Playwright Docker images

---

If you want, I can:
- Create `docs/EXTENDED_OVERVIEW.md` in the repository (this file has been written)
- Insert suggested docblocks into the top of key source files using precise replace_in_file edits
- Generate sample unit tests for a parser rule and add them to tests/

Which follow-up would you like next? (apply docblocks, add tests, or produce TypeScript typings for API + schema?)