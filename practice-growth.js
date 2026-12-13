/* External practice is a derived view. Baseline skill hours, the user's
   logbook, backup history and points are never rewritten by the bridge. */
;(function (root) {
  'use strict'
  const str = (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 120
  const asList = (a) => (Array.isArray(a) ? a : [])
  const minute = (d, v) => {
    const when = new Date(d + 'T00:00:00')
    when.setMilliseconds(Math.round(v * 60000))
    return when.getTime()
  }
  const yyyyMMdd = (n) => {
    const d = new Date(n)
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-')
  }
  function valid(log) {
    if (
      !log ||
      !str(log.id) ||
      !str(log.title) ||
      !Number.isInteger(log.at) ||
      log.at <= 0 ||
      log.at > 7258118400000
    )
      return false
    if (log.skill !== undefined && !str(log.skill)) return false
    if (!Number.isInteger(log.seconds) || log.seconds > 86400 || log.seconds < 0) return false
    if (log.mode === 'count') return log.seconds === 0 && !log.ranges
    if (log.mode === 'manual') return log.seconds > 0 && !log.ranges
    if (
      log.mode !== 'timer' ||
      !log.seconds ||
      !Array.isArray(log.ranges) ||
      !log.ranges.length ||
      log.ranges.length > 4096
    )
      return false
    let end = 0,
      ms = 0
    for (const span of log.ranges) {
      if (
        !Array.isArray(span) ||
        span.length !== 2 ||
        !span.every(Number.isInteger) ||
        span[0] < end ||
        span[1] <= span[0]
      )
        return false
      end = span[1]
      ms += span[1] - span[0]
    }
    return end === log.at && ms === log.seconds * 1000
  }
  // Union intervals from hand-written logs and any already credited timers.
  // Claim only the still-uncovered portion of a timer, in completion order.
  function claim(ranges, a, b) {
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0
    let lo = 0,
      hi = ranges.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (ranges[mid][1] < a) lo = mid + 1
      else hi = mid
    }
    let free = b - a,
      upper = lo,
      x = a,
      y = b
    while (upper < ranges.length && ranges[upper][0] <= b) {
      const [start, end] = ranges[upper++]
      free -= Math.max(0, Math.min(b, end) - Math.max(a, start))
      x = Math.min(x, start)
      y = Math.max(y, end)
    }
    ranges.splice(lo, upper - lo, [x, y])
    return free
  }
  function compute(state, daily, cycle) {
    const seen = new Set(),
      totals = new Map(),
      ranges = []
    const skills = new Map(state.skills.map((k) => [k.id, k.name]))
    const logs = []
    for (const r of asList(daily.records)) if (valid(r)) logs.push({ ...r, source: '日课' })
    for (const r of asList(cycle.results))
      if (valid(r) && !r.task && r.mode === 'timer') logs.push({ ...r, source: '环序' })
    if (logs.length)
      for (const e of state.entries)
        claim(ranges, minute(e.startDate || e.date, e.start), minute(e.endDate || e.date, e.end))
    const rows = []
    for (const r of logs.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))) {
      if (seen.has(r.id)) continue
      seen.add(r.id)
      const name = skills.get(r.skill)
      let credit = 0
      if (name && r.seconds) {
        credit = r.ranges ? r.ranges.reduce((ms, [a, b]) => ms + claim(ranges, a, b), 0) : r.seconds * 1000
        totals.set(r.skill, (totals.get(r.skill) || 0) + credit)
      }
      rows.push({
        source: r.source,
        title: r.title,
        at: r.at,
        day: yyyyMMdd(r.at),
        skill: name,
        seconds: r.seconds,
        credit,
      })
    }
    return { totals, rows }
  }
  const duration = (ms) => {
    if (ms > 0 && ms < 1000) return ms + ' 毫秒'
    const n = Math.round(ms / 1000)
    return [
      n >= 3600 ? Math.floor(n / 3600) + ' 小时' : '',
      n % 3600 >= 60 ? Math.floor((n % 3600) / 60) + ' 分' : '',
      n % 60 || !n ? (n % 60) + ' 秒' : '',
    ]
      .filter(Boolean)
      .join(' ')
  }
  function create(refresh, addSkill) {
    const port = root.PracticeLink.create('growth')
    const panel = document.getElementById('practiceRecords')
    const trigger = document.getElementById('practiceLinkButton')
    let result = { totals: new Map(), rows: [] },
      state
    function update(next) {
      state = next
      if (!port.active) {
        result = { totals: new Map(), rows: [] }
        panel.hidden = true
        return
      }
      const skills = next.skills
        .filter((s) => !next.hiddenSkills.includes(s.id))
        .map((s) => ({ id: s.id, name: s.name }))
      port.publish({ skills })
      result = compute(next, port.get('daily'), port.get('cycle'))
      const rows = result.rows.filter((r) => r.day === next.viewDate)
      panel.hidden = rows.length === 0
      panel.replaceChildren()
      if (!rows.length) return
      const title = document.createElement('h2')
      title.textContent = '联动练习 · ' + next.viewDate
      panel.appendChild(title)
      for (const r of rows.reverse()) {
        const item = document.createElement('div')
        item.className = 'practice-row'
        const name = document.createElement('span')
        name.textContent = new Date(r.at).toTimeString().slice(0, 5) + ' · ' + r.source + ' · ' + r.title
        const credit = document.createElement('strong')
        credit.textContent = r.skill
          ? r.skill + ' +' + duration(r.credit) + (r.credit < r.seconds * 1000 ? '（已去重）' : '')
          : '仅计次'
        item.append(name, credit)
        panel.appendChild(item)
      }
    }
    port.listen(() => {
      trigger.classList.toggle('practice-warning', !!port.error)
      if (state) {
        update(state)
        refresh()
      }
    })
    port.display((u) => {
      u.heading('技能与练习')
      u.note(
        '开启后分享可见技能的名称和编号。日课确认和环序独立练习会按有效时间累计到关联技能。日志、属性和点数不会被改写。',
      )
      const skills = state?.skills.filter((s) => !state.hiddenSkills.includes(s.id)) || []
      const name = u.input('新技能（初始时长为零）', skills.length ? '' : '体能训练', 24)
      u.button('新建联动技能', () => addSkill(name.value), 'main')
      for (const k of skills) u.note(k.name + ' · 联动投入 ' + duration(result.totals.get(k.id) || 0))
      u.note(
        '已同步 ' +
          result.rows.length +
          ' 条记录。结算页按日期显示明细。与手写日志重叠的计时只算一次。撤销请回到记录来源。',
      )
      u.note('联动时长通过共享记录计算，原始备份不包含这些时长。关闭后暂停展示，重新开启可恢复。')
    })
    trigger.hidden = false
    trigger.addEventListener('click', () => port.open())
    return {
      update,
      ms: (id) => result.totals.get(id) || 0,
      summary: (id) => duration(result.totals.get(id) || 0),
    }
  }
  root.PracticeGrowth = { create, compute, valid, duration }
})(typeof window === 'undefined' ? module.exports : window)
