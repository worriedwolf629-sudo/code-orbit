import { describe, it, expect } from 'vitest';
import { cleanPastedContent } from '../utils/clipboardClean';

describe('cleanPastedContent (ChatGPT paste fixer)', () => {
  it('cleans standalone ChatGPT \\[ ... \\] math block exactly like user screenshot', () => {
    const raw = '\\[\n(3+((5+9)\\times2))\n\\]';
    const res = cleanPastedContent(raw, { mode: 'code' });
    expect(res.changed).toBe(true);
    expect(res.text).toBe('(3+((5+9)×2))');
    expect(res.reasons).toContain('latex');
  });

  it('cleans inline \\( ... \\) math inside notes and titles', () => {
    const raw = 'Time is \\(O(n \\log n)\\), check \\(a \\leq b\\) and \\(x \\neq y\\).';
    const res = cleanPastedContent(raw, { mode: 'prose' });
    expect(res.changed).toBe(true);
    expect(res.text).toBe('Time is O(n log n), check a ≤ b and x ≠ y.');
  });

  it('cleans $$...$$ fractions, roots, pm, and superscripts', () => {
    const raw = '$$\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$';
    const res = cleanPastedContent(raw, { mode: 'prose' });
    expect(res.changed).toBe(true);
    expect(res.text).toBe('(-b ± √(b² - 4ac))/(2a)');
  });

  it('unwraps markdown fenced code blocks and returns language hint', () => {
    const raw = '```c\n#include <stdio.h>\nint main() { printf("hi\\n"); }\n```';
    const res = cleanPastedContent(raw, { mode: 'code' });
    expect(res.changed).toBe(true);
    expect(res.fencedLanguage).toBe('c');
    expect(res.text).toBe('#include <stdio.h>\nint main() { printf("hi\\n"); }');
  });

  it('leaves normal C source code completely untouched', () => {
    const raw =
      '#include <stdio.h>\nint main() {\n    int a[5] = {1, 2, 3, 4, 5};\n    printf("val=%d\\n", a[0]);\n    return 0;\n}';
    const res = cleanPastedContent(raw, { mode: 'code' });
    expect(res.changed).toBe(false);
    expect(res.text).toBe(raw);
  });

  it('strips zero-width spaces and converts non-breaking spaces', () => {
    const raw = 'int\u00A0x\u200B = 5;';
    const res = cleanPastedContent(raw, { mode: 'code' });
    expect(res.changed).toBe(true);
    expect(res.text).toBe('int x = 5;');
  });

  it('leaves shell grep and JS regex literals untouched', () => {
    const raw = "grep '\\[0-9\\]' file.txt";
    expect(cleanPastedContent(raw, { mode: 'code' }).text).toBe(raw);
    const regex = 'const r = /\\(abc\\)/g;';
    expect(cleanPastedContent(regex, { mode: 'code' }).text).toBe(regex);
  });

  it('leaves currency amounts untouched while cleaning LaTeX $...$ math', () => {
    expect(cleanPastedContent('Cost is $10 and $20.', { mode: 'prose' }).text).toBe(
      'Cost is $10 and $20.'
    );
    expect(cleanPastedContent('Result: $a \\cdot b \\to c$.', { mode: 'prose' }).text).toBe(
      'Result: a · b → c.'
    );
  });

  it('cleans \\[ ... \\] math block even when pasted together with C code', () => {
    const raw =
      '\\[\n(3+((5+9)\\times2))\n\\]\n\n#include <stdio.h>\nint main() {\n    printf("ans=%d\\n", 31);\n}';
    const res = cleanPastedContent(raw, { mode: 'code' });
    expect(res.changed).toBe(true);
    expect(res.text).toBe(
      '(3+((5+9)×2))\n\n#include <stdio.h>\nint main() {\n    printf("ans=%d\\n", 31);\n}'
    );
  });
});
