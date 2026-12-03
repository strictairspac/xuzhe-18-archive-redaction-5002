/**
 * 付印分版引擎。
 *
 * 约定：
 * - 所有索引按 Unicode 码点；遮盖预览把每个命中码点换成等长实心条「■」，
 *   因此遮盖前后的码点序列等长，按「每行字数」折行得到的换行位置完全相同。
 * - 卷段严格按原卷顺序排列，不做重排。
 * - 一个卷段（含卷题行）的全部行在「每页行数」内容纳得下一页时，整段不拆；
 *   只有本身超过一页容量的卷段才允许按行切分。
 * - 已锁定页是固定页码、固定内容的锚点。重排只在相邻锁页之间（以及
 *   首锁之前、末锁之后）的页位空档中进行；空档放不下即整份重排失败。
 */

export type MaskSpan = { start: number; end: number; labels: string[] }

export type PrintSegment = {
  id: string
  order: number
  title: string
  volume: string
  /** 遮盖后的样文（与原文等码点长度） */
  text: string
  /** 段内码点坐标，0 起半开区间，与 masking.ts 的合并区间一致 */
  masks: MaskSpan[]
}

export type ImpositionParams = {
  charsPerLine: number
  linesPerPage: number
}

/** 行内遮盖位置：码点列，从 1 起计的闭区间（与交接坐标口径一致） */
export type LaidMask = { start: number; end: number; label: string }

export type PrintLineKind = 'head' | 'body'

export type PrintLine = {
  /** 同一排版参数下稳定的行标识 */
  id: string
  segmentId: string
  segmentOrder: number
  kind: PrintLineKind
  text: string
  /** 页内行号，从 1 起计；导出与页面渲染均以所在页的行序为准 */
  lineNo: number
  /** 该行在卷段正文中的码点区间（0 起半开）；卷题行为 -1 */
  rangeStart: number
  rangeEnd: number
  masks: LaidMask[]
}

export type PrintPage = {
  /** 1 起计的页码 */
  number: number
  locked: boolean
  /** 为保持锁页页码而保留的占位空页 */
  blank: boolean
  lines: PrintLine[]
  segmentIds: string[]
}

export type Imposition = {
  params: ImpositionParams
  segmentOrder: string[]
  pages: PrintPage[]
}

export type LayoutFailure = { ok: false; reason: string; stuckPage: number | null }
export type LayoutSuccess = { ok: true; layout: Imposition }
export type LayoutResult = LayoutSuccess | LayoutFailure

export const DEFAULT_PARAMS: ImpositionParams = { charsPerLine: 22, linesPerPage: 12 }
export const PARAM_LIMITS = {
  charsPerLine: { min: 4, max: 120 },
  linesPerPage: { min: 1, max: 200 },
} as const

export function validateParams(params: ImpositionParams): string {
  const { charsPerLine: cpl, linesPerPage: lpp } = params
  if (!Number.isInteger(cpl) || cpl < PARAM_LIMITS.charsPerLine.min || cpl > PARAM_LIMITS.charsPerLine.max) {
    return `每行字数需为 ${PARAM_LIMITS.charsPerLine.min}–${PARAM_LIMITS.charsPerLine.max} 之间的整数。`
  }
  if (!Number.isInteger(lpp) || lpp < PARAM_LIMITS.linesPerPage.min || lpp > PARAM_LIMITS.linesPerPage.max) {
    return `每页行数需为 ${PARAM_LIMITS.linesPerPage.min}–${PARAM_LIMITS.linesPerPage.max} 之间的整数。`
  }
  return ''
}

/** 把字符串按码点折成定长行，保留显式换行（含空行），并给出段内码点区间。 */
export function wrapCodepoints(text: string, charsPerLine: number): { text: string; start: number; end: number }[] {
  const chars = Array.from(text)
  const rows: { text: string; start: number; end: number }[] = []
  let paragraphStart = 0
  for (let i = 0; i <= chars.length; i += 1) {
    if (i < chars.length && chars[i] !== '\n') continue
    const paragraphEnd = i
    if (paragraphStart === paragraphEnd) {
      rows.push({ text: '', start: paragraphStart, end: paragraphEnd })
    } else {
      for (let p = paragraphStart; p < paragraphEnd; p += charsPerLine) {
        const end = Math.min(p + charsPerLine, paragraphEnd)
        rows.push({ text: chars.slice(p, end).join(''), start: p, end })
      }
    }
    paragraphStart = i + 1
  }
  return rows
}

