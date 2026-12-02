import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {key: 'contacts', label: '联络方式', type: 'select', options: ['遮盖', '略过']},
  {key: 'references', label: 'LM 登记码', type: 'select', options: ['遮盖', '略过']},
  {key: 'keywords', label: '追加遮盖词（用逗号或顿号分隔）', type: 'text'},
  {key: 'scope', label: '预览卷段范围', type: 'select', options: ['公开候选', '馆内校读', '全部']},
]

export const scenarios: Scenario[] = [
  {name: '常规公开卷', description: '遮盖邮箱、电话和 LM 登记编号，预览公开候选卷段。', values: {contacts: '遮盖', references: '遮盖', keywords: '无', scope: '公开候选'}},
  {name: '位置复核', description: '保留联络遮盖，再将沿街的两处旧地址加入遮盖。', values: {contacts: '遮盖', references: '遮盖', keywords: '榆桥路、桐梅公房', scope: '公开候选'}},
  {name: '馆内登记号核查', description: '只看馆内校读卷的登记码并保留登记上下文。', values: {contacts: '略过', references: '遮盖', keywords: '无', scope: '馆内校读'}},
]
