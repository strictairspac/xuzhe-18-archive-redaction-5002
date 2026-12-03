import type { PrintBoardState } from './printBoard'
import type { PrintSegment } from '../domain/imposition'
import { meta } from './workspace'

/**
 * 导出付印清单：页码、行号、遮盖位置全部取自交接页面当前已提交的版面，
 * 不重新折行、不重新计算，保证「导出以交接页面为准」。
 */
export function buildPrintManifest(board: PrintBoardState, segments: PrintSegment[]) {
  return {
    workspace: meta.title,
    kind: 'print-imposition-manifest',
    exportedAt: new Date().toISOString(),
    source: { id: board.sourceId, label: board.sourceLabel },
    params: { ...board.params },
    totalPages: board.layout.pages.length,
    lockedPages: board.layout.pages.filter(page => page.locked).map(page => page.number),
    segments: segments.map(segment => ({
      order: segment.order,
      id: segment.id,
      volume: segment.volume,
      title: segment.title,
      characters: Array.from(segment.text).length,
      maskCount: segment.masks.length,
    })),
    pages: board.layout.pages.map(page => ({
      page: page.number,
      locked: page.locked,
      blank: page.blank,
      lineCount: page.lines.length,
      lines: page.lines.map((line, index) => ({
        lineNo: index + 1,
        kind: line.kind,
        segmentId: line.segmentId,
        segmentOrder: line.segmentOrder,
        text: line.text,
        masks: line.masks.map(mask => ({ start: mask.start, end: mask.end, label: mask.label })),
      })),
    })),
  }
}

export function downloadPrintManifest(board: PrintBoardState, segments: PrintSegment[]): number {
  const text = JSON.stringify(buildPrintManifest(board, segments), null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: `${meta.slug}-print-pages-${board.sourceId.replace(/[^a-z0-9]+/gi, '-').slice(0, 48)}.json`,
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return text.length
}