/** 扫描遮盖实心条，恢复段内遮盖区间（用于缺少结构化区间的旧快照）。 */
export function deriveMaskSpans(text: string): MaskSpan[] {
  const chars = Array.from(text)
  const spans: MaskSpan[] = []
  let start = -1
  for (let i = 0; i <= chars.length; i += 1) {
    const barred = i < chars.length && chars[i] === '■'
    if (barred && start < 0) start = i
    if (!barred && start >= 0) {
      spans.push({ start, end: i, labels: ['遮盖'] })
      start = -1
    }
  }
  return spans
}

function mapLineMasks(segment: PrintSegment, lineStart: number, lineEnd: number): LaidMask[] {
  const mapped: LaidMask[] = []
  for (const mask of segment.masks) {
    const overlapStart = Math.max(mask.start, lineStart)
    const overlapEnd = Math.min(mask.end, lineEnd)
    if (overlapStart < overlapEnd) {
      mapped.push({
        start: overlapStart - lineStart + 1,
        end: overlapEnd - lineStart,
        label: mask.labels.length ? mask.labels.join('/') : '遮盖',
      })
    }
  }
  return mapped
}

/** 一个卷段展开为有序版面行：卷题行 + 正文折行。 */
export function buildSegmentLines(segment: PrintSegment, charsPerLine: number): PrintLine[] {
  const headText = [segment.volume, segment.title].filter(part => part.trim()).join(' · ')
  const headLines = wrapCodepoints(headText, charsPerLine).map((row, index) => ({
    id: `${segment.id}:h${index}`,
    segmentId: segment.id,
    segmentOrder: segment.order,
    kind: 'head' as const,
    text: row.text,
    lineNo: 0,
    rangeStart: -1,
    rangeEnd: -1,
    masks: [],
  }))
  const bodyLines = wrapCodepoints(segment.text, charsPerLine).map((row, index) => ({
    id: `${segment.id}:b${index}`,
    segmentId: segment.id,
    segmentOrder: segment.order,
    kind: 'body' as const,
    text: row.text,
    lineNo: 0,
    rangeStart: row.start,
    rangeEnd: row.end,
    masks: mapLineMasks(segment, row.start, row.end),
  }))
  return [...headLines, ...bodyLines]
}

export function buildStream(segments: PrintSegment[], charsPerLine: number): PrintLine[] {
  return segments.flatMap(segment => buildSegmentLines(segment, charsPerLine))
}

type PackUnit = { lines: PrintLine[]; atomic: boolean }

/**
 * 顺序装箱：atomic 单元（整段且不超过一页容量）不可拆；
 * 非原子单元（超长卷段或被锁页切断的段尾）按行填满页。
 */
function packUnits(units: PackUnit[], linesPerPage: number): PrintLine[][] {
  const pages: PrintLine[][] = []
  let current: PrintLine[] = []
  const closePage = () => {
    if (current.length) {
      pages.push(current)
      current = []
    }
  }
  for (const unit of units) {
    if (unit.atomic) {
      if (current.length + unit.lines.length > linesPerPage) closePage()
      current.push(...unit.lines)
      if (current.length >= linesPerPage) closePage()
    } else {
      let remaining = unit.lines
      while (remaining.length) {
        const room = linesPerPage - current.length
        if (room <= 0) {
          closePage()
          continue
        }
        const take = remaining.slice(0, room)
        current.push(...take)
        remaining = remaining.slice(take.length)
        if (current.length >= linesPerPage) closePage()
      }
    }
  }
  closePage()
  return pages
}

function makePage(number: number, lines: PrintLine[], locked = false, blank = false): PrintPage {
  const stamped = lines.map((line, index) => ({ ...line, lineNo: index + 1 }))
  return {
    number,
    locked,
    blank,
    lines: stamped,
    segmentIds: [...new Set(stamped.map(line => line.segmentId))],
  }
}

