# Steps Pattern Reference

This document explains the supported plain-English step patterns for the Plain Language Automation framework and guidance for writing reliable steps.

Audience
- Developers (parser/grammar maintainers)
- QA/Test authors writing steps

Summary of supported action types
- open: Navigate to URL
- click: Click an element
- type/enter: Type text into an input
- verify: Assert element or text presence/visibility
- wait: Pause for a specific duration or wait for an element

Design principles
- Deterministic parsing using regex-based grammar
- Prefer explicit selectors in steps where possible (e.g., data-test-id)
- Keep steps small and focused (one action per step)
- Use clear, human-friendly labels that map to UI

Canonical step patterns (examples & regex guidance)

1) Open
- Pattern:
  Open "<URL>"
- Example:
  Open "https://the-internet.herokuapp.com/login"
- Regex hint:
  /^\s*Open\s+\"([^\"]+)\"\s*$/i
- Notes:
  - URL must be in double quotes
  - Supports http/https

2) Click
- Patterns (order of precedence):
  - Click "<locator>"
  - Click the "<role>" button labeled "<label>"
- Examples:
  Click "Login"
  Click the "button" labeled "Submit"
- Regex hint:
  /^\s*Click\s+\"([^\"]+)\"\s*$/i
- Notes:
  - Locator can be label text, test-id, CSS selector (if wrapped in backticks in future)
  - Use explicit test ids: Click "[data-testid=login]"

3) Enter / Type
- Patterns:
  - Enter "<text>" into "<field>"
  - Type "<text>" into "<field>"
- Examples:
  Enter "tomsmith" into "Username"
  Type "password" into "Password"
- Regex hint:
  /^\s*(Enter|Type)\s+\"([^\"]+)\"\s+into\s+\"([^\"]+)\"\s*$/i
- Notes:
  - Field can be placeholder text, label text, or test id
  - Avoid ambiguous labels: prefer "Username" over "User"

4) Verify
- Patterns:
  - Verify "<text>" is visible
  - Verify "<selector>" exists
  - Verify "<element>" contains "<text>"
- Examples:
  Verify "Secure Area" is visible
  Verify "#success-message" exists
  Verify "Alert" contains "You logged into a secure area!"
- Regex hint:
  - Visibility: /^\s*Verify\s+\"([^\"]+)\"\s+is\s+visible\s*$/i
  - Contains: /^\s*Verify\s+\"([^\"]+)\"\s+contains\s+\"([^\"]+)\"\s*$/i

5) Wait
- Patterns:
  - Wait for <N> seconds
  - Wait for "<element>" to be visible
- Examples:
  Wait for 2 seconds
  Wait for "Login Button" to be visible
- Regex hint:
  - Time: /^\s*Wait\s+for\s+(\d+)\s+seconds\s*$/i
  - Element: /^\s*Wait\s+for\s+\"([^\"]+)\"\s+to\s+be\s+visible\s*$/i

Locator strategy & recommendations
- Preferred locator sequence (for semantic self-healing):
  1. getByRole (where applicable)
  2. getByLabelText
  3. getByPlaceholderText
  4. getByText (exact)
  5. getByTestId (data-testid)
  6. CSS selector
  7. Fallback: partial text contains

- Best practices for authors:
  - Use data-testid attributes wherever possible: `Click "[data-testid=login]"`
  - When referring to text, use exact visible text in the UI
  - Keep input labels unique and descriptive
  - Avoid using deeply nested CSS selectors in plain-language steps

Advanced patterns and extensions
- Support for roles (buttons/links):
  Click the "button" labeled "Submit"
- Support for key presses (future):
  Press "Enter"
- Parameterization (future):
  Use placeholders in steps: Enter "{username}" into "Username" and provide variables via metadata

Error handling & reporting
- Parsing errors:
  - The parser adds an entry in parsing.errors with stepNumber and rawText
  - Steps that fail parsing are skipped in execution and marked failed in report
- Execution errors:
  - When an action fails (e.g., cannot locate element), executor captures optional screenshot and logs `step.error`
  - Reports include screenshot path in JSON and HTML (if HTML generation enabled)

Examples (complete)
```
# Simple Login
Open "https://the-internet.herokuapp.com/login"
Enter "tomsmith" into "Username"
Enter "SuperSecretPassword!" into "Password"
Click "Login"
Verify "Secure Area" is visible
Wait for 1 seconds
Click "Logout"
Verify "Login Page" is visible
```

Tips for QA authors
- One action per line
- Prefer quoted text for values and locators
- Use the `### Test Case: Name` separator to create multiple scenarios in one file
- Keep scenarios independent where possible; suite execution maintains browser state between scenarios by default

Maintainers: adding new patterns
- Add regex in src/grammar/grammar-rules.js
- Update parser mapping in src/parser/nlp-parser.js
- Add intent shape to src/schema/intent-schema.js
- Add tests under tests/ to validate pattern behaviour
