#!/usr/bin/env node
// app.css (راست‌به‌چپ) → app-ltr.css: فقط قانون‌های جهت‌دار، آینه‌شده، برای رابط انگلیسی.
// اجرا: node scripts/build-ltr-css.js   (بعد از هر تغییر app.css دوباره اجرا شود؛ تست ltr-css این را چک می‌کند)
// همه‌ی انتخابگرها با :where(html[dir="ltr"]) شروع می‌شوند تا specificity عوض نشود و فایل بعد از app.css
// بار شود؛ پس فقط ترتیب برنده است و قانون‌های خاص‌تر app.css مثل قبل غالب می‌مانند.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'app.css');
const OUT = path.join(ROOT, 'app-ltr.css');
const PREFIX = ':where(html[dir="ltr"])';

function stripComments(css) { return css.replace(/\/\*[\s\S]*?\*\//g, ''); }

// tiny block parser: returns [{type:'rule', sel, body} | {type:'at', head, children|raw}]
function parse(css) {
  const out = [];
  let i = 0;
  const n = css.length;
  while (i < n) {
    while (i < n && /\s/.test(css[i])) i++;
    if (i >= n) break;
    const braceAt = css.indexOf('{', i);
    const semiAt = css.indexOf(';', i);
    if (braceAt < 0) break;
    if (css[i] === '@' && semiAt >= 0 && semiAt < braceAt) { i = semiAt + 1; continue; } // @import/@charset
    const head = css.slice(i, braceAt).trim();
    // find matching brace
    let depth = 0, j = braceAt;
    for (; j < n; j++) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') { depth--; if (depth === 0) break; }
    }
    const inner = css.slice(braceAt + 1, j);
    if (head.startsWith('@')) {
      if (/^@(media|supports|layer|container)\b/i.test(head)) out.push({ type: 'at', head, children: parse(inner) });
      // @keyframes / @font-face / @page: skip
    } else {
      out.push({ type: 'rule', sel: head, body: inner });
    }
    i = j + 1;
  }
  return out;
}

function decls(body) {
  const list = [];
  let buf = '', paren = 0;
  for (const ch of body) {
    if (ch === '(') paren++;
    if (ch === ')') paren--;
    if (ch === ';' && paren === 0) { if (buf.trim()) list.push(buf.trim()); buf = ''; } else buf += ch;
  }
  if (buf.trim()) list.push(buf.trim());
  return list.map(d => {
    const k = d.indexOf(':');
    if (k < 0) return null;
    let prop = d.slice(0, k).trim().toLowerCase();
    let val = d.slice(k + 1).trim();
    const imp = /!important\s*$/i.test(val);
    if (imp) val = val.replace(/\s*!important\s*$/i, '');
    return { prop, val, imp };
  }).filter(Boolean);
}

const SWAP = s => s.replace(/left|right/g, m => (m === 'left' ? 'right' : 'left'));
const PAIR_PROPS = /^(margin|padding)-(left|right)$|^(left|right)$|^border-(left|right)(-(color|width|style))?$|^border-(top|bottom)-(left|right)-radius$|^scroll-(margin|padding)-(left|right)$/;
const RESET = prop => {
  if (/^(margin|padding|scroll-)/.test(prop)) return '0';
  if (prop === 'left' || prop === 'right') return 'auto';
  if (/radius$/.test(prop)) return '0';
  if (/^border-(left|right)$/.test(prop)) return 'none';
  if (/-width$/.test(prop)) return '0';
  if (/-style$/.test(prop)) return 'none';
  if (/-color$/.test(prop)) return 'currentcolor';
  return 'initial';
};

// split on top-level whitespace (nested parentheses safe)
function words(val) {
  const out = [];
  let buf = '', depth = 0;
  for (const ch of String(val).trim()) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) { if (buf) out.push(buf); buf = ''; } else buf += ch;
  }
  if (buf) out.push(buf);
  return out;
}
function four(val) {
  // margin/padding: t r b l → t l b r
  const parts = words(val);
  if (parts.length === 4) return [parts[0], parts[3], parts[2], parts[1]].join(' ');
  return null;
}
function radius(val) {
  // border-radius: tl tr br bl (/ ...) → tr tl bl br
  const flipSide = side => {
    const p = words(side);
    if (p.length === 2) return [p[1], p[0]].join(' ');
    if (p.length === 3) return [p[1], p[0], p[1], p[2]].join(' ');
    if (p.length === 4) return [p[1], p[0], p[3], p[2]].join(' ');
    return null;
  };
  if (/\(/.test(val)) return null; // calc()/var() داخل radius: دست نزن
  const sides = val.split('/');
  const flipped = sides.map(flipSide);
  if (flipped.every(x => x === null)) return null;
  return flipped.map((x, i) => x === null ? sides[i].trim() : x).join(' / ');
}
function negateTranslateX(val) {
  let changed = false;
  const out = val.replace(/translateX\(\s*(-?)([^)]+)\)/g, (m, neg, v) => { changed = true; return `translateX(${neg ? '' : '-'}${v.trim()})`; })
    .replace(/translate\(\s*(-?)([^,)]+)(,[^)]*)?\)/g, (m, neg, x, rest) => {
      if (/^0(px|%)?$/.test(x.trim())) return m;
      changed = true; return `translate(${neg ? '' : '-'}${x.trim()}${rest || ''})`;
    });
  return changed ? out : null;
}
function shadow(val) {
  // first length of each shadow is x-offset → negate
  if (/^none$/i.test(val)) return null;
  let changed = false;
  const out = val.split(/,(?![^(]*\))/).map(s => s.replace(/^(\s*(?:inset\s+)?)(-?)(\d*\.?\d+)(px|em|rem)?/, (m, pre, neg, num, unit) => {
    if (Number(num) === 0) return m;
    changed = true; return `${pre}${neg ? '' : '-'}${num}${unit || ''}`;
  })).join(',');
  return changed ? out : null;
}

