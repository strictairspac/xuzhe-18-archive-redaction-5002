import type { Item, Parameters, Result } from '../core/types'
import { maskText, type Rule } from './masking'

export function evaluate(items: Item[], parameters: Parameters): Result {
  const included = items.filter(item => parameters.scope === '全部' || item.values.publication === parameters.scope)
  const rawKeywords = String(parameters.keywords ?? '').trim()
  const keywords = rawKeywords === '无' ? [] : [...new Set(rawKeywords.split(/[,，、]/u).map(word => word.trim()).filter(Boolean))]
  const rules: Rule[] = []
  if (parameters.contacts === '遮盖') {
    rules.push({label: '邮箱', pattern: /[A-Z0-9._%+-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,}/giu})
    rules.push({label: '联络号', pattern: /(?<!\d)(?:1\d{10}|\d{3,4}[ -]\d{3,4}[ -]\d{4})(?!\d)/gu})
  }
  if (parameters.references === '遮盖') rules.push({label: '登记码', pattern: /(?<![A-Z0-9])LM-\d{4}(?![A-Z0-9])/giu})
  const results = included.map(item => ({item, ...maskText(String(item.values.text ?? ''), rules, keywords)}))
  const total = results.reduce((sum, result) => sum + result.spans.length, 0)
  const characters = results.reduce((sum, result) => sum + result.masked, 0)
  const matched = results.filter(result => result.spans.length).length
  return {
    headline: results.length ? `遮盖 ${total} 处，覆盖 ${matched} 段` : '当前范围没有待复核卷段',
    summary: '区间坐标从 1 起算。复核标记与上下文后，再将遮盖后的预览交给编目。',
    metrics: [
      {label: '本轮预览范围', value: `${results.length} / ${items.length} 段`, detail: String(parameters.scope ?? '未指定')},
      {label: '已盖码点', value: String(characters), detail: '重叠区间的同一个字只计一次'},
      {label: '仍需通读段落', value: String(results.length - matched), detail: '当前规则在这些段里未匹配'},
    ],
    findings: results.map(({item, output, spans}) => ({
      id: item.id,
      title: item.name,
      volume: String(item.values.volume ?? ''),
      detail: output,
      spans,
      value: spans.length ? spans.map(hit => `${hit.start + 1}–${hit.end} ${hit.labels.join('/')}`).join(' · ') : '未匹配',
      tone: spans.length ? 'neutral' : 'good',
    })),
    plot: {title: '逐卷段遮盖长度', unit: '码点', variant: 'bars', marks: results.map(result => ({label: String(result.item.values.volume), value: result.masked, group: result.item.group}))},
  }
}
