'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { compute, valid } = require('../practice-growth.js').PracticeGrowth
const start = new Date('2026-12-13T12:00:00').getTime()
const base = { skills: [{ id: 'body', name: '体能训练', hours: 17 }], entries: [] }
const record = {
  id: 'a',
  title: '支撑',
  skill: 'body',
  task: 't',
  at: start + 60000,
  seconds: 60,
  mode: 'timer',
  ranges: [[start, start + 60000]],
}
test('待确认环序不入账，日课确认后只计一次，删除恢复原基础值', () => {
  const before = JSON.stringify(base)
  assert.equal(compute(base, {}, { results: [record] }).totals.size, 0)
  const after = compute(base, { records: [record, record] }, { results: [record] })
  assert.equal(after.rows.length, 1)
  assert.equal(after.totals.get('body'), 60000)
  assert.equal(compute(base, { records: [] }, {}).totals.size, 0)
  assert.equal(JSON.stringify(base), before)
})
test('手写日志和计时求区间并集，暂停、重叠不重复扣时', () => {
  const state = {
    ...base,
    entries: [
      { date: '2026-12-13', start: 720, end: 720.2 },
      { date: '2026-12-13', start: 720.1, end: 720.6 },
    ],
  }
  const second = {
    ...record,
    id: 'b',
    task: undefined,
    at: start + 110000,
    ranges: [
      [start + 45000, start + 55000],
      [start + 60000, start + 110000],
    ],
  }
  const result = compute(state, { records: [record] }, { results: [second] })
  assert.equal(result.totals.get('body'), 74000)
  assert.equal(result.rows[0].credit, 24000)
  assert.equal(result.rows[1].credit, 50000)
})
test('纯次数、未绑定和非法内容都不会虚增技能投入', () => {
  const count = { ...record, id: 'other', mode: 'count', seconds: 0, ranges: undefined }
  const unknown = { ...record, id: 'gone', skill: 'missing' }
  const bad = { ...record, seconds: 80 }
  assert.equal(valid(bad), false)
  assert.equal(valid({ ...record, at: start + 80000 }), false)
  const result = compute(base, { records: [count, unknown, bad, null] }, {})
  assert.equal(result.rows.length, 2)
  assert.equal(result.totals.size, 0)
})
