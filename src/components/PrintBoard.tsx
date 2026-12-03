import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Button } from '../library'
import { useWorkspace } from '../store'
import { buildPrintSources, DEMO_SOURCE_ID, type PrintSource } from '../domain/printSource'
import {
  DEFAULT_PARAMS,
  relayoutWithLocks,
  buildFreeLayout,
  validateParams,
  type Imposition,
  type ImpositionParams,
  type PrintLine,
  type PrintPage,
} from '../domain/imposition'
import { readPrintBoard, writePrintBoard, type PrintBoardState } from '../core/printBoard'
import { downloadPrintManifest } from '../core/printExport'

type DraftParams = { charsPerLine: string; linesPerPage: string }

function paramsFromDraft(draft: DraftParams): ImpositionParams | null {
  const cpl = Number(draft.charsPerLine)
  const lpp = Number(draft.linesPerPage)
  if (!draft.charsPerLine.trim() || !draft.linesPerPage.trim()) return null
  if (!Number.isInteger(cpl) || !Number.isInteger(lpp)) return null
  return { charsPerLine: cpl, linesPerPage: lpp }
}

/** 按行内遮盖坐标（码点列，1 起闭区间）把实心条包成标记，坐标与导出一致。 */
function MaskedLineText({ line }: { line: PrintLine }) {
  const chars = Array.from(line.text)
  if (!line.masks.length) return <>{line.text}</>
  const pieces: ReactNode[] = []
  let cursor = 0
  line.masks.forEach((mask, index) => {
    const start = mask.start - 1
    const end = mask.end
    if (start > cursor) pieces.push(<span key={`text-${index}`}>{chars.slice(cursor, start).join('')}</span>)
    pieces.push(
      <mark
        key={`mask-${index}`}
        className="mask-bar"
        data-testid="mask-mark"
        data-mask-start={mask.start}
        data-mask-end={mask.end}
        title={`遮盖位置：第 ${mask.start}–${mask.end} 列 · ${mask.label}`}
        aria-label={`遮盖区间，本行第 ${mask.start} 到 ${mask.end} 列，${mask.label}`}
      >{chars.slice(start, end).join('')}</mark>,
    )
    cursor = end
  })
  if (cursor < chars.length) pieces.push(<span key="text-tail">{chars.slice(cursor).join('')}</span>)
  return <>{pieces}</>
}

function PageSheet({ page, stuck, readonly, onToggleLock }: {
  page: PrintPage
  stuck: boolean
  readonly: boolean
  onToggleLock: (pageNumber: number) => void
}) {
  return (
    <article
      className={['print-page', page.locked ? 'is-locked' : '', page.blank ? 'is-blank' : '', stuck ? 'is-stuck' : ''].filter(Boolean).join(' ')}
      data-testid="print-page"
      data-page-number={page.number}
      data-locked={page.locked}
      data-blank={page.blank}
      data-stuck={stuck}
      aria-label={`第 ${page.number} 页${page.locked ? '，已锁定' : ''}`}
    >
      <header className="page-sheet-head">
        <span className="page-sheet-no">第 {page.number} 页</span>
        <span className="page-sheet-state">
          {page.locked && <span className="lock-badge">已锁定 · 已印</span>}
          {page.blank && <span className="blank-badge">锁页页码占位空页</span>}
          {stuck && <span className="stuck-badge">卡住的页</span>}
        </span>
        {!page.blank && (
          <button
            type="button"
            className={['lock-button', page.locked ? 'is-on' : ''].join(' ')}
            data-testid={`lock-page-${page.number}`}
            aria-pressed={page.locked}
            disabled={readonly}
            onClick={() => onToggleLock(page.number)}
          >{page.locked ? '解锁本页' : '锁定本页'}</button>
        )}
      </header>
      <div className="page-lines" data-testid="page-lines">
        {page.lines.map((line, index) => (
          <div
            key={`${line.id}-${index}`}
            className={['print-line', `kind-${line.kind}`].join(' ')}
            data-testid="print-line"
            data-line-no={index + 1}
            data-segment-id={line.segmentId}
            data-kind={line.kind}
          >
            <span className="line-gutter" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <span className="line-content"><MaskedLineText line={line} /></span>
          </div>
        ))}
        {page.blank && <p className="blank-note">本页不排卷段，仅用于保持两侧锁页的页码间隔。</p>}
      </div>
      <footer className="page-sheet-foot">
        <span>{page.blank ? '0 行' : `${page.lines.length} 行`}</span>
        <span>{page.locked ? '页码与内容已冻结，重开保留' : '未锁定'}</span>
      </footer>
    </article>
  )
}