/** 无锁（或没有锁页）时的整份自由分版：原卷顺序 + 整段不拆。 */
export function buildFreeLayout(segments: PrintSegment[], params: ImpositionParams): Imposition {
  const error = validateParams(params)
  if (error) throw new Error(error)
  const stream = buildStream(segments, params.charsPerLine)
  const groups = groupStreamBySegment(stream)
  const units: PackUnit[] = groups.map(lines => ({
    lines,
    atomic: lines.length <= params.linesPerPage,
  }))
  const packed = packUnits(units, params.linesPerPage)
  return {
    params: { ...params },
    segmentOrder: segments.map(segment => segment.id),
    pages: packed.map((lines, index) => makePage(index + 1, lines)),
  }
}

function groupStreamBySegment(stream: PrintLine[]): PrintLine[][] {
  const groups: PrintLine[][] = []
  for (const line of stream) {
    const last = groups[groups.length - 1]
    if (last && last[0].segmentId === line.segmentId) last.push(line)
    else groups.push([line])
  }
  return groups
}

type Anchor = { pageNumber: number; start: number; end: number; frozen: PrintPage }
type Gap = {
  /** 页位闭区间 [slotFrom, slotTo]；slotTo 为 Infinity 表示末锁之后不限页数 */
  slotFrom: number
  slotTo: number
  slotCount: number | null
  /** 切片在新行流中的起始下标 */
  streamStart: number
  slice: PrintLine[]
  leftLock: number | null
  rightLock: number | null
}

const failure = (reason: string, stuckPage: number | null): LayoutFailure => ({ ok: false, reason, stuckPage })
const success = (layout: Imposition): LayoutSuccess => ({ ok: true, layout })

/**
 * 带锁重排。previous 是当前已提交（已在交接页面显示并持久化）的整份旧版。
 * 任何空档放不下或锁页无法对位都返回失败，调用方必须保留旧版。
 */
