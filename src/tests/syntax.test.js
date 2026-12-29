import { describe, it, expect, beforeEach } from 'vitest';
import { detectLanguage, normalizeLanguage } from '../utils/languageDetect';
import {
  highlightToTokens,
  getCachedTokens,
  clearHighlightCache,
  getHighlightCacheStats
} from '../utils/shikiHighlighter';
import { CODE_PALETTE } from '../utils/codeOrbitTheme';

const REAL_C = `#include <stdio.h>
#include <stdlib.h>

// Binary search in C
int binarySearch(int arr[], int n, int target) {
    int low = 0, high = n - 1;
    while (low <= high) {
        int mid = low + (high - low) / 2;
        if (arr[mid] == target) return mid;
        else if (arr[mid] < target) low = mid + 1;
        else high = mid - 1;
    }
    return -1;
}

int main(void) {
    int nums[] = {2, 5, 8, 12, 16};
    printf("Index: %d\\n", binarySearch(nums, 5, 12));
    return 0;
}`;

const REAL_CPP = `#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;

// Kadane's algorithm in C++
int maxSubArray(const vector<int>& nums) {
    int best = nums[0], cur = nums[0];
    for (size_t i = 1; i < nums.size(); ++i) {
        cur = max(nums[i], cur + nums[i]);
        best = max(best, cur);
    }
    return best;
}

int main() {
    vector<int> v = {-2, 1, -3, 4, -1, 2, 1, -5, 4};
    cout << "Max sum: " << maxSubArray(v) << endl;
    return 0;
}`;

const REAL_JAVA = `import java.util.HashMap;
import java.util.Map;

public class TwoSum {
    /* O(n) hash map lookup */
    public static int[] solve(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int comp = target - nums[i];
            if (seen.containsKey(comp)) {
                return new int[]{seen.get(comp), i};
            }
            seen.put(nums[i], i);
        }
        return new int[]{-1, -1};
    }
}`;

const REAL_PYTHON = `from collections import deque

def bfs(graph, start):
    """Breadth-first traversal returning visited order."""
    visited = {start}
    queue = deque([start])
    order = []
    while queue:
        node = queue.popleft()
        order.append(node)
        for nxt in graph.get(node, []):
            if nxt not in visited:
                visited.add(nxt)
                queue.append(nxt)
    return order

if __name__ == "__main__":
    print(bfs({0: [1, 2], 1: [3], 2: [], 3: []}, 0))`;

describe('Offline Language Auto-Detection', () => {
  it('detects C, C++, Java, and Python accurately', () => {
    expect(detectLanguage(REAL_C)).toBe('c');
    expect(detectLanguage(REAL_CPP)).toBe('cpp');
    expect(detectLanguage(REAL_JAVA)).toBe('java');
    expect(detectLanguage(REAL_PYTHON)).toBe('python');
  });

  it('detects JS, TS, SQL, HTML, CSS, JSON, and Bash', () => {
    expect(detectLanguage('const sum = (a, b) => a + b;\nconsole.log(sum(1, 2));')).toBe('javascript');
    expect(detectLanguage('interface User { id: number; name: string; }\nconst u: User = { id: 1, name: "A" };')).toBe('typescript');
    expect(detectLanguage('SELECT id, name FROM users WHERE active = 1 ORDER BY name;')).toBe('sql');
    expect(detectLanguage('<!doctype html><html><body><div>Hello</div></body></html>')).toBe('html');
    expect(detectLanguage(':root { --bg: #0d1117; }\n.card { display: flex; padding: 12px; }')).toBe('css');
    expect(detectLanguage('{"name": "CodeOrbit", "version": 2}')).toBe('json');
    expect(detectLanguage('#!/bin/bash\nexport PATH="$PATH:/usr/local/bin"\necho "done"')).toBe('bash');
  });

  it('normalizes aliases and returns plaintext for empty input', () => {
    expect(normalizeLanguage('c++')).toBe('cpp');
    expect(normalizeLanguage('py')).toBe('python');
    expect(normalizeLanguage('js')).toBe('javascript');
    expect(normalizeLanguage('ts')).toBe('typescript');
    expect(detectLanguage('')).toBe('plaintext');
  });
});

describe('Shiki Token Highlighter & Custom Theme', () => {
  beforeEach(() => {
    clearHighlightCache();
  });

  function flattenColors(lines) {
    return lines.flat().map((t) => ({
      text: t.content.trim(),
      color: (t.color || '').toUpperCase(),
      fontStyle: t.fontStyle || 0
    })).filter((t) => t.text.length > 0);
  }

  it('highlights C with preprocessor, header, comments, keywords, strings, and numbers', async () => {
    const res = await highlightToTokens(REAL_C, 'c');
    expect(res.lang).toBe('c');
    expect(res.cached).toBe(false);
    const tokens = flattenColors(res.lines);
    expect(tokens.some((t) => t.text.includes('include') && t.color === CODE_PALETTE.preprocessor.toUpperCase())).toBe(true);
    expect(tokens.some((t) => t.text.includes('Binary search') && t.color === CODE_PALETTE.comments.toUpperCase())).toBe(true);
    expect(tokens.some((t) => t.text === 'while' && t.color === CODE_PALETTE.keywords.toUpperCase())).toBe(true);
    expect(tokens.some((t) => t.text === '12' && t.color === CODE_PALETTE.numbers.toUpperCase())).toBe(true);
    expect(tokens.some((t) => t.text.includes('Index:') && t.color === CODE_PALETTE.strings.toUpperCase())).toBe(true);
  });

  it('highlights C++, Java, and Python using lazy grammars and caches results', async () => {
    const cppRes = await highlightToTokens(REAL_CPP, 'cpp');
    expect(cppRes.lang).toBe('cpp');
    expect(flattenColors(cppRes.lines).some((t) => t.color === CODE_PALETTE.comments.toUpperCase())).toBe(true);
    expect(flattenColors(cppRes.lines).some((t) => t.color === CODE_PALETTE.strings.toUpperCase())).toBe(true);

    const javaRes = await highlightToTokens(REAL_JAVA, 'java');
    expect(javaRes.lang).toBe('java');
    expect(flattenColors(javaRes.lines).some((t) => t.text === 'public' && t.color === CODE_PALETTE.keywords.toUpperCase())).toBe(true);
    expect(flattenColors(javaRes.lines).some((t) => t.text === 'TwoSum' && t.color === CODE_PALETTE.classes.toUpperCase())).toBe(true);

    const pyRes = await highlightToTokens(REAL_PYTHON, 'python');
    expect(pyRes.lang).toBe('python');
    expect(flattenColors(pyRes.lines).some((t) => t.text === 'def' && t.color === CODE_PALETTE.keywords.toUpperCase())).toBe(true);
    expect(flattenColors(pyRes.lines).some((t) => t.text === 'bfs' && t.color === CODE_PALETTE.functions.toUpperCase())).toBe(true);

    // Cache hit verification
    const pyCached = await highlightToTokens(REAL_PYTHON, 'python');
    expect(pyCached.cached).toBe(true);
    expect(getCachedTokens(REAL_PYTHON, 'python')).not.toBeNull();
    expect(getHighlightCacheStats().size).toBe(3);
  });

  it('keeps pasted HTML/script payloads as plain escaped text tokens (XSS-safe)', async () => {
    const xss = '<script>alert("xss")</script>';
    const res = await highlightToTokens(xss, 'html');
    const reconstructed = res.lines.map((line) => line.map((t) => t.content).join('')).join('\n');
    expect(reconstructed).toBe(xss);
  });
});
