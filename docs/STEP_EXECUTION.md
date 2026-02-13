# Step Execution Flow — From Test File to Browser Action

## Purpose
This document explains, in practical detail, how a test file (for example `tests/login_test.txt`) is processed by the framework from CLI entry to Playwright browser actions and report generation. It includes examples: a sample test file, the parser output (Intent JSON), and the final report JSON.

## Quick Visual Overview (ASCII)

```
Test File (login_test.txt)
           ↓
src/index.js → runFromFile()
           ↓
Detect format (Hooks? Suite? Single?)
           ↓
src/parser/test-suite-parser.js → Split scenarios
           ↓
src/executor/playwright-executor.js → initialize()
           ↓
    [BROWSER OPENS HERE! 🌐]
           ↓
src/parser/nlp-parser.js → parseSteps()
           ↓
Check for "Call" statements → Include files + replace params
           ↓
src/parser/nlp-parser.js → parseStep()
           ↓
src/grammar/grammar-rules.js → Match regex pattern
           ↓
    Create Intent JSON
           ↓
src/schema/intent-schema.js → Validate intent
           ↓
src/executor/playwright-executor.js → executeIntents()
           ↓
Route to action handler (_executeOpen, _executeClick, etc.)
           ↓
src/locators/locator-strategy.js → Find element (8 strategies)
           ↓
 [BROWSER PERFORMS ACTION! ✨]
           ↓
    Repeat for each step
           ↓
src/reporter/reporter.js → generateReport()
           ↓
Generate JSON + HTML reports
           ↓
src/executor/playwright-executor.js → close()
           ↓
  [BROWSER CLOSES! 👋]
           ↓
        Done!
```

Mermaid diagram

```mermaid
flowchart TB
  A[Test file / Programmatic steps] --> B[src/index.js runFromFile]
  B --> C[Parser test-suite-parser.js]
  C --> D[Executor playwright-executor initialize]
  D --> E[Parser nlp-parser parseSteps]
  E --> F[Grammar grammar-rules.js]
  F --> G[Intent JSON]
  G --> H[Schema validation intent-schema.js]
  H --> I[Executor executeIntents]
  I --> J[Locator strategy locator-strategy.js]
  J --> K[Playwright actions]
  K --> L[Reporter collects events]
  L --> M[Write reports JSON HTML screenshots]
  M --> N[Executor close]
```

Detailed step-by-step explanation

1) CLI / Programmatic entry (src/index.js)
- runFromFile(filePath, metadata)
  - Determines if the input is a single test, a suite, or contains hooks. It selects the appropriate parser (test-suite-parser) and supplies file contents.
  - It also prepares a runtime config (merging config-manager defaults, CLI flags, and metadata) and then calls the Executor to initialize.

1) Detect file type and split scenarios (src/parser/test-suite-parser.js)
- The test-suite-parser reads the file and looks for markers:
  - `### Test Case: <Name>` splits scenarios
  - `### Pre-Test` / `### Post-Test` / `### Pre-Suite` / `### Post-Suite` define hooks
- Output: an array of test blocks, each containing header (testName), raw step lines, and attached hooks.

1) Executor initialization (src/executor/playwright-executor.js → initialize())
- Launches Playwright browser (headless by default unless configured)
- Creates a browser context (optionally reusing across tests)
- Sets up a runtime event bus for reporter to subscribe to step/test lifecycle events
- Open browser happens here — the first Playwright call (launch) is invoked

1) Parse steps (src/parser/nlp-parser.js → parseSteps())
- For each step line in a test block, parseSteps() normalizes the text and calls parseStep() to convert to an Intent object.
- If a step is a `Call "file.txt" with param1="x"` statement, parseSteps will read the referenced file, interpolate params and insert those steps into the current sequence.

1) Parse a single step (src/parser/nlp-parser.js → parseStep())
- parseStep matches the normalized line against an ordered list of grammar rules (src/grammar/grammar-rules.js). Rules are prioritized to avoid collisions.
- A rule is a regex with named capture groups which map to intent name and parameters.
- Example mapping: `Enter "(?<value>[^"]+)" into "(?<locator>[^"]+)"` → intent `type` with params { locator, value }

