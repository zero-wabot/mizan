# Mizan (ميزان)

**A linter for Arabic model output.** Paste what your model said, get a score and a list of the defects that make an Arabic answer unusable: leaked Chinese characters, degeneration loops, mixed dialects, English punctuation, cut-off code.

Runs in the browser at **[zero-wabot.github.io/mizan](https://zero-wabot.github.io/mizan/)** and in the terminal. No API key, no model, no network calls, nothing to install.

```
score 46  FAIL  (91% Arabic, Egyptian)
  error 2 Han (Chinese) characters inside Arabic text
  error 1 sentence repeated verbatim
  info  1 ASCII mark ( , ? ; ! ) after Arabic words instead of ، ؟ ؛
```

---

## Why this exists

Arabic is the fourth most used language on the web and one of the worst served by model evaluation. When an Arabic answer goes wrong, it goes wrong in ways a general benchmark never sees:

* the model slips into another script mid sentence (`ا重启 الـ node`), which no reviewer catches at a glance;
* it falls into a five word loop and fills the rest of the answer with it;
* it mixes Egyptian and Gulf markers in the same paragraph;
* it writes `,` and `?` in Arabic text, which looks wrong to every native reader;
* it stops mid code block, and the user copies a broken snippet.

Anyone shipping an Arabic assistant checks these by hand, answer by answer, and the check is not reproducible from one run to the next. Mizan turns that into ten deterministic rules with a score, a pass or fail, and an autofix for the mechanical defects.

It was built from a real eval: two versions of the same Arabic model, the same ten fixed prompts. The older version leaked Chinese into 2 of 10 answers and the newer one leaked none. That difference was found by reading answers by hand. Mizan makes it a command.

## What it checks

| rule | severity | weight | catches |
| --- | --- | --- | --- |
| `empty` | error | 26 | no text at all |
| `foreign-script` | error | 26 | Han, Kana, Hangul, Cyrillic, Thai, Devanagari, Greek or Hebrew inside Arabic text |
| `arabic-ratio` | error | 26 | the answer is not really in Arabic (below 50% Arabic letters) |
| `repeated-sentence` | error | 26 | a sentence said twice, or a five word window that keeps coming back |
| `dialect-mix` | warn | 9 | Egyptian, Gulf, Levantine and Maghrebi markers in one answer |
| `latin-leak` | warn | 9 | Latin prose that is not a known technical term or code |
| `ascii-punctuation` | warn | 9 | ASCII marks after Arabic words instead of ، ؟ ؛ |
| `markdown` | warn | 9 | unclosed code fences, tatweel padding, invisible bidi controls |
| `mixed-digits` | info | 2 | Arabic-Indic and Western digits in one answer |
| `truncation` | info | 2 | a long answer that stops without closing punctuation |

The score starts at 100 and loses the weight of each rule that fires. An answer passes when it has no errors and scores 80 or more. **Strict mode** also fails on warnings, which is what you want in CI.

Code, inline code, URLs and email addresses are masked before the prose rules run, so `` `npm run build` `` inside an Arabic answer is not read as English prose.

## Autofix

Mechanical defects are repaired in place:

* leaked foreign-script characters are removed;
* repeated sentences and phrase loops are collapsed;
* `,` `?` `;` after Arabic words become `،` `؟` `؛`;
* Arabic-Indic digits are unified to `0-9`;
* tatweel and bidi control characters are stripped;
* a dangling code fence is closed;
* whitespace the removals left behind is tidied.

Anything that needs new words (a truncated sentence, a wrong fact) is left alone and reported as manual. Mizan never invents content to make a score go up.

## Use it

### In the browser

Open the [live page](https://zero-wabot.github.io/mizan/). Nothing is uploaded, everything runs in the tab. `#batch` and `#rules` deep-link to those views.

### In the terminal

```bash
node cli.mjs example.txt               # report
node cli.mjs answer.txt --strict       # warnings fail too
node cli.mjs answer.txt --json         # machine readable
node cli.mjs answer.txt --fix          # repaired text on stdout
node cli.mjs answer.txt --fix -o clean.txt
cat answer.txt | node cli.mjs -        # from a pipe
```

The exit code is 1 when an answer fails, so it drops into CI unchanged.

### As an eval gate

Answers separated by a line of `---` become a batch:

```bash
node cli.mjs answers.txt --batch --strict
```

```
answers.txt  7/11 pass  mean 91  (strict)
   1. pass  100  clean
   2. fail   74  2 Han (Chinese) characters inside Arabic text
   3. fail   74  1 sentence repeated verbatim
```

Run it after every prompt or model change and watch the pass rate instead of re-reading the same ten answers.

### From code

```js
import { analyze, fix, lintBatch } from './mizan.mjs';

const report = analyze(answer, { strict: true });
if (!report.pass) console.log(report.findings);

const repaired = fix(answer);
console.log(repaired.before.score, '->', repaired.after.score);

const run = lintBatch(answers);   // { passed, failed, passRate, meanScore, results }
```

## How it is built

* `mizan.mjs` is the whole engine: character classes, dialect markers, the ten rules, scoring, autofix, batch. Plain ES module, no dependencies.
* `app.mjs` and `styles.css` are the page. It imports the same module the CLI does, so the browser verdict and the CI verdict cannot drift apart.
* `cli.mjs` is a thin terminal wrapper with colors, `--json` and `--fix`.
* `test.mjs` has 17 tests over the rules and the autofix, including the real script-leak case.

```bash
npm test        # 17 tests, node:test, no install needed
```

Zero runtime dependencies. Node 18 or newer for the CLI.

## Limits

Mizan judges the surface of an answer, not its meaning. It cannot tell you that a fact is wrong, that the tone is off, or that the answer is unhelpful; a fluent, wrong answer can score 100. It is a floor, not a replacement for reading output. Dialect detection is marker-based, so short answers may land on `unknown`, and an answer that mixes registers on purpose will be flagged.

## Tools used

Built with an AI coding assistant (Instinct) for the code, from a spec and a real Arabic eval set provided by ZERO. No model runs inside the tool. Everything else is plain JavaScript, HTML and CSS, with `node:test` for the tests and GitHub Pages for hosting.

## License

MIT. See [LICENSE](LICENSE).
