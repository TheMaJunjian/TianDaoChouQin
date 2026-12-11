'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { memoryDirectory } = require('./folder-fixture.js');

// Use a disposable browser profile: never read or change the user's site data.
const browserPath = [process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].find(candidate => candidate && fs.existsSync(candidate));
if (process.env.REQUIRE_BROWSER_TESTS === '1' && !browserPath) {
  throw new Error('Browser tests are required. Install Chrome/Edge/Chromium or set BROWSER_PATH.');
}
const root = path.resolve(__dirname, '..');
const storageKey = 'tiandao.state.v2';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function until(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if (await check()) { return; } } catch { /* navigation replaces the JS context */ }
    await pause(50);
  }
  throw new Error('Browser condition did not become true');
}

async function connect(url) {
  const socket = new WebSocket(url);
  await once(socket, 'open');
  let nextId = 0;
  const pending = new Map();
  const errors = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') { errors.push(message.params.exceptionDetails); }
    const request = pending.get(message.id);
    if (!request) { return; }
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) { request.reject(new Error(message.error.message)); }
    else { request.resolve(message.result); }
  });
  return { errors, close: () => socket.close(), send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 10000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  } };
}

function fixture(overrides = {}) {
  return Object.assign({ entries: [], host: { name: '测试宿主' },
    skills: [{ id: 'reading', name: '阅读', hours: 20 }, { id: 'coding', name: '编程', hours: 30 }],
    focus: '阅读', points: {}, quests: { side: [] }, notifications: [],
    notes: ['one', 'two', 'three'].map(id => ({ id, text: '备注 ' + id,
      date: '2026-11-06', createdAt: '2026-11-06T08:00:00.000Z' })) }, overrides);
}

