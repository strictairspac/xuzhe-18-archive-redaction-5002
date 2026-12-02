type Hit = {start: number; end: number; labels: string[]}
export type Rule = {label: string; pattern: RegExp}

export function maskText(text: string, rules: Rule[], keywords: string[]) {
  const letters = [...text]
  const offsets = new Map<number, number>()
  let utf16 = 0
  for (const [index, letter] of letters.entries()) {
    offsets.set(utf16, index)
    utf16 += letter.length
  }
  offsets.set(utf16, letters.length)

  const hits: Hit[] = []
  const add = (start: number, size: number, label: string) => {
    const from = offsets.get(start)
    const end = offsets.get(start + size)
    if (from !== undefined && end !== undefined && end > from) hits.push({start: from, end, labels: [label]})
  }
  for (const rule of rules) {
    for (const match of text.matchAll(rule.pattern)) add(match.index ?? 0, match[0].length, rule.label)
  }
  for (const keyword of keywords) {
    let start = text.indexOf(keyword)
    while (start >= 0) {
      add(start, keyword.length, '追加词')
      start = text.indexOf(keyword, start + 1)
    }
  }

  const merged: Hit[] = []
  for (const hit of hits.sort((a, b) => a.start - b.start || b.end - a.end)) {
    const previous = merged[merged.length - 1]
    if (previous && hit.start < previous.end) {
      previous.end = Math.max(previous.end, hit.end)
      previous.labels = [...new Set([...previous.labels, ...hit.labels])]
    } else {
      merged.push(hit)
    }
  }
  let cursor = 0
  const parts: string[] = []
  for (const hit of merged) {
    parts.push(letters.slice(cursor, hit.start).join(''), '■'.repeat(hit.end - hit.start))
    cursor = hit.end
  }
  parts.push(letters.slice(cursor).join(''))
  return {output: parts.join(''), spans: merged, masked: merged.reduce((count, hit) => count + hit.end - hit.start, 0)}
}