1) Grammar rules (src/grammar/grammar-rules.js)
- Maintain patterns for common actions: open, click, type, verify, wait, call, select, hover etc.
- Keep rules specific first followed by generalized fallback patterns.

1) Create Intent JSON
- A single Intent object looks like:

```json
{
  "stepNumber": 3,
  "rawText": "Click \"Login\"",
  "intent": "click",
  "params": { "locator": "Login" },
  "meta": { }
}
```

- A full test block Intent set includes test metadata and ordered steps.

8) Validate intent (src/schema/intent-schema.js)
- Run a validation pass to ensure required fields and param shapes are present. Validation errors are recorded.
- If config.failFast is true, validation errors abort execution; otherwise they are marked and the executor may skip or attempt best-effort execution.

9) Execute intents (src/executor/playwright-executor.js → executeIntents())
- Loop through intents in order and dispatch each to the corresponding handler:
  - `_executeOpen`, `_executeClick`, `_executeType`, `_executeVerify`, `_executeWait`, `_executeCall` etc.
- Each handler:
  - Resolves locators via locator-strategy.js
  - Performs Playwright API calls (page.goto, page.click, page.fill, page.waitForSelector, page.screenshot)
  - Emits `step:start` and `step:finish` events with results
  - On error: captures screenshot, includes stack, sets step status to failed

10) Locator resolution (src/locators/locator-strategy.js)
- Typical resolution order (configurable):
  1. Data-test / test ids mapping
  2. Exact ID (`#id`)
  3. ARIA roles / labels
  4. CSS selectors
  5. XPath
  6. Text containment (`text=Login`)
  7. Fallback heuristics
  8. Manual mapping file (if provided)

- The locator strategy should log which strategy matched (helpful in debugging flaky selectors).

11) Reporter collects events (src/reporter/reporter.js)
- Subscribes to lifecycle events and aggregates data: start/end timestamps, durations, status, error messages, screenshot paths
- Writes a JSON report and an optional HTML view. Screenshots are saved to reports/screenshots/

12) Close (src/executor/playwright-executor.js → close())
- After all tests finish (or on fatal error), the executor closes contexts and the browser, flushes any pending report writes, and ends the run.


Concrete example

1) Sample test file: tests/login_test.txt

<code_block>
<programming_language>text</programming_language>
<file_path>/Users/vignesh.bharani/Documents/Plain Language Automaiton/tests/login_test.txt</file_path>
<is_diff>false</is_diff>
### Test Case: Successful Login
Open "https://the-internet.herokuapp.com/login"
Enter "tomsmith" into "Username"
Enter "SuperSecretPassword!" into "Password"
Click "Login"
Verify "Secure Area" is visible
</code_block>

2) How test-suite-parser splits it
- Finds a single test block named "Successful Login" with 5 steps and no hooks.

3) Example of produced Intent JSON (simplified):

```json
{
  "testName": "Successful Login",
  "steps": [
    { "stepNumber": 1, "rawText": "Open \"https://the-internet.herokuapp.com/login\"", "intent": "open", "params": { "url": "https://the-internet.herokuapp.com/login" } },
    { "stepNumber": 2, "rawText": "Enter \"tomsmith\" into \"Username\"", "intent": "type", "params": { "locator": "Username", "value": "tomsmith" } },
    { "stepNumber": 3, "rawText": "Enter \"SuperSecretPassword!\" into \"Password\"", "intent": "type", "params": { "locator": "Password", "value": "SuperSecretPassword!" } },
    { "stepNumber": 4, "rawText": "Click \"Login\"", "intent": "click", "params": { "locator": "Login" } },
    { "stepNumber": 5, "rawText": "Verify \"Secure Area\" is visible", "intent": "verify", "params": { "locator": "Secure Area", "assertion": "visible" } }
  ]
}
```

4) Executor behavior (high-level)
- initialize(): launches Playwright (chromium)
- For step 1: `_executeOpen` calls page.goto(url)
- For steps 2 & 3: resolver finds input fields and `_executeType` fills values
- For step 4: `_executeClick` clicks Login
- For step 5: `_executeVerify` waits for selector/text and asserts visible
- If step 4 fails (element not found), executor captures screenshot and continues/aborts based on config.failFast

