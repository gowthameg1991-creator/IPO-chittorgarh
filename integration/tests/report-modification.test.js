'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { applyCommand, parseCommand, paginate } = require('../src/report-modification');

function report(names = ['Jio Platforms Ltd.', 'Paras Healthcare Ltd.', 'Tonbo Imaging India Ltd.']) {
  return {
    qualified: names.map((name, index) => ({ issueId: String(100 + index), name, gmp: { percent: 30 - index } })),
    removed: [],
    titleOverride: null,
    version: 1,
  };
}

const order = result => result.report.qualified.map(item => item.name.split(' ')[0]);

function run(text, base = report()) {
  const command = parseCommand(text);
  return command.error ? command : applyCommand(base, command);
}

test('number commands reorder by displayed rank', () => {
  assert.deepEqual(order(run('order 3 1 2')), ['Tonbo', 'Jio', 'Paras']);
  assert.deepEqual(order(run('order 3')), ['Tonbo', 'Jio', 'Paras']);
  assert.deepEqual(order(run('swap 1 3')), ['Tonbo', 'Paras', 'Jio']);
  assert.deepEqual(order(run('put 2 first')), ['Paras', 'Jio', 'Tonbo']);
  assert.deepEqual(order(run('move 3 above 2')), ['Jio', 'Tonbo', 'Paras']);
});

test('name commands accept unique partial names case-insensitively', () => {
  assert.deepEqual(order(run('put tonbo first')), ['Tonbo', 'Jio', 'Paras']);
  assert.deepEqual(order(run('move Paras above jio')), ['Paras', 'Jio', 'Tonbo']);
  assert.deepEqual(order(run('change the order to tonbo, paras, jio')), ['Tonbo', 'Paras', 'Jio']);
  assert.deepEqual(order(run('show only jio and tonbo')), ['Jio', 'Tonbo']);
});

test('remove and add back keep removed IPOs recoverable', () => {
  const removed = run('remove 2');
  assert.deepEqual(order(removed), ['Jio', 'Tonbo']);
  assert.deepEqual(order(run('add paras back', removed.report)), ['Jio', 'Tonbo', 'Paras']);
});

test('every successful change bumps the version without touching values', () => {
  const base = report();
  const result = run('swap 1 2', base);
  assert.equal(result.report.version, 2);
  assert.equal(base.version, 1);
  assert.deepEqual(result.report.qualified.find(item => item.name.startsWith('Jio')), base.qualified[0]);
});

test('unknown, ambiguous or out-of-range references return an error and no report', () => {
  const ambiguous = report(['Alpha Ltd.', 'Alpha Gears Ltd.']);
  for (const [text, base] of [['put 4 first', report()], ['remove zomato', report()], ['put alpha first', ambiguous], ['order 1 1', report()], ['swap 1 1', report()]]) {
    const result = run(text, base);
    assert.ok(result.error, text);
    assert.equal('report' in result, false, text);
  }
  assert.ok(parseCommand('please do something').error);
});

test('help and title commands', () => {
  assert.equal(parseCommand('help').action, 'help');
  assert.equal(run('change the title to IPO WATCH SPECIAL').report.titleOverride, 'IPO WATCH SPECIAL');
});

test('paginates at most three cards per image, balanced across pages', () => {
  assert.deepEqual([1, 3, 4, 7].map(count => paginate(Array.from({ length: count }, (_, index) => index)).map(page => page.length)), [[1], [3], [2, 2], [3, 2, 2]]);
  assert.deepEqual(paginate([1, 2, 3, 4, 5]).flat(), [1, 2, 3, 4, 5]);
  assert.deepEqual(paginate([]), []);
});
