/*
 * Practice Link v1. This browser-only module is vendored identically in all
 * three independent applications. Each app is the sole owner of one document.
 * No user profile, backup folder, raw app state or network connection is used.
 */
;(function (root) {
  'use strict'
  const labels = { daily: '日课', cycle: '环序', growth: '天道酬勤' }
  const protocol = 'practice-link.v1'
  const storagePrefix = document.querySelector('meta[name="practice-link-trial"]') ? 'trial.' : ''
  const prefix = storagePrefix + protocol + '.'
  const limit = 8 * 1024 * 1024
  const valid = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  const modeLabel = { browser: '本机浏览器', folder: '共享文件夹', off: '未开启' }
  const current = () => Date.now()
  const safely = (fn, fallback) => {
    try {
      return fn()
    } catch {
      return fallback
    }
  }
  const decode = (raw, role) => {
    if (!raw || raw.length > limit) return null
    const obj = safely(() => JSON.parse(raw), null)
    if (
      !valid(obj) ||
      obj.format !== protocol ||
      obj.source !== role ||
      !valid(obj.data) ||
      typeof obj.owner !== 'string' ||
      !Number.isFinite(obj.at)
    )
      return null
    return obj
  }
  const id = (role) => prefix + 'prefs.' + role
  const key = (role) => prefix + 'from.' + role
  const file = (role) => 'practice-link-' + role + '.json'
  const errorText = (e) =>
    e?.name === 'NotAllowedError'
      ? '需要重新授权联动文件夹。'
      : e?.message || '无法同步，请检查文件夹是否可写。'
  function storedHandle(role, operation, folder) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(storagePrefix + 'practice-link-handles-v1', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('folders')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        const tx = db.transaction('folders', operation === 'get' ? 'readonly' : 'readwrite')
        const store = tx.objectStore('folders')
        const req =
          operation === 'get'
            ? store.get(role)
            : operation === 'delete'
              ? store.delete(role)
              : store.put(folder, role)
        tx.oncomplete = () => {
          db.close()
          resolve(req.result)
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error || Error('文件夹授权无法保存。'))
        }
      }
    })
  }
  async function readDocument(folder, role) {
    let handle
    try {
      handle = await folder.getFileHandle(file(role))
    } catch (e) {
      if (e.name === 'NotFoundError') return null
      throw e
    }
    const source = await handle.getFile()
    if (source.size > limit) throw Error(file(role) + ' 超出联动文件大小限制。')
    const value = decode(await source.text(), role)
    if (!value) throw Error(file(role) + ' 不是有效联动文件，已保留原文件。')
    return value
  }
  async function writeDocument(folder, role, raw) {
    const handle = await folder.getFileHandle(file(role), { create: true })
    const writer = await handle.createWritable()
    try {
      await writer.write(raw)
      await writer.close()
    } catch (e) {
      await writer.abort().catch(() => {})
      throw e
    }
  }
  const localAvailable = () =>
    location.protocol === 'file:' || ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  function create(role) {
    if (!Object.hasOwn(labels, role)) throw Error('未知联动应用')
    const others = Object.keys(labels).filter((v) => v !== role)
    const prefs = safely(() => JSON.parse(localStorage.getItem(id(role)) || 'null'), null)
    const owner =
      typeof prefs?.owner === 'string'
        ? prefs.owner
        : (crypto.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2))
    let mode =
      prefs?.mode === 'folder' ? 'folder' : prefs?.mode === 'browser' && localAvailable() ? 'browser' : 'off'
    let dir = null,
      channel = null,
      interval = 0,
      renderView,
      view,
      body,
      info,
      lastSent,
      error = '',
      since = 0
    let ready = false,
      busy = false,
      again = false,
      epoch = 0,
      online = false
    const listeners = new Set()
    const peer = {}
    let outgoing
    const get = (source) => peer[source]?.data ?? {}
    const announce = () => {
      for (const fn of listeners) fn()
      if (view?.open) draw()
    }
    function problem(value) {
      if (error === value) return
      error = value
      announce()
    }
    function ingest(source, item) {
      const prev = peer[source]
      if (!prev && !item) return false
      if (
        prev &&
        item &&
        prev.at === item.at &&
        prev.owner === item.owner &&
        JSON.stringify(prev.data) === JSON.stringify(item.data)
      )
        return false
      if (item) peer[source] = item
      else delete peer[source]
      return true
    }
    function savePrefs() {
      localStorage.setItem(id(role), JSON.stringify({ owner, mode }))
    }
    function encode(data) {
      const value = JSON.stringify({ format: protocol, source: role, owner, at: current(), data })
      if (new Blob([value]).size > limit) throw Error('联动数据量超过 8 MB，请先整理记录。')
      return value
    }
    function foreign() {
      return Error('这个文件夹已由另一份' + labels[role] + '写入。请选择同一个来源，或使用新的空文件夹。')
    }
    async function run(force = false) {
      if (mode === 'off' || !ready) return
      if (busy) {
        again = true
        return
      }
      busy = true
      const rev = epoch
      try {
        let changed = false
        if (mode === 'browser') {
          for (const source of others)
            if (ingest(source, decode(localStorage.getItem(key(source)), source))) changed = true
        } else {
          if (!dir || (await dir.queryPermission({ mode: 'readwrite' })) !== 'granted')
            throw Error('请点击「重新授权」后恢复文件夹同步。')
          const docs = await Promise.all(others.map((name) => readDocument(dir, name)))
          if (rev !== epoch) return
          others.forEach((name, i) => {
            if (ingest(name, docs[i])) changed = true
          })
        }
        if (changed || !online) {
          online = true
          announce()
        }
        if (rev !== epoch) return
        if (outgoing !== undefined) {
          const serialized = JSON.stringify(outgoing)
          if (force || lastSent !== serialized) {
            if (mode === 'browser') {
              const old = decode(localStorage.getItem(key(role)), role)
              if (!old || JSON.stringify(old.data) !== serialized) {
                localStorage.setItem(key(role), encode(outgoing))
                channel?.postMessage({ source: role })
              }
            } else {
              const folder = dir
              const old = await readDocument(folder, role)
              if (rev !== epoch) return
              if (old && old.owner !== owner) throw foreign()
              if (!old || JSON.stringify(old.data) !== serialized)
                await writeDocument(folder, role, encode(JSON.parse(serialized)))
            }
            if (rev === epoch) lastSent = serialized
          }
        }
        if (rev === epoch) {
          since = current()
          problem('')
        }
      } catch (e) {
        if (rev === epoch) problem(errorText(e))
      } finally {
        busy = false
        if (again) {
          again = false
          void run()
        }
      }
    }
    function start() {
      clearInterval(interval)
      channel?.close()
      channel = null
      online = false
      error = ''
      lastSent = undefined
      for (const item of others) delete peer[item]
      if (mode === 'browser') {
        channel = safely(() => new BroadcastChannel(prefix), null)
        if (channel) channel.onmessage = () => void run()
      }
      ready = mode === 'browser' || (mode === 'folder' && !!dir)
      if (ready) {
        interval = setInterval(
          () => {
            if (!document.hidden) void run()
          },
          mode === 'browser' ? 5000 : 2500,
        )
        void run(true)
      }
      if (view?.open) draw()
      if (!ready) announce()
    }
    async function connect(next, pick = false) {
      let candidate
      if (next === 'folder') {
        candidate =
          pick || !dir ? await window.showDirectoryPicker({ id: 'practice-link', mode: 'readwrite' }) : dir
        if ((await candidate.requestPermission({ mode: 'readwrite' })) !== 'granted')
          throw Error('文件夹权限未开启。')
        const existing = await readDocument(candidate, role)
        if (existing && existing.owner !== owner) throw foreign()
        await storedHandle(role, 'set', candidate)
      }
      if (next === 'browser' && !localAvailable()) throw Error('本机模式请用本地文件或本地启动入口。')
      if (next === 'off' || (next === 'browser' && mode === 'folder'))
        await storedHandle(role, 'delete').catch(() => {})
      const old = mode
      mode = next
      try {
        savePrefs()
      } catch (e) {
        mode = old
        throw e
      }
      ++epoch
      dir = candidate ?? null
      start()
    }
    function publish(data) {
      if (!valid(data)) throw Error('联动需要对象数据。')
      outgoing = data
      if (ready && lastSent !== JSON.stringify(data)) void run()
    }
    const refresh = () => {
      if (!document.hidden) void run()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('storage', (e) => {
      if (e.key === id(role)) {
        const pref = safely(() => JSON.parse(e.newValue), null)
        if (pref?.mode !== mode || mode === 'folder') void restore()
      } else if (mode === 'browser' && others.some((name) => e.key === key(name))) void run()
    })
    async function restore() {
      const state = safely(() => JSON.parse(localStorage.getItem(id(role))), null)
      mode =
        state?.mode === 'browser' && localAvailable()
          ? 'browser'
          : state?.mode === 'folder'
            ? 'folder'
            : 'off'
      const rev = ++epoch
      if (mode === 'folder') {
        const candidate = await storedHandle(role, 'get').catch(() => null)
        if (rev !== epoch) return
        dir = candidate
      }
      start()
      if (mode === 'folder' && !dir) problem('请重新选择共享文件夹。')
    }

    function el(tag, parent, text = '', name = '') {
      const node = document.createElement(tag)
      if (name) node.className = name
      if (text) node.textContent = text
      if (parent) parent.appendChild(node)
      return node
    }
    function button(parent, title, onClick, style = '') {
      const node = el('button', parent, title, style)
      node.type = 'button'
      node.addEventListener('click', async () => {
        node.disabled = true
        try {
          await onClick()
        } catch (e) {
          if (e.name !== 'AbortError') {
            if (info) {
              info.textContent = errorText(e)
              info.hidden = false
              info.scrollIntoView({ block: 'nearest' })
            }
          }
        } finally {
          node.disabled = false
        }
      })
      return node
    }
    function controls(parent) {
      return {
        heading: (text) => el('h3', parent, text),
        note: (text) => el('p', parent, text),
        row: () => el('div', parent, '', 'row'),
        button: (text, fn, kind = '', where = parent) =>
          button(
            where,
            text,
            async () => {
              await fn()
              if (view?.open) draw()
            },
            kind,
          ),
        check: (text, checked = false) => {
          const l = el('label', parent, '', 'check'),
            field = el('input', l)
          field.type = 'checkbox'
          field.checked = checked
          el('span', l, text)
          return field
        },
        input: (text, value, max = 60) => {
          const field = el('input', el('label', parent, text))
          field.value = value
          field.maxLength = max
          return field
        },
        select: (text, options, value = '', empty = '不关联') => {
          const select = el('select', el('label', parent, text))
          select.add(new Option(empty, ''))
          for (const { id, name } of options) select.add(new Option(name, id))
          if (value && ![...select.options].some((o) => o.value === value))
            select.add(new Option('上次关联的项目暂不可用', value))
          select.value = value
          return select
        },
        close: () => view.close(),
      }
    }
    // A refresh may finish while the user is choosing a skill or naming a
    // routine. Keep only fields edited in the current open dialog.
    function inputs() {
      const counts = new Map(),
        fields = new Map()
      for (const control of body.querySelectorAll('label input,label select')) {
        const first = [...control.closest('label').childNodes].find(
          (n) => n.nodeType === 3 || n.tagName === 'SPAN',
        )
        const name = control.type + '-' + (first?.textContent || '')
        const index = counts.get(name) || 0
        counts.set(name, index + 1)
        fields.set(name + '-' + index, control)
      }
      return fields
    }
    function draw() {
      const before = view.open ? inputs() : new Map()
      const scroll = view.scrollTop
      body.replaceChildren()
      const u = controls(body)
      u.note(
        {
          daily: '仅共享已关联的任务、确认后的记录和处理结果。',
          cycle: '仅共享选中的编排和联动计时结果。',
          growth: '仅共享可见技能的名称和编号。',
        }[role] + '原始备份、音频、个人档案和笔记留在各自应用中。',
      )
      const modes = u.row()
      if (localAvailable())
        button(modes, '本机自动同步', () => connect('browser'), mode === 'browser' ? 'main' : '')
      if (window.showDirectoryPicker)
        button(
          modes,
          mode === 'folder' ? '更换文件夹' : '选择共享文件夹',
          () => connect('folder', true),
          mode === 'folder' ? 'main' : '',
        )
      if (mode !== 'off') button(modes, '停止联动', () => connect('off'))
      if (mode === 'off') {
        u.note(
          '同一浏览器请打开三个本地页面，各点一次「本机自动同步」。跨浏览器或本地文件无法互通时，请在三个应用中选择同一个专用文件夹。',
        )
        if (!window.showDirectoryPicker)
          u.note('当前浏览器不支持文件夹授权，可以在电脑版 Chrome 或 Edge 中打开。')
      } else {
        const line = el('div', body, '', 'state')
        el('b', line, modeLabel[mode] + (dir ? ' · ' + dir.name : ''))
        for (const name of others) el('span', line, labels[name] + (peer[name] ? ' 已连接' : ' 等待连接'))
        if (mode === 'folder' && error) button(body, '重新授权', () => connect('folder'))
        u.note('停止联动会保留最后一次共享的副本。再次开启时会同步当前记录。')
      }
      info = el('p', body, error, 'warning')
      info.setAttribute('role', 'alert')
      info.hidden = !error
      if (ready && renderView) renderView(u)
      if (ready)
        button(
          body,
          '刷新联动',
          async () => {
            await run(true)
            if (view.open) draw()
          },
          'refresh',
        )
      if (before.size)
        for (const [name, field] of inputs()) {
          const previous = before.get(name)
          if (previous?.dataset.edited !== 'yes') continue
          if (field.type === 'checkbox') field.checked = previous.checked
          else if (field.tagName !== 'SELECT' || [...field.options].some((o) => o.value === previous.value))
            field.value = previous.value
          field.dataset.edited = 'yes'
        }
      if (view.open) view.scrollTop = scroll
    }
    function open() {
      if (!view) {
        const host = el('div', document.body)
        const shadow = host.attachShadow({ mode: 'open' })
        const style = el('style', shadow)
        style.textContent = `
    :host{all:initial}
    *{box-sizing:border-box}
    dialog{--paper:#fff;--ink:#202637;--muted:#646c7a;--line:#e1e5ea;--soft:#f3f5f8;--accent:#b85335;--button:#fff;
      font:14px/1.55 'Microsoft YaHei',system-ui,sans-serif;color:var(--ink);background:var(--paper);color-scheme:light;
      width:min(490px,calc(100vw - 24px));max-height:90dvh;border:none;padding:0;border-radius:18px;overscroll-behavior:contain;
      box-shadow:0 18px 85px #14172642;overflow-wrap:anywhere;scrollbar-width:thin}
    dialog.cycle{--accent:#236d53;--soft:#f1f6f1;--ink:#192e27;--muted:#51695f;--line:#d6e3db;border-radius:12px}
    dialog.dark{--paper:#21232c;--ink:#f7f6f1;--soft:#2c2f39;--line:#414453;--muted:#bec0cc;--accent:#ffb28c;--button:#321c12;color-scheme:dark}
    dialog.growth{--paper:#0a1720;--ink:#cef0f8;--soft:#06121b;--line:#214658;--muted:#92afbe;--accent:#58d5ec;--button:#052837;
      border:1px solid var(--line);border-radius:8px;color-scheme:dark}
    dialog::backdrop{background:#03101c75;backdrop-filter:blur(3px)}
    header,.row,.state{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    header{position:sticky;z-index:1;top:0;background:var(--paper);justify-content:space-between;padding:15px 21px 11px;font-size:18px;font-weight:700;border-bottom:1px solid var(--line)}
    article{display:flex;flex-direction:column;gap:13px;padding:18px 21px 22px}
    h3,p{margin:0}h3{border-top:1px solid var(--line);font-size:16px;padding-top:13px}p{font-size:13px;color:var(--muted)}
    .row>*{flex:1 1 auto}.state{padding:10px 12px;background:var(--soft);border-radius:9px;font-size:12px;justify-content:space-between}
    .state b{color:var(--accent)}.state span{color:var(--muted)}
    label{font-size:13px;font-weight:600}
    select,input,button{font:inherit;color:inherit;accent-color:var(--accent);border-radius:9px;border:1px solid var(--line);max-width:100%;min-width:0;padding:9px 10px}
    select,input{display:block;background:var(--soft);width:100%;margin-top:5px;font-weight:500;font-size:15px}
    label.check{display:flex;align-items:center;gap:9px;cursor:pointer}
    input[type=checkbox]{width:17px;height:17px;margin:0;flex-shrink:0}
    button{background:var(--paper);cursor:pointer;font-size:13px;font-weight:600}
    button.main{background:var(--accent);border-color:var(--accent);color:var(--button)}
    button:hover{border-color:var(--accent)}
    button.close{padding:0 7px;font-size:24px;border:none;background:transparent;color:var(--muted)}
    button.refresh{border:none;color:var(--muted);font-weight:500}
    .warning{color:#b23834;font-weight:600}.dark .warning,.growth .warning{color:#ffad97}
    `
        view = el('dialog', shadow)
        view.setAttribute('aria-label', '应用联动')
        const head = el('header', view, '应用联动 · ' + labels[role])
        button(head, '×', () => view.close(), 'close').setAttribute('aria-label', '关闭联动')
        body = el('article', view)
        body.addEventListener('input', (e) => {
          e.target.dataset.edited = 'yes'
        })
        view.addEventListener('click', (e) => {
          if (e.target === view) view.close()
        })
      }
      view.className = role + (document.documentElement.dataset.theme === 'dark' ? ' dark' : '')
      draw()
      if (!view.open) {
        view.showModal()
        view.scrollTop = 0
      }
      void run()
    }
    const api = {
      get,
      open,
      publish,
      get mode() {
        return mode
      },
      get active() {
        return ready
      },
      get error() {
        return error
      },
      get lastSync() {
        return since
      },
      display(fn) {
        renderView = fn
        if (view?.open) draw()
      },
      listen(fn) {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
      redraw() {
        if (view?.open) draw()
      },
      refresh: () => run(true),
    }
    queueMicrotask(() => void restore())
    return api
  }
  root.PracticeLink = { create, storagePrefix }
})(window)
