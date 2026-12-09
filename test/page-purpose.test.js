// ════════════════════════════════════════════════════════════════════════════
// Sitemap node Purpose (`Page_Purpose` column, node key `purpose`)
//
// Run with `npm test`. Same sandbox approach as the other suites — see
// docs/dev/TESTING.md.
//
// WHAT THIS GUARDS. Purpose is why a page exists, written for the client. It
// must survive both file formats (it's markdown, so line breaks matter), an
// untouched starter outline must not count as a purpose, and the Build filter
// and export column must read the same definition.
// ════════════════════════════════════════════════════════════════════════════
'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XLSX = require('xlsx');

const root = path.join(__dirname, '..');
const mainSrc = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
const rendererSrc = fs.readFileSync(path.join(root, 'src', 'renderer.js'), 'utf8');

function extractFn(src, name) {
  const start = src.indexOf('\nfunction ' + name + '(');
  if (start < 0) throw new Error(`no top-level "function ${name}("`);
  const end = src.indexOf('\n}\n', start);
  return src.slice(start + 1, end + 3);
}
function extractConst(src, name, terminator) {
  const start = src.indexOf('\nconst ' + name + ' ');
  if (start < 0) throw new Error(`no top-level "const ${name}"`);
  const end = src.indexOf(terminator, start);
  return src.slice(start + 1, end + terminator.length);
}

// ── main.js: parse + the from-scratch Sitemap writer ─────────────────────────
const mainCtx = { XLSX, console };
vm.createContext(mainCtx);
vm.runInContext([
  extractConst(mainSrc, 'MAX_CELL_LEN', ';\n'),
  extractFn(mainSrc, 'clampCell'),
  extractConst(mainSrc, 'NAV_HEADER_TO_KEY', '\n};\n'),
  extractFn(mainSrc, 'parseNavSheet'),
  extractFn(mainSrc, 'navTreeFromFlatNodes'),
].join('\n') + '\nthis.NAV_HEADER_TO_KEY = NAV_HEADER_TO_KEY;', mainCtx);

// writeWorkbook's "create a new Sitemap sheet" branch — every project export
// takes it (navSheetInfo is null for .transmission files). Lifted verbatim.
const scratchStart = mainSrc.indexOf("const nsHeaders = ['ID', 'Number', 'ParentNumber'");
const scratchEnd = mainSrc.indexOf('workbook.Sheets[nsName] = XLSX.utils.aoa_to_sheet(rebuilt);', scratchStart);
assert.ok(scratchStart > 0 && scratchEnd > scratchStart, 'from-scratch Sitemap writer not found');
const writeScratch = vm.runInContext(`(function (allNavNodes) {\n${mainSrc.slice(scratchStart, scratchEnd)}\nreturn rebuilt; })`, mainCtx);

// ── renderer.js: purpose helpers, Build filter, export columns ───────────────
const rCtx = { console };
vm.createContext(rCtx);
vm.runInContext([
  extractConst(rendererSrc, 'NAV_PURPOSE_SCAFFOLD', "].join('\\n');"),
  extractFn(rendererSrc, 'isNavPurposeScaffoldOnly'),
  extractFn(rendererSrc, 'navNodePurpose'),
  extractFn(rendererSrc, 'matchesNavBuildFilter'),
  extractFn(rendererSrc, 'navExportColumnDefs'),
].join('\n') + '\nthis.NAV_PURPOSE_SCAFFOLD = NAV_PURPOSE_SCAFFOLD;', rCtx);

const PURPOSE = [
  '**What this page does:** Lists every undergraduate major at Alpha University.',
  '**Why it matters:** Far more traffic than the programs overview; it matches how people search.',
  '',
  '- Choosing a field, not the school',
].join('\n');

const node = (over) => Object.assign({
  id: '00001', number: '1', label: 'Majors', path: 'majors', sortID: '1', parentNumber: '',
  computedPath: 'majors', breadcrumb: 'Majors', children: [],
}, over);

