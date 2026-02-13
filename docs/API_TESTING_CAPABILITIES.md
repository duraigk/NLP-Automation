# API Testing Capabilities

## Overview

This document demonstrates how to add API testing capabilities to the Plain Language Automation framework. It provides a runnable, developer-focused guide to:
- Send and validate REST API requests (GET/POST/PUT/PATCH/DELETE)
- Extract and store values from API responses for later steps
- Authenticate (Bearer tokens, API keys) and handle secure headers
- Combine API, UI, and Database steps in a single plain-English test flow

Audience
- Developers (primary): implement and extend API executor
- Test engineers (secondary): write plain-English API + E2E tests
- DevOps (tertiary): configure secrets, CI, and test infrastructure

---

## Quickstart

Prerequisites
- Node.js 18+
- npm
- Add dependency: axios (HTTP client)

Install
1. npm install axios dotenv
2. Add environment variables for service endpoints and credentials

Run a single API test (CLI)
- Syntax
  node src/index.js tests/api/sample-api-test.txt

Example: send request and verify
```
Send POST request to "https://api.example.com/auth/login" with body {"email":"test@example.com","password":"pass123"}
Verify API response status is 200
Get "token" from API response and store as {authToken}
Send GET request to "https://api.example.com/profile" with headers {"Authorization":"Bearer {authToken}"}
Verify API response status is 200
Verify API response "email" equals "test@example.com"
```

---

## Plain English Syntax (Examples)

### Basic requests
```
Send GET request to "https://api.example.com/users/123"
Send POST request to "https://api.example.com/users" with body {"name":"Alice","email":"a@example.com"}
Send PUT request to "https://api.example.com/users/123" with body {"status":"active"}
Send DELETE request to "https://api.example.com/users/123"
```

### With headers
```
Send GET request to "https://api.example.com/profile" with headers {"Authorization":"Bearer ${TOKEN}","Accept":"application/json"}
```

### Verification
```
Verify API response status is 200
Verify API response "id" exists
Verify API response "email" equals "a@example.com"
Verify API response "roles" has 2 items
Verify API response header "Content-Type" equals "application/json"
```

### Extract and store
```
Send POST request to "https://api.example.com/auth/login" with body {"email":"test@example.com","password":"p"}
Get "token" from API response and store as {authToken}
Send GET request to "https://api.example.com/orders" with headers {"Authorization":"Bearer {authToken}"}
Store API response as {ordersResponse}
Get "0.id" from API response and store as {firstOrderId}
```

### Authentication flows
```
# OAuth-like: login then use token
Send POST request to "https://auth.example.com/token" with body {"client_id":"X","client_secret":"Y"}
Get "access_token" from API response and store as {accessToken}
Send GET request to "https://api.example.com/secure" with headers {"Authorization":"Bearer {accessToken}"}
```

---

## API Executor: Implementation Sketch

Purpose
- Provide code that can parse API intents and execute requests using axios
- Store last response and extracted variables for later steps
- Provide standardized result objects for reporter

Example implementation (reference):

```javascript
// src/api/api-executor.js
import axios from 'axios';

export class APIExecutor {
  constructor({ timeout = 10000, debug = false } = {}) {
    this.timeout = timeout;
    this.debug = debug;
    this.lastResponse = null;
    this.variables = {}; // stored variables across steps
  }

  async executeIntent(intent) {
    switch (intent.action) {
      case 'api_request':
        return await this._sendRequest(intent.api);
      case 'api_verify':
        return this._verify(intent.api);
      case 'api_extract':
        return this._extract(intent.api);
      default:
        throw new Error(`Unsupported API action: ${intent.action}`);
    }
  }

  async _sendRequest(api) {
    const method = api.method || 'GET';
    const url = this._interpolate(api.url);
    const headers = this._interpolateInObject(api.headers || {});
    const body = this._interpolateInObject(api.body || {});

    if (this.debug) console.log('[APIExecutor] Sending', method, url);

    const response = await axios({ method, url, headers, data: body, timeout: this.timeout, validateStatus: () => true });
    this.lastResponse = response;

    return { status: 'passed', statusCode: response.status, headers: response.headers, body: response.data };
  }

  _verify(api) {
    if (!this.lastResponse) throw new Error('No last API response to verify against');
    const type = api.verifyType;

    if (type === 'status') {
      if (this.lastResponse.status !== api.expected) throw new Error(`Expected status ${api.expected}, got ${this.lastResponse.status}`);
    } else if (type === 'body_equals') {
      const value = this._getByPath(this.lastResponse.data, api.path);
      if (String(value) !== String(api.expected)) throw new Error(`Expected ${api.expected}, got ${value}`);
    }

    return { status: 'passed' };
  }

  _extract(api) {
    if (!this.lastResponse) throw new Error('No last API response to extract from');
    const value = this._getByPath(this.lastResponse.data, api.path);
    if (api.storeAs) this.variables[api.storeAs] = value;
    return { status: 'passed', value };
  }

  _getByPath(obj, path) {
    if (!path) return obj;
    return path.split('.').reduce((acc, p) => (acc ? acc[p] : undefined), obj);
  }

  _interpolate(str) {
    if (typeof str !== 'string') return str;
    return str.replace(/\{([^}]+)\}/g, (_, name) => this.variables[name] ?? process.env[name] ?? '');
  }

  _interpolateInObject(obj) {
    const copy = JSON.parse(JSON.stringify(obj));
    const walk = (node) => {
      if (typeof node === 'string') return this._interpolate(node);
      if (Array.isArray(node)) return node.map(walk);
      if (node && typeof node === 'object') {
        Object.keys(node).forEach(k => node[k] = walk(node[k]));
        return node;
      }
      return node;
    };
    return walk(copy);
  }
}
```

