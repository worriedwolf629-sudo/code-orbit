// Cleans common formatting artifacts when copy-pasting from ChatGPT or browsers:
// - Invisible Unicode (zero-width spaces, BOM, non-breaking spaces)
// - Markdown code fences (```c ... ```) with optional language hint
// - LaTeX math delimiters & commands (\[ ... \], \( ... \), $$ ... $$, \times, \frac, etc.)
// Carefully avoids altering real source code, escape sequences, or regex literals.

const LATEX_SYMBOLS = {
  times: '×',
  cdot: '·',
  div: '÷',
  pm: '±',
  mp: '∓',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  neq: '≠',
  ne: '≠',
  approx: '≈',
  equiv: '≡',
  sim: '∼',
  propto: '∝',
  infty: '∞',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  leftrightarrow: '↔',
  Rightarrow: '⇒',
  Leftarrow: '⇐',
  Leftrightarrow: '⇔',
  implies: '⇒',
  iff: '⇔',
  sum: '∑',
  prod: '∏',
  int: '∫',
  partial: '∂',
  nabla: '∇',
  in: '∈',
  notin: '∉',
  subset: '⊂',
  subseteq: '⊆',
  supset: '⊃',
  supseteq: '⊇',
  cup: '∪',
  cap: '∩',
  emptyset: '∅',
  varnothing: '∅',
  forall: '∀',
  exists: '∃',
  neg: '¬',
  land: '∧',
  lor: '∨',
  oplus: '⊕',
  otimes: '⊗',
  angle: '∠',
  degree: '°',
  circ: '°',
  ldots: '…',
  cdots: '⋯',
  vdots: '⋮',
  ddots: '⋱',
  langle: '⟨',
  rangle: '⟩',
  lceil: '⌈',
  rceil: '⌉',
  lfloor: '⌊',
  rfloor: '⌋',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  phi: 'φ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  log: 'log',
  ln: 'ln',
  exp: 'exp',
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  cot: 'cot',
  sec: 'sec',
  csc: 'csc',
  min: 'min',
  max: 'max',
  lim: 'lim',
  mod: 'mod',
  bmod: 'mod',
  quad: ' ',
  qquad: '  '
};

const SUPERSCRIPT_MAP = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ'
};

const SUBSCRIPT_MAP = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎'
};

const LATEX_COMMAND_HINT_RE =
  /\\(?:times|cdot|div|pm|mp|leq?|geq?|neq?|approx|equiv|infty|to|rightarrow|leftarrow|leftrightarrow|Rightarrow|Leftrightarrow|sum|prod|int|sqrt|d?t?frac|binom|pi|theta|alpha|beta|gamma|delta|epsilon|lambda|mu|sigma|omega|Omega|Theta|Delta|Sigma|log|ln|sin|cos|tan|mod|bmod|pmod|text|mathrm|mathbf|mathit|operatorname|left|right|lceil|rceil|lfloor|rfloor|langle|rangle|in|notin|subset|subseteq|cup|cap|emptyset|forall|exists|land|lor|oplus|ldots|cdots)(?![a-zA-Z])/;

const STRONG_CODE_RE =
  /(?:^\s*#include\b|^\s*(?:public|private|protected)\s+(?:class|static|void|int|interface)\b|^\s*(?:import|package)\s+[\w.]+|^\s*def\s+\w+\s*\(|^\s*function\s+\w*\s*\(|^\s*(?:const|let|var)\s+\w+\s*=|^\s*SELECT\b.+\bFROM\b|^\s*<!DOCTYPE\b|\bSystem\.out\.|\bconsole\.log\(|\bprintf\s*\(|\bcout\s*<<|\bstd::)/im;

const REGEX_OR_SHELL_RE = /\/[^/\n]*\\[()[\]][^/\n]*\/|\b(?:grep|sed|awk|egrep|RegExp|re\.compile|Pattern\.compile)\b/;

function extractBalancedBraces(str, startIdx) {
  if (str[startIdx] !== '{') return null;
  let depth = 0;
  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return { content: str.slice(startIdx + 1, i), endIdx: i };
      }
    }
  }
  return null;
}

function replaceCommandWithArg(input, commandNames, formatter) {
  const re = new RegExp(`\\\\(?:${commandNames.join('|')})\\s*\\{`, 'g');
  let out = '';
  let idx = 0;
  while (idx < input.length) {
    re.lastIndex = idx;
    const match = re.exec(input);
    if (!match) {
      out += input.slice(idx);
      break;
    }
    out += input.slice(idx, match.index);
    const bracePos = match.index + match[0].length - 1;
    const parsed = extractBalancedBraces(input, bracePos);
    if (!parsed) {
      out += match[0];
      idx = bracePos + 1;
      continue;
    }
    out += formatter(parsed.content);
    idx = parsed.endIdx + 1;
  }
  return out;
}

