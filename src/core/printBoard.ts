import { meta } from './workspace'
import type { Imposition, ImpositionParams } from '../domain/imposition'

/**
 * 付印交接版面的浏览器存储。
 * 保存的是「已提交的整份旧版」：参数、全部页码、每页行内容与锁页状态，
 * 因此重开页面后页码和内容原样保留。
 */
export type PrintBoardState = {
  sourceId: string
  sourceLabel: string
  params: ImpositionParams
  layout: Imposition
  savedAt: string
}

const key = meta.slug + ':print-board:v1'

function isParams(value: unknown): value is ImpositionParams {
  if (!value || typeof value !== 'object') return false
  const params = value as Record<string, unknown>
  return Number.isInteger(params.charsPerLine) && Number.isInteger(params.linesPerPage)
}

function isLayout(value: unknown): value is Imposition {
  if (!value || typeof value !== 'object') return false
  const layout = value as Record<string, unknown>
  return isParams(layout.params)
    && Array.isArray(layout.segmentOrder)
    && Array.isArray(layout.pages)
    && layout.pages.every((page: unknown) => {
      if (!page || typeof page !== 'object') return false
      const item = page as Record<string, unknown>
      return Number.isInteger(item.number) && Array.isArray(item.lines)
    })
}

export function readPrintBoard(): PrintBoardState | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null') as PrintBoardState | null
    if (!data || typeof data.sourceId !== 'string' || !isLayout(data.layout)) return undefined
    return data
  } catch {
    return undefined
  }
}

export function writePrintBoard(board: PrintBoardState): string {
  try {
    localStorage.setItem(key, JSON.stringify(board))
    return ''
  } catch {
    return '浏览器无法保存分版结果，请释放存储空间后重试，或先导出付印清单。'
  }
}

export function clearPrintBoard() {
  try {
    localStorage.removeItem(key)
  } catch {
    // 存储不可用时忽略，界面仍可在当前会话内使用。
  }
}

export const printBoardStorageKey = key
