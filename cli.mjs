#!/usr/bin/env node
/**
 * Mizan CLI: lint Arabic model output in a terminal or in CI.
 *
 *   node cli.mjs answers.txt
 *   node cli.mjs answers.txt --strict --json
 *   node cli.mjs answers.txt --batch
 *   node cli.mjs answers.txt --fix -o answers.clean.txt
 *   cat answer.txt | node cli.mjs --stdin
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { analyze, fix, lintBatch, RULES, VERSION } from './mizan.mjs';

const HELP = `Mizan ${VERSION} - a linter for Arabic model output

Usage
  mizan <file...>            lint one or more files (or - for stdin)
  cat x | mizan -           lint from a pipe

Options
  --json                    print the full report as JSON
  --strict                  warnings fail the run too
  --batch                   split the input on lines of --- and report a pass rate
  --fix                     print the repaired text instead of a report
  -o, --out <file>          write the fixed text to a file
  --disable <rule,...>      skip rules by id
  --min-ratio <0..1>        Arabic letter ratio floor (default 0.5)
  -h, --help                this text
  -v, --version             version

Exit code is 1 when an answer fails, so it drops straight into CI.

Rules: ${RULES.map((r) => r.id).join(', ')}
`;

function parseArgs(argv) {
  const opts = { files: [], json: false, strict: false, batch: false, fix: false, out: null, disable: [], minArabicRatio: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--strict') opts.strict = true;
    else if (a === '--batch') opts.batch = true;
    else if (a === '--fix') opts.fix = true;
    else if (a === '-o' || a === '--out') opts.out = argv[++i];
    else if (a === '--disable') opts.disable = String(argv[++i] || '').split(',').filter(Boolean);
    else if (a === '--min-ratio') opts.minArabicRatio = Number(argv[++i]);
    else if (a === '-h' || a === '--help') { console.log(HELP); process.exit(0); }
    else if (a === '-v' || a === '--version') { console.log(VERSION); process.exit(0); }
    else if (a.startsWith('-') && a !== '-') { console.error(`Unknown option: ${a}\n\n${HELP}`); process.exit(2); }
    else opts.files.push(a);
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.files.length === 0) {
  console.error(HELP);
  process.exit(2);
}

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (color ? `\u001b[${code}m${s}\u001b[0m` : String(s));
const red = paint('31');
const yellow = paint('33');
const blue = paint('34');
const green = paint('32');
const dim = paint('2');
const bold = paint('1');

const sevPaint = { error: red, warn: yellow, info: blue };

function readAll(file) {
  if (file === '-') return readFileSync(0, 'utf8');
  return readFileSync(file, 'utf8');
}

let failed = false;
const payloads = [];

for (const file of opts.files) {
  let text;
  try {
    text = readAll(file);
  } catch (err) {
    console.error(`${red('cannot read')} ${file}: ${err.message}`);
    process.exit(2);
  }

  if (opts.fix) {
    const res = fix(text, { disable: opts.disable, minArabicRatio: opts.minArabicRatio, strict: opts.strict });
    if (opts.out) {
      writeFileSync(opts.out, res.text, 'utf8');
      console.error(`${green('fixed')} ${file} -> ${opts.out} (${res.before.score} to ${res.after.score})`);
    } else {
      process.stdout.write(res.text + (res.text.endsWith('\n') ? '' : '\n'));
    }
    payloads.push({ file, fixed: res.text, before: res.before.score, after: res.after.score });
    continue;
  }

  if (opts.batch) {
    const blocks = text.split(/^\s*---\s*$/m).map((t) => t.trim()).filter(Boolean);
    const run = lintBatch(blocks, { disable: opts.disable, strict: opts.strict, minArabicRatio: opts.minArabicRatio });
    payloads.push({ file, ...run });
    if (opts.json) continue;
    console.log(`\n${bold(file)}  ${run.passed}/${run.total} pass  mean ${run.meanScore.toFixed(0)}  (${opts.strict ? 'strict' : 'default'})`);
    run.results.forEach((r, i) => {
      const verdict = r.pass ? green('pass') : red('FAIL');
      console.log(`  ${String(i + 1).padStart(2)}. ${verdict}  ${String(r.score).padStart(3)}  ${dim(r.topIssue)}`);
    });
    if (run.failed > 0) failed = true;
    continue;
  }

  const res = analyze(text, { disable: opts.disable, strict: opts.strict, minArabicRatio: opts.minArabicRatio });
  payloads.push({ file, ...res });
  if (opts.json) continue;

  console.log(`\n${bold(file)}  score ${res.pass ? green(res.score) : red(res.score)}  ${res.pass ? green('PASS') : red('FAIL')}  ${dim(`(${(res.stats.arabicRatio * 100).toFixed(0)}% Arabic, ${res.stats.dialect})`)}`);
  if (res.findings.length === 0) console.log(`  ${green('clean')}`);
  for (const f of res.findings) {
    const tag = (sevPaint[f.severity] || dim)(f.severity.padEnd(5));
    console.log(`  ${tag} ${f.message}`);
    if (f.detail) console.log(`        ${dim(f.detail.slice(0, 120))}`);
  }
  if (!res.pass) failed = true;
}

if (opts.json) {
  console.log(JSON.stringify(payloads.length === 1 ? payloads[0] : payloads, null, 2));
  if (payloads.some((p) => p.pass === false || p.failed > 0)) failed = true;
}

process.exit(failed ? 1 : 0);
