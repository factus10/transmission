// ════════════════════════════════════════════════════════════════════════════
// Page ID — a fixed, zero-padded, sortable identifier per page
//
// Run with `npm test`.
//
// The "#" column is a row's position and shifts when a row is deleted. Page_ID
// is assigned once and never changes or gets reused. These tests pin the rules
// that make that true: the high-water mark, duplicates, values Excel turned
// into numbers, and prefix changes that keep every number.
//
// Uses the same source-lifting sandbox as the other suites (see
// docs/dev/TESTING.md for why renderer.js cannot be require()d).
// ════════════════════════════════════════════════════════════════════════════
'use strict';

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer.js'), 'utf8');

function extract(name) {
  const decl = '\nfunction ' + name + '(';
  const start = source.indexOf(decl);
  if (start < 0) {
    throw new Error(`renderer.js has no top-level "function ${name}(" — renamed, or no longer declared at column 0?`);
  }
  const end = source.indexOf('\n}\n', start);
  if (end < 0) throw new Error(`could not find the closing brace of ${name}()`);
  return source.slice(start + 1, end + 3);
}

// The constants are lifted too, so a changed width or column name is tested as shipped.
function extractConst(name) {
  const m = source.match(new RegExp('\\nconst ' + name + ' = [^;]+;'));
  if (!m) throw new Error(`renderer.js has no top-level "const ${name}"`);
  return m[0].trim();
}

const CONSTS = ['PAGE_ID_COL', 'PAGE_ID_DIGITS_DEFAULT', 'PAGE_ID_DIGITS_MIN', 'PAGE_ID_DIGITS_MAX', 'PAGE_ID_PREFIX_MAX', 'NAV_COL_RESIZABLE', 'NAV_COL_MIN_W'];
const EXTRACTED = ['pageIdDigits', 'pageIdDigitsFor', 'sanitizePageIdPrefix', 'formatPageId', 'parsePageIdNumber', 'assignPageIds',
  'ensurePageIds', 'navColWidthsCss'];

vm.runInThisContext('var state = {};\n' + CONSTS.map(extractConst).join('\n') + '\n' +
  EXTRACTED.map(extract).join('\n'));

const rowsOf = (...ids) => ids.map((id, i) => ({ Address: `https://alpha.edu/p${i}`, Page_ID: id }));
const ids = rows => rows.map(r => r.Page_ID);

describe('harness', () => {
  test('every lifted function and constant resolves', () => {
    for (const n of EXTRACTED) assert.equal(typeof globalThis[n], 'function', n);
    assert.equal(PAGE_ID_COL, 'Page_ID');
  });
});

describe('formatPageId / parsePageIdNumber', () => {
  test('zero-pads to the fixed width, so the IDs sort as text', () => {
    assert.equal(formatPageId(1, ''), '00001');
    assert.equal(formatPageId(42, 'P'), 'P00042');
    const sorted = [9, 10, 100, 2].map(n => formatPageId(n, '')).sort();
    assert.deepEqual(sorted, ['00002', '00009', '00010', '00100']);
  });

  test('pads to the width it is given', () => {
    assert.equal(formatPageId(42, '', 7), '0000042');
    assert.equal(formatPageId(42, 'P', 3), 'P042');
  });

  test('reads the number whatever the prefix, and from a cell Excel made numeric', () => {
    assert.equal(parsePageIdNumber('P00042'), 42);
    assert.equal(parsePageIdNumber('#00007'), 7);
    assert.equal(parsePageIdNumber(1), 1);
    assert.equal(parsePageIdNumber(''), null);
    assert.equal(parsePageIdNumber('abc'), null);
    assert.equal(parsePageIdNumber('00000'), null);
  });
});

describe('pageIdDigits / pageIdDigitsFor', () => {
  test('reads the project setting, clamped, defaulting to 5', () => {
    assert.equal(pageIdDigits({}), 5);
    assert.equal(pageIdDigits({ pageIdDigits: 7 }), 7);
    assert.equal(pageIdDigits({ pageIdDigits: '6' }), 6);
    assert.equal(pageIdDigits({ pageIdDigits: 1 }), PAGE_ID_DIGITS_MIN);
    assert.equal(pageIdDigits({ pageIdDigits: 99 }), PAGE_ID_DIGITS_MAX);
    assert.equal(pageIdDigits({ pageIdDigits: 'x' }), 5);
  });

  test('a first numbering leaves room for ten times the page count', () => {
    assert.equal(pageIdDigitsFor(300), 5);
    assert.equal(pageIdDigitsFor(9999), 5);      // ten times that is 99,990: still 5
    assert.equal(pageIdDigitsFor(10000), 6);
    assert.equal(pageIdDigitsFor(150000), 7);
  });
});

describe('sanitizePageIdPrefix', () => {
  test('accepts letters and punctuation, blank means none', () => {
    assert.equal(sanitizePageIdPrefix('  P '), 'P');
    assert.equal(sanitizePageIdPrefix('#'), '#');
    assert.equal(sanitizePageIdPrefix('AU-'), 'AU-');
    assert.equal(sanitizePageIdPrefix(''), '');
  });

  test('refuses a prefix that would read as part of the number', () => {
    assert.equal(sanitizePageIdPrefix('A1'), null);
    assert.equal(sanitizePageIdPrefix('two words'), null);
    assert.equal(sanitizePageIdPrefix('a,b'), null);
    assert.equal(sanitizePageIdPrefix('X'.repeat(PAGE_ID_PREFIX_MAX + 1)), null);
  });
});

