/**
 * Offline language alias normalizer and automatic language detector for pasted code.
 * Uses weighted structural signatures across C, C++, Java, Python, JS, TS, SQL, HTML, CSS, etc.
 */

const ALIAS_MAP = {
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  java: 'java',
  python: 'python',
  py: 'python',
  javascript: 'javascript',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  typescript: 'typescript',
  ts: 'typescript',
  tsx: 'tsx',
  sql: 'sql',
  mysql: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  html: 'html',
  htm: 'html',
  css: 'css',
  json: 'json',
  bash: 'bash',
  sh: 'bash',
  shell: 'bash',
  shellscript: 'bash',
  zsh: 'bash',
  go: 'go',
  golang: 'go',
  rust: 'rust',
  rs: 'rust',
  kotlin: 'kotlin',
  kt: 'kotlin',
  csharp: 'csharp',
  cs: 'csharp',
  'c#': 'csharp',
  php: 'php',
  ruby: 'ruby',
  rb: 'ruby',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  markdown: 'markdown',
  md: 'markdown',
  plaintext: 'plaintext',
  text: 'plaintext',
  txt: 'plaintext',
  plain: 'plaintext'
};

export function normalizeLanguage(lang) {
  if (!lang || typeof lang !== 'string') return 'plaintext';
  const cleaned = lang.trim().toLowerCase();
  return ALIAS_MAP[cleaned] || 'plaintext';
}

