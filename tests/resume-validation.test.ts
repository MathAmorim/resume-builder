import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyResumeData } from '../src/lib/db';
import {
  validateResumeData,
  isValidPhotoValue,
  MAX_PHOTO_DATA_URI_LENGTH,
} from '../src/lib/resume-validation';

test('validateResumeData aceita currículo válido e descarta propriedades desconhecidas', () => {
  const valid = {
    ...emptyResumeData(),
    header: {
      photo: 'data:image/png;base64,iVBORw0KGgo=',
      name: 'Ana Costa',
      email: 'ana@example.com',
      currentRole: 'Desenvolvedora',
    },
    extraCampoMalicioso: 'ignorar',
  };

  const result = validateResumeData(valid);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.header.name, 'Ana Costa');
    assert.equal('extraCampoMalicioso' in result.data, false);
  }
});

test('validateResumeData rejeita tipos inválidos, idade fora do intervalo e listas acima do limite', () => {
  const base = emptyResumeData();

  assert.equal(validateResumeData(null).ok, false);
  assert.equal(
    validateResumeData({ ...base, personal: { ...base.personal, age: -5 } }).ok,
    false
  );
  assert.equal(
    validateResumeData({ ...base, personal: { ...base.personal, age: 150 } }).ok,
    false
  );
  assert.equal(
    validateResumeData({ ...base, skills: Array(101).fill('JS') }).ok,
    false
  );
  assert.equal(
    validateResumeData({ ...base, summary: 'a'.repeat(5001) }).ok,
    false
  );
  assert.equal(
    validateResumeData({ ...base, template: 'hacked' }).ok,
    false
  );
});

test('isValidPhotoValue bloqueia SVG/XSS, URLs arbitrárias e imagens acima do limite', () => {
  assert.equal(isValidPhotoValue(''), true);
  assert.equal(isValidPhotoValue('/photo-placeholder.jpg'), true);
  assert.equal(isValidPhotoValue('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(isValidPhotoValue('data:image/webp;base64,UklGRg=='), true);

  assert.equal(isValidPhotoValue('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isValidPhotoValue('javascript:alert(1)'), false);
  assert.equal(isValidPhotoValue('https://attacker.example/img.png'), false);
  assert.equal(
    isValidPhotoValue(`data:image/png;base64,${'A'.repeat(MAX_PHOTO_DATA_URI_LENGTH)}`),
    false
  );
});