describe('round-trip', () => {
  test('xlsx: the from-scratch Sitemap sheet carries Page_Purpose, line breaks intact', () => {
    const aoa = writeScratch([node({ purpose: PURPOSE }), node({ id: '00002', number: '2', label: 'Programs', purpose: '' })]);
    assert.ok(aoa[0].includes('Page_Purpose'));
    const parsed = mainCtx.parseNavSheet(XLSX.utils.aoa_to_sheet(aoa));
    assert.equal(parsed.nodes[0].purpose, PURPOSE);
    assert.equal(parsed.nodes[1].purpose, '');
  });

  test('xlsx: a sheet written before the column existed reads purpose as blank', () => {
    const ws = XLSX.utils.aoa_to_sheet([['ID', 'Number', 'Label'], ['00001', '1', 'Majors']]);
    assert.equal(mainCtx.parseNavSheet(ws).nodes[0].purpose, '');
  });

  test('.transmission: flat node JSON → tree keeps purpose', () => {
    assert.equal(mainCtx.NAV_HEADER_TO_KEY.Page_Purpose, 'purpose');
    const tree = mainCtx.navTreeFromFlatNodes([{ id: '00001', number: '1', label: 'Majors', purpose: PURPOSE }]);
    assert.equal(tree.nodes[0].purpose, PURPOSE);
  });

  test('the in-place Sitemap rewrite adds and writes the column', () => {
    const ensure = mainSrc.slice(mainSrc.indexOf('const ensureCols = ['), mainSrc.indexOf('ensureCols.forEach'));
    assert.ok(ensure.includes("'Page_Purpose'"), 'Page_Purpose missing from ensureCols');
    assert.match(mainSrc, /newRow\[colIdx\.purpose\]\s*=\s*clampCell\(node\.purpose/);
  });

  test('the save payload carries purpose', () => {
    const fn = extractFn(rendererSrc, 'buildSavePayload');
    assert.match(fn, /purpose:\s*n\.purpose/);
  });
});

describe('scaffold', () => {
  test('an untouched starter outline is not a purpose', () => {
    const S = rCtx.NAV_PURPOSE_SCAFFOLD;
    assert.equal(rCtx.isNavPurposeScaffoldOnly(S), true);
    assert.equal(rCtx.isNavPurposeScaffoldOnly('  ' + S.replace(/\n/g, '\n\n') + '\n'), true, 'whitespace differences still count as untouched');
    assert.equal(rCtx.isNavPurposeScaffoldOnly(S.replace('does:** ', 'does:** Lists majors')), false);
    assert.equal(rCtx.isNavPurposeScaffoldOnly(''), false);
    assert.equal(rCtx.navNodePurpose({ purpose: S }), '');
    assert.equal(rCtx.navNodePurpose({ purpose: '  Why  ' }), 'Why');
  });
});

describe('Build filter', () => {
  test('has / no purpose', () => {
    const f = rCtx.matchesNavBuildFilter;
    assert.equal(f({ purpose: PURPOSE }, '__purpose__has'), true);
    assert.equal(f({ purpose: '' }, '__purpose__has'), false);
    assert.equal(f({}, '__purpose__none'), true);
    assert.equal(f({ purpose: '   ' }, '__purpose__none'), true);
    assert.equal(f({ purpose: rCtx.NAV_PURPOSE_SCAFFOLD }, '__purpose__none'), true, 'a bare outline is still "no purpose"');
  });

  test('both dropdown builders offer it', () => {
    const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
    assert.ok(html.includes('value="__purpose__has"') && html.includes('value="__purpose__none"'));
    const pop = extractFn(rendererSrc, 'populateNavBuildFilter');
    assert.ok(pop.includes("'__purpose__has'") && pop.includes("'__purpose__none'"));
  });
});

describe('export column', () => {
  test('Purpose is a nav-export column and reads the same definition', () => {
    const def = rCtx.navExportColumnDefs().find(d => d.key === 'purpose');
    assert.ok(def, 'no purpose column');
    assert.equal(def.label, 'Purpose');
    assert.equal(def.get({ purpose: PURPOSE }), PURPOSE);
    assert.equal(def.get({ purpose: rCtx.NAV_PURPOSE_SCAFFOLD }), '');
  });
});
