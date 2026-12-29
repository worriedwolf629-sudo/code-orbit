import { normalizeLanguage } from './languageDetect';

export const SUPPORTED_LANGUAGES = [
  { id: 'c', name: 'C', color: '#64748b' },
  { id: 'cpp', name: 'C++', color: '#56B6C2' },
  { id: 'java', name: 'Java', color: '#D19A66' },
  { id: 'python', name: 'Python', color: '#61AFEF' },
  { id: 'javascript', name: 'JavaScript', color: '#E5C07B' },
  { id: 'typescript', name: 'TypeScript', color: '#61AFEF' },
  { id: 'jsx', name: 'JSX', color: '#56B6C2' },
  { id: 'tsx', name: 'TSX', color: '#56B6C2' },
  { id: 'sql', name: 'SQL', color: '#98C379' },
  { id: 'html', name: 'HTML', color: '#E06C75' },
  { id: 'css', name: 'CSS', color: '#C678DD' },
  { id: 'json', name: 'JSON', color: '#D19A66' },
  { id: 'bash', name: 'Bash', color: '#98C379' },
  { id: 'go', name: 'Go', color: '#56B6C2' },
  { id: 'rust', name: 'Rust', color: '#E06C75' },
  { id: 'kotlin', name: 'Kotlin', color: '#C678DD' },
  { id: 'csharp', name: 'C#', color: '#C678DD' },
  { id: 'php', name: 'PHP', color: '#61AFEF' },
  { id: 'ruby', name: 'Ruby', color: '#E06C75' },
  { id: 'xml', name: 'XML', color: '#E06C75' },
  { id: 'yaml', name: 'YAML', color: '#98C379' },
  { id: 'markdown', name: 'Markdown', color: '#ABB2BF' },
  { id: 'plaintext', name: 'Plain Text', color: '#8B949E' }
];

export function getLanguageLabel(language = 'plaintext') {
  const norm = normalizeLanguage(language);
  const found = SUPPORTED_LANGUAGES.find((l) => l.id === norm);
  return found ? found.name.toLowerCase() : 'text';
}
