// ════════════════════════════════════════════════════════════════════════════
// Page Guides — the client-facing per-page export (src/page-guides.js +
// buildPageGuidesModel in renderer.js)
//
// Run with `npm test`. Same sandbox approach as the other suites — see
// docs/dev/TESTING.md.
//
// WHAT THIS GUARDS. The guide is handed to a client, so the load-bearing rule
// is that a node's Notes (the audit's internal working log) never reaches it —
// in the model, the HTML or the Word file. Then: which nodes get a section, how
// gaps are listed, a heading outline with no skipped levels, markdown headings
// demoted so they can't pose as pages, and a Word package that is well-formed.
// ════════════════════════════════════════════════════════════════════════════
'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const JSZip = require('jszip');
const PageGuides = require('../src/page-guides');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer.js'), 'utf8');
function extract(name) {
  const start = source.indexOf('\nfunction ' + name + '(');
  if (start < 0) throw new Error(`renderer.js has no top-level "function ${name}("`);
  const end = source.indexOf('\n}\n', start);
  return source.slice(start + 1, end + 3);
}
function extractConst(name, terminator) {
  const start = source.indexOf('\nconst ' + name + ' ');
  const end = source.indexOf(terminator, start);
  return source.slice(start + 1, end + terminator.length);
}

vm.runInThisContext(String.raw`
const AUDIENCE_NONE = '— None (no target audience)';
var state = null;
function computedPathToUrl(p) { return p ? 'https://alpha.edu/' + p : ''; }
function getNavNodesForExport() { return state.navNodes.filter(n => n.pageStatus === 'Built'); }
function navEffectiveAudienceMap() {
  const m = new Map();
  state.navNodes.forEach(n => m.set(n.id, { audiences: n.audiences ? n.audiences.split(', ') : [] }));
  return m;
}
function navLiveSourcePagesByNode() {
  return new Map([['00002', [{ url: 'https://alpha.edu/academics/majors', title: 'Majors | Alpha University', mergeCount: 2 }]]]);
}
` + '\n' + [
  extractConst('NAV_PURPOSE_SCAFFOLD', "].join('\\n');"),
  extract('isNavPurposeScaffoldOnly'), extract('navNodePurpose'),
  extractConst('PAGE_GUIDES_DEFAULTS', '\n};\n'),
  extract('pageGuidesEligible'), extract('buildPageGuidesModel'),
].join('\n') + '\nglobalThis.__pgSetState = (s) => { state = s; };');
const ctx = {
  setState: (s) => globalThis.__pgSetState(s),
  buildPageGuidesModel: (o) => globalThis.buildPageGuidesModel(o),
  NAV_PURPOSE_SCAFFOLD: vm.runInThisContext('NAV_PURPOSE_SCAFFOLD'),
};

const SECRET = 'INTERNAL-NOTE redirect pass 3, confirm with Beta College';

// Alpha University sample sitemap:
//   Academics (Header) ─┬─ Majors (purpose)
//                       ├─ Programs (no purpose)
//                       └─ Biology (purpose, phased Future)
//   Admissions (purpose) ── Visit (purpose)
//   Alias → Majors · External link · Shared footer (Fragment)
function tree() {
  const n = (id, label, over = {}) => Object.assign({
    id, label, breadcrumb: label, computedPath: label.toLowerCase(), notes: SECRET, children: [],
  }, over);
  const majors = n('00002', 'Majors', {
    breadcrumb: 'Academics > Majors', audiences: 'Prospective Students', buildPattern: 'Listing',
    purpose: '**What this page does:** Lists every major.\n\n## Background\nMajors draws far more traffic.',
    buildGuidance: 'Use the filterable listing.', writerBrief: 'Plain language.', pageStatus: 'Built',
  });
  const programs = n('00003', 'Programs', { breadcrumb: 'Academics > Programs' });
  const biology = n('00004', 'Biology', { purpose: 'Why biology.', phase: 'Future' });
  const academics = n('00001', 'Academics', { nodeType: 'Header', children: [majors, programs, biology] });
  const visit = n('00006', 'Visit', { purpose: 'Book a campus visit.' });
  const admissions = n('00005', 'Admissions', { purpose: 'How to apply.', children: [visit] });
  const alias = n('00007', 'Majors (alias)', { refNodeId: '00002', purpose: 'dup' });
  const ext = n('00008', 'Athletics', { url: 'https://athletics.alpha.edu', purpose: 'off-site' });
  const frag = n('00009', 'Shared footer', { nodeType: 'Fragment', purpose: 'footer' });
  return [academics, admissions, alias, ext, frag];
}
function flat(nodes, out = []) { nodes.forEach(x => { out.push(x); flat(x.children, out); }); return out; }
function setTree(t = tree()) { ctx.setState({ navTree: t, navNodes: flat(t), projectSettings: { clientName: 'Alpha University' } }); return t; }
const build = (opts) => ctx.buildPageGuidesModel(opts);