Notes
- Use axios validateStatus to capture non-2xx responses for verification rather than throwing
- Interpolate stored variables ({var}) and env vars (${ENV_VAR}) into URLs, headers, and bodies

---

## Grammar Rules (Parser) — examples to add to src/grammar/grammar-rules.js

```
api: [
  /^Send (GET|POST|PUT|PATCH|DELETE) request to "([^"]+)"$/i,
  /^Send (GET|POST|PUT|PATCH|DELETE) request to "([^"]+)" with body (\{.+\})$/i,
  /^Send (GET|POST|PUT|PATCH|DELETE) request to "([^"]+)" with headers (\{.+\})$/i,
  /^Verify API response status is (\d+)$/i,
  /^Verify API response "([^"]+)" equals "([^"]+)"$/i,
  /^Verify API response contains "([^"]+)"$/i,
  /^Get "([^"]+)" from API response and store as \{([^}]+)\}$/i,
  /^Store API response as \{([^}]+)\}$/i
]
```

Intent schema additions (src/schema/intent-schema.js)
- Add action enum: 'api_request', 'api_verify', 'api_extract'
- Add property: api: { method, url, headers, body, verifyType, path, expected, storeAs }

---

## Configuration examples

### .env
```
API_BASE_URL=https://api.example.com
AUTH_SERVICE_URL=https://auth.example.com
API_KEY=supersecretapikey
```

### config/api-config.json
```json
{
  "timeout": 10000,
  "debug": true,
  "redactFields": ["password","token","authorization"]
}
```

---

## Combined UI + API + DB Example

```
# tests/e2e-api-db-ui.txt

# Create user via API
Send POST request to "${API_BASE_URL}/users" with body {"name":"Test","email":"test@example.com"}
Verify API response status is 201
Get "id" from API response and store as {userId}

# Verify in DB
Connect to database "user-service" using "${USER_SERVICE_DB_URL}"
Verify database "user-service" table "users" has record where "id" equals {userId}

# UI Test
Open "https://app.example.com/login"
Enter "test@example.com" into "Email"
Enter "password123" into "Password"
Click "Login"
Verify "Dashboard" is visible

# Cleanup
Send DELETE request to "${API_BASE_URL}/users/{userId}"
Verify API response status is 204
Delete from database "user-service" table "users" where "id" equals {userId}
```

---

## Troubleshooting

Common issues and fixes

1. "No last API response" — Ensure a request was sent before running verification or extract steps
2. "401 Unauthorized" — Check auth flow; ensure token extracted and inserted into Authorization header
3. "Timeouts" — Increase APIExecutor timeout or confirm service accessibility
4. "Interpolated variable not found" — Verify variable name and that earlier step stored it
5. "Flaky tests due to timing" — Add retries, wait steps, or poll APIs with timeout loops
6. "Sensitive data in reports" — Configure redactFields and mask headers/body before saving

Debugging tips
- Enable debug mode in API executor to log request/response (redact secrets)
- Save whole response to a variable and inspect in reporter JSON
- Re-run failing request using curl/HTTP client to confirm behavior

---

## CI Recommendations

- Add an API smoke test job that runs basic API requests against a staging instance
- Use service containers in CI for dependent services (e.g., local auth server)
- Fail fast on schema-breaking API changes
- Run the API tests before UI tests when they perform setup

Example GitHub Action job (outline)
- name: api-smoke
  runs-on: ubuntu-latest
  steps:
    - checkout
    - npm ci
    - run: npm run api:smoke

---

## Reporter Integration

- API steps should be recorded in the same test report alongside UI and DB steps
- For each API step record: method, url, status, response time, snippet of body (redacted)
- Store captured variables in report context for reproducibility

---

## Security & Best Practices

- Never commit secrets; use env vars or secret managers
- Redact sensitive fields in reports (passwords, tokens, cc numbers)
- Support read-only mode for production endpoints
- Rate-limit test traffic when hitting shared test environments

---

## Next steps

1. Implement `src/api/api-executor.js` and wire it into the Intent Router
2. Add grammar patterns and parser support for API intents
3. Create sample API tests under `tests/api/` and add CI job
4. Integrate API step recording into existing reporter

---

## Appendix: example API test file

```
# tests/api/sample-api-test.txt

Send POST request to "${API_BASE_URL}/auth/login" with body {"email":"ci@example.com","password":"ci-pass"}
Verify API response status is 200
Get "token" from API response and store as {ciToken}

Send GET request to "${API_BASE_URL}/users/me" with headers {"Authorization":"Bearer {ciToken}"}
Verify API response status is 200
Verify API response "email" equals "ci@example.com"

Send POST request to "${API_BASE_URL}/orders" with headers {"Authorization":"Bearer {ciToken}"} and body {"product_id": 123, "quantity": 1}
Verify API response status is 201
Get "id" from API response and store as {orderId}

Send GET request to "${API_BASE_URL}/orders/{orderId}" with headers {"Authorization":"Bearer {ciToken}"}
Verify API response status is 200
Verify API response "total" equals "49.99"
```