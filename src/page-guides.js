// ─── Page Guides: a client-facing, per-page document built from the sitemap ──
//
// One section per sitemap node: where it sits, its URL, who it serves, and its
// Purpose (why the page exists), optionally with the build pattern, build
// guidance, writer brief and the current pages feeding it. The renderer builds
// a plain MODEL (buildPageGuidesModel() in renderer.js) and this module turns
// that model into either an HTML report body or a Word .docx package, so the
// two outputs can't drift apart.
//
// The model never carries a node's Notes. Notes is the audit's working log
// (redirect passes, reminders, dated feedback) and Purpose is the part written
// for the client, which is the whole reason this document exists. Keep it that
// way: this module renders whatever it is handed.
//
// Model:
//   { title, metaLines: [string], intro?: string,
//     pages: [{ level: 2..6, label, headingOnly?, breadcrumb?, url?,
//               audiences?: [string], pattern?, purpose? (markdown),
//               buildGuidance? (markdown), writerBrief? (markdown),
//               sourcePages?: [{ title, url, mergeCount }] }],
//     missing?: [{ label, breadcrumb, url }] | null,   // null/absent = not listed
//     missingLabel?: string }
//
// Markdown support is deliberately small — the subset the app's markdown
// toolbar writes (paragraphs, hard line breaks, - / 1. lists, > quotes,
// **bold**, *italic*, `code`, [links](https://…)). Headings inside a field are
// DEMOTED to bold paragraphs: the guide's own heading levels are its table of
// contents, and a "## Background" typed into one page's purpose would otherwise
// appear in the outline as if it were a page.
//
// Loaded two ways — keep it dependency-free and DOM-free:
//   • renderer: <script src="page-guides.js"> → window.PageGuides
//   • main:     require('./src/page-guides') (JSZip is passed in to buildDocx)

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PageGuides = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── Markdown (small subset) ─────────────────────────────────────────────

  /** Inline markdown → runs [{ text, b?, i?, code?, href? }]. */
  function parseInline(s, fmt) {
    fmt = fmt || {};
    const out = [];
    let buf = '';
    const flush = () => { if (buf) { out.push(Object.assign({}, fmt, { text: buf })); buf = ''; } };
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      // Backslash escape
      if (ch === '\\' && i + 1 < s.length && /[\\`*_[\]()#>+\-.!]/.test(s[i + 1])) { buf += s[i + 1]; i += 2; continue; }
      // `code`
      if (ch === '`') {
        const j = s.indexOf('`', i + 1);
        if (j > i + 1) { flush(); out.push(Object.assign({}, fmt, { text: s.slice(i + 1, j), code: true })); i = j + 1; continue; }
      }
      // **bold** / __bold__
      if ((ch === '*' || ch === '_') && s[i + 1] === ch) {
        const j = s.indexOf(ch + ch, i + 2);
        if (j > i + 2) { flush(); out.push(...parseInline(s.slice(i + 2, j), Object.assign({}, fmt, { b: true }))); i = j + 2; continue; }
      }
      // *italic* / _italic_ (underscore only at a word boundary, so snake_case survives)
      if (ch === '*' || (ch === '_' && (i === 0 || !/[A-Za-z0-9]/.test(s[i - 1])))) {
        let j = i + 1;
        while (j < s.length) {
          j = s.indexOf(ch, j);
          if (j < 0) break;
          if (s[j + 1] !== ch && (ch === '*' || j + 1 >= s.length || !/[A-Za-z0-9]/.test(s[j + 1]))) break;
          j += 2;
        }
        if (j > i + 1 && s[i + 1] !== ' ') {
          flush(); out.push(...parseInline(s.slice(i + 1, j), Object.assign({}, fmt, { i: true }))); i = j + 1; continue;
        }
      }
      // [text](url)
      if (ch === '[') {
        const m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(s.slice(i));
        if (m) {
          flush();
          const href = /^(https?:\/\/|mailto:)/i.test(m[2]) ? m[2] : '';
          out.push(...parseInline(m[1], href ? Object.assign({}, fmt, { href }) : fmt));
          i += m[0].length; continue;
        }
      }
      buf += ch; i++;
    }
    flush();
    return out;
  }

  /** Block markdown → [{ type: 'p'|'ul'|'ol'|'quote', strong?, lines?: [runs[]], items?: [runs[]] }].
   *  A paragraph's source lines stay separate lines (hard breaks), matching how
   *  the app's own markdown preview treats them. */
  function parseMarkdown(md) {
    const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let para = null, list = null, quote = null;
    const close = () => {
      if (para) { blocks.push({ type: 'p', lines: para.map(l => parseInline(l)) }); para = null; }
      if (list) { blocks.push({ type: list.type, items: list.items.map(t => parseInline(t)) }); list = null; }
      if (quote) { blocks.push({ type: 'quote', lines: quote.map(l => parseInline(l)) }); quote = null; }
    };
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');
      if (!line.trim()) { close(); continue; }
      let m;
      if ((m = /^\s{0,3}#{1,6}\s+(.*?)\s*#*$/.exec(line))) {
        close();
        blocks.push({ type: 'p', strong: true, lines: [parseInline(m[1])] });
        continue;
      }
      if ((m = /^\s*[-*+]\s+(.*)$/.exec(line)) || (m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
        const type = /^\s*\d/.test(line) ? 'ol' : 'ul';
        if (para || quote || (list && list.type !== type)) close();
        if (!list) list = { type, items: [] };
        list.items.push(m[1]);
        continue;
      }
      if ((m = /^\s*>\s?(.*)$/.exec(line))) {
        if (para || list) close();
        (quote = quote || []).push(m[1]);
        continue;
      }
      // An indented line right after a list item continues that item.
      if (list && /^\s+/.test(raw)) { list.items[list.items.length - 1] += ' ' + line.trim(); continue; }
      if (list || quote) close();
      (para = para || []).push(line.trim());
    }
    close();
    return blocks;
  }

  // ── HTML ────────────────────────────────────────────────────────────────

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function runsHtml(runs) {
    return runs.map(r => {
      let t = r.code ? `<code>${esc(r.text)}</code>` : esc(r.text);
      if (r.i) t = `<em>${t}</em>`;
      if (r.b) t = `<strong>${t}</strong>`;
      if (r.href) t = `<a href="${esc(r.href)}">${t}</a>`;
      return t;
    }).join('');
  }

  function markdownToHtml(md) {
    return parseMarkdown(md).map(b => {
      if (b.type === 'ul' || b.type === 'ol') return `<${b.type}>${b.items.map(it => `<li>${runsHtml(it)}</li>`).join('')}</${b.type}>`;
      const inner = b.lines.map(runsHtml).join('<br>');
      if (b.type === 'quote') return `<blockquote>${inner}</blockquote>`;
      return `<p>${b.strong ? `<strong>${inner}</strong>` : inner}</p>`;
    }).join('');
  }

  function slugId(label, i) {
    return 'pg-' + (i + 1) + '-' + String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  }

  /** CSS for the HTML guide. Scoped under .page-guides so it can sit inside
   *  the app's report preview as well as the standalone export. */
  const HTML_CSS = `
    .page-guides .pg-intro { font-size: 13px; color: #444; margin: 0 0 14px; }
    .page-guides .pg-toc { font-size: 13px; margin: 0 0 20px; padding: 10px 16px; background: #fafafa; border: 1px solid #eee; border-radius: 6px; }
    .page-guides .pg-toc ul { list-style: none; margin: 4px 0 0; padding: 0; }
    .page-guides .pg-toc li { margin: 2px 0; }
    .page-guides .pg-toc a { color: #1e40af; text-decoration: none; }
    .page-guides .pg-page { margin: 0 0 22px; break-inside: avoid-page; }
    .page-guides h2, .page-guides h3, .page-guides h4, .page-guides h5, .page-guides h6 { margin: 22px 0 6px; }
    .page-guides h2 { border-bottom: 1px solid #ddd; padding-bottom: 4px; }
    .page-guides .pg-meta { font-size: 12px; color: #555; margin: 0 0 8px; line-height: 1.6; }
    .page-guides .pg-meta b { color: #333; font-weight: 600; }
    .page-guides .pg-url { font-family: 'SF Mono', Menlo, monospace; font-size: 11px; word-break: break-all; }
    .page-guides .pg-label { font-size: 11px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: #166534; margin: 10px 0 2px; }
    .page-guides .pg-field p { margin: 0 0 6px; font-size: 13px; line-height: 1.55; }
    .page-guides .pg-field ul, .page-guides .pg-field ol { margin: 0 0 6px; padding-left: 22px; font-size: 13px; }
    .page-guides .pg-field blockquote { margin: 0 0 6px; padding-left: 10px; border-left: 3px solid #ddd; color: #555; font-size: 13px; }
    .page-guides .pg-sources { margin: 0; padding-left: 20px; font-size: 12px; }
    .page-guides .pg-merge { display: inline-block; font-size: 10px; font-weight: 600; padding: 0 5px; border-radius: 3px; background: #fef3c7; color: #92400e; margin-left: 4px; }
    .page-guides .pg-missing td { font-size: 12px; }
  `;

  /** The guide as an HTML report body (the report shell adds the H1 title). */
  function toHtml(model) {
    const pages = model.pages || [];
    const parts = [`<style>${HTML_CSS}</style><div class="page-guides">`];
    if (model.intro) parts.push(`<p class="pg-intro">${esc(model.intro)}</p>`);
    if (pages.length > 1) {
      const min = Math.min(...pages.map(p => p.level));
      parts.push(`<nav class="pg-toc" aria-label="Contents"><strong>Contents</strong><ul>${
        pages.map((p, i) => `<li style="padding-left:${(p.level - min) * 16}px;"><a href="#${slugId(p.label, i)}">${esc(p.label)}</a></li>`).join('')
      }</ul></nav>`);
    }
    pages.forEach((p, i) => {
      const lvl = Math.max(2, Math.min(6, p.level || 2));
      parts.push(`<section class="pg-page"><h${lvl} id="${slugId(p.label, i)}">${esc(p.label)}</h${lvl}>`);
      if (!p.headingOnly) {
        const meta = [];
        if (p.breadcrumb) meta.push(`<b>Location:</b> ${esc(p.breadcrumb)}`);
        if (p.url) meta.push(`<b>URL:</b> <span class="pg-url">${esc(p.url)}</span>`);
        if (p.audiences && p.audiences.length) meta.push(`<b>Audiences:</b> ${esc(p.audiences.join(', '))}`);
        if (p.pattern) meta.push(`<b>Page type:</b> ${esc(p.pattern)}`);
        if (meta.length) parts.push(`<p class="pg-meta">${meta.join('<br>')}</p>`);
        const field = (label, md) => { if (String(md || '').trim()) parts.push(`<div class="pg-label">${esc(label)}</div><div class="pg-field">${markdownToHtml(md)}</div>`); };
        field('Purpose', p.purpose);
        field('Build guidance', p.buildGuidance);
        field('Writer brief', p.writerBrief);
        if (p.sourcePages && p.sourcePages.length) {
          parts.push(`<div class="pg-label">Current pages feeding this page</div><ul class="pg-sources">${
            p.sourcePages.map(sp => `<li>${sp.title ? esc(sp.title) + ' — ' : ''}<span class="pg-url">${esc(sp.url)}</span>${
              sp.mergeCount > 0 ? `<span class="pg-merge">merges ${sp.mergeCount}</span>` : ''}</li>`).join('')
          }</ul>`);
        }
      }
      parts.push('</section>');
    });
    if (Array.isArray(model.missing) && model.missing.length) {
      parts.push(`<section class="pg-page pg-missing"><h2 id="pg-missing">${esc(model.missingLabel || 'No purpose recorded yet')}</h2>
        <table><thead><tr><th>Page</th><th>Location</th><th>URL</th></tr></thead><tbody>${
          model.missing.map(m => `<tr><td>${esc(m.label)}</td><td>${esc(m.breadcrumb || '')}</td><td class="pg-url">${esc(m.url || '')}</td></tr>`).join('')
        }</tbody></table></section>`);
    }
    parts.push('</div>');
    return parts.join('');
  }

  // ── Word (.docx) ────────────────────────────────────────────────────────

  // Characters XML 1.0 forbids outright (a crawl's titles occasionally carry them,
  // and one would make Word refuse the whole file).
  const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
  function xesc(s) {
    return String(s == null ? '' : s).replace(BAD_XML, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /** A run's XML. `extra` is additional rPr (e.g. a character style). */
  function runXml(text, fmt) {
    fmt = fmt || {};
    const rPr = [];
    if (fmt.rStyle) rPr.push(`<w:rStyle w:val="${fmt.rStyle}"/>`);
    if (fmt.code) rPr.push('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>');
    if (fmt.b) rPr.push('<w:b/>');
    if (fmt.i) rPr.push('<w:i/>');
    if (fmt.color) rPr.push(`<w:color w:val="${fmt.color}"/>`);
    if (fmt.sz) rPr.push(`<w:sz w:val="${fmt.sz}"/>`);
    return `<w:r>${rPr.length ? `<w:rPr>${rPr.join('')}</w:rPr>` : ''}<w:t xml:space="preserve">${xesc(text)}</w:t></w:r>`;
  }

  function docxWriter() {
    const rels = [];          // hyperlink relationships: [{ id, target }]
    const nums = [];          // numbering instances: [{ id, abstract }]
    const relFor = (href) => {
      let r = rels.find(x => x.target === href);
      if (!r) { r = { id: 'rIdLink' + (rels.length + 1), target: href }; rels.push(r); }
      return r.id;
    };
    const newNum = (abstract) => { const id = nums.length + 1; nums.push({ id, abstract }); return id; };
    const runsXml = (runs, base) => runs.map(r => {
      const fmt = Object.assign({}, base || {}, r);
      if (r.href) return `<w:hyperlink r:id="${relFor(r.href)}">${runXml(r.text, Object.assign(fmt, { rStyle: 'Hyperlink' }))}</w:hyperlink>`;
      return runXml(r.text, fmt);
    }).join('');
    const para = (style, inner, pPrExtra) =>
      `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${pPrExtra || ''}</w:pPr>${inner}</w:p>`;
    const BR = '<w:r><w:br/></w:r>';
    const markdownXml = (md) => parseMarkdown(md).map(b => {
      if (b.type === 'ul' || b.type === 'ol') {
        const numId = newNum(b.type === 'ul' ? 1 : 2);
        return b.items.map(it => para('ListParagraph', runsXml(it), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>`)).join('');
      }
      const inner = b.lines.map(l => runsXml(l, b.strong ? { b: true } : null)).join(BR);
      return para(b.type === 'quote' ? 'Quote' : null, inner);
    }).join('');
    return { rels, nums, relFor, newNum, runsXml, para, BR, markdownXml };
  }

  function documentXml(model, w) {
    const pages = model.pages || [];
    const body = [];
    body.push(w.para('Title', runXml(model.title || 'Page Guides')));
    (model.metaLines || []).filter(Boolean).forEach(l => body.push(w.para('Subtitle', runXml(l))));
    if (model.intro) body.push(w.para(null, runXml(model.intro)));

    // Table of contents: a real TOC field over the guide's heading levels, with
    // the page list as its cached result so it reads correctly before Word
    // updates it (and in Pages / Google Docs, which never do).
    if (pages.length > 1) {
      const min = Math.min(...pages.map(p => p.level));
      const maxLvl = Math.min(6, Math.max(...pages.map(p => p.level)));
      body.push(w.para('TOCHeading', runXml('Contents')));
      const entries = pages.map(p => ({ style: 'TOC' + Math.min(9, p.level - min + 1), text: p.label }));
      if (Array.isArray(model.missing) && model.missing.length) entries.push({ style: 'TOC1', text: model.missingLabel || 'No purpose recorded yet' });
      entries.forEach((e, i) => {
        let inner = '';
        if (i === 0) inner += `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "${min}-${maxLvl}" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
        inner += runXml(e.text);
        if (i === entries.length - 1) inner += '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
        body.push(w.para(e.style, inner));
      });
    }

    pages.forEach(p => {
      const lvl = Math.max(2, Math.min(6, p.level || 2));
      body.push(w.para('Heading' + lvl, runXml(p.label)));
      if (p.headingOnly) return;
      const meta = [];
      const metaLine = (k, v, mono) => runXml(k + ' ', { b: true }) + runXml(v, mono ? { code: true } : null);
      if (p.breadcrumb) meta.push(metaLine('Location:', p.breadcrumb));
      if (p.url) meta.push(metaLine('URL:', p.url, true));
      if (p.audiences && p.audiences.length) meta.push(metaLine('Audiences:', p.audiences.join(', ')));
      if (p.pattern) meta.push(metaLine('Page type:', p.pattern));
      if (meta.length) body.push(w.para('GuideMeta', meta.join(w.BR)));
      const field = (label, md) => {
        if (!String(md || '').trim()) return;
        body.push(w.para('GuideLabel', runXml(label)));
        body.push(w.markdownXml(md));
      };
      field('Purpose', p.purpose);
      field('Build guidance', p.buildGuidance);
      field('Writer brief', p.writerBrief);
      if (p.sourcePages && p.sourcePages.length) {
        body.push(w.para('GuideLabel', runXml('Current pages feeding this page')));
        const numId = w.newNum(1);
        p.sourcePages.forEach(sp => {
          let inner = '';
          if (sp.title) inner += runXml(sp.title + ' — ');
          inner += runXml(sp.url, { code: true, sz: 18 });
          if (sp.mergeCount > 0) inner += runXml(`  (merges ${sp.mergeCount})`, { i: true, color: '92400E' });
          body.push(w.para('ListParagraph', inner, `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>`));
        });
      }
    });

    if (Array.isArray(model.missing) && model.missing.length) {
      body.push(w.para('Heading2', runXml(model.missingLabel || 'No purpose recorded yet')));
      const numId = w.newNum(1);
      model.missing.forEach(m => {
        let inner = runXml(m.label, { b: true });
        if (m.breadcrumb) inner += runXml('  ' + m.breadcrumb, { color: '555555' });
        if (m.url) inner += w.BR + runXml(m.url, { code: true, sz: 18 });
        body.push(w.para('ListParagraph', inner, `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>`));
      });
    }

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<w:body>${body.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body>
</w:document>`;
  }

  function stylesXml() {
    const heading = (n, sz, color, before) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:color w:val="${color}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`;
    const toc = (n) => `<w:style w:type="paragraph" w:styleId="TOC${n}"><w:name w:val="toc ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="39"/><w:pPr><w:spacing w:after="40"/><w:ind w:left="${(n - 1) * 240}"/></w:pPr></w:style>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="48"/><w:szCs w:val="48"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="40"/></w:pPr><w:rPr><w:color w:val="595959"/><w:sz w:val="22"/></w:rPr></w:style>
${heading(1, 36, '1F2937', 360)}
${heading(2, 30, '1F3A8A', 360)}
${heading(3, 26, '1F3A8A', 280)}
${heading(4, 24, '374151', 240)}
${heading(5, 22, '374151', 200)}
${heading(6, 22, '4B5563', 200)}
<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="39"/><w:pPr><w:spacing w:before="240" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
${[1, 2, 3, 4, 5].map(toc).join('')}
<w:style w:type="paragraph" w:styleId="GuideMeta"><w:name w:val="Guide Meta"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:color w:val="404040"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="GuideLabel"><w:name w:val="Guide Label"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="40"/></w:pPr><w:rPr><w:b/><w:caps/><w:color w:val="166534"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/></w:pPr><w:rPr><w:i/><w:color w:val="404040"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1D4ED8"/><w:u w:val="single"/></w:rPr></w:style>
</w:styles>`;
  }

  function numberingXml(nums) {
    const abstract = (id, fmt, text) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>${fmt === 'bullet' ? '<w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol" w:hint="default"/></w:rPr>' : ''}</w:lvl></w:abstractNum>`;
    // One w:num per list, each restarting at 1 — otherwise every numbered list
    // in the document would continue the previous one's count.
    const inst = nums.map(n => `<w:num w:numId="${n.id}"><w:abstractNumId w:val="${n.abstract}"/>${n.abstract === 2 ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ''}</w:num>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abstract(1, 'bullet', '')}${abstract(2, 'decimal', '%1.')}${inst}</w:numbering>`;
  }

  /** All the parts of the .docx package, as { path: xmlString }. Pure, so tests
   *  can inspect the XML without unzipping. */
  function docxParts(model) {
    const w = docxWriter();
    const doc = documentXml(model, w);   // populates w.rels / w.nums
    const title = xesc(model.title || 'Page Guides');
    return {
      '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
      '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
      'docProps/core.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${title}</dc:title><dc:language>en-US</dc:language><dc:creator>Transmission</dc:creator></cp:coreProperties>`,
      'word/document.xml': doc,
      'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${
        w.rels.map(r => `<Relationship Id="${r.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xesc(r.target)}" TargetMode="External"/>`).join('')
      }</Relationships>`,
      'word/styles.xml': stylesXml(),
      'word/numbering.xml': numberingXml(w.nums),
    };
  }

  /** The .docx as a Node Buffer. JSZip is passed in so this module stays
   *  dependency-free (main already loads it for xlsx post-processing). */
  async function buildDocx(model, JSZip) {
    const zip = new JSZip();
    const parts = docxParts(model);
    // [Content_Types].xml first, as Word-produced packages have it.
    Object.keys(parts).forEach(p => zip.file(p, parts[p]));
    return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  return { parseInline, parseMarkdown, markdownToHtml, toHtml, docxParts, buildDocx, HTML_CSS };
});