5) Example of final report JSON (partial)

```json
{
  "metadata": { "testName": "Successful Login", "timestamp": "2026-01-28T07:00:00Z" },
  "execution": {
    "steps": [
      { "stepNumber": 1, "action": "open", "status": "passed", "durationMs": 1200 },
      { "stepNumber": 2, "action": "type", "status": "passed", "durationMs": 500 },
      { "stepNumber": 3, "action": "type", "status": "passed", "durationMs": 450 },
      { "stepNumber": 4, "action": "click", "status": "passed", "durationMs": 300 },
      { "stepNumber": 5, "action": "verify", "status": "passed", "durationMs": 700 }
    ]
  },
  "summary": { "status": "PASSED", "successRate": 100 }
}
```

Tips for writing reliable tests
- Prefer stable locators (data-test attributes) and encourage developer teams to add them
- Use `Wait` or `Verify` steps rather than arbitrary sleeps when synchronization is needed
- Keep step text simple and follow patterns in docs/STEPS_PATTERN.md
- Use `Call` to reuse common flows (login, setup) and pass parameters for reusability

Troubleshooting checklist
- If parser fails to recognize a step: compare against `docs/STEPS_PATTERN.md` and add a rule to `src/grammar/grammar-rules.js` with unit tests in tests/
- If an element is not found during execution: enable debug logging and check which locator strategy matched (or none)
- If screenshots are missing: confirm `reporter` config enables screenshots and outputPath is writable
- If Playwright fails to launch in CI: ensure browsers are installed (`npm run install:browsers`) or use Playwright Docker images

Suggested inline docblocks
- Add a header in `src/index.js` describing the public API (runFromFile, run, CLI options)
- In `src/parser/nlp-parser.js`, document parseStep() and parseSteps() signatures and expected return shape
- In `src/executor/playwright-executor.js`, document initialize(), executeIntents(), and close() including event emission contract:
  - `test:start { testName }`
  - `step:start { stepNumber, intent }`
  - `step:finish { stepNumber, result }`
  - `test:finish { summary }`

Example docblock (copy into parser file)

```
/**
 * parseStep(rawText: string): Intent
 * - rawText: e.g. 'Click "Login"'
 * Returns: { intent: string, params: object, rawText: string, stepNumber?: number }
 * Throws: ParseError if no grammar rule matches
 */
```

Extending — adding a new action example (Hover)
1. Add grammar rule in `src/grammar/grammar-rules.js`:
   - Pattern: `Hover "(?<locator>[^"]+)"`
2. Update `src/schema/intent-schema.js` to permit `hover` intents with `{ locator: string }`
3. Implement `_executeHover` in `src/executor/playwright-executor.js`:
   - Resolve locator and call `element.hover()`
   - Follow same result shape and screenshot-on-error behavior as other handlers
4. Add example to `docs/STEPS_PATTERN.md` and tests/ to validate parsing and execution

CI recommendations
- Add a smoke job that runs `node src/index.js tests/sample-test.txt` and uploads `reports/` as artifact
- Add a docs lint job (markdownlint) to keep docs consistent
- Optionally, run Playwright tests in a dedicated matrix job for multiple browsers

Files of interest
- src/index.js — CLI & programmatic entry
- src/parser/test-suite-parser.js — file -> test blocks
- src/parser/nlp-parser.js — line -> intent
- src/grammar/grammar-rules.js — regex rules for intents
- src/schema/intent-schema.js — intent validation
- src/executor/playwright-executor.js — Playwright mapping and runtime
- src/locators/locator-strategy.js — label -> selector resolution
- src/reporter/reporter.js — report generation

If you want, I can:
- Apply suggested docblocks directly to the top of the listed source files using replace_in_file edits
- Add a `tests/` parser unit test showing the produced Intent JSON for `tests/login_test.txt`
- Create a sample run script in `examples/` that runs the login test programmatically and prints the generated report path

Which follow-up should I do next? (apply docblocks, add tests, or add example run script) 