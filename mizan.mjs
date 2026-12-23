/**
 * Mizan (ميزان) - a linter for Arabic LLM output.
 *
 * Deterministic, dependency-free checks for the defects that actually show up
 * in Arabic model answers: foreign-script leakage, degenerate repetition,
 * dialect mixing, wrong punctuation, broken markdown, truncation.
 *
 * No network, no model, no API key. Works in the browser and in Node.
 */

export const VERSION = '1.0.0';

/* ------------------------------------------------------------------ */
/* Character classes                                                   */
/* ------------------------------------------------------------------ */

// Arabic letters (base block + supplement + presentation forms + extended).
const ARABIC_LETTER = /[\u0620-\u064A\u066E-\u06D3\u06FA-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const ARABIC_ANY = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_LETTER = /[A-Za-z\u00C0-\u024F]/g;
const HARAKAT = /[\u064B-\u0652\u0670\u0640]/g; // diacritics + tatweel
const TATWEEL = /\u0640/g;
const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;
const WESTERN_DIGITS = /[0-9]/g;
const BIDI_CONTROLS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\u061C]/g;

// Scripts that never belong inside an Arabic sentence.
const FOREIGN_SCRIPTS = [
  { name: 'Han (Chinese)', re: /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g, severity: 'error' },
  { name: 'Kana (Japanese)', re: /[\u3040-\u309F\u30A0-\u30FF]/g, severity: 'error' },
  { name: 'Hangul (Korean)', re: /[\uAC00-\uD7AF\u1100-\u11FF]/g, severity: 'error' },
  { name: 'Cyrillic', re: /[\u0400-\u04FF]/g, severity: 'error' },
  { name: 'Thai', re: /[\u0E00-\u0E7F]/g, severity: 'error' },
  { name: 'Devanagari', re: /[\u0900-\u097F]/g, severity: 'error' },
  { name: 'Greek', re: /[\u0370-\u03FF]/g, severity: 'warn' },
  { name: 'Hebrew', re: /[\u0590-\u05FF]/g, severity: 'warn' },
];

/* ------------------------------------------------------------------ */
/* Dialect markers                                                     */
/* ------------------------------------------------------------------ */

export const DIALECTS = {
  egyptian: {
    label: 'Egyptian',
    words: ['اللي', 'إيه', 'ايه', 'ازاي', 'إزاي', 'عايز', 'عاوز', 'خالص', 'كده', 'كدا',
      'دلوقتي', 'مش', 'بتاع', 'علشان', 'عشان', 'حاجة', 'حاجه', 'لسه', 'بقى', 'أوي', 'اوي',
      'خلاص', 'مفيش', 'إحنا', 'احنا', 'ده', 'دي', 'هو', 'بص', 'طب', 'يعني'],
  },
  gulf: {
    label: 'Gulf',
    words: ['وش', 'شلون', 'وايد', 'الحين', 'ابي', 'أبغى', 'ماكو', 'وين', 'شنو', 'هذي',
      'كذا', 'عاد', 'تبي', 'يبي', 'مره', 'زين', 'شوي', 'عيل'],
  },
  levantine: {
    label: 'Levantine',
    words: ['شو', 'هيك', 'كتير', 'منيح', 'بدي', 'عنجد', 'هلق', 'ليش', 'كيفك', 'هلا',
      'شوي', 'كتير', 'مبلا'],
  },
  maghrebi: {
    label: 'Maghrebi',
    words: ['بزاف', 'واش', 'كيفاش', 'دابا', 'برشا', 'خاطر', 'مزيان', 'نتا', 'نتيا', 'علاش', 'شحال'],
  },
  msa: {
    label: 'Modern Standard',
    words: ['ليس', 'هذا', 'هذه', 'الذي', 'التي', 'يمكن', 'كذلك', 'بالإضافة', 'حيث',
      'فإن', 'لكن', 'يجب', 'عندما', 'بشكل', 'تتم', 'يتم'],
  },
};