describe('assignPageIds', () => {
  test('a fresh file is numbered in row order from 1', () => {
    const rows = rowsOf('', '', '');
    const res = assignPageIds(rows, '', undefined);
    assert.deepEqual(ids(rows), ['00001', '00002', '00003']);
    assert.equal(res.next, 4);
    assert.equal(res.assigned, 3);
  });

  test('existing IDs never change; new rows continue after the highest', () => {
    const rows = rowsOf('00005', '', '00002');
    assignPageIds(rows, '', undefined);
    assert.deepEqual(ids(rows), ['00005', '00006', '00002']);
  });

  test('a deleted page\'s number is not reused (the high-water mark wins)', () => {
    // Pages 1–10 existed; 9 and 10 were deleted, so the file's highest is 8.
    const rows = rowsOf('00001', '00008', '');
    const res = assignPageIds(rows, '', 11);
    assert.equal(rows[2].Page_ID, '00011');
    assert.equal(res.next, 12);
  });

  test('a duplicate keeps the first; later copies get new numbers', () => {
    const rows = rowsOf('00003', '00003', '00001');
    const res = assignPageIds(rows, '', undefined);
    assert.deepEqual(ids(rows), ['00003', '00004', '00001']);
    assert.equal(res.duplicates, 1);
    assert.equal(res.assigned, 0);
  });

  test('a value Excel stripped of its zeros is re-padded, keeping its number', () => {
    const rows = rowsOf(7, '12', '');
    const res = assignPageIds(rows, '', undefined);
    assert.deepEqual(ids(rows), ['00007', '00012', '00013']);
    assert.equal(res.reformatted, 2);
  });

  test('changing the width rewrites every ID and keeps every number', () => {
    const rows = rowsOf('00001', '00042', '');
    assignPageIds(rows, '', undefined, 7);
    assert.deepEqual(ids(rows), ['0000001', '0000042', '0000043']);
  });

  test('changing the prefix rewrites every ID and keeps every number', () => {
    const rows = rowsOf('00001', 'P00002', '#00003');
    assignPageIds(rows, 'AU-', undefined);
    assert.deepEqual(ids(rows), ['AU-00001', 'AU-00002', 'AU-00003']);
  });

  test('is idempotent', () => {
    const rows = rowsOf('', '00004', 9);
    const first = assignPageIds(rows, 'P', undefined);
    const before = ids(rows);
    const second = assignPageIds(rows, 'P', first.next);
    assert.deepEqual(ids(rows), before);
    assert.equal(second.assigned + second.duplicates + second.reformatted, 0);
    assert.equal(second.next, first.next);
  });

  test('past the padded width the number simply grows', () => {
    const rows = rowsOf('');
    assignPageIds(rows, '', 100000);
    assert.equal(rows[0].Page_ID, '100000');
  });
});

describe('ensurePageIds', () => {
  beforeEach(() => {
    globalThis.state = { headers: ['Address'], editedRows: rowsOf('', ''), projectSettings: {} };
  });

  test('adds the column, numbers the rows and records the high-water mark', () => {
    const res = ensurePageIds();
    assert.equal(state.headers[0], 'Page_ID');
    assert.deepEqual(ids(state.editedRows), ['00001', '00002']);
    assert.equal(state.projectSettings.pageIdNext, 3);
    assert.equal(res.changed, true);
  });

  test('a first numbering records a width with room to grow', () => {
    state.editedRows = Array.from({ length: 12000 }, () => ({ Page_ID: '' }));
    ensurePageIds();
    assert.equal(state.projectSettings.pageIdDigits, 6);
    assert.equal(state.editedRows[0].Page_ID, '000001');
  });

  test('a file already numbered keeps the default width rather than widening on its own', () => {
    state.editedRows = rowsOf('00001', '');
    ensurePageIds();
    assert.equal(state.projectSettings.pageIdDigits, 5);
    assert.deepEqual(ids(state.editedRows), ['00001', '00002']);
  });

  test('uses the project width', () => {
    state.projectSettings.pageIdDigits = 7;
    ensurePageIds();
    assert.deepEqual(ids(state.editedRows), ['0000001', '0000002']);
  });

  test('flags numbers that have outgrown the width', () => {
    state.projectSettings.pageIdDigits = 3;
    state.projectSettings.pageIdNext = 1000;
    assert.equal(ensurePageIds().overflow, true);
    state.projectSettings.pageIdDigits = 4;
    assert.equal(ensurePageIds().overflow, false);
  });

  test('uses the project prefix', () => {
    state.projectSettings.pageIdPrefix = 'P';
    ensurePageIds();
    assert.deepEqual(ids(state.editedRows), ['P00001', 'P00002']);
  });

  test('reports no change the second time', () => {
    ensurePageIds();
    assert.equal(ensurePageIds().changed, false);
  });
});

describe('navColWidthsCss (Sitemap column widths, issue #4)', () => {
  test('styles the header AND every body cell, so re-rendered rows keep the width', () => {
    const css = navColWidthsCss({ 'ne-col-slug': 300.4 });
    assert.match(css, /#nav-editor-col-headers \.ne-col-slug, #nav-editor-body \.ne-col-slug \{ width: 300px; flex: none; \}/);
  });

  test('ignores unknown columns and widths below the minimum', () => {
    assert.equal(navColWidthsCss({ 'ne-col-count': 400, 'ne-col-path': NAV_COL_MIN_W - 1 }), '');
    assert.equal(navColWidthsCss(null), '');
  });
});
