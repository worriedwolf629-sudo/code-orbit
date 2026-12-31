/**
 * Custom CodeOrbit dark code theme (ChatGPT + One Dark Pro + GitHub Dark).
 * Single source of truth for Shiki viewer themes and CodeMirror 6 editor.
 */
export const CODE_PALETTE = {
  background: '#0D0E12',
  headerBg: '#191B20',
  elevatedBg: '#202227',
  foreground: '#EDEDED',
  keywords: '#C678DD',
  types: '#56B6C2',
  strings: '#98C379',
  numbers: '#D19A66',
  functions: '#61AFEF',
  variables: '#EDEDED',
  comments: '#8B949E',
  operators: '#56B6C2',
  classes: '#E5C07B',
  constants: '#D19A66',
  preprocessor: '#FF79C6',
  headerFiles: '#98C379',
  brackets: '#ABB2BF',
  standardObjects: '#E06C75',
  lineNumbers: '#797D86',
  selection: '#264F78',
  border: '#292B30',
  accent: '#D9FF80',
  accentPressed: '#C5EB6B',
  accentText: '#101109',
  bookmark: '#FFB52E'
};

export const SYNTAX_THEMES = [
  { id: 'codeorbit-dark', name: 'CodeOrbit Default', bg: '#0D0E12', headerBg: '#191B20', border: '#292B30' },
  { id: 'github-light', name: 'GitHub Light', bg: '#F6F8FA', headerBg: '#ECEFF3', border: '#D8DEE4', isLight: true },
  { id: 'github-dark', name: 'GitHub Dark', bg: '#0D1117', headerBg: '#161B22', border: '#30363D' },
  { id: 'one-dark-pro', name: 'One Dark Pro', bg: '#21252B', headerBg: '#1B1E23', border: '#2E333B' },
  { id: 'dracula', name: 'Dracula', bg: '#1E1F29', headerBg: '#191A22', border: '#323444' },
  { id: 'tokyo-night', name: 'Tokyo Night', bg: '#1A1B26', headerBg: '#16161E', border: '#292E42' },
  { id: 'catppuccin-mocha', name: 'Catppuccin Mocha', bg: '#1E1E2E', headerBg: '#181825', border: '#313244' }
];

export function getThemeMeta(themeId) {
  return SYNTAX_THEMES.find((t) => t.id === themeId) || SYNTAX_THEMES[0];
}

