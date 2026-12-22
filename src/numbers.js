// View counts as shown on posts ("32.1M", "485K", "12").
export function parseCount(text) {
  const match = /^([\d.]+)([KMB]?)(.*)$/.exec(String(text).trim())
  if (!match) return { value: 0, decimals: 0, suffix: String(text), total: 0 }
  const [, digits, unit, rest] = match
  const value = Number(digits)
  const scale = { K: 1e3, M: 1e6, B: 1e9 }[unit] || 1
  return { value, decimals: (digits.split('.')[1] || '').length, suffix: unit + rest, total: value * scale }
}

// The text partway through a count-up: progress runs from 0 to 1.
export function countAt(text, progress) {
  const { value, decimals, suffix } = parseCount(text)
  if (progress >= 1) return String(text)
  const eased = 1 - Math.pow(1 - Math.max(0, progress), 3)
  return (value * eased).toFixed(decimals) + suffix
}
