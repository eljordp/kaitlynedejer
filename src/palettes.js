// Four preset color themes for the public page. No free color picker: every
// theme here passes the contrast checks in tests/look.test.js. The first one is
// the original look, and src/index.css :root must hold exactly its values.
export const palettes = {
  wine: {
    label: 'Wine & blush',
    paper: '#fffbf6', ink: '#352122', wine: '#76263b', red: '#b9354f', pink: '#f9e1e1', muted: '#725b57',
    line: '#ddccc4', focus: '#ad3859', select: '#f4c4ce', social: '#512c32', bandInk: '#6a3340',
    bandRule: '#bb8c90', tint: '#f7efe7', well: '#e9e0da', hover: '#963248', tape: '#f6c3c6',
    field: '#9f8982', shade: '#2d1015', rule: '#6b3225',
    // Two near-matches kept exactly as the site had them before themes.
    rowHover: '#fae6e5', bar: '#fffaf5',
  },
  matcha: {
    label: 'Strawberry matcha',
    paper: '#fbfaf3', ink: '#23301f', wine: '#355a32', red: '#b23a60', pink: '#e4ecd3', muted: '#5c6553',
    line: '#d3dbc6', focus: '#3f7a39', select: '#f6c9d6', social: '#2c4529', bandInk: '#2f4a2b',
    bandRule: '#98ab86', tint: '#f0f2e6', well: '#e1e5d6', hover: '#44703f', tape: '#f5c6d3',
    field: '#879379', shade: '#14200f', rule: '#355a32',
  },
  bay: {
    label: 'Bay blue',
    paper: '#fafbfc', ink: '#1c2633', wine: '#1f3f66', red: '#b4473a', pink: '#dde8f3', muted: '#53606e',
    line: '#cdd7e1', focus: '#2d5c94', select: '#c8dcf0', social: '#1d3352', bandInk: '#1f3a5c',
    bandRule: '#8ea4bc', tint: '#eef2f6', well: '#dfe5eb', hover: '#2c5585', tape: '#c6d9ee',
    field: '#808d9c', shade: '#0c1624', rule: '#1f3f66',
  },
  latte: {
    label: 'Iced latte',
    paper: '#fffaf3', ink: '#33251c', wine: '#5b3a29', red: '#a9542f', pink: '#f1e1cf', muted: '#6c5a4c',
    line: '#e1d2c1', focus: '#94512f', select: '#efd3b8', social: '#45301f', bandInk: '#553827',
    bandRule: '#b79a80', tint: '#f6ede2', well: '#e8ddd0', hover: '#74503b', tape: '#eed0b2',
    field: '#a08f80', shade: '#22150d', rule: '#5b3a29',
  },
}

export const defaultPalette = 'wine'

const names = {
  paper: 'paper', ink: 'ink', wine: 'wine', red: 'red', pink: 'pink', muted: 'muted', line: 'line',
  focus: 'focus', select: 'select', social: 'social', bandInk: 'band-ink', bandRule: 'band-rule',
  tint: 'tint', well: 'well', hover: 'hover', field: 'field',
}

// CSS custom properties for one theme, including the see-through variants.
export function paletteVars(id) {
  const p = palettes[id] || palettes[defaultPalette]
  const vars = Object.fromEntries(Object.entries(names).map(([key, name]) => ['--' + name, p[key]]))
  return {
    ...vars,
    '--tape': p.tape + 'cf', '--row-hover': (p.rowHover || p.pink) + '62', '--rule': p.rule + '24',
    '--glass': p.paper + 'eb', '--veil': p.paper + 'e0', '--shade': p.shade + 'a8', '--backdrop': p.shade + '74',
    '--glow': p.wine + '26',
  }
}

export function applyPalette(id, root = document.documentElement) {
  const theme = palettes[id] || palettes[defaultPalette]
  for (const [name, value] of Object.entries(paletteVars(id))) root.style.setProperty(name, value)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bar || theme.paper)
}