function replaceTwoArgCommand(input, commandNames, formatter) {
  const re = new RegExp(`\\\\(?:${commandNames.join('|')})\\s*\\{`, 'g');
  let out = '';
  let idx = 0;
  while (idx < input.length) {
    re.lastIndex = idx;
    const match = re.exec(input);
    if (!match) {
      out += input.slice(idx);
      break;
    }
    out += input.slice(idx, match.index);
    const firstBrace = match.index + match[0].length - 1;
    const first = extractBalancedBraces(input, firstBrace);
    if (!first) {
      out += match[0];
      idx = firstBrace + 1;
      continue;
    }
    let nextPos = first.endIdx + 1;
    while (nextPos < input.length && /\s/.test(input[nextPos])) nextPos++;
    const second = extractBalancedBraces(input, nextPos);
    if (!second) {
      out += match[0];
      idx = firstBrace + 1;
      continue;
    }
    out += formatter(first.content, second.content);
    idx = second.endIdx + 1;
  }
  return out;
}

function toScript(raw, map, fallbackPrefix) {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let converted = '';
  for (const ch of trimmed) {
    if (!map[ch]) return `${fallbackPrefix}${trimmed.length > 1 ? `(${trimmed})` : trimmed}`;
    converted += map[ch];
  }
  return converted;
}