// Latin tokens that Arabic technical writing legitimately uses.
const LATIN_ALLOWLIST = new Set([
  'api', 'apis', 'url', 'urls', 'http', 'https', 'json', 'html', 'css', 'js', 'ts',
  'node', 'nodejs', 'npm', 'python', 'pip', 'sql', 'csv', 'pdf', 'png', 'jpg', 'gif',
  'svg', 'ui', 'ux', 'ai', 'llm', 'llms', 'gpt', 'nlp', 'gpu', 'cpu', 'ram', 'ssd',
  'ok', 'id', 'ids', 'ip', 'dns', 'ssl', 'tls', 'vpn', 'sms', 'otp', 'sdk', 'cli',
  'bot', 'bots', 'app', 'apps', 'web', 'webhook', 'webhooks', 'token', 'tokens',
  'login', 'log', 'logs', 'server', 'client', 'backend', 'frontend', 'database',
  'whatsapp', 'telegram', 'facebook', 'instagram', 'github', 'google', 'microsoft',
  'apple', 'windows', 'linux', 'android', 'ios', 'macos', 'chrome', 'firefox',
  'render', 'vercel', 'netlify', 'cloudflare', 'supabase', 'firebase', 'docker',
  'git', 'repo', 'repo.', 'commit', 'branch', 'main', 'merge', 'pull', 'push',
  'openai', 'claude', 'gemini', 'llama', 'qwen', 'mistral', 'huggingface', 'kaggle',
  'excel', 'word', 'powerpoint', 'sheets', 'docs', 'drive', 'gmail', 'zoom', 'slack',
  'vs', 'code', 'vscode', 'ide', 'exe', 'os', 'mb', 'gb', 'kb', 'ms', 's', 'kg', 'km',
  'mizan', 'readme', 'markdown', 'yaml', 'toml', 'xml', 'rest', 'graphql', 'cors',
  'regex', 'cron', 'cronjob', 'env', 'dotenv', 'localhost', 'port', 'async', 'sync',
  'await', 'return', 'import', 'export', 'const', 'let', 'var', 'function', 'class',
  'true', 'false', 'null', 'undefined', 'print', 'input', 'list', 'dict', 'str', 'int',
  'float', 'bool', 'for', 'while', 'if', 'else', 'elif', 'try', 'except', 'catch',
  // shell and package manager words, so a command is not read as prose
  'run', 'build', 'install', 'dev', 'start', 'stop', 'restart', 'update', 'upgrade',
  'test', 'tests', 'clone', 'deploy', 'add', 'commit', 'merge', 'status', 'init',
  'serve', 'ls', 'cd', 'mkdir', 'rm', 'cp', 'mv', 'cat', 'grep', 'sed', 'awk', 'echo',
  'curl', 'wget', 'npx', 'yarn', 'pnpm', 'docker', 'sudo', 'apt', 'brew', 'bash', 'sh',
  'env', 'vars', 'path', 'file', 'files', 'data', 'index', 'src', 'dist', 'public',
]);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const SEVERITY_WEIGHT = { error: 26, warn: 9, info: 2 };
const SEVERITY_ORDER = { error: 0, warn: 1, info: 2 };