const RULES = [
  {
    lang: 'html',
    patterns: [
      [/<!doctype\s+html/i, 12],
      [/<html[\s>]/i, 8],
      [/<\/?(head|body|div|span|section|main|header|footer|script|style|form|input|button|a|p|h[1-6])[\s/>]/i, 4],
      [/<meta\s+charset/i, 6],
      [/class=["'][^"']+["']/i, 2]
    ]
  },
  {
    lang: 'xml',
    patterns: [
      [/<\?xml\s+version/i, 12],
      [/xmlns(:[a-z]+)?=/i, 7],
      [/<\/[a-zA-Z_][\w:.-]*>/, 3]
    ]
  },
  {
    lang: 'sql',
    patterns: [
      [/\bSELECT\b[\s\S]{1,120}\bFROM\b/i, 9],
      [/\bINSERT\s+INTO\b/i, 9],
      [/\bCREATE\s+(TABLE|INDEX|VIEW|DATABASE|FUNCTION)\b/i, 9],
      [/\bUPDATE\s+[\w.`"]+\s+SET\b/i, 9],
      [/\bDELETE\s+FROM\b/i, 8],
      [/\bALTER\s+TABLE\b/i, 8],
      [/\b(INNER|LEFT|RIGHT|FULL)\s+JOIN\b/i, 6],
      [/\b(GROUP\s+BY|ORDER\s+BY|HAVING|PRIMARY\s+KEY|FOREIGN\s+KEY|VARCHAR)\b/i, 5]
    ]
  },
  {
    lang: 'css',
    patterns: [
      [/@media\s*\(/, 7],
      [/:root\s*\{/, 7],
      [/--[a-zA-Z0-9-]+\s*:/, 5],
      [/(^|\n)\s*[.#]?[a-zA-Z][\w-]*\s*\{[^}]*\b(display|color|background|margin|padding|font-size|border|flex|grid)\s*:/, 7],
      [/\b(box-sizing|justify-content|align-items|border-radius|overflow-wrap)\s*:/, 6]
    ]
  },
  {
    lang: 'bash',
    patterns: [
      [/^#!\s*\/(usr\/)?bin\/(env\s+)?(ba|z)?sh/m, 14],
      [/\b(export|alias|unset|chmod|chown|sudo|apt-get|dnf|systemctl)\s+/, 5],
      [/\b(echo|printf)\s+["'$]/, 3],
      [/\bif\s+\[\[?\s+.+\]\]?\s*;?\s*then\b/, 8],
      [/\b(fi|esac|done)\b/m, 4],
      [/\$\{[A-Za-z_]\w*[^}]*\}/, 4]
    ]
  },
  {
    lang: 'python',
    patterns: [
      [/^#!\s*\/(usr\/)?bin\/(env\s+)?python/m, 14],
      [/^\s*def\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*(->\s*[^:]+)?\s*:/m, 10],
      [/^\s*class\s+[a-zA-Z_]\w*(\([^)]*\))?\s*:/m, 8],
      [/^\s*from\s+[a-zA-Z_][\w.]*\s+import\s+/m, 9],
      [/^\s*if\s+__name__\s*==\s*['"]__main__['"]\s*:/m, 12],
      [/\belif\s+.+:/, 7],
      [/\b(None|True|False)\b/, 3],
      [/\bself\./, 5],
      [/\bprint\s*\(/, 3],
      [/^\s*@\w+(\.\w+)*\s*$/m, 3]
    ]
  },
  {
    lang: 'java',
    patterns: [
      [/\bpublic\s+static\s+void\s+main\s*\(\s*String/, 14],
      [/\bSystem\.(out|err)\.print(ln|f)?\s*\(/, 11],
      [/^\s*import\s+java\./m, 11],
      [/^\s*package\s+[a-z_][\w.]*\s*;/m, 7],
      [/\b(public|private|protected)\s+(static\s+)?(final\s+)?(class|interface|enum)\s+\w+/, 7],
      [/\b(ArrayList|HashMap|HashSet|LinkedList|Deque|ArrayDeque|PriorityQueue|StringBuilder)\s*</, 7],
      [/\b(extends|implements)\s+[A-Z]\w*/, 4],
      [/\bboolean\s+\w+/, 3],
      [/\.length\b/, 2]
    ]
  },
  {
    lang: 'cpp',
    patterns: [
      [/#\s*include\s*<(iostream|vector|algorithm|map|unordered_map|set|unordered_set|string|queue|stack|memory|bits\/stdc\+\+\.h)>/, 14],
      [/\bstd::\w+/, 10],
      [/\busing\s+namespace\s+std\s*;/, 12],
      [/\b(cout|cin|cerr)\s*(<<|>>)/, 10],
      [/\b(vector|unordered_map|unordered_set|map|set|pair|priority_queue|shared_ptr|unique_ptr)\s*</, 8],
      [/\bnullptr\b/, 6],
      [/\btemplate\s*<[^>]*>/, 8],
      [/\b(public|private|protected)\s*:/, 7],
      [/\b(int|auto|void|bool)\s+\w+\s*\([^)]*\)\s*(const\s*)?\{/, 2]
    ]
  },
  {
    lang: 'c',
    patterns: [
      [/#\s*include\s*<(stdio|stdlib|string|stdint|stdbool|math|ctype|limits|unistd)\.h>/, 12],
      [/#\s*include\s*"[^"]+\.h"/, 6],
      [/\b(printf|scanf|fprintf|fscanf|fgets|puts|putchar)\s*\(/, 8],
      [/\b(malloc|calloc|realloc|free)\s*\(/, 7],
      [/\btypedef\s+struct\b/, 8],
      [/\bstruct\s+[a-zA-Z_]\w*\s*\{/, 5],
      [/\bsizeof\s*\(/, 4],
      [/\bint\s+main\s*\(\s*(void|int\s+argc)/, 7],
      [/->\w+/, 2]
    ]
  },
  {
    lang: 'csharp',
    patterns: [
      [/^\s*using\s+System(\.\w+)*\s*;/m, 12],
      [/\bConsole\.Write(Line)?\s*\(/, 11],
      [/\bnamespace\s+[A-Z][\w.]*\s*\{/, 6],
      [/\b(string|int|bool|var)\[\]\s+\w+/, 3]
    ]
  },
  {
    lang: 'rust',
    patterns: [
      [/\bfn\s+[a-z_]\w*\s*\([^)]*\)\s*(->\s*[\w<>&\s]+)?\s*\{/, 9],
      [/\blet\s+mut\s+\w+/, 9],
      [/\bprintln!\s*\(/, 10],
      [/\b(impl|pub\s+struct|pub\s+fn|match\s+\w+\s*\{)\b/, 7],
      [/\b(Option|Result|Vec|Some|None|Ok|Err)\b/, 5]
    ]
  },
  {
    lang: 'go',
    patterns: [
      [/^\s*package\s+(main|[a-z]\w*)\s*$/m, 10],
      [/\bfmt\.Print(ln|f)?\s*\(/, 10],
      [/\bfunc\s+(\([^)]+\)\s*)?[A-Za-z_]\w*\s*\(/, 7],
      [/:=\s*/, 5],
      [/\b(defer|chan|go\s+\w+\()/, 6]
    ]
  },
  {
    lang: 'kotlin',
    patterns: [
      [/\bfun\s+[a-zA-Z_]\w*\s*\(/, 9],
      [/\b(val|var)\s+\w+\s*:\s*[A-Z]\w*/, 7],
      [/\bdata\s+class\s+\w+/, 10],
      [/\bprintln\s*\(/, 4]
    ]
  },
  {
    lang: 'php',
    patterns: [
      [/<\?php/, 14],
      [/\$[a-zA-Z_]\w*\s*=/, 6],
      [/->[a-zA-Z_]\w*\(/, 4]
    ]
  },
  {
    lang: 'ruby',
    patterns: [
      [/^\s*def\s+[a-z_]\w*(\([^)]*\))?\s*$/m, 7],
      [/\bputs\s+["']/, 5],
      [/\bend\s*$/m, 3],
      [/\.each\s+do\s*\|/, 8]
    ]
  },
  {
    lang: 'tsx',
    patterns: [
      [/\b(interface|type)\s+[A-Z]\w*\s*[={]/, 7],
      [/:\s*(React\.FC|JSX\.Element|string|number|boolean)\b/, 6],
      [/<[A-Z][A-Za-z0-9]*[\s/>]/, 5],
      [/className=/, 6]
    ]
  },
  {
    lang: 'typescript',
    patterns: [
      [/\b(interface|type)\s+[A-Z]\w*\s*(=|\{)/, 8],
      [/:\s*(string|number|boolean|void|unknown|never|any|Record<|Array<|Promise<)/, 7],
      [/\bas\s+(const|string|number|unknown)\b/, 6],
      [/\breadonly\s+\w+/, 5],
      [/\benum\s+[A-Z]\w*\s*\{/, 6]
    ]
  },
  {
    lang: 'jsx',
    patterns: [
      [/\bclassName\s*=/, 8],
      [/\breturn\s*\(\s*<[\w.]+/, 7],
      [/<[A-Z][A-Za-z0-9]*[\s/>]/, 5]
    ]
  },
  {
    lang: 'javascript',
    patterns: [
      [/\b(const|let)\s+\w+\s*=/, 5],
      [/\bconsole\.(log|error|warn)\s*\(/, 7],
      [/\bfunction\s+[a-zA-Z_]\w*\s*\(/, 5],
      [/=>\s*\{?/, 5],
      [/\b(export\s+(default\s+)?|import\s+.+\s+from\s+['"])/, 7],
      [/\b(async|await)\b/, 3],
      [/===|!==/, 4]
    ]
  },
  {
    lang: 'yaml',
    patterns: [
      [/^---\s*$/m, 5],
      [/^[a-zA-Z_][\w-]*:\s+[^\n]+$/m, 4],
      [/^\s+-\s+[a-zA-Z_][\w-]*:/m, 5]
    ]
  },
  {
    lang: 'markdown',
    patterns: [
      [/^#{1,6}\s+.+$/m, 5],
      [/^```[\w-]*\s*$/m, 7],
      [/\[[^\]]+\]\([^)]+\)/, 4]
    ]
  }
];

/**
 * Automatically detect the programming language of a code string.
 * Runs synchronously and completely offline.
 */
export function detectLanguage(code) {
  if (!code || typeof code !== 'string') return 'plaintext';
  const trimmed = code.trim();
  if (!trimmed) return 'plaintext';

  // Exact JSON check first
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Not valid JSON, continue heuristic detection
    }
  }

  let bestLang = 'plaintext';
  let bestScore = 0;

  for (const rule of RULES) {
    let score = 0;
    for (const [regex, weight] of rule.patterns) {
      if (regex.test(trimmed)) {
        score += weight;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestLang = rule.lang;
    }
  }

  return bestScore >= 4 ? bestLang : 'plaintext';
}