function convertLatexInner(rawInner) {
  let s = String(rawInner || '').trim();
  if (!s) return '';

  // Remove sizing modifiers
  s = s.replace(/\\(?:left|right|big|Big|bigg|Bigg)(?![a-zA-Z])/g, '');
  // Convert LaTeX spacing escapes
  s = s.replace(/\\[,;:!]/g, ' ');
  s = s.replace(/\\ /g, ' ');
  s = s.replace(/\\\\/g, '\n');

  // Unwrap \frac{a}{b}, \dfrac{a}{b}, \tfrac{a}{b}, \binom{n}{k}
  for (let pass = 0; pass < 3; pass++) {
    s = replaceTwoArgCommand(s, ['frac', 'dfrac', 'tfrac'], (a, b) => {
      const ca = convertLatexInner(a);
      const cb = convertLatexInner(b);
      const wrapA = /[+\-*/\s]/.test(ca) && !/^\(.*\)$/.test(ca) ? `(${ca})` : ca;
      const wrapB = (/[+\-*/\s]/.test(cb) || cb.length > 1) && !/^\(.*\)$/.test(cb) ? `(${cb})` : cb;
      return `${wrapA}/${wrapB}`;
    });
    s = replaceTwoArgCommand(s, ['binom'], (n, k) => `C(${convertLatexInner(n)}, ${convertLatexInner(k)})`);
    s = replaceCommandWithArg(s, ['sqrt'], (x) => `√(${convertLatexInner(x)})`);
    s = replaceCommandWithArg(
      s,
      ['text', 'textrm', 'textbf', 'textit', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathtt', 'operatorname'],
      (x) => x
    );
    s = replaceCommandWithArg(s, ['overline', 'bar', 'hat', 'vec', 'tilde'], (x) => convertLatexInner(x));
  }

  // \pmod{m} -> (mod m)
  s = replaceCommandWithArg(s, ['pmod'], (m) => ` (mod ${convertLatexInner(m)})`);

  // Convert known LaTeX symbol/function commands
  s = s.replace(/\\([a-zA-Z]+)/g, (full, cmd) => {
    if (Object.prototype.hasOwnProperty.call(LATEX_SYMBOLS, cmd)) {
      return LATEX_SYMBOLS[cmd];
    }
    return full;
  });

  // Escaped braces / percent / dollar inside math
  s = s.replace(/\\([{}$%&#_])/g, '$1');

  // Convert simple superscripts & subscripts (e.g. n^2 -> n², x_{i} -> x_i)
  s = s.replace(/\^\{([^}]+)\}/g, (_, exp) => toScript(exp, SUPERSCRIPT_MAP, '^'));
  s = s.replace(/\^([0-9ni+-])(?![0-9a-zA-Z])/g, (_, exp) => toScript(exp, SUPERSCRIPT_MAP, '^'));
  s = s.replace(/_\{([^}]+)\}/g, (_, sub) => toScript(sub, SUBSCRIPT_MAP, '_'));

  // Collapse excess spaces around converted output (preserving newlines)
  s = s
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .trim();

  return s;
}

export function normalizeInvisibleChars(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u200B|\u200C|\u200D|\u2060|\uFEFF/g, '')
    .replace(/[\u00A0\u2007\u2009\u202F]/g, ' ');
}

function unwrapSingleMarkdownFence(text) {
  const m = text.match(/^\s*```([a-zA-Z0-9_+#.-]*)[ \t]*\n([\s\S]*?)\n```[ \t]*$/);
  if (!m) return null;
  return {
    fencedLanguage: (m[1] || '').trim().toLowerCase(),
    code: m[2]
  };
}

function cleanLatexSegments(text, isCodeField) {
  if (!text.includes('\\') && !text.includes('$$') && !text.includes('$')) {
    return { text, latexCleaned: false };
  }
  if (REGEX_OR_SHELL_RE.test(text)) {
    return { text, latexCleaned: false };
  }

  const isSafeMathBlock = (inner) => {
    const t = inner.trim();
    if (!t) return false;
    if (STRONG_CODE_RE.test(t)) return false;
    const hasLatexCmd = LATEX_COMMAND_HINT_RE.test(t);
    if (!hasLatexCmd && /[;{}]/.test(t)) return false;
    if (isCodeField) {
      return hasLatexCmd || /^[0-9a-zA-Z\s+\-*/^_().,=<>!:|]+$/.test(t);
    }
    return true;
  };

  let changed = false;
  let result = text;

  // 1. Display math blocks: \[ ... \] (safe even when pasted alongside C/Java/Python code)
  result = result.replace(/\\\[([\s\S]*?)\\\]/g, (full, inner) => {
    if (!isSafeMathBlock(inner)) return full;
    changed = true;
    return convertLatexInner(inner);
  });

  // 2. Display math blocks: $$ ... $$
  result = result.replace(/\$\$([\s\S]*?)\$\$/g, (full, inner) => {
    if (!isSafeMathBlock(inner)) return full;
    changed = true;
    return convertLatexInner(inner);
  });

  // 3. Inline math blocks: \( ... \)
  result = result.replace(/\\\(([\s\S]*?)\\\)/g, (full, inner) => {
    if (!isSafeMathBlock(inner)) return full;
    changed = true;
    return convertLatexInner(inner);
  });

  // 4. Inline $...$ math (only when clearly LaTeX command inside, so "$100" / "$HOME" stay untouched)
  result = result.replace(/\$([^$\n]{1,160})\$/g, (full, inner) => {
    if (!LATEX_COMMAND_HINT_RE.test(inner) || !isSafeMathBlock(inner)) return full;
    changed = true;
    return convertLatexInner(inner);
  });

  // 5. Bare LaTeX expression without delimiters (never run over real source code)
  if (
    !changed &&
    LATEX_COMMAND_HINT_RE.test(result) &&
    !result.includes('\\documentclass') &&
    (!isCodeField || !STRONG_CODE_RE.test(result))
  ) {
    const converted = convertLatexInner(result);
    if (converted !== result) {
      result = converted;
      changed = true;
    }
  }

  // Trim stray blank lines left only by removed \[ \] wrappers
  if (changed && /^\s*\\\[\s*\n/.test(text) && /\n\s*\\\]\s*$/.test(text)) {
    result = result.trim();
  }

  return { text: result, latexCleaned: changed };
}

/**
 * Clean pasted text from ChatGPT/browsers safely.
 * Returns { text, changed, fencedLanguage, reasons }.
 */
export function cleanPastedContent(rawText, { mode = 'prose' } = {}) {
  const original = String(rawText ?? '');
  if (!original) {
    return { text: '', changed: false, fencedLanguage: '', reasons: [] };
  }

  const reasons = [];
  let text = normalizeInvisibleChars(original);
  if (text !== original) {
    reasons.push('whitespace');
  }

  let fencedLanguage = '';
  if (mode === 'code') {
    const unwrapped = unwrapSingleMarkdownFence(text);
    if (unwrapped) {
      text = unwrapped.code;
      fencedLanguage = unwrapped.fencedLanguage;
      reasons.push('fence');
    }
  }

  const latexRes = cleanLatexSegments(text, mode === 'code');
  if (latexRes.latexCleaned) {
    text = latexRes.text;
    reasons.push('latex');
  }

  return {
    text,
    changed: text !== original,
    fencedLanguage,
    reasons
  };
}