/** Blank out fenced code, inline code and URLs while keeping offsets stable. */
export function maskNonProse(text) {
  let out = text.replace(/```[\s\S]*?```/g, (m) => ' '.repeat(m.length));
  out = out.replace(/```[\s\S]*$/g, (m) => ' '.repeat(m.length));
  out = out.replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));
  out = out.replace(/https?:\/\/\S+/g, (m) => ' '.repeat(m.length));
  out = out.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, (m) => ' '.repeat(m.length));
  return out;
}

function count(re, text) {
  const m = text.match(re);
  return m ? m.length : 0;
}

/** Split into sentences, keeping the index of each one. */
export function splitSentences(text) {
  const parts = [];
  const re = /[^.!?؟\n]+[.!?؟]*/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    if (raw.trim().length === 0) continue;
    parts.push({ text: raw.trim(), start: m.index, end: m.index + raw.length });
  }
  return parts;
}

function normalizeWord(w) {
  return w.replace(/[^\u0620-\u06FF\u0750-\u077F]/g, '');
}

function words(text) {
  return text.split(/[\s\u060C\u061B\u061F.,!?()\[\]{}"'«»:;]+/).filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

function ruleForeignScript(ctx, opts) {
  const findings = [];
  for (const script of FOREIGN_SCRIPTS) {
    const matches = [...ctx.prose.matchAll(script.re)];
    if (matches.length === 0) continue;
    // Report each contiguous run, capped at 8 spans per script.
    const runs = [];
    let cur = null;
    for (const m of matches) {
      const i = m.index;
      if (cur && i - cur.end <= 2) cur.end = i + m[0].length;
      else { cur = { start: i, end: i + m[0].length }; runs.push(cur); }
    }
    const spans = runs.slice(0, 8).map((r) => ({
      start: r.start,
      end: r.end,
      text: ctx.text.slice(Math.max(0, r.start - 12), Math.min(ctx.text.length, r.end + 12)),
    }));
    findings.push({
      rule: 'foreign-script',
      severity: script.severity,
      count: matches.length,
      message: `${matches.length} ${script.name} character${matches.length > 1 ? 's' : ''} inside Arabic text`,
      detail: spans.map((s) => s.text).join(' | '),
      spans,
      fixable: script.severity === 'error',
    });
  }
  return findings;
}

function ruleArabicRatio(ctx, opts = {}) {
  if (ctx.proseLetters === 0) return [];
  const ratio = ctx.arabicLetters / ctx.proseLetters;
  if (ratio >= (opts.minArabicRatio ?? 0.5)) return [];
  return [{
    rule: 'arabic-ratio',
    severity: ratio < 0.25 ? 'error' : 'warn',
    count: 1,
    message: `Only ${(ratio * 100).toFixed(0)}% of the letters are Arabic (floor ${((opts.minArabicRatio ?? 0.5) * 100).toFixed(0)}%)`,
    detail: 'The answer reads as another language with Arabic mixed in.',
    spans: [],
    fixable: false,
  }];
}

function ruleRepetition(ctx) {
  const findings = [];
  const sentences = splitSentences(ctx.prose);
  const seen = new Map();
  for (const s of sentences) {
    const key = s.text.replace(/\s+/g, ' ').trim();
    if (key.length < 12) continue;
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push(s);
  }
  const repeated = [...seen.entries()].filter(([, list]) => list.length >= 2);
  if (repeated.length > 0) {
    findings.push({
      rule: 'repeated-sentence',
      severity: 'error',
      count: repeated.length,
      message: `${repeated.length} sentence${repeated.length > 1 ? 's' : ''} repeated verbatim`,
      detail: repeated[0][0].slice(0, 80),
      spans: repeated.flatMap(([, list]) => list.map((s) => ({ start: s.start, end: s.end, text: s.text.slice(0, 60) }))),
      fixable: true,
    });
  }

  // Repeating n-grams: the classic degeneration loop.
  const ws = words(ctx.prose);
  const n = 5;
  if (ws.length >= n * 3) {
    const grams = new Map();
    for (let i = 0; i + n <= ws.length; i++) {
      const g = ws.slice(i, i + n).join(' ');
      grams.set(g, (grams.get(g) || 0) + 1);
    }
    const loops = [...grams.entries()].filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]);
    if (loops.length > 0) {
      findings.push({
        rule: 'repeated-phrase',
        severity: 'error',
        count: loops.length,
        message: `Phrase loop: "${loops[0][0]}" appears ${loops[0][1]} times`,
        detail: 'A model stuck in a loop usually repeats a five-word window.',
        spans: [],
        fixable: true,
      });
    }
  }
  return findings;
}

function ruleDialect(ctx) {
  const ws = words(ctx.prose).map(normalizeWord).filter(Boolean);
  const counts = {};
  for (const [key, d] of Object.entries(DIALECTS)) {
    let c = 0;
    for (const w of ws) if (d.words.includes(w)) c++;
    counts[key] = c;
  }
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const [topKey, topCount] = ranked[0];
  const [secondKey, secondCount] = ranked[1] ?? [null, 0];
  const mixed = topCount >= 3 && secondCount >= 2 && secondKey !== 'msa' && secondCount / topCount >= 0.5;
  const findings = [];
  if (mixed) {
    findings.push({
      rule: 'dialect-mix',
      severity: 'warn',
      count: 1,
      message: `Mixed dialects: ${DIALECTS[topKey].label} (${topCount}) and ${DIALECTS[secondKey].label} (${secondCount})`,
      detail: 'Pick one register for the whole answer.',
      spans: [],
      fixable: false,
    });
  }
  return findings;
}

function ruleLatinLeak(ctx) {
  const runs = [...ctx.prose.matchAll(/[A-Za-z][A-Za-z'’.-]{1,}(?:\s+[A-Za-z][A-Za-z'’.-]{1,})*/g)];
  const suspicious = [];
  for (const m of runs) {
    const phrase = m[0];
    const tokens = phrase.split(/\s+/).filter((t) => t.length > 1);
    const unknown = tokens.filter((t) => {
      const low = t.toLowerCase().replace(/[.,]/g, '');
      if (LATIN_ALLOWLIST.has(low)) return false;
      if (/^[A-Z0-9_-]{2,}$/.test(t)) return false; // acronyms, env vars
      return true;
    });
    if (unknown.length === 0) continue;
    if (tokens.length >= 3 || unknown.length >= 2) {
      suspicious.push({ start: m.index, end: m.index + phrase.length, text: phrase });
    }
  }
  if (suspicious.length === 0) return [];
  return [{
    rule: 'latin-leak',
    severity: 'warn',
    count: suspicious.length,
    message: `${suspicious.length} Latin phrase${suspicious.length > 1 ? 's' : ''} that are not known technical terms`,
    detail: suspicious.slice(0, 3).map((s) => s.text).join(' | '),
    spans: suspicious.slice(0, 8),
    fixable: false,
  }];
}

function rulePunctuation(ctx) {
  if (ctx.arabicRatio < 0.4) return [];
  const bad = [];
  const re = /[\u0620-\u064A]\s*([,?;!])/g;
  let m;
  while ((m = re.exec(ctx.prose)) !== null) {
    bad.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
  }
  if (bad.length === 0) return [];
  return [{
    rule: 'ascii-punctuation',
    severity: bad.length >= 3 ? 'warn' : 'info',
    count: bad.length,
    message: `${bad.length} ASCII mark${bad.length > 1 ? 's' : ''} ( , ? ; ! ) after Arabic words instead of ، ؟ ؛`,
    detail: 'Arabic text uses ، ؟ ؛ not , ? ;',
    spans: bad.slice(0, 10),
    fixable: true,
  }];
}

function ruleDigits(ctx) {
  const ar = count(ARABIC_DIGITS, ctx.text);
  const we = count(WESTERN_DIGITS, ctx.text);
  if (ar === 0 || we === 0) return [];
  return [{
    rule: 'mixed-digits',
    severity: 'info',
    count: 1,
    message: `Both Arabic-Indic (${ar}) and Western (${we}) digits in one answer`,
    detail: 'Pick one numeral system.',
    spans: [],
    fixable: true,
  }];
}

function ruleMarkdown(ctx) {
  const findings = [];
  const fences = (ctx.text.match(/```/g) || []).length;
  if (fences % 2 === 1) {
    findings.push({
      rule: 'unclosed-code-fence',
      severity: 'warn',
      count: 1,
      message: 'Odd number of ``` fences: a code block is left open',
      detail: 'Usually the answer was cut off mid-block.',
      spans: [],
      fixable: true,
    });
  }
  const tatweel = count(TATWEEL, ctx.text);
  if (tatweel >= 4) {
    findings.push({
      rule: 'tatweel',
      severity: 'info',
      count: tatweel,
      message: `${tatweel} tatweel characters (ـ) padding the text`,
      detail: 'Models use tatweel to stretch words; it is noise.',
      spans: [],
      fixable: true,
    });
  }
  const bidi = count(BIDI_CONTROLS, ctx.text);
  if (bidi > 0) {
    findings.push({
      rule: 'bidi-controls',
      severity: 'info',
      count: bidi,
      message: `${bidi} invisible bidi control characters`,
      detail: 'These break copy-paste and diffs.',
      spans: [],
      fixable: true,
    });
  }
  return findings;
}

