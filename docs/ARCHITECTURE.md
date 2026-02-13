# Architecture Design Document
# Plain Language Automation Framework

## Overview

This document describes the architecture, design decisions, and component interactions of the Plain Language Automation Framework.

## System Architecture

### High-Level Architecture

```
┌────────────────────────────────────────────────────────────────┐
│                         USER LAYER                              │
│  • Plain Text Files (.txt)                                      │
│  • YAML Files (.yaml)                                           │
│  • Programmatic API (JavaScript)                                │
│  • CLI Interface                                                │
└────────────────────┬───────────────────────────────────────────┘
                     │
                     ▼
┌────────────────────────────────────────────────────────────────┐
│                      PARSING LAYER                              │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Grammar Rules Engine                                    │  │
│  │  • Regex pattern matching                                │  │
│  │  • Action type detection                                 │  │
│  │  • Element type inference                                │  │
│  └─────────────────────────────────────────────────────────┘  │
│                     │                                           │
│                     ▼                                           │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Intent Generator                                        │  │
│  │  • JSON structure creation                               │  │
│  │  • Target object building                                │  │
│  │  • Metadata enrichment                                   │  │
│  └─────────────────────────────────────────────────────────┘  │
│                     │                                           │
│                     ▼                                           │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Intent Validator                                        │  │
│  │  • Schema validation                                     │  │
│  │  • Required field checks                                 │  │
│  │  • Error collection                                      │  │
│  └─────────────────────────────────────────────────────────┘  │
└────────────────────┬───────────────────────────────────────────┘
                     │
                     ▼
┌────────────────────────────────────────────────────────────────┐
│                    EXECUTION LAYER                              │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Playwright Executor                                     │  │
│  │  • Browser lifecycle management                          │  │
│  │  • Action routing                                        │  │
│  │  • Error handling & recovery                             │  │
│  │  • Screenshot capture                                    │  │
│  └─────────────────┬───────────────────────────────────────┘  │
│                    │                                            │
│                    ▼                                            │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Locator Strategy Engine                                 │  │
│  │  • Semantic locator selection                            │  │
│  │  • Fallback chain execution                              │  │
│  │  • Element existence verification                        │  │
│  │  • Self-healing logic                                    │  │
│  └─────────────────────────────────────────────────────────┘  │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Action Executors                                        │  │
│  │  • open() → page.goto()                                  │  │
│  │  • click() → locator.click()                             │  │
│  │  • type() → locator.fill()                               │  │
│  │  • verify() → expect().toBeVisible()                     │  │
│  │  • wait() → page.waitForTimeout()                        │  │
│  └─────────────────────────────────────────────────────────┘  │
└────────────────────┬───────────────────────────────────────────┘
                     │
                     ▼
┌────────────────────────────────────────────────────────────────┐
│                     REPORTING LAYER                             │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Result Collector                                        │  │
│  │  • Step results aggregation                              │  │
│  │  • Timing information                                    │  │
│  │  • Error/screenshot linking                              │  │
│  └─────────────────────────────────────────────────────────┘  │
│                     │                                           │
│                     ▼                                           │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Report Generators                                       │  │
│  │  • JSON serializer                                       │  │
│  │  • HTML template engine                                  │  │
│  │  • Console formatter                                     │  │
│  └─────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────┘
```

## Component Design

### 1. NLP Parser Module

**Purpose**: Convert natural language to structured intent

**Responsibilities**:
- Pattern matching using regular expressions
- Intent object creation
- Element type inference
- Error handling for unparseable steps

**Key Classes**:
- `NLPParser`: Main parser class
- `GrammarRules`: Pattern definitions
- `IntentSchema`: Schema definitions

**Design Decisions**:
- **Why Regex?** Deterministic, fast, no external AI dependencies
- **Why not AI?** Requirement for deterministic execution
- **Extensibility**: New patterns can be added to GrammarRules

### 2. Locator Strategy Module

**Purpose**: Intelligently locate elements using semantic locators

**Locator Priority Chain**:
```
1. getByRole()      ← Most semantic, WCAG-compliant
2. getByLabel()     ← For form inputs
3. getByPlaceholder() ← Alternative for inputs
4. getByText()      ← General text matching
5. getByTestId()    ← Developer-provided IDs
6. CSS Selectors    ← ID/class based
7. Attribute Selectors ← name/type attributes
8. Contains Text    ← Fallback strategy
```

**Why This Order?**
- **Accessibility-first**: Role-based selectors work with screen readers
- **Maintenance**: Semantic selectors less brittle than XPath
- **Self-healing**: Multiple strategies provide resilience

**Self-Healing Logic**:
```javascript
for (strategy in strategies) {
  try {
    element = await strategy.locator
    if (element.exists()) return element
  } catch {
    continue to next strategy
  }
}
throw Error("Element not found")
```

### 3. Playwright Executor Module

**Purpose**: Execute intents using Playwright browser automation

**Action Execution Flow**:
```
Intent → Validate → Locate Element → Execute Action → Capture Result
                                          ↓
                                      On Error → Screenshot → Report
```

**Error Handling Strategy**:
- Capture screenshot on failure
- Log detailed error message
- Record failing step information
- Continue or fail-fast based on config

**Design Decisions**:
- **Why Playwright?** Modern, reliable, multi-browser support
- **Why not Selenium?** Playwright has better async handling
- **Screenshot on failure**: Essential for debugging

### 4. Reporter Module

**Purpose**: Generate comprehensive execution reports

**Report Types**:
- **JSON**: Machine-readable, CI/CD integration
- **HTML**: Human-readable, visual report
- **Console**: Quick feedback during execution

