const assert = require('node:assert/strict');
const test = require('node:test');
const { parseKeys, isAuthorized } = require('./auth');

const KEY = 'k'.repeat(43);

test('accepts the configured key, rejects everything else', () => {
    const keys = parseKeys(KEY);
    assert.equal(isAuthorized(`Bearer ${KEY}`, keys), true);
    assert.equal(isAuthorized(`Bearer ${KEY}x`, keys), false);
    assert.equal(isAuthorized('Bearer ', keys), false);
    assert.equal(isAuthorized(KEY, keys), false);
    assert.equal(isAuthorized(undefined, keys), false);
});

test('several named keys; short or empty keys are ignored (fail closed)', () => {
    const other = 'o'.repeat(43);
    const keys = parseKeys(`${KEY}, ${other},short,`);
    assert.equal(keys.length, 2);
    assert.equal(isAuthorized(`Bearer ${other}`, keys), true);
    assert.equal(isAuthorized('Bearer short', keys), false);
    assert.equal(parseKeys('').length, 0);
    assert.equal(isAuthorized('Bearer ', parseKeys('')), false);
});
