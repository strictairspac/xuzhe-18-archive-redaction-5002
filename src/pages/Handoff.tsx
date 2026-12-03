import { useState } from 'react'
import { Link } from 'react-router-dom'
import { exportHandoff } from '../core/exports'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import ResultPanel from '../components/ResultPanel'
import SectionHead from '../components/SectionHead'
import PrintBoard from '../components/PrintBoard'

export default function Handoff() {
  const { runs, role, handoffs } = useWorkspace()
  const [selected, setSelected] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const run = runs.find(row => row.id === selected) ?? runs[0]
  const signed = handoffs.find(handoff => handoff.runId === run?.id)
  return <main>
    <SectionHead title={meta.modules[3]} hint="分批付印：在本页按原卷顺序排好卷段，依每行字数与每页行数分版，逐页锁定已印页；导出的页码、行号与遮盖位置以本页版面为准。" />
    <PrintBoard preferredRunId={run?.id} />
    {run ? <div className="work-grid handoff-grid">
      <div className="result-stack">
        <section className="panel"><h2>演算历史</h2><div className="run-list">{runs.map(row => <button key={row.id}
          className="run-choice" aria-pressed={run.id === row.id} onClick={() => { setSelected(row.id); setNote(''); setError('') }}>
          <strong>{row.scenario}</strong><small>{rowTime(row.at)} · {row.inputs.length} 条输入</small>
        </button>)}</div></section>
        <section className="panel">
          <div className="actions"><h2>交接凭证</h2><StatusPill tone={signed ? 'good' : 'neutral'}>{signed ? '已签发' : '待签发'}</StatusPill></div>
          {signed ? <p className="signed-note">{signed.note}<br /><small>{rowTime(signed.at)}</small></p> :
            <label className="field"><span>交接说明</span><textarea rows={3} disabled={role !== 'reviewer'} value={note} onChange={event => setNote(event.target.value)} /></label>}
          <div className="actions action-row">
            {!signed && <Button primary disabled={role !== 'reviewer'} onClick={() => setError(workspace.sign(run.id, note))}>{meta.handoff}</Button>}
            <Button onClick={() => exportHandoff(run, signed)} disabled={!signed || role === 'reader'}>导出凭证</Button>
          </div>
          {error && <p className="feedback" role="alert">{error}</p>}
          {!signed && role !== 'reviewer' && <p>请切换到复核员签发。</p>}
        </section>
      </div>
      <ResultPanel result={run.result} />
    </div> : <section className="empty handoff-empty">暂无演算结果。分版区已装载演示样卷；也可前往<Link className="app-link" to="/workbench"> {meta.modules[2]}</Link>生成自己的遮盖预览。</section>}
  </main>
}
