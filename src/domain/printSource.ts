import { evaluate } from './analysis'
import { scenarios } from './controls'
import { seedRecords } from './records'
import { deriveMaskSpans, type PrintSegment } from './imposition'
import type { Snapshot } from '../core/types'

export const DEMO_SOURCE_ID = 'demo:location-review'

export type PrintSource = {
  id: string
  label: string
  kind: 'run' | 'demo'
  segments: PrintSegment[]
  run?: Snapshot
}

function toSegment(index: number, id: string, title: string, volume: string, text: string, spans: PrintSegment['masks']): PrintSegment {
  const masks = spans.length ? spans : deriveMaskSpans(text)
  return { id, order: index + 1, title, volume, text, masks }
}

/** 来自一次演算快照的卷段，顺序与快照 findings（即原卷记录顺序）一致。 */
export function segmentsFromRun(run: Snapshot): PrintSegment[] {
  return run.result.findings.map((finding, index) => toSegment(
    index,
    finding.id,
    finding.title,
    finding.volume ?? '',
    finding.detail,
    finding.spans ?? [],
  ))
}

/** 首次打开且尚无演算时的演示样卷：位置复核方案（7 处遮盖，覆盖 4 段）。 */
export function demoSegments(): PrintSegment[] {
  const result = evaluate(seedRecords, scenarios[1].values)
  return result.findings.map((finding, index) => toSegment(
    index,
    `demo-${finding.id}`,
    finding.title,
    finding.volume ?? '',
    finding.detail,
    finding.spans ?? [],
  ))
}

export function buildPrintSources(runs: Snapshot[]): PrintSource[] {
  const sources: PrintSource[] = runs.map(run => ({
    id: `run:${run.id}`,
    label: `${run.scenario} · ${run.result.findings.length} 段 · ${new Date(run.at).toLocaleString('zh-CN', { hour12: false })}`,
    kind: 'run',
    run,
    segments: segmentsFromRun(run),
  }))
  sources.push({
    id: DEMO_SOURCE_ID,
    label: '演示样卷 · 位置复核（遮盖 7 处，覆盖 4 段）',
    kind: 'demo',
    segments: demoSegments(),
  })
  return sources
}