test('browser persistence and refresh recovery', { skip: !browserPath, timeout: 90000 }, async t => {
  const server = http.createServer((request, response) => {
    const file = new URL(request.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (file === 'fixture') { response.end('<!doctype html><title>Fixture</title>'); return; }
    if (!['index.html', 'app.js', 'backup.js', 'folder-backup.js', 'backup-locations.js', 'storage.js', 'backup-status.js', 'history.js', 'dialogs.js', 'styles.css'].includes(file)) { response.writeHead(404).end(); return; }
    response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript; charset=utf-8' :
      file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8');
    response.end(fs.readFileSync(path.join(root, file)));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tiandao-persistence-'));
  const browser = spawn(browserPath, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let client;
  try {
    const endpoint = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Browser startup timed out')), 15000);
      browser.once('error', error => { clearTimeout(timer); reject(error); });
      browser.stderr.on('data', chunk => {
        const match = String(chunk).match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
    });
    client = await connect(endpoint);

    async function page(data = fixture(), sharedContext) {
      const { browserContextId } = sharedContext ? { browserContextId: sharedContext } : await client.send('Target.createBrowserContext');
      const { targetId } = await client.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
      const send = (method, params) => client.send(method, params, sessionId);
      await send('Page.enable');
      await send('Runtime.enable');
      async function run(fn, ...args) {
        const result = await send('Runtime.evaluate', { expression: '(' + fn.toString() + ')(' + args.map(arg => JSON.stringify(arg)).join(',') + ')', returnByValue: true, awaitPromise: true });
        if (result.exceptionDetails) { throw new Error(JSON.stringify(result.exceptionDetails)); }
        return result.result.value;
      }
      async function navigate(target) {
        await send('Page.navigate', { url: target });
        await until(() => run(expected => location.href === expected && document.readyState === 'complete', target));
      }
      if (!sharedContext) {
        await navigate(url + '/fixture');
        await run((key, value) => localStorage.setItem(key, JSON.stringify(value)), storageKey, data);
      }
      await navigate(url + '/');
      return { run, send,
        newTab: () => page(null, browserContextId),
        async key(key, modifiers = 0) {
          const windowsVirtualKeyCode = { Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38, Enter: 13 }[key];
          await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode, modifiers, text: key === 'Enter' ? '\r' : undefined });
          await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode, modifiers });
        },
        failWrites: (key = storageKey) => run(key => {
          const original = Storage.prototype.setItem;
          window.restoreStorageWrites = () => { Storage.prototype.setItem = original; };
          Storage.prototype.setItem = function (name, value) {
            if (name === key) { throw new DOMException('Test quota', 'QuotaExceededError'); }
            return original.call(this, name, value);
          };
        }, key),
        restoreWrites: () => run(() => window.restoreStorageWrites()),
        leave: () => navigate(url + '/fixture'),
        load: () => navigate(url + '/'),
        openLocalFile: () => navigate(pathToFileURL(path.join(root, 'index.html')).href),
        state: () => run(key => {
          const saved = JSON.parse(localStorage.getItem(key));
          const ui = JSON.parse(localStorage.getItem(key + '.ui'));
          if (ui && ui.dataRevision === saved.dataRevision) { Object.assign(saved, { ui: ui.ui, viewDate: ui.viewDate, entryCategory: ui.entryCategory }); }
          return saved;
        }, storageKey),
        click: selector => run(value => document.querySelector(value).click(), selector),
        set: (id, value, type = 'input') => run((id, value, type) => {
          const element = document.getElementById(id); element.value = value;
          element.dispatchEvent(new Event(type, { bubbles: true }));
        }, id, value, type),
        value: id => run(id => document.getElementById(id).value, id),
        visible: id => run(id => !document.getElementById(id).classList.contains('hidden'), id),
        submit: id => run(id => document.getElementById(id).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })), id),
        async reload() {
          const before = await run(() => performance.timeOrigin);
          await send('Page.reload', { ignoreCache: true });
          await until(() => run(before => performance.timeOrigin !== before && document.readyState === 'complete', before));
        },
        close: () => sharedContext ? client.send('Target.closeTarget', { targetId }) : client.send('Target.disposeBrowserContext', { browserContextId })
      };
    }

    await t.test('remembers the last chosen note skill across cancel, completion and reload', async () => {
      const p = await page();
      await p.click('[data-tab="timeline"]');
      await p.click('[data-note-complete="one"]');
      assert.equal(await p.value('noteCompleteSkill'), 'reading');
      await p.set('noteCompleteSkill', 'coding', 'change');
      await p.click('#noteCompleteCancel');
      await p.reload();
      await p.click('[data-note-complete="two"]');
      assert.equal(await p.value('noteCompleteSkill'), 'coding');
      await p.set('noteCompleteHours', '1.5');
      await p.submit('noteCompleteForm');
      await p.reload();
      await p.click('[data-note-complete="three"]');
      assert.equal(await p.value('noteCompleteSkill'), 'coding');
      assert.equal(await p.value('noteCompleteHours'), '');
      const saved = await p.state();
      assert.equal(saved.noteCompletions.length, 1);
      assert.equal(saved.noteCompletions[0].hours, 1.5);
      assert.equal(saved.noteCompletions[0].skillId, 'coding');
      await p.close();
    });

    await t.test('missing remembered skills fall back to focus, first skill, or empty safely', async () => {
      for (const [overrides, expected] of [
        [{}, 'reading'], [{ focus: '' }, 'coding'], [{ skills: [] }, '']
      ]) {
        const p = await page(fixture(Object.assign({ ui: { noteCompleteSkillId: 'deleted' } }, overrides)));
        await p.click('[data-note-complete="one"]');
        assert.equal(await p.value('noteCompleteSkill'), expected);
        await p.close();
      }
    });

    await t.test('note editing and completion drafts recover without committing or crediting', async () => {
      const p = await page();
      await p.click('[data-tab="timeline"]');
      await p.click('[data-note-edit="one"]');
      await p.set('noteEditInput', '尚未保存\n第二行');
      await p.reload();
      assert.equal(await p.visible('noteEditModal'), true);
      assert.equal(await p.value('noteEditInput'), '尚未保存\n第二行');
      assert.equal((await p.state()).notes[0].text, '备注 one');
      await p.submit('noteEditForm');
      await p.reload();
      assert.equal(await p.visible('noteEditModal'), false);
      assert.equal((await p.state()).notes.find(note => note.id === 'one').text, '尚未保存\n第二行');
      await p.click('[data-note-complete="one"]');
      await p.set('noteCompleteSkill', 'coding', 'change');
      await p.set('noteCompleteHours', '2.25');
      await p.reload();
      assert.equal(await p.visible('noteCompleteModal'), true);
      assert.equal(await p.value('noteCompleteHours'), '2.25');
      assert.equal((await p.state()).noteCompletions.length, 0);
      await p.click('#noteCompleteCancel');
      await p.reload();
      assert.equal(await p.visible('noteCompleteModal'), false);
      await p.close();
    });

    await t.test('deleted and already completed notes cannot be revived by stale drafts', async () => {
      const data = fixture();
      data.notes[0].deletedAt = '2026-11-06T09:00:00Z';
      data.noteCompletions = [{ id: 'two', skillId: 'coding', skillName: '编程', hours: 2, completedAt: '2026-11-06T09:00:00Z' }];
      data.ui = { noteEditDraft: { id: 'one', originalText: '备注 one', text: '旧草稿' },
        noteCompleteDraft: { id: 'two', skillId: 'reading', hours: '99' } };
      const p = await page(data);
      assert.equal(await p.visible('noteEditModal'), false);
      assert.equal(await p.visible('noteCompleteModal'), false);
      assert.equal((await p.state()).noteCompletions.length, 1);
      await p.close();
    });

    await t.test('completed and recycled notes retain their content and credited hours', async () => {
      const p = await page();
      await p.click('[data-tab="timeline"]');
      await p.click('[data-note-complete="one"]');
      await p.set('noteCompleteHours', '1.25');
      await p.submit('noteCompleteForm');
      await p.set('noteFilter', 'completed', 'change');
      await p.click('[data-note-del="one"]');
      await p.set('noteFilter', 'trash', 'change');
      await p.reload();
      assert.equal((await p.state()).noteCompletions[0].hours, 1.25);
      assert.equal(await p.run(() => document.getElementById('noteView').textContent.includes('备注 one')), true);
      await p.click('[data-note-restore="one"]');
      await p.reload();
      await p.set('noteFilter', 'completed', 'change');
      assert.equal(await p.run(() => document.querySelector('[data-note-complete="one"]').disabled), true);
      assert.equal((await p.state()).noteCompletions.length, 1);
      await p.close();
    });

    await t.test('backup recovery includes note drafts and the remembered completion skill', async () => {
      const p = await page();
      await p.click('[data-tab="timeline"]');
      await p.click('[data-note-complete="one"]');
      await p.set('noteCompleteSkill', 'coding', 'change');
      await p.set('noteCompleteHours', '0.75');
      await p.leave();
      await p.run(key => localStorage.setItem(key, '{invalid'), storageKey);
      await p.load();
      assert.equal(await p.visible('noteCompleteModal'), true);
      assert.equal(await p.value('noteCompleteSkill'), 'coding');
      assert.equal(await p.value('noteCompleteHours'), '0.75');
      assert.equal((await p.state()).notes.length, 3);
      assert.equal((await p.state()).noteCompletions.length, 0);
      await p.close();
    });

    await t.test('form drafts, note composition and collapses survive immediate refresh', async () => {
      const p = await page();
      await p.set('skillName', '书法');
      await p.set('skillMode', 'hours', 'change');
      await p.set('skillHours', '12.5');
      await p.click('#skillListToggle');
      await p.click('[data-tab="quest"]');
      await p.set('sideTitle', '每天练字');
      await p.set('sideDesc', '临帖\n练习');
      await p.set('sideRewardAttr', '-2');
      await p.set('sideRewardAchievement', '3');
      await p.click('[data-tab="entry"]');
      await p.set('activity', '未提交的备注');
      await p.set('level', 'WARN', 'change');
      await p.reload();
      for (const [id, value] of Object.entries({ skillName: '书法', skillMode: 'hours', skillHours: '12.5',
        sideTitle: '每天练字', sideDesc: '临帖\n练习', sideRewardAttr: '-2', sideRewardAchievement: '3', activity: '未提交的备注', level: 'WARN' })) {
        assert.equal(await p.value(id), value, id);
      }
      assert.equal(await p.visible('skillHoursWrap'), true);
      assert.equal((await p.state()).ui.skillListCollapsed, true);
      assert.equal((await p.state()).ui.activeTab, 'entry');
      await p.click('#noteSubmit');
      await p.submit('skillForm');
      await p.submit('sideQuestForm');
      await p.reload();
      assert.equal(await p.value('activity'), '');
      assert.equal(await p.value('skillName'), '');
      assert.equal(await p.value('sideTitle'), '');
      assert.equal((await p.state()).notes.length, 4);
      assert.equal((await p.state()).quests.side.length, 1);
      await p.close();
    });

    await t.test('refresh alone preserves the business revision, notification levels and untouched drafts', async () => {
      const p = await page(fixture({ entries: [{ id: 'log', date: '2026-11-06', start: 90, end: 100, category: '阅读', activity: '读书' }],
        notifications: [{ id: 'warning', level: 'WARN', text: '未获得权限', ts: 1, count: 1 }] }));
      const before = await p.state();
      await p.reload();
      const after = await p.state();
      assert.equal(after.dataRevision, before.dataRevision);
      assert.deepEqual(after.notifications, before.notifications);
      assert.equal(after.notifications[0].level, 'WARN');
      assert.deepEqual(after.ui.formDrafts, {});
      assert.equal(after.ui.entryDraft, null);
      await p.click('[data-tab="notice"]');
      await p.click('#clearNotices');
      await p.reload();
      assert.equal(await p.visible('confirmModal'), false);
      assert.deepEqual((await p.state()).notifications, before.notifications);
      await p.click('#clearNotices');
      await p.click('#confirmAccept');
      const cleared = await p.state();
      await p.reload();
      assert.equal((await p.state()).dataRevision, cleared.dataRevision);
      assert.deepEqual((await p.state()).notifications, []);
      await p.close();
    });

    await t.test('legacy IDs stabilize on first migration and an authorized debug tab reopens on refresh', async () => {
      const base = await page();
      const data = await base.state();
      await base.close();
      data.host.name = '马军健';
      delete data.notes[0].id;
      const p = await page(data);
      const id = (await p.state()).notes[0].id;
      assert.ok(id);
      await p.click('[data-tab="debug"]');
      await p.reload();
      assert.equal((await p.state()).notes[0].id, id);
      assert.equal(await p.run(() => document.querySelector('.tab-panel.active').dataset.tabPanel), 'debug');
      await p.close();
    });

    await t.test('raw attributes, focus and hidden items survive refresh and failed writes', async () => {
      const p = await page(fixture({ achievements: [{ id: 'medal', name: '练习', points: 1 }] }));
      const fields = { attrEdu: ' 筑基 ', attrTalent: '记忆', attrProperty: '100', attrStatus: '修行中', attrWeight: '68.' };
      for (const [id, value] of Object.entries(fields)) { await p.set(id, value); }
      await p.run(() => document.getElementById('attrWeight').focus());
      await p.reload();
      for (const [id, value] of Object.entries(fields)) { assert.equal(await p.value(id), value, id); }
      assert.equal((await p.state()).host.weight, '68');
      await p.set('attrWeight', '68.45', 'change');
      assert.equal(await p.value('attrWeight'), '68.5');
      await p.set('focusCategory', '编程', 'change');
      await p.click('[data-hide-skill="reading"]');
      await p.click('[data-achievement-detail="medal"]');
      await p.click('#detailAchievementToggle');
      await p.reload();
      assert.equal(await p.value('focusCategory'), '编程');
      assert.deepEqual((await p.state()).hiddenSkills, ['reading']);
      assert.deepEqual((await p.state()).hiddenAchievements, ['medal']);
      await p.failWrites();
      await p.click('[data-show-skill="reading"]');
      await p.set('attrTalent', '待重试');
      assert.equal((await p.state()).host.talent, '记忆');
      await p.restoreWrites();
      await p.reload();
      assert.equal(await p.value('attrTalent'), '待重试');
      assert.deepEqual((await p.state()).hiddenSkills, ['reading']);
      await p.set('attrTalent', '待重试', 'change');
      await p.click('[data-show-skill="reading"]');
      await p.click('[data-achievement-detail="medal"]');
      await p.click('#detailAchievementToggle');
      await p.reload();
      assert.deepEqual((await p.state()).hiddenSkills, []);
      assert.deepEqual((await p.state()).hiddenAchievements, []);
      assert.equal((await p.state()).host.talent, '待重试');
      await p.close();
    });

    await t.test('read-only details reopen and a pasted import resumes as an editable draft', async () => {
      const p = await page(fixture({ viewDate: '2026-11-06', entries: [{ id: 'log', date: '2026-11-06', start: 90, end: 100, category: '阅读', activity: '正在查看' }] }));
      for (const [selector, title] of [['#attrSkillSummary', /技能列表/], ['#attrAchSummary', /成就列表/]]) {
        await p.click(selector);
        await p.reload();
        assert.equal(await p.visible('detailModal'), true);
        assert.match(await p.run(() => document.getElementById('detailTitle').textContent), title);
        await p.click('#detailClose');
      }
      await p.click('[data-tab="timeline"]');
      for (const [selector, content] of [['#logTrash', /回收站/], ['.slot[data-entry-id="log"]', /正在查看/], ['.slot[data-blank-index]', /尚未复写/], ['[data-note-second]', /备注 one/]]) {
        await p.click(selector);
        await p.reload();
        assert.equal(await p.visible('detailModal'), true);
        assert.match(await p.run(() => document.getElementById('detailBody').textContent), content);
        await p.click('#detailClose');
      }
      await p.click('[data-tab="entry"]');
      await p.set('backupFormat', 'file', 'change');
      await p.click('#importBtn');
      await p.click('[name="backupImportMode"][value="replace"]');
      await p.set('importJsonInput', '{"待填写"');
      await p.reload();
      assert.equal(await p.value('importJsonInput'), '{"待填写"');
      assert.equal(await p.run(() => document.querySelector('[name="backupImportMode"]:checked').value), 'replace');
      const pasted = JSON.stringify(fixture({ notes: [] }));
      await p.set('importJsonInput', pasted);
      await p.click('#detailUploadImport');
      assert.equal(await p.run(() => document.getElementById('detailTitle').textContent), '检查导入数据');
      await p.reload();
      assert.equal(await p.value('importJsonInput'), pasted);
      assert.equal((await p.state()).notes.length, 3);
      await p.click('#detailClose');
      await p.reload();
      assert.equal(await p.visible('detailModal'), false);
      await p.close();
    });

    await t.test('name and task-progress drafts resume without submitting rewards', async () => {
      const p = await page(fixture({ quests: { side: [{ id: 'quest', title: '练习', desc: '', status: 'accepted', rewardAttr: 1, rewardAchievement: 2 }] } }));
      await p.click('#hostName');
      await p.set('nameInput', '待确认称号');
      await p.reload();
      assert.equal(await p.value('nameInput'), '待确认称号');
      assert.equal(await p.visible('nameModal'), true);
      assert.equal((await p.state()).host.name, '测试宿主');
      await p.click('#nameCancel');
      await p.click('[data-tab="quest"]');
      await p.click('[data-submit="quest"]');
      await p.run(() => { document.getElementById('taskProgress').value = '43'; document.getElementById('taskProgressCursor').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); });
      await p.reload();
      assert.equal(await p.visible('taskSubmitModal'), true);
      assert.equal(await p.value('taskProgress'), '44');
      assert.equal((await p.state()).points.attribute, 0);
      await p.click('#taskSubmitConfirm');
      await p.reload();
      assert.equal((await p.state()).quests.side[0].progress, 44);
      assert.equal(await p.visible('taskSubmitModal'), false);
      await p.close();
    });

    await t.test('one optional memory reminder uses the regular side quest lifecycle', async () => {
      const p = await page(fixture({ quests: { side: [
        { id: 'custom', title: '练字', status: 'open', rewardAttr: 3, rewardAchievement: 1 }
      ] } }));
      await p.click('[data-tab="quest"]');
      const id = 'system-memory-reminder';
      const accept = '#sideQuestList [data-accept="' + id + '"]';
      const toggle = '[data-quest-description="' + id + '"]';
      assert.equal(await p.run(selector => document.querySelectorAll(selector).length, accept), 1);
      assert.equal(await p.run(selector => document.querySelector(selector).closest('li').querySelector('.quest-title span').firstChild.textContent.trim(), accept), '记忆');
      assert.equal(await p.run(() => document.querySelector('#sideQuestList [data-quest-description="custom"]')), null);
      assert.equal(await p.run(selector => document.querySelector(selector).getAttribute('aria-expanded'), toggle), 'false');
      await p.click(toggle);
      const article = await p.run(selector => document.getElementById(document.querySelector(selector).getAttribute('aria-controls')).innerText, toggle);
      const paragraphs = article.split('\n\n');
      const starts = ['在随时可以搜索和问 AI 的时代', '一、保命与应急常识', '个人与亲友底牌', '核心急救动作', '基础避险原则',
        '二、思维骨架与高频工具', '心算与数量级直觉', '逻辑与认知偏差清单', '粗略的时空坐标系', '三、语言与审美底色',
        '母语的“高精度词库”', '外语的核心高频词', '四、个人生活与人际底线', '数字安全主钥匙', '核心圈层的关键信息',
        '自己的行为熔断机制', '记忆的本质'];
      assert.equal(paragraphs.length, starts.length);
      starts.forEach((prefix, index) => assert.ok(paragraphs[index].startsWith(prefix), prefix));
      assert.ok(article.endsWith('或者能帮你更快索引外部世界的核心模块。'));
      await p.reload();
      assert.equal(await p.run(selector => document.querySelector(selector).getAttribute('aria-expanded'), toggle), 'true');
      assert.deepEqual((await p.state()).quests.side.map(q => q.id), ['custom']);
      await p.click(accept);
      await p.reload();
      const accepted = await p.state();
      assert.deepEqual(accepted.quests.side.map(q => q.status), ['open', 'accepted']);
      assert.equal(accepted.quests.side[1].desc, article);
      assert.equal(accepted.achievements.length, 0);
      assert.equal(accepted.points.attribute, 0);
      assert.equal(await p.run(selector => document.querySelectorAll(selector).length, toggle), 1);

      await p.click('[data-hide-quest="custom"]');
      await p.click('[data-hide-quest="' + id + '"]');
      assert.equal(await p.run(() => document.querySelector('#sideQuestList .empty').textContent), '所有支线任务都已隐藏。');
      assert.equal(await p.run(selector => document.querySelector('#hiddenSideQuestList ' + selector).getAttribute('aria-expanded'), toggle), 'true');
      await p.click('#hiddenSideQuestList [data-submit="' + id + '"]');
      assert.equal(await p.run(() => document.querySelector('#taskSubmitBody .task-submit-description').textContent), article);
      await p.click('#taskSubmitConfirm');
      await p.reload();
      const completed = await p.state();
      assert.equal(completed.quests.side.find(q => q.id === id).completionCount, 1);
      assert.equal(completed.achievements.filter(a => a.questId === id).length, 1);
      assert.equal(completed.points.attribute, 1);
      assert.deepEqual(completed.notes, accepted.notes);
      assert.equal(await p.run(selector => document.querySelectorAll('#sideQuestList ' + selector).length, toggle), 0);

      const reset = '#hiddenSideQuestList [data-del-quest="' + id + '"]';
      assert.equal(await p.run(selector => document.querySelector(selector).textContent, reset), '重置任务');
      await p.click(reset);
      assert.match(await p.run(() => document.getElementById('confirmMessage').textContent), /重新领取/);
      await p.click('#confirmAccept');
      await p.reload();
      const afterReset = await p.state();
      assert.deepEqual(afterReset.quests.side.map(q => q.id), ['custom']);
      assert.deepEqual(afterReset.points, completed.points);
      assert.deepEqual(afterReset.achievements, completed.achievements);
      assert.equal(await p.run(selector => document.querySelectorAll(selector).length, accept), 1);
      assert.equal(await p.run(selector => document.querySelector(selector).getAttribute('aria-expanded'), toggle), 'false');
      await p.close();
    });

    await t.test('published and hidden side quests show rewards below their titles at desktop and mobile widths', async () => {
      const p = await page(fixture({ quests: { side: [
        { id: 'long-title', title: 'JavaScript'.repeat(9), status: 'done', hidden: true, completionCount: 2, rewardAttr: 3, rewardAchievement: 1 }
      ] } }));
      await p.click('[data-tab="quest"]');
      for (const width of [1280, 320]) {
        await p.send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: width === 320 });
        const rows = await p.run(() => Array.from(document.querySelectorAll('#tab-quest .quest-item'), item => {
          const title = item.querySelector('.quest-title').getBoundingClientRect();
          const reward = item.querySelector('.quest-reward').getBoundingClientRect();
          return title.height > 0 && reward.height > 0 && title.bottom <= reward.top && item.scrollWidth <= item.clientWidth;
        }));
        assert.deepEqual(rows, [true, true], 'both task cards stack their title and reward at width ' + width);
      }
      await p.close();
    });

    await t.test('side quest descriptions expand independently by keyboard and keep their state after refresh', async () => {
      const p = await page(fixture({ quests: { side: [
        { id: 'custom', title: '练字', desc: '第一行\n<临帖>', status: 'open', rewardAttr: 1, rewardAchievement: 1 }
      ] } }));
      await p.click('[data-tab="quest"]');
      const toggle = '[data-quest-description="custom"]';
      const read = () => p.run(selector => {
        const button = document.querySelector(selector);
        const body = document.getElementById(button.getAttribute('aria-controls'));
        return [button.textContent, button.getAttribute('aria-expanded'), body.getClientRects().length > 0];
      }, toggle);
      const isBetweenButtons = () => p.run(selector => {
        const button = document.querySelector(selector);
        const body = document.getElementById(button.getAttribute('aria-controls')).getBoundingClientRect();
        const remove = button.closest('.quest-item').querySelector('[data-del-quest]');
        return button.getBoundingClientRect().bottom <= body.top && body.bottom <= remove.getBoundingClientRect().top;
      }, toggle);
      assert.deepEqual(await read(), ['展开描述', 'false', false]);
      await p.run(selector => document.querySelector(selector).focus(), toggle);
      await p.key('Enter');
      assert.deepEqual(await read(), ['收起描述', 'true', true]);
      assert.ok(await isBetweenButtons(), 'description appears below its toggle and above delete');
      assert.deepEqual((await p.state()).ui.expandedQuestDescriptionIds, ['custom']);
      await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await p.reload();
      assert.deepEqual(await read(), ['收起描述', 'true', true]);
      assert.ok(await isBetweenButtons(), 'mobile layout keeps the same reading order');
      assert.equal(await p.run(() => document.querySelector('[data-quest-description="system-memory-reminder"]').getAttribute('aria-expanded')), 'false');
      await p.click(toggle);
      await p.reload();
      assert.deepEqual(await read(), ['展开描述', 'false', false]);
      await p.close();
    });

    await t.test('existing memory quests and their achievements adopt the article by system ID', async () => {
      const old = { id: 'system-memory-reminder', title: '一个人应该记忆的东西', desc: '旧版简介',
        status: 'accepted', progress: 45, hidden: true, completionCount: 2, rewardAttr: 1, rewardAchievement: 1 };
      const custom = { ...old, id: 'my-quest' };
      const earned = { id: 'earned', questId: old.id, name: old.title, desc: old.desc, points: 1 };
      const points = { attribute: 2, achievement: 2, contribution: 4 };
      const p = await page(fixture({ quests: { side: [old, custom] }, achievements: [earned], points }));
      const saved = await p.state();
      const desc = saved.quests.side[0].desc;
      assert.ok(desc.startsWith('在随时可以搜索和问 AI 的时代'));
      assert.ok(desc.endsWith('或者能帮你更快索引外部世界的核心模块。'));
      assert.deepEqual(saved.quests.side, [{ ...old, title: '记忆', desc }, custom]);
      assert.deepEqual(saved.achievements, [{ ...earned, name: '记忆', desc }]);
      assert.deepEqual(saved.points, points);
      await p.close();
    });

    await t.test('narrow tab bar hides its scrollbar and can still reach the last tab', async () => {
      const p = await page();
      await p.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: true });
      const nav = await p.run(() => {
        const bar = document.getElementById('tabbar');
        bar.scrollLeft = bar.scrollWidth;
        return { overflow: getComputedStyle(bar).overflowX, scrollbar: getComputedStyle(bar).scrollbarWidth,
          scrolled: bar.scrollLeft > 0, lastVisible: bar.querySelector('[data-tab="notice"]').getBoundingClientRect().right <= bar.getBoundingClientRect().right };
      });
      assert.deepEqual(nav, { overflow: 'auto', scrollbar: 'none', scrolled: true, lastVisible: true });
      await p.click('[data-tab="notice"]');
      assert.equal((await p.state()).ui.activeTab, 'notice');
      await p.close();
    });

    await t.test('mobile horizontal scrolling, regression positions and empty review dates survive immediate refresh', async () => {
      const date = '2026-11-06';
      const p = await page(fixture({ viewDate: date, noteCompletions: Array.from({ length: 40 }, (_, i) => ({
        id: 'r' + i, skillId: 'reading', skillName: '阅读', hours: -1, completedAt: date + 'T05:00:00Z'
      })) }));
      await p.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: true });
      await p.click('[data-tab="review"]');
      await p.set('reviewPeriod', 'month', 'change');
      await p.set('reviewAnchor', date, 'change');
      await until(() => p.run(() => document.getElementById('reviewChart').children.length === 30));
      const offsets = () => [document.getElementById('tabbar').scrollLeft, document.querySelector('.review-chart-scroll').scrollLeft];
      await p.run(() => {
        document.getElementById('tabbar').scrollLeft = 33;
        document.querySelector('.review-chart-scroll').scrollLeft = 150;
      });
      const before = await p.run(offsets);
      assert.ok(before.every(value => value > 0), JSON.stringify(before));
      await p.reload();
      assert.deepEqual(await p.run(offsets), before);
      await p.set('reviewAnchor', '', 'change');
      await p.reload();
      assert.equal(await p.value('reviewAnchor'), '');
      await p.click('[data-tab="timeline"]');
      await p.run(() => { document.getElementById('regressionView').scrollTop = 120; });
      await p.reload();
      assert.equal(await p.run(() => document.getElementById('regressionView').scrollTop), 120);
      await p.close();
    });

    await t.test('note filters retain separate scroll positions after refresh and tab changes', async () => {
      const data = fixture({ viewDate: '2026-11-06' });
      data.notes = Array.from({ length: 60 }, (_, index) => ({ id: 'scroll-' + index, text: '滚动备注 ' + index,
        date: '2026-11-06', createdAt: '2026-11-06T08:00:00Z', ...(index >= 30 ? { deletedAt: '2026-11-06T09:00:00Z' } : {}) }));
      const p = await page(data);
      await p.click('[data-tab="timeline"]');
      await p.run(() => { const view = document.getElementById('noteView'); view.scrollTop = 260; view.dispatchEvent(new Event('scroll')); });
      await p.set('noteFilter', 'trash', 'change');
      await p.run(() => { const view = document.getElementById('noteView'); view.scrollTop = 130; view.dispatchEvent(new Event('scroll')); });
      await p.reload();
      assert.equal(await p.value('noteFilter'), 'trash');
      assert.equal(await p.run(() => document.getElementById('noteView').scrollTop), 130);
      await p.set('noteFilter', 'pending', 'change');
      assert.equal(await p.run(() => document.getElementById('noteView').scrollTop), 260);
      await p.click('[data-tab="attr"]');
      await p.reload();
      await p.click('[data-tab="timeline"]');
      assert.equal(await p.run(() => document.getElementById('noteView').scrollTop), 260);
      await p.set('notePeriod', 'day', 'change');
      assert.equal(await p.run(() => document.getElementById('noteView').scrollTop), 0);
      await p.run(() => { const view = document.getElementById('noteView'); view.scrollTop = 80; view.dispatchEvent(new Event('scroll')); });
      await p.reload();
      assert.equal(await p.run(() => document.getElementById('noteView').scrollTop), 80);
      await p.set('notePeriod', 'all', 'change');
      assert.equal(await p.run(() => document.getElementById('noteView').scrollTop), 260);
      await p.close();
    });

    await t.test('note periods filter by original date and limit copying and bulk deletion to the visible notes', async () => {
      const note = (id, date) => ({ id, text: id, date, createdAt: date + 'T08:00:00Z' });
      const deletedAt = '2025-02-03T10:00:00Z';
      const p = await page(fixture({ viewDate: '2025-01-01', notes: [
        note('jan-6', '2025-01-06'), note('dec-29', '2024-12-29'), note('jan-1', '2025-01-01'),
        note('dec-30', '2024-12-30'), note('jan-5', '2025-01-05'), note('completed', '2024-12-31'),
        { ...note('trashed-inside', '2025-01-02'), deletedAt }, { ...note('trashed-outside', '2025-02-01'), deletedAt }
      ], noteCompletions: [{ id: 'completed', skillId: 'coding', skillName: '编程', hours: 2, completedAt: deletedAt }] }));
      const shown = () => p.run(() => Array.from(document.querySelectorAll('#noteView [data-note-del]'), button => button.dataset.noteDel));
      const label = id => p.run(id => document.getElementById(id).textContent, id);
      await p.click('[data-tab="timeline"]');
      assert.equal(await p.value('notePeriod'), 'all');
      assert.deepEqual(await shown(), ['dec-29', 'dec-30', 'jan-1', 'jan-5', 'jan-6']);
      await p.set('notePeriod', 'day', 'change');
      assert.deepEqual(await shown(), ['jan-1']);
      await p.click('#prevNotePeriod');
      assert.deepEqual(await shown(), []);
      await p.click('#nextNotePeriod');
      await p.click('#notePeriod + .custom-select-trigger');
      await p.click('#notePeriod-options [data-index="2"]');
      const week = ['dec-30', 'jan-1', 'jan-5'];
      assert.deepEqual(await shown(), week);
      assert.equal(await label('noteCountLabel'), '未完成 · 3 条');
      assert.equal(await label('noteRangeLabel'), '2024-12-30 至 2025-01-05');
      await p.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: true });
      assert.equal(await p.run(() => {
        const nav = document.getElementById('notePeriodNav');
        return nav.scrollWidth <= nav.clientWidth && nav.getBoundingClientRect().right <= 320;
      }), true);
      await p.click('#nextNotePeriod');
      assert.deepEqual(await shown(), ['jan-6']);
      await p.click('#prevNotePeriod');
      assert.equal(await p.value('viewDate'), '2024-12-30');
      await p.set('notePeriod', 'month', 'change');
      assert.deepEqual(await shown(), ['dec-29', 'dec-30']);
      await p.click('#nextNotePeriod');
      await p.reload();
      assert.equal(await p.value('notePeriod'), 'month');
      assert.equal(await label('noteRangeLabel'), '2025-01-01 至 2025-01-31');
      assert.deepEqual(await shown(), ['jan-1', 'jan-5', 'jan-6']);

      await p.set('notePeriod', 'week', 'change');
      await p.set('noteFilter', 'completed', 'change');
      assert.deepEqual(await shown(), ['completed']);
      await p.set('noteFilter', 'pending', 'change');
      await p.run(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async text => { window.copiedNotes = text; }
      } }));
      await p.click('#copyNotes');
      assert.deepEqual(await p.run(() => window.copiedNotes.split('\n').map(line => line.split('] ')[1])), week);
      await p.click('#clearNotes');
      assert.match(await label('confirmMessage'), /2024-12-30 至 2025-01-05/);
      await p.click('#confirmAccept');
      assert.deepEqual(await shown(), []);
      await p.set('noteFilter', 'trash', 'change');
      assert.deepEqual(await shown(), ['dec-30', 'jan-1', 'trashed-inside', 'jan-5']);
      await p.click('#clearNotes');
      await p.click('#confirmAccept');
      assert.deepEqual((await p.state()).notes.map(n => n.id).sort(), ['completed', 'dec-29', 'jan-6', 'trashed-outside']);
      assert.equal((await p.state()).noteCompletions[0].hours, 2);
      await p.set('viewDate', '2025-02-01', 'change');
      assert.deepEqual(await shown(), ['trashed-outside']);
      await p.close();
    });

    await t.test('editing an existing log preserves its identity after reload', async () => {
      const entry = { id: 'original', date: '2026-11-06', startDate: '2026-11-06', endDate: '2026-11-06',
        start: 480, end: 540, category: '阅读', activity: '原日志', level: 'INFO' };
      const p = await page(fixture({ entries: [entry], ui: { activeTab: 'entry', entryDraft: {
        startDate: entry.date, startTime: '08:00:00', endDate: entry.date, endTime: '09:00:00',
        category: '阅读', activity: '修改后的日志', level: 'INFO', startSecond: null, endSecond: null, editingEntryId: entry.id } } }));
      await p.reload();
      assert.equal((await p.state()).ui.entryDraft.startSecond, null);
      await p.submit('entryForm');
      assert.equal(await p.visible('confirmModal'), false);
      await p.reload();
      const saved = await p.state();
      assert.equal(saved.entries.length, 1);
      assert.equal(saved.entries[0].id, 'original');
      assert.equal(saved.entries[0].activity, '修改后的日志');
      assert.equal(saved.trashEntries.length, 1);
      await p.close();
    });

    await t.test('editing text, duration, time and skill recalculates hours without counting archived logs', async () => {
      const entry = { id: 'original', date: '2026-11-06', start: 480, end: 540, category: '阅读', activity: '原日志', level: 'INFO' };
      const p = await page(fixture({ entries: [entry], viewDate: entry.date }));
      for (const [index, change] of [
        { fields: {}, reading: '21.0', coding: '30.0' },
        { fields: { endTime: '10:00:00' }, reading: '22.0', coding: '30.0' },
        { fields: { startTime: '12:00:00', endTime: '13:00:00' }, reading: '21.0', coding: '30.0' },
        { fields: { category: '编程' }, reading: '20.0', coding: '31.0' }
      ].entries()) {
        await p.click('[data-tab="timeline"]');
        await p.click('[data-entry-id="original"]');
        await p.click('#detailFillBlank');
        await p.set('activity', '修改 ' + index);
        for (const [field, value] of Object.entries(change.fields)) { await p.set(field, value); }
        await p.reload();
        await p.submit('entryForm');
        await p.reload();
        assert.equal((await p.state()).entries.length, 1);
        for (const [name, expected] of [['阅读', change.reading], ['编程', change.coding]]) {
          assert.match(await p.run(name => Array.from(document.querySelectorAll('.skill-item'))
            .find(item => item.querySelector('.skill-name').textContent === name).textContent, name), new RegExp('累计 ' + expected + ' 小时'));
        }
      }
      await p.close();
    });

    await t.test('regression records negative hours once, lowers skill level, and survives refresh and repeated import', async () => {
      const entry = { id: 'practice', date: '2026-11-06', start: 480, end: 540, category: '阅读', activity: '阅读', level: 'INFO' };
      const p = await page(fixture({ entries: [entry], skills: [{ id: 'reading', name: '阅读', hours: 300 }] }));
      await p.click('[data-tab="entry"]');
      await p.set('category', '阅读', 'change');
      await p.set('activity', '修正多记的时间');
      const before = await p.state();
      assert.equal(await p.run(() => document.querySelectorAll('#entryActions button').length), 2);
      assert.equal(await p.run(() => document.querySelectorAll('#regressionForm > label').length), 2);
      assert.equal(await p.run(() => document.querySelectorAll('#regressionForm > button').length), 1);
      await p.set('regressionSkill', 'reading', 'change');
      await p.set('regressionHours', '2.5');
      await p.click('#regressionSubmit');
      await p.click('#regressionSubmit');
      await p.reload();
      const saved = await p.state();
      assert.deepEqual(saved.entries, before.entries);
      assert.equal(saved.noteCompletions.length, 1);
      assert.equal(saved.noteCompletions[0].hours, -2.5);
      assert.deepEqual(saved.notes, before.notes);
      assert.equal(saved.ui.regressionDraft, null);
      assert.equal(await p.value('regressionHours'), '');
      assert.equal(await p.value('activity'), '修正多记的时间');
      assert.match(await p.run(() => document.getElementById('skillList').textContent), /了解.*累计 298.5 小时/);
      assert.equal(await p.run(() => document.getElementById('focusPercent').textContent), '2.985%');
      await p.click('[data-tab="timeline"]');
      assert.match(await p.run(() => document.getElementById('regressionView').textContent), /阅读 · -2.5 小时/);
      assert.doesNotMatch(await p.run(() => document.getElementById('noteView').textContent), /退步|-2.5/);
      for (let index = 0; index < 2; index++) {
        await p.click('[data-tab="entry"]');
        await p.set('backupFormat', 'file', 'change');
        await p.click('#importBtn');
        await p.set('importJsonInput', JSON.stringify(saved));
        await p.click('#detailUploadImport');
        assert.equal(await p.run(() => document.getElementById('detailUploadImport').disabled), false);
        await p.click('#detailUploadImport');
        assert.equal(await p.visible('detailModal'), false);
        assert.equal((await p.state()).noteCompletions.length, 1);
      }
      assert.match(await p.run(() => document.getElementById('skillList').textContent), /累计 298.5 小时/);
      await p.close();
    });

    await t.test('regression drafts recover, invalid hours do not save, and failed saves can retry safely', async () => {
      const p = await page();
      await p.click('[data-tab="entry"]');
      await p.set('regressionSkill', 'reading', 'change');
      await p.set('regressionHours', '-1.25');
      const draftId = (await p.state()).ui.regressionDraft.id;
      await p.reload();
      assert.equal(await p.visible('noteCompleteModal'), false);
      assert.equal(await p.value('regressionHours'), '-1.25');
      assert.equal((await p.state()).ui.regressionDraft.id, draftId);
      for (const value of ['', '0', 'abc', 'Infinity', '-50000.1', '50000.1']) {
        await p.set('regressionHours', value);
        await p.submit('regressionForm');
        assert.equal((await p.state()).noteCompletions.length, 0);
      }
      await p.set('regressionHours', '21.25');
      const retryId = (await p.state()).ui.regressionDraft.id;
      await p.failWrites();
      await p.submit('regressionForm');
      assert.equal((await p.state()).notes.length, 3);
      assert.equal((await p.state()).noteCompletions.length, 0);
      assert.equal(await p.value('regressionHours'), '21.25');
      await p.restoreWrites();
      await p.submit('regressionForm');
      await p.reload();
      const saved = await p.state();
      assert.equal(saved.noteCompletions.length, 1);
      assert.equal(saved.noteCompletions[0].hours, -21.25);
      assert.equal(saved.noteCompletions[0].id, retryId);
      assert.equal(await p.run(() => document.getElementById('focusFill').style.width), '0%');
      assert.equal(await p.run(() => document.getElementById('focusPercent').textContent), '0.000%');
      assert.equal(await p.value('regressionHours'), '');
      await p.set('regressionHours', '-2');
      await p.set('regressionHours', '');
      await p.reload();
      assert.equal(await p.value('regressionHours'), '');
      assert.equal((await p.state()).noteCompletions.length, 1);
      await p.click('[data-tab="timeline"]');
      await p.set('noteFilter', 'pending', 'change');
      await p.click('[data-note-complete="one"]');
      assert.equal(await p.run(() => document.getElementById('noteCompleteTitle').textContent), '完成备注');
      await p.set('noteCompleteHours', '-1');
      await p.submit('noteCompleteForm');
      assert.equal((await p.state()).noteCompletions.length, 1, 'normal note completion still requires positive hours');
      await p.close();
    });

    await t.test('legacy regression notes and drafts appear only in the separate regression sections', async () => {
      const oldNote = { id: 'old-loss', date: '2026-11-06', createdAt: '2026-11-06T08:00:00Z', text: '旧版退步说明' };
      const oldLoss = { id: oldNote.id, skillId: 'reading', skillName: '阅读', hours: -2,
        completedAt: oldNote.createdAt, noteText: oldNote.text, noteDate: oldNote.date, noteCreatedAt: oldNote.createdAt };
      const p = await page(fixture({ notes: [oldNote], noteCompletions: [oldLoss], viewDate: oldNote.date,
        ui: { noteCompleteDraft: { id: 'legacy-draft', mode: 'regression', text: '旧草稿', skillId: 'coding', hours: '-0.5' } } }));
      assert.equal(await p.visible('noteCompleteModal'), false);
      assert.equal(await p.value('regressionHours'), '-0.5');
      assert.equal(await p.value('regressionSkill'), 'coding');
      await p.click('[data-tab="timeline"]');
      for (const filter of ['pending', 'completed', 'trash']) {
        await p.set('noteFilter', filter, 'change');
        assert.doesNotMatch(await p.run(() => document.getElementById('noteView').textContent), /旧版退步说明/);
      }
      assert.equal(await p.run(() => document.getElementById('regressionCountLabel').textContent), '1 条');
      assert.match(await p.run(() => document.getElementById('regressionView').textContent), /阅读 · -2 小时/);
      await p.click('[data-tab="review"]');
      await p.set('reviewKind', 'regression', 'change');
      assert.equal(await p.run(() => document.querySelectorAll('#reviewResults .review-result').length), 1);
      assert.equal(await p.run(() => document.querySelectorAll('#reviewResults [data-review-key]').length), 0);
      await p.reload();
      assert.equal(await p.value('reviewKind'), 'regression');
      await p.click('[data-tab="entry"]');
      await p.submit('regressionForm');
      assert.equal((await p.state()).noteCompletions.length, 2);
      assert.equal((await p.state()).noteCompletions[1].id, 'legacy-draft');
      await p.close();
    });

    await t.test('failed primary writes retain note input and backup-only failure retains saved notes', async () => {
      for (const failedKey of [storageKey, storageKey + '.backup']) {
        const p = await page();
        await p.click('[data-tab="entry"]');
        await p.set('activity', '存储失败验证');
        await p.run(key => {
          const original = Storage.prototype.setItem;
          Storage.prototype.setItem = function (name, value) {
            if (name === key) { throw new DOMException('Test quota', 'QuotaExceededError'); }
            return original.call(this, name, value);
          };
        }, failedKey);
        await p.click('#noteSubmit');
        assert.equal(await p.value('activity'), failedKey === storageKey ? '存储失败验证' : '');
        await p.reload();
        assert.equal((await p.state()).notes.length, failedKey === storageKey ? 3 : 4);
        await p.close();
      }
    });
    await t.test('failed log, skill and quest saves retain input and can be retried once', async () => {
      for (const item of [
        { form: 'entryForm', field: 'activity', text: '日志重试', key: 'entries', success: '已记录：', fields: { startDate: '2026-11-06', startTime: '08:00:00', endDate: '2026-11-06', endTime: '09:00:00' } },
        { form: 'skillForm', field: 'skillName', text: '技能重试', key: 'skills', success: '已录入技能', fields: {} },
        { form: 'sideQuestForm', field: 'sideTitle', text: '支线重试', key: 'quests', success: '已发布支线任务', fields: {} }
      ]) {
        const p = await page();
        await p.set(item.field, item.text);
        for (const [id, value] of Object.entries(item.fields)) { await p.set(id, value); }
        const before = await p.state();
        await p.failWrites();
        await p.submit(item.form);
        assert.equal(await p.value(item.field), item.text);
        assert.deepEqual((await p.state())[item.key], before[item.key]);
        assert.equal(await p.run(text => document.getElementById('noticeView').textContent.includes(text), item.success), false);
        await p.restoreWrites();
        await p.click('[data-tab="entry"]');
        assert.deepEqual((await p.state())[item.key], before[item.key], 'later saves cannot commit the failed operation');
        await p.submit(item.form);
        assert.equal(await p.value(item.field), '');
        const saved = await p.state();
        assert.equal(item.key === 'quests' ? saved.quests.side.length : saved[item.key].length, item.key === 'skills' ? 3 : 1);
        await p.close();
      }
    });

    await t.test('failed task completion keeps the dialog and credits rewards only on successful retry', async () => {
      for (const kind of ['main', 'side']) {
        const data = fixture({ quests: { mainAccepted: true, side: [{ id: 'retry', title: '重试任务', status: 'accepted', rewardAttr: 3, rewardAchievement: 2 }] } });
        const p = await page(data);
        await p.click('[data-tab="quest"]');
        await p.click(kind === 'main' ? '#questSubmit' : '[data-submit="retry"]');
        await p.failWrites();
        await p.click('#taskSubmitConfirm');
        assert.equal(await p.visible('taskSubmitModal'), true);
        assert.equal((await p.state()).points.attribute, 0);
        await p.restoreWrites();
        await p.click('#taskSubmitConfirm');
        assert.equal(await p.visible('taskSubmitModal'), false);
        await p.reload();
        const saved = await p.state();
        assert.equal(saved.points.attribute, kind === 'main' ? 5 : 3);
        assert.equal(saved.achievements.length, kind === 'main' ? 0 : 1);
        assert.equal(kind === 'main' ? saved.quests.mainCompleted : saved.quests.side[0].completionCount, 1);
        await p.close();
      }
    });

    await t.test('failed log edits preserve the original and archive it only after successful retry', async () => {
      const entry = { id: 'original', date: '2026-11-06', start: 480, end: 540, category: '阅读', activity: '原日志', level: 'INFO' };
      const p = await page(fixture({ entries: [entry], ui: { activeTab: 'entry', entryDraft: {
        startDate: entry.date, startTime: '08:00:00', endDate: entry.date, endTime: '09:00:00', category: '阅读', activity: '修改', level: 'INFO', editingEntryId: entry.id } } }));
      await p.failWrites();
      await p.submit('entryForm');
      assert.equal(await p.value('activity'), '修改');
      await p.restoreWrites();
      await p.click('[data-tab="entry"]');
      assert.equal((await p.state()).entries[0].activity, '原日志');
      assert.equal((await p.state()).trashEntries.length, 0);
      await p.submit('entryForm');
      const saved = await p.state();
      assert.equal(saved.entries.length, 1);
      assert.equal(saved.entries[0].id, 'original');
      assert.equal(saved.entries[0].activity, '修改');
      assert.equal(saved.trashEntries.length, 1);
      await p.close();
    });
    await t.test('dialogs trap keyboard focus, close on Escape, and restore the opener', async () => {
      const p = await page();
      await p.run(() => document.getElementById('hostName').focus());
      await p.click('#hostName');
      await p.run(() => document.getElementById('nameConfirm').focus());
      await p.key('Tab');
      assert.equal(await p.run(() => document.activeElement.id), 'nameInput');
      await p.key('Tab', 8);
      assert.equal(await p.run(() => document.activeElement.id), 'nameConfirm');
      assert.equal(await p.run(() => document.querySelector('main').inert), true);
      await p.key('Escape');
      assert.equal(await p.visible('nameModal'), false);
      assert.equal(await p.run(() => document.activeElement.id), 'hostName');
      assert.equal(await p.run(() => document.querySelector('main').inert), false);
      await p.close();
    });

    await t.test('nested confirmations return focus to the underlying note editor', async () => {
      const p = await page();
      await p.click('[data-tab="timeline"]');
      await p.click('[data-note-edit="one"]');
      await p.set('noteEditInput', '本页草稿');
      await p.run(key => {
        const saved = JSON.parse(localStorage.getItem(key));
        saved.notes.find(note => note.id === 'one').text = '其他页面修改';
        localStorage.setItem(key, JSON.stringify(saved));
      }, storageKey);
      await p.submit('noteEditForm');
      assert.equal(await p.visible('confirmModal'), true);
      await p.key('Escape');
      assert.equal(await p.visible('confirmModal'), false);
      assert.equal(await p.visible('noteEditModal'), true);
      assert.equal(await p.run(() => document.getElementById('noteEditModal').contains(document.activeElement)), true);
      assert.equal(await p.value('noteEditInput'), '本页草稿');
      await p.key('Escape');
      assert.equal(await p.visible('noteEditModal'), false);
      await p.close();
    });
    await t.test('typing with 3000 logs writes only small UI snapshots and survives reload', async t => {
      const data = fixture();
      data.entries = Array.from({ length: 3000 }, (_, index) => {
        const date = new Date(Date.UTC(2018, 0, index + 1)).toISOString().slice(0, 10);
        return { id: 'perf-' + index, date, start: 480, end: 540, category: '阅读', activity: '历史日志 ' + index, level: 'INFO' };
      });
      const p = await page(data);
      const result = await p.run(key => {
        const initial = localStorage.getItem(key);
        const original = Storage.prototype.setItem;
        const writes = [];
        Storage.prototype.setItem = function (name, value) { writes.push({ name, bytes: value.length * 2 }); return original.call(this, name, value); };
        const started = performance.now();
        for (let index = 1; index <= 100; index++) {
          const field = document.getElementById('activity');
          field.value = '草'.repeat(index);
          field.dispatchEvent(new Event('input', { bubbles: true }));
        }
        Storage.prototype.setItem = original;
        return { milliseconds: performance.now() - started, fullBytes: initial.length * 2,
          primaryWrites: writes.filter(write => write.name === key || write.name === key + '.backup').length,
          uiBytes: writes.reduce((sum, write) => sum + write.bytes, 0), unchanged: initial === localStorage.getItem(key) };
      }, storageKey);
      t.diagnostic(JSON.stringify(result));
      assert.equal(result.primaryWrites, 0);
      assert.equal(result.unchanged, true);
      assert.ok(result.uiBytes < result.fullBytes * 10, '100 edits must not rewrite the history 100 times');
      await p.reload();
      assert.equal(await p.value('activity'), '草'.repeat(100));
      assert.equal((await p.state()).entries.length, 3000);
      await p.close();
    });

    await t.test('reset does not resurrect drafts from an older data revision', async () => {
      const p = await page();
      await p.set('activity', '旧草稿');
      const oldUi = await p.run(key => localStorage.getItem(key + '.ui'), storageKey);
      await p.click('[data-tab="entry"]');
      await p.click('#resetAll');
      await p.click('#confirmAccept');
      await p.leave();
      await p.run((key, oldUi) => { localStorage.setItem(key + '.ui', oldUi); localStorage.setItem(key + '.ui.backup', oldUi); }, storageKey, oldUi);
      await p.load();
      assert.equal(await p.value('activity'), '');
      assert.equal((await p.state()).notes.length, 0);
      await p.close();
    });
    async function folderSetup(p) {
      await p.run(source => {
        window.makeTestDirectory = (0, eval)('(' + source + ')');
        window.folderRoot = window.makeTestDirectory('备份测试');
        window.showDirectoryPicker = async () => window.folderRoot;
      }, memoryDirectory.toString());
    }

    await t.test('a stalled manifest lookup can preview and commit using the root listing and reports each read stage', async () => {
      const p = await page();
      await folderSetup(p);
      await p.click('[data-tab="entry"]');
      await p.click('#exportData');
      await until(async () => !await p.visible('detailModal'));
      await p.set('activity', '清单读取恢复后写入的备注');
      await p.click('#noteSubmit');
      const before = await p.run(() => {
        const directory = window.folderRoot.children.get('天道酬勤');
        const list = directory.entries.bind(directory);
        directory.entries = async function* () {
          for (let i = 0; i < 70; i++) { yield ['other-' + i, { kind: 'file' }]; }
          yield* list();
        };
        const originalLookup = directory.getFileHandle.bind(directory);
        directory.getFileHandle = (name, options) => name === '备份清单.json' && !options?.create ?
          new Promise(() => {}) : originalLookup(name, options);
        const timer = window.setTimeout;
        window.setTimeout = (fn, delay, ...args) => timer(fn, delay === 1500 ? 30 : delay, ...args);
        const manifest = directory.children.get('备份清单.json');
        const getFile = manifest.getFile.bind(manifest);
        manifest.getFile = () => new Promise(resolve => {
          manifest.getFile = getFile;
          window.openManifest = async () => {
            const file = await getFile();
            resolve({ size: file.size, text: () => new Promise(read => { window.readManifestText = () => read(file.text()); }) });
          };
        });
        return directory.control.writes;
      });
      await p.click('#updateFolder');
      await until(() => p.run(() => !!window.openManifest));
      assert.match(await p.run(() => document.getElementById('folderOperationStatus').textContent), /已找到备份清单，正在打开文件/);
      await p.run(() => window.openManifest());
      await until(() => p.run(() => !!window.readManifestText));
      assert.match(await p.run(() => document.getElementById('folderOperationStatus').textContent), /读取备份清单正文（\d+ 字节）/);
      await p.run(() => window.readManifestText());
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      assert.equal(await p.run(() => window.folderRoot.control.writes), before);
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      const inBackup = await p.run(async () => {
        const snapshot = await TianDaoFolder.readDirectory(window.folderRoot.children.get('天道酬勤'));
        return snapshot.records.some(record => record.document?.data.notes?.some(note => note.text === '清单读取恢复后写入的备注'));
      });
      assert.equal(inBackup, true);
      await p.close();
    });

    await t.test('a recorded folder address survives reload and is tied to directory identity across same-name selections', async () => {
      const p = await page();
      await p.click('[data-tab="entry"]');
      await p.run(async data => {
        const parent = await navigator.storage.getDirectory();
        for (const name of ['A', 'B']) {
          const sub = await parent.getDirectoryHandle(name, { create: true });
          const target = await sub.getDirectoryHandle('天道酬勤', { create: true });
          await TianDaoFolder.writeDirectory(target, data, 'first');
          window[name] = target;
        }
        window.showDirectoryPicker = async () => window.A;
      }, await p.state());
      await p.click('#changeImportFolderPath');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      await p.click('#detailClose');
      await p.click('#viewImportFolderPath');
      assert.equal(await p.value('savedFolderAddress'), '');
      const address = 'D:\\A\\天道酬勤';
      await p.set('savedFolderAddress', address);
      await until(() => p.run(() => document.getElementById('folderAddressStatus').textContent.includes('已记录')));
      await p.click('#detailClose');
      await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      assert.ok((await p.run(() => document.getElementById('detailBody').textContent)).includes(address));
      await p.click('#detailClose');
      await p.click('#viewFolderPath');
      await p.run(() => {
        window.picked = window.B;
        window.showDirectoryPicker = async options => {
          window.startedAtLast = await options.startIn.isSameEntry(window.A) && options.mode === 'read';
          return window.picked;
        };
      });
      await p.click('#locateSavedFolder');
      await until(() => p.run(() => document.getElementById('folderIdentityStatus').textContent.includes('不同')));
      assert.equal(await p.run(() => window.startedAtLast && document.getElementById('savedFolderAddress').disabled), true);
      assert.ok((await p.run(() => document.getElementById('folderUpdateLocation').textContent)).includes(address));
      await p.run(() => { window.picked = window.A; });
      await p.click('#locateSavedFolder');
      await until(() => p.run(() => document.getElementById('folderIdentityStatus').textContent.includes('同一目录')));
      assert.equal(await p.run(() => document.getElementById('savedFolderAddress').disabled), false);
      await p.reload();
      await until(() => p.run(address => document.getElementById('folderUpdateLocation').textContent.includes(address + '（手动记录）'), address));
      await p.run(() => {
        const original = FileSystemDirectoryHandle.prototype.getFileHandle;
        FileSystemDirectoryHandle.prototype.getFileHandle = function (name, options) {
          FileSystemDirectoryHandle.prototype.getFileHandle = original;
          return new Promise(resolve => { window.resumeManifest = () => resolve(original.call(this, name, options)); });
        };
      });
      await p.click('#updateFolder');
      await until(() => p.run(() => !!window.resumeManifest));
      await p.click('#folderShowLast');
      await p.run(() => window.resumeManifest());
      assert.equal(await p.value('savedFolderAddress'), address);
      await p.click('#detailClose');
      await p.run(() => {
        window.showDirectoryPicker = async () => (await (await navigator.storage.getDirectory()).getDirectoryHandle('B')).getDirectoryHandle('天道酬勤');
      });
      await p.click('#changeFolderPath');
      await until(async () => !await p.visible('detailModal'));
      await p.reload();
      await until(() => p.visible('viewFolderPath'));
      await p.click('#viewFolderPath');
      assert.equal(await p.value('savedFolderAddress'), '');
      assert.equal(await p.run(() => document.getElementById('folderUpdateLocation').textContent), '更新位置：天道酬勤');
      assert.ok((await p.run(() => document.getElementById('folderImportLocation').textContent)).includes(address));
      await p.close();
    });

    await t.test('a local index.html can reconnect a stalled remembered handle by dropping a real external folder', async t => {
      const p = await page();
      // Chrome can restrict external handles under Windows AppData, including os.tmpdir().
      const temporary = fs.mkdtempSync(path.join(root, '.tiandao-drop-'));
      const directory = path.join(temporary, '天道酬勤');
      t.after(() => {
        assert.equal(path.dirname(temporary), root);
        assert.ok(path.basename(temporary).startsWith('.tiandao-drop-'));
        fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 3 });
      });
      const backup = require('../folder-backup.js').packageFiles(await p.state(), 'initial');
      for (const [name, content] of backup.files) {
        const file = path.join(directory, name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content, 'utf8');
      }
      async function drop(x, y) {
        for (const type of ['dragEnter', 'dragOver', 'drop']) {
          await p.send('Input.dispatchDragEvent', { type, x, y, data: { items: [], files: [directory], dragOperationsMask: 1 } });
        }
      }
      await p.openLocalFile();
      await p.run(() => {
        document.addEventListener('dragover', event => event.preventDefault());
        document.addEventListener('drop', async event => {
          event.preventDefault();
          const handle = await event.dataTransfer.items[0].getAsFileSystemHandle();
          const locations = TianDaoBackupLocations.create(() => indexedDB);
          await locations.ready;
          window.storedFolder = await locations.remember('update-folder', handle);
        }, { once: true });
      });
      await drop(100, 100);
      await until(() => p.run(() => window.storedFolder));
      await p.reload();
      await p.click('[data-tab="entry"]');
      await until(() => p.visible('viewFolderPath'));
      await p.run(() => {
        const lookup = FileSystemDirectoryHandle.prototype.getFileHandle;
        const entries = FileSystemDirectoryHandle.prototype.entries;
        let stalled;
        FileSystemDirectoryHandle.prototype.getFileHandle = function (name, options) {
          if (!stalled && name === '备份清单.json') {
            stalled = this;
            return new Promise((resolve, reject) => {
              window.releaseOldLookup = () => lookup.call(this, name, options).then(resolve, reject);
            });
          }
          return lookup.call(this, name, options);
        };
        FileSystemDirectoryHandle.prototype.entries = async function* () {
          if (this === stalled) { await new Promise(() => {}); }
          yield* entries.call(this);
        };
        window.showDirectoryPicker = () => { throw new Error('Unexpected additional picker'); };
      });
      await p.click('#updateFolder');
      await until(() => p.run(() => !!window.releaseOldLookup));
      const { x, y } = await p.run(() => {
        const zone = document.getElementById('folderDrop');
        zone.scrollIntoView({ block: 'center' });
        const bounds = zone.getBoundingClientRect();
        return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
      });
      await drop(x, y);
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      await p.run(() => window.releaseOldLookup());
      assert.equal(await p.run(() => !!document.getElementById('folderUpdateSummary')), true);
      assert.equal(fs.readFileSync(path.join(directory, '备份清单.json'), 'utf8'), backup.files.get('备份清单.json'));
      assert.deepEqual(fs.readdirSync(path.join(directory, '版本')), ['initial']);
      await p.close();
    });

    await t.test('closing a stalled update check permits an immediate retry and ignores the late read', async () => {
      const p = await page();
      await folderSetup(p);
      await p.click('[data-tab="entry"]');
      await p.click('#exportData');
      await until(async () => !await p.visible('detailModal'));
      await p.run(() => {
        const root = window.folderRoot.children.get('天道酬勤');
        const open = root.getFileHandle.bind(root);
        root.getFileHandle = (name, options) => {
          root.getFileHandle = open;
          return new Promise(resolve => { window.finishSlowRead = () => resolve(open(name, options)); });
        };
      });
      await p.click('#updateFolder');
      await until(() => p.run(() => !!window.finishSlowRead));
      assert.match(await p.run(() => document.getElementById('folderOperationStatus').textContent), /备份清单/);
      await p.click('#detailClose');
      await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      await p.run(() => window.finishSlowRead());
      assert.equal(await p.run(() => document.getElementById('detailTitle').textContent), '检查文件夹更新');
      await p.close();
    });

    await t.test('an unresponsive folder offers retry after idle timeout, and a missing remembered manifest skips enumeration', async () => {
      const p = await page();
      await folderSetup(p);
      await p.click('[data-tab="entry"]');
      await p.click('#exportData');
      await until(async () => !await p.visible('detailModal'));
      await p.run(() => {
        const timer = window.setTimeout;
        window.setTimeout = (callback, delay, ...args) => timer(callback, delay === 30000 ? 100 : delay, ...args);
        const root = window.folderRoot.children.get('天道酬勤');
        const open = root.getFileHandle;
        root.getFileHandle = (...args) => {
          root.getFileHandle = open;
          return new Promise(resolve => { window.releaseFolderRead = () => resolve(open(...args)); });
        };
      });
      await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderReadRetry')));
      assert.match(await p.run(() => document.getElementById('detailBody').textContent), /30 秒.*备份清单/);
      await p.click('#folderReadRetry');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      await p.run(() => window.releaseFolderRead());
      await p.click('#detailClose');
      await p.run(() => {
        const root = window.folderRoot.children.get('天道酬勤');
        const open = root.getFileHandle;
        let allowed = false;
        root.getFileHandle = (...args) => {
          if (!allowed) { throw new DOMException('Reading requires permission', 'NotAllowedError'); }
          return open(...args);
        };
        root.requestPermission = () => new Promise(resolve => {
          window.grantFolder = () => { allowed = true; resolve('granted'); };
        });
      });
      await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderGrantRead')));
      await p.click('#folderGrantRead');
      await until(() => p.run(() => !!window.grantFolder));
      await pause(180);
      assert.match(await p.run(() => document.getElementById('folderOperationStatus').textContent), /允许读取/);
      await p.run(() => window.grantFolder());
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      await p.click('#detailClose');
      await p.run(() => {
        const root = window.folderRoot.children.get('天道酬勤');
        root.children.delete('备份清单.json');
        window.scanCount = 0;
        root.entries = async function* () { window.scanCount++; yield* root.children; };
      });
      await p.click('#updateFolder');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => window.scanCount), 0);
      assert.match((await p.state()).notifications.at(-1).text, /备份清单.*更改路径/);
      await p.close();
    });

    await t.test('a stalled permission query cannot block a 300-day native folder preview or read-only verification after reload', async t => {
      const p = await page(fixture({ notes: Array.from({ length: 300 }, (_, index) => {
        const date = new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10);
        return { id: 'day-' + index, date, createdAt: date + 'T08:00:00Z', text: '当天的笔记' };
      }) }));
      await p.click('[data-tab="entry"]');
      await p.run(() => { window.showDirectoryPicker = () => navigator.storage.getDirectory(); });
      await p.click('#exportData');
      await until(() => p.run(() => document.getElementById('folderUpdateLocation').textContent.includes('天道酬勤')));
      await until(async () => !await p.visible('detailModal'));
      await p.reload();
      await until(() => p.run(() => document.getElementById('folderUpdateLocation').textContent.includes('天道酬勤')));
      await p.run(() => {
        window.permissionCalls = [];
        window.showDirectoryPicker = async () => { throw new Error('Unexpected picker'); };
        for (const method of ['queryPermission', 'requestPermission']) {
          FileSystemHandle.prototype[method] = () => { window.permissionCalls.push(method); return new Promise(() => {}); };
        }
      });
      async function measure() {
        return p.run(async () => {
          const initial = performance.now();
          const original = FileSystemFileHandle.prototype.getFile;
          const files = [];
          FileSystemFileHandle.prototype.getFile = function () { files.push(this.name); return original.call(this); };
          try {
            await new Promise(resolve => {
              const observer = new MutationObserver(() => {
                if (document.getElementById('folderUpdateSummary')) { observer.disconnect(); resolve(); }
              });
              observer.observe(document.getElementById('detailBody'), { childList: true, subtree: true });
              document.getElementById('updateFolder').click();
            });
            return { files, milliseconds: Math.round(performance.now() - initial) };
          } finally { FileSystemFileHandle.prototype.getFile = original; }
        });
      }
      const first = await measure();
      await p.click('#detailClose');
      const repeat = await measure();
      t.diagnostic(JSON.stringify({ first, repeat }));
      assert.deepEqual(first.files, ['备份清单.json']);
      assert.deepEqual(repeat.files, first.files);
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      assert.deepEqual(await p.run(() => window.permissionCalls), []);
      await p.close();
    });

    await t.test('a stalled read-only verification can retry without writing or accepting its late result', async () => {
      const p = await page();
      await folderSetup(p);
      await p.click('[data-tab="entry"]');
      await p.click('#exportData');
      await until(async () => !await p.visible('detailModal'));
      await p.click('#updateFolder');
      await until(() => p.run(() => document.getElementById('detailFolderAction').textContent === '核验磁盘内容'));
      const writes = await p.run(() => {
        const root = window.folderRoot.children.get('天道酬勤');
        const version = root.children.get('版本').children.values().next().value;
        const file = version.children.get('属性.json'), getFile = file.getFile;
        file.getFile = function () {
          file.getFile = getFile;
          return new Promise(resolve => { window.releaseVerification = () => resolve(getFile.call(file)); });
        };
        const timer = window.setTimeout;
        window.setTimeout = (callback, delay, ...args) => timer(callback, delay === 30000 ? 200 : delay, ...args);
        return root.control.writes;
      });
      await p.click('#detailFolderAction');
      await until(() => p.run(() => !!window.releaseVerification));
      await until(() => p.run(() => !!document.getElementById('folderReadRetry')));
      await p.click('#folderReadRetry');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      const savedStatus = await p.run(key => localStorage.getItem(key + '.backup-status'), storageKey);
      await p.run(() => window.releaseVerification());
      assert.equal(await p.visible('detailModal'), true);
      assert.equal(await p.run(key => localStorage.getItem(key + '.backup-status'), storageKey), savedStatus);
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => window.folderRoot.control.writes), writes);
      await p.close();
    });

    await t.test('an update clicked while locations are loading prefers the saved update directory', async () => {
      const p = await page();
      await p.click('[data-tab="entry"]');
      await p.run(async data => {
        const parent = await navigator.storage.getDirectory();
        const locations = TianDaoBackupLocations.create(() => indexedDB);
        await locations.ready;
        for (const [key, name] of [['import-folder', '导入目录'], ['update-folder', '更新目录']]) {
          const folder = await parent.getDirectoryHandle(name, { create: true });
          await TianDaoFolder.writeDirectory(folder, data, 'first');
          await locations.remember(key, folder);
        }
      }, await p.state());
      function clickBeforeUpdateHandleLoads() {
        const get = IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get = function (key) {
          const request = get.call(this, key);
          if (this.name === 'handles' && key === 'update-folder') {
            IDBObjectStore.prototype.get = get;
            request.addEventListener('success', () => document.getElementById('updateFolder').click(), { once: true });
          }
          return request;
        };
      }
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + clickBeforeUpdateHandleLoads.toString() + ')()' });
      await p.reload();
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      assert.match(await p.run(() => document.getElementById('detailBody').textContent), /文件夹：更新目录/);
      await p.close();
    });

    await t.test('folder is the default and export, import and update locations survive reload independently', async () => {
      const p = await page();
      assert.equal(await p.value('backupFormat'), 'folder');
      assert.equal(await p.run(() => document.getElementById('exportData').textContent), '导出文件夹');
      const data = await p.state();
      await p.run(async data => {
        const root = await navigator.storage.getDirectory();
        window.exportParent = await root.getDirectoryHandle('导出位置', { create: true });
        window.importDirectory = await root.getDirectoryHandle('另一个导入目录', { create: true });
        await TianDaoFolder.writeDirectory(window.importDirectory, data, 'source');
        window.showDirectoryPicker = async () => window.exportParent;
      }, data);
      await p.click('[data-tab="entry"]');
      await p.click('#backupRemindExport');
      await until(() => p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey));
      const exportedName = await p.run(key => JSON.parse(localStorage.getItem(key + '.backup-status')).lastSavedName.slice(0, -1), storageKey);
      assert.equal(exportedName, '天道酬勤');
      await p.run(() => { window.showDirectoryPicker = async options => {
        window.firstImportStart = options.startIn?.name;
        return window.importDirectory;
      }; });
      await p.click('#importBtn');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      assert.equal(await p.run(() => window.firstImportStart), exportedName);
      await p.click('#detailClose');
      await p.set('backupFormat', 'file', 'change');
      assert.equal(await p.run(() => document.getElementById('exportData').textContent), '导出文件');
      assert.equal(await p.visible('updateFolder'), false);
      assert.equal(await p.visible('folderPathControl'), false);
      assert.equal(await p.visible('folderImportPathControl'), false);
      await p.reload();
      assert.equal(await p.value('backupFormat'), 'file', 'refresh keeps this tab’s backup format');
      const freshTab = await p.newTab();
      assert.equal(await freshTab.value('backupFormat'), 'folder', 'a new tab starts with folders');
      await freshTab.close();
      await p.set('backupFormat', 'folder', 'change');
      await until(() => p.run(() => document.getElementById('folderImportLocation').textContent === '导入位置：另一个导入目录'));
      await p.run(() => {
        window.locationCalls = [];
        window.showDirectoryPicker = async options => {
          window.locationCalls.push({ id: options.id, name: options.startIn?.name, mode: options.mode, kind: options.startIn?.kind });
          throw new DOMException('Cancelled', 'AbortError');
        };
      });
      await p.click('#exportData');
      await until(async () => !await p.visible('detailModal'));
      await p.click('#importBtn');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      assert.match(await p.run(() => document.getElementById('detailBody').textContent), /另一个导入目录/);
      assert.deepEqual((await p.state()).notes, data.notes, 'opening the remembered folder only offers document selection');
      await p.click('#detailClose');
      assert.deepEqual(await p.run(() => window.locationCalls), [
        { id: 'tiandao-export-folder', name: '导出位置', mode: 'readwrite', kind: 'directory' }
      ]);
      await p.click('#updateFolder');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查文件夹更新'));
      assert.equal(await p.run(() => window.locationCalls.length), 1, 'updates reuse the persisted directory without a picker');
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(async () => {
        const parent = await (await navigator.storage.getDirectory()).getDirectoryHandle('导出位置');
        const versions = await (await parent.getDirectoryHandle('天道酬勤')).getDirectoryHandle('版本');
        let count = 0; for await (const name of versions.keys()) { count++; } return count;
      }), 1, 'refreshing an unchanged account does not create a backup version');
      await p.click('#changeFolderPath');
      await until(async () => !await p.visible('detailModal'));
      assert.deepEqual(await p.run(() => window.locationCalls.at(-1)),
        { id: 'tiandao-update-folder', name: exportedName, mode: 'read', kind: 'directory' });
      assert.equal(await p.run(() => document.getElementById('folderUpdateLocation').textContent), '更新位置：' + exportedName);
      assert.equal((await p.state()).entries.length, data.entries.length, 'remembering or cancelling does not import');
      await p.close();
    });

    await t.test('changing the import path opens documents first, preserves cancelled paths and survives reload', async () => {
      const p = await page();
      const original = await p.state();
      await p.run(async data => {
        const root = await navigator.storage.getDirectory();
        window.firstImport = await root.getDirectoryHandle('原导入目录', { create: true });
        window.nextImport = await root.getDirectoryHandle('新导入目录', { create: true });
        window.invalidImport = await root.getDirectoryHandle('无效导入目录', { create: true });
        await TianDaoFolder.writeDirectory(window.firstImport, data, 'source');
        data.notes = [{ id: 'new-folder-note', text: '从新目录选择的备注', date: '2026-11-16', createdAt: '2026-11-16T08:00:00Z' }];
        await TianDaoFolder.writeDirectory(window.nextImport, data, 'source');
        window.showDirectoryPicker = async () => window.firstImport;
      }, original);
      await p.click('[data-tab="entry"]'); await p.click('#importBtn');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      await p.click('#detailClose');
      await p.run(() => { window.showDirectoryPicker = async () => { throw new DOMException('Cancelled', 'AbortError'); }; });
      await p.click('#changeImportFolderPath');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => document.getElementById('folderImportLocation').textContent), '导入位置：原导入目录');
      await p.run(() => { window.showDirectoryPicker = async () => window.invalidImport; });
      await p.click('#changeImportFolderPath');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => document.getElementById('folderImportLocation').textContent), '导入位置：原导入目录');
      await p.run(() => { window.showDirectoryPicker = async options => { window.importPickerMode = options.mode; return window.nextImport; }; });
      await p.click('#changeImportFolderPath');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      assert.equal(await p.run(() => window.importPickerMode), 'read');
      assert.equal(await p.run(() => document.getElementById('folderImportLocation').textContent), '导入位置：新导入目录');
      assert.deepEqual((await p.state()).notes, original.notes);
      await p.click('[data-folder-select="none"]');
      await p.run(() => Array.from(document.querySelectorAll('.folder-document')).find(item => item.textContent.includes('2026-11-16')).querySelector('input').click());
      await p.click('#detailFolderAction');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查导入数据'));
      assert.deepEqual((await p.state()).notes, original.notes);
      await p.click('#detailUploadImport');
      assert.equal((await p.state()).notes.filter(note => note.id === 'new-folder-note').length, 1);
      await p.reload();
      await until(() => p.run(() => document.getElementById('folderImportLocation').textContent === '导入位置：新导入目录'));
      await p.click('[data-tab="entry"]');
      await p.run(() => {
        window.pickerCalls = 0;
        window.showDirectoryPicker = async () => { window.pickerCalls++; throw new Error('Unexpected picker'); };
      });
      await p.click('#importBtn');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      assert.equal(await p.run(() => window.pickerCalls), 0);
      assert.match(await p.run(() => document.getElementById('detailBody').textContent), /新导入目录/);
      assert.equal((await p.state()).notes.filter(note => note.id === 'new-folder-note').length, 1);
      await p.close();
    });

    await t.test('remembered folder imports request only read permission and never write or reopen a picker', async () => {
      const p = await page(); await folderSetup(p);
      const original = await p.state();
      await p.run(async data => { await TianDaoFolder.writeDirectory(window.folderRoot, data, 'source'); }, original);
      await p.click('[data-tab="entry"]'); await p.click('#importBtn');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      await p.click('#detailClose');
      await p.run(() => {
        window.readAllowed = false; window.permissionReply = 'denied'; window.permissionRequests = 0; window.pickerCalls = 0;
        window.folderRoot.control.writes = 0;
        const open = window.folderRoot.getFileHandle;
        window.folderRoot.getFileHandle = (...args) => {
          if (!window.readAllowed) { throw new DOMException('Read denied', 'NotAllowedError'); }
          return open(...args);
        };
        window.folderRoot.queryPermission = () => new Promise(() => {});
        window.folderRoot.requestPermission = async options => {
          window.permissionRequests++; window.requestMode = options.mode;
          window.readAllowed = window.permissionReply === 'granted';
          return window.permissionReply;
        };
        window.showDirectoryPicker = async () => { window.pickerCalls++; throw new Error('Unexpected picker'); };
      });
      await p.click('#importBtn');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => window.permissionRequests), 1);
      assert.equal(await p.run(() => window.requestMode), 'read');
      assert.deepEqual((await p.state()).notes, original.notes);
      await p.run(() => { window.permissionReply = 'granted'; });
      await p.click('#importBtn');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      assert.equal(await p.run(() => window.permissionRequests), 2);
      assert.deepEqual((await p.state()).notes, original.notes);
      await p.click('#detailClose');
      await p.run(() => {
        window.folderRoot.getFileHandle = async () => { throw new DOMException('Missing directory', 'NotFoundError'); };
      });
      await p.click('#importBtn');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => window.pickerCalls), 0);
      assert.equal(await p.run(() => window.folderRoot.control.writes), 0);
      assert.equal(await p.run(() => document.getElementById('folderImportLocation').textContent), '导入位置：备份测试');
      await p.close();
    });

    await t.test('first update selects a folder and changing the path persists without writing either backup', async () => {
      const p = await page();
      await p.run(async data => {
        const root = await navigator.storage.getDirectory();
        window.firstFolder = await root.getDirectoryHandle('原更新目录', { create: true });
        window.nextFolder = await root.getDirectoryHandle('新更新目录', { create: true });
        window.emptyFolder = await root.getDirectoryHandle('无效目录', { create: true });
        await TianDaoFolder.writeDirectory(window.firstFolder, data, 'original');
        await TianDaoFolder.writeDirectory(window.nextFolder, data, 'original');
        window.beforeChange = { first: (await TianDaoFolder.readDirectory(window.firstFolder)).raw,
          next: (await TianDaoFolder.readDirectory(window.nextFolder)).raw };
        window.pickerCalls = 0;
        window.showDirectoryPicker = async () => { window.pickerCalls++; return window.firstFolder; };
      }, await p.state());
      await p.click('[data-tab="entry"]'); await p.click('#updateFolder');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查文件夹更新'));
      assert.equal(await p.run(() => window.pickerCalls), 1);
      await p.click('#detailClose');
      await p.run(() => { window.showDirectoryPicker = async () => window.nextFolder; });
      await p.click('#changeFolderPath');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => document.getElementById('folderUpdateLocation').textContent), '更新位置：新更新目录');
      assert.equal(await p.run(async () => (await TianDaoFolder.readDirectory(window.firstFolder)).raw === window.beforeChange.first &&
        (await TianDaoFolder.readDirectory(window.nextFolder)).raw === window.beforeChange.next), true);
      await p.run(() => { window.showDirectoryPicker = async () => window.emptyFolder; });
      await p.click('#changeFolderPath');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => document.getElementById('folderUpdateLocation').textContent), '更新位置：新更新目录');
      await p.reload();
      await until(() => p.run(() => document.getElementById('folderUpdateLocation').textContent === '更新位置：新更新目录'));
      await p.run(() => {
        window.pickerCalls = 0;
        window.showDirectoryPicker = async () => { window.pickerCalls++; throw new Error('Unexpected picker'); };
      });
      await p.click('#updateFolder');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查文件夹更新'));
      assert.match(await p.run(() => document.getElementById('detailBody').textContent), /新更新目录/);
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => window.pickerCalls), 0);
      await p.close();
    });

    await t.test('expired reads and confirmed writes request their own permissions and denial leaves the backup intact', async () => {
      const p = await page(); await folderSetup(p);
      await p.click('[data-tab="entry"]'); await p.click('#exportData');
      await until(() => p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey));
      await p.run(async () => {
        window.targetFolder = Array.from(window.folderRoot.children.values())[0];
        window.beforePermission = (await TianDaoFolder.readDirectory(window.targetFolder)).raw;
        window.readAllowed = false; window.readReply = 'denied'; window.writeReply = 'denied';
        window.permissionRequests = []; window.pickerCalls = 0;
        const open = window.targetFolder.getFileHandle;
        window.targetFolder.getFileHandle = (...args) => {
          if (!window.readAllowed) { throw new DOMException('Read denied', 'NotAllowedError'); }
          return open(...args);
        };
        window.targetFolder.queryPermission = () => new Promise(() => {});
        window.targetFolder.requestPermission = async ({ mode }) => {
          window.permissionRequests.push(mode);
          if (mode === 'read') { window.readAllowed = window.readReply === 'granted'; return window.readReply; }
          return window.writeReply;
        };
        window.showDirectoryPicker = async () => { window.pickerCalls++; throw new Error('Unexpected picker'); };
      });
      await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderGrantRead')));
      await p.click('#folderGrantRead');
      await until(() => p.run(() => document.getElementById('folderOperationStatus').textContent.includes('尚未获得读取权限')));
      assert.deepEqual(await p.run(() => window.permissionRequests), ['read']);
      assert.equal(await p.run(() => window.targetFolder.children.get('备份清单.json').contents === window.beforePermission), true);
      await p.run(() => { window.readReply = 'granted'; });
      await p.click('#folderGrantRead');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      assert.deepEqual(await p.run(() => window.permissionRequests), ['read', 'read'], 'unchanged verification needs only read permission');
      await p.set('activity', '授权写入后的新备注');
      await p.click('#noteSubmit');
      const beforeWrites = await p.run(() => window.targetFolder.control.writes);
      await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      assert.deepEqual(await p.run(() => window.permissionRequests), ['read', 'read']);
      await p.click('#detailFolderAction');
      await until(() => p.run(() => document.getElementById('folderOperationStatus').textContent.includes('尚未获得写入权限')));
      assert.equal(await p.run(() => window.targetFolder.control.writes), beforeWrites);
      assert.equal(await p.run(() => window.targetFolder.children.get('备份清单.json').contents === window.beforePermission), true);
      await p.run(() => { window.writeReply = 'granted'; });
      await p.click('#folderGrantWrite');
      await until(async () => !await p.visible('detailModal'));
      assert.ok(await p.run(() => window.targetFolder.control.writes) > beforeWrites);
      const requests = ['read', 'read', 'readwrite', 'readwrite'];
      assert.deepEqual(await p.run(() => window.permissionRequests), requests);
      await p.run(() => {
        window.targetFolder.getFileHandle = async () => { throw new DOMException('Missing directory', 'NotFoundError'); };
      });
      await p.click('#updateFolder');
      await until(async () => !await p.visible('detailModal'));
      assert.deepEqual(await p.run(() => window.permissionRequests), requests, 'missing files do not trigger permission prompts');
      assert.equal(await p.run(() => window.pickerCalls), 0, 'missing remembered folders never silently open a picker');
      assert.equal(await p.run(() => document.getElementById('folderUpdateLocation').textContent), '更新位置：天道酬勤');
      await p.close();
    });

    await t.test('reselecting during an unanswered write prompt previews the fresh handle and ignores the late grant', async () => {
      const p = await page(); await folderSetup(p);
      await p.click('[data-tab="entry"]'); await p.click('#exportData');
      await until(async () => !await p.visible('detailModal'));
      await p.run(async data => {
        window.oldDirectory = window.folderRoot.children.get('天道酬勤');
        window.selectedAgain = window.makeTestDirectory('重新选择的目录');
        await TianDaoFolder.writeDirectory(window.selectedAgain, data, 'original');
        window.showDirectoryPicker = async options => { window.freshOptions = options; return window.selectedAgain; };
        window.oldDirectory.requestPermission = () => new Promise(resolve => { window.finishGrant = () => resolve('granted'); });
      }, await p.state());
      await p.set('activity', '确认时才申请写入的备注');
      await p.click('#noteSubmit'); await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      const counts = () => [window.oldDirectory.control.writes, window.selectedAgain.control.writes];
      const before = await p.run(counts);
      await p.click('#detailFolderAction');
      await until(() => p.run(() => !!window.finishGrant));
      await p.click('#folderChooseAgain');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      assert.deepEqual(await p.run(() => window.freshOptions), { id: 'tiandao-update-folder', mode: 'read' });
      await p.run(() => window.finishGrant());
      assert.match(await p.run(() => document.getElementById('detailBody').textContent), /重新选择的目录/);
      assert.deepEqual(await p.run(counts), before);
      await p.close();
    });

    await t.test('a data change during write authorization requires another review before writing', async () => {
      const p = await page(); await folderSetup(p);
      await p.click('[data-tab="entry"]'); await p.click('#exportData');
      await until(async () => !await p.visible('detailModal'));
      await p.run(() => {
        const root = window.folderRoot.children.get('天道酬勤');
        root.requestPermission = () => new Promise(resolve => { window.grantWrite = () => resolve('granted'); });
      });
      await p.set('activity', '已进入预览的备注');
      await p.click('#noteSubmit'); await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      const writes = await p.run(() => window.folderRoot.control.writes);
      await p.click('#detailFolderAction');
      await until(() => p.run(() => !!window.grantWrite));
      await p.run(key => {
        const data = JSON.parse(localStorage.getItem(key));
        data.notes.push({ ...data.notes[0], id: 'during-prompt', text: '授权期间新增的备注' });
        localStorage.setItem(key, JSON.stringify(data));
        window.grantWrite();
      }, storageKey);
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      assert.match(await p.run(() => document.getElementById('detailBody').textContent), /授权时.*已变化/);
      assert.equal(await p.run(() => window.folderRoot.control.writes), writes);
      await p.close();
    });

    await t.test('folder export uses a stable name and adds a suffix without overwriting an existing backup', async () => {
      const p = await page(); await folderSetup(p);
      await p.click('[data-tab="entry"]'); await p.click('#exportData');
      await until(() => p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey));
      await p.run(async () => { window.originalManifest = (await TianDaoFolder.readDirectory(window.folderRoot.children.get('天道酬勤'))).raw; });
      await p.click('#exportData');
      await until(() => p.run(key => JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedName === '天道酬勤-1/', storageKey));
      assert.deepEqual(await p.run(() => Array.from(window.folderRoot.children.keys())), ['天道酬勤', '天道酬勤-1']);
      assert.equal(await p.run(async () => (await TianDaoFolder.readDirectory(window.folderRoot.children.get('天道酬勤'))).raw === window.originalManifest), true);
      assert.equal(await p.run(() => document.getElementById('folderUpdateLocation').textContent), '更新位置：天道酬勤-1');
      await p.close();
    });

    await t.test('single-file locations are remembered separately and native file import still reviews before applying', async () => {
      const p = await page();
      const data = await p.state();
      await p.set('backupFormat', 'file', 'change');
      await p.run(async data => {
        const root = await navigator.storage.getDirectory();
        window.fileExportParent = await root.getDirectoryHandle('单文件导出位置', { create: true });
        window.importHandle = await root.getFileHandle('完整备份.json', { create: true });
        data.host.name = '尚未确认的导入';
        const writer = await window.importHandle.createWritable();
        await writer.write(JSON.stringify(data)); await writer.close();
        window.showDirectoryPicker = async () => window.fileExportParent;
        window.showOpenFilePicker = async () => [window.importHandle];
      }, data);
      await p.click('[data-tab="entry"]'); await p.click('#exportData'); await p.click('#detailDownloadBackup');
      await until(() => p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey));
      await p.click('#detailClose');
      await p.click('#importBtn'); await p.click('#detailChooseImport');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查导入数据'));
      assert.equal((await p.state()).host.name, data.host.name);
      await p.click('#detailClose'); await p.reload();
      await p.set('backupFormat', 'file', 'change');
      await until(() => p.run(() => document.getElementById('backupLocationHint').textContent.includes('完整备份.json')));
      await p.run(() => {
        window.locationCalls = [];
        window.showDirectoryPicker = window.showOpenFilePicker = async options => {
          window.locationCalls.push({ id: options.id, name: options.startIn?.name });
          throw new DOMException('Cancelled', 'AbortError');
        };
      });
      await p.click('#exportData'); await p.click('#detailDownloadBackup');
      await until(() => p.run(() => window.locationCalls.length === 1));
      await p.click('#detailClose'); await p.click('#importBtn'); await p.click('#detailChooseImport');
      await until(() => p.run(() => window.locationCalls.length === 2));
      assert.deepEqual(await p.run(() => window.locationCalls), [
        { id: 'tiandao-export-file', name: '单文件导出位置' }, { id: 'tiandao-import-file', name: '完整备份.json' }
      ]);
      await p.close();
    });

    await t.test('unavailable location storage does not block pickers or alter backup data', async () => {
      const p = await page();
      const result = await p.run(async () => {
        const memory = TianDaoBackupLocations.create(() => { throw new DOMException('Denied', 'SecurityError'); });
        await memory.ready;
        const handle = { name: '本次选择', kind: 'directory' };
        const saved = await memory.remember('export-folder', handle);
        return { saved, options: memory.options('export-folder', { mode: 'readwrite' }),
          importOptions: memory.options('import-folder', { mode: 'read' }) };
      });
      assert.equal(result.saved, false);
      assert.deepEqual(result.options, { mode: 'readwrite', id: 'tiandao-export-folder', startIn: { name: '本次选择', kind: 'directory' } });
      assert.deepEqual(result.importOptions, { mode: 'read', id: 'tiandao-import-folder' });
      await p.close();
    });

    await t.test('folder export and update preserve data and offer conflict choices before writing', async () => {
      const p = await page();
      await folderSetup(p);
      await p.click('[data-tab="entry"]');
      await p.click('#exportData');
      await until(() => p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey));
      assert.equal(await p.visible('detailModal'), false);
      const initial = await p.run(async () => {
        window.folderRoot = Array.from(window.folderRoot.children.values())[0];
        const snapshot = await TianDaoFolder.readDirectory(window.folderRoot);
        return snapshot.records.map(item => ({ name: item.name, error: item.error }));
      });
      assert.ok(initial.some(item => item.name === '属性.json'));
      assert.ok(initial.some(item => item.name === '日期/2026-11-06.json'));
      assert.ok(initial.every(item => !item.error));
      await p.click('#hostName');
      await p.set('nameInput', '更新文件夹的宿主');
      await p.click('#nameConfirm');
      await p.set('focusCategory', '编程', 'change');
      await p.click('#updateFolder');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查文件夹更新'));
      assert.equal(await p.run(() => document.getElementById('detailFolderAction').disabled), true);
      await p.click('[data-folder-choice="incoming"]');
      assert.equal(await p.run(() => document.getElementById('detailFolderAction').disabled), false);
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      const updated = await p.run(async () => {
        const snapshot = await TianDaoFolder.readDirectory(window.folderRoot);
        return { host: snapshot.records.find(item => item.document.type === 'profile').document.data.host.name,
          focus: snapshot.records.find(item => item.document.type === 'profile').document.data.focus,
          versions: (await window.folderRoot.getDirectoryHandle('版本')).children.size };
      });
      assert.equal(updated.host, '更新文件夹的宿主');
      assert.equal(updated.focus, '编程');
      assert.equal(updated.versions, 2);
      await p.set('focusCategory', '', 'change');
      await p.click('#updateFolder');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查文件夹更新'));
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(async () => (await TianDaoFolder.readDirectory(window.folderRoot)).records
        .find(item => item.document.type === 'profile').document.data.focus), '');
      assert.equal(await p.run(() => document.getElementById('backupStatus').textContent), '当前业务数据已备份到文件');
      await p.close();
    });

    await t.test('folder update preview shows additions by type and zero on repeated updates', async () => {
      const p = await page(fixture({
        entries: [{ id: 'new-log', date: '2026-11-06', startDate: '2026-11-06', endDate: '2026-11-06',
          start: 60, end: 120, category: '阅读', activity: '新增阅读', level: 'INFO' }],
        notes: [{ id: 'old-note', text: '旧备注', date: '2026-11-06', createdAt: '2026-11-06T08:00:00Z' },
          { id: 'new-note', text: '新备注', date: '2026-11-06', createdAt: '2026-11-06T09:00:00Z' }],
        noteCompletions: [{ id: 'new-loss', hours: -1, skillId: 'reading', skillName: '阅读', completedAt: '2026-11-06T10:00:00Z' }]
      }));
      await folderSetup(p);
      await p.run(async data => {
        data.host.name = '文件夹中的旧称号'; data.entries = []; data.notes = data.notes.slice(0, 1); data.noteCompletions = [];
        await TianDaoFolder.writeDirectory(window.folderRoot, data, 'original');
      }, await p.state());
      await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await p.click('[data-tab="entry"]'); await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      const summary = await p.run(() => document.getElementById('folderUpdateSummary').textContent);
      assert.match(summary, /预计新增 3 条记录/);
      for (const kind of ['日志', '备注', '退步']) { assert.ok(summary.includes(kind + ' 1 条')); }
      assert.equal(await p.run(() => document.getElementById('detailFolderAction').disabled), true);
      assert.equal(await p.run(() => document.documentElement.scrollWidth <= innerWidth), true);
      await p.click('[data-folder-choice="incoming"]');
      assert.match(await p.run(() => document.getElementById('folderUpdateSummary').textContent), /预计新增 3 条记录/);
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      assert.match(await p.run(() => document.getElementById('folderUpdateSummary').textContent), /预计新增 0 条记录/);
      await p.close();
    });

    await t.test('backup updates recheck changed notifications and commit the reviewed plan', async () => {
      for (const format of ['folder', 'file']) {
        const p = await page();
        await folderSetup(p);
        await p.run(async (data, format) => {
          if (format === 'folder') {
            await TianDaoFolder.writeDirectory(window.folderRoot, data, 'initial');
          } else {
            window.existingFile = await window.folderRoot.getFileHandle('系统.json', { create: true });
            window.existingFile.contents = JSON.stringify(data);
            window.showOpenFilePicker = async () => [window.existingFile];
          }
          const merge = TianDaoBackup.planMerge;
          window.reviewMerges = 0;
          TianDaoBackup.planMerge = function (current, ...args) {
            window.reviewSource ??= current;
            if (current === window.reviewSource) { window.reviewMerges++; }
            return merge(current, ...args);
          };
        }, await p.state(), format);
        await p.click('[data-tab="entry"]');
        if (format === 'file') {
          await p.set('backupFormat', 'file', 'change');
          await p.click('#exportData');
          await p.click('#detailUpdateBackup');
        } else { await p.click('#updateFolder'); }
        await until(() => p.run(() => window.reviewMerges === 1));
        const writes = await p.run(() => window.folderRoot.control.writes);
        await p.run(key => {
          const changed = JSON.parse(localStorage.getItem(key));
          changed.notifications.push({ id: 'after-review', text: '检查后新增的提示', ts: Date.now(), level: 'INFO' });
          localStorage.setItem(key, JSON.stringify(changed));
        }, storageKey);
        const confirm = format === 'folder' ? '#detailFolderAction' : '#detailUpdateBackup';
        await p.click(confirm);
        assert.match(await p.run(() => document.getElementById('detailBody').textContent), /当前数据已变化/);
        assert.equal(await p.run(() => window.folderRoot.control.writes), writes);
        assert.equal(await p.run(() => window.reviewMerges), 2);
        await p.click(confirm);
        await until(async () => !await p.visible('detailModal'));
        assert.equal(await p.run(() => window.reviewMerges), 2, 'confirmation reuses the updated review');
        const notifications = await p.run(async format => format === 'file'
          ? JSON.parse(window.existingFile.contents).notifications
          : (await TianDaoFolder.readDirectory(window.folderRoot)).records.flatMap(record => record.document.data.notifications || []), format);
        assert.ok(notifications.some(item => item.id === 'after-review'));
        await p.close();
      }
    });

    await t.test('single-file updates save a changed or cleared focus before marking it backed up', async () => {
      const p = await page();
      await folderSetup(p);
      await p.run(async data => {
        window.existingFile = await window.folderRoot.getFileHandle('系统.json', { create: true });
        window.existingFile.contents = JSON.stringify(data);
        window.showOpenFilePicker = async () => [window.existingFile];
      }, await p.state());
      await p.set('backupFormat', 'file', 'change');
      for (const focus of ['编程', '']) {
        await p.click('[data-tab="attr"]');
        await p.set('focusCategory', focus, 'change');
        await p.click('[data-tab="entry"]');
        await p.click('#exportData');
        await p.click('#detailUpdateBackup');
        await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查文件更新'));
        await p.click('#detailUpdateBackup');
        await until(async () => !await p.visible('detailModal'));
        assert.equal(await p.run(() => JSON.parse(window.existingFile.contents).focus), focus);
        assert.equal(await p.run(() => document.getElementById('backupStatus').textContent), '当前业务数据已备份到文件');
      }
      await p.close();
    });

    await t.test('repeated folder updates stay read-only and external edits get a fresh review', async () => {
      const p = await page();
      await folderSetup(p);
      await p.click('[data-tab="entry"]');
      await p.click('#exportData');
      await until(async () => !await p.visible('detailModal'));
      const initial = await p.run(async () => {
        window.exported = window.folderRoot.children.get('天道酬勤');
        const header = await TianDaoFolder.readManifest(window.exported);
        const day = header.manifest.documents.find(item => item.name === '日期/2026-11-06.json');
        let handle = window.exported;
        for (const part of day.path.split('/')) { handle = handle.children.get(part); }
        window.exportedDay = handle;
        return { digest: day.sha256, writes: window.exported.control.writes, raw: header.raw };
      });
      assert.match(initial.digest, /^[0-9a-f]{64}$/);
      const savedAt = await p.run(key => JSON.parse(localStorage.getItem(key + '.backup-status')).lastSavedAt, storageKey);
      await p.click('#updateFolder');
      await until(() => p.run(() => document.getElementById('detailFolderAction').textContent === '核验磁盘内容'));
      assert.match(await p.run(() => document.getElementById('folderWriteSummary').textContent), /无需更新/);
      await p.click('#detailClose');
      assert.equal(await p.run(() => window.exported.control.writes), initial.writes);
      assert.equal(await p.run(key => JSON.parse(localStorage.getItem(key + '.backup-status')).lastSavedAt, storageKey), savedAt);
      for (let attempt = 0; attempt < 2; attempt++) {
        await p.click('#updateFolder');
        await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
        await p.click('#detailFolderAction');
        await until(async () => !await p.visible('detailModal'));
        assert.equal(await p.run(() => window.exported.control.writes), initial.writes);
      }
      await p.click('#updateFolder');
      await until(() => p.run(() => !!document.getElementById('folderUpdateSummary')));
      await p.run(() => {
        const doc = JSON.parse(window.exportedDay.contents);
        doc.data.notes[0].text = '另一个程序修改的备注';
        window.exportedDay.contents = JSON.stringify(doc, null, 2);
      });
      await p.click('#detailFolderAction');
      await until(() => p.run(() => document.getElementById('detailBody').textContent.includes('文件夹内容已变化，已重新读取')));
      assert.equal(await p.run(async () => (await TianDaoFolder.readManifest(window.exported)).raw), initial.raw);
      assert.equal(await p.run(() => document.getElementById('detailFolderAction').disabled), true);
      assert.match(await p.run(() => document.getElementById('detailBody').textContent), /另一个程序修改的备注/);
      await p.click('[data-folder-choice="current"]');
      await p.click('#detailFolderAction');
      await until(async () => !await p.visible('detailModal'));
      assert.match(await p.run(() => window.exportedDay.contents), /另一个程序修改的备注/);
      await p.close();
    });

    await t.test('directory recognition handles parents and internal paths without nested exports or full reads on path changes', async () => {
      const p = await page();
      await p.run(async () => {
        const root = await navigator.storage.getDirectory();
        window.folderParent = await root.getDirectoryHandle('导出位置', { create: true });
        window.showDirectoryPicker = async () => window.folderParent;
      });
      await p.click('[data-tab="entry"]'); await p.click('#exportData');
      await until(() => p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey));
      await p.run(async () => {
        window.exportedDirectory = await window.folderParent.getDirectoryHandle('天道酬勤');
        const versions = await window.exportedDirectory.getDirectoryHandle('版本');
        for await (const version of versions.values()) { window.internalDirectory = await version.getDirectoryHandle('日期'); break; }
        window.fullFolderReads = 0;
        const originalRead = TianDaoFolder.readDirectory;
        TianDaoFolder.readDirectory = async (...args) => { window.fullFolderReads++; return originalRead(...args); };
        window.showDirectoryPicker = async () => window.internalDirectory;
      });
      await p.click('#changeFolderPath');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => window.fullFolderReads), 0, 'changing paths only resolves the root and checks its manifest');
      assert.equal(await p.run(() => document.getElementById('folderUpdateLocation').textContent), '更新位置：天道酬勤');
      await p.click('#exportData');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查文件夹更新'));
      assert.equal(await p.run(() => window.fullFolderReads), 1);
      assert.equal(await p.run(async () => {
        try { await window.exportedDirectory.getDirectoryHandle('天道酬勤'); return true; }
        catch (error) { if (error.name === 'NotFoundError') { return false; } throw error; }
      }), false, 'exporting inside an existing root offers an update instead of nesting another folder');
      await p.click('#detailClose');
      await p.run(() => { window.showDirectoryPicker = async () => window.folderParent; });
      await p.click('#changeImportFolderPath');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      assert.equal(await p.run(() => document.getElementById('folderImportLocation').textContent), '导入位置：天道酬勤');
      await p.click('#detailClose');
      await p.run(async data => {
        window.siblingDirectory = await window.folderParent.getDirectoryHandle('同级另一份', { create: true });
        await TianDaoFolder.writeDirectory(window.siblingDirectory, data, 'initial');
      }, await p.state());
      await p.click('#changeFolderPath');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => document.getElementById('folderUpdateLocation').textContent), '更新位置：天道酬勤');
      assert.equal((await p.state()).notifications.some(item => item.text.includes('多个天道酬勤目录')), true);
      await p.run(() => { window.showDirectoryPicker = async () => window.siblingDirectory; });
      await p.click('#changeFolderPath');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(() => document.getElementById('folderUpdateLocation').textContent), '更新位置：同级另一份');
      assert.equal(await p.run(() => document.getElementById('folderImportLocation').textContent), '导入位置：天道酬勤');
      await p.close();
    });

    await t.test('selected folder dates import without changing unselected attributes, points or skill baselines', async () => {
      const p = await page();
      await folderSetup(p);
      const before = await p.state();
      const incoming = structuredClone(before);
      incoming.host.name = '不应导入的宿主'; incoming.points.attribute = 99; incoming.skills[0].hours = 999;
      incoming.notes = []; incoming.noteCompletions = []; incoming.notifications = [];
      incoming.entries = ['2026-11-13', '2026-11-14'].map((date, index) => ({ id: 'folder-' + index, date, startDate: date, endDate: date,
        start: 60, end: 120, category: '阅读', activity: '按日期导入', level: 'INFO' }));
      await p.run(async incoming => { await TianDaoFolder.writeDirectory(window.folderRoot, incoming, 'source'); }, incoming);
      for (let attempt = 0; attempt < 2; attempt++) {
        await p.click('[data-tab="entry"]'); await p.click('#importBtn');
        await until(() => p.run(() => !!document.querySelector('[data-folder-select="none"]')));
        await p.click('[data-folder-select="none"]');
        assert.equal(await p.run(() => document.getElementById('detailFolderAction').disabled), true);
        await p.run(() => Array.from(document.querySelectorAll('.folder-document')).find(item => item.textContent.includes('2026-11-14')).querySelector('input').click());
        await p.click('#detailFolderAction');
        await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查导入数据'));
        assert.equal(await p.run(() => !!document.querySelector('input[name="backupImportMode"][value="replace"]')), false);
        await p.click('#detailUploadImport');
        assert.equal(await p.visible('detailModal'), false);
      }
      const saved = await p.state();
      assert.equal(saved.entries.length, 1);
      assert.equal(saved.entries[0].date, '2026-11-14');
      assert.deepEqual(saved.host, before.host); assert.deepEqual(saved.points, before.points); assert.deepEqual(saved.skills, before.skills);
      assert.deepEqual(saved.notes, before.notes);
      await p.click('#importBtn');
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      await p.click('#detailFolderAction');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查导入数据'));
      await p.click('input[name="backupImportMode"][value="replace"]');
      await p.click('#detailUploadImport');
      assert.equal((await p.state()).host.name, incoming.host.name);
      assert.equal((await p.state()).entries.length, 2);
      await p.close();
    });

    await t.test('folder failures never claim success and damaged documents remain excluded from partial import', async () => {
      const p = await page(); await folderSetup(p);
      await p.run(() => { window.folderRoot.control.failAt = 2; });
      await p.click('[data-tab="entry"]'); await p.click('#exportData');
      await until(async () => !await p.visible('detailModal'));
      assert.equal(await p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey), false);
      await p.run(async data => {
        window.folderRoot = window.makeTestDirectory('损坏备份');
        await TianDaoFolder.writeDirectory(window.folderRoot, data, 'source');
        const version = await (await window.folderRoot.getDirectoryHandle('版本')).getDirectoryHandle('source');
        (await version.getFileHandle('属性.json')).contents = '{broken';
      }, await p.state());
      await p.click('#importBtn');
      await until(() => p.run(() => !!document.querySelector('.folder-document.invalid')));
      assert.equal(await p.run(() => document.querySelector('.folder-document.invalid input').disabled), true);
      await p.click('#detailFolderAction');
      await until(() => p.run(() => document.getElementById('detailTitle').textContent === '检查导入数据'));
      assert.equal(await p.run(() => !!document.querySelector('input[value="replace"]')), false);
      await p.click('#detailFolderBack');
      assert.equal(await p.run(() => !!document.querySelector('.folder-document.invalid')), true);
      await p.close();
    });

    await t.test('folder ZIP export and directory file input work without directory picker support', async () => {
      const p = await page();
      await p.run(() => {
        window.showDirectoryPicker = undefined;
        HTMLAnchorElement.prototype.click = function () { window.folderDownloadName = this.download; };
      });
      await p.click('[data-tab="entry"]'); await p.click('#exportData');
      await until(() => p.run(() => !!window.folderDownloadName));
      assert.equal(await p.run(() => window.folderDownloadName), '天道酬勤.zip');
      assert.equal(await p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey), false);
      await p.run(() => { document.getElementById('importFolderFiles').click = function () {}; });
      await p.click('#importBtn');
      await p.run(data => {
        const bundle = TianDaoFolder.packageFiles(data, 'source');
        const transfer = new DataTransfer();
        for (const [path, text] of bundle.files) {
          const file = new File([text], path.split('/').at(-1), { type: 'application/json' });
          Object.defineProperty(file, 'webkitRelativePath', { value: '备份/' + path });
          transfer.items.add(file);
        }
        const input = document.getElementById('importFolderFiles'); input.files = transfer.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, await p.state());
      await until(() => p.run(() => !!document.querySelector('[data-folder-document]')));
      assert.equal(await p.run(() => document.querySelectorAll('.folder-document.invalid').length), 0);
      await p.close();
    });

    await t.test('file backups track success, business changes, and persistent reminder preferences', async () => {
      const p = await page();
      await p.set('backupFormat', 'file', 'change');
      await p.run(() => {
        window.showDirectoryPicker = async () => ({ getFileHandle: async (name, options) => {
          if (!options) { throw new DOMException('Missing', 'NotFoundError'); }
          return { getFile: async () => ({ size: 0 }), createWritable: async () => ({
            write: async value => { window.testBackupFile = value; }, close: async () => {}, abort: async () => {} }) };
        } });
      });
      await p.click('[data-tab="entry"]');
      await p.click('#exportData');
      await p.click('#detailDownloadBackup');
      await until(() => p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey));
      await p.click('#detailClose');
      assert.equal(await p.run(() => document.getElementById('backupStatus').textContent), '当前业务数据已备份到文件');
      await p.set('activity', '备份后的新备注');
      assert.equal(await p.visible('backupReminder'), false, 'drafts do not change the backup status');
      await p.click('#noteSubmit');
      assert.equal(await p.run(() => document.getElementById('backupStatus').textContent), '上次备份后有新改动');
      assert.equal(await p.visible('backupReminder'), true);
      await p.click('#backupReminders');
      await p.reload();
      assert.equal(await p.visible('backupReminder'), false);
      assert.equal(await p.run(() => document.getElementById('backupReminders').checked), false);
      await p.close();
    });

    await t.test('cancelled writes and unconfirmed downloads never claim a successful backup', async () => {
      const p = await page();
      await p.set('backupFormat', 'file', 'change');
      await p.click('[data-tab="entry"]');
      await p.run(() => { window.showDirectoryPicker = async () => { throw new DOMException('Cancelled', 'AbortError'); }; });
      await p.click('#exportData');
      await p.click('#detailDownloadBackup');
      assert.equal(await p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey), false);
      await p.run(() => { window.showDirectoryPicker = undefined; HTMLAnchorElement.prototype.click = function () {}; });
      await p.click('#detailDownloadBackup');
      await until(() => p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.pendingDownload, storageKey));
      assert.equal(await p.run(key => !!JSON.parse(localStorage.getItem(key + '.backup-status'))?.lastSavedAt, storageKey), false);
      await p.click('#detailClose');
      await p.set('activity', '导出预览之后又有修改');
      await p.click('#noteSubmit');
      await p.reload();
      assert.equal(await p.visible('backupDownloadPending'), true);
      await p.click('#backupConfirmDownloaded');
      assert.equal(await p.visible('backupDownloadPending'), false);
      assert.equal(await p.run(() => document.getElementById('backupStatus').textContent), '上次备份后有新改动');
      await p.close();
    });
    await t.test('review searches across dates, restores filters and navigates to the matched day', async () => {
      const p = await page(fixture({ entries: [
        { id: 'cross', date: '2026-11-01', startDate: '2026-11-01', endDate: '2026-11-02', start: 1380, end: 60, category: '编程', activity: '跨日 JavaScript 练习', level: 'INFO' }
      ] }));
      await p.click('[data-tab="review"]');
      await p.set('reviewAnchor', '2026-11-06', 'change');
      await p.set('reviewStart', '2026-11-02', 'change');
      await p.set('reviewEnd', '2026-11-02', 'change');
      await p.set('reviewSkill', 'name:编程', 'change');
      await p.set('reviewQuery', 'javascript 练习');
      await until(() => p.run(() => document.getElementById('reviewCount').textContent.includes('找到 1 条')));
      assert.equal(await p.run(() => document.getElementById('reviewChart').children.length), 7);
      assert.equal(await p.run(() => document.getElementById('reviewSummary').textContent.includes('1.00 h')), true);
      await p.reload();
      assert.equal(await p.value('reviewQuery'), 'javascript 练习');
      assert.equal(await p.value('reviewSkill'), 'name:编程');
      assert.equal((await p.state()).ui.activeTab, 'review');
      await p.click('[data-review-key="entry:cross"]');
      assert.equal((await p.state()).viewDate, '2026-11-02');
      assert.equal((await p.state()).ui.activeTab, 'timeline');
      await p.close();
    });

    await t.test('review paginates notes, escapes their text and fits mobile screens', async () => {
      const data = fixture({ notes: Array.from({ length: 55 }, (_, id) => ({ id: 'result-' + id,
        date: '2026-11-02', createdAt: '2026-11-02T08:00:00Z', text: '<img src=x onerror=alert(1)> 备注 ' + id })) });
      const p = await page(data);
      await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await p.click('[data-tab="review"]');
      await p.set('reviewPeriod', 'month', 'change');
      await p.set('reviewAnchor', '2024-02-15', 'change');
      assert.equal(await p.run(() => document.getElementById('reviewChart').children.length), 29);
      assert.equal(await p.run(() => document.querySelectorAll('.review-result').length), 50);
      assert.equal(await p.run(() => document.querySelectorAll('#reviewResults img').length), 0);
      assert.equal(await p.run(() => document.documentElement.scrollWidth <= innerWidth), true);
      await p.click('#reviewNext');
      assert.equal(await p.run(() => document.querySelectorAll('.review-result').length), 5);
      await p.set('reviewStart', '2026-11-03', 'change');
      await p.set('reviewEnd', '2026-11-02', 'change');
      assert.equal(await p.run(() => document.getElementById('reviewCount').textContent.includes('开始日期不能晚于结束日期')), true);
      await p.click('#reviewClear');
      assert.equal(await p.run(() => document.querySelectorAll('.review-result').length), 50);
      await p.close();
    });
    await t.test('independent UI snapshots and business commits synchronize across real tabs', async () => {
      const p = await page();
      const other = await p.newTab();
      await p.click('[data-tab="entry"]');
      await p.set('activity', '跨标签页草稿');
      await until(async () => await other.value('activity') === '跨标签页草稿');
      await other.click('#noteSubmit');
      await until(async () => await p.value('activity') === '');
      assert.equal((await p.state()).notes.filter(note => note.text === '跨标签页草稿').length, 1);
      await other.close();
      await p.reload();
      assert.equal(await p.value('activity'), '');
      assert.equal((await p.state()).notes.length, 4);
      await p.close();
    });

    await t.test('successful commits invalidate stale drafts even when UI writes fail', async () => {
      const p = await page();
      await p.set('skillName', '保存后清除草稿');
      await p.failWrites(storageKey + '.ui');
      await p.submit('skillForm');
      await p.reload();
      assert.equal(await p.value('skillName'), '');
      assert.equal((await p.state()).skills.filter(skill => skill.name === '保存后清除草稿').length, 1);
      await p.close();
    });
    await t.test('clipboard fallback remains usable inside the focused export dialog', async () => {
      const p = await page();
      await p.set('backupFormat', 'file', 'change');
      await p.run(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
        document.execCommand = command => {
          if (command !== 'copy') { return false; }
          window.copiedExport = document.activeElement.value;
          return document.getElementById('detailModal').contains(document.activeElement);
        };
      });
      await p.click('[data-tab="entry"]');
      await p.click('#exportData');
      await p.click('#detailCopyBackup');
      assert.equal(await p.run(() => JSON.parse(window.copiedExport).notes.length), 3);
      assert.equal(await p.visible('detailModal'), true);
      await p.close();
    });
    assert.deepEqual(client.errors, [], 'no uncaught application errors');
  } finally {
    if (client) { client.close(); }
    if (browser.pid && browser.exitCode === null && browser.signalCode === null) {
      const exited = once(browser, 'exit');
      browser.kill();
      await exited;
    }
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    assert.equal(path.dirname(profile), path.resolve(os.tmpdir()));
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