export default function PrintBoard({ preferredRunId }: { preferredRunId?: string }) {
  const { runs, role } = useWorkspace()
  const readonly = role === 'reader'
  const sources = useMemo<PrintSource[]>(() => buildPrintSources(runs), [runs])

  const [stored] = useState<PrintBoardState | undefined>(() => readPrintBoard())
  const [sourceId, setSourceId] = useState<string>(() => {
    if (stored && sources.some(source => source.id === stored.sourceId)) return stored.sourceId
    return preferredRunId ? `run:${preferredRunId}` : (sources[0]?.id ?? DEMO_SOURCE_ID)
  })
  const source = sources.find(item => item.id === sourceId) ?? sources[0] ?? sources.at(-1)!

  const [draft, setDraft] = useState<DraftParams>(() => {
    const params = stored?.params ?? DEFAULT_PARAMS
    return { charsPerLine: String(params.charsPerLine), linesPerPage: String(params.linesPerPage) }
  })

  const [board, setBoard] = useState<PrintBoardState>(() => {
    if (stored && stored.sourceId === sourceId) return stored
    const params = stored?.params ?? DEFAULT_PARAMS
    const layout = buildFreeLayout(source.segments, params)
    return { sourceId: source.id, sourceLabel: source.label, params, layout, savedAt: new Date().toISOString() }
  })

  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [stuckPage, setStuckPage] = useState<number | null>(null)
  const manualSourceRef = useRef(false)
  const boardRef = useRef(board)
  boardRef.current = board
  const sourceRef = useRef(source)
  sourceRef.current = source
  const draftRef = useRef(draft)
  draftRef.current = draft

  // 交接页左侧演算历史切换时，版面批次跟随当前演算（用户手动选过批次后不覆盖）。
  useEffect(() => {
    if (manualSourceRef.current || !preferredRunId) return
    const target = `run:${preferredRunId}`
    setSourceId(current => (current === target ? current : target))
  }, [preferredRunId])

  // 来源变化：为该批次按当前参数生成整份新分版并落盘；首次挂载只把初始版落盘。
  const firstSourceRef = useRef(true)
  useEffect(() => {
    if (firstSourceRef.current) {
      firstSourceRef.current = false
      writePrintBoard(boardRef.current)
      return
    }
    const params = paramsFromDraft(draftRef.current) ?? DEFAULT_PARAMS
    const layout = buildFreeLayout(source.segments, params)
    const next: PrintBoardState = {
      sourceId: source.id,
      sourceLabel: source.label,
      params,
      layout,
      savedAt: new Date().toISOString(),
    }
    const storageError = writePrintBoard(next)
    if (storageError) {
      setError(storageError)
      return
    }
    setBoard(next)
    setDraft({ charsPerLine: String(params.charsPerLine), linesPerPage: String(params.linesPerPage) })
    setError('')
    setStuckPage(null)
    setNotice(`已按原卷顺序载入「${source.label}」并完成分版，共 ${layout.pages.length} 页。`)
  }, [source.id])

  function persist(next: PrintBoardState): boolean {
    const storageError = writePrintBoard(next)
    if (storageError) {
      setError(storageError)
      return false
    }
    setBoard(next)
    return true
  }

  function applyParams(params: ImpositionParams): boolean {
    const invalid = validateParams(params)
    if (invalid) {
      setError(invalid)
      setStuckPage(null)
      return false
    }
    const current = boardRef.current
    const activeSource = sourceRef.current
    const previous: Imposition | undefined = current.sourceId === activeSource.id ? current.layout : undefined
    const result = relayoutWithLocks(activeSource.segments, params, previous)
    if (!result.ok) {
      // 关键：失败时不替换 board，交接页面继续显示整份旧版。
      setError(result.reason)
      setStuckPage(result.stuckPage)
      return false
    }
    const next: PrintBoardState = {
      sourceId: activeSource.id,
      sourceLabel: activeSource.label,
      params,
      layout: result.layout,
      savedAt: new Date().toISOString(),
    }
    if (!persist(next)) return false
    setDraft({ charsPerLine: String(params.charsPerLine), linesPerPage: String(params.linesPerPage) })
    setError('')
    setStuckPage(null)
    const lockedCount = result.layout.pages.filter(page => page.locked).length
    setNotice(`重新分版完成：每行 ${params.charsPerLine} 字、每页 ${params.linesPerPage} 行，共 ${result.layout.pages.length} 页${lockedCount ? `，${lockedCount} 个锁页保持原位` : ''}。`)
    return true
  }

  function onParamChange(key: keyof DraftParams) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      const raw = event.target.value
      const nextDraft = { ...draftRef.current, [key]: raw }
      setDraft(nextDraft)
      const cpl = key === 'charsPerLine' ? Number(raw) : Number(nextDraft.charsPerLine)
      const lpp = key === 'linesPerPage' ? Number(raw) : Number(nextDraft.linesPerPage)
      if (raw.trim() !== '' && Number.isInteger(cpl) && Number.isInteger(lpp)) {
        applyParams({ charsPerLine: cpl, linesPerPage: lpp })
      }
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const params = paramsFromDraft(draft)
    if (!params) {
      setError('请填写有效的每行字数与每页行数（正整数）。')
      return
    }
    applyParams(params)
  }

  function switchSource(value: string) {
    manualSourceRef.current = true
    setSourceId(value)
  }

  function toggleLock(pageNumber: number) {
    const current = boardRef.current
    const target = current.layout.pages.find(page => page.number === pageNumber)
    if (!target || target.blank) return
    const locking = !target.locked
    const layout: Imposition = {
      ...current.layout,
      pages: current.layout.pages.map(page => page.number === pageNumber ? { ...page, locked: !page.locked } : page),
    }
    if (!persist({ ...current, layout, savedAt: new Date().toISOString() })) return
    setError('')
    setStuckPage(null)
    setNotice(locking
      ? `第 ${pageNumber} 页已逐页锁定为已印页：页码与内容已保存，重开页面仍保留。`
      : `第 ${pageNumber} 页已解除锁定，可在下次重新分版时参与排流。`)
  }

  function unlockAll() {
    const current = boardRef.current
    if (!current.layout.pages.some(page => page.locked)) return
    const layout: Imposition = {
      ...current.layout,
      pages: current.layout.pages.map(page => ({ ...page, locked: false })),
    }
    if (!persist({ ...current, layout, savedAt: new Date().toISOString() })) return
    setError('')
    setStuckPage(null)
    setNotice('已解除全部锁页，下次重新分版时所有卷段重新排流。')
  }

  function onExport() {
    try {
      const bytes = downloadPrintManifest(board, source.segments)
      setNotice(`已导出付印清单（${bytes} 字符）：页码、行号与遮盖位置均以当前交接页面的版面为准。`)
    } catch {
      setError('导出失败，请检查浏览器下载权限后重试。')
    }
  }

  const lockedCount = board.layout.pages.filter(page => page.locked).length
  const totalLines = board.layout.pages.reduce((sum, page) => sum + page.lines.length, 0)

  return <section className="panel print-board" data-testid="print-board" aria-labelledby="print-board-title">
    <div className="print-board-head">
      <div>
        <h2 id="print-board-title">分批付印 · 编目分版</h2>
        <p>先按原卷顺序排好卷段，再按每行字数与每页行数分版；遮盖为等长实心条，遮盖前后换行位置相同。整段放得下一页就不拆。</p>
      </div>
      <div className="print-head-actions">
        <Button onClick={unlockAll} disabled={readonly || lockedCount === 0} data-testid="unlock-all">全部解锁</Button>
        <Button primary onClick={onExport} disabled={readonly} data-testid="export-print-manifest">导出付印清单</Button>
      </div>
    </div>

    <form className="print-controls" noValidate onSubmit={onSubmit}>
      <label className="field print-source-field">
        <span>付印批次（卷段来源）</span>
        <select data-testid="print-source" value={source.id} disabled={readonly} onChange={event => switchSource(event.target.value)}>
          {sources.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="field print-param-field">
        <span>每行字数</span>
        <input
          type="number"
          inputMode="numeric"
          min={4}
          max={120}
          step={1}
          data-testid="chars-per-line"
          value={draft.charsPerLine}
          disabled={readonly}
          onChange={onParamChange('charsPerLine')}
          aria-label="每行字数"
        />
      </label>
      <label className="field print-param-field">
        <span>每页行数</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={200}
          step={1}
          data-testid="lines-per-page"
          value={draft.linesPerPage}
          disabled={readonly}
          onChange={onParamChange('linesPerPage')}
          aria-label="每页行数"
        />
      </label>
      <div className="print-apply-field">
        <Button primary type="submit" data-testid="apply-layout" disabled={readonly}>重新分版</Button>
      </div>
    </form>

    <ol className="segment-queue" data-testid="segment-order" aria-label="原卷顺序卷段">
      {source.segments.map(segment => <li key={segment.id} className="segment-chip" data-segment-id={segment.id}>
        <span className="segment-order-no" aria-hidden="true">{String(segment.order).padStart(2, '0')}</span>
        <span className="segment-chip-body">
          <strong>{segment.volume ? `${segment.volume} · ` : ''}{segment.title}</strong>
          <small>{Array.from(segment.text).length} 码点 · 遮盖 {segment.masks.length} 处</small>
        </span>
      </li>)}
    </ol>

    <div className="print-status" aria-live="polite">
      {error && <p className="feedback print-error" role="alert" data-testid="layout-error">{error}</p>}
      {notice && !error && <p className="print-notice" role="status" data-testid="layout-notice">{notice}</p>}
      {readonly && <p className="print-readonly-hint">访客身份仅可查看分版与锁页状态；切换到录入员或复核员后可锁定与导出。</p>}
    </div>

    <div className="pages-scroll">
      <div className="pages-grid" data-testid="pages">
        {board.layout.pages.map(page => <PageSheet
          key={page.number}
          page={page}
          stuck={stuckPage === page.number}
          readonly={readonly}
          onToggleLock={toggleLock}
        />)}
      </div>
    </div>

    <div className="print-board-foot">
      <span>共 {board.layout.pages.length} 页 · 版面行 {totalLines} 行 · 已锁 {lockedCount} 页</span>
      <span className="print-persist-hint">锁页、页码与内容保存在当前浏览器（{board.savedAt ? new Date(board.savedAt).toLocaleString('zh-CN', { hour12: false }) : '—'}），重开页面仍保留；导出坐标以本页为准。</span>
    </div>
  </section>
}