function ruleTruncation(ctx) {
  const t = ctx.text.trim();
  if (t.length < 140) return [];
  if (/```\s*$/.test(t)) return [];
  if (!/[.!?؟…:;)\]}»"']$/.test(t)) {
    return [{
      rule: 'truncated',
      severity: 'info',
      count: 1,
      message: 'Answer ends without closing punctuation',
      detail: `Ends with: "${t.slice(-40)}"`,
      spans: [],
      fixable: false,
    }];
  }
  return [];
}

function ruleEmpty(ctx) {
  if (ctx.text.trim().length === 0) {
    return [{
      rule: 'empty',
      severity: 'error',
      count: 1,
      message: 'No text to check',
      detail: '',
      spans: [],
      fixable: false,
    }];
  }
  return [];
}

export const RULES = [
  { id: 'empty', label: 'Empty answer', run: ruleEmpty },
  { id: 'foreign-script', label: 'Foreign script leakage', run: ruleForeignScript },
  { id: 'arabic-ratio', label: 'Arabic ratio', run: ruleArabicRatio },
  { id: 'repeated-sentence', label: 'Repeated sentence', run: ruleRepetition },
  { id: 'dialect-mix', label: 'Dialect mixing', run: ruleDialect },
  { id: 'latin-leak', label: 'Latin phrase leakage', run: ruleLatinLeak },
  { id: 'ascii-punctuation', label: 'Arabic punctuation', run: rulePunctuation },
  { id: 'mixed-digits', label: 'Numeral system', run: ruleDigits },
  { id: 'markdown', label: 'Markdown and control characters', run: ruleMarkdown },
  { id: 'truncation', label: 'Truncation', run: ruleTruncation },
];

/* ------------------------------------------------------------------ */
/* Analysis                                                            */
/* ------------------------------------------------------------------ */

/**
 * @param {string} text
 * @param {{minArabicRatio?: number, disable?: string[]}} [options]
 */
export function analyze(text, options = {}) {
  const src = String(text ?? '');
  const prose = maskNonProse(src);
  const arabicLetters = count(ARABIC_LETTER, prose);
  const latinLetters = count(LATIN_LETTER, prose);
  const proseLetters = arabicLetters + latinLetters;
  const ctx = {
    text: src,
    prose,
    arabicLetters,
    latinLetters,
    proseLetters,
    arabicRatio: proseLetters ? arabicLetters / proseLetters : 0,
  };

  const disabled = new Set(options.disable || []);
  const findings = [];
  for (const rule of RULES) {
    if (disabled.has(rule.id)) continue;
    let out;
    try {
      out = rule.run(ctx, options);
    } catch (err) {
      out = [{
        rule: rule.id,
        severity: 'error',
        count: 1,
        message: `Rule crashed: ${err && err.message ? err.message : String(err)}`,
        detail: '',
        spans: [],
        fixable: false,
      }];
    }
    findings.push(...out);
  }

  // Rules that come back under several ids share the group weight.
  const seenGroups = new Map();
  for (const f of findings) {
    const key = f.rule === 'repeated-phrase' ? 'repeated-sentence' : f.rule === 'markdown' ? 'markdown' : f.rule;
    const prev = seenGroups.get(key);
    const w = SEVERITY_WEIGHT[f.severity] ?? 2;
    if (!prev || w > prev.weight) seenGroups.set(key, { weight: w, severity: f.severity });
  }

  let penalty = 0;
  for (const { weight } of seenGroups.values()) penalty += weight;
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warns = findings.filter((f) => f.severity === 'warn').length;
  const infos = findings.filter((f) => f.severity === 'info').length;

  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);

  const pass = options.strict
    ? errors === 0 && warns === 0 && score >= 80
    : errors === 0 && score >= 80;

  return {
    version: VERSION,
    score,
    pass,
    strict: Boolean(options.strict),
    counts: { errors, warns, infos },
    findings,
    stats: {
      chars: src.length,
      words: words(prose).length,
      arabicRatio: Number(ctx.arabicRatio.toFixed(3)),
      arabicLetters,
      latinLetters,
      dialect: dominantDialect(prose),
    },
  };
}

export function dominantDialect(text) {
  const ws = words(text).map(normalizeWord).filter(Boolean);
  const counts = {};
  for (const [key, d] of Object.entries(DIALECTS)) {
    counts[key] = ws.filter((w) => d.words.includes(w)).length;
  }
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] === 0) return 'unknown';
  return DIALECTS[ranked[0][0]].label;
}

/* ------------------------------------------------------------------ */
/* Autofix                                                             */
/* ------------------------------------------------------------------ */

/**
 * Repair the mechanical defects. Anything that needs new words (a truncated
 * sentence, a wrong fact) is left alone and reported as manual.
 */
export function fix(text, options = {}) {
  let out = String(text ?? '');
  const applied = [];
  const push = (id, label, before, after) => {
    if (before !== after) applied.push({ id, label, before, after });
  };

  // 1. Foreign-script runs: drop the characters, keep the sentence readable.
  let before = out;
  for (const script of FOREIGN_SCRIPTS) {
    if (script.severity !== 'error') continue;
    out = out.replace(new RegExp(script.re.source + '+', 'g'), '');
  }
  push('foreign-script', 'Removed foreign-script characters', before, out);

  // 2. Collapse repeated sentences.
  before = out;
  {
    const sentences = splitSentences(out);
    const seen = new Set();
    const drop = [];
    for (const s of sentences) {
      const key = s.text.replace(/\s+/g, ' ').trim();
      if (key.length < 12) continue;
      if (seen.has(key)) drop.push(s);
      else seen.add(key);
    }
    for (const s of drop.reverse()) {
      out = out.slice(0, s.start) + out.slice(s.end);
    }
  }
  push('repeated-sentence', 'Removed repeated sentences', before, out);

  // 3. Collapse a looping phrase: keep two occurrences, drop the rest.
  before = out;
  {
    const ws = out.split(/(\s+)/);
    const n = 5;
    const tokens = ws.filter((w) => w.trim().length > 0);
    if (tokens.length >= n * 3) {
      const seen = new Map();
      for (let i = 0; i + n <= tokens.length; i++) {
        const g = tokens.slice(i, i + n).join(' ');
        seen.set(g, (seen.get(g) || 0) + 1);
      }
      const [loop] = [...seen.entries()].filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]) || [];
      if (loop) {
        let occurrences = 0;
        const rebuilt = [];
        for (let i = 0; i < tokens.length; i++) {
          if (tokens.slice(i, i + n).join(' ') === loop[0]) {
            occurrences++;
            if (occurrences > 2) { i += n - 1; continue; }
          }
          rebuilt.push(tokens[i]);
        }
        if (occurrences > 2) out = rebuilt.join(' ');
      }
    }
  }
  push('repeated-phrase', 'Collapsed a phrase loop', before, out);

  // 4. Arabic punctuation after Arabic words.
  before = out;
  out = out
    .replace(/([\u0620-\u064A])\s*,/g, '$1،')
    .replace(/([\u0620-\u064A])\s*\?/g, '$1؟')
    .replace(/([\u0620-\u064A])\s*;/g, '$1؛');
  push('ascii-punctuation', 'Replaced ASCII marks with ، ؟ ؛', before, out);

  // 5. Unify digits to Western, the common convention in code-adjacent text.
  before = out;
  if (options.digits !== 'keep') {
    out = out.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  }
  push('mixed-digits', 'Unified digits to 0-9', before, out);

  // 6. Tatweel and bidi controls.
  before = out;
  out = out.replace(TATWEEL, '').replace(BIDI_CONTROLS, '');
  push('cleanup', 'Removed tatweel and bidi control characters', before, out);

  // 7. Close a dangling code fence.
  before = out;
  if (((out.match(/```/g) || []).length) % 2 === 1) out = out.trimEnd() + '\n```\n';
  push('unclosed-code-fence', 'Closed the dangling code fence', before, out);

  // 8. Tidy whitespace the removals left behind.
  before = out;
  out = out
    .replace(/(^|\s)(ا|إ|أ)(\s|$)/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([،؟؛.!:])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  push('whitespace', 'Tidied whitespace', before, out);

  const after = analyze(out, options);
  return { text: out, applied, before: analyze(String(text ?? ''), options), after };
}

/* ------------------------------------------------------------------ */
/* Batch                                                               */
/* ------------------------------------------------------------------ */

/** Lint a list of answers and report the pass rate, the shape of an eval run. */
export function lintBatch(items, options = {}) {
  const results = items.map((item, i) => {
    const label = typeof item === 'string' ? `#${i + 1}` : (item.label || `#${i + 1}`);
    const text = typeof item === 'string' ? item : item.text;
    const res = analyze(text, options);
    return {
      label,
      score: res.score,
      pass: res.pass,
      errors: res.counts.errors,
      warns: res.counts.warns,
      topIssue: res.findings[0] ? res.findings[0].message : 'clean',
    };
  });
  const passed = results.filter((r) => r.pass).length;
  return {
    results,
    total: results.length,
    passed,
    failed: results.length - passed,
    passRate: results.length ? passed / results.length : 0,
    meanScore: results.length ? results.reduce((a, r) => a + r.score, 0) / results.length : 0,
  };
}