function flipRule(list) {
  const out = [];
  const has = new Set(list.map(d => d.prop));
  for (const d of list) {
    const { prop, val, imp } = d;
    const I = imp ? ' !important' : '';
    if (prop === 'direction' && /rtl/i.test(val)) out.push(`direction:ltr${I}`);
    // direction:ltr در app.css جزیره‌ی عمداً چپ‌به‌راست است (تاریخ، مبلغ، ایمیل)؛ دست نمی‌خورد.
    else if ((prop === 'text-align' || prop === 'float' || prop === 'clear') && /^(left|right)$/i.test(val)) out.push(`${prop}:${SWAP(val.toLowerCase())}${I}`);
    else if (prop === 'justify-content' || prop === 'justify-self' || prop === 'align-self') {
      if (/^(left|right)$/i.test(val)) out.push(`${prop}:${SWAP(val.toLowerCase())}${I}`);
    }
    else if (PAIR_PROPS.test(prop)) {
      const mirror = SWAP(prop);
      out.push(`${mirror}:${val}${I}`);
      if (!has.has(mirror)) out.push(`${prop}:${RESET(prop)}${I}`);
    }
    else if ((prop === 'margin' || prop === 'padding' || prop === 'inset' || prop === 'border-width' || prop === 'border-color' || prop === 'border-style' || prop === 'scroll-padding' || prop === 'scroll-margin')) {
      const f = four(val); if (f && f !== val) out.push(`${prop}:${f}${I}`);
    }
    else if (prop === 'border-radius') { const f = radius(val); if (f && f !== val) out.push(`${prop}:${f}${I}`); }
    else if (prop === 'transform') { const f = negateTranslateX(val); if (f) out.push(`${prop}:${f}${I}`); }
    else if (prop === 'box-shadow') { const f = shadow(val); if (f && f !== val) out.push(`${prop}:${f}${I}`); }
    else if ((prop === 'background-position' || prop === 'transform-origin' || prop === 'object-position') && /\b(left|right)\b/.test(val)) out.push(`${prop}:${SWAP(val)}${I}`);
    else if (prop === 'cursor' && /^(e|w|ne|nw|se|sw)-resize$/.test(val)) out.push(`${prop}:${val.replace(/^([ns]?)([ew])/, (m, a, b) => a + (b === 'e' ? 'w' : 'e'))}${I}`);
  }
  return out;
}

function prefixSelectors(sel) {
  return sel.split(/,(?![^(]*\))/).map(s => {
    s = s.trim();
    if (!s) return s;
    // html/body/:root at the start: attach to the html element itself
    if (/^html\b/.test(s)) return s.replace(/^html/, 'html[dir="ltr"]');
    if (/^:root\b/.test(s)) return s.replace(/^:root/, 'html[dir="ltr"]');
    return `${PREFIX} ${s}`;
  }).join(',');
}

function emit(nodes, indent = '') {
  let css = '';
  for (const node of nodes) {
    if (node.type === 'at') {
      const inner = emit(node.children, indent + '  ');
      if (inner.trim()) css += `${indent}${node.head}{\n${inner}${indent}}\n`;
    } else {
      if (/[{}]/.test(node.body)) continue;
      const flipped = flipRule(decls(node.body));
      if (flipped.length) css += `${indent}${prefixSelectors(node.sel)}{${flipped.join(';')}}\n`;
    }
  }
  return css;
}

function build(source) {
  const tree = parse(stripComments(source));
  const header = '/* GENERATED by scripts/build-ltr-css.js from app.css — do not edit by hand. English (LTR) mirror. */\n';
  const extra = `
/* hand-written LTR extras */
html[dir="ltr"] body{direction:ltr}
:where(html[dir="ltr"]) input,:where(html[dir="ltr"]) textarea{unicode-bidi:plaintext}
:where(html[dir="ltr"]) [style*="text-align:right"],:where(html[dir="ltr"]) [style*="text-align: right"]{text-align:left!important}
:where(html[dir="ltr"]) [style*="direction:rtl"],:where(html[dir="ltr"]) [style*="direction: rtl"]{direction:ltr!important}
`;
  return header + emit(tree) + extra;
}

if (require.main === module) {
  const css = build(fs.readFileSync(SRC, 'utf8'));
  fs.writeFileSync(OUT, css);
  console.log('app-ltr.css', css.length, 'bytes');
}
module.exports = { build };
