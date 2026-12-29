import { copyToClipboard } from './clipboard';
import { getLanguageLabel } from './syntaxHighlight';
import { normalizeLanguage } from './languageDetect';

const MAX_INLINE_CODE_CHARS = 1500;

export const CHATGPT_ACTIONS = [
  { id: 'hint', label: 'Give me a hint', shortLabel: 'Hint' },
  { id: 'explain', label: 'Explain step-by-step', shortLabel: 'Explain' },
  { id: 'dryrun', label: 'Show dry run', shortLabel: 'Dry run' }
];

/**
 * Builds a pre-filled https://chatgpt.com/?q=... URL for the given snippet.
 * Automatically flags `copiedFullCode` when the code exceeds safe URL length
 * so the caller copies the full plain-text snippet before opening ChatGPT.
 */
export function buildChatGptRequest(snippet = {}, mode = 'explain') {
  const title = (snippet.title || 'this program').trim();
  const normLang = normalizeLanguage(snippet.language || 'plaintext');
  const langName = getLanguageLabel(normLang);
  const code = typeof snippet.code === 'string' ? snippet.code.trim() : '';

  const instructionMap = {
    hint: `I'm revising "${title}" (${langName}) and forgot the implementation. Give me a short progressive hint first — do NOT reveal the full code yet.`,
    explain: `Explain "${title}" (${langName}) step-by-step in simple terms, including key logic, edge cases, and time/space complexity.`,
    dryrun: `Show a clear step-by-step dry run of "${title}" (${langName}) on a small example input, tracking each variable line by line.`
  };

  const metaParts = [];
  if (snippet.time_complexity) metaParts.push(`Time: ${snippet.time_complexity}`);
  if (snippet.space_complexity) metaParts.push(`Space: ${snippet.space_complexity}`);
  const metaLine = metaParts.length ? `\n${metaParts.join(' · ')}` : '';

  const header = `${instructionMap[mode] || instructionMap.explain}${metaLine}`;

  if (!code) {
    return {
      url: `https://chatgpt.com/?q=${encodeURIComponent(header)}`,
      prompt: header,
      needsClipboard: false
    };
  }

  // For 'hint' mode when revising from memory, still attach code only if compact
  // or keep clipboard-ready so ChatGPT can guide the user accurately.
  if (code.length <= MAX_INLINE_CODE_CHARS) {
    const prompt = `${header}\n\n\`\`\`${normLang}\n${code}\n\`\`\``;
    return {
      url: `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`,
      prompt,
      needsClipboard: false
    };
  }

  const prompt = `${header}\n\n(I've copied my full code to my clipboard — I'll paste it below if needed.)`;
  return {
    url: `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`,
    prompt,
    needsClipboard: true
  };
}

export async function openInChatGpt(snippet, mode = 'explain', onShowToast = null) {
  const req = buildChatGptRequest(snippet, mode);
  if (req.needsClipboard && snippet?.code) {
    const copied = await copyToClipboard(snippet.code);
    onShowToast?.(
      copied.success
        ? 'Opening ChatGPT · full code copied (paste if needed)'
        : 'Opening ChatGPT'
    );
  } else {
    onShowToast?.('Opening ChatGPT...');
  }
  window.open(req.url, '_blank', 'noopener,noreferrer');
}
