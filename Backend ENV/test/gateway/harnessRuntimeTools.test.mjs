import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLocalModelToolSchema } from '../../../Harness ENV/src/Runtime/backendMcpClient.ts';

test('local model tool schemas omit unsupported maxLength while retaining Backend-enforced constraints', () => {
  const input = {
    type: 'object',
    properties: {
      message: { type: 'string', minLength: 1, maxLength: 40000 },
      nested: { type: 'array', items: { type: 'string', maxLength: 2000 } },
      values: { type: 'array', maxItems: 4 },
    },
  };
  assert.deepEqual(normalizeLocalModelToolSchema(input), {
    type: 'object',
    properties: {
      message: { type: 'string', minLength: 1 },
      nested: { type: 'array', items: { type: 'string' } },
      values: { type: 'array', maxItems: 4 },
    },
  });
  assert.equal(input.properties.message.maxLength, 40000, 'the original Backend schema remains unchanged');
});