export function relayoutWithLocks(
  segments: PrintSegment[],
  params: ImpositionParams,
  previous: Imposition | undefined,
): LayoutResult {
  const invalid = validateParams(params)
  if (invalid) return failure(invalid, null)
  const lockedPages = previous?.pages.filter(page => page.locked).sort((a, b) => a.number - b.number) ?? []
  if (!lockedPages.length) return success(buildFreeLayout(segments, params))

  const { charsPerLine: cpl, linesPerPage: lpp } = params
  const stream = buildStream(segments, cpl)
  const indexById = new Map<string, number>()
  stream.forEach((line, index) => indexById.set(line.id, index))

  // 每个锁页对应新码点行流中的一段连续切片；锁页内容逐字冻结。
  const anchors: Anchor[] = []
  for (const lockedPage of lockedPages) {
    const indices: number[] = []
    for (const line of lockedPage.lines) {
      const streamIndex = indexById.get(line.id)
      const current = streamIndex === undefined ? undefined : stream[streamIndex]
      if (streamIndex === undefined || !current || current.text !== line.text) {
        return failure(
          `第 ${lockedPage.number} 页是已锁定的已印页，其换行与当前每行 ${cpl} 字的折行不一致（每行字数或卷段内容可能已变化）。`
          + `为保证锁页页码与内容不变，本次重排失败，整份旧版已保留。请保持每行字数不变、只调整每页行数，或先解锁该页后再分版。`,
          lockedPage.number,
        )
      }
      indices.push(streamIndex)
    }
    if (!indices.length) {
      return failure(`第 ${lockedPage.number} 页是没有内容的锁定页，无法作为版面锚点。请先解锁该页。`, lockedPage.number)
    }
    const start = Math.min(...indices)
    const end = Math.max(...indices) + 1
    if (end - start !== indices.length) {
      return failure(`第 ${lockedPage.number} 页的锁定行在当前版面中不连续，无法保持夹页顺序。`, lockedPage.number)
    }
    anchors.push({ pageNumber: lockedPage.number, start, end, frozen: lockedPage })
  }
  for (let i = 1; i < anchors.length; i += 1) {
    if (anchors[i].start < anchors[i - 1].end) {
      return failure(`第 ${anchors[i].pageNumber} 页与第 ${anchors[i - 1].pageNumber} 页的锁定内容发生重叠，重排终止。`, anchors[i].pageNumber)
    }
  }

  // 流索引上的空档与页码上的页位空档一一对应。
  const gaps: Gap[] = []
  gaps.push({
    slotFrom: 1,
    slotTo: anchors[0].pageNumber - 1,
    slotCount: anchors[0].pageNumber - 1,
    streamStart: 0,
    slice: stream.slice(0, anchors[0].start),
    leftLock: null,
    rightLock: anchors[0].pageNumber,
  })
  for (let i = 0; i < anchors.length - 1; i += 1) {
    const left = anchors[i]
    const right = anchors[i + 1]
    gaps.push({
      slotFrom: left.pageNumber + 1,
      slotTo: right.pageNumber - 1,
      slotCount: right.pageNumber - left.pageNumber - 1,
      streamStart: left.end,
      slice: stream.slice(left.end, right.start),
      leftLock: left.pageNumber,
      rightLock: right.pageNumber,
    })
  }
  const lastAnchor = anchors[anchors.length - 1]
  gaps.push({
    slotFrom: lastAnchor.pageNumber + 1,
    slotTo: Number.POSITIVE_INFINITY,
    slotCount: null,
    streamStart: lastAnchor.end,
    slice: stream.slice(lastAnchor.end),
    leftLock: lastAnchor.pageNumber,
    rightLock: null,
  })

  // 卷段在新流中的全局跨度，用于判断空档边缘的段是否被锁页切断。
  const segmentSpan = new Map<string, { start: number; end: number }>()
  stream.forEach((line, index) => {
    const span = segmentSpan.get(line.segmentId)
    if (span) span.end = index + 1
    else segmentSpan.set(line.segmentId, { start: index, end: index + 1 })
  })

  const candidate = new Map<number, PrintPage>()
  for (const anchor of anchors) {
    candidate.set(anchor.pageNumber, { ...anchor.frozen, locked: true, blank: false })
  }

  for (const gap of gaps) {
    const groups = groupStreamBySegment(gap.slice)
    let localIndex = 0
    const units: PackUnit[] = groups.map(lines => {
      const groupStart = localIndex
      localIndex += lines.length
      const globalStart = gap.streamStart + groupStart
      const globalEnd = globalStart + lines.length
      const span = segmentSpan.get(lines[0].segmentId)
      const fullyContained = !!span && span.start === globalStart && span.end === globalEnd
      return { lines, atomic: fullyContained && lines.length <= lpp }
    })
    const packed = packUnits(units, lpp)

    if (gap.slotCount !== null && packed.length > gap.slotCount) {
      const needed = packed.length
      const slots = gap.slotCount
      const where = gap.leftLock === null
        ? `第 1–${gap.rightLock! - 1} 页（第 ${gap.rightLock} 页已锁定）`
        : `第 ${gap.leftLock + 1}–${gap.rightLock! - 1} 页（第 ${gap.leftLock}、${gap.rightLock} 页均已锁定）`
      return failure(
        `夹在锁页之间的卷段在每页 ${lpp} 行下需要 ${needed} 页，但${where}只有 ${slots} 个页位，内容在第 ${gap.rightLock ?? gap.leftLock} 页处卡住，无法不漏不重地排入。`
        + `本次重排失败，整份旧版（页码与内容）已保留，请增大每页行数或解锁相关锁页后重试。`,
        gap.rightLock ?? gap.leftLock,
      )
    }

    const contentCount = packed.length
    packed.forEach((lines, index) => {
      candidate.set(gap.slotFrom + index, makePage(gap.slotFrom + index, lines))
    })
    // 页位多于实际需要时，用占位空页补齐到右侧锁页之前，保证锁页页码不变、页码连续。
    if (gap.slotCount !== null) {
      for (let number = gap.slotFrom + contentCount; number <= gap.slotTo; number += 1) {
        if (!candidate.has(number)) candidate.set(number, makeBlankPage(number))
      }
    }
  }

  const numbers = [...candidate.keys()].sort((a, b) => a - b)
  const total = numbers[numbers.length - 1] ?? 0
  for (let number = 1; number <= total; number += 1) {
    if (!candidate.has(number)) {
      return failure(`第 ${number} 页在锁页重排后缺失，重排终止，旧版已保留。`, number)
    }
  }
  const pages = numbers.map(number => candidate.get(number)!)
  return success({
    params: { ...params },
    segmentOrder: segments.map(segment => segment.id),
    pages,
  })
}

function makeBlankPage(number: number): PrintPage {
  return { number, locked: false, blank: true, lines: [], segmentIds: [] }
}

/** 统计一份版式中的内容完整性，供界面与自检使用：返回按序拼接的全部正文行文本。 */
export function flattenPageTexts(layout: Imposition): string[] {
  return layout.pages.flatMap(page => page.lines.map(line => line.text))
}
