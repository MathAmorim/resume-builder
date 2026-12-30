import test from 'node:test';
import assert from 'node:assert/strict';
import { isAiTailoringEnabled } from '../src/lib/features';

test('ENABLE_AI_TAILORING é desativada por padrão (fail-closed) e só ativa com "true" exato', () => {
  assert.equal(isAiTailoringEnabled({}), false);
  assert.equal(isAiTailoringEnabled({ ENABLE_AI_TAILORING: '' }), false);
  assert.equal(isAiTailoringEnabled({ ENABLE_AI_TAILORING: 'false' }), false);
  assert.equal(isAiTailoringEnabled({ ENABLE_AI_TAILORING: '1' }), false);
  assert.equal(isAiTailoringEnabled({ ENABLE_AI_TAILORING: 'TRUE' }), false);
  assert.equal(isAiTailoringEnabled({ ENABLE_AI_TAILORING: 'true ' }), false);
  assert.equal(isAiTailoringEnabled({ ENABLE_AI_TAILORING: 'true' }), true);
});
