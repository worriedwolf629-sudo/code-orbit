import { describe, it, expect } from 'vitest';
import { buildChatGptRequest } from '../utils/chatgptLink';

describe('chatgptLink helper', () => {
  it('builds a hint prompt that avoids spoiling full solution immediately', () => {
    const req = buildChatGptRequest(
      {
        title: 'Binary Search',
        language: 'java',
        code: 'int search(int[] a, int x) { return -1; }',
        time_complexity: 'O(log n)'
      },
      'hint'
    );
    expect(req.needsClipboard).toBe(false);
    expect(req.url.startsWith('https://chatgpt.com/?q=')).toBe(true);
    expect(req.prompt).toContain('Binary Search');
    expect(req.prompt).toContain('do NOT reveal the full code yet');
    expect(req.prompt).toContain('O(log n)');
    expect(req.prompt).toContain('```java');
  });

  it('builds explain and dryrun prompts with encoded URLs', () => {
    const explain = buildChatGptRequest(
      { title: 'Two Sum', language: 'c', code: 'int main() { return 0; }' },
      'explain'
    );
    expect(explain.prompt).toContain('step-by-step');
    expect(explain.url).toBe(`https://chatgpt.com/?q=${encodeURIComponent(explain.prompt)}`);

    const dryrun = buildChatGptRequest(
      { title: 'Expression Tree', language: 'c', code: 'int eval() { return 31; }' },
      'dryrun'
    );
    expect(dryrun.prompt).toContain('dry run');
  });

  it('uses clipboard fallback when snippet exceeds safe URL length', () => {
    const longCode = 'int x = 1;\n'.repeat(220);
    const req = buildChatGptRequest(
      { title: 'Huge Program', language: 'c', code: longCode },
      'explain'
    );
    expect(req.needsClipboard).toBe(true);
    expect(req.url.length).toBeLessThan(800);
    expect(req.prompt).toContain('clipboard');
  });
});
