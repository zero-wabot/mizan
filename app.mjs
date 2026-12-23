import { analyze, fix, lintBatch, RULES, VERSION } from './mizan.mjs';
import { SAMPLES, BATCH_SAMPLE } from './samples.mjs';

const $ = (id) => document.getElementById(id);
const input = $('input');
const strictBox = $('strict');
const disabled = new Set();

/* ---------------- helpers ---------------- */

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/** Build highlighted HTML from non-overlapping spans. */
function highlight(text, findings) {
  const spans = [];
  for (const f of findings) {
    for (const s of f.spans || []) {
      if (typeof s.start === 'number' && s.end > s.start) {
        spans.push({ start: s.start, end: s.end, severity: f.severity });
      }
    }
  }
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  let cursor = 0;
  for (const s of spans) {
    if (s.start < cursor) continue;
    kept.push(s);
    cursor = s.end;
  }
  let out = '';
  let at = 0;
  for (const s of kept) {
    out += esc(text.slice(at, s.start));
    out += `<mark class="${s.severity}">${esc(text.slice(s.start, s.end))}</mark>`;
    at = s.end;
  }
  out += esc(text.slice(at));
  return out || '<span style="color:var(--muted)">Nothing to show yet.</span>';
}

const CIRCUMFERENCE = 2 * Math.PI * 52;

function renderRing(score) {
  const ring = $('ring');
  ring.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - score / 100));
  ring.style.stroke = score >= 80 ? 'var(--accent)' : score >= 60 ? 'var(--warn)' : 'var(--error)';
}

/* ---------------- single answer ---------------- */

let lastReport = null;

function render() {
  const text = input.value;
  const opts = { disable: [...disabled], strict: strictBox.checked };
  const res = analyze(text, opts);
  lastReport = res;

  $('score').textContent = String(res.score);
  renderRing(res.score);

  const badge = $('verdict');
  badge.textContent = res.pass ? 'PASS' : 'FAIL';
  badge.className = 'badge ' + (res.pass ? 'pass' : 'fail');

  const top = res.findings[0];
  $('verdict-line').textContent = res.pass
    ? (res.findings.length ? `${res.findings.length} minor note${res.findings.length > 1 ? 's' : ''}, nothing blocking.` : 'No defects found.')
    : (top ? top.message : 'Answer does not pass.');

  const s = res.stats;
  $('stats').innerHTML = [
    `<li><b>${s.chars}</b> chars</li>`,
    `<li><b>${s.words}</b> words</li>`,
    `<li><b>${(s.arabicRatio * 100).toFixed(0)}%</b> Arabic</li>`,
    `<li><b>${esc(s.dialect)}</b> register</li>`,
    `<li><b>${res.counts.errors}</b> errors · <b>${res.counts.warns}</b> warns</li>`,
  ].join('');

  const list = $('findings');
  if (res.findings.length === 0) {
    list.innerHTML = '<li class="ok"><div class="msg">Clean. No rule fired on this answer.</div></li>';
  } else {
    list.innerHTML = res.findings
      .map(
        (f) => `<li class="${f.severity}">
          <div class="meta"><span class="tag">${esc(f.severity)}</span><span class="tag">${esc(f.rule)}</span>${f.fixable ? '<span class="fixable">autofixable</span>' : ''}</div>
          <div class="msg">${esc(f.message)}</div>
          ${f.detail ? `<div class="detail">${esc(f.detail)}</div>` : ''}
        </li>`,
      )
      .join('');
  }

  $('preview').innerHTML = highlight(text, res.findings);
}

let debounce = null;
input.addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = setTimeout(render, 140);
});
strictBox.addEventListener('change', render);

/* samples */
const samplesBox = $('samples');
for (const s of SAMPLES) {
  const b = document.createElement('button');
  b.className = 'chip';
  b.textContent = s.label;
  b.addEventListener('click', () => {
    input.value = s.text;
    $('sample-note').textContent = s.note;
    render();
  });
  samplesBox.appendChild(b);
}

/* autofix */
$('fix-btn').addEventListener('click', () => {
  if (!input.value.trim()) return;
  const res = fix(input.value, { disable: [...disabled], strict: strictBox.checked });
  if (res.applied.length === 0) {
    toast('Nothing mechanical to repair.');
    return;
  }
  input.value = res.text;
  render();
  const names = res.applied.map((a) => a.label).join(' · ');
  $('sample-note').textContent = `Autofix: ${names}. Score ${res.before.score} to ${res.after.score}.`;
  toast(`Fixed ${res.applied.length} thing${res.applied.length > 1 ? 's' : ''}: ${res.before.score} to ${res.after.score}`);
});

$('json-btn').addEventListener('click', async () => {
  if (!lastReport) return;
  const body = JSON.stringify({ ...lastReport, text: input.value }, null, 2);
  try {
    await navigator.clipboard.writeText(body);
    toast('Report copied as JSON');
  } catch {
    window.prompt('Copy the report:', body);
  }
});

/* ---------------- batch ---------------- */

const batchInput = $('batch-input');
const batchStrict = $('batch-strict');