describe('Notes never reach the client', () => {
  test('not in the model, the HTML, or any part of the .docx', async () => {
    setTree();
    const { model } = build({ buildGuidance: true, writerBrief: true });
    assert.ok(!JSON.stringify(model).includes('INTERNAL-NOTE'), 'model carries Notes');
    assert.ok(!PageGuides.toHtml(model).includes('INTERNAL-NOTE'), 'HTML carries Notes');
    const parts = PageGuides.docxParts(model);
    for (const [name, xml] of Object.entries(parts)) assert.ok(!xml.includes('INTERNAL-NOTE'), `${name} carries Notes`);
    // And the packaged bytes, for good measure.
    const zip = await JSZip.loadAsync(await PageGuides.buildDocx(model, JSZip));
    for (const f of Object.keys(zip.files)) assert.ok(!(await zip.file(f)?.async('string') || '').includes('INTERNAL-NOTE'));
  });

  test('buildPageGuidesModel never reads node.notes', () => {
    assert.ok(!/\.notes\b/.test(extract('buildPageGuidesModel')));
  });
});

describe('which nodes get a section', () => {
  test('aliases, external links, Fragments and phased pages are left out', () => {
    setTree();
    const labels = build({ headings: 'flat' }).model.pages.map(p => p.label);
    assert.deepEqual(labels, ['Majors', 'Admissions', 'Visit']);
  });

  test('phased pages are opt-in', () => {
    setTree();
    assert.ok(build({ includePhased: true }).model.pages.some(p => p.label === 'Biology'));
  });

  test('pages without a purpose are listed at the end, or skipped', () => {
    setTree();
    const listed = build({ missing: 'list' });
    assert.deepEqual(listed.model.missing.map(m => m.label), ['Programs'], 'a Header is never "missing" a purpose');
    assert.equal(listed.counts.withPurpose, 3);
    assert.equal(listed.counts.missing, 1);
    assert.equal(build({ missing: 'skip' }).model.missing, null);
  });

  test('branch scope covers the node and its descendants', () => {
    setTree();
    const { model } = build({ scope: 'branch', branchId: '00005' });
    assert.deepEqual(model.pages.map(p => p.label), ['Admissions', 'Visit']);
    assert.match(model.intro, /Admissions/);
  });

  test('filtered scope reuses the export filter', () => {
    setTree();
    assert.deepEqual(build({ scope: 'filtered' }).model.pages.map(p => p.label), ['Majors']);
  });
});

describe('headings', () => {
  test('nested: a Header without a purpose still heads its pages, with no skipped levels', () => {
    setTree();
    const pages = build({ headings: 'nested' }).model.pages;
    assert.deepEqual(pages.map(p => [p.label, p.level, !!p.headingOnly]), [
      ['Academics', 2, true], ['Majors', 3, false], ['Admissions', 2, false], ['Visit', 3, false],
    ]);
    for (let i = 1; i < pages.length; i++) assert.ok(pages[i].level <= pages[i - 1].level + 1, 'outline skips a level');
  });

  test('nested: a skipped page never leaves a gap below it', () => {
    const t = setTree();
    t[1].purpose = '';   // Admissions now has no purpose, so Visit moves up a level
    ctx.setState({ navTree: t, navNodes: flat(t), projectSettings: {} });
    const visit = build({ headings: 'nested' }).model.pages.find(p => p.label === 'Visit');
    assert.equal(visit.level, 2);
  });

  test('flat: every page is one level', () => {
    setTree();
    assert.ok(build({ headings: 'flat' }).model.pages.every(p => p.level === 2 && !p.headingOnly));
  });

  test('a heading typed inside a purpose is demoted, in HTML and Word', () => {
    setTree();
    const { model } = build({ headings: 'flat' });
    const html = PageGuides.toHtml(model);
    assert.ok(!/<h\d[^>]*>Background/.test(html));
    assert.match(html, /<strong>Background<\/strong>/);
    const doc = PageGuides.docxParts(model)['word/document.xml'];
    const headingParas = doc.match(/<w:pStyle w:val="Heading\d"\/><\/w:pPr>.*?<\/w:p>/g) || [];
    assert.ok(!headingParas.some(p => p.includes('Background')));
  });
});

