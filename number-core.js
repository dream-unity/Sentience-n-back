/* Optional number stream for relational N-back. No shared relational RNG or state. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.__relationalNumberCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const MAX_PREMISES = 3;
  const UINT32_RANGE = 0x100000000;
  const ACCEPT_BELOW = UINT32_RANGE - (UINT32_RANGE % 9);
  const MAX_ATTEMPTS_PER_DIGIT = 128;

  function validateCount(count) {
    if (!Number.isInteger(count) || count < 1 || count > MAX_PREMISES) {
      throw new RangeError('The number stream needs 1 to 3 numbers per trial.');
    }
  }

  function validateDigits(numbers, label) {
    if (!Array.isArray(numbers)) throw new TypeError(label + ' must be an array.');
    validateCount(numbers.length);
    for (let i = 0; i < numbers.length; i++) {
      if (!Number.isInteger(numbers[i]) || numbers[i] < 1 || numbers[i] > 9) {
        throw new RangeError(label + ' must contain only whole numbers from 1 to 9.');
      }
    }
  }

  function validateBooleans(values, label, allowNull) {
    if (!Array.isArray(values)) throw new TypeError(label + ' must be an array.');
    validateCount(values.length);
    for (let i = 0; i < values.length; i++) {
      if (typeof values[i] !== 'boolean' && !(allowNull && values[i] === null)) {
        throw new TypeError(label + ' must contain ' + (allowNull ? 'booleans or null.' : 'booleans.'));
      }
    }
  }

  /** Independent uniform draws; repeated digits are allowed within and across trials. */
  function createGenerator(cryptoObject = globalThis.crypto) {
    if (!cryptoObject || typeof cryptoObject.getRandomValues !== 'function') {
      throw new Error('The number N-back option requires a browser with crypto.getRandomValues.');
    }

    function generate(count) {
      validateCount(count);
      const sample = new Uint32Array(1);
      const numbers = [];
      for (let position = 0; position < count; position++) {
        let accepted = false;
        for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_DIGIT; attempt++) {
          cryptoObject.getRandomValues(sample);
          // 2^32 is not divisible by 9. Discard the final four uint32 values
          // so that every accepted remainder, and hence every digit, is equiprobable.
          if (sample[0] < ACCEPT_BELOW) {
            numbers.push((sample[0] % 9) + 1);
            accepted = true;
            break;
          }
        }
        if (!accepted) {
          throw new Error('The number N-back random source failed. Stop and restart the session.');
        }
      }
      return Object.freeze(numbers);
    }

    return Object.freeze({ generate });
  }

  /** The caller supplies the trial exactly N trials back, never a flattened stream. */
  function evaluate(targetNumbers, currentNumbers) {
    validateDigits(targetNumbers, 'Target numbers');
    validateDigits(currentNumbers, 'Current numbers');
    if (targetNumbers.length !== currentNumbers.length) {
      throw new RangeError('Target and current trials must have the same number count.');
    }
    return Object.freeze(currentNumbers.map((number, position) => number === targetNumbers[position]));
  }

  /** Score only eligible response trials. Listening and warm-up trials are unscored. */
  function assess(answers, expected) {
    validateBooleans(answers, 'Number answers', true);
    validateBooleans(expected, 'Expected number matches', false);
    if (answers.length !== expected.length) {
      throw new RangeError('Number answers and expected matches must have the same length.');
    }
    let correct = 0;
    let omissions = 0;
    for (let position = 0; position < expected.length; position++) {
      if (answers[position] === null) omissions++;
      else if (answers[position] === expected[position]) correct++;
    }
    return Object.freeze({
      decisions: expected.length,
      correct,
      omissions,
      perfect: correct === expected.length
    });
  }

  return Object.freeze({ createGenerator, evaluate, assess });
});