function splitBlocks(text) {
  return text
    .split(/^\s*---\s*$/m)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

function runBatch() {
  const blocks = splitBlocks(batchInput.value);
  if (blocks.length === 0) {
    $('batch-summary').innerHTML = '<p class="hint">Paste some answers first, separated by lines with three dashes.</p>';
    $('batch-table').innerHTML = '';
    return;
  }
  const run = lintBatch(blocks, { strict: batchStrict.checked, disable: [...disabled] });
  $('batch-summary').innerHTML = `
    <div><div class="lbl">pass rate</div><div class="big" style="color:${run.passRate >= 0.8 ? 'var(--accent)' : 'var(--error)'}">${run.passed}/${run.total}</div></div>
    <div><div class="lbl">mean score</div><div class="big">${run.meanScore.toFixed(0)}</div></div>
    <div><div class="lbl">mode</div><div class="big" style="font-size:16px">${batchStrict.checked ? 'strict' : 'default'}</div></div>`;
  $('batch-table').innerHTML =
    '<thead><tr><th>#</th><th>score</th><th>verdict</th><th>top finding</th></tr></thead><tbody>' +
    run.results
      .map(
        (r, i) => `<tr class="${r.pass ? 'pass' : 'fail'}">
          <td class="num">${i + 1}</td>
          <td class="num">${r.score}</td>
          <td>${r.pass ? 'pass' : 'fail'}</td>
          <td class="issue">${esc(r.topIssue)}</td>
        </tr>`,
      )
      .join('') +
    '</tbody>';
}

$('run-batch').addEventListener('click', runBatch);
batchStrict.addEventListener('change', () => { if (batchInput.value.trim()) runBatch(); });

$('load-batch').addEventListener('click', () => {
  batchInput.value = BATCH_SAMPLE.map((b) => b.text).join('\n---\n');
  runBatch();
});

/* ---------------- rules ---------------- */

const WEIGHTS = { error: 26, warn: 9, info: 2 };
const RULE_META = [
  ['empty', 'Empty answer', 'No text at all.', 'error'],
  ['foreign-script', 'Foreign script leakage', 'Han, Kana, Hangul, Cyrillic, Thai, Devanagari, Greek or Hebrew inside Arabic text.', 'error'],
  ['arabic-ratio', 'Arabic ratio', 'Share of letters that are Arabic. Below the floor the answer is not really in Arabic.', 'error'],
  ['repeated-sentence', 'Repeated sentence and phrase loops', 'A sentence said twice, or a five word window that keeps coming back.', 'error'],
  ['dialect-mix', 'Dialect mixing', 'Egyptian, Gulf, Levantine and Maghrebi markers in the same answer.', 'warn'],
  ['latin-leak', 'Latin phrase leakage', 'Latin prose that is not a known technical term or code.', 'warn'],
  ['ascii-punctuation', 'Arabic punctuation', 'ASCII commas, question marks and semicolons after Arabic words.', 'warn'],
  ['mixed-digits', 'Numeral system', 'Arabic-Indic and Western digits in one answer.', 'info'],
  ['markdown', 'Markdown and control characters', 'Unclosed fences, tatweel padding, invisible bidi controls.', 'warn'],
  ['truncation', 'Truncation', 'A long answer that stops without closing punctuation.', 'info'],
];

function renderRules() {
  $('rules-table').innerHTML =
    '<thead><tr><th>on</th><th>rule</th><th>weight</th><th>what it catches</th></tr></thead><tbody>' +
    RULE_META.map(
      ([id, label, desc, sev]) => `<tr>
        <td><input type="checkbox" data-rule="${id}" ${disabled.has(id) ? '' : 'checked'} aria-label="enable ${esc(id)}" /></td>
        <td class="num">${esc(id)}<br /><span style="color:var(--muted);font-family:inherit">${esc(label)}</span></td>
        <td class="num">${WEIGHTS[sev]}</td>
        <td class="issue">${esc(desc)}</td>
      </tr>`,
    ).join('') +
    '</tbody>';
  for (const box of $('rules-table').querySelectorAll('input[type=checkbox]')) {
    box.addEventListener('change', () => {
      const id = box.dataset.rule;
      if (box.checked) disabled.delete(id);
      else disabled.add(id);
      render();
    });
  }
}

/* ---------------- tabs ---------------- */

function activate(view) {
  for (const t of document.querySelectorAll('.tab')) {
    const on = t.dataset.view === view;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  for (const v of document.querySelectorAll('.view')) v.classList.remove('active');
  const target = $('view-' + view);
  if (target) target.classList.add('active');
}

for (const tab of document.querySelectorAll('.tab')) {
  tab.addEventListener('click', () => {
    activate(tab.dataset.view);
    history.replaceState(null, '', '#' + tab.dataset.view);
  });
}

// Deep links: index.html#batch opens the batch view directly.
const initial = (location.hash || '').replace('#', '');
if (['single', 'batch', 'rules'].includes(initial)) activate(initial);

/* ---------------- boot ---------------- */

input.value = SAMPLES[0].text;
$('sample-note').textContent = SAMPLES[0].note;
renderRules();
render();

// Batch demo is preloaded so a visitor can run it in one click.
batchInput.value = BATCH_SAMPLE.map((b) => b.text).join('\n---\n');
runBatch();

console.info(`Mizan ${VERSION} loaded with ${RULES.length} rule groups.`);
