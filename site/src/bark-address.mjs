// Parse only text. A sample push URL is never visited, and no shell syntax runs.
export function barkAddress(input) {
  const text = String(input ?? '').trim()
  if (!text || text.length > 512 || /[\r\n]/.test(text)) return ''
  const sample = /^curl +(?:-X +GET +)?(['"])(https:\/\/api\.day\.app\/[^'"\s]+)\1$/i.exec(text)
  const match = /^(?:https:\/\/api\.day\.app\/)?([a-zA-Z0-9_-]{8,200})(?:[/?#][^\s'"\\]*)?$/i.exec(sample?.[2] ?? text)
  return match ? 'https://api.day.app/' + match[1] : ''
}
