import { boundedMarks, chartScale } from '../core/plot'
import type { Plot } from '../core/types'
import { numberLabel } from '../core/workspace'

export default function PlotPanel({ plot }: { plot: Plot }) {
  const scale = chartScale(plot)
  const start = scale(0) * 100
  return <figure className="plot" data-variant={plot.variant}>
    <figcaption>{plot.title}<span className="chart-unit">{plot.unit}</span></figcaption>
    {!plot.marks.length && <p>当前输入没有可绘制的数据。</p>}
    <ol className="plot-list">{boundedMarks(plot).map((mark, index) => {
      const position = scale(mark.value) * 100
      return <li className="plot-row" key={index}>
        <span title={[mark.label, mark.group].filter(Boolean).join(' · ')}>{mark.label}</span>
        <span className="track" aria-hidden="true"><span className="track-fill" style={{ left: Math.min(start, position) + '%', width: Math.abs(position - start) + '%' }} />
          {mark.limit !== undefined && <span className="track-limit" style={{ left: 'min(calc(100% - 2px), ' + (scale(mark.limit) * 100) + '%)' }} />}
        </span><output>{numberLabel(mark.value)}</output>
      </li>
    })}</ol>
    {plot.marks.length > 12 && <small>展示前 12 项，完整发现见下方和导出文件。</small>}
  </figure>
}