export const codeOrbitShikiTheme = {
  name: 'codeorbit-dark',
  type: 'dark',
  colors: {
    'editor.background': CODE_PALETTE.background,
    'editor.foreground': CODE_PALETTE.foreground,
    'editor.selectionBackground': CODE_PALETTE.selection,
    'editorLineNumber.foreground': CODE_PALETTE.lineNumbers,
    'editorWidget.border': CODE_PALETTE.border
  },
  tokenColors: [
    {
      scope: [
        'comment',
        'punctuation.definition.comment',
        'string.comment',
        'comment.block.documentation'
      ],
      settings: {
        foreground: CODE_PALETTE.comments,
        fontStyle: 'italic'
      }
    },
    {
      scope: [
        'meta.preprocessor',
        'meta.preprocessor.c',
        'meta.preprocessor.cpp',
        'keyword.control.directive',
        'keyword.control.import.c',
        'punctuation.definition.directive'
      ],
      settings: { foreground: CODE_PALETTE.preprocessor }
    },
    {
      scope: [
        'string.quoted.other.lt-gt.include',
        'meta.preprocessor.include string.quoted',
        'meta.preprocessor.include string.quoted.double',
        'meta.preprocessor.include string.quoted.other'
      ],
      settings: { foreground: CODE_PALETTE.headerFiles }
    },
    {
      scope: [
        'keyword',
        'keyword.control',
        'keyword.other',
        'storage',
        'storage.modifier',
        'storage.type.function',
        'storage.type.class',
        'storage.type.struct',
        'storage.type.enum',
        'storage.type.interface',
        'storage.type.namespace',
        'keyword.control.import',
        'keyword.control.export',
        'keyword.control.from',
        'keyword.other.package',
        'keyword.other.import',
        'keyword.other.using',
        'keyword.operator.new',
        'keyword.operator.expression',
        'keyword.operator.logical',
        'keyword.operator.sizeof',
        'keyword.other.DML.sql',
        'keyword.other.DDL.sql'
      ],
      settings: { foreground: CODE_PALETTE.keywords }
    },
    {
      scope: [
        'keyword.operator',
        'punctuation.separator.key-value',
        'storage.type.function.arrow'
      ],
      settings: { foreground: CODE_PALETTE.operators }
    },
    {
      scope: [
        'storage.type',
        'storage.type.primitive',
        'storage.type.built-in',
        'support.type',
        'support.type.primitive',
        'support.type.builtin',
        'entity.name.type.primitive',
        'meta.type.annotation support.type'
      ],
      settings: { foreground: CODE_PALETTE.types }
    },
    {
      scope: [
        'entity.name.class',
        'entity.name.type.class',
        'entity.name.type',
        'entity.name.type.struct',
        'entity.name.type.interface',
        'entity.name.type.enum',
        'entity.name.namespace',
        'entity.other.inherited-class',
        'support.class',
        'support.type.sys-types'
      ],
      settings: { foreground: CODE_PALETTE.classes }
    },
    {
      scope: [
        'support.variable',
        'support.variable.dom',
        'support.class.console',
        'support.class.builtin',
        'variable.language',
        'variable.language.this',
        'variable.language.self',
        'variable.language.super',
        'support.type.object.module',
        'entity.name.tag.html',
        'entity.name.tag'
      ],
      settings: { foreground: CODE_PALETTE.standardObjects }
    },
    {
      scope: [
        'entity.name.function',
        'entity.name.function.member',
        'support.function',
        'support.function.builtin',
        'meta.function-call entity.name.function',
        'meta.function-call.generic',
        'variable.function'
      ],
      settings: { foreground: CODE_PALETTE.functions }
    },
    {
      scope: [
        'string',
        'string.quoted',
        'string.template',
        'string.regexp',
        'markup.inline.raw'
      ],
      settings: { foreground: CODE_PALETTE.strings }
    },
    {
      scope: ['constant.character.escape'],
      settings: { foreground: CODE_PALETTE.types }
    },
    {
      scope: [
        'constant.numeric',
        'constant.language',
        'constant.character',
        'constant.other',
        'variable.other.constant',
        'variable.other.enummember',
        'entity.other.attribute-name'
      ],
      settings: { foreground: CODE_PALETTE.numbers }
    },
    {
      scope: [
        'variable',
        'variable.other',
        'variable.parameter',
        'variable.other.property',
        'meta.definition.variable.name'
      ],
      settings: { foreground: CODE_PALETTE.variables }
    },
    {
      scope: [
        'punctuation',
        'punctuation.section',
        'punctuation.definition.parameters',
        'punctuation.definition.block',
        'punctuation.definition.tag',
        'punctuation.separator',
        'punctuation.terminator',
        'meta.brace',
        'meta.bracket'
      ],
      settings: { foreground: CODE_PALETTE.brackets }
    },
    {
      scope: ['support.type.property-name.css'],
      settings: { foreground: CODE_PALETTE.functions }
    },
    {
      scope: ['support.constant.property-value.css', 'support.constant.color.css'],
      settings: { foreground: CODE_PALETTE.constants }
    },
    {
      scope: ['support.type.property-name.json'],
      settings: { foreground: CODE_PALETTE.standardObjects }
    },
    {
      scope: ['markup.heading', 'entity.name.section.markdown'],
      settings: { foreground: CODE_PALETTE.classes }
    }
  ]
};
