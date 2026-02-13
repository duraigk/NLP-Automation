/**
 * Intent JSON Schema Definition
 * This defines the structure for parsed automation steps
 */

export const IntentSchema = {
  step: {
    type: 'object',
    required: ['stepNumber', 'action', 'rawText', 'timestamp'],
    properties: {
      stepNumber: { type: 'number' },
      action: { 
        type: 'string',
        enum: ['open', 'click', 'type', 'verify', 'wait']
      },
      target: {
        type: 'object',
        properties: {
          type: { 
            type: 'string',
            enum: ['button', 'input', 'link', 'text', 'heading', 'element']
          },
          identifier: { type: 'string' },
          role: { type: 'string' },
          label: { type: 'string' }
        }
      },
      value: { type: 'string' },
      url: { type: 'string' },
      waitDuration: { type: 'number' },
      verifyType: {
        type: 'string',
        enum: ['visible', 'contains', 'equals', 'exists']
      },
      rawText: { type: 'string' },
      timestamp: { type: 'string' }
    }
  }
};

/**
 * Example Intent Structures
 */
export const IntentExamples = {
  open: {
    stepNumber: 1,
    action: 'open',
    url: 'https://example.com',
    rawText: 'Open "https://example.com"',
    timestamp: new Date().toISOString()
  },
  
  type: {
    stepNumber: 2,
    action: 'type',
    target: {
      type: 'input',
      identifier: 'Username',
      label: 'Username'
    },
    value: 'admin',
    rawText: 'Enter "admin" into "Username"',
    timestamp: new Date().toISOString()
  },
  
  click: {
    stepNumber: 3,
    action: 'click',
    target: {
      type: 'button',
      identifier: 'Login',
      role: 'button'
    },
    rawText: 'Click "Login"',
    timestamp: new Date().toISOString()
  },
  
  verify: {
    stepNumber: 4,
    action: 'verify',
    target: {
      type: 'text',
      identifier: 'Dashboard'
    },
    verifyType: 'visible',
    rawText: 'Verify "Dashboard" is visible',
    timestamp: new Date().toISOString()
  },
  
  wait: {
    stepNumber: 5,
    action: 'wait',
    waitDuration: 2000,
    rawText: 'Wait for 2 seconds',
    timestamp: new Date().toISOString()
  }
};

/**
 * Validation helper
 */
export function validateIntent(intent) {
  const errors = [];
  
  if (!intent.action) {
    errors.push('Missing required field: action');
  }
  
  if (!['open', 'click', 'type', 'verify', 'wait'].includes(intent.action)) {
    errors.push(`Invalid action: ${intent.action}`);
  }
  
  if (intent.action === 'open' && !intent.url) {
    errors.push('Open action requires url field');
  }
  
  if (intent.action === 'type' && (!intent.target || !intent.value)) {
    errors.push('Type action requires target and value fields');
  }
  
  if (intent.action === 'click' && !intent.target) {
    errors.push('Click action requires target field');
  }
  
  if (intent.action === 'verify' && !intent.target) {
    errors.push('Verify action requires target field');
  }
  
  if (intent.action === 'wait' && !intent.waitDuration) {
    errors.push('Wait action requires waitDuration field');
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
}