**HTML Report Features**:
- Status badges (passed/failed/skipped)
- Step-wise timing
- Screenshot links
- Parsing error details
- Success rate calculation
- Responsive design

## Data Flow

### 1. Parsing Phase

```
Plain Text Input
    ↓
Split into lines
    ↓
For each line:
    ↓
Match against grammar patterns
    ↓
Create intent JSON
    ↓
Validate intent
    ↓
Collect valid intents + errors
```

### 2. Execution Phase

```
Intent List
    ↓
Initialize browser
    ↓
For each intent:
    ↓
Execute action
    ├─ Success → Record result
    └─ Failure → Screenshot + Error
         ↓
    Fail-fast? → Stop execution
         ↓
Continue to next
    ↓
Close browser
```

### 3. Reporting Phase

```
Execution Results
    ↓
Aggregate statistics
    ↓
Generate JSON report
    ↓
Generate HTML report
    ↓
Print console summary
```

## Intent Schema Design

### Base Intent Structure

```json
{
  "stepNumber": 1,
  "action": "type",
  "rawText": "Enter 'admin' into 'Username'",
  "timestamp": "2024-01-21T08:30:00.000Z",
  "target": {
    "type": "input",
    "identifier": "Username",
    "label": "Username"
  },
  "value": "admin"
}
```

### Action-Specific Fields

**Open Action**:
```json
{ "action": "open", "url": "https://..." }
```

**Type Action**:
```json
{ "action": "type", "target": {...}, "value": "text" }
```

**Click Action**:
```json
{ "action": "click", "target": {...} }
```

**Verify Action**:
```json
{ 
  "action": "verify", 
  "target": {...},
  "verifyType": "visible|contains|equals|exists",
  "expectedValue": "..." (optional)
}
```

**Wait Action**:
```json
{ 
  "action": "wait", 
  "waitDuration": 2000,
  "target": {...} (optional)
}
```

## Configuration Architecture

### Configuration Hierarchy

```
Default Config
    ↓
Environment Config (dev/staging/prod/ci)
    ↓
User Config (programmatic)
    ↓
Command Line Args
```

### Configuration Sections

1. **Browser Config**: Headless, viewport, slowMo
2. **Execution Config**: Fail-fast, retries, screenshots
3. **Parser Config**: Strict mode, case sensitivity
4. **Locator Config**: Timeout, retry count
5. **Reporter Config**: Output path, formats

## Extensibility Points

### 1. Adding New Actions

```javascript
// 1. Add pattern to grammar-rules.js
newAction: [
  /^Pattern "([^"]+)"$/i
]

// 2. Add case to parser
case 'newAction':
  return { action: 'newAction', ... }

// 3. Add executor method
async _executeNewAction(intent) {
  // implementation
}
```

### 2. Adding New Locator Strategies

```javascript
// In locator-strategy.js
strategies.push({
  method: 'New Strategy',
  locator: this.page.locator('...')
});
```

### 3. Adding New Report Formats

```javascript
// In reporter.js
async _generateCustomReport(report) {
  // Custom format implementation
}
```

## Performance Considerations

### Optimization Strategies

1. **Locator Caching**: Cache successful locator strategies
2. **Smart Waiting**: Use networkidle instead of fixed waits
3. **Parallel Locator Search**: Try multiple strategies concurrently
4. **Incremental Screenshots**: Only on failure
5. **Lazy Browser Init**: Initialize only when needed

### Performance Metrics

- Parsing: ~1ms per step
- Locator resolution: 100-500ms average
- Action execution: 200-2000ms (depends on action)
- Screenshot capture: 100-300ms
- Report generation: 50-200ms

## Security Considerations

### Current Implementation

1. **No credentials in logs**: Mask sensitive data
2. **Screenshot sanitization**: Avoid capturing sensitive info
3. **File path validation**: Prevent path traversal
4. **Secure defaults**: HTTPS enforcement option

### Future Enhancements

- Secret management integration
- Credential encryption
- Audit logging
- RBAC for test execution

## Testing Strategy

### Framework Testing

1. **Unit Tests**: Each module in isolation
2. **Integration Tests**: Module interactions
3. **E2E Tests**: Full flow with real browser
4. **Grammar Tests**: Pattern matching coverage
5. **Locator Tests**: Strategy effectiveness

## Error Recovery

### Error Types & Handling

| Error Type | Recovery Strategy |
|------------|-------------------|
| Parse error | Skip step, log error |
| Locator timeout | Try fallback strategies |
| Element not found | Screenshot + fail step |
| Network error | Retry with exponential backoff |
| Browser crash | Reinitialize browser |

## Deployment Considerations

### CI/CD Integration

```yaml
# Example GitHub Actions
- name: Run Automation Tests
  run: |
    npm install
    npm run install:browsers
    node src/index.js tests/ --headless --ci
```

### Docker Support

```dockerfile
FROM mcr.microsoft.com/playwright:latest
COPY . /app
RUN npm install
CMD ["node", "src/index.js"]
```

## Monitoring & Observability

### Metrics to Track

- Test execution time
- Step success rate
- Locator strategy effectiveness
- Browser resource usage
- Screenshot generation rate

### Logging Levels

- **ERROR**: Fatal failures
- **WARN**: Fallback strategy used
- **INFO**: Step execution
- **DEBUG**: Detailed locator attempts
- **TRACE**: Full execution flow

## Future Architecture Considerations

### Scalability

- Distributed execution (Kubernetes)
- Test parallelization
- Cloud browser grid integration
- Result aggregation service

### AI Integration Points

- Intent generation from screenshots
- Element locator recommendation
- Test case generation
- Anomaly detection
- Self-healing improvements

---

**Document Version**: 1.0
**Last Updated**: January 2024
**Status**: Final