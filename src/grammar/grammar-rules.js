/**
 * Grammar Specification for Plain Language Automation
 * Defines supported patterns and their intent mappings
 */

export const GrammarRules = {
  // Navigation
  open: [
    /^Open\s+"([^"]+)"$/i,
    /^Navigate to\s+"([^"]+)"$/i,
    /^Go to\s+"([^"]+)"$/i,
    /^Visit\s+"([^"]+)"$/i
  ],
  
  // Input/Type Actions
  type: [
    /^Enter\s+"([^"]+)"\s+into\s+"([^"]+)"$/i,
    /^Type\s+"([^"]+)"\s+into\s+"([^"]+)"$/i,
    /^Fill\s+"([^"]+)"\s+in\s+"([^"]+)"$/i,
    /^Input\s+"([^"]+)"\s+into\s+"([^"]+)"$/i
  ],
  
  // Click Actions
  click: [
    /^Click\s+"([^"]+)"$/i,
    /^Click on\s+"([^"]+)"$/i,
    /^Press\s+"([^"]+)"$/i,
    /^Tap\s+"([^"]+)"$/i,
    /^Select\s+"([^"]+)"$/i
  ],
  
  // Verification
  verify: [
    /^Verify\s+"([^"]+)"\s+is visible$/i,
    /^Check\s+"([^"]+)"\s+is visible$/i,
    /^Assert\s+"([^"]+)"\s+is visible$/i,
    /^Verify\s+"([^"]+)"\s+exists$/i,
    /^Verify\s+"([^"]+)"\s+contains\s+"([^"]+)"$/i,
    /^Check\s+text\s+"([^"]+)"\s+equals\s+"([^"]+)"$/i
  ],
  
  // Wait Actions
  wait: [
    /^Wait for\s+(\d+)\s+seconds?$/i,
    /^Wait\s+(\d+)\s+seconds?$/i,
    /^Pause for\s+(\d+)\s+seconds?$/i,
    /^Wait for\s+"([^"]+)"\s+to appear$/i,
    /^Wait for\s+"([^"]+)"\s+to be visible$/i
  ]
};

/**
 * Element Type Detection based on identifier patterns
 */
export const ElementTypeHeuristics = {
  button: [
    /button/i, /btn/i, /submit/i, /login/i, /sign in/i, 
    /continue/i, /next/i, /save/i, /cancel/i, /close/i
  ],
  input: [
    /input/i, /field/i, /username/i, /password/i, /email/i,
    /search/i, /text/i, /name/i, /address/i
  ],
  link: [
    /link/i, /href/i, /anchor/i
  ],
  heading: [
    /heading/i, /title/i, /header/i
  ]
};

/**
 * Infers element type from identifier string
 */
export function inferElementType(identifier) {
  const lowerIdentifier = identifier.toLowerCase();
  
  for (const [type, patterns] of Object.entries(ElementTypeHeuristics)) {
    if (patterns.some(pattern => pattern.test(lowerIdentifier))) {
      return type;
    }
  }
  
  return 'element'; // Default fallback
}

/**
 * Grammar Examples for Documentation
 */
export const GrammarExamples = {
  navigation: [
    'Open "https://example.com"',
    'Navigate to "https://google.com"',
    'Go to "https://app.test.com/login"'
  ],
  typing: [
    'Enter "admin" into "Username"',
    'Type "password123" into "Password"',
    'Fill "john@example.com" in "Email"'
  ],
  clicking: [
    'Click "Login"',
    'Click on "Submit"',
    'Press "Continue"',
    'Select "Agree to Terms"'
  ],
  verification: [
    'Verify "Dashboard" is visible',
    'Check "Welcome" is visible',
    'Verify "Success" contains "completed"',
    'Assert "Error Message" exists'
  ],
  waiting: [
    'Wait for 2 seconds',
    'Wait 5 seconds',
    'Wait for "Loading" to appear',
    'Wait for "Content" to be visible'
  ]
};