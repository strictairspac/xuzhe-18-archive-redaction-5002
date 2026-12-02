import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {key: 'text', label: '档案样本文段', type: 'text'},
  {key: 'volume', label: '卷页号', type: 'text'},
  {key: 'publication', label: '预计出卷范围', type: 'select', options: ['公开候选', '馆内校读']},
]

export const seedRecords: Item[] = [
  {id: 'J01', name: '来件接洽便条', group: '募集联络卷', values: {text: '🗂 来件清点由值日编辑接洽，史料示例邮箱 receipt7@example.invalid，可发目录摘要。', volume: '甲卷 03', publication: '公开候选'}, note: '纸面上保留换行，预览时首个图形按一个位置核对。'},
  {id: 'J02', name: '联络回签栏', group: '募集联络卷', values: {text: '回签编号 LM-5821，演示电话 000-555-0138，晚间可交至桐梅公房传达台。', volume: '甲卷 04', publication: '公开候选'}, note: '电话为模拟值，折角另记旧代号。'},
  {id: 'J03', name: '旧录音请转交', group: '募集联络卷', values: {text: '榆桥路入口原本用来转交录音盒，协作邮箱 field.note@example.invalid 整理版可取。', volume: '甲卷 07', publication: '公开候选'}, note: '罐头盒照片授权与文段分开归档。'},
  {id: 'J04', name: '小菜棚口述摘要', group: '社区口述卷', values: {text: '雨季的木架会绑两层麻绳，旧棚号从榆桥路边开始数。', volume: '丙卷 11', publication: '公开候选'}, note: '复核口语中出现的地名。'},
  {id: 'J05', name: '小喇叭修补记录', group: '社区口述卷', values: {text: '先换花纹纸壳，再用一段白绳绕过音孔。', volume: '丙卷 12', publication: '公开候选'}, note: '这段保留给图册题注。'},
  {id: 'J06', name: '馆内重听预约样条', group: '馆内记录', values: {text: '馆藏练习登记 LM-1205，门卡在桐梅公房器材格，测试邮箱 internal@example.invalid。', volume: '内卷 01', publication: '馆内校读'}, note: '出馆预演中排除此段。'},
]