describe('page contents', () => {
  test('fields follow the options', () => {
    setTree();
    const majors = (o) => build(Object.assign({ headings: 'flat' }, o)).model.pages.find(p => p.label === 'Majors');
    const all = majors({ buildGuidance: true, writerBrief: true });
    assert.equal(all.url, 'https://alpha.edu/majors');
    assert.deepEqual(all.audiences, ['Prospective Students']);
    assert.equal(all.pattern, 'Listing');
    assert.equal(all.buildGuidance, 'Use the filterable listing.');
    assert.equal(all.sourcePages[0].mergeCount, 2);
    const lean = majors({ audiences: false, pattern: false, sources: false });
    assert.deepEqual(lean.audiences, []);
    assert.equal(lean.pattern, '');
    assert.equal(lean.buildGuidance, '', 'guidance is opt-in');
    assert.deepEqual(lean.sourcePages, []);
  });

  test('an untouched starter outline does not count as a purpose', () => {
    const t = setTree();
    t[1].purpose = ctx.NAV_PURPOSE_SCAFFOLD;
    ctx.setState({ navTree: t, navNodes: flat(t), projectSettings: {} });
    assert.ok(!build({ headings: 'flat' }).model.pages.some(p => p.label === 'Admissions'));
  });
});

describe('markdown', () => {
  test('inline and block subset', () => {
    assert.equal(PageGuides.markdownToHtml('a **b** *c* `d` [e](https://alpha.edu)'),
      '<p>a <strong>b</strong> <em>c</em> <code>d</code> <a href="https://alpha.edu">e</a></p>');
    assert.equal(PageGuides.markdownToHtml('- one\n- two\n\n1. x'), '<ul><li>one</li><li>two</li></ul><ol><li>x</li></ol>');
    assert.equal(PageGuides.markdownToHtml('line one\nline two'), '<p>line one<br>line two</p>');
  });

  test('snake_case is not italic, and only web/mailto links become links', () => {
    assert.equal(PageGuides.markdownToHtml('page_purpose_field'), '<p>page_purpose_field</p>');
    assert.equal(PageGuides.markdownToHtml('[x](javascript:void)'), '<p>x</p>');
  });

  test('HTML is escaped', () => {
    assert.ok(!PageGuides.markdownToHtml('<script>x</script>').includes('<script>'));
  });
});

// A small well-formedness check — enough to catch an unclosed or misnested tag,
// which is what makes Word refuse a file.
function assertWellFormed(xml, name) {
  const body = xml.replace(/^<\?xml[^>]*\?>/, '');
  const stack = [];
  const re = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g;
  let m, last = 0;
  while ((m = re.exec(body))) {
    assert.ok(!/[<>]/.test(body.slice(last, m.index)), `${name}: stray angle bracket near ${m.index}`);
    last = re.lastIndex;
    if (m[4]) continue;
    if (m[1]) assert.equal(stack.pop(), m[2], `${name}: mismatched </${m[2]}>`);
    else stack.push(m[2]);
  }
  assert.deepEqual(stack, [], `${name}: unclosed ${stack.join(', ')}`);
}

describe('Word package', () => {
  test('every part is well-formed XML', () => {
    setTree();
    const { model } = build({ buildGuidance: true, writerBrief: true });
    model.pages[1].purpose += '\n\nBad \u0001control & <angle> "quotes"\n\n1. first\n2. second\n\n1. restart';
    for (const [name, xml] of Object.entries(PageGuides.docxParts(model))) assertWellFormed(xml, name);
  });

  test('real heading styles, a TOC field, one numbering instance per list, external links', () => {
    setTree();
    const { model } = build({ headings: 'nested' });
    model.pages.find(p => p.label === 'Visit').purpose = '1. a\n2. b\n\n- x\n\n1. c\n\n[Schedule](https://alpha.edu/visit)';
    const parts = PageGuides.docxParts(model);
    const doc = parts['word/document.xml'];
    assert.match(doc, /<w:pStyle w:val="Title"\/>/);
    assert.match(doc, /<w:pStyle w:val="Heading2"\/><\/w:pPr><w:r><w:t xml:space="preserve">Academics</);
    assert.match(doc, /<w:pStyle w:val="Heading3"\/><\/w:pPr><w:r><w:t xml:space="preserve">Majors</);
    assert.match(doc, /TOC \\o "2-3"/);
    const numIds = new Set([...doc.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map(x => x[1]));
    assert.ok(numIds.size >= 4, 'each list (two numbered, a bullet list, the missing list) gets its own numbering');
    assert.match(parts['word/_rels/document.xml.rels'], /Target="https:\/\/alpha\.edu\/visit" TargetMode="External"/);
    assert.match(parts['word/styles.xml'], /w:styleId="Heading2".*?<w:outlineLvl w:val="1"\/>/s);
    assert.ok(!doc.includes('\u0001'));
  });

  test('buildDocx produces a zip Word can open', async () => {
    setTree();
    const buf = await PageGuides.buildDocx(build({}).model, JSZip);
    const zip = await JSZip.loadAsync(buf);
    for (const p of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', 'docProps/core.xml']) {
      assert.ok(zip.file(p), `missing ${p}`);
    }
  });
});
