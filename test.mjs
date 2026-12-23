import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, fix, lintBatch, maskNonProse, dominantDialect } from './mizan.mjs';
import { SAMPLES, BATCH_SAMPLE } from './samples.mjs';

const sample = (id) => SAMPLES.find((s) => s.id === id).text;

test('a clean Arabic answer passes with a full score', () => {
  const res = analyze(sample('clean'));
  assert.equal(res.pass, true, JSON.stringify(res.findings, null, 2));
  assert.equal(res.counts.errors, 0);
  assert.ok(res.score >= 90, `score was ${res.score}`);
  assert.ok(res.stats.arabicRatio > 0.5);
});

test('leaked Chinese is an error and names the script', () => {
  const res = analyze(sample('leak'));
  const leak = res.findings.find((f) => f.rule === 'foreign-script');
  assert.ok(leak, 'expected a foreign-script finding');
  assert.equal(leak.severity, 'error');
  assert.match(leak.message, /Han/);
  assert.equal(leak.count, 2);
  assert.equal(res.pass, false);
});

test('latin words inside code and urls are not flagged', () => {
  const res = analyze(sample('clean'));
  assert.equal(res.findings.filter((f) => f.rule === 'latin-leak').length, 0);
});

test('a real Latin sentence in an Arabic answer is flagged', () => {
  const res = analyze('ده شرح بسيط. The server needs to be restarted before you continue.');
  const latin = res.findings.find((f) => f.rule === 'latin-leak');
  assert.ok(latin, 'expected a latin-leak finding');
  assert.equal(latin.severity, 'warn');
});

test('repeated sentences and phrase loops are errors', () => {
  const res = analyze(sample('leak'));
  assert.ok(res.findings.some((f) => f.rule === 'repeated-sentence'));

  const loop = analyze(
    'السبب في المشكلة إن الكاش قديم جدا ومحتاج يتشال من المتصفح. '.repeat(4),
  );
  assert.ok(loop.findings.some((f) => f.rule === 'repeated-sentence'));
});

test('mixed dialects warn, a single dialect does not', () => {
  const mixed = analyze(sample('mixed'));
  assert.ok(mixed.findings.some((f) => f.rule === 'dialect-mix'));
  const clean = analyze(sample('clean'));
  assert.equal(clean.findings.some((f) => f.rule === 'dialect-mix'), false);
  assert.equal(dominantDialect(sample('clean')), 'Egyptian');
});

test('ASCII punctuation after Arabic words is reported', () => {
  const res = analyze(sample('leak'));
  const p = res.findings.find((f) => f.rule === 'ascii-punctuation');
  assert.ok(p);
  assert.ok(p.count >= 1);
});

test('an unclosed code fence is reported', () => {
  const res = analyze(sample('truncated'));
  assert.ok(res.findings.some((f) => f.rule === 'unclosed-code-fence'));
});

test('an answer that is mostly English fails', () => {
  const res = analyze(sample('english'));
  const ratio = res.findings.find((f) => f.rule === 'arabic-ratio');
  assert.ok(ratio);
  assert.equal(ratio.severity, 'error');
  assert.equal(res.pass, false);
});

test('empty input is an error, not a crash', () => {
  const res = analyze('');
  assert.equal(res.pass, false);
  assert.ok(res.findings.some((f) => f.rule === 'empty'));
  assert.doesNotThrow(() => fix(''));
});

test('fix removes leaked script and raises the score', () => {
  const before = analyze(sample('leak'));
  const res = fix(sample('leak'));
  assert.ok(!/[\u4E00-\u9FFF]/.test(res.text), 'Chinese characters must be gone');
  assert.ok(res.after.score > before.score, `${res.after.score} should beat ${before.score}`);
  assert.ok(res.applied.some((a) => a.id === 'foreign-script'));
  assert.ok(res.applied.some((a) => a.id === 'ascii-punctuation'));
});

test('fix collapses the repeated sentence', () => {
  const res = fix(sample('leak'));
  assert.equal(
    res.text.split('المشكلة دي بتحصل كتير جدا لما الكاش بيكون قديم.').length - 1,
    1,
  );
});

test('fix closes a dangling code fence', () => {
  const res = fix(sample('truncated'));
  assert.equal((res.text.match(/```/g) || []).length % 2, 0);
});

test('fix leaves clean text alone', () => {
  const clean = sample('clean');
  const res = fix(clean);
  assert.equal(res.applied.length, 0, JSON.stringify(res.applied, null, 2));
});

test('masking keeps offsets stable', () => {
  const src = 'كود `const x = 1;` وبعدين لينك https://example.com/a هنا';
  const masked = maskNonProse(src);
  assert.equal(masked.length, src.length);
  assert.ok(!masked.includes('const'));
  assert.ok(masked.includes('كود'));
});

test('batch reports a pass rate', () => {
  const run = lintBatch(BATCH_SAMPLE);
  assert.equal(run.total, BATCH_SAMPLE.length);
  assert.ok(run.passed > 0, 'some samples should pass');
  assert.ok(run.failed > 0, 'some samples should fail');
  assert.equal(run.passed + run.failed, run.total);
  assert.ok(run.passRate > 0 && run.passRate < 1);
});

test('rules can be disabled', () => {
  const res = analyze(sample('leak'), { disable: ['foreign-script'] });
  assert.equal(res.findings.some((f) => f.rule === 'foreign-script'), false);
});
