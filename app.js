/* 天道酬勤 · 系统面板
 * 纯前端外挂面板：标签页容器 + 时间账本 + 任务系统 + 提示系统。
 * 所有数据仅保存在本机浏览器 localStorage，宿主可随时导入 / 导出。
 */
(function () {
  'use strict';

  /* ---------- 常量 ---------- */
  var APP_VERSION = '0.2'; // 开发者代码版本：用于识别是否有新增主线任务
  var practicePrefix = window.PracticeLink ? window.PracticeLink.storagePrefix : '';
  var STORAGE_KEY = practicePrefix + 'tiandao.state.v2';
  var STORAGE_BACKUP_KEY = STORAGE_KEY + '.backup';
  var uiStorage = TianDaoStorage.create(function () { return window.localStorage; }, STORAGE_KEY);
  var LEGACY_ENTRIES_KEY = practicePrefix + 'tiandao.entries.v1';
  var LEGACY_FOCUS_KEY = practicePrefix + 'tiandao.focus.v1';
  var LEGACY_NAME_KEY = practicePrefix + 'tiandao.host.v1';
  var GOAL_HOURS = 10000;
  var MAX_MANUAL_SKILL_HOURS = 50000;
  var DAY_MINUTES = 1440;
  var TOAST_DURATION_MS = 4600;
  var TOAST_GAP_MS = 700;
  var DEFAULT_HOST_NAME = '未绑定';
  var HOST_NAME_PLACEHOLDER = '修行者';
  var FORM_DRAFT_FIELDS = {
    skill: ['skillName', 'skillMode', 'skillLevel', 'skillHours'],
    sideQuest: ['sideTitle', 'sideDesc', 'sideRewardAttr', 'sideRewardAchievement']
  };

  var SKILL_LEVELS = [
    { key: 'aware', label: '了解', minHours: 20, locked: false },
    { key: 'beginner', label: '入门', minHours: 300, locked: false },
    { key: 'familiar', label: '熟悉', minHours: 1000, locked: false },
    { key: 'proficient', label: '掌握', minHours: 5000, locked: false },
    { key: 'mastery', label: '精通', minHours: 10000, locked: false },
    { key: 'grandmaster', label: '宗师', minHours: 100000, locked: true },
    { key: 'perfection', label: '圆满', minHours: 2000000, locked: true },
    { key: 'supernatural', label: '神通', minHours: 10000000, locked: true }
  ];

  var ATTRIBUTE_ENHANCEMENTS = {
    weight: { label: '体重', cost: 1 },
    status: { label: '状态', cost: 10 },
    property: { label: '财产', cost: 100 },
    edu: { label: '修为', cost: 10000 },
    talent: { label: '天赋', cost: 100000 }
  };
  var MAIN_QUEST_CLUES = [
    '向幕后黑手提供两万五千亿资金',
    '注册成为「公论」与会者，并获得五十万贡献点',
    '使「公论」活跃注册用户达到八十亿'
  ];
  var MAIN_QUEST_TOTAL_LABEL = 'TREE(3)';

  var MEMORY_REMINDER = {
    id: 'system-memory-reminder', title: '记忆',
    desc: [
      '在随时可以搜索和问 AI 的时代，值得花精力装进大脑的知识只有三类：紧急时刻来不及查的、作为“思维索引”帮你决定该查什么的、以及构成你个人表达与判断底色的。',
      '一、保命与应急常识（断网、慌乱时必须秒级反应）',
      '个人与亲友底牌： 至少 2 个至亲的手机号、自己与家人的身份证号、血型、严重过敏史及基础病史。手机没电或丢失时，这些信息能救命。',
      '核心急救动作： 成人心肺复苏（CPR）的按压位置、深度（5-6 厘米）和频率（100-120 次/分）；海姆立克急救法的操作手法；灭火器口诀（提、拔、握、压）；烧烫伤“冲脱泡盖送”的顺序。',
      '基础避险原则： 火灾浓烟中低姿弯腰而非盲目跳楼；遇到踩踏时的护胸姿势；溺水、触电时先确保自身安全再施救的底线。',
      '二、思维骨架与高频工具（知道“有什么”，才知道“查什么”）',
      '心算与数量级直觉： 常用乘法与百分比估算、复利估算的 72 法则（72 除以年化收益率 ≈ 本金翻倍年数）、常用单位换算（公里/英里、摄氏/华氏、斤/千克）。更重要的是对宏观数字有量级感（比如一个城市的人口、一台车的重量、一笔钱的购买力），这能帮你瞬间识破离谱的假新闻和骗局。',
      '逻辑与认知偏差清单： 熟记最常见的逻辑谬误（稻草人、滑坡谬误、偷换概念）和认知陷阱（幸存者偏差、沉没成本、确认偏误）。遇到争论或做重大决策时，大脑能自动弹出警报。',
      '粗略的时空坐标系： 中国主要朝代和世界史关键节点的先后顺序（知道“谁在谁前面”即可，不必背具体年份），以及中国主要省份、世界各大洲、核心海峡和主要国家的大致相对位置。这是理解新闻、历史和商业信息的底层地图。',
      '三、语言与审美底色（外包给工具就失去了个人质感）',
      '母语的“高精度词库”： 不必盲目背诵整本唐诗三百首，但应该背下二三十首真正打动你的诗词、经典名句或散文段落，以及精准的成语。当你看到壮阔风景、经历情绪波动或需要一针见血地表达观点时，脑中直接浮现的句子决定了你的表达深度。',
      '外语的核心高频词： 如果需要用到英语或其他外语，最核心的 2000-3000 个高频词和基础句型必须内化。凡是每读一句都要停下来查词典的语言，都无法形成流畅的思考。',
      '四、个人生活与人际底线（决定日常运转的流畅度）',
      '数字安全主钥匙： 密码管理器的唯一主密码、核心银行卡密码，以及重要账号的应急恢复路径。',
      '核心圈层的关键信息： 父母、伴侣、挚友的生日、饮食忌口、核心雷区与偏好。这些细节记在心里比记在备忘录里更有温度。',
      '自己的行为熔断机制： 三到五条写死在脑子里的个人原则（例如：大额消费前强制冷静 24 小时、情绪上头时不发消息、绝不触碰的财务或人际红线）。',
      '记忆的本质不是把大脑当成硬盘去存海量冷数据，而是把大脑打造成一块高速缓存——只放那些高频调用、关键时刻能救命、或者能帮你更快索引外部世界的核心模块。'
    ].join('\n\n'),
    status: 'open', rewardAttr: 1, rewardAchievement: 1, completionCount: 0
  };

  /* 主线任务指引：由开发者自定义，与上面的线索一一对应；留空则提示「暂无提示」。 */
  var MAIN_QUEST_GUIDES = [
    '',
    '',
    ''
  ];
  /* 主线祝福：偏向修行最终达到的境界、成就与结果。 */
  var MAIN_QUEST_BLESSINGS = [
    '大道长青', '仙道永昌', '长生久视', '早证混元', '法脉绵延', '道统永存',
    '香火鼎盛', '万世不衰', '气运如龙', '鸿运齐天', '造化无穷',
    '威震八荒', '名动九州', '万法不侵', '脚踏星河'
  ];

  /* 支线祝福：偏向执行任务过程中的状态、机缘与顺利。 */
  var SIDE_QUEST_BLESSINGS = [
    '道运绵长', '道心通明', '道途坦荡', '心魔退散', '灵台清明', '机缘不断', '福缘深厚',
    '逢凶化吉', '遇难成祥', '武运昌隆', '战无不胜', '所向披靡', '诸邪避退'
  ];

  var ZONE_HINTS = [
    { max: 0.2, text: '系统面板顶部：此处显示宿主的系统等级与三种点数，全部由任务与成就结算而来。' },
    { max: 0.5, text: '面板主体区域：在这里补全你的属性、技能与日常记录。' },
    { max: 0.8, text: '面板下半区：宿主的每一次复写都会即时结算，不需要切换标签页刷新。' },
    { max: 1.01, text: '系统提醒：数据仅保存在本机浏览器，清除浏览器数据将导致修行记录丢失。' }
  ];

  /* ---------- 默认状态 ---------- */
  function defaultState() {
    return {
      dataRevision: '',
      entries: [],
      notes: [],
      noteCompletions: [],
      trashEntries: [],
      entryCategory: '',
      focus: '',
      host: {
        name: DEFAULT_HOST_NAME,
        boundAt: '',
        weight: '',
        education: '',
        talent: '',
        property: '',
        status: ''
      },
      skills: [],
      hiddenSkills: [],
      achievements: [],
      hiddenAchievements: [],
      points: { attribute: 0, contribution: 0, achievement: 0 },
      quests: {
        mainRevealed: 0,   // 已解锁的主线线索数
        mainCompleted: 0,  // 已提交完成的主线线索数
        mainProgress: 0,
        mainAccepted: false, // 当前线索是否已「领取」
        lastSeenAppVersion: '0.0',
        side: []
      },
      notifications: [],
      noticeSeenCount: 0,
      ui: {
        skillListCollapsed: false,
        hiddenSkillListCollapsed: false,
        hiddenAchievementListCollapsed: false,
        hiddenSideQuestListCollapsed: false,
        expandedQuestDescriptionIds: [],
        achievementListCollapsed: false,
        logScrollTop: 0,
        noticeScrollTop: 0,
        pageScrollTop: 0,
        tabScrollLeft: 0,
        reviewScrollLeft: 0,
        regressionScrollTop: 0,
        activeTab: 'attr',
        noteFilter: 'pending',
        notePeriod: 'all',
        noteScrollTops: { pending: 0, completed: 0, trash: 0 },
        noteCompleteSkillId: '',
        noteEditDraft: null,
        noteCompleteDraft: null,
        regressionSkillId: '',
        regressionDraft: null,
        nameDraft: null,
        taskSubmitDraft: null,
        formDrafts: {},
        attributeDrafts: {},
        review: { query: '', skill: 'all', kind: 'all', startDate: '', endDate: '', includeTrash: false, period: 'week', anchor: todayStr(), page: 0 },
        timelineZoom: { start: 0, end: DAY_MINUTES },
        timelineCursors: null,
        entryDraft: null
      },
      viewDate: todayStr(),
      firstRun: true
    };
  }

  var lastPrimaryRaw = null;
  var needsPrimaryRestore = false;
  var state = loadState();
  var practice = null;
  var backupStatus = loadBackupStatus();
  var currentBackupFingerprint = TianDaoBackupStatus.fingerprint(state);
  var DEBUG_HOST_NAME = '马军健';
  var debugEnabled = state.host.name === DEBUG_HOST_NAME;
  var debugRecords = [];
  var debugRecordIndex = 0;
  var debugSessionStartedAt = performance.now();
  var persistedSnapshot = cloneState(state);
  var skillListCollapsed = false;
  var hiddenSkillListCollapsed = false;
  var hiddenAchievementListCollapsed = false;
  var hiddenSideQuestListCollapsed = false;
  var achievementListCollapsed = false;
  var timelineZoom = { start: 0, end: DAY_MINUTES, anchor: null };
  var timelineCursors = normalizeTimelineCursors(null);
  var renderedTimelineBlanks = [];
  var pendingBlankRange = null;
  var pendingEntryEdit = null;
  var editingEntryId = null;
  var entryStartSecond = null;
  var entryEndSecond = null;
  var toastQueue = [];
  var toastTimer = null;
  var toastNextStartAt = 0;
  var backupCopyText = '';
  var backupFilename = '';
  var backupSession = 0;
  var backupBusy = false;
  var pendingImport = null;
  var pendingFileUpdate = null;
  var pendingFolderImport = null;
  var pendingFolderUpdate = null;
  var folderUpdateCheck = null;
  var folderReadTimer = null;
  var lastFolderPreview = null;
  var importMode = 'merge';
  var importReadVersion = 0;
  var pendingNoteId = null;
  var pendingNoteEdit = null;
  var logTrashOpen = false;
  var detailView = null;
  var restoringUi = false;

  function syncCollapseState() {
    var ui = state.ui || {};
    skillListCollapsed = ui.skillListCollapsed === true;
    hiddenSkillListCollapsed = ui.hiddenSkillListCollapsed === true;
    hiddenAchievementListCollapsed = ui.hiddenAchievementListCollapsed === true;
    hiddenSideQuestListCollapsed = ui.hiddenSideQuestListCollapsed === true;
    achievementListCollapsed = ui.achievementListCollapsed === true;
    var savedZoom = ui.timelineZoom && typeof ui.timelineZoom === 'object' ? ui.timelineZoom : {};
    var zoomStart = Number(savedZoom.start);
    var zoomEnd = Number(savedZoom.end);
    if (Number.isFinite(zoomStart) && Number.isFinite(zoomEnd) && zoomEnd - zoomStart >= 60) {
      timelineZoom.start = Math.max(0, Math.min(DAY_MINUTES - 60, zoomStart));
      timelineZoom.end = Math.min(DAY_MINUTES, Math.max(timelineZoom.start + 60, zoomEnd));
    }
    timelineCursors = normalizeTimelineCursors(ui.timelineCursors, timelineZoom);
    if (!ui.timelineCursors) {
      timelineCursors.start.ratio = timelineZoom.start / DAY_MINUTES;
      timelineCursors.end.ratio = timelineZoom.end / DAY_MINUTES;
      timelineCursors.start.rangeRatio = timelineCursors.start.ratio;
      timelineCursors.end.rangeRatio = timelineCursors.end.ratio;
    }
    var range = timelineZoomFromCursors();
    timelineZoom.start = range.start;
    timelineZoom.end = range.end;
    ui.timelineZoom = { start: range.start, end: range.end };
    ui.timelineCursors = normalizeTimelineCursors(timelineCursors);
  }

  function persistCollapseState() {
    Object.assign(state.ui, {
      skillListCollapsed: skillListCollapsed,
      hiddenSkillListCollapsed: hiddenSkillListCollapsed,
      hiddenAchievementListCollapsed: hiddenAchievementListCollapsed,
      hiddenSideQuestListCollapsed: hiddenSideQuestListCollapsed,
      achievementListCollapsed: achievementListCollapsed,
      logScrollTop: state.ui.logScrollTop,
      noticeScrollTop: state.ui.noticeScrollTop,
      pageScrollTop: state.ui.pageScrollTop,
      activeTab: state.ui.activeTab,
      noteFilter: state.ui.noteFilter,
      timelineZoom: { start: timelineZoom.start, end: timelineZoom.end },
      timelineCursors: normalizeTimelineCursors(timelineCursors),
      entryDraft: state.ui.entryDraft
    });
    persistUi();
  }

  syncCollapseState();

  var el = {};
  [
    'toastStack', 'userVersion', 'pAch', 'pContrib', 'pAttr', 'tabbar', 'debugTab', 'debugView', 'debugClear', 'debugCopy',
    'polishFloat', 'polishFloatLabel', 'polishFloatFill', 'polishFloatPercent', 'polishBlock',
    'attrSkillSummary', 'attrAchSummary', 'skillListToggle', 'achListToggle', 'skillCard', 'achCard',
    'hostName', 'todayFilled', 'todayMissing', 'totalHours', 'skillCount', 'focusCategory',
    'nameModal', 'nameInput', 'nameConfirm', 'nameCancel',
    'confirmModal', 'confirmMessage', 'confirmCancel', 'confirmAccept',
    'noteCompleteModal', 'noteCompleteForm', 'noteCompleteText', 'noteCompleteSkill', 'noteCompleteHours', 'noteCompleteCancel', 'noteCompleteAccept', 'noteCompleteEmpty', 'noteCompleteAddSkill',
    'regressionForm', 'regressionHours', 'regressionSkill', 'regressionSubmit', 'regressionView', 'regressionCountLabel',
    'noteEditModal', 'noteEditForm', 'noteEditMeta', 'noteEditInput', 'noteEditCancel', 'noteEditSave',
    'taskSubmitModal', 'taskSubmitTitle', 'taskSubmitBody', 'taskProgress', 'taskProgressRuler', 'taskProgressFill', 'taskProgressCursor', 'taskProgressPreviousCursor', 'taskSubmitCancel', 'taskSubmitConfirm',
    'detailModal', 'detailTitle', 'detailBody', 'detailClose', 'detailFillBlank', 'detailAchievementToggle',
    'detailCopyBackup', 'detailDownloadBackup', 'detailUpdateBackup', 'detailPasteImport', 'detailUploadImport', 'detailChooseImport', 'detailTrashClear',
    'backupFormat', 'backupLocationHint', 'updateFolder', 'folderPathControl', 'folderUpdateLocation', 'viewFolderPath', 'changeFolderPath',
    'folderImportPathControl', 'folderImportLocation', 'viewImportFolderPath', 'changeImportFolderPath',
    'importFolderFiles', 'detailFolderBack', 'detailFolderAction',
    'focusLabel', 'focusPercent', 'focusFill', 'focusHint',
    'attrWeight', 'attrEdu', 'attrTalent', 'attrProperty', 'attrStatus',
    'polishPercent', 'polishFill',
    'skillForm', 'skillName', 'skillMode', 'skillLevelWrap', 'skillLevel',
    'skillHoursWrap', 'skillHours', 'skillList', 'hiddenSkillsBlock', 'hiddenSkillList', 'hiddenSkillToggle',
    'achList', 'hiddenAchievementsBlock', 'hiddenAchievementList', 'hiddenAchievementToggle',
    'entryForm', 'entryActions', 'entrySubmit', 'noteSubmit', 'noteFilter', 'notePeriod', 'notePeriodNav', 'prevNotePeriod', 'nextNotePeriod',
    'noteRangeLabel', 'noteCountLabel', 'noteView', 'copyNotes', 'clearNotes', 'logTrash', 'logEntryTooltip', 'startDate', 'startTime', 'endDate', 'endTime', 'category', 'activity',
    'level', 'prevDay', 'nextDay', 'viewDate', 'timeline', 'timelineRuler', 'timelineNoteMarkers', 'timelineStartCursor', 'timelineEndCursor', 'timelineAxis', 'coverageFill',
    'coverageHint', 'logDateLabel', 'logView', 'copyLog', 'exportData',
    'importBtn', 'importFile', 'resetAll', 'clearDay', 'catList',
    'backupStatus', 'backupLastSaved', 'backupReminders', 'backupReminder', 'backupRemindExport', 'backupReminderDismiss',
    'backupDownloadPending', 'backupDownloadMessage', 'backupConfirmDownloaded',
    'reviewPeriod', 'reviewAnchor', 'reviewSkill', 'reviewRange', 'reviewSummary', 'reviewChart', 'reviewQuery', 'reviewKind',
    'reviewStart', 'reviewEnd', 'reviewTrash', 'reviewClear', 'reviewCount', 'reviewResults', 'reviewPrevious', 'reviewNext', 'reviewPage',
    'mainQuestBody', 'sideQuestForm', 'sideTitle', 'sideDesc', 'sideRewardAttr', 'sideRewardAchievement',
    'sideQuestsCard', 'sideQuestList',
    'hiddenSideQuestsBlock', 'hiddenSideQuestToggle', 'hiddenSideQuestList', 'noticeView', 'clearNotices',
    'eggMask', 'eggCount', 'eggClose', 'eggPause', 'eggBoost'
  ].forEach(function (id) {
    el[id] = document.getElementById(id);
  });
  var dialogs = TianDaoDialogs.create(function () {
    if (!openCustomSelect) { return false; }
    var trigger = openCustomSelect.trigger;
    closeCustomSelect(openCustomSelect);
    trigger.focus({ preventScroll: true });
    return true;
  });

  /* 单行文本区避免触发浏览器的密码、支付与地址填充入口。 */
  document.addEventListener('input', function (event) {
    if (event.target.matches('textarea.single-line-input')) {
      var value = event.target.value.replace(/[\r\n]/g, '');
      if (value !== event.target.value) { event.target.value = value; }
    }
  }, true);
  document.addEventListener('beforeinput', function (event) {
    if (event.target.matches('textarea.single-line-input') &&
        (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph')) {
      event.preventDefault();
    }
  });
  document.addEventListener('keydown', function (event) {
    if (!event.target.matches('textarea.single-line-input') || event.key !== 'Enter' ||
        event.isComposing || event.keyCode === 229) { return; }
    event.preventDefault();
    var form = event.target.form;
    if (form && ['skillForm', 'sideQuestForm', 'noteCompleteForm', 'regressionForm'].indexOf(form.id) >= 0) {
      if (form.requestSubmit) { form.requestSubmit(); }
      else { form.querySelector('button[type="submit"]').click(); }
    }
  });

  function debugDetails(details) {
    if (details === undefined || details === null) { return ''; }
    if (typeof details === 'string') { return details; }
    try { return JSON.stringify(details); } catch (e) { return String(details); }
  }

  function debugOutputText() {
    if (!debugRecords.length) { return '等待调试记录……'; }
    return debugRecords.map(function (record) {
      var details = debugDetails(record.details);
      return '#' + record.index + ' +' + record.elapsed.toFixed(1) + ' ms ' +
        record.label + ' [' + record.duration.toFixed(2) + ' ms]' +
        (details ? ' ' + details : '');
    }).join('\n');
  }

  function renderDebugPanel() {
    if (!debugEnabled || !el.debugView) { return; }
    el.debugView.textContent = debugOutputText();
    el.debugView.scrollTop = el.debugView.scrollHeight;
  }

  function debugStepStart() {
    return debugEnabled ? performance.now() : 0;
  }

  function debugStepEnd(label, startedAt, details) {
    if (!debugEnabled || !startedAt) { return; }
    var now = performance.now();
    debugRecords.push({
      index: ++debugRecordIndex,
      elapsed: now - debugSessionStartedAt,
      label: label,
      duration: now - startedAt,
      details: details
    });
    renderDebugPanel();
  }

  function syncDebugAccess() {
    var enabled = state.host.name === DEBUG_HOST_NAME;
    if (enabled && !debugEnabled) {
      debugRecords = [];
      debugRecordIndex = 0;
      debugSessionStartedAt = performance.now();
    }
    debugEnabled = enabled;
    el.debugTab.classList.toggle('hidden', !enabled);
    document.getElementById('tab-debug').classList.toggle('hidden', !enabled);
    if (!enabled && state.ui.activeTab === 'debug') {
      state.ui.activeTab = 'attr';
      applyActiveTabView('attr');
    }
    if (enabled) { renderDebugPanel(); }
  }

  el.debugClear.addEventListener('click', function () {
    if (!debugEnabled) { return; }
    debugRecords = [];
    debugRecordIndex = 0;
    debugSessionStartedAt = performance.now();
    renderDebugPanel();
  });

  el.debugCopy.addEventListener('click', function () {
    if (!debugEnabled) { return; }
    var text = debugOutputText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('调试记录已复制。', { level: 'SYSTEM' });
      }).catch(function () {
        toast('复制失败，请手动选择调试记录。', { level: 'WARN' });
      });
      return;
    }
    var copyArea = document.createElement('textarea');
    copyArea.value = text;
    copyArea.setAttribute('readonly', 'readonly');
    copyArea.style.position = 'fixed';
    copyArea.style.opacity = '0';
    document.body.appendChild(copyArea);
    copyArea.select();
    var copied = false;
    try { copied = document.execCommand('copy'); } catch (e) { copied = false; }
    document.body.removeChild(copyArea);
    toast(copied ? '调试记录已复制。' : '复制失败，请手动选择调试记录。', { level: copied ? 'SYSTEM' : 'WARN' });
  });

  /* ---------- 自定义下拉：保留原生 select 作为真实值源 ---------- */
  var customSelects = [];
  var openCustomSelect = null;

  function selectedOption(select) {
    return select.options[select.selectedIndex] || select.options[0];
  }

  function syncCustomSelect(item) {
    var option = selectedOption(item.select);
    item.trigger.textContent = option ? option.textContent : '暂无选项';
    item.trigger.disabled = !item.select.options.length;
    item.list.innerHTML = '';
    Array.prototype.forEach.call(item.select.options, function (selectOption, index) {
      var optionButton = document.createElement('button');
      optionButton.type = 'button';
      optionButton.className = 'custom-select-option';
      optionButton.setAttribute('role', 'option');
      optionButton.setAttribute('aria-selected', selectOption.selected ? 'true' : 'false');
      optionButton.disabled = selectOption.disabled;
      optionButton.dataset.index = String(index);
      optionButton.textContent = selectOption.textContent;
      item.list.appendChild(optionButton);
    });
  }

  function closeCustomSelect(item) {
    if (!item) { return; }
    item.shell.classList.remove('open');
    item.shell.classList.remove('open-up');
    item.list.style.maxHeight = '';
    item.trigger.setAttribute('aria-expanded', 'false');
    if (openCustomSelect === item) { openCustomSelect = null; }
  }

  function openSelectOptions(item) {
    if (!item.select.options.length) { return; }
    if (openCustomSelect && openCustomSelect !== item) { closeCustomSelect(openCustomSelect); }
    item.shell.classList.add('open');
    var rect = item.trigger.getBoundingClientRect();
    var menuHeight = item.list.scrollHeight;
    var spaceBelow = window.innerHeight - rect.bottom - 8;
    var spaceAbove = rect.top - 8;
    if (item.select === el.noteCompleteSkill) {
      var bounds = el.noteCompleteForm.getBoundingClientRect();
      spaceBelow = Math.max(0, Math.min(spaceBelow, bounds.bottom - rect.bottom - 10));
      spaceAbove = Math.max(0, Math.min(spaceAbove, rect.top - bounds.top - 10));
    }
    var opensUp = spaceBelow < menuHeight && spaceAbove > spaceBelow;
    var availableSpace = opensUp ? spaceAbove : spaceBelow;
    item.shell.classList.toggle('open-up', opensUp);
    item.list.style.maxHeight = Math.max(0, Math.min(menuHeight, availableSpace)) + 'px';
    item.trigger.setAttribute('aria-expanded', 'true');
    openCustomSelect = item;
  }

  function setupCustomSelects() {
    Array.prototype.forEach.call(document.querySelectorAll('select'), function (select) {
      var shell = document.createElement('div');
      shell.className = 'custom-select';
      select.parentNode.insertBefore(shell, select);
      shell.appendChild(select);

      var trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'custom-select-trigger';
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-controls', select.id + '-options');

      var list = document.createElement('div');
      list.className = 'custom-select-options';
      list.id = select.id + '-options';
      list.setAttribute('role', 'listbox');
      shell.appendChild(trigger);
      shell.appendChild(list);

      var item = { select: select, shell: shell, trigger: trigger, list: list };
      customSelects.push(item);
      select.classList.add('custom-select-native');
      syncCustomSelect(item);

      trigger.addEventListener('click', function () {
        if (shell.classList.contains('open')) { closeCustomSelect(item); }
        else { openSelectOptions(item); }
      });
      trigger.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') { closeCustomSelect(item); return; }
        if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
          event.preventDefault();
          openSelectOptions(item);
          var selected = list.querySelector('[aria-selected="true"]') || list.querySelector('button:not(:disabled)');
          if (selected) { selected.focus({ preventScroll: true }); }
        }
      });
      list.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') { event.preventDefault(); closeCustomSelect(item); trigger.focus(); return; }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(event.key) < 0) { return; }
        event.preventDefault();
        var options = Array.from(list.querySelectorAll('button:not(:disabled)'));
        var index = options.indexOf(document.activeElement);
        if (event.key === 'Home') { index = 0; }
        else if (event.key === 'End') { index = options.length - 1; }
        else { index = (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length; }
        if (options[index]) { options[index].focus(); }
      });
      list.addEventListener('click', function (event) {
        var optionButton = event.target.closest('.custom-select-option');
        if (!optionButton || optionButton.disabled) { return; }
        select.selectedIndex = Number(optionButton.dataset.index);
        select.dispatchEvent(new Event('change', { bubbles: true }));
        syncCustomSelect(item);
        closeCustomSelect(item);
        trigger.focus();
      });
      select.addEventListener('change', function () {
        syncCustomSelect(item);
        closeCustomSelect(item);
      });
    });
  }

  function syncCustomSelects() {
    customSelects.forEach(syncCustomSelect);
  }

  document.addEventListener('click', function (event) {
    if (openCustomSelect && !openCustomSelect.shell.contains(event.target)) {
      closeCustomSelect(openCustomSelect);
    }
  });

  /* ---------- 存储 ---------- */
  function loadState() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      lastPrimaryRaw = raw;
      if (raw) {
        var parsed = JSON.parse(raw);
        if (!isImportableState(parsed)) { throw new Error('invalid primary state'); }
        var primaryState = mergeDefaults(parsed);
        if (!preservesImportedArrays(parsed, primaryState)) { throw new Error('invalid primary state'); }
        // 旧记录缺少标识时只迁移一次，确保下次仍能定位同一条记录及其草稿。
        function missingId(item) { return typeof item.id !== 'string' || !item.id; }
        needsPrimaryRestore = [parsed.entries, parsed.notes, parsed.skills, parsed.achievements, parsed.quests.side]
          .some(function (list) { return list && list.some(missingId); }) ||
          (parsed.trashEntries || []).some(function (item) { return missingId(item.entry); });
        return applySavedUi(primaryState);
      }
    } catch (e) { /* fall through to legacy / default */ }

    try {
      var backupRaw = window.localStorage.getItem(STORAGE_BACKUP_KEY);
      if (backupRaw) {
        var backupState = JSON.parse(backupRaw);
        if (!isImportableState(backupState)) { throw new Error('invalid backup state'); }
        var normalizedBackup = mergeDefaults(backupState);
        if (!preservesImportedArrays(backupState, normalizedBackup)) { throw new Error('invalid backup state'); }
        needsPrimaryRestore = true;
        return applySavedUi(normalizedBackup);
      }
    } catch (e) { /* fall through to legacy / default */ }

    // 兼容旧版本（v1）数据，做一次性迁移
    var fresh = defaultState();
    var hasLegacyState = false;
    try {
      var legacyEntries = window.localStorage.getItem(LEGACY_ENTRIES_KEY);
      var legacyFocus = window.localStorage.getItem(LEGACY_FOCUS_KEY);
      var legacyHost = window.localStorage.getItem(LEGACY_NAME_KEY);
      if (legacyEntries) { fresh.entries = JSON.parse(legacyEntries); hasLegacyState = true; }
      if (legacyFocus) { fresh.focus = JSON.parse(legacyFocus); hasLegacyState = true; }
      if (legacyHost) { fresh.host.name = JSON.parse(legacyHost); hasLegacyState = true; }
    } catch (e) { /* ignore malformed legacy data */ }
    var migrated = mergeDefaults(fresh);
    migrated.firstRun = !hasLegacyState;
    return migrated;
  }

  function normalizeEntry(item) {
    if (!item || typeof item !== 'object' || typeof item.category !== 'string' || typeof item.activity !== 'string') { return null; }
    var startDate = typeof item.startDate === 'string' ? item.startDate : item.date;
    var endDate = typeof item.endDate === 'string' ? item.endDate : startDate;
    var start = Number(item.start);
    var end = Number(item.end);
    if (!isValidDateString(startDate) || !isValidDateString(endDate) || !Number.isFinite(start) || !Number.isFinite(end) ||
        start < 0 || start >= DAY_MINUTES || end < 0 || end > DAY_MINUTES || dateTimeStamp(endDate, end) < dateTimeStamp(startDate, start)) { return null; }
    return Object.assign({}, item, {
      id: typeof item.id === 'string' && item.id ? item.id : uid(),
      date: startDate, startDate: startDate, endDate: endDate, start: start, end: end,
      createdAt: typeof item.createdAt === 'string' && Number.isFinite(Date.parse(item.createdAt)) ? item.createdAt : '',
      level: ['INFO', 'TRAIN', 'WARN', 'ERROR'].indexOf(item.level) >= 0 ? item.level : 'INFO'
    });
  }

  function mergeDefaults(parsed) {
    var base = defaultState();
    if (!parsed || typeof parsed !== 'object') { return base; }
    var merged = base;
    merged.dataRevision = typeof parsed.dataRevision === 'string' ? parsed.dataRevision : '';

    function safe(fn) { try { fn(); } catch (e) { /* keep default for this field only */ } }

    safe(function () {
      merged.entries = Array.isArray(parsed.entries) ? parsed.entries.map(normalizeEntry).filter(Boolean) : base.entries;
    });
    safe(function () {
      merged.notes = Array.isArray(parsed.notes) ? parsed.notes.filter(function (item) {
        return item && typeof item === 'object' && typeof item.text === 'string' && item.text.trim() &&
          isValidDateString(item.date) && typeof item.createdAt === 'string' && Number.isFinite(Date.parse(item.createdAt)) &&
          (item.deletedAt === undefined || typeof item.deletedAt === 'string' && Number.isFinite(Date.parse(item.deletedAt)));
      }).map(function (item) {
        return Object.assign({}, item, { id: typeof item.id === 'string' && item.id ? item.id : uid() });
      }) : base.notes;
    });
    safe(function () {
      merged.noteCompletions = Array.isArray(parsed.noteCompletions) ? parsed.noteCompletions.filter(function (item) {
        return item && typeof item.id === 'string' && item.id && typeof item.skillId === 'string' && item.skillId &&
          typeof item.skillName === 'string' && item.skillName.trim() && Number.isFinite(Number(item.hours)) &&
          Number(item.hours) !== 0 && Math.abs(Number(item.hours)) <= MAX_MANUAL_SKILL_HOURS &&
          typeof item.completedAt === 'string' && Number.isFinite(Date.parse(item.completedAt));
      }).map(function (item) { return Object.assign({}, item, { hours: Number(item.hours) }); }) : [];
      merged.trashEntries = Array.isArray(parsed.trashEntries) ? parsed.trashEntries.map(function (item) {
        if (!item || typeof item.id !== 'string' || !item.id || typeof item.deletedAt !== 'string' || !Number.isFinite(Date.parse(item.deletedAt))) { return null; }
        var entry = normalizeEntry(item.entry);
        return entry ? Object.assign({}, item, { entry: entry }) : null;
      }).filter(Boolean) : [];
    });
    safe(function () { merged.entryCategory = typeof parsed.entryCategory === 'string' ? parsed.entryCategory : base.entryCategory; });
    safe(function () { merged.focus = typeof parsed.focus === 'string' ? parsed.focus : base.focus; });
    safe(function () {
      merged.host = Object.assign({}, base.host, (parsed.host && typeof parsed.host === 'object') ? parsed.host : {});
      if (!String(merged.host.name || '').trim()) {
        merged.host.name = DEFAULT_HOST_NAME;
      } else if (merged.host.name === HOST_NAME_PLACEHOLDER && !merged.host.boundAt) {
        // 旧版本把占位称号当成了默认值，升级时恢复为未绑定。
        merged.host.name = DEFAULT_HOST_NAME;
      }
    });
    safe(function () {
      merged.skills = Array.isArray(parsed.skills) ? parsed.skills.filter(function (item) {
        return item && typeof item === 'object' && typeof item.name === 'string' && Number.isFinite(Number(item.hours));
      }).map(function (item) {
        var hoursValue = Number(item.hours);
        return Object.assign({}, item, {
          id: typeof item.id === 'string' && item.id ? item.id : uid(),
          hours: Math.max(0, Math.min(MAX_MANUAL_SKILL_HOURS, hoursValue))
        });
      }) : base.skills;
    });
    safe(function () {
      merged.hiddenSkills = Array.isArray(parsed.hiddenSkills) ? parsed.hiddenSkills.filter(function (item) {
        return typeof item === 'string';
      }) : base.hiddenSkills;
    });
    safe(function () {
      merged.achievements = Array.isArray(parsed.achievements) ? parsed.achievements.filter(function (item) {
        return item && typeof item === 'object' && typeof item.name === 'string' && Number.isFinite(Number(item.points));
      }).map(function (item) {
        var achievement = Object.assign({}, item, {
          id: typeof item.id === 'string' && item.id ? item.id : uid(),
          points: Number(item.points)
        });
        if (achievement.questId === MEMORY_REMINDER.id) {
          achievement.name = MEMORY_REMINDER.title;
          achievement.desc = MEMORY_REMINDER.desc;
        }
        return achievement;
      }) : base.achievements;
    });
    safe(function () {
      merged.hiddenAchievements = Array.isArray(parsed.hiddenAchievements)
        ? parsed.hiddenAchievements.filter(function (item) { return typeof item === 'string'; })
        : base.hiddenAchievements;
    });
    safe(function () {
      var parsedPoints = parsed.points && typeof parsed.points === 'object' ? parsed.points : {};
      merged.points = Object.keys(base.points).reduce(function (points, key) {
        var value = Number(parsedPoints[key]);
        points[key] = Number.isFinite(value) ? value : base.points[key];
        return points;
      }, {});
    });
    safe(function () {
      merged.quests = Object.assign({}, base.quests, (parsed.quests && typeof parsed.quests === 'object') ? parsed.quests : {});
      merged.quests.side = Array.isArray(merged.quests.side) ? merged.quests.side.filter(function (item) {
        return item && typeof item === 'object' && typeof item.title === 'string' &&
          ['open', 'accepted', 'done'].indexOf(item.status) >= 0 &&
          Number.isFinite(Number(item.rewardAttr)) &&
          Number.isFinite(Number(item.rewardAchievement !== undefined ? item.rewardAchievement : item.rewardContrib));
      }).map(function (item) {
        return Object.assign({}, item, {
          id: typeof item.id === 'string' && item.id ? item.id : uid(),
          // 奖励允许为负数，用于记录任务带来的点数扣减。
          rewardAttr: Math.floor(Number(item.rewardAttr)),
          rewardAchievement: Math.floor(Number(item.rewardAchievement !== undefined ? item.rewardAchievement : item.rewardContrib)),
          completionCount: Number.isFinite(Number(item.completionCount))
            ? Math.max(0, Math.floor(Number(item.completionCount)))
            : (item.status === 'done' ? 1 : 0),
          hidden: item.hidden === true
        });
      }) : [];
      var mainTotal = MAIN_QUEST_CLUES.length;
      var revealed = Math.max(0, Math.min(mainTotal, Math.floor(Number(merged.quests.mainRevealed) || 0)));
      var completed = Math.max(0, Math.min(mainTotal, Math.floor(Number(merged.quests.mainCompleted) || 0)));
      merged.quests.mainRevealed = Math.max(revealed, completed);
      merged.quests.mainCompleted = completed;
      merged.quests.mainAccepted = merged.quests.mainAccepted === true;
      merged.quests.mainProgress = Math.max(0, Math.min(99, Math.floor(Number(merged.quests.mainProgress) || 0)));
      merged.quests.side.forEach(function (item) {
        item.progress = Math.max(0, Math.min(99, Math.floor(Number(item.progress) || 0)));
        if (item.id === MEMORY_REMINDER.id) {
          item.title = MEMORY_REMINDER.title;
          item.desc = MEMORY_REMINDER.desc;
        }
      });
    });
    safe(function () {
      merged.notifications = Array.isArray(parsed.notifications) ? parsed.notifications.filter(function (item) {
        return item && typeof item === 'object' && typeof item.text === 'string' && Number.isFinite(Number(item.ts));
      }).map(function (item) {
        var level = notificationLevel(item.level || inferNotificationLevel(item.text));
        return Object.assign({}, item, { level: level });
      }) : [];
    });
    safe(function () {
      var seenCount = Math.floor(Number(parsed.noticeSeenCount));
      merged.noticeSeenCount = Number.isFinite(seenCount)
        ? Math.max(0, Math.min(seenCount, merged.notifications.length))
        : 0;
    });
    safe(function () {
      var parsedUi = parsed.ui && typeof parsed.ui === 'object' ? parsed.ui : {};
      ['weight', 'education', 'talent', 'property', 'status'].forEach(function (key) {
        var draft = parsedUi.attributeDrafts && parsedUi.attributeDrafts[key];
        if (typeof draft === 'string') { merged.ui.attributeDrafts[key] = draft; }
      });
      ['skillListCollapsed', 'hiddenSkillListCollapsed', 'hiddenAchievementListCollapsed',
        'hiddenSideQuestListCollapsed', 'achievementListCollapsed'].forEach(function (key) {
        merged.ui[key] = parsedUi[key] === true;
      });
      if (Array.isArray(parsedUi.expandedQuestDescriptionIds)) {
        merged.ui.expandedQuestDescriptionIds = Array.from(new Set(parsedUi.expandedQuestDescriptionIds.filter(function (id) {
          return typeof id === 'string' && id.length > 0;
        })));
      }
      ['logScrollTop', 'noticeScrollTop', 'pageScrollTop', 'tabScrollLeft', 'reviewScrollLeft', 'regressionScrollTop'].forEach(function (key) {
        var offset = Number(parsedUi[key]);
        merged.ui[key] = Number.isFinite(offset) ? Math.max(0, offset) : 0;
      });
      merged.ui.activeTab = ['attr', 'entry', 'timeline', 'review', 'quest', 'notice', 'debug'].indexOf(parsedUi.activeTab) >= 0
        ? parsedUi.activeTab : base.ui.activeTab;
      merged.ui.noteFilter = ['pending', 'completed', 'trash'].indexOf(parsedUi.noteFilter) >= 0 ? parsedUi.noteFilter : 'pending';
      merged.ui.notePeriod = ['day', 'week', 'month'].includes(parsedUi.notePeriod) ? parsedUi.notePeriod : 'all';
      Object.keys(parsedUi.noteScrollTops || {}).forEach(function (key) {
        if (!/^(pending|completed|trash)(:(day|week|month):\d{4}-\d{2}-\d{2})?$/.test(key)) { return; }
        var top = Number(parsedUi.noteScrollTops[key]);
        if (Number.isFinite(top) && top > 0) { merged.ui.noteScrollTops[key] = top; }
      });
      merged.ui.noteCompleteSkillId = typeof parsedUi.noteCompleteSkillId === 'string' ? parsedUi.noteCompleteSkillId : '';
      merged.ui.regressionSkillId = typeof parsedUi.regressionSkillId === 'string' ? parsedUi.regressionSkillId : '';
      merged.ui.nameDraft = typeof parsedUi.nameDraft === 'string' ? parsedUi.nameDraft : null;
      ['noteEditDraft', 'noteCompleteDraft'].forEach(function (key) {
        var draft = parsedUi[key];
        if (!draft || typeof draft.id !== 'string') { return; }
        var fields = key === 'noteEditDraft' ? ['id', 'originalText', 'text'] : ['id', 'skillId', 'hours'];
        merged.ui[key] = {};
        fields.forEach(function (field) { merged.ui[key][field] = typeof draft[field] === 'string' ? draft[field] : ''; });
      });
      var regressionDraft = parsedUi.regressionDraft;
      if (parsedUi.noteCompleteDraft && parsedUi.noteCompleteDraft.mode === 'regression') {
        regressionDraft = regressionDraft || parsedUi.noteCompleteDraft;
        merged.ui.noteCompleteDraft = null;
      }
      if (regressionDraft && typeof regressionDraft.id === 'string' && regressionDraft.id) {
        merged.ui.regressionDraft = {};
        ['id', 'skillId', 'hours'].forEach(function (field) {
          merged.ui.regressionDraft[field] = typeof regressionDraft[field] === 'string' ? regressionDraft[field] : '';
        });
      }
      var taskDraft = parsedUi.taskSubmitDraft;
      if (taskDraft && ['main', 'side'].indexOf(taskDraft.kind) >= 0 && Number.isFinite(Number(taskDraft.progress))) {
        merged.ui.taskSubmitDraft = {
          kind: taskDraft.kind, questId: typeof taskDraft.questId === 'string' ? taskDraft.questId : '',
          mainCompleted: Math.max(0, Math.floor(Number(taskDraft.mainCompleted) || 0)),
          progress: Math.max(0, Math.min(100, Number(taskDraft.progress)))
        };
      }
      Object.keys(FORM_DRAFT_FIELDS).forEach(function (key) {
        var draft = parsedUi.formDrafts && parsedUi.formDrafts[key];
        if (!draft || typeof draft !== 'object') { return; }
        merged.ui.formDrafts[key] = {};
        FORM_DRAFT_FIELDS[key].forEach(function (field) {
          if (typeof draft[field] === 'string') { merged.ui.formDrafts[key][field] = draft[field]; }
        });
      });
      var review = parsedUi.review || {};
      ['query', 'skill'].forEach(function (key) { if (typeof review[key] === 'string') { merged.ui.review[key] = review[key]; } });
      ['startDate', 'endDate', 'anchor'].forEach(function (key) {
        if (review[key] === '' || isValidDateString(review[key])) { merged.ui.review[key] = review[key]; }
      });
      merged.ui.review.kind = ['all', 'entry', 'note', 'regression'].includes(review.kind) ? review.kind : 'all';
      merged.ui.review.period = review.period === 'month' ? 'month' : 'week';
      merged.ui.review.includeTrash = review.includeTrash === true;
      merged.ui.review.page = Math.max(0, Math.floor(Number(review.page) || 0));
      if (parsedUi.timelineZoom && typeof parsedUi.timelineZoom === 'object') {
        var zoomStart = Number(parsedUi.timelineZoom.start);
        var zoomEnd = Number(parsedUi.timelineZoom.end);
        if (Number.isFinite(zoomStart) && Number.isFinite(zoomEnd) && zoomEnd - zoomStart >= 60) {
          merged.ui.timelineZoom = { start: zoomStart, end: zoomEnd };
        }
      }
      merged.ui.timelineCursors = parsedUi.timelineCursors
        ? normalizeTimelineCursors(parsedUi.timelineCursors, merged.ui.timelineZoom) : null;
      if (parsedUi.entryDraft && typeof parsedUi.entryDraft === 'object') {
        merged.ui.entryDraft = {};
        ['startDate', 'startTime', 'endDate', 'endTime', 'category', 'activity', 'level'].forEach(function (key) {
          merged.ui.entryDraft[key] = typeof parsedUi.entryDraft[key] === 'string' ? parsedUi.entryDraft[key] : '';
        });
        merged.ui.entryDraft.startSecond = normalizeDraftSecond(parsedUi.entryDraft.startSecond);
        merged.ui.entryDraft.endSecond = normalizeDraftSecond(parsedUi.entryDraft.endSecond);
        merged.ui.entryDraft.editingEntryId = typeof parsedUi.entryDraft.editingEntryId === 'string' ? parsedUi.entryDraft.editingEntryId : null;
      }
    });
    safe(function () {
      merged.viewDate = isValidDateString(parsed.viewDate) ? parsed.viewDate : todayStr();
    });
    merged.firstRun = false;
    return merged;
  }

  function cloneState(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function statesEqual(left, right) {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  function mergeChangedArray(latest, current, baseline) {
    var result = latest.slice();
    var latestById = Object.create(null);
    result.forEach(function (item) { latestById[String(item.id)] = item; });
    var baselineById = Object.create(null);
    baseline.forEach(function (item) { baselineById[String(item.id)] = item; });
    var currentById = Object.create(null);
    current.forEach(function (item) { currentById[String(item.id)] = item; });

    baseline.forEach(function (item) {
      var id = String(item.id);
      if (!currentById[id]) {
        result = result.filter(function (candidate) { return String(candidate.id) !== id; });
        delete latestById[id];
      } else if (!statesEqual(currentById[id], item)) {
        result = result.filter(function (candidate) { return String(candidate.id) !== id; });
        result.push(currentById[id]);
        latestById[id] = currentById[id];
      }
    });
    current.forEach(function (item) {
      var id = String(item.id);
      if (!baselineById[id] && !latestById[id]) { result.push(item); }
    });
    return result;
  }

  function mergeChangedSet(latest, current, baseline) {
    var result = latest.slice();
    baseline.forEach(function (item) {
      if (current.indexOf(item) < 0) {
        result = result.filter(function (candidate) { return candidate !== item; });
      }
    });
    current.forEach(function (item) {
      if (baseline.indexOf(item) < 0 && result.indexOf(item) < 0) { result.push(item); }
    });
    return result;
  }

  function mergeConcurrentState(latest) {
    var merged = applySavedUi(mergeDefaults(latest));
    var baseline = persistedSnapshot;
    ['entries', 'notes', 'noteCompletions', 'trashEntries', 'skills', 'achievements', 'notifications'].forEach(function (key) {
      merged[key] = mergeChangedArray(merged[key], state[key], baseline[key]);
    });
    merged.quests.side = mergeChangedArray(merged.quests.side, state.quests.side, baseline.quests.side);
    ['hiddenSkills', 'hiddenAchievements'].forEach(function (key) {
      merged[key] = mergeChangedSet(merged[key], state[key], baseline[key]);
    });
    Object.keys(state.host).forEach(function (key) {
      if (!statesEqual(state.host[key], baseline.host[key])) { merged.host[key] = state.host[key]; }
    });
    ['focus', 'entryCategory', 'viewDate'].forEach(function (key) {
      if (!statesEqual(state[key], baseline[key])) { merged[key] = state[key]; }
    });
    Object.keys(state.points).forEach(function (key) {
      if (!statesEqual(state.points[key], baseline.points[key])) { merged.points[key] = state.points[key]; }
    });
    ['mainRevealed', 'mainCompleted', 'mainProgress', 'mainAccepted', 'lastSeenAppVersion'].forEach(function (key) {
      if (!statesEqual(state.quests[key], baseline.quests[key])) {
        merged.quests[key] = state.quests[key];
      }
    });
    if (!statesEqual(state.noticeSeenCount, baseline.noticeSeenCount)) {
      merged.noticeSeenCount = state.noticeSeenCount;
    }
    Object.keys(state.ui).forEach(function (key) {
      if (!statesEqual(state.ui[key], baseline.ui[key])) { merged.ui[key] = state.ui[key]; }
    });
    return merged;
  }

  var saveTimer = null;
  var sigTimer = null;
  var storageErrorShown = false;
  var backupErrorShown = false;
  var uiErrorShown = false;
  function applySavedUi(value) {
    try {
      var saved = uiStorage.readUi(value.dataRevision);
      if (saved) {
        var normalized = mergeDefaults({ ui: saved.ui, viewDate: saved.viewDate, entryCategory: saved.entryCategory });
        value.ui = normalized.ui;
        value.viewDate = normalized.viewDate;
        value.entryCategory = normalized.entryCategory;
      }
    } catch (error) { /* 完整快照中的界面状态仍可用于恢复。 */ }
    return value;
  }

  function persistUi() {
    try {
      var backupSaved = uiStorage.writeUi({ version: 1, dataRevision: state.dataRevision,
        ui: state.ui, viewDate: state.viewDate, entryCategory: state.entryCategory });
      if (!backupSaved && !uiErrorShown) {
        toast('草稿已保存，但草稿备用副本更新失败。', { level: 'WARN', transient: true });
      }
      uiErrorShown = !backupSaved;
      persistedSnapshot.ui = cloneState(state.ui);
      persistedSnapshot.viewDate = state.viewDate;
      persistedSnapshot.entryCategory = state.entryCategory;
      return true;
    } catch (error) {
      if (!uiErrorShown) { toast('草稿暂时无法保存，请保留页面并稍后重试。', { level: 'ERROR', transient: true }); }
      uiErrorShown = true;
      return false;
    }
  }

  function persist(forceReplace) {
    var debugStart = debugStepStart();
    var serialized;
    var previousRevision;
    try {
      if (!forceReplace) {
        var latestRaw = window.localStorage.getItem(STORAGE_KEY);
        if (latestRaw && latestRaw !== lastPrimaryRaw) {
          try {
            state = mergeConcurrentState(JSON.parse(latestRaw));
          } catch (e) {
            console.error('[storage] INVALID_PRIMARY', e);
          }
        }
      }
      previousRevision = state.dataRevision;
      state.dataRevision = uid();
      serialized = JSON.stringify(state);
      window.localStorage.setItem(STORAGE_KEY, serialized);
      lastPrimaryRaw = serialized;
      needsPrimaryRestore = false;
      persistedSnapshot = cloneState(state);
      storageErrorShown = false;
    } catch (e) {
      if (previousRevision !== undefined) { state.dataRevision = previousRevision; }
      if (!storageErrorShown) {
        storageErrorShown = true;
        console.error('[storage] FAILED', e);
        toast('存储模块异常，本次记录可能无法持久化保存。', { level: 'ERROR', transient: true });
      }
      debugStepEnd('persist.failed', debugStart, { message: String(e && e.message || e) });
      return false;
    }
    persistUi();
    // 主存储已成功时，备份写入失败不能回滚已保存的记录。
    try {
      window.localStorage.setItem(STORAGE_BACKUP_KEY, serialized);
      backupErrorShown = false;
    } catch (error) {
      if (!backupErrorShown) {
        backupErrorShown = true;
        console.error('[storage] BACKUP_FAILED', error);
        toast('记录已保存，但本地备份更新失败，请及时导出备份。', { level: 'WARN', transient: true });
      }
    }
    // 签名计算涉及多次数组遍历，防抖到空闲时统一计算一次，避免频繁操作（如逐字输入）时反复重算。
    if (sigTimer) { window.clearTimeout(sigTimer); }
    sigTimer = window.setTimeout(renderTamperSignature, 300);
    currentBackupFingerprint = TianDaoBackupStatus.fingerprint(state);
    renderBackupStatus();
    debugStepEnd('persist', debugStart, { bytes: serialized.length, forceReplace: forceReplace === true });
    return true;
  }

  // 业务变更作为一个整体保存；失败时恢复内存，避免后续滚动或提示把失败操作写回。
  function commitChange(change, failureMessage, forceReplace) {
    var previous = cloneState(state);
    try {
      if (change() === false) { state = previous; return false; }
    } catch (error) { state = previous; throw error; }
    if (persist(forceReplace)) { return true; }
    state = previous;
    toast(failureMessage || '保存失败，内容已保留，请稍后重试。', { level: 'ERROR', transient: true });
    return false;
  }

  window.addEventListener('storage', function (event) {
    if (event.key === STORAGE_KEY + '.backup-status') { backupStatus = loadBackupStatus(); renderBackupStatus(); return; }
    if (event.key === STORAGE_KEY + '.ui') {
      var previousUi = JSON.stringify([state.ui, state.viewDate, state.entryCategory]);
      applySavedUi(state);
      if (previousUi !== JSON.stringify([state.ui, state.viewDate, state.entryCategory])) {
        persistedSnapshot.ui = cloneState(state.ui);
        persistedSnapshot.viewDate = state.viewDate;
        persistedSnapshot.entryCategory = state.entryCategory;
        syncCollapseState(); fullRender();
      }
      return;
    }
    if (event.key !== STORAGE_KEY) { return; }
    try {
      if (event.newValue === lastPrimaryRaw || event.newValue !== window.localStorage.getItem(STORAGE_KEY)) { return; }
      if (!event.newValue) {
        lastPrimaryRaw = null;
        state = mergeConcurrentState(defaultState());
        currentBackupFingerprint = TianDaoBackupStatus.fingerprint(state);
        persistedSnapshot = cloneState(state);
        syncCollapseState();
        fullRender();
        return;
      }
      var incoming = mergeConcurrentState(JSON.parse(event.newValue));
      lastPrimaryRaw = event.newValue;
      if (JSON.stringify(incoming) === JSON.stringify(state)) { return; }
      state = incoming;
      currentBackupFingerprint = TianDaoBackupStatus.fingerprint(state);
      persistedSnapshot = cloneState(state);
      syncCollapseState();
      fullRender();
      applyActiveTabView(state.ui.activeTab);
    } catch (e) {
      console.error('[storage] SYNC_FAILED', e);
    }
  });

  var scrollAreas = [
    [el.tabbar, 'tabScrollLeft', 'scrollLeft'], [el.reviewChart.parentElement, 'reviewScrollLeft', 'scrollLeft'],
    [el.logView, 'logScrollTop', 'scrollTop'], [el.noticeView, 'noticeScrollTop', 'scrollTop'],
    [el.regressionView, 'regressionScrollTop', 'scrollTop']
  ];
  function rememberScrollArea(area) {
    if (area[0].clientHeight) { state.ui[area[1]] = Math.max(0, area[0][area[2]]); }
  }
  function restoreScrollAreas() {
    scrollAreas.forEach(function (area) { if (area[0].clientHeight) { area[0][area[2]] = state.ui[area[1]]; } });
  }
  function flushState() {
    rememberDetailScroll();
    try { if (window.localStorage.getItem(STORAGE_KEY) !== lastPrimaryRaw) { return; } }
    catch (error) { /* persistUi 会报告无法保存的草稿。 */ }
    state.ui.pageScrollTop = Math.max(0, window.scrollY || window.pageYOffset || 0);
    scrollAreas.forEach(rememberScrollArea);
    rememberNoteScroll();
    if (!statesEqual(state.ui, persistedSnapshot.ui) || uiErrorShown) { persistUi(); }
    renderTamperSignature();
  }
  window.addEventListener('pagehide', flushState);
  window.addEventListener('beforeunload', flushState);
  function scheduleScrollSave() {
    if (saveTimer) { window.clearTimeout(saveTimer); }
    saveTimer = window.setTimeout(function () { saveTimer = null; persistUi(); }, 150);
  }
  scrollAreas.forEach(function (area) {
    area[0].addEventListener('scroll', function () { rememberScrollArea(area); scheduleScrollSave(); }, { passive: true });
  });
  window.addEventListener('scroll', function () {
    state.ui.pageScrollTop = Math.max(0, window.scrollY || window.pageYOffset || 0);
    scheduleScrollSave();
  }, { passive: true });

  /* 点击与视口变化触发原生定位，350 毫秒后补滚；记录按钮仍被遮挡时立即校正差额。 */
  var ENTRY_FLOAT_GAP = 18;
  var pendingNativeFocusScrollControl = null;
  var nativeFocusPointerId = null;
  var nativeFocusPointerStartX = 0;
  var nativeFocusPointerStartY = 0;
  var nativeFocusPointerMoved = false;
  var nativeFocusResizeFrame = null;
  var nativeFocusResizeCompletedControl = null;
  var nativeFocusClickSeen = false;
  var nativeFocusCalibrationControl = null;
  var nativeFocusFallbackTimer = null;
  var nativeFocusDelayedTimer = null;

  function cancelNativeFocusDelayedScroll() {
    if (nativeFocusDelayedTimer !== null) { window.clearTimeout(nativeFocusDelayedTimer); }
    nativeFocusDelayedTimer = null;
  }

  function scheduleNativeFocusDelayedScroll(control) {
    cancelNativeFocusDelayedScroll();
    if (!getControlScrollGroup(control)) { return; }
    nativeFocusDelayedTimer = window.setTimeout(function () {
      nativeFocusDelayedTimer = null;
      if (document.visibilityState === 'hidden' || !control.isConnected || nativeFocusPointerMoved) { return; }
      if (control.matches('input, select, textarea') && document.activeElement !== control) { return; }
      updatePolishFloat();
      nativeFocusCalibrationControl = null;
      pendingNativeFocusScrollControl = control;
      scheduleNativeFocusResizeScroll();
    }, 350);
  }

  function getControlScrollGroup(control) {
    if (!control || !control.form) { return null; }
    if (control.matches('button[type="submit"]')) {
      if (control.form.id === 'entryForm' && control === el.entrySubmit) {
        return { start: el.category, submit: el.entryActions };
      }
      if (['skillForm', 'sideQuestForm', 'regressionForm'].indexOf(control.form.id) >= 0) {
        return { start: control.form.querySelector('input, select, textarea'), submit: control };
      }
      return null;
    }
    if (control.form.id === 'entryForm') {
      var dateTimeControls = [el.startDate, el.startTime, el.endDate, el.endTime];
      if (dateTimeControls.indexOf(control) >= 0) {
        return { start: el.startDate, submit: el.endTime };
      }
      var entryGroupControls = [el.category, el.activity, el.level];
      if (entryGroupControls.indexOf(control) >= 0) {
        return { start: el.category, submit: el.entryActions };
      }
      return null;
    }
    if (['skillForm', 'sideQuestForm', 'regressionForm'].indexOf(control.form.id) < 0) { return null; }
    return {
      start: control,
      submit: control.form.querySelector('button[type="submit"]')
    };
  }

  function prepareControlNativeScroll(control) {
    if (!control || !control.matches('input, select, textarea, button[type="submit"]')) { return; }
    var group = getControlScrollGroup(control);
    if (!group || !group.submit) {
      control.style.removeProperty('scroll-margin-block-end');
      return null;
    }
    var floatVisible = el.polishFloat && !el.polishFloat.classList.contains('hidden');
    var floatHeight = floatVisible ? el.polishFloat.getBoundingClientRect().height : 0;
    var margin = floatHeight + ENTRY_FLOAT_GAP;
    var controlRect = control.getBoundingClientRect();
    var groupStartRect = group.start.getBoundingClientRect();
    var submitRect = group.submit.getBoundingClientRect();
    var groupTop = Math.min(groupStartRect.top, controlRect.top);
    var groupBottom = Math.max(submitRect.bottom, controlRect.bottom);
    var viewport = window.visualViewport;
    var viewportHeight = viewport ? viewport.height : window.innerHeight;
    var groupFits = groupBottom - groupTop <= viewportHeight;
    // 记录组放不下时，只需当前字段到写入按钮可见，不必带上前面的技能选项。
    var focusedEntryFits = control.form.id === 'entryForm' && group.submit === el.entryActions &&
      groupBottom - Math.min(controlRect.top, submitRect.top) + margin <= viewportHeight;
    var anchor = groupFits || focusedEntryFits ? group.submit : control;
    group.submit.style.removeProperty('scroll-margin-block-end');
    control.style.removeProperty('scroll-margin-block-end');
    anchor.style.scrollMarginBlockEnd = margin + 'px';
    return anchor;
  }

  function scrollNativeFocusControl() {
    var control = pendingNativeFocusScrollControl || nativeFocusCalibrationControl;
    if (!control || !control.matches('input, select, textarea, button[type="submit"]')) { return; }
    var isCalibration = !pendingNativeFocusScrollControl;
    pendingNativeFocusScrollControl = null;
    if (document.visibilityState === 'hidden' || !control.isConnected) { return; }
    var anchor = prepareControlNativeScroll(control);
    if (!anchor) { return; }
    if (isCalibration) {
      var viewport = window.visualViewport;
      var viewportBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      var anchorRect = anchor.getBoundingClientRect();
      var margin = parseFloat(getComputedStyle(anchor).scrollMarginBlockEnd) || 0;
      if (Math.abs(anchorRect.bottom - (viewportBottom - margin)) <= 3 && anchorRect.top >= (viewport ? viewport.offsetTop : 0) - 3) {
        // 同次点击的后续 resize 仍需校准，下一次点击或手动滑动才取消目标。
        return;
      }
    }
    anchor.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'auto' });
    if (anchor === el.entryActions) {
      // 原生滚动可能仍按布局视口定位，核对键盘弹出后的实际可见边界。
      var entryViewport = window.visualViewport;
      var entryViewportBottom = entryViewport ? entryViewport.offsetTop + entryViewport.height : window.innerHeight;
      var entryMargin = parseFloat(getComputedStyle(anchor).scrollMarginBlockEnd) || 0;
      var entryShortfall = anchor.getBoundingClientRect().bottom - (entryViewportBottom - entryMargin);
      if (entryShortfall > 3) {
        window.scrollBy(0, entryShortfall);
      }
    }
    nativeFocusCalibrationControl = control;
    nativeFocusResizeCompletedControl = nativeFocusClickSeen ? null : control;
  }

  function scheduleNativeFocusResizeScroll() {
    if ((!pendingNativeFocusScrollControl && !nativeFocusCalibrationControl) || nativeFocusResizeFrame !== null) { return; }
    nativeFocusResizeFrame = window.requestAnimationFrame(function () {
      nativeFocusResizeFrame = null;
      scrollNativeFocusControl();
    });
  }

  document.addEventListener('click', function (event) {
    var control = event.target.closest && event.target.closest('input, select, textarea, button[type="submit"]');
    if (nativeFocusPointerMoved) {
      nativeFocusPointerMoved = false;
      pendingNativeFocusScrollControl = null;
      nativeFocusCalibrationControl = null;
      return;
    }
    if (!control) {
      pendingNativeFocusScrollControl = null;
      nativeFocusCalibrationControl = null;
      return;
    }
    nativeFocusClickSeen = true;
    scheduleNativeFocusDelayedScroll(control);
    if (nativeFocusResizeCompletedControl === control) {
      nativeFocusResizeCompletedControl = null;
      return;
    }
    if (nativeFocusResizeFrame !== null) {
      window.cancelAnimationFrame(nativeFocusResizeFrame);
      nativeFocusResizeFrame = null;
    }
    nativeFocusCalibrationControl = null;
    pendingNativeFocusScrollControl = control;
    if (nativeFocusFallbackTimer !== null) { window.clearTimeout(nativeFocusFallbackTimer); }
    nativeFocusFallbackTimer = window.setTimeout(function () {
      nativeFocusFallbackTimer = null;
      scheduleNativeFocusResizeScroll();
    }, 50);
  });

  document.addEventListener('wheel', function () {
    cancelNativeFocusDelayedScroll();
    pendingNativeFocusScrollControl = null;
    nativeFocusCalibrationControl = null;
  }, { passive: true });

  document.addEventListener('pointerdown', function (event) {
    cancelNativeFocusDelayedScroll();
    var control = event.target.closest && event.target.closest('input, select, textarea, button[type="submit"]');
    nativeFocusPointerId = event.pointerId;
    nativeFocusPointerStartX = event.clientX;
    nativeFocusPointerStartY = event.clientY;
    nativeFocusPointerMoved = false;
    nativeFocusClickSeen = false;
    nativeFocusResizeCompletedControl = null;
    nativeFocusCalibrationControl = null;
    pendingNativeFocusScrollControl = control;
    if (nativeFocusFallbackTimer !== null) {
      window.clearTimeout(nativeFocusFallbackTimer);
      nativeFocusFallbackTimer = null;
    }
    if (control) { prepareControlNativeScroll(control); }
  }, { passive: true });

  document.addEventListener('pointermove', function (event) {
    if (event.pointerId !== nativeFocusPointerId || nativeFocusPointerMoved) { return; }
    var movedX = event.clientX - nativeFocusPointerStartX;
    var movedY = event.clientY - nativeFocusPointerStartY;
    if (movedX * movedX + movedY * movedY < 64) { return; }
    nativeFocusPointerMoved = true;
    cancelNativeFocusDelayedScroll();
    pendingNativeFocusScrollControl = null;
    nativeFocusResizeCompletedControl = null;
    nativeFocusCalibrationControl = null;
    if (nativeFocusFallbackTimer !== null) {
      window.clearTimeout(nativeFocusFallbackTimer);
      nativeFocusFallbackTimer = null;
    }
    if (nativeFocusResizeFrame !== null) {
      window.cancelAnimationFrame(nativeFocusResizeFrame);
      nativeFocusResizeFrame = null;
    }
  }, { passive: true });

  document.addEventListener('pointerup', function (event) {
    if (event.pointerId !== nativeFocusPointerId) { return; }
    nativeFocusPointerId = null;
  }, { passive: true });

  document.addEventListener('pointercancel', function (event) {
    cancelNativeFocusDelayedScroll();
    if (event.pointerId !== nativeFocusPointerId) { return; }
    nativeFocusPointerId = null;
    nativeFocusPointerMoved = false;
    pendingNativeFocusScrollControl = null;
    nativeFocusResizeCompletedControl = null;
    nativeFocusClickSeen = false;
    nativeFocusCalibrationControl = null;
    if (nativeFocusResizeFrame !== null) {
      window.cancelAnimationFrame(nativeFocusResizeFrame);
      nativeFocusResizeFrame = null;
    }
  }, { passive: true });

  var polishFloatUpdateFrame = null;
  function schedulePolishFloatUpdate() {
    if (document.visibilityState === 'hidden' || polishFloatUpdateFrame !== null) {
      return;
    }
    polishFloatUpdateFrame = window.requestAnimationFrame(function () {
      polishFloatUpdateFrame = null;
      if (document.visibilityState !== 'hidden') { updatePolishFloat(); }
    });
  }

  function cancelPolishFloatUpdate() {
    if (polishFloatUpdateFrame !== null) {
      window.cancelAnimationFrame(polishFloatUpdateFrame);
      polishFloatUpdateFrame = null;
    }
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () {
      schedulePolishFloatUpdate();
      scheduleNativeFocusResizeScroll();
    });
    window.visualViewport.addEventListener('scroll', function () {
      schedulePolishFloatUpdate();
      scheduleNativeFocusResizeScroll();
    });
  }

  function cancelDeferredSavesBeforeBackground() {
    cancelNativeFocusDelayedScroll();
    [saveTimer, sigTimer].forEach(function (timer) {
      if (timer !== null) { window.clearTimeout(timer); }
    });
    saveTimer = null;
    sigTimer = null;
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      cancelPolishFloatUpdate();
      cancelDeferredSavesBeforeBackground();
      flushState();
    }
  });
  window.addEventListener('pagehide', function () {
    cancelPolishFloatUpdate();
  });
  window.addEventListener('freeze', function () {
    cancelPolishFloatUpdate();
  });

  function requestPersistentStorage() {
    if (!navigator.storage || !navigator.storage.persist) { return; }
    navigator.storage.persist().catch(function () { /* browser may require a user gesture */ });
  }

  /* 简单校验签名：用于检测宿主是否绕过面板直接改写 localStorage 数值。 */
  function computeSignature() {
    var sideRewardSum = state.quests.side.reduce(function (sum, q) {
      return sum + (q.rewardAttr + q.rewardAchievement) * (Number(q.completionCount) || 0);
    }, 0);
    var achPointSum = state.achievements.reduce(function (sum, a) { return sum + a.points; }, 0);
    var skillHourSum = state.skills.reduce(function (sum, s) { return sum + s.hours; }, 0);
    var payload = [
      state.points.attribute, state.points.contribution, state.points.achievement,
      state.quests.mainCompleted, state.quests.mainRevealed,
      sideRewardSum, achPointSum, skillHourSum
    ].join('|');
    var hash = 0;
    for (var i = 0; i < payload.length; i++) {
      hash = ((hash << 5) - hash + payload.charCodeAt(i)) | 0;
    }
    return String(hash);
  }

  function renderTamperSignature() {
    try {
      window.localStorage.setItem(STORAGE_KEY + '.sig', computeSignature());
    } catch (e) { /* ignore */ }
  }

  function checkTamperOnBoot() {
    try {
      var savedSig = window.localStorage.getItem(STORAGE_KEY + '.sig');
      if (savedSig !== null && savedSig !== computeSignature()) {
        openEgg();
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------- 工具 ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function pad3(n) { var s = String(n); while (s.length < 3) { s = '0' + s; } return s; }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function shiftDate(dateStr, days) {
    var p = dateStr.split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    d.setDate(d.getDate() + days);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function toMinutes(hhmm) {
    var p = hhmm.split(':');
    return Number(p[0]) * 60 + Number(p[1]) + (Number(p[2]) || 0) / 60;
  }

  function toClock(minutes) {
    var totalSeconds = Math.round(minutes * 60);
    var wholeMinutes = Math.floor(totalSeconds / 60);
    var seconds = totalSeconds % 60;
    return pad(Math.floor(wholeMinutes / 60)) + ':' + pad(wholeMinutes % 60) + ':' + pad(seconds);
  }

  function toInputClock(minutes) {
    var totalSeconds = Math.round(Math.max(0, minutes) * 60);
    var wholeMinutes = Math.floor(totalSeconds / 60);
    return pad(Math.floor(wholeMinutes / 60)) + ':' + pad(wholeMinutes % 60) + ':' + pad(totalSeconds % 60);
  }

  function formatCreatedAt(value) {
    if (!value || !Number.isFinite(Date.parse(value))) { return '未知'; }
    var date = new Date(value);
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' +
      pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }

  function hours(minutes) { return (minutes / 60).toFixed(1); }

  function dateIndex(dateStr) {
    var p = dateStr.split('-');
    var d = new Date(0);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCFullYear(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return Math.floor(d.getTime() / 86400000);
  }

  function dateFromIndex(index) {
    var d = new Date(index * 86400000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function dateTimeStamp(dateStr, minutes) {
    return dateIndex(dateStr) * DAY_MINUTES + minutes;
  }

  function isValidDateString(dateStr) {
    if (typeof dateStr !== 'string') { return false; }
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!match) { return false; }
    var d = new Date(0);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return d.getUTCFullYear() === Number(match[1]) &&
      d.getUTCMonth() === Number(match[2]) - 1 &&
      d.getUTCDate() === Number(match[3]);
  }

  function entryStartStamp(entry) {
    return dateTimeStamp(entry.startDate || entry.date, entry.start);
  }

  function entryEndStamp(entry) {
    return dateTimeStamp(entry.endDate || entry.date, entry.end);
  }

  function entryDuration(entry) {
    return entryEndStamp(entry) - entryStartStamp(entry);
  }

  function stampParts(stamp) {
    var day = Math.floor(stamp / DAY_MINUTES);
    return { date: dateFromIndex(day), minutes: stamp - day * DAY_MINUTES };
  }

  function currentStamp() {
    var now = new Date();
    return dateTimeStamp(todayStr(), now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60);
  }

  /* 当日进行中的时间不算「空洞」：结算上限取当前时刻。 */
  function nowMinutes() {
    var d = new Date();
    return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  }

  function dayLimit(dateStr) {
    return dateStr === todayStr() ? Math.min(nowMinutes(), DAY_MINUTES) : DAY_MINUTES;
  }

  function byDate(dateStr) {
    var dayStart = dateTimeStamp(dateStr, 0);
    var dayEnd = dayStart + DAY_MINUTES;
    return state.entries.filter(function (e) {
      return entryStartStamp(e) < dayEnd && entryEndStamp(e) > dayStart;
    }).map(function (e) {
      return Object.assign({}, e, {
        start: Math.max(0, entryStartStamp(e) - dayStart),
        end: Math.min(DAY_MINUTES, entryEndStamp(e) - dayStart),
        date: dateStr
      });
    }).sort(function (a, b) { return a.start - b.start; });
  }

  function rawMinutes(list) {
    return list.reduce(function (sum, e) { return sum + (e.startDate ? entryDuration(e) : e.end - e.start); }, 0);
  }

  function filledMinutes(list) {
    var sorted = list.slice().sort(function (a, b) { return a.start - b.start; });
    var total = 0;
    var cursor = -1;
    sorted.forEach(function (e) {
      var start = Math.max(e.start, cursor);
      if (e.end > start) {
        total += e.end - start;
        cursor = e.end;
      }
    });
    return total;
  }

  /* 仅统计截止时刻之前已被复写的分钟数：未到来的时间不计入闭合判断。 */
  function filledMinutesUpTo(list, limit) {
    var clipped = list.filter(function (e) { return e.start < limit; }).map(function (e) {
      return { start: e.start, end: Math.min(e.end, limit) };
    });
    return filledMinutes(clipped);
  }

  function overlaps(list, start, end) {
    for (var i = 0; i < list.length; i++) {
      if (start < list[i].end && end > list[i].start) { return list[i]; }
    }
    return null;
  }

  function entryOverlap(startStamp, endStamp) {
    for (var i = 0; i < state.entries.length; i++) {
      if (startStamp < entryEndStamp(state.entries[i]) && endStamp > entryStartStamp(state.entries[i])) {
        return state.entries[i];
      }
    }
    return null;
  }

  function nextEntryStartStamp() {
    var boundStamp = state.host.boundAt ? Number(state.host.boundAt) : currentStamp() - 60;
    var latestEnd = state.entries.reduce(function (latest, entry) {
      return Math.max(latest, entryEndStamp(entry));
    }, boundStamp);
    var candidate = Math.max(boundStamp, latestEnd);
    var clash;
    while ((clash = entryOverlap(candidate, candidate + 1))) {
      candidate = entryEndStamp(clash);
    }
    return candidate;
  }

  function applyEntryDefaults() {
    var startStamp = nextEntryStartStamp();
    var start = stampParts(startStamp);
    el.startDate.value = start.date;
    el.startTime.value = toInputClock(start.minutes);
    entryStartSecond = Math.round((start.minutes - Math.floor(start.minutes)) * 60);
    entryEndSecond = null;
    el.endDate.value = '';
    el.endTime.value = '';
    syncCurrentField(el.endDate);
    syncCurrentField(el.endTime);
  }

  function captureEntryDraft() {
    state.ui.entryDraft = {
      startDate: el.startDate.value,
      startTime: el.startTime.value,
      endDate: el.endDate.value,
      endTime: el.endTime.value,
      startSecond: entryStartSecond,
      endSecond: entryEndSecond,
      category: el.category.value,
      activity: el.activity.value,
      level: el.level.value,
      editingEntryId: editingEntryId
    };
  }

  function normalizeDraftSecond(value) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 60 ? value : null;
  }

  function restoreEntryDraft() {
    var draft = state.ui.entryDraft;
    editingEntryId = null;
    el.activity.value = '';
    el.level.value = 'INFO';
    if (!draft) { return; }
    el.startDate.value = draft.startDate;
    el.startTime.value = draft.startTime;
    el.endDate.value = draft.endDate;
    el.endTime.value = draft.endTime;
    entryStartSecond = normalizeDraftSecond(draft.startSecond);
    entryEndSecond = normalizeDraftSecond(draft.endSecond);
    editingEntryId = state.entries.some(function (entry) { return entry.id === draft.editingEntryId; }) ? draft.editingEntryId : null;
    el.category.value = skillByName(draft.category) ? draft.category : '';
    el.activity.value = draft.activity;
    el.level.value = draft.level || 'INFO';
    syncCurrentField(el.endDate);
    syncCurrentField(el.endTime);
    syncCustomSelects();
  }

  function scheduleEntryDraftSave() {
    captureEntryDraft();
    persistUi();
  }

  function captureFormDraft(key) {
    var draft = {};
    FORM_DRAFT_FIELDS[key].forEach(function (field) { draft[field] = el[field].value; });
    state.ui.formDrafts[key] = draft;
  }

  function captureDialogDrafts() {
    if (!el.nameModal.classList.contains('hidden')) { state.ui.nameDraft = el.nameInput.value; }
    if (pendingNoteEdit) {
      state.ui.noteEditDraft = { id: pendingNoteEdit.id, originalText: pendingNoteEdit.originalText, text: el.noteEditInput.value };
    }
    if (pendingNoteId) {
      state.ui.noteCompleteDraft = { id: pendingNoteId, skillId: el.noteCompleteSkill.value, hours: el.noteCompleteHours.value };
    }
    if (pendingTaskSubmission) {
      state.ui.taskSubmitDraft = { kind: pendingTaskSubmission.kind,
        questId: pendingTaskSubmission.quest ? pendingTaskSubmission.quest.id : '',
        mainCompleted: state.quests.mainCompleted, progress: Number(el.taskProgress.value) };
    }
  }

  function saveDialogDrafts() {
    if (restoringUi) { return; }
    captureDialogDrafts();
    persistUi();
  }

  function restoreInteractionDrafts() {
    restoringUi = true;
    try {
      el.skillForm.reset();
      el.sideQuestForm.reset();
      Object.keys(FORM_DRAFT_FIELDS).forEach(function (key) {
        var draft = state.ui.formDrafts[key] || {};
        FORM_DRAFT_FIELDS[key].forEach(function (field) {
          if (typeof draft[field] === 'string') { el[field].value = draft[field]; }
        });
      });
      if (!['level', 'hours'].includes(el.skillMode.value)) { el.skillMode.value = 'level'; }
      var level = SKILL_LEVELS.find(function (item) { return item.key === el.skillLevel.value && !item.locked; });
      el.skillLevel.value = level ? level.key : SKILL_LEVELS[0].key;
      lastSkillLevel = el.skillLevel.value;
      el.skillLevelWrap.classList.toggle('hidden', el.skillMode.value !== 'level');
      el.skillHoursWrap.classList.toggle('hidden', el.skillMode.value === 'level');
      var regression = state.ui.regressionDraft;
      if (regression && completionForNote(regression.id)) { state.ui.regressionDraft = null; regression = null; }
      el.regressionHours.value = regression ? regression.hours : '';
      renderRegressionSkills(regression ? regression.skillId : state.ui.regressionSkillId);

      closeNameModal();
      closeNoteEditModal();
      closeNoteCompleteModal();
      closeTaskSubmitModal();
      if (state.ui.nameDraft !== null) { openNameModal(state.ui.nameDraft); }
      var edit = state.ui.noteEditDraft;
      if (edit && !openNoteEditModal(edit.id, edit)) { state.ui.noteEditDraft = null; }
      var complete = state.ui.noteCompleteDraft;
      if (complete && !openNoteCompleteModal(complete.id, complete)) { state.ui.noteCompleteDraft = null; }
      var task = state.ui.taskSubmitDraft;
      if (task) {
        var quest = state.quests.side.find(function (item) { return item.id === task.questId && item.status === 'accepted'; });
        if (task.kind === 'main' && state.quests.mainAccepted && task.mainCompleted === state.quests.mainCompleted && MAIN_QUEST_CLUES[task.mainCompleted]) {
          openTaskSubmitModal({ kind: 'main', title: MAIN_QUEST_CLUES[task.mainCompleted], desc: '系统升级任务', progress: state.quests.mainProgress }, task.progress);
        } else if (task.kind === 'side' && quest) {
          openTaskSubmitModal({ kind: 'side', title: quest.title, desc: quest.desc, progress: quest.progress, quest: quest }, task.progress);
        } else { state.ui.taskSubmitDraft = null; }
      }
      syncCustomSelects();
    } finally { restoringUi = false; }
  }

  ['input', 'change'].forEach(function (eventName) {
    document.addEventListener(eventName, function (event) {
      var field = event.target.id;
      Object.keys(FORM_DRAFT_FIELDS).forEach(function (key) {
        if (FORM_DRAFT_FIELDS[key].indexOf(field) < 0) { return; }
        captureFormDraft(key);
        persistUi();
      });
      if (['nameInput', 'noteEditInput', 'noteCompleteHours', 'noteCompleteSkill'].indexOf(field) >= 0) {
        if (field === 'noteCompleteSkill') { state.ui.noteCompleteSkillId = el.noteCompleteSkill.value; }
        saveDialogDrafts();
      }
      if (field === 'regressionHours' || field === 'regressionSkill') {
        captureRegressionDraft();
        persistUi();
      }
    });
  });

  function syncCurrentField(input) {
    input.classList.toggle('current-field-empty', !input.value);
  }

  [el.endDate, el.endTime].forEach(function (input) {
    input.addEventListener('input', function () { entryEndSecond = null; syncCurrentField(input); scheduleEntryDraftSave(); });
    input.addEventListener('change', function () { entryEndSecond = null; syncCurrentField(input); scheduleEntryDraftSave(); });
    input.addEventListener('blur', function () { syncCurrentField(input); });
    input.addEventListener('focus', function () { syncCurrentField(input); });
  });

  [el.startDate, el.startTime, el.category, el.activity, el.level].forEach(function (input) {
    input.addEventListener('input', function () {
      if (input === el.startDate || input === el.startTime) { entryStartSecond = null; }
      scheduleEntryDraftSave();
    });
    input.addEventListener('change', function () {
      if (input === el.startDate || input === el.startTime) { entryStartSecond = null; }
      scheduleEntryDraftSave();
    });
  });

  function entriesOverlapping(startStamp, endStamp, excludedId) {
    return state.entries.filter(function (entry) {
      return entry.id !== excludedId && startStamp < entryEndStamp(entry) && endStamp > entryStartStamp(entry);
    });
  }

  function entryWithRange(entry, startStamp, endStamp, id) {
    var start = stampParts(startStamp);
    var end = stampParts(endStamp);
    return Object.assign({}, entry, {
      id: id || entry.id,
      date: start.date,
      startDate: start.date,
      endDate: end.date,
      start: start.minutes,
      end: end.minutes
    });
  }

  function rewriteOverlappingEntries(startStamp, endStamp, newEntry) {
    var rewritten = [];
    var newEntryId = newEntry.id;
    state.entries.forEach(function (entry) {
      var entryStart = entryStartStamp(entry);
      var entryEnd = entryEndStamp(entry);
      if (endStamp <= entryStart || startStamp >= entryEnd) {
        rewritten.push(entry);
        return;
      }
      trashEntryRange(entry, Math.max(entryStart, startStamp), Math.min(entryEnd, endStamp), 'overwritten');
      var hasLeft = entryStart < startStamp;
      var hasRight = entryEnd > endStamp;
      if (hasLeft) {
        rewritten.push(entryWithRange(entry, entryStart, startStamp, entry.id));
        newEntryId = uid();
      }
      if (hasRight) {
        rewritten.push(entryWithRange(entry, endStamp, entryEnd, hasLeft ? uid() : entry.id));
        newEntryId = uid();
      }
      if (!hasLeft && !hasRight && newEntryId === newEntry.id) {
        newEntryId = entry.id;
      }
    });
    newEntry.id = newEntryId;
    rewritten.push(newEntry);
    state.entries = rewritten;
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function normalize(name) { return String(name).trim().toLowerCase(); }

  function uid() { return String(Date.now()) + Math.random().toString(16).slice(2, 8); }

  function notificationLevel(level) {
    var value = String(level || 'INFO').toUpperCase();
    return ['INFO', 'TRAIN', 'WARN', 'ERROR', 'SYSTEM', 'REWARD'].indexOf(value) >= 0 ? value : 'INFO';
  }

  function inferNotificationLevel(text) {
    var value = String(text || '');
    if (/错误|异常|悖论|冲突|无法|不完整/.test(value)) { return 'ERROR'; }
    if (/奖励|获得|升级完成|等级已提升|成就点/.test(value)) { return 'REWARD'; }
    if (/警告|尚未解锁|尚未记录|暂无提示|不能|不足/.test(value)) { return 'WARN'; }
    if (/修行|技能|主修|时间段|属性/.test(value)) { return 'TRAIN'; }
    if (/系统|主线任务|支线任务|数据|称号/.test(value)) { return 'SYSTEM'; }
    return 'INFO';
  }

  /* ---------- 提示系统：弹出 toast + 写入「提示」标签页日志 ----------
   * 提示改为「点击触发」，因此不再做任何去重与间隔限制：
   * 宿主点击几次，就提示几次。
   */
  function toast(text, opts) {
    opts = opts || {};
    text = String(text).indexOf('叮，') === 0 ? String(text) : '叮，' + text;
    text = text.replace(/([。！？；])(?=[^\n])/g, '$1\n');
    var level = notificationLevel(opts.level);
    toastQueue.push({ text: text, level: level });
    if (opts.transient) { showNextToast(); return; }

    var previousNotices = state.notifications, previousSeen = state.noticeSeenCount;
    state.notifications = previousNotices.concat([{ id: uid(), text: text, level: level, ts: Date.now(), count: 1 }]);
    if (state.notifications.length > 300) {
      state.notifications.shift();
      state.noticeSeenCount = Math.max(0, state.noticeSeenCount - 1);
    }
    if (state.ui.activeTab === 'notice') { state.noticeSeenCount = state.notifications.length; }
    if (!persist()) { state.notifications = previousNotices; state.noticeSeenCount = previousSeen; }
    renderNotifications();
    showNextToast();
  }

  function showNextToast() {
    if (toastTimer || !toastQueue.length) { return; }
    var delay = Math.max(0, toastNextStartAt - Date.now());
    toastTimer = window.setTimeout(function () {
      toastTimer = null;
      if (!toastQueue.length) { return; }
      var item = toastQueue.shift();
      toastNextStartAt = Date.now() + TOAST_GAP_MS;

      var card = document.createElement('div');
      card.className = 'toast' + (item.level !== 'INFO' ? ' toast-' + item.level.toLowerCase() : '');
      card.textContent = item.text;
      el.toastStack.appendChild(card);
      reflowToastSlots();
      var finished = false;
      function removeToast() {
        if (finished) { return; }
        finished = true;
        if (card.parentNode) { card.remove(); }
        reflowToastSlots();
      }
      card.addEventListener('animationend', function (event) {
        if (event.target === card && event.animationName === 'toast-float') { removeToast(); }
      });
      window.setTimeout(removeToast, TOAST_DURATION_MS);
      showNextToast();
    }, delay);
  }

  function reflowToastSlots() {
    var offset = 0;
    var gap = 8;
    Array.prototype.forEach.call(el.toastStack.querySelectorAll('.toast'), function (card, index) {
      card.style.setProperty('--toast-offset', offset + 'px');
      offset += card.offsetHeight + gap;
    });
  }

  /* ---------- 点击空白区域弹出对应区域的提示 ---------- */
  function isTextHit(node, clientX, clientY) {
    var walker = document.createTreeWalker(node, 4);
    var textNode;
    while ((textNode = walker.nextNode())) {
      var range = document.createRange();
      range.selectNodeContents(textNode);
      var rects = range.getClientRects();
      for (var i = 0; i < rects.length; i++) {
        if (clientX >= rects[i].left && clientX <= rects[i].right && clientY >= rects[i].top && clientY <= rects[i].bottom) {
          return true;
        }
      }
    }
    return false;
  }

  function isInteractive(node, event) {
    if (!node.closest) { return false; }
    if (node.closest('footer, input, select, textarea, button, a, label, .panel-footer, .skill-item, .ach-item, .quest-item, .quest-card, .slot, .timeline-ruler, .timeline-axis, .log-view, .log-line, .modal-box, .egg-box, .toast')) {
      return true;
    }
    return isTextHit(node, event.clientX, event.clientY);
  }

  function zoneHintFor(clientY) {
    var ratio = window.innerHeight ? clientY / window.innerHeight : 0.5;
    for (var i = 0; i < ZONE_HINTS.length; i++) {
      if (ratio <= ZONE_HINTS[i].max) { return ZONE_HINTS[i].text; }
    }
    return ZONE_HINTS[ZONE_HINTS.length - 1].text;
  }

  function setupClickHints() {
    document.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || target.nodeType !== 1 || isInteractive(target, event)) { return; }
      var holder = target.closest('[data-hint]');
      toast(holder ? holder.getAttribute('data-hint') : zoneHintFor(event.clientY), { level: 'INFO' });
    });
  }

  /* ---------- 强化模块：成本已配置，实际强化效果仍待开放 ---------- */
  function attributeEnhancement(key) {
    return ATTRIBUTE_ENHANCEMENTS[key] || null;
  }

  function skillEnhancement(skill) {
    var current = levelForHours(effectiveHours(skill));
    var next = SKILL_LEVELS[SKILL_LEVELS.indexOf(current) + 1];
    if (!next) { return null; }
    return { current: current, next: next, cost: next.minHours };
  }

  document.addEventListener('click', function (event) {
    var btn = event.target.closest && event.target.closest('.attr-plus');
    if (!btn) { return; }
    var label = btn.getAttribute('data-enhance-label') || '该项';
    var cost = btn.getAttribute('data-enhance-cost') || '未知';
    var isSkillEnhancement = btn.hasAttribute('data-skill-plus');
    var pointType = isSkillEnhancement ? '成就点' : '属性点';
    var moduleLabel = isSkillEnhancement ? '技能' : label;
    toast('强化目标：' + label + '。本次强化需要消耗 ' + cost + ' ' + pointType + '。', { level: 'INFO' });
    toast('系统等级不足：' + moduleLabel + '强化模块尚未解锁。请宿主完成主线任务以解锁对应强化模块。', { level: 'WARN' });
    if (hasCompletedPublishedMainQuests()) {
      toast('检测到宿主已完成全部主线任务，系统正在寻找新的线索……', { level: 'WARN' });
    }
  });

  /* 资源不足时不显示加号，避免把不可用功能伪装成可操作控件。 */
  function renderPlusVisibility() {
    document.querySelectorAll('[data-attr-plus]').forEach(function (btn) {
      var key = btn.getAttribute('data-attr-plus');
      var enhancement = attributeEnhancement(key);
      var show = !!enhancement && state.points.attribute >= enhancement.cost;
      btn.classList.toggle('hidden', !show);
      if (enhancement) {
        btn.setAttribute('data-enhance-label', enhancement.label);
        btn.setAttribute('data-enhance-cost', String(enhancement.cost));
        btn.title = enhancement.label + '强化需要 ' + enhancement.cost + ' 属性点';
      }
    });
  }

  /* ---------- 标签页切换 ---------- */
  el.tabbar.addEventListener('click', function (event) {
    var btn = event.target.closest('.tab-btn');
    if (!btn) { return; }
    setActiveTab(btn.getAttribute('data-tab'));
  });

  function setActiveTab(tab, restoring) {
    var debugStart = debugStepStart();
    if (['attr', 'entry', 'timeline', 'review', 'quest', 'notice'].indexOf(tab) < 0 &&
      !(tab === 'debug' && debugEnabled)) { tab = 'attr'; }
    if (!restoring) {
      scrollAreas.forEach(rememberScrollArea);
      rememberNoteScroll();
    }
    state.ui.activeTab = tab;
    applyActiveTabView(tab);
    if (tab === 'timeline') {
      el.noteView.scrollTop = state.ui.noteScrollTops[currentNoteScope().scrollKey] || 0;
    }
    updatePolishFloat();
    if (tab === 'quest') { onOpenQuestTab(); }
    if (tab === 'review') { renderReview(); }
    restoreScrollAreas();
    if (!restoring && tab === 'notice' && state.noticeSeenCount !== state.notifications.length) {
      commitChange(function () { state.noticeSeenCount = state.notifications.length; });
      updateNoticeBadge();
    }
    persistUi();
    debugStepEnd('setActiveTab.' + tab, debugStart);
  }

  function applyActiveTabView(tab) {
    hideLogEntryTooltip();
    document.querySelectorAll('.tab-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
      b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === tab));
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.classList.toggle('active', p.getAttribute('data-tab-panel') === tab);
    });
  }

  /* ---------- 宿主称号：自定义弹窗，替代原生 prompt ---------- */
  function openNameModal(draft) {
    el.nameInput.placeholder = HOST_NAME_PLACEHOLDER;
    el.nameInput.value = typeof draft === 'string' ? draft : (state.host.name === DEFAULT_HOST_NAME ? '' : state.host.name);
    dialogs.open(el.nameModal, closeNameModal, el.nameInput);
    el.nameInput.focus({ preventScroll: true });
    saveDialogDrafts();
  }

  function closeNameModal() {
    dialogs.close(el.nameModal, !restoringUi);
    if (!restoringUi && state.ui.nameDraft !== null) { state.ui.nameDraft = null; persistUi(); }
  }

  function confirmName() {
    var name = el.nameInput.value.trim() || HOST_NAME_PLACEHOLDER;
    if (!commitChange(function () {
      state.host.name = name;
      if (!state.host.boundAt) { state.host.boundAt = String(currentStamp()); }
      state.ui.nameDraft = null;
    })) { return; }
    closeNameModal();
    toast('宿主称号已更新为「' + state.host.name + '」。系统已绑定。', { level: 'SYSTEM' });
    refreshAll();
  }

  el.hostName.addEventListener('click', openNameModal);
  el.nameConfirm.addEventListener('click', confirmName);
  el.nameCancel.addEventListener('click', closeNameModal);
  el.nameInput.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); confirmName(); }
    if (event.key === 'Escape') { closeNameModal(); }
  });
  el.nameModal.addEventListener('click', function (event) {
    if (event.target === el.nameModal) { closeNameModal(); }
  });

  /* ---------- 系统确认：替代原生 confirm ---------- */
  var pendingConfirm = null;

  function closeConfirmModal() {
    pendingConfirm = null;
    el.confirmAccept.textContent = '确认';
    dialogs.close(el.confirmModal, !restoringUi);
  }

  function openConfirmModal(message, onConfirm, acceptLabel) {
    if (pendingConfirm) {
      toast('请宿主先完成当前确认操作。', { level: 'WARN' });
      return false;
    }
    pendingConfirm = onConfirm;
    el.confirmMessage.textContent = message;
    el.confirmAccept.textContent = acceptLabel || '确认';
    dialogs.open(el.confirmModal, closeConfirmModal, el.confirmAccept);
    return true;
  }

  el.confirmAccept.addEventListener('click', function () {
    var onConfirm = pendingConfirm;
    closeConfirmModal();
    if (onConfirm) { onConfirm(); }
  });
  el.confirmCancel.addEventListener('click', closeConfirmModal);
  el.confirmModal.addEventListener('click', function (event) {
    if (event.target === el.confirmModal) { closeConfirmModal(); }
  });
  el.confirmModal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { closeConfirmModal(); }
  });

  /* ---------- 主修方向：从已有技能中选择，进度即该技能的进度 ---------- */
  el.focusCategory.addEventListener('change', function () {
    if (!commitChange(function () { state.focus = el.focusCategory.value; })) { refreshAll(); return; }
    if (state.focus) {
      toast('主修方向已锁定为技能【' + state.focus + '】，可视化进度将跟随该技能同步。', { level: 'TRAIN' });
    }
    refreshAll();
  });

  function renderFocusOptions() {
    var names = state.skills.map(function (s2) { return s2.name; });
    if (!names.length) {
      el.focusCategory.innerHTML = '<option value="">暂无技能</option>';
      el.focusCategory.value = '';
      return;
    }
    var options = ['<option value="">未设定</option>'].concat(names.map(function (n) {
      return '<option value="' + escapeHtml(n) + '">' + escapeHtml(n) + '</option>';
    }));
    el.focusCategory.innerHTML = options.join('');
    var matched = names.filter(function (n) { return normalize(n) === normalize(state.focus); })[0];
    if (!matched && state.focus) {
      // 主修方向必须是已有技能，否则进度会从零开始：清掉失效的旧值。
      state.focus = '';
      persist();
    }
    el.focusCategory.value = matched || '';
  }

  /* ---------- 复写表单中的「技能」下拉：与技能数据联动 ---------- */
  function renderCategoryOptions() {
    var prev = state.entryCategory || el.category.value;
    var options = '<option value="">不指定技能（无专注技能进展）</option>';
    if (!state.skills.length) {
      el.category.innerHTML = options;
      if (state.entryCategory) {
        state.entryCategory = '';
        persistUi();
      }
      return;
    }
    el.category.innerHTML = options + state.skills.map(function (s2) {
      var lv = levelForHours(effectiveHours(s2));
      return '<option value="' + escapeHtml(s2.name) + '">' + escapeHtml(s2.name) + ' · ' + lv.label + '</option>';
    }).join('');
    var keep = state.skills.filter(function (s2) { return s2.name === prev; })[0];
    el.category.value = keep ? prev : '';
    if (state.entryCategory !== el.category.value) {
      state.entryCategory = el.category.value;
      persistUi();
    }
  }

  el.category.addEventListener('change', function () {
    state.entryCategory = el.category.value;
    persistUi();
  });

  /* ---------- 基础属性 ---------- */
  function normalizeWeight(value) {
    if (value === '') { return ''; }
    var number = Number(value);
    if (!Number.isFinite(number)) { return ''; }
    return String(Math.max(0, Math.round(number * 10) / 10));
  }

  function bindAttrField(inputEl, field, label) {
    function save(finished) {
      var raw = inputEl.value;
      var value = field === 'weight' ? normalizeWeight(raw.trim()) : raw.trim();
      if (!finished && raw !== value) { state.ui.attributeDrafts[field] = raw; }
      else { delete state.ui.attributeDrafts[field]; }
      if (state.host[field] === value) { persistUi(); }
      else if (!commitChange(function () { state.host[field] = value; }, '属性暂未保存，输入已保留。')) {
        state.ui.attributeDrafts[field] = raw;
        persistUi();
        return;
      }
      if (finished) {
        inputEl.value = value;
        if (field === 'weight' && raw.trim() !== value) { toast('体重需为不小于 0 的数字，已自动调整。', { level: 'WARN' }); }
        if (value) { toast('宿主' + label + '已更新为：【' + value + '】。', { level: 'TRAIN' }); }
      }
      renderPolish();
    }
    inputEl.addEventListener('input', function () { save(false); });
    inputEl.addEventListener('change', function () { save(true); });
  }
  bindAttrField(el.attrWeight, 'weight', '体重');
  bindAttrField(el.attrEdu, 'education', '修为');
  bindAttrField(el.attrTalent, 'talent', '天赋');
  bindAttrField(el.attrProperty, 'property', '财产');
  bindAttrField(el.attrStatus, 'status', '状态');

  document.querySelectorAll('[data-weight-step]').forEach(function (button) {
    button.addEventListener('click', function () {
      var step = Number(el.attrWeight.getAttribute('data-step')) || 0.1;
      var value = Number(el.attrWeight.value);
      if (!Number.isFinite(value)) { value = 0; }
      value += (Number(button.getAttribute('data-weight-step')) || 0) * step;
      value = Math.max(Number(el.attrWeight.getAttribute('data-min')) || 0, value);
      el.attrWeight.value = value.toFixed(1);
      el.attrWeight.dispatchEvent(new Event('input', { bubbles: true }));
      el.attrWeight.focus();
    });
  });
  /* ---------- 技能 ---------- */
  var MAX_UNLOCKED_LEVEL = SKILL_LEVELS.filter(function (l) { return !l.locked; }).slice(-1)[0];
  var FIRST_LOCKED_LEVEL = SKILL_LEVELS.filter(function (l) { return l.locked; })[0];

  function fillSkillLevelSelect() {
    // 锁定等级同样展示（开放可见），但不可被选中：选中后会被系统还原并给出提示。
    el.skillLevel.innerHTML = SKILL_LEVELS.map(function (l) {
      return '<option value="' + l.key + '"' + (l.locked ? ' class="level-locked"' : '') + '>' +
        l.label + '（约 ' + l.minHours + '+ 小时）</option>';
    }).join('');
    el.skillLevel.value = SKILL_LEVELS[0].key;
    lastSkillLevel = el.skillLevel.value;
  }
  var lastSkillLevel = SKILL_LEVELS[0].key;
  fillSkillLevelSelect();
  setupCustomSelects();

  el.skillLevel.addEventListener('change', function () {
    var picked = SKILL_LEVELS.filter(function (l) { return l.key === el.skillLevel.value; })[0];
    if (picked && picked.locked) {
      el.skillLevel.value = lastSkillLevel;
      syncCustomSelects();
      toast('宿主技能超过当前系统等级限制，「' + picked.label + '」等级尚未解锁。', { level: 'WARN' });
      return;
    }
    lastSkillLevel = el.skillLevel.value;
  });

  el.skillMode.addEventListener('change', function () {
    var byLevel = el.skillMode.value === 'level';
    el.skillLevelWrap.classList.toggle('hidden', !byLevel);
    el.skillHoursWrap.classList.toggle('hidden', byLevel);
  });

  /* 受系统等级限制：无论累计多少小时，展示等级都不会越过最高的未锁定等级。 */
  function levelForHours(h) {
    var current = SKILL_LEVELS[0];
    for (var i = 0; i < SKILL_LEVELS.length; i++) {
      if (!SKILL_LEVELS[i].locked && h >= SKILL_LEVELS[i].minHours) { current = SKILL_LEVELS[i]; }
    }
    return current;
  }

  function exceedsSystemLimit(h) {
    return !!FIRST_LOCKED_LEVEL && h >= FIRST_LOCKED_LEVEL.minHours;
  }

  /* 完成记录独立保存：删除备注、恢复或重复导入均不会再次结算小时。 */
  function completionForNote(id) {
    return state.noteCompletions.find(function (item) { return item.id === id; });
  }

  function completedNoteHours(skill) {
    var counted = Object.create(null);
    return state.noteCompletions.reduce(function (sum, item) {
      if (counted[item.id] || item.skillId !== skill.id) { return sum; }
      counted[item.id] = true;
      return sum + item.hours;
    }, 0);
  }

  /* 技能实际小时 = 手动基准 + 时间记录 + 备注完成小时（含负数退步）。 */
  function entryHoursFor(name) {
    var key = normalize(name);
    var minutes = state.entries.reduce(function (sum, e) {
      return normalize(e.category) === key ? sum + entryDuration(e) : sum;
    }, 0);
    return minutes / 60;
  }

  function effectiveHours(skill) {
    return (Number(skill.hours) || 0) + entryHoursFor(skill.name) + completedNoteHours(skill) + (practice ? practice.ms(skill.id)/3600000 : 0);
  }

  function skillByName(name) {
    return state.skills.filter(function (s2) { return normalize(s2.name) === normalize(name); })[0];
  }

  function notifySkillLevelUp(skill, previousHours, currentHours) {
    var previousLevel = levelForHours(previousHours);
    var currentLevel = levelForHours(currentHours);
    if (SKILL_LEVELS.indexOf(currentLevel) <= SKILL_LEVELS.indexOf(previousLevel)) { return; }
    toast('技能【' + skill.name + '】已提升至「' + currentLevel.label + '」阶段，累计 ' +
      currentHours.toFixed(1) + ' 小时。', { level: 'REWARD' });
  }

  el.skillForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var name = el.skillName.value.trim();
    if (!name) {
      toast('请宿主先填写技能名称。', { level: 'WARN' });
      el.skillName.focus();
      return;
    }

    var hoursValue;
    if (el.skillMode.value === 'level') {
      var levelKey = el.skillLevel.value;
      var levelDef = SKILL_LEVELS.filter(function (l) { return l.key === levelKey; })[0];
      hoursValue = levelDef ? levelDef.minHours : 0;
    } else {
      hoursValue = Number(el.skillHours.value);
      if (!Number.isFinite(hoursValue) || hoursValue < 0 || hoursValue > MAX_MANUAL_SKILL_HOURS) {
        if (hoursValue > MAX_MANUAL_SKILL_HOURS) {
          el.skillHours.value = '0';
          captureFormDraft('skill');
          persistUi();
        }
        toast('宿主技能超过当前系统等级限制，该技能等级尚未解锁', { level: 'WARN' });
        el.skillHours.focus();
        return;
      }
    }

    var existing = skillByName(name);
    var previousHours = existing ? effectiveHours(existing) : 0;
    if (!commitChange(function () {
      if (existing) { existing.hours = hoursValue; }
      else { state.skills.push({ id: uid(), name: name, hours: hoursValue }); }
      delete state.ui.formDrafts.skill;
    })) { return; }

    var total = effectiveHours(skillByName(name));
    var lv = levelForHours(total);
    toast('已录入技能【' + name + '】，当前等级：' + lv.label +
      '（累计 ' + total.toFixed(1) + ' 小时）。', { level: 'TRAIN' });
    notifySkillLevelUp(skillByName(name), previousHours, total);

    el.skillForm.reset();
    fillSkillLevelSelect();
    el.skillLevelWrap.classList.remove('hidden');
    el.skillHoursWrap.classList.add('hidden');
    delete state.ui.formDrafts.skill;
    persistUi();
    refreshAll();
  });

  el.skillList.addEventListener('click', function (event) {
    var target = event.target;
    if (!target.getAttribute) { return; }

    var cappedId = target.getAttribute('data-capped-skill');
    if (cappedId) {
      var capped = state.skills.filter(function (s2) { return s2.id === cappedId; })[0];
      if (capped) {
        toast('技能【' + capped.name + '】累计已突破 ' + FIRST_LOCKED_LEVEL.minHours +
          ' 小时，本应进入下一等级「' + FIRST_LOCKED_LEVEL.label +
          '」，但受当前系统等级限制，该等级尚未解锁。', { level: 'WARN' });
      }
      return;
    }

    var hideId = target.getAttribute('data-hide-skill');
    if (hideId) {
      if (state.hiddenSkills.includes(hideId) || !commitChange(function () { state.hiddenSkills.push(hideId); })) { return; }
      refreshAll();
      return;
    }

    var id = target.getAttribute('data-del-skill');
    if (!id) { return; }
    var skill = state.skills.filter(function (s2) { return s2.id === id; })[0];
    if (!skill) { return; }
    openConfirmModal('确认删除技能【' + skill.name + '】？删除后将同时移除该技能的累计记录。', function () {
      if (!commitChange(function () {
        state.skills = state.skills.filter(function (s2) { return s2.id !== id; });
        state.hiddenSkills = state.hiddenSkills.filter(function (hiddenId) { return hiddenId !== id; });
        state.entries = state.entries.filter(function (entry) { return normalize(entry.category) !== normalize(skill.name); });
        if (normalize(skill.name) === normalize(state.focus)) { state.focus = ''; }
      })) { return; }
      toast('技能【' + skill.name + '】记录已从面板抹除。', { level: 'TRAIN' });
      refreshAll();
    });
  });

  el.hiddenSkillList.addEventListener('click', function (event) {
    var target = event.target;
    var showId = target.getAttribute && target.getAttribute('data-show-skill');
    if (!showId) { return; }
    if (!commitChange(function () { state.hiddenSkills = state.hiddenSkills.filter(function (hiddenId) { return hiddenId !== showId; }); })) { return; }
    refreshAll();
  });

  el.hiddenSkillToggle.addEventListener('click', function () {
    hiddenSkillListCollapsed = !hiddenSkillListCollapsed;
    renderHiddenSkillToggle();
    persistCollapseState();
  });

  el.skillListToggle.addEventListener('click', function () {
    skillListCollapsed = !skillListCollapsed;
    renderSkillListToggle();
    persistCollapseState();
  });

  el.achListToggle.addEventListener('click', function () {
    achievementListCollapsed = !achievementListCollapsed;
    renderAchievementListToggle();
    persistCollapseState();
  });

  function showSkillSummary() {
    var skills = visibleSkills();
    openDetailModal('技能列表', skills.length
      ? skills.map(function (s2) {
        return '<div class="detail-row"><span>' + escapeHtml(s2.name) + '</span><b>' +
          escapeHtml(levelForHours(effectiveHours(s2)).label) + '</b></div>';
      }).join('')
      : '<p class="hint">暂无可见技能。</p>', { kind: 'skills' });
  }
  el.attrSkillSummary.addEventListener('click', showSkillSummary);

  function showAchievementSummary() {
    var achievements = visibleAchievements();
    openDetailModal('成就列表', achievements.length
      ? achievements.map(function (a2) {
        return '<div class="detail-row achievement-summary-row"><span>' + escapeHtml(a2.name) +
          (a2.desc ? '<small>' + escapeHtml(a2.desc) + '</small>' : '') +
          '</span><b>+' + a2.points + '</b></div>';
      }).join('')
      : '<p class="hint">暂无成就。</p>', { kind: 'achievements' });
  }
  el.attrAchSummary.addEventListener('click', showAchievementSummary);

  el.achList.addEventListener('click', function (event) {
    var target = event.target.closest('.ach-item[data-achievement-detail]');
    if (!target) { return; }
    openAchievementDetail(target.getAttribute('data-achievement-detail'));
  });

  el.achList.addEventListener('keydown', function (event) {
    var target = event.target.closest('.ach-item[data-achievement-detail]');
    if (!target || (event.key !== 'Enter' && event.key !== ' ')) { return; }
    event.preventDefault();
    openAchievementDetail(target.getAttribute('data-achievement-detail'));
  });

  el.hiddenAchievementList.addEventListener('click', function (event) {
    var target = event.target.closest('.ach-item[data-achievement-detail]');
    if (!target) { return; }
    openAchievementDetail(target.getAttribute('data-achievement-detail'));
  });

  el.hiddenAchievementList.addEventListener('keydown', function (event) {
    var target = event.target.closest('.ach-item[data-achievement-detail]');
    if (!target || (event.key !== 'Enter' && event.key !== ' ')) { return; }
    event.preventDefault();
    openAchievementDetail(target.getAttribute('data-achievement-detail'));
  });

  el.hiddenAchievementToggle.addEventListener('click', function () {
    hiddenAchievementListCollapsed = !hiddenAchievementListCollapsed;
    renderHiddenAchievementToggle();
    persistCollapseState();
  });

  function openAchievementDetail(achievementId) {
    var achievement = state.achievements.filter(function (a2) { return a2.id === achievementId; })[0];
    if (!achievement) { return; }
    var isHidden = state.hiddenAchievements.indexOf(achievementId) >= 0;
    openDetailModal('成就详情',
      '<div class="detail-row"><span>任务名称</span><b>' + escapeHtml(achievement.name) + '</b></div>' +
      '<div class="detail-row detail-row-description"><span>任务描述</span><b>' + escapeHtml(achievement.desc || '暂无描述。') + '</b></div>' +
      '<div class="detail-row"><span>成就点</span><b>+' + achievement.points + '</b></div>', { kind: 'achievement', id: achievementId });
    el.detailAchievementToggle.textContent = isHidden ? '显示' : '隐藏';
    el.detailAchievementToggle.setAttribute('data-achievement-' + (isHidden ? 'show' : 'hide'), achievementId);
    el.detailAchievementToggle.classList.remove('hidden');
  }

  function readTabValue(key) {
    try { return window.sessionStorage.getItem(STORAGE_KEY + '.' + key); }
    catch (error) { return null; }
  }

  function writeTabValue(key, value) {
    try {
      if (value === null) { window.sessionStorage.removeItem(STORAGE_KEY + '.' + key); }
      else { window.sessionStorage.setItem(STORAGE_KEY + '.' + key, value); }
      return true;
    } catch (error) { return false; }
  }

  // 只保存可由当前数据重建的详情和手动输入的草稿，文件句柄及待确认动作不进入此记录。
  function saveDetailView(view) {
    detailView = view || null;
    if (!writeTabValue('detail', view ? JSON.stringify(view) : null) && view && view.kind === 'import') {
      writeTabValue('detail', null);
      toast('当前标签无法保存导入草稿，请保留原文。', { level: 'WARN', transient: true });
    }
  }

  function restoreDetailView() {
    var view;
    try { view = JSON.parse(readTabValue('detail')); } catch (error) { return; }
    if (!view) { return; }
    if (view.tab === state.ui.activeTab && (!view.date || view.date === state.viewDate) && !dialogs.activeMask()) {
      if (view.kind === 'skills') { showSkillSummary(); }
      if (view.kind === 'achievements') { showAchievementSummary(); }
      if (view.kind === 'achievement') { openAchievementDetail(view.id); }
      if (view.kind === 'trash') { renderLogTrashModal(); }
      if (view.kind === 'notes') { showTimelineNotes(view.second); }
      if (view.kind === 'entry') {
        var entry = state.entries.find(function (item) { return item.id === view.id; });
        if (entry) { showTimelineEntry(entry); }
      }
      if (view.kind === 'blank') {
        var blank = renderedTimelineBlanks.find(function (item) { return item.start === view.start && item.end === view.end; });
        if (blank) { showTimelineBlank(blank); }
      }
      if (view.kind === 'import' && el.backupFormat.value === 'file') { showImportModal(view); }
    }
    if (detailView) { el.detailBody.scrollTop = Math.max(0, Number(view.scrollTop) || 0); }
    else { saveDetailView(null); }
  }

  function rememberDetailScroll() {
    if (detailView && detailView.kind !== 'import' && detailView.scrollTop !== el.detailBody.scrollTop) {
      detailView.scrollTop = el.detailBody.scrollTop;
      saveDetailView(detailView);
    }
  }
  el.detailBody.addEventListener('scroll', rememberDetailScroll, { passive: true });

  function openDetailModal(title, body, view) {
    var scrollTop = logTrashOpen && view && view.kind === 'trash' ? el.detailBody.scrollTop : 0;
    if (view) { view.tab = state.ui.activeTab; }
    saveDetailView(view);
    logTrashOpen = false;
    el.detailTitle.textContent = title;
    el.detailBody.innerHTML = body;
    el.detailCopyBackup.classList.add('hidden');
    el.detailDownloadBackup.classList.add('hidden');
    el.detailUpdateBackup.classList.add('hidden');
    el.detailPasteImport.classList.add('hidden');
    el.detailUploadImport.classList.add('hidden');
    el.detailChooseImport.classList.add('hidden');
    el.detailFolderAction.classList.add('hidden');
    el.detailFolderBack.classList.add('hidden');
    el.detailFolderAction.disabled = false;
    el.detailTrashClear.classList.add('hidden');
    el.detailUploadImport.disabled = false;
    el.detailUpdateBackup.disabled = false;
    el.detailFillBlank.classList.add('hidden');
    el.detailAchievementToggle.classList.add('hidden');
    el.detailAchievementToggle.removeAttribute('data-achievement-hide');
    el.detailAchievementToggle.removeAttribute('data-achievement-show');
    dialogs.open(el.detailModal, closeDetailModal, el.detailClose);
    el.detailClose.focus({ preventScroll: true });
    el.detailBody.scrollTop = scrollTop;
  }

  function closeDetailModal() {
    logTrashOpen = false;
    saveDetailView(null);
    backupSession++;
    if (folderUpdateCheck) {
      folderUpdateCheck.abort();
      finishFolderOperation(folderUpdateCheck);
    }
    pendingImport = null;
    pendingFileUpdate = null;
    pendingFolderImport = null;
    pendingFolderUpdate = null;
    dialogs.close(el.detailModal, !restoringUi);
    backupCopyText = '';
  }

  el.detailClose.addEventListener('click', closeDetailModal);
  el.detailCopyBackup.addEventListener('click', copyBackupJson);
  el.detailDownloadBackup.addEventListener('click', saveNewBackup);
  el.detailUpdateBackup.addEventListener('click', updateBackupFile);
  el.detailChooseImport.addEventListener('click', chooseBackupFile);
  el.detailModal.addEventListener('click', function (event) {
    if (event.target === el.detailModal) { closeDetailModal(); }
  });
  el.detailModal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { closeDetailModal(); }
  });

  el.detailAchievementToggle.addEventListener('click', function (event) {
    var target = event.currentTarget;
    var hideId = target.getAttribute && target.getAttribute('data-achievement-hide');
    var showId = target.getAttribute && target.getAttribute('data-achievement-show');
    var achievementId = hideId || showId;
    if (!achievementId) { return; }
    if (!commitChange(function () {
      if (hideId && !state.hiddenAchievements.includes(achievementId)) { state.hiddenAchievements.push(achievementId); }
      if (showId) { state.hiddenAchievements = state.hiddenAchievements.filter(function (id) { return id !== achievementId; }); }
    })) { return; }
    closeDetailModal();
    refreshAll();
  });

  el.detailFillBlank.addEventListener('click', function () {
    if (pendingEntryEdit) {
      var hasEntryInput = !!el.activity.value.trim();
      if (hasEntryInput) {
        toast('当前记录输入框已有内容，无法跳转。', { level: 'WARN' });
        return;
      }
      var entry = pendingEntryEdit;
      var entryStart = stampParts(entryStartStamp(entry));
      var entryEnd = stampParts(entryEndStamp(entry));
      el.startDate.value = entryStart.date;
      el.startTime.value = toInputClock(entryStart.minutes);
      entryStartSecond = Math.round((entryStart.minutes - Math.floor(entryStart.minutes)) * 60);
      el.endDate.value = entryEnd.date;
      el.endTime.value = toInputClock(entryEnd.minutes);
      entryEndSecond = Math.round((entryEnd.minutes - Math.floor(entryEnd.minutes)) * 60);
      el.category.value = entry.category || '';
      el.activity.value = entry.activity;
      el.level.value = entry.level || 'INFO';
      syncCurrentField(el.endDate);
      syncCurrentField(el.endTime);
      syncCustomSelects();
      state.viewDate = entryStart.date;
      el.viewDate.value = entryStart.date;
      editingEntryId = entry.id;
      captureEntryDraft();
      persistUi();
      pendingEntryEdit = null;
      closeDetailModal();
      setActiveTab('entry');
      window.setTimeout(function () { el.activity.focus(); }, 30);
      return;
    }
    if (!pendingBlankRange) { return; }
    var start = stampParts(pendingBlankRange.start);
    var end = stampParts(pendingBlankRange.end);
    editingEntryId = null;
    el.startDate.value = start.date;
    el.startTime.value = toInputClock(start.minutes);
    entryStartSecond = Math.round((start.minutes - Math.floor(start.minutes)) * 60);
    el.endDate.value = end.date;
    el.endTime.value = toInputClock(end.minutes);
    entryEndSecond = null;
    syncCurrentField(el.endDate);
    syncCurrentField(el.endTime);
    state.viewDate = start.date;
    el.viewDate.value = start.date;
    captureEntryDraft();
    persistUi();
    pendingBlankRange = null;
    closeDetailModal();
    setActiveTab('entry');
    window.setTimeout(function () { el.activity.focus(); }, 30);
  });

  function sortedSkills() {
    return state.skills.slice().sort(function (a2, b2) {
      return effectiveHours(b2) - effectiveHours(a2);
    });
  }

  function visibleSkills() {
    return sortedSkills().filter(function (s2) {
      return state.hiddenSkills.indexOf(s2.id) < 0;
    });
  }

  function renderSkills() {
    var skills = visibleSkills();
    if (!skills.length) {
      el.skillList.innerHTML = '<li class="empty">暂无可见技能记录。</li>';
      return;
    }
    el.skillList.innerHTML = skills.map(function (s2) {
      var h = effectiveHours(s2);
      var lv = levelForHours(h);
      var next = SKILL_LEVELS[SKILL_LEVELS.indexOf(lv) + 1];
      var skillEnhancementInfo = skillEnhancement(s2);
      var capped = exceedsSystemLimit(h);
      // 受系统等级限制时不直接铺开文字，改为点击 [!] 后弹出提示窗。
      var progressText = capped
        ? ''
        : (next ? '距「' + next.label + '」还差 ' + Math.max(next.minHours - h, 0).toFixed(1) + ' 小时' : '');
      return '<li class="skill-item' + (capped ? ' capped' : '') + '">' +
        '<div class="skill-head">' +
        '<span class="skill-name">' + escapeHtml(s2.name) + '</span>' +
        '<span class="skill-actions">' +
        (capped ? '<button type="button" class="del warn" data-capped-skill="' + escapeHtml(s2.id) + '" title="系统提示">[!]</button>' : '') +
        '<button type="button" class="del" data-hide-skill="' + escapeHtml(s2.id) + '" title="隐藏技能项">隐藏</button>' +
        '<button type="button" class="del" data-del-skill="' + escapeHtml(s2.id) + '" title="删除技能">删除</button>' +
        '</span>' +
        '<span class="skill-lv">' + lv.label + '</span>' +
        (skillEnhancementInfo && !skillEnhancementInfo.next.locked && state.points.achievement >= skillEnhancementInfo.cost
          ? '<button type="button" class="attr-plus" data-skill-plus="' + escapeHtml(s2.id) + '" data-enhance-label="' + escapeHtml(s2.name) + '（' + skillEnhancementInfo.current.label + ' → ' + skillEnhancementInfo.next.label + '）" data-enhance-cost="' + skillEnhancementInfo.cost + '" aria-label="强化技能" title="' + escapeHtml(s2.name) + '：' + skillEnhancementInfo.current.label + '→' + skillEnhancementInfo.next.label + '，需要 ' + skillEnhancementInfo.cost + ' 成就点">+</button>'
          : '') +
        '</div>' +
        '<div class="skill-meta">累计 ' + h.toFixed(1) + ' 小时' +
        (practice && practice.ms(s2.id) ? ' · 联动投入 ' + practice.summary(s2.id) : '') +
        (progressText ? ' · ' + progressText : '') + '</div>' +
        '</li>';
    }).join('');
  }

  function renderHiddenSkills() {
    var skills = sortedSkills().filter(function (s2) {
      return state.hiddenSkills.indexOf(s2.id) >= 0;
    });
    el.hiddenSkillsBlock.classList.toggle('hidden', !skills.length);
    if (!skills.length) { return; }
    el.hiddenSkillList.innerHTML = skills.map(function (s2) {
      var h = effectiveHours(s2);
      return '<li class="skill-item hidden-skill-item">' +
        '<div class="skill-head"><span class="skill-name">' + escapeHtml(s2.name) + '</span>' +
        '<button type="button" class="del" data-show-skill="' + escapeHtml(s2.id) + '">显示</button>' +
        '<span class="skill-lv">' + levelForHours(h).label + '</span></div>' +
        '<div class="skill-meta">累计 ' + h.toFixed(1) + ' 小时</div>' +
        '</li>';
    }).join('');
    renderHiddenSkillToggle();
  }

  function renderHiddenSkillToggle() {
    el.hiddenSkillList.classList.toggle('hidden', hiddenSkillListCollapsed);
    el.hiddenSkillToggle.textContent = hiddenSkillListCollapsed ? '展开' : '折叠';
    el.hiddenSkillToggle.setAttribute('aria-expanded', String(!hiddenSkillListCollapsed));
    el.hiddenSkillToggle.setAttribute('aria-label', hiddenSkillListCollapsed ? '展开隐藏技能' : '折叠隐藏技能');
    el.hiddenSkillToggle.title = hiddenSkillListCollapsed ? '展开隐藏技能' : '折叠隐藏技能';
  }

  function renderSkillListToggle() {
    el.skillList.classList.toggle('hidden', skillListCollapsed);
    el.skillListToggle.setAttribute('aria-expanded', String(!skillListCollapsed));
    el.skillListToggle.textContent = skillListCollapsed ? '展开' : '折叠';
    el.skillListToggle.setAttribute('aria-label', skillListCollapsed ? '展开技能项' : '折叠技能');
    el.skillListToggle.title = skillListCollapsed ? '展开技能项' : '折叠技能';
  }

  function renderAchievementListToggle() {
    el.achList.classList.toggle('hidden', achievementListCollapsed);
    el.achListToggle.textContent = achievementListCollapsed ? '展开' : '折叠';
    el.achListToggle.setAttribute('aria-expanded', String(!achievementListCollapsed));
    el.achListToggle.setAttribute('aria-label', achievementListCollapsed ? '展开成就' : '折叠成就');
    el.achListToggle.title = achievementListCollapsed ? '展开成就' : '折叠成就';
  }

  function visibleAchievements() {
    return state.achievements.filter(function (a2) {
      return state.hiddenAchievements.indexOf(a2.id) < 0;
    });
  }

  function renderHiddenAchievementToggle() {
    el.hiddenAchievementList.classList.toggle('hidden', hiddenAchievementListCollapsed);
    el.hiddenAchievementToggle.textContent = hiddenAchievementListCollapsed ? '展开' : '折叠';
    el.hiddenAchievementToggle.setAttribute('aria-expanded', String(!hiddenAchievementListCollapsed));
    el.hiddenAchievementToggle.setAttribute('aria-label', hiddenAchievementListCollapsed ? '展开隐藏成就' : '折叠隐藏成就');
    el.hiddenAchievementToggle.title = hiddenAchievementListCollapsed ? '展开隐藏成就' : '折叠隐藏成就';
  }

  function renderHiddenAchievements() {
    var achievements = state.achievements.filter(function (a2) {
      return state.hiddenAchievements.indexOf(a2.id) >= 0;
    });
    el.hiddenAchievementsBlock.classList.toggle('hidden', !achievements.length);
    if (!achievements.length) { return; }
    el.hiddenAchievementList.innerHTML = achievements.map(function (a2) {
      return '<li class="ach-item hidden-achievement-item" data-achievement-detail="' + escapeHtml(a2.id) + '" tabindex="0" role="button" aria-label="查看隐藏成就：' + escapeHtml(a2.name) + '">' +
        '<div class="ach-head"><span class="ach-name">' + escapeHtml(a2.name) + '</span>' +
        (a2.desc ? '<span class="ach-desc">' + escapeHtml(a2.desc) + '</span>' : '') +
        '<span class="ach-pt">+' + a2.points + '</span></div>' +
        '</li>';
    }).join('');
    renderHiddenAchievementToggle();
  }

  /* ---------- 成就：支线任务完成即成就，可在详情中隐藏 ---------- */
  function renderAchievements() {
    var achievements = visibleAchievements();
    if (!achievements.length) {
      el.achList.innerHTML = '<li class="empty">暂无成就，完成一条支线任务即可刻下第一枚成就。</li>';
      renderAchievementListToggle();
      return;
    }
    el.achList.innerHTML = achievements.map(function (a2) {
      var achievementId = escapeHtml(a2.id);
      return '<li class="ach-item" data-achievement-detail="' + achievementId + '" tabindex="0" role="button" aria-label="查看成就：' + escapeHtml(a2.name) + '">' +
        '<div class="ach-head"><span class="ach-name">' + escapeHtml(a2.name) + '</span>' +
        (a2.desc ? '<span class="ach-desc">' + escapeHtml(a2.desc) + '</span>' : '') +
        '<span class="ach-pt">+' + a2.points + '</span></div>' +
        '</li>';
    }).join('');
    renderAchievementListToggle();
  }

  /* ---------- 复写时间段 ---------- */
  el.entryForm.addEventListener('submit', function (event) {
    event.preventDefault();

    var startDate = el.startDate.value;
    var endDate = el.endDate.value;
    var startRaw = el.startTime.value;
    var endRaw = el.endTime.value;
    var category = el.category.value.trim();
    var activity = el.activity.value.trim();

    if (!startDate || !startRaw || !activity) {
      toast('输入不完整，请宿主补全开始日期、开始时间和作为。', { level: 'WARN' });
      return;
    }

    var start = toMinutes(startRaw);
    if (startRaw.split(':').length < 3 && Number.isFinite(entryStartSecond)) {
      start += entryStartSecond / 60;
    }
    if (!isValidDateString(startDate) || !Number.isFinite(start) || start < 0 || start >= DAY_MINUTES) {
      toast('开始日期或时间格式无效，请宿主检查输入。', { level: 'WARN' });
      return;
    }
    var startStamp = dateTimeStamp(startDate, start);
    if (!endDate || !endRaw) {
      var now = new Date();
      if (!endDate) {
        endDate = todayStr();
        el.endDate.value = endDate;
        syncCurrentField(el.endDate);
      }
      if (!endRaw) {
        endRaw = toInputClock(now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60);
        el.endTime.value = endRaw;
        syncCurrentField(el.endTime);
      }
    }
    if (!endDate) {
      toast('输入不完整，请宿主补全结束日期。', { level: 'WARN' });
      return;
    }
    var end = toMinutes(endRaw);
    if (endRaw.split(':').length < 3) {
      end += (Number.isFinite(entryEndSecond) ? entryEndSecond : new Date().getSeconds()) / 60;
    }
    if (!isValidDateString(endDate) || !Number.isFinite(end) || end < 0 || end > DAY_MINUTES) {
      toast('结束日期或时间格式无效，请宿主检查输入。', { level: 'WARN' });
      return;
    }
    var endStamp = dateTimeStamp(endDate, end);
    if (endStamp <= startStamp) {
      toast('时间悖论警告：结束日期时间须晚于开始日期时间。', { level: 'ERROR' });
      el.endDate.value = '';
      el.endTime.value = '';
      syncCurrentField(el.endDate);
      syncCurrentField(el.endTime);
      captureEntryDraft();
      persistUi();
      return;
    }
    var skillBeforeEntry = skillByName(category);
    var previousSkillHours = skillBeforeEntry ? effectiveHours(skillBeforeEntry) : 0;
    var newEntry = {
      id: editingEntryId || uid(),
      date: startDate,
      startDate: startDate,
      endDate: endDate,
      start: start,
      end: end,
      category: category,
      activity: activity,
      createdAt: new Date().toISOString(),
      level: el.level.value
    };
    function writeEntry(rewrite, confirmedKey) {
      syncBackupState();
      var conflicts = entriesOverlapping(startStamp, endStamp, editingEntryId);
      var key = JSON.stringify(conflicts);
      if (conflicts.length && key !== confirmedKey) {
        openConfirmModal('检测到 ' + conflicts.length + ' 条时间记录重叠：\n' + conflicts.map(function (entry) {
          return (entry.startDate || entry.date) + ' ' + toClock(entry.start) + ' → ' + (entry.endDate || entry.date) + ' ' + toClock(entry.end) + '\n' + entry.activity;
        }).join('\n\n') + '\n\n更正后，被覆盖的旧时段会移入回收站，未覆盖部分保留。', function () {
          writeEntry(true, key);
        }, '更正并保留旧记录');
        return;
      }
      if (!commitChange(function () {
        if (editingEntryId) {
          var original = state.entries.find(function (entry) { return entry.id === editingEntryId; });
          if (original && !sameLogRecord(original, newEntry)) {
            trashEntryRange(original, entryStartStamp(original), entryEndStamp(original), 'edited');
          }
          state.entries = state.entries.filter(function (entry) { return entry.id !== editingEntryId; });
        }
        if (rewrite) { rewriteOverlappingEntries(startStamp, endStamp, newEntry); }
        else { state.entries.push(newEntry); }
        state.ui.entryDraft = null;
        state.viewDate = startDate;
      })) { return; }
      editingEntryId = null;
      entryEndSecond = null;

      state.viewDate = startDate;
      el.viewDate.value = startDate;
      el.activity.value = '';
      applyEntryDefaults();
      el.startDate.value = endDate;
      state.ui.entryDraft = null;
      persistUi();

      var rangeLabel = startDate === endDate
        ? startDate + ' ' + toClock(start) + '-' + toClock(end)
        : startDate + ' ' + toClock(start) + '至' + endDate + ' ' + toClock(end);
      toast((rewrite ? '已更正：' : '已记录：') + rangeLabel + '\n技能：' + (category || '未指定') +
        ' · +' + hours(endStamp - startStamp) + ' h', { level: 'TRAIN' });

      var skill = skillByName(category);
      if (skill) {
        var currentSkillHours = effectiveHours(skill);
        var lv = levelForHours(currentSkillHours);
        toast('技能【' + skill.name + '】累计时间已更新，当前等级：' + lv.label +
          '（累计 ' + currentSkillHours.toFixed(1) + ' 小时）。', { level: 'TRAIN' });
        notifySkillLevelUp(skill, previousSkillHours, currentSkillHours);
      }
      refreshAll();
      flashTab('timeline');
    }

    writeEntry(false);

    // 数据更新后立即刷新全部面板，无需切换标签页。
  });

  /* ---------- 备注：独立保存，不推进时间段 ---------- */
  function closeNoteEditModal() {
    var id = pendingNoteEdit && pendingNoteEdit.id;
    pendingNoteEdit = null;
    dialogs.close(el.noteEditModal, !restoringUi);
    el.noteEditInput.value = '';
    var trigger = Array.prototype.find.call(el.noteView.querySelectorAll('[data-note-edit]'), function (item) { return item.dataset.noteEdit === id; });
    if (!restoringUi && state.ui.noteEditDraft) { state.ui.noteEditDraft = null; persistUi(); }
    if (trigger && !restoringUi) { trigger.focus({ preventScroll: true }); }
  }

  function openNoteEditModal(id, draft) {
    if (!restoringUi) { syncBackupState(); }
    var note = state.notes.find(function (item) { return item.id === id; });
    if (!note || note.deletedAt || isRegressionNote(note)) { return false; }
    pendingNoteEdit = { id: id, originalText: draft ? draft.originalText : note.text };
    el.noteEditMeta.textContent = '记录于 ' + formatCreatedAt(note.createdAt) + (completionForNote(id) ? ' · 已完成' : ' · 未完成');
    el.noteEditInput.value = draft ? draft.text : note.text;
    dialogs.open(el.noteEditModal, closeNoteEditModal, el.noteEditInput);
    el.noteEditInput.focus({ preventScroll: true });
    saveDialogDrafts();
    return true;
  }

  function saveNoteEdit(confirmedText) {
    if (!pendingNoteEdit) { return; }
    var text = el.noteEditInput.value.trim();
    if (!text) { toast('备注内容不能为空。', { level: 'WARN' }); el.noteEditInput.focus(); return; }
    syncBackupState();
    var note = state.notes.find(function (item) { return item.id === pendingNoteEdit.id; });
    if (!note || note.deletedAt || isRegressionNote(note)) {
      closeNoteEditModal();
      refreshAll();
      toast('这条备注已被删除或移入回收站，未保存修改。', { level: 'WARN' });
      return;
    }
    if (note.text !== pendingNoteEdit.originalText && note.text !== confirmedText && note.text !== text) {
      var latestText = note.text;
      openConfirmModal('这条备注已在其他页面修改。\n\n当前内容：\n' + latestText + '\n\n你编辑的内容：\n' + text + '\n\n确认用你编辑的内容替换？', function () {
        saveNoteEdit(latestText);
      }, '替换并保存');
      return;
    }
    if (!commitChange(function () { note.text = text; state.ui.noteEditDraft = null; })) { return; }
    refreshAll();
    closeNoteEditModal();
    toast('备注已修改。');
  }

  el.noteEditCancel.addEventListener('click', closeNoteEditModal);
  el.noteEditModal.addEventListener('click', function (event) {
    if (event.target === el.noteEditModal) { closeNoteEditModal(); }
  });
  el.noteEditModal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { closeNoteEditModal(); }
  });
  el.noteEditForm.addEventListener('submit', function (event) { event.preventDefault(); saveNoteEdit(); });

  function closeNoteCompleteModal() {
    pendingNoteId = null;
    dialogs.close(el.noteCompleteModal, !restoringUi);
    if (openCustomSelect && openCustomSelect.select === el.noteCompleteSkill) { closeCustomSelect(openCustomSelect); }
    if (!restoringUi && state.ui.noteCompleteDraft) { state.ui.noteCompleteDraft = null; persistUi(); }
  }

  function preferredNoteSkillId(draftSkillId) {
    var preferred = [draftSkillId, state.ui.noteCompleteSkillId];
    for (var index = 0; index < preferred.length; index++) {
      if (state.skills.some(function (skill) { return skill.id === preferred[index]; })) { return preferred[index]; }
    }
    var focus = skillByName(state.focus);
    var first = sortedSkills()[0];
    return focus ? focus.id : (first ? first.id : '');
  }

  function openNoteCompleteModal(id, draft) {
    var note = state.notes.find(function (item) { return item.id === id; });
    if (!note || note.deletedAt || completionForNote(id)) { return false; }
    pendingNoteId = id;
    el.noteCompleteText.textContent = note.text;
    el.noteCompleteHours.value = draft ? draft.hours : '';
    el.noteCompleteSkill.innerHTML = sortedSkills().map(function (skill) {
      return '<option value="' + escapeHtml(skill.id) + '">' + escapeHtml(skill.name) + '</option>';
    }).join('');
    el.noteCompleteSkill.value = preferredNoteSkillId(draft && draft.skillId);
    var empty = !state.skills.length;
    el.noteCompleteEmpty.classList.toggle('hidden', !empty);
    el.noteCompleteAddSkill.classList.toggle('hidden', !empty);
    el.noteCompleteAccept.disabled = empty;
    syncCustomSelects();
    dialogs.open(el.noteCompleteModal, closeNoteCompleteModal, el.noteCompleteHours);
    if (empty) { el.noteCompleteAddSkill.focus({ preventScroll: true }); }
    else { el.noteCompleteHours.focus({ preventScroll: true }); }
    saveDialogDrafts();
    return true;
  }

  el.noteCompleteCancel.addEventListener('click', closeNoteCompleteModal);
  el.noteCompleteModal.addEventListener('click', function (event) {
    if (event.target === el.noteCompleteModal) { closeNoteCompleteModal(); }
  });
  el.noteCompleteModal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { closeNoteCompleteModal(); }
  });
  el.noteCompleteAddSkill.addEventListener('click', function () {
    closeNoteCompleteModal();
    setActiveTab('attr');
    el.skillName.focus();
  });
  el.noteCompleteForm.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!pendingNoteId) { return; }
    syncBackupState();
    var note = state.notes.find(function (item) { return item.id === pendingNoteId; });
    if (!note || note.deletedAt || completionForNote(note.id)) {
      closeNoteCompleteModal();
      refreshAll();
      toast('这条备注已被处理，请查看最新状态。', { level: 'WARN' });
      return;
    }
    var skill = state.skills.find(function (item) { return item.id === el.noteCompleteSkill.value; });
    var hoursValue = Number(el.noteCompleteHours.value.trim());
    if (!skill) { toast('请先选择一个现有技能。', { level: 'WARN' }); return; }
    if (!Number.isFinite(hoursValue) || hoursValue <= 0 || hoursValue > MAX_MANUAL_SKILL_HOURS) {
      toast('投入小时需大于 0 且不超过 ' + MAX_MANUAL_SKILL_HOURS + '，可填写小数。', { level: 'WARN' });
      el.noteCompleteHours.focus();
      return;
    }
    var previousHours = effectiveHours(skill);
    var completion = { id: note.id, skillId: skill.id, skillName: skill.name, hours: hoursValue, completedAt: new Date().toISOString(),
      noteText: note.text, noteDate: note.date, noteCreatedAt: note.createdAt };
    if (!commitChange(function () {
      state.noteCompletions.push(completion);
      state.ui.noteCompleteSkillId = skill.id;
      state.ui.noteCompleteDraft = null;
    })) { return; }
    closeNoteCompleteModal();
    refreshAll();
    var saved = completionForNote(note.id);
    toast('备注已完成，技能【' + saved.skillName + '】计入 ' + saved.hours + ' 小时。', { level: 'TRAIN' });
    if (saved.skillId === skill.id) { notifySkillLevelUp(skill, previousHours, effectiveHours(skill)); }
  });

  /* 退步使用独立表单和列表，负数结算仍沿用原有小时账本，兼容旧备份。 */
  function renderRegressionSkills(preferred) {
    var current = preferred === undefined ? el.regressionSkill.value : preferred;
    var choices = sortedSkills().map(function (skill) {
      return '<option value="' + escapeHtml(skill.id) + '">' + escapeHtml(skill.name) + '</option>';
    }).join('') || '<option value="">请先添加技能</option>';
    if (el.regressionSkill.innerHTML !== choices) { el.regressionSkill.innerHTML = choices; }
    var focus = skillByName(state.focus);
    var candidates = [current, state.ui.regressionSkillId, focus && focus.id];
    el.regressionSkill.value = candidates.find(function (id) {
      return state.skills.some(function (skill) { return skill.id === id; });
    }) || (sortedSkills()[0] || {}).id || '';
  }

  function captureRegressionDraft() {
    state.ui.regressionSkillId = el.regressionSkill.value;
    var hoursValue = el.regressionHours.value;
    state.ui.regressionDraft = hoursValue.trim() ? {
      id: state.ui.regressionDraft ? state.ui.regressionDraft.id : uid(),
      skillId: el.regressionSkill.value, hours: hoursValue
    } : null;
  }

  el.regressionForm.addEventListener('submit', function (event) {
    event.preventDefault();
    captureRegressionDraft();
    var draft = state.ui.regressionDraft;
    syncBackupState();
    var skill = state.skills.find(function (item) { return item.id === el.regressionSkill.value; });
    var hoursValue = Number(el.regressionHours.value.trim());
    if (!skill) { toast('请先添加并选择一个技能。', { level: 'WARN' }); el.regressionSkill.focus(); return; }
    if (!Number.isFinite(hoursValue) || hoursValue === 0 || Math.abs(hoursValue) > MAX_MANUAL_SKILL_HOURS) {
      toast('退步时间需非 0，绝对值不超过 ' + MAX_MANUAL_SKILL_HOURS + ' 小时，可填写小数。', { level: 'WARN' });
      el.regressionHours.focus();
      return;
    }
    var id = draft.id;
    if (completionForNote(id)) {
      state.ui.regressionDraft = null;
      el.regressionHours.value = '';
      persistUi(); refreshAll();
      return;
    }
    var regression = { id: id, skillId: skill.id, skillName: skill.name, hours: -Math.abs(hoursValue), completedAt: new Date().toISOString() };
    if (!commitChange(function () {
      state.noteCompletions.push(regression);
      state.ui.regressionSkillId = skill.id;
      state.ui.regressionDraft = null;
    })) { return; }
    el.regressionHours.value = '';
    refreshAll();
    flashTab('timeline');
    toast('退步已记录，技能【' + skill.name + '】计入 ' + regression.hours + ' 小时。', { level: 'WARN' });
  });

  [el.noteFilter, el.notePeriod].forEach(function (select) {
    select.addEventListener('change', function () {
      rememberNoteScroll();
      state.ui[select.id] = select.value;
      persistUi();
      renderNotes();
    });
  });

  el.noteSubmit.addEventListener('click', function () {
    var text = el.activity.value.trim();
    if (!text) {
      toast('请宿主在「作为」中填写备注内容。', { level: 'WARN' });
      return;
    }
    var now = new Date();
    var note = {
      id: uid(),
      date: now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()),
      createdAt: now.toISOString(),
      text: text
    };
    if (!commitChange(function () {
      state.notes.push(note);
      if (state.ui.entryDraft) { state.ui.entryDraft.activity = ''; }
    })) { return; }
    state.ui.noteFilter = 'pending';
    state.viewDate = note.date;
    el.viewDate.value = note.date;
    el.activity.value = '';
    captureEntryDraft();
    persistUi();
    render();
    flashTab('timeline');
    toast('备注已记录：' + formatCreatedAt(note.createdAt));
  });

  el.noteView.addEventListener('click', function (event) {
    var copy = event.target.closest('[data-note-copy]');
    if (copy) {
      var copiedNote = state.notes.find(function (item) { return item.id === copy.dataset.noteCopy; });
      if (copiedNote) { copyTextWithFeedback(copiedNote.text, '备注内容已复制。', '复制失败，请手动选中备注内容复制。'); }
      return;
    }
    var complete = event.target.closest('[data-note-complete]');
    if (complete) { openNoteCompleteModal(complete.dataset.noteComplete); return; }
    var restore = event.target.closest('[data-note-restore]');
    if (restore) {
      var restored = state.notes.find(function (item) { return item.id === restore.dataset.noteRestore; });
      if (restored && commitChange(function () { delete restored.deletedAt; })) { refreshAll(); toast('备注已恢复。'); }
      return;
    }
    var button = event.target.closest('[data-note-del]');
    if (!button) {
      var edit = event.target.closest('[data-note-edit]');
      var selection = window.getSelection();
      if (edit && !(selection && !selection.isCollapsed && edit.contains(selection.anchorNode))) { openNoteEditModal(edit.dataset.noteEdit); }
      return;
    }
    var id = button.getAttribute('data-note-del');
    var note = state.notes.filter(function (item) { return item.id === id; })[0];
    if (!note) { return; }
    if (!note.deletedAt) {
      if (!commitChange(function () { note.deletedAt = new Date().toISOString(); })) { return; }
      refreshAll();
      toast('备注已移入回收站。');
      return;
    }
    openConfirmModal('确认彻底删除这条备注？删除后无法恢复，已计入的技能小时会保留。', function () {
      if (!commitChange(function () { state.notes = state.notes.filter(function (item) { return item.id !== id; }); })) { return; }
      refreshAll();
      toast('备注已彻底删除。');
    }, '彻底删除');
  });
  el.noteView.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ') { return; }
    if (event.target.closest('.note-actions')) { return; }
    var edit = event.target.closest('[data-note-edit]');
    if (edit) { event.preventDefault(); openNoteEditModal(edit.dataset.noteEdit); }
  });

  /* ---------- 日期导航 ---------- */
  el.prevDay.addEventListener('click', function () { setViewDate(shiftDate(state.viewDate, -1)); });
  el.nextDay.addEventListener('click', function () { setViewDate(shiftDate(state.viewDate, 1)); });
  el.viewDate.addEventListener('change', function () {
    setViewDate(el.viewDate.value);
  });
  [el.prevNotePeriod, el.nextNotePeriod].forEach(function (button) {
    button.addEventListener('click', function () {
      var range = currentNoteScope().range;
      if (range) { setViewDate(button === el.prevNotePeriod ? range.previousDate : range.nextDate); }
    });
  });

  function sameLogRecord(left, right) {
    return entryStartStamp(left) === entryStartStamp(right) && entryEndStamp(left) === entryEndStamp(right) &&
      left.category === right.category && left.activity === right.activity && left.level === right.level;
  }

  function trashEntryRange(entry, startStamp, endStamp, reason) {
    state.trashEntries.push({ id: uid(), deletedAt: new Date().toISOString(), reason: reason || 'deleted',
      entry: entryWithRange(entry, startStamp, endStamp, entry.id) });
  }

  function removeEntrySlice(entryId, dateStr) {
    var dayStart = dateTimeStamp(dateStr, 0);
    var dayEnd = dayStart + DAY_MINUTES;
    var retained = [];
    state.entries.forEach(function (entry) {
      if (entry.id !== entryId) {
        retained.push(entry);
        return;
      }
      var entryStart = entryStartStamp(entry);
      var entryEnd = entryEndStamp(entry);
      if (entryEnd <= dayStart || entryStart >= dayEnd) {
        retained.push(entry);
        return;
      }
      trashEntryRange(entry, Math.max(entryStart, dayStart), Math.min(entryEnd, dayEnd));
      if (entryStart < dayStart) {
        retained.push(entryWithRange(entry, entryStart, dayStart, entry.id));
      }
      if (entryEnd > dayEnd) {
        retained.push(entryWithRange(entry, dayEnd, entryEnd, entryStart < dayStart ? uid() : entry.id));
      }
    });
    state.entries = retained;
  }

  function setViewDate(dateStr) {
    if (!isValidDateString(dateStr)) { el.viewDate.value = state.viewDate; return; }
    rememberNoteScroll();
    state.viewDate = dateStr;
    timelineZoom = { start: 0, end: DAY_MINUTES, anchor: null };
    timelineCursors = normalizeTimelineCursors(null);
    state.ui.timelineZoom = { start: 0, end: DAY_MINUTES };
    state.ui.timelineCursors = normalizeTimelineCursors(timelineCursors);
    el.viewDate.value = dateStr;
    persistUi();
    refreshAll();
  }

  /* ---------- 日志操作 ---------- */
  el.copyNotes.addEventListener('click', function () {
    var notes = filteredNotes(currentNoteScope());
    if (!notes.length) {
      toast('暂无备注可复制。', { level: 'WARN' });
      return;
    }
    var text = notes.map(function (note) {
      var completion = completionForNote(note.id);
      return '[' + formatCreatedAt(note.createdAt) + '] ' + note.text +
        (completion ? '\n' + (completion.hours < 0 ? '退步' : '已完成') + ' · ' + completion.skillName + ' ' + (completion.hours > 0 ? '+' : '') + completion.hours + ' 小时' : '');
    }).join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('已复制当前显示的 ' + notes.length + ' 条备注。');
      }, function () {
        toast('无法访问剪贴板，请宿主手动选择备注内容复制。', { level: 'WARN' });
      });
    } else {
      toast('当前环境不支持剪贴板，请宿主手动选择备注内容复制。', { level: 'WARN' });
    }
  });

  el.clearNotes.addEventListener('click', function () {
    var scope = currentNoteScope();
    var notes = filteredNotes(scope);
    if (!notes.length) {
      toast('暂无备注可清空。', { level: 'WARN' });
      return;
    }
    var trash = scope.filter === 'trash';
    var ids = new Set(notes.map(function (note) { return note.id; }));
    var message = scope.label + ' · ' + scope.dateLabel + '\n\n' + (trash ?
      '确认彻底删除显示的 ' + notes.length + ' 条备注？此操作无法恢复，已计入的技能小时会保留。' :
      '确认将显示的 ' + notes.length + ' 条备注移入回收站？');
    openConfirmModal(message, function () {
      syncBackupState();
      var targets = filteredNotes(scope).filter(function (note) { return ids.has(note.id); });
      if (targets.length !== notes.length) { refreshAll(); toast('备注列表已更新，请核对后重试。', { level: 'WARN' }); return; }
      if (!commitChange(function () {
        if (trash) {
          var removed = new Set(targets);
          state.notes = state.notes.filter(function (note) { return !removed.has(note); });
        } else {
          var deletedAt = new Date().toISOString();
          targets.forEach(function (note) { note.deletedAt = deletedAt; });
        }
      })) { return; }
      refreshAll();
      toast(trash ? '已彻底删除 ' + targets.length + ' 条备注。' : '已将 ' + targets.length + ' 条备注移入回收站。');
    }, trash ? '彻底删除' : '移入回收站');
  });

  el.logView.addEventListener('click', function (event) {
    var id = event.target.getAttribute && event.target.getAttribute('data-del');
    if (!id) { return; }
    var entry = byDate(state.viewDate).filter(function (e) { return e.id === id; })[0];
    if (!entry) { return; }
    var dateStr = state.viewDate;
    openConfirmModal('确认将 ' + dateStr + ' ' + toClock(entry.start) + '-' + toClock(entry.end) + ' 的日志移入回收站？', function () {
      if (!commitChange(function () { removeEntrySlice(id, dateStr); })) { return; }
      toast('该段日志已移入回收站，可查阅原记录。', { level: 'TRAIN' });
      refreshAll();
    });
  });

  el.copyLog.addEventListener('click', function () {
    var text = buildLogLines(state.viewDate).map(function (l) {
      return '[' + l.time + '] [' + l.level + '] ' + l.message;
    }).join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('日志已复制到剪贴板。');
      }, function () {
        toast('无法访问剪贴板，请宿主手动选择日志内容复制。', { level: 'WARN' });
      });
    } else {
      toast('当前环境不支持剪贴板，请宿主手动选择日志内容复制。', { level: 'WARN' });
    }
  });

  el.clearDay.addEventListener('click', function () {
    var dateStr = state.viewDate;
    openConfirmModal('确认将 ' + dateStr + ' 的全部日志移入回收站？', function () {
      if (!commitChange(function () {
        var dayStart = dateTimeStamp(dateStr, 0);
        var dayEnd = dayStart + DAY_MINUTES;
        var retained = [];
        state.entries.forEach(function (entry) {
          var entryStart = entryStartStamp(entry);
          var entryEnd = entryEndStamp(entry);
          if (entryEnd <= dayStart || entryStart >= dayEnd) {
            retained.push(entry);
            return;
          }
          trashEntryRange(entry, Math.max(entryStart, dayStart), Math.min(entryEnd, dayEnd));
          if (entryStart < dayStart) {
            retained.push(entryWithRange(entry, entryStart, dayStart, entry.id));
          }
          if (entryEnd > dayEnd) {
            retained.push(entryWithRange(entry, dayEnd, entryEnd, entryStart < dayStart ? uid() : entry.id));
          }
        });
        state.entries = retained;
      })) { return; }
      toast('当日日志已移入回收站。', { level: 'SYSTEM' });
      refreshAll();
    });
  });

  function renderLogTrashModal() {
    var items = state.trashEntries.slice().sort(function (a, b) { return Date.parse(b.deletedAt) - Date.parse(a.deletedAt); });
    openDetailModal('个人日志回收站 · ' + items.length + ' 条', '<p class="hint">这里保留被删除、覆盖或修改前的日志，供查阅。需要调整时，请参照旧记录在「记录」页手动填写或修改。</p>' + (items.length ? items.map(function (item) {
      var entry = item.entry;
      var start = stampParts(entryStartStamp(entry));
      var end = stampParts(entryEndStamp(entry));
      return '<section class="trash-entry"><div class="trash-entry-text">' + escapeHtml(start.date + ' ' + toClock(start.minutes) + ' → ' + end.date + ' ' + toClock(end.minutes)) +
        '<br>' + escapeHtml(entry.activity) + '<br>技能：' + escapeHtml(entry.category || '未指定') + ' · ' + hours(entryDuration(entry)) + ' 小时</div>' +
        '<div class="trash-entry-meta">' + ({ overwritten: '被新日志覆盖', edited: '编辑前的原记录', restored: '历史恢复时被替换', imported: '导入时被替换' }[item.reason] || '移入回收站') +
        ' · ' + escapeHtml(formatCreatedAt(item.deletedAt)) + '</div><div class="trash-entry-actions">' +
        '<button type="button" class="btn ghost" data-log-copy="' + escapeHtml(item.id) + '">复制</button>' +
        '<button type="button" class="btn ghost danger" data-log-purge="' + escapeHtml(item.id) + '">彻底删除</button></div></section>';
    }).join('') : '<p class="empty">回收站为空。</p>'), { kind: 'trash' });
    logTrashOpen = true;
    el.detailTrashClear.classList.toggle('hidden', !items.length);
  }

  el.logTrash.addEventListener('click', renderLogTrashModal);
  el.detailBody.addEventListener('click', function (event) {
    if (!logTrashOpen) { return; }
    var copy = event.target.closest('[data-log-copy]');
    var purge = event.target.closest('[data-log-purge]');
    if (!copy && !purge) { return; }
    syncBackupState();
    var id = copy ? copy.dataset.logCopy : purge.dataset.logPurge;
    var item = state.trashEntries.find(function (candidate) { return candidate.id === id; });
    if (!item) { renderLogTrashModal(); return; }
    if (copy) { copyTrashedLog(item.entry); return; }
    openConfirmModal('确认彻底删除这段日志？此操作无法恢复。', function () {
      if (!commitChange(function () { state.trashEntries = state.trashEntries.filter(function (candidate) { return candidate.id !== id; }); })) { return; }
      refreshAll();
      toast('日志已彻底删除。');
    }, '彻底删除');
  });

  function copyTrashedLog(entry) {
    var start = stampParts(entryStartStamp(entry));
    var end = stampParts(entryEndStamp(entry));
    var text = '开始：' + start.date + ' ' + toClock(start.minutes) + '\n结束：' + end.date + ' ' + toClock(end.minutes) +
      '\n作为：' + entry.activity + '\n技能：' + (entry.category || '未指定') + '\n时长：' + hours(entryDuration(entry)) +
      ' 小时\n日志等级：' + (entry.level || 'INFO') + (entry.createdAt ? '\n复写时间：' + formatCreatedAt(entry.createdAt) : '');
    return copyTextWithFeedback(text, '旧日志已复制，可粘贴后手动修改。', '复制失败，请手动选中回收站中的记录复制。');
  }

  async function copyTextWithFeedback(text, successMessage, failureMessage) {
    var copied = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(text); copied = true; } catch (error) { /* try the browser's copy command */ }
    }
    if (!copied) {
      var previousFocus = document.activeElement;
      var textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', 'readonly');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      (dialogs.activeMask() || document.body).appendChild(textarea);
      textarea.select();
      try { copied = document.execCommand('copy'); } catch (error) { copied = false; }
      textarea.remove();
      if (previousFocus && previousFocus.isConnected) { previousFocus.focus({ preventScroll: true }); }
    }
    toast(copied ? successMessage : failureMessage, { level: copied ? 'SYSTEM' : 'WARN' });
  }

  el.detailTrashClear.addEventListener('click', function () {
    if (!logTrashOpen || !state.trashEntries.length) { return; }
    var ids = state.trashEntries.map(function (item) { return item.id; });
    openConfirmModal('确认彻底删除回收站中的 ' + ids.length + ' 段日志？此操作无法恢复。', function () {
      if (!commitChange(function () { state.trashEntries = state.trashEntries.filter(function (item) { return ids.indexOf(item.id) < 0; }); })) { return; }
      refreshAll();
      toast('个人日志回收站已清空。');
    }, '彻底删除');
  });

  /* ---------- 数据导入 / 导出 ---------- */
  var backupLocations = TianDaoBackupLocations.create(function () { return window.indexedDB; }, renderBackupLocations);

  function rememberedUpdateFolder() {
    return backupLocations.get('update-folder') || backupLocations.get('import-folder');
  }

  function updateLocationKey() { return backupLocations.get('update-folder') ? 'update-folder' : 'import-folder'; }

  function folderLocationLabel(key) {
    var handle = backupLocations.get(key), address = backupLocations.address(key);
    return address ? address + '（手动记录）' : handle ? handle.name : '尚未选择';
  }

  function renderBackupLocations() {
    if (!backupLocations) { return; }
    var folderMode = el.backupFormat.value !== 'file';
    var suffix = folderMode ? '-folder' : '-file';
    var exported = backupLocations.get('export' + suffix), imported = backupLocations.get('import' + suffix);
    var updated = rememberedUpdateFolder();
    var labels = [];
    if (exported) { labels.push('上次导出位置：' + exported.name); }
    if (imported && !folderMode) { labels.push('上次导入：' + imported.name); }
    el.folderUpdateLocation.textContent = '更新位置：' + folderLocationLabel(updateLocationKey());
    el.viewFolderPath.classList.toggle('hidden', !updated);
    var importDirectory = backupLocations.get('import-folder');
    el.folderImportLocation.textContent = '导入位置：' + folderLocationLabel('import-folder');
    el.viewImportFolderPath.classList.toggle('hidden', !importDirectory);
    var addressInput = document.getElementById('savedFolderAddress');
    if (addressInput && addressInput.dataset.locationKey && !addressInput.dataset.edited) {
      addressInput.value = backupLocations.address(addressInput.dataset.locationKey);
    }
    el.backupLocationHint.textContent = labels.length ? labels.join('；') :
      window.showDirectoryPicker ? (folderMode ? '更新和导入直接使用上次路径，首次使用时选择文件夹。' : '导出和导入时会打开上次使用的位置。') : '保存和选择位置由浏览器管理。';
  }

  function showFolderLocation(forUpdate) {
    var key = forUpdate ? updateLocationKey() : 'import-folder';
    var directory = backupLocations.get(key);
    if (backupBusy || !directory) { return; }
    var session = ++backupSession, selected = null, comparison = 0;
    openDetailModal(forUpdate ? '上次更新位置' : '上次导入位置',
      '<p class="backup-summary">目录名：' + escapeHtml(directory.name) + '</p>' +
      '<p class="hint">完整路径可在系统选择窗口的地址栏查看。Windows 下按 Alt+D，再按 Ctrl+C 可复制。选中目录后可核对它是否为上次的位置。</p>' +
      '<div class="log-actions"><button type="button" id="locateSavedFolder" class="btn">在系统窗口查看</button>' +
      (forUpdate ? '<button type="button" id="checkLocatedFolder" class="btn ghost hidden">设为更新位置并检查</button>' : '') + '</div>' +
      '<p class="backup-meta" role="status" id="folderIdentityStatus"></p>' +
      '<label class="folder-address-field">完整路径（手动记录）<input id="savedFolderAddress" type="text" placeholder="粘贴从地址栏复制的完整路径" autocomplete="off"></label>' +
      '<p class="backup-meta" role="status" id="folderAddressStatus"></p>');
    var locate = document.getElementById('locateSavedFolder'), use = document.getElementById('checkLocatedFolder');
    var identity = document.getElementById('folderIdentityStatus'), input = document.getElementById('savedFolderAddress');
    var feedback = document.getElementById('folderAddressStatus');
    input.dataset.locationKey = key;
    input.value = backupLocations.address(key);
    locate.disabled = !window.showDirectoryPicker;
    function active() { return session === backupSession && backupLocations.get(key) === directory; }
    locate.addEventListener('click', async function () {
      var attempt = ++comparison;
      selected = null;
      if (use) { use.classList.add('hidden'); }
      identity.textContent = '';
      input.disabled = false;
      locate.disabled = true;
      try {
        var picked = await window.showDirectoryPicker({ id: 'tiandao-locate-folder', startIn: directory, mode: 'read' });
        if (!active() || attempt !== comparison) { return; }
        selected = picked;
        if (use) { use.classList.remove('hidden'); }
        locate.disabled = false;
        input.disabled = true;
        identity.textContent = '正在核对所选目录…';
        var same = directory === picked || await directory.isSameEntry(picked);
        if (!active() || attempt !== comparison) { return; }
        identity.textContent = same ? '已核对，选中的是上次的同一目录。' : '所选目录与上次的位置不同。';
        input.disabled = !same;
      } catch (error) {
        if (active() && attempt === comparison && error.name !== 'AbortError') {
          identity.textContent = '浏览器未能核对这个位置。可以通过「更改路径」重新选择备份目录。';
        }
      } finally { if (active() && attempt === comparison) { locate.disabled = false; } }
    });
    if (use) {
      use.addEventListener('click', function () {
        if (!active() || !selected) { return; }
        closeDetailModal();
        updateBackupFolder({ selectedDirectory: selected });
      });
    }
    input.addEventListener('input', async function () {
      input.dataset.edited = 'true';
      var raw = input.value, address = raw.trim().replace(/^"([^"]+)"$/, '$1');
      var windowsPath = /^(?:[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/.test(address);
      var leaf = address.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
      if (address && ((!windowsPath && !address.startsWith('/')) ||
          (windowsPath ? leaf.toLowerCase() !== directory.name.toLowerCase() : leaf !== directory.name))) {
        feedback.textContent = '请粘贴以「' + directory.name + '」结尾的完整目录路径。';
        return;
      }
      if (!active()) { return; }
      var saved = await backupLocations.rememberAddress(key, directory, address);
      if (active() && input.value === raw) {
        feedback.textContent = saved ? (address ? '已记录显示地址。' : '已清除显示地址。') : '本页已更新，浏览器未能保存地址。';
      }
    });
  }
  el.viewFolderPath.addEventListener('click', function () { showFolderLocation(true); });
  el.viewImportFolderPath.addEventListener('click', function () { showFolderLocation(false); });

  function renderBackupFormat() {
    var folderMode = el.backupFormat.value !== 'file';
    el.exportData.textContent = folderMode ? '导出文件夹' : '导出文件';
    el.importBtn.textContent = folderMode ? '从文件夹导入' : '从文件导入';
    el.updateFolder.classList.toggle('hidden', !folderMode);
    el.folderPathControl.classList.toggle('hidden', !folderMode);
    el.folderImportPathControl.classList.toggle('hidden', !folderMode);
    renderBackupLocations();
  }

  // 同一标签刷新继续当前备份形式，新开的页面仍从文件夹开始。
  if (readTabValue('backup-format') === 'file') { el.backupFormat.value = 'file'; }
  el.backupFormat.addEventListener('change', function () {
    if (!writeTabValue('backup-format', el.backupFormat.value)) { toast('当前标签无法保存备份形式。', { level: 'WARN', transient: true }); }
    renderBackupFormat();
  });
  renderBackupFormat();

  function exportSelectedBackup() {
    if (backupBusy) { return; }
    if (el.backupFormat.value === 'file') { exportDataBackup(); }
    else { exportBackupFolder(); }
  }

  function importSelectedBackup() {
    if (backupBusy) { return; }
    if (el.backupFormat.value === 'file') { showImportModal(); }
    else { importBackupFolder(); }
  }

  function loadBackupStatus() {
    try { return TianDaoBackupStatus.normalize(JSON.parse(window.localStorage.getItem(STORAGE_KEY + '.backup-status'))); }
    catch (error) { return TianDaoBackupStatus.normalize(null); }
  }

  function saveBackupStatus(next) {
    try {
      window.localStorage.setItem(STORAGE_KEY + '.backup-status', JSON.stringify(next));
      backupStatus = next;
      renderBackupStatus();
      return true;
    } catch (error) {
      toast('备份状态暂时无法保存，请稍后重试。', { level: 'WARN', transient: true });
      renderBackupStatus();
      return false;
    }
  }

  function renderBackupStatus() {
    var changed = currentBackupFingerprint !== backupStatus.lastSavedFingerprint;
    el.backupStatus.textContent = !backupStatus.lastSavedAt ? '尚无已确认的文件备份' : changed ? '上次备份后有新改动' : '当前业务数据已备份到文件';
    el.backupLastSaved.textContent = backupStatus.lastSavedAt ? '最近保存：' + formatCreatedAt(backupStatus.lastSavedAt) + ' · ' + backupStatus.lastSavedName : '浏览器内的备用副本与主数据保存在同一设备，导出文件可额外保留一份。';
    el.backupReminders.checked = backupStatus.enabled;
    var hasData = state.entries.length || state.notes.length || state.skills.length || state.quests.side.length || state.host.name !== DEFAULT_HOST_NAME;
    el.backupReminder.classList.toggle('hidden', !backupStatus.enabled || !hasData || !changed || backupStatus.dismissedFingerprint === currentBackupFingerprint);
    el.backupDownloadPending.classList.toggle('hidden', !backupStatus.pendingDownload);
    el.backupDownloadMessage.textContent = backupStatus.pendingDownload ? '已发起下载「' + backupStatus.pendingDownload.name + '」。请在下载完成并保留文件后确认。' : '';
  }

  function recordBackupSaved(fingerprint, filename) {
    return saveBackupStatus(Object.assign({}, backupStatus, { lastSavedAt: new Date().toISOString(),
      lastSavedFingerprint: fingerprint, lastSavedName: filename, pendingDownload: null, dismissedFingerprint: '' }));
  }

  el.backupReminders.addEventListener('change', function () {
    saveBackupStatus(Object.assign({}, backupStatus, { enabled: el.backupReminders.checked }));
  });
  el.backupReminderDismiss.addEventListener('click', function () {
    saveBackupStatus(Object.assign({}, backupStatus, { dismissedFingerprint: currentBackupFingerprint }));
  });
  el.backupRemindExport.addEventListener('click', exportSelectedBackup);
  el.backupConfirmDownloaded.addEventListener('click', function () {
    var pending = backupStatus.pendingDownload;
    if (pending) { recordBackupSaved(pending.fingerprint, pending.name); }
  });

  function isImportableState(parsed) {
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) &&
      Array.isArray(parsed.entries) && parsed.host && typeof parsed.host === 'object' &&
      (parsed.notes === undefined || Array.isArray(parsed.notes)) &&
      ['achievements', 'hiddenSkills', 'hiddenAchievements', 'noteCompletions', 'trashEntries'].every(function (key) { return parsed[key] === undefined || Array.isArray(parsed[key]); }) &&
      !Array.isArray(parsed.host) && Array.isArray(parsed.skills) &&
      parsed.points && typeof parsed.points === 'object' && !Array.isArray(parsed.points) &&
      parsed.quests && typeof parsed.quests === 'object' && !Array.isArray(parsed.quests) &&
      (parsed.quests.side === undefined || Array.isArray(parsed.quests.side)) &&
      Array.isArray(parsed.notifications);
  }

  function preservesImportedArrays(parsed, normalized) {
    var arrays = [
      ['entries', parsed.entries, normalized.entries],
      ['notes', parsed.notes || [], normalized.notes],
      ['note completions', parsed.noteCompletions || [], normalized.noteCompletions],
      ['trash entries', parsed.trashEntries || [], normalized.trashEntries],
      ['skills', parsed.skills, normalized.skills],
      ['achievements', parsed.achievements || [], normalized.achievements],
      ['hidden skills', parsed.hiddenSkills || [], normalized.hiddenSkills],
      ['hidden achievements', parsed.hiddenAchievements || [], normalized.hiddenAchievements],
      ['notifications', parsed.notifications, normalized.notifications],
      ['side quests', parsed.quests.side || [], normalized.quests.side]
    ];
    return arrays.every(function (item) {
      return item[1].length === item[2].length;
    });
  }

  function exportDataBackup() {
    try {
      syncBackupState();
      backupSession++;
      pendingImport = null;
      pendingFileUpdate = null;
      pendingFolderImport = null;
      pendingFolderUpdate = null;
      backupFilename = newBackupFilename();
      showExportModal(backupFilename, JSON.stringify(state, null, 2));
    } catch (e) {
      toast('无法生成备份：' + e.message, { level: 'ERROR' });
    }
  }

  function newBackupFilename() {
    var bytes = new Uint32Array(3);
    if (window.crypto && window.crypto.getRandomValues) { window.crypto.getRandomValues(bytes); }
    else { bytes = [Date.now(), Math.random() * 0xffffffff, Math.random() * 0xffffffff]; }
    return TianDaoBackup.uniqueFilename(new Date(), Array.prototype.map.call(bytes, function (value) {
      return Math.floor(value).toString(16);
    }).join(''));
  }

  function showExportModal(filename, json) {
    backupCopyText = json;
    openDetailModal('封印系统数据', '<p class="hint backup-hint">另存时自动生成独立文件名；如有同名文件，会继续更名。更新已有文件前会先检查并保留双方数据。</p>' +
      '<p class="backup-summary">新文件：<span id="backupExportFilename">' + escapeHtml(filename) + '</span></p>' +
      (!window.showOpenFilePicker ? '<p class="hint">当前浏览器支持下载新备份。更新已有文件请使用桌面版 Chrome 或 Edge。</p>' : '') +
      '<pre class="backup-json">' + escapeHtml(json) + '</pre>');
    el.detailCopyBackup.classList.remove('hidden');
    if ((window.URL && URL.createObjectURL) || window.showDirectoryPicker) {
      el.detailDownloadBackup.classList.remove('hidden');
    }
    el.detailUpdateBackup.textContent = '更新已有文件';
    el.detailUpdateBackup.classList.toggle('hidden', !window.showOpenFilePicker);
  }

  function backupError(error) {
    if (error.name === 'AbortError') { return; }
    toast('文件操作未完成：' + error.message, { level: 'ERROR' });
  }

  async function saveNewBackup() {
    if (backupBusy || !backupCopyText) { return; }
    backupBusy = true;
    var json = backupCopyText;
    var filename = backupFilename;
    backupFilename = newBackupFilename();
    var nameElement = document.getElementById('backupExportFilename');
    if (nameElement) { nameElement.textContent = filename; }
    try {
      if (window.showDirectoryPicker) {
        var directory = await window.showDirectoryPicker(backupLocations.options('export-file', { mode: 'readwrite' }));
        await backupLocations.remember('export-file', directory);
        var savedName = await TianDaoBackup.writeNewFile(directory, filename, json);
        recordBackupSaved(TianDaoBackupStatus.fingerprint(JSON.parse(json)), savedName);
        toast('已另存为「' + savedName + '」。', { level: 'SYSTEM' });
      } else {
        var blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        saveBackupStatus(Object.assign({}, backupStatus, { pendingDownload: { fingerprint: TianDaoBackupStatus.fingerprint(JSON.parse(json)),
          name: filename, startedAt: new Date().toISOString() } }));
        toast('已开始下载新备份「' + filename + '」。', { level: 'SYSTEM' });
      }
    } catch (error) { backupError(error); }
    finally { backupBusy = false; }
  }

  function syncBackupState() {
    var latest = window.localStorage.getItem(STORAGE_KEY);
    if (latest && latest !== lastPrimaryRaw) {
      var parsed = readBackupText(latest);
      state = mergeConcurrentState(parsed);
      persistedSnapshot = cloneState(parsed);
      lastPrimaryRaw = latest;
    }
  }

  function backupFingerprint(value, forUpdate) {
    var fields = ['entries', 'notes', 'noteCompletions', 'trashEntries', 'host', 'skills', 'achievements', 'points', 'quests', 'hiddenSkills', 'hiddenAchievements'];
    if (forUpdate) { fields.push('notifications', 'focus', 'entryCategory'); }
    return JSON.stringify(fields.map(function (key) {
      return value[key];
    }));
  }

  async function updateBackupFile() {
    if (backupBusy) { return; }
    if (pendingFileUpdate) { await commitBackupUpdate(); return; }
    backupBusy = true;
    var session = backupSession;
    try {
      var handles = await window.showOpenFilePicker(backupLocations.options('update-file', { multiple: false,
        types: [{ description: '系统数据备份', accept: { 'application/json': ['.json'] } }] }));
      var file = await handles[0].getFile();
      var raw = await file.text();
      var existing = readBackupText(raw);
      if (session !== backupSession) { return; }
      await backupLocations.remember('update-file', handles[0]);
      if (session !== backupSession) { return; }
      syncBackupState();
      pendingFileUpdate = { handle: handles[0], name: file.name, raw: raw, existing: existing, baseline: backupFingerprint(state, true) };
      renderBackupUpdate();
    } catch (error) { backupError(error); }
    finally { backupBusy = false; }
  }

  function renderBackupUpdate(message) {
    var pending = pendingFileUpdate;
    var plan = TianDaoBackup.planMerge(pending.existing, state, {}, defaultState());
    plan.state.focus = state.focus;
    pending.plan = plan;
    openDetailModal('检查文件更新', '<p class="backup-summary">文件：' + escapeHtml(pending.name) + '<br>更新会保留文件中独有的数据，并加入当前数据。</p>' +
      (message ? '<p class="backup-warning">' + escapeHtml(message) + '</p>' : '') +
      (plan.conflicts.length ? '<p class="backup-warning">发现 ' + plan.conflicts.length + ' 项冲突，不能更新。请先导入此文件，在兼容扩充中处理冲突，再另存新文件。</p>' :
        '<p class="backup-summary">检查通过，没有冲突。确认后更新此文件。</p>') + renderBackupConflicts(plan, '文件中', '当前数据', false));
    el.detailUpdateBackup.textContent = '确认更新文件';
    el.detailUpdateBackup.disabled = !!plan.conflicts.length;
    el.detailUpdateBackup.classList.remove('hidden');
  }

  async function commitBackupUpdate() {
    var pending = pendingFileUpdate;
    backupBusy = true;
    el.detailUpdateBackup.disabled = true;
    try {
      syncBackupState();
      var baseline = backupFingerprint(state, true);
      if (pending.baseline !== baseline) {
        pending.baseline = baseline;
        renderBackupUpdate('当前数据已变化，已重新检查，请查看结果后再次确认。');
        return;
      }
      var plan = pending.plan;
      if (plan.conflicts.length) { renderBackupUpdate(); return; }
      var coveredFingerprint = TianDaoBackupStatus.fingerprint(state);
      await TianDaoBackup.writeFile(pending.handle, JSON.stringify(plan.state, null, 2), pending.raw);
      recordBackupSaved(coveredFingerprint, pending.name);
      if (pendingFileUpdate === pending) { closeDetailModal(); }
      toast('已检查并更新「' + pending.name + '」。', { level: 'SYSTEM' });
    } catch (error) {
      backupError(error);
      // 文件变化后必须重新选择，不能继续使用旧预览。
      if (pendingFileUpdate === pending) { exportDataBackup(); }
    } finally { backupBusy = false; }
  }

  /* ---------- 文件夹备份 ---------- */
  function validateFolderDocument(doc) {
    validateBackupState(TianDaoFolder.assemble([doc], defaultState()));
  }

  function folderDocumentSummary(doc) {
    if (doc.type === 'profile') { return '宿主属性、技能基准与主修方向'; }
    if (doc.type === 'tasks') { return '主线、支线、成就与点数余额'; }
    if (doc.type === 'preferences') { return '标签、筛选、草稿与界面设置'; }
    var data = doc.data;
    return data.entries.length + ' 条日志 · ' + data.notes.length + ' 条备注 · ' +
      data.noteCompletions.filter(function (item) { return item.hours < 0; }).length + ' 条退步 · ' +
      data.trashEntries.length + ' 条回收站日志 · ' + data.notifications.length + ' 条提示';
  }

  function beginFolderOperation(title, message) {
    backupSession++;
    pendingImport = null; pendingFileUpdate = null; pendingFolderImport = null; pendingFolderUpdate = null;
    openDetailModal(title, '<p id="folderOperationStatus" class="backup-summary" role="status">' +
      escapeHtml(message || '正在读取和检查，请稍候……') + '</p>');
    return backupSession;
  }

  function finishFolderOperation(check) {
    if (check && folderUpdateCheck !== check) { return; }
    window.clearTimeout(folderReadTimer);
    folderUpdateCheck = null;
    backupBusy = false;
  }

  function folderOperationStatus(session, message, waitingForUser) {
    var status = document.getElementById('folderOperationStatus');
    if (!status || session !== backupSession) { return; }
    status.textContent = message;
    if (!folderUpdateCheck) { return; }
    window.clearTimeout(folderReadTimer);
    if (waitingForUser) { return; }
    // 只计读取无进展的时间，系统选择器、用户授权以及实际写入不限时。
    folderReadTimer = window.setTimeout(function () {
      if (session !== backupSession || !folderUpdateCheck) { return; }
      var changingPath = status.dataset.changePath === 'true';
      closeDetailModal();
      openDetailModal('文件夹读取超时', '<p class="backup-warning" role="status">已连续 30 秒未收到读取进展。' +
        escapeHtml(message) + '</p>');
      offerFolderReselection(backupSession, changingPath, true);
    }, 30000);
  }

  function offerFolderDrop(container, session, changingPath) {
    if (!window.DataTransferItem || !DataTransferItem.prototype.getAsFileSystemHandle) { return; }
    var zone = document.createElement('div');
    zone.id = 'folderDrop'; zone.className = 'folder-drop';
    zone.textContent = '也可将备份文件夹从资源管理器拖到这里，重新连接。';
    zone.addEventListener('dragover', function (event) {
      event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; zone.classList.add('dragging');
    });
    zone.addEventListener('dragleave', function () { zone.classList.remove('dragging'); });
    zone.addEventListener('drop', async function (event) {
      event.preventDefault(); event.stopPropagation(); zone.classList.remove('dragging');
      var files = Array.from(event.dataTransfer.items).filter(function (item) { return item.kind === 'file'; });
      if (files.length !== 1) { zone.textContent = '请拖入一个包含备份清单的文件夹。'; return; }
      try {
        var handle = await files[0].getAsFileSystemHandle();
        if (session !== backupSession || !zone.isConnected || (backupBusy && !folderUpdateCheck)) { return; }
        if (!handle || handle.kind !== 'directory') { zone.textContent = '请拖入整个备份文件夹。'; return; }
        closeDetailModal();
        updateBackupFolder({ changePath: changingPath, selectedDirectory: handle });
      } catch (error) { zone.textContent = '无法打开拖入的目录，可点击「重新选择文件夹」。'; }
    });
    container.appendChild(zone);
  }

  function offerFolderReselection(session, changingPath, timedOut) {
    if (session !== backupSession || document.getElementById('folderRecoveryActions')) { return; }
    var recovery = document.createElement('div');
    recovery.id = 'folderRecoveryActions';
    var actions = document.createElement('div');
    actions.className = 'log-actions';
    function action(id, label, callback, primary) {
      var button = document.createElement('button');
      button.type = 'button'; button.className = primary ? 'btn' : 'btn ghost'; button.id = id;
      button.textContent = label;
      button.addEventListener('click', function () {
        if (session !== backupSession) { return; }
        closeDetailModal();
        callback();
      });
      actions.appendChild(button);
    }
    if (timedOut) {
      action('folderReadRetry', changingPath ? '重试选择位置' : '重试更新', function () { updateBackupFolder({ changePath: changingPath }); }, true);
    }
    action(timedOut ? 'folderReadChange' : 'folderChooseAgain', '重新选择文件夹', function () {
      updateBackupFolder({ changePath: changingPath, freshPicker: true });
    });
    if (rememberedUpdateFolder()) {
      action('folderShowLast', '查看上次位置', function () { showFolderLocation(true); });
    }
    recovery.appendChild(actions);
    offerFolderDrop(recovery, session, changingPath);
    el.detailBody.appendChild(recovery);
  }

  function folderPermissionError(error) {
    return error.name === 'NotAllowedError' || error.name === 'SecurityError';
  }

  function askFolderPermission(directory, mode, session, requestNow) {
    var signal = folderUpdateCheck.signal;
    signal.throwIfAborted();
    var action = mode === 'read' ? '读取' : '写入';
    folderOperationStatus(session, '浏览器需要授权才能' + action + '「' + directory.name + '」。', true);
    var grant = document.createElement('button');
    grant.type = 'button'; grant.className = 'btn';
    grant.id = mode === 'read' ? 'folderGrantRead' : 'folderGrantWrite';
    grant.textContent = '授权' + action;
    document.getElementById('folderOperationStatus').after(grant);
    return new Promise(function (resolve, reject) {
      function cancelled() { reject(signal.reason); }
      signal.addEventListener('abort', cancelled, { once: true });
      async function request() {
        grant.disabled = true;
        folderOperationStatus(session, '请在浏览器中允许' + action + '「' + directory.name + '」。也可重新选择文件夹。', true);
        try {
          var permission = await directory.requestPermission({ mode: mode });
          if (signal.aborted) { return; }
          if (permission === 'granted') {
            signal.removeEventListener('abort', cancelled);
            grant.remove(); resolve(); return;
          }
        } catch (error) {
          if (signal.aborted) { return; }
          if (!folderPermissionError(error) && error.name !== 'AbortError') { reject(error); return; }
        }
        folderOperationStatus(session, '尚未获得' + action + '权限。可再次授权或重新选择文件夹。', true);
        grant.disabled = false;
      }
      grant.addEventListener('click', request, { signal: signal });
      if (requestNow) { request(); }
    });
  }

  function manifestProgress(session) {
    return function (stage, directory, bytes) {
      var labels = { locate: '正在定位备份清单', list: '按名称定位尚未返回，正在当前目录中查找备份清单',
        open: '已找到备份清单，正在打开文件', text: '正在读取备份清单正文' + (Number.isFinite(bytes) ? '（' + bytes + ' 字节）' : ''),
        parse: '正在解析备份清单', identify: '正在识别所选目录和备份位置' };
      folderOperationStatus(session, '「' + directory.name + '」' + labels[stage] + '…');
    };
  }

  async function readFolderManifest(directory, session) {
    var options = { signal: folderUpdateCheck && folderUpdateCheck.signal, onStage: manifestProgress(session) };
    try { return await TianDaoFolder.readManifest(directory, options); }
    catch (error) {
      if (!folderPermissionError(error) || session !== backupSession) { throw error; }
    }
    // 优先复用这次点击的用户激活；过期时由「授权读取」按钮发起申请。
    if (!directory.requestPermission) { throw new Error('请通过「更改路径」重新选择并授权备份文件夹。'); }
    if (folderUpdateCheck) {
      await askFolderPermission(directory, 'read', session, navigator.userActivation && navigator.userActivation.isActive);
    } else if (await directory.requestPermission({ mode: 'read' }) !== 'granted') {
      throw new Error('未获得文件夹读取权限，请重新授权或选择包含备份清单的文件夹。');
    }
    if (session !== backupSession) { throw new DOMException('操作已取消', 'AbortError'); }
    return TianDaoFolder.readManifest(directory, options);
  }

  async function resolveFolderSelection(directory, session, exporting) {
    var identified = await TianDaoFolder.inspectDirectory(directory,
      [backupLocations.get('update-folder'), backupLocations.get('import-folder')].filter(Boolean),
      [backupLocations.get('export-folder')].filter(Boolean), folderUpdateCheck && folderUpdateCheck.signal, manifestProgress(session));
    if (session !== backupSession) { throw new DOMException('操作已取消', 'AbortError'); }
    if (identified.kind === 'inside') {
      directory = identified.directory;
      return readFolderManifest(directory, session);
    }
    if (identified.kind === 'root') { return identified.header; }
    if (identified.kind === 'internal') {
      throw new Error('所选的是版本或日期子目录。请选择包含「备份清单.json」的天道酬勤文件夹，或它的上一级目录。');
    }
    if (exporting) { return { parent: directory }; }
    if (identified.candidates.length === 1) { return identified.candidates[0]; }
    if (identified.candidates.length > 1) {
      throw new Error('此位置包含多个天道酬勤目录：' + identified.candidates.map(function (item) { return item.name; }).join('、') + '。请明确选择其中一个，避免更新或导入错误目录。');
    }
    throw new Error('未找到天道酬勤目录。请选择包含「备份清单.json」的文件夹，或它的上一级目录。');
  }

  function folderDocumentProgress(session) {
    var lastReport = 0;
    var labels = { compare: '正在对比文档摘要', read: '正在读取磁盘文档', verify: '正在核验磁盘文件' };
    return function (stage, done, total) {
      var now = performance.now();
      if (done > 0 && done < total && now - lastReport < 100) { return; }
      lastReport = now;
      folderOperationStatus(session, labels[stage] + '（' + done + '/' + total + '）');
    };
  }

  async function prepareFolderUpdate(header, session, reread) {
    var snapshot = await TianDaoFolder.readDirectory(header.directory, null, header, reread ? undefined : state, {
      signal: folderUpdateCheck && folderUpdateCheck.signal,
      previousRecords: !reread && lastFolderPreview && lastFolderPreview.directory === header.directory ? lastFolderPreview.records : [],
      onProgress: folderDocumentProgress(session)
    });
    if (session !== backupSession) { return; }
    var invalid = snapshot.records.find(function (record) { return record.error; });
    if (invalid) { throw new Error('无法更新「' + invalid.name + '」：' + invalid.error); }
    folderOperationStatus(session, '正在核对记录和冲突…');
    await new Promise(function (resolve) { window.setTimeout(resolve, 0); });
    if (session !== backupSession) { return; }
    var existing = validateBackupState(TianDaoFolder.assemble(snapshot.records.map(function (record) { return record.document; }), defaultState()));
    if (backupLocations.get('update-folder') !== header.directory) {
      var importAddress = backupLocations.get('import-folder') === header.directory && backupLocations.address('import-folder');
      backupLocations.remember('update-folder', header.directory);
      if (importAddress) { backupLocations.rememberAddress('update-folder', header.directory, importAddress); }
    }
    lastFolderPreview = { directory: header.directory, records: snapshot.records.filter(function (record) { return record.verifiedSha256; }) };
    syncBackupState();
    pendingFolderUpdate = { snapshot: snapshot, choices: {}, existing: existing };
    renderFolderUpdate(undefined, reread ? '文件夹内容已变化，已重新读取。请核对最新结果后再确认。' : '');
  }

  async function downloadFolderZip(snapshot, name, session) {
    var bundle = await TianDaoFolder.packageHashedFiles(snapshot, newBackupFilename().replace(/\.json$/, ''));
    if (session !== backupSession) { return; }
    var blob = TianDaoFolder.zipFiles(bundle.files, name);
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url; link.download = name + '.zip';
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    saveBackupStatus(Object.assign({}, backupStatus, { pendingDownload: {
      fingerprint: TianDaoBackupStatus.fingerprint(snapshot), name: name + '.zip', startedAt: new Date().toISOString()
    } }));
    toast('已下载文件夹压缩包，解压后可按通用文档和日期选择导入。请确认文件已保存。', { level: 'SYSTEM' });
  }

  async function exportBackupFolder() {
    if (backupBusy) { return; }
    backupBusy = true;
    var session = beginFolderOperation('导出为文件夹');
    var check;
    try {
      syncBackupState();
      var snapshot = cloneState(state);
      var name = '天道酬勤';
      if (!window.showDirectoryPicker) {
        await downloadFolderZip(snapshot, name, session);
        if (session === backupSession) { closeDetailModal(); }
        return;
      }
      var parent = await window.showDirectoryPicker(backupLocations.options('export-folder', { mode: 'readwrite' }));
      await backupLocations.ready;
      var target = await resolveFolderSelection(parent, session, true);
      if (session !== backupSession) { return; }
      if (target.directory) {
        check = new AbortController();
        folderUpdateCheck = check;
        folderOperationStatus(session, '已找到现有备份，正在检查文档…');
        await prepareFolderUpdate(target, session);
        return;
      }
      await backupLocations.remember('export-folder', parent);
      if (session !== backupSession) { return; }
      var directory = await TianDaoFolder.uniqueDirectory(parent, name);
      await TianDaoFolder.writeDirectory(directory, snapshot, newBackupFilename().replace(/\.json$/, ''), null,
        function () { return session === backupSession; });
      await backupLocations.remember('update-folder', directory);
      recordBackupSaved(TianDaoBackupStatus.fingerprint(snapshot), directory.name + '/');
      if (session === backupSession) { closeDetailModal(); }
      toast('已导出文件夹「' + directory.name + '」，包含属性、任务与成就、界面设置和日期文档。', { level: 'SYSTEM', transient: true });
    } catch (error) {
      if (session === backupSession) { closeDetailModal(); backupError(error); }
    } finally { finishFolderOperation(check); }
  }

  function renderFolderDocuments() {
    var pending = pendingFolderImport;
    if (!pending) { return; }
    pendingImport = null;
    openDetailModal('选择文件夹中的文档', '<p class="backup-summary">文件夹：' + escapeHtml(pending.snapshot.name) +
      '</p><p class="hint">可全部导入，也可只选择属性或某些日期。日志按开始日期归档，跨天日志保持完整；备注连同完成记录保存。</p>' +
      '<div class="log-actions"><button type="button" class="btn ghost" data-folder-select="all">全选可用文档</button>' +
      '<button type="button" class="btn ghost" data-folder-select="none">清空选择</button></div>' +
      '<div class="folder-documents">' + pending.snapshot.records.map(function (record, index) {
        return '<label class="folder-document' + (record.error ? ' invalid' : '') + '"><input type="checkbox" data-folder-document="' + index + '"' +
          (pending.selected.has(index) ? ' checked' : '') + (record.error ? ' disabled' : '') + '><span>' + escapeHtml(record.name) +
          '<small>' + escapeHtml(record.error ? '无法导入：' + record.error : folderDocumentSummary(record.document)) + '</small></span></label>';
      }).join('') + '</div><p class="hint" id="folderSelectionCount" role="status"></p>');
    el.detailFolderAction.textContent = '检查所选文档';
    el.detailFolderAction.classList.remove('hidden');
    updateFolderSelectionCount();
  }

  function updateFolderSelectionCount() {
    var count = pendingFolderImport.selected.size;
    var label = document.getElementById('folderSelectionCount');
    if (label) { label.textContent = '已选 ' + count + ' / ' + pendingFolderImport.snapshot.records.length + ' 份文档'; }
    el.detailFolderAction.disabled = count === 0;
  }

  async function loadFolderImport(read, session) {
    backupBusy = true;
    try {
      var snapshot = await read();
      if (session !== backupSession) { return; }
      pendingFolderImport = { snapshot: snapshot, selected: new Set() };
      snapshot.records.forEach(function (record, index) { if (!record.error) { pendingFolderImport.selected.add(index); } });
      renderFolderDocuments();
    } catch (error) {
      if (session === backupSession) { closeDetailModal(); }
      backupError(error);
    } finally { backupBusy = false; }
  }

  function importBackupFolder(changePath) {
    if (backupBusy) { return; }
    var changingPath = changePath === true;
    var session = beginFolderOperation(changingPath ? '更改导入路径' : '从文件夹导入');
    if (!window.showDirectoryPicker) { el.importFolderFiles.click(); return; }
    loadFolderImport(async function () {
      await backupLocations.ready;
      if (session !== backupSession) { return; }
      var directory = changingPath ? null : backupLocations.get('import-folder');
      var remembered = !!directory;
      if (!directory) {
        directory = await window.showDirectoryPicker(backupLocations.options('import-folder', { mode: 'read' }));
      }
      if (session !== backupSession) { return; }
      var header = remembered ? await readFolderManifest(directory, session) : await resolveFolderSelection(directory, session);
      if (session !== backupSession) { return; }
      var snapshot = await TianDaoFolder.readDirectory(header.directory, validateFolderDocument, header);
      if (session === backupSession) { await backupLocations.remember('import-folder', header.directory); }
      return snapshot;
    }, session);
  }

  async function prepareFolderImport() {
    var pending = pendingFolderImport;
    if (!pending || !pending.selected.size || backupBusy) { return; }
    backupBusy = true;
    var session = backupSession;
    try {
      var selected = Array.from(pending.selected).map(function (index) { return pending.snapshot.records[index]; });
      // 目录授权和文件选择均在确认前复读，避免使用已被修改的预览。
      if (await pending.snapshot.readText(TianDaoFolder.manifestName) !== pending.snapshot.raw) { throw new Error('文件夹清单已变化，请重新选择文件夹。'); }
      for (var record of selected) {
        if (await pending.snapshot.readText(record.path) !== record.raw) { throw new Error('文档已变化，请重新选择文件夹：' + record.name); }
      }
      if (session !== backupSession) { return; }
      syncBackupState();
      pendingImport = { documents: selected.map(function (record) { return record.document; }), choices: {},
        name: pending.snapshot.name + '（' + selected.length + ' 份文档）', partial: selected.length !== pending.snapshot.records.length,
        baseline: backupFingerprint(state) };
      importMode = 'merge';
      renderImportReview();
    } catch (error) { backupError(error); }
    finally { backupBusy = false; }
  }

  async function updateBackupFolder(options = {}) {
    if (backupBusy) { return; }
    if (!window.showDirectoryPicker) { toast('更新文件夹需要桌面版 Chrome 或 Edge 的文件夹写入支持。', { level: 'WARN' }); return; }
    backupBusy = true;
    var changingPath = options.changePath === true, freshPicker = options.freshPicker === true;
    var session = beginFolderOperation(changingPath ? '更改更新路径' : '更新文件夹', '正在获取上次的更新位置…');
    if (changingPath) { document.getElementById('folderOperationStatus').dataset.changePath = 'true'; }
    var check = new AbortController();
    folderUpdateCheck = check;
    folderOperationStatus(session, '正在获取上次的更新位置…');
    try {
      // 导入位置可能先从 IndexedDB 返回，等更新位置读完再决定是否回退。
      if (!options.selectedDirectory && !changingPath && !freshPicker && !backupLocations.get('update-folder')) { await backupLocations.ready; }
      if (session !== backupSession) { return; }
      var remembered = !options.selectedDirectory && !changingPath && !freshPicker && rememberedUpdateFolder();
      var directory = options.selectedDirectory || remembered;
      if (!directory) {
        folderOperationStatus(session, '请在浏览器弹出的窗口中选择备份文件夹。', true);
        directory = await window.showDirectoryPicker(freshPicker ? { id: 'tiandao-update-folder', mode: 'read' } :
          backupLocations.options('update-folder', { mode: 'read' }));
      }
      if (session !== backupSession) { return; }
      offerFolderReselection(session, changingPath);
      // 记住的是已经识别的根目录。清单丢失时直接报告，不遍历所有历史版本。
      var header = remembered ? await readFolderManifest(directory, session) : await resolveFolderSelection(directory, session);
      if (session !== backupSession) { return; }
      if (changingPath) {
        // 更改位置只检查清单；全部文档在真正更新时再读取和验证。
        folderOperationStatus(session, '正在保存更新位置…', true);
        var savedPath = await backupLocations.remember('update-folder', header.directory);
        if (session !== backupSession) { return; }
        closeDetailModal();
        toast('更新位置已改为「' + header.name + '」。' + (savedPath ? '点击「更新文件夹」即可使用。' : '位置仅在本页有效，刷新后需重新选择。'),
          { level: savedPath ? 'SYSTEM' : 'WARN' });
        return;
      }
      await prepareFolderUpdate(header, session);
    } catch (error) {
      if (session === backupSession) {
        closeDetailModal();
        backupError(error.name === 'NotFoundError' ? new Error('找不到备份清单，请通过「更改路径」选择备份文件夹。') : error);
      }
    } finally {
      finishFolderOperation(check);
    }
  }

  function renderFolderUpdate(baseline, message) {
    var pending = pendingFolderUpdate;
    baseline = baseline || backupFingerprint(state, true);
    var changed = pending.baseline !== undefined && pending.baseline !== baseline;
    if (changed) { pending.choices = {}; }
    pending.baseline = baseline;
    var plan = TianDaoBackup.planMerge(pending.existing, state, pending.choices, defaultState());
    pending.plan = plan;
    var additions = plan.additions;
    var details = [['entries', '日志', '条'], ['notes', '备注', '条'], ['regressions', '退步', '条'],
      ['noteCompletions', '备注完成记录', '条'], ['skills', '技能', '项'], ['quests', '支线任务', '项'],
      ['achievements', '成就', '项'], ['trashEntries', '回收站日志', '条']].filter(function (item) {
      return additions[item[0]] > 0;
    }).map(function (item) { return item[1] + ' ' + additions[item[0]] + ' ' + item[2]; }).join(' · ');
    var location = pending.snapshot.directory === rememberedUpdateFolder() ? folderLocationLabel(updateLocationKey()) : pending.snapshot.name;
    openDetailModal('检查文件夹更新', '<p class="backup-summary">文件夹：' + escapeHtml(location) +
      '</p><p class="hint">更新会保留文件夹独有的记录，冲突可逐项选择。确认时会核对磁盘内容。</p>' +
      (changed || message ? '<p class="backup-warning">' + escapeHtml(message || '当前数据已变化，请重新检查并确认。') + '</p>' : '') +
      '<div class="backup-summary" id="folderUpdateSummary" role="status"><strong>预计新增 ' + additions.total + ' 条记录</strong>' +
      (details ? '<br>' + details : '<br>暂无新增记录') +
      (additions.notifications ? '<br>另新增系统提示 ' + additions.notifications + ' 条' : '') +
      (pending.snapshot.hashMatches ? '<br>哈希匹配 ' + pending.snapshot.hashMatches + ' 份文档，本次预览读盘 ' +
        (pending.snapshot.records.length - pending.snapshot.hashMatches) + ' 份文档' : '') +
      '<div id="folderWriteSummary"></div></div>' +
      '<p class="hint">按当前选择计算，不含重复记录和已有记录的修改；重叠日志拆分后仍按原始记录计数。</p>' +
      '<p class="backup-summary">' + plan.conflicts.length + ' 项冲突，剩余 ' + plan.unresolved + ' 项待处理。</p>' +
      (plan.conflicts.length ? '<div class="log-actions"><button type="button" class="btn ghost" data-folder-choice="current">全部保留文件夹</button>' +
        '<button type="button" class="btn ghost" data-folder-choice="incoming">全部采用当前数据</button></div>' : '') +
      renderBackupConflicts(plan, '文件夹中', '当前数据', true, { current: '保留文件夹', incoming: '采用当前数据' }));
    el.detailFolderAction.textContent = '确认更新文件夹';
    el.detailFolderAction.disabled = plan.unresolved > 0;
    el.detailFolderAction.classList.remove('hidden');
    pending.prepared = null;
    // 有冲突时，以实际确认时间记录被替换的日志。
    if (!plan.conflicts.length) {
      var prepared = prepareReviewedFolderWrite(pending);
      pending.prepared = prepared;
      prepared.writer.then(function (writer) {
        if (pending !== pendingFolderUpdate || prepared !== pending.prepared) { return; }
        prepared.readyWriter = writer;
        var summary = document.getElementById('folderWriteSummary');
        if (!summary) { return; }
        summary.textContent = writer.unchanged ? '与备份清单一致，无需更新，可以直接关闭。' : writer.changed ?
          '预计写入 ' + writer.changed + ' 份文档，沿用 ' + writer.reused + ' 份。' : '只需更新清单，全部文档沿用原文件。';
        if (writer.unchanged && !pending.committing) { el.detailFolderAction.textContent = '核验磁盘内容'; }
      }, function () {
        if (pending.prepared === prepared) { pending.prepared = null; } // 确认时可重试。
      });
    }
  }

  function prepareReviewedFolderWrite(pending) {
    var plan = pending.plan;
    var result = plan.conflicts.length ? TianDaoBackup.preserveDisplacedEntries(pending.existing, plan.state, new Date().toISOString()) : Object.assign({}, plan.state);
    result.ui = cloneState(state.ui); result.viewDate = state.viewDate; result.entryCategory = state.entryCategory;
    result.focus = state.focus;
    return {
      settings: JSON.stringify([result.ui, result.viewDate]),
      result: result,
      writer: TianDaoFolder.prepareDirectoryWrite(pending.snapshot.directory, result, newBackupFilename().replace(/\.json$/, ''), pending.snapshot)
    };
  }

  async function commitFolderUpdate() {
    if (backupBusy || !pendingFolderUpdate) { return; }
    backupBusy = true;
    var pending = pendingFolderUpdate, session = backupSession;
    var check = new AbortController(), committingToDisk = false;
    folderUpdateCheck = check;
    pending.committing = true;
    el.detailFolderAction.disabled = true;
    el.detailFolderAction.textContent = '正在核验并更新…';
    try {
      syncBackupState();
      var baseline = backupFingerprint(state, true);
      if (pending.baseline !== baseline) {
        renderFolderUpdate(baseline);
        return;
      }
      if (pending.plan.unresolved) { renderFolderUpdate(); return; }
      var prepared = pending.prepared;
      if (prepared && prepared.settings !== JSON.stringify([state.ui, state.viewDate])) {
        renderFolderUpdate(baseline, '界面设置已变化，请核对最新结果后再确认。');
        return;
      }
      if (!prepared) { prepared = prepareReviewedFolderWrite(pending); }
      var writer = prepared.readyWriter || await prepared.writer;
      if (session !== backupSession) { return; }
      var directory = pending.snapshot.directory;
      var requestingWrite = !writer.unchanged && typeof directory.requestPermission === 'function';
      if (requestingWrite) {
        openDetailModal('更新文件夹', '<p id="folderOperationStatus" class="backup-summary" role="status"></p>');
        offerFolderReselection(session);
        await askFolderPermission(directory, 'readwrite', session, true);
        if (session !== backupSession) { return; }
        document.getElementById('folderRecoveryActions').remove();
        folderOperationStatus(session, '正在核验并更新文件夹…', true);
      }
      syncBackupState();
      var latest = backupFingerprint(state, true);
      if (latest !== pending.baseline || prepared.settings !== JSON.stringify([state.ui, state.viewDate])) {
        renderFolderUpdate(latest, (requestingWrite ? '等待授权时' : '') + '页面数据或设置已变化，请核对后再确认。');
        return;
      }
      var coversCurrent = backupFingerprint(prepared.result, true) === pending.baseline ||
        TianDaoBackup.planMerge(prepared.result, state, {}, defaultState()).conflicts.length === 0;
      var fingerprint = TianDaoBackupStatus.fingerprint(coversCurrent ? state : prepared.result);
      // 授权等待可以退出。开始实际提交后，由写入流程持有锁直至结束。
      committingToDisk = !writer.unchanged;
      var readOptions;
      if (committingToDisk) { folderUpdateCheck = null; }
      else {
        openDetailModal('核验磁盘内容', '<p id="folderOperationStatus" class="backup-summary" role="status"></p>');
        offerFolderReselection(session);
        readOptions = { signal: check.signal, onProgress: folderDocumentProgress(session) };
      }
      var written = await writer.commit(function () { return session === backupSession; }, readOptions);
      recordBackupSaved(fingerprint, pending.snapshot.name + '/');
      if (session === backupSession) { closeDetailModal(); }
      var message = written.unchanged ? '文件夹已是最新，无需写入。' : written.changed ?
        '文件夹已更新：写入 ' + written.changed + ' 份文档，沿用 ' + written.reused + ' 份。上一版本已保留。' :
        '已更新哈希清单，沿用全部 ' + written.reused + ' 份文档。';
      toast(message, { level: 'SYSTEM', transient: true });
    } catch (error) {
      if (session !== backupSession) { return; }
      if (error.name === 'FolderSnapshotChangedError') {
        try {
          committingToDisk = false;
          folderUpdateCheck = check;
          openDetailModal('重新检查文件夹', '<p id="folderOperationStatus" class="backup-summary" role="status">文件夹内容已变化，正在读取最新文档……</p>');
          folderOperationStatus(session, '文件夹内容已变化，正在重新读取备份清单…');
          offerFolderReselection(session);
          var header = await readFolderManifest(directory, session);
          if (session === backupSession) { await prepareFolderUpdate(header, session, true); }
          return;
        } catch (readError) { error = readError; }
      }
      if (session === backupSession) { closeDetailModal(); backupError(error); }
    } finally {
      pending.committing = false;
      finishFolderOperation(committingToDisk ? null : check);
    }
  }

  el.updateFolder.addEventListener('click', function () { updateBackupFolder(); });
  el.changeFolderPath.addEventListener('click', function () { updateBackupFolder({ changePath: true }); });
  el.changeImportFolderPath.addEventListener('click', function () { importBackupFolder(true); });
  el.importFolderFiles.addEventListener('change', function () {
    var files = Array.from(el.importFolderFiles.files || []);
    el.importFolderFiles.value = '';
    if (files.length) { loadFolderImport(function () { return TianDaoFolder.readFiles(files, validateFolderDocument); }, backupSession); }
  });
  el.importFolderFiles.addEventListener('cancel', function () { closeDetailModal(); });
  el.detailFolderBack.addEventListener('click', renderFolderDocuments);
  el.detailFolderAction.addEventListener('click', function () { if (pendingFolderUpdate) { commitFolderUpdate(); } else { prepareFolderImport(); } });
  el.detailBody.addEventListener('change', function (event) {
    if (!pendingFolderImport || !event.target.matches('[data-folder-document]')) { return; }
    var index = Number(event.target.dataset.folderDocument);
    if (event.target.checked) { pendingFolderImport.selected.add(index); } else { pendingFolderImport.selected.delete(index); }
    updateFolderSelectionCount();
  });
  el.detailBody.addEventListener('click', function (event) {
    var selection = event.target.closest('[data-folder-select]');
    if (selection && pendingFolderImport) {
      pendingFolderImport.selected.clear();
      if (selection.dataset.folderSelect === 'all') {
        pendingFolderImport.snapshot.records.forEach(function (record, index) { if (!record.error) { pendingFolderImport.selected.add(index); } });
      }
      renderFolderDocuments();
    }
    var choice = event.target.closest('[data-folder-choice], [data-backup-conflict]');
    if (!choice || !pendingFolderUpdate || backupBusy) { return; }
    var pending = pendingFolderUpdate;
    if (choice.dataset.folderChoice) {
      pending.plan.conflicts.forEach(function (item) { pending.choices[item.id] = choice.dataset.folderChoice; });
    } else { pending.choices[choice.dataset.backupConflict] = choice.dataset.backupChoice; }
    renderFolderUpdate();
  });

  function importModesHtml(partial) {
    return '<fieldset class="backup-modes"><legend>导入方式</legend>' +
      '<label><input type="radio" name="backupImportMode" value="merge"' + (importMode === 'merge' ? ' checked' : '') +
      '><span>兼容扩充<small>保留双方记录、自动去重，逐项处理冲突；重叠时间只替换选中的部分。</small></span></label>' +
      (partial ? '' : '<label><input type="radio" name="backupImportMode" value="replace"' + (importMode === 'replace' ? ' checked' : '') +
      '><span>覆盖当前数据<small>以导入文件为准，替换当前全部数据。</small></span></label>') + '</fieldset>';
  }

  function showImportModal(draft) {
    backupSession++;
    pendingImport = null;
    pendingFileUpdate = null;
    pendingFolderImport = null;
    pendingFolderUpdate = null;
    var text = draft && typeof draft.text === 'string' ? draft.text : '';
    importMode = draft && draft.mode === 'replace' ? 'replace' : 'merge';
    openDetailModal('启封系统数据', importModesHtml() + '<p class="hint backup-hint">选择备份文件，或粘贴数据后点击「检查数据」。检查期间不会修改当前记录。</p>' +
      '<textarea id="importJsonInput" class="import-json-input" spellcheck="false" placeholder="此处显示系统被封印数据"></textarea>',
      { kind: 'import', mode: importMode, text: text });
    document.getElementById('importJsonInput').value = text;
    el.detailPasteImport.classList.remove('hidden');
    el.detailUploadImport.textContent = '检查数据';
    el.detailUploadImport.classList.remove('hidden');
    el.detailChooseImport.classList.remove('hidden');
  }

  function readBackupText(rawText) {
    return validateBackupState(JSON.parse(String(rawText).replace(/^\uFEFF/, '')));
  }

  function validateBackupState(parsed) {
    if (!isImportableState(parsed)) { throw new Error('不是有效的系统数据。'); }
    if (Object.keys(parsed.points).some(function (key) {
      return parsed.points[key] === null || parsed.points[key] === '' || !Number.isFinite(Number(parsed.points[key]));
    })) { throw new Error('点数余额无效，未执行导入。'); }
    var imported = mergeDefaults(parsed);
    if (!preservesImportedArrays(parsed, imported)) { throw new Error('数据包含无法识别的记录，未执行导入。'); }
    return imported;
  }

  function describeBackupValue(value) {
    if (Array.isArray(value)) { return value.map(describeBackupValue).join('\n\n'); }
    if (!value || typeof value !== 'object') { return String(value === '' ? '未填写' : value); }
    if (value.entry) { return describeBackupValue(value.entry) + '\n删除于：' + formatCreatedAt(value.deletedAt); }
    if (value.skillId && value.completedAt) {
      return '备注：' + (value.noteText || '已完成备注') + '\n技能：' + value.skillName + '\n计入小时：' + value.hours + '\n完成于：' + formatCreatedAt(value.completedAt);
    }
    if (value.start !== undefined && value.activity !== undefined) {
      return (value.startDate || value.date) + ' ' + toClock(value.start) + ' → ' + (value.endDate || value.date) + ' ' + toClock(value.end) +
        '\n技能：' + (value.category || '未指定') + '\n作为：' + value.activity + '\n等级：' + value.level;
    }
    var labels = { name: '名称', title: '标题', text: '内容', hours: '基准小时', points: '成就点', desc: '描述', date: '日期', createdAt: '创建时间',
      attribute: '属性点', contribution: '贡献点', achievement: '成就点', status: '状态', progress: '进度', completionCount: '完成次数',
      rewardAttr: '属性点奖励', rewardAchievement: '成就点奖励', mainRevealed: '已解锁线索', mainCompleted: '已完成线索',
      mainProgress: '主线进度', mainAccepted: '已领取主线', level: '等级', ts: '时间', count: '次数', hidden: '已隐藏', deletedAt: '移入回收站时间' };
    return Object.keys(value).filter(function (key) { return ['id', 'questId', 'rewardContrib'].indexOf(key) < 0; }).map(function (key) {
      var item = value[key];
      if (key === 'ts') { item = new Date(Number(item)).toLocaleString(); }
      if (key === 'status') { item = { open: '未领取', accepted: '进行中', done: '已完成' }[item] || item; }
      if (typeof item === 'boolean') { item = item ? '是' : '否'; }
      return (labels[key] || key) + '：' + item;
    }).join('\n');
  }

  function renderBackupConflicts(plan, currentLabel, incomingLabel, editable, choiceLabels) {
    choiceLabels = choiceLabels || { current: '保留当前', incoming: '采用导入' };
    return plan.conflicts.map(function (conflict, index) {
      var localLabel = conflict.scope === 'current' ? currentLabel + '（记录一）' : currentLabel;
      var importedLabel = conflict.scope === 'current' ? currentLabel + '（记录二）' : incomingLabel;
      return '<section class="backup-conflict"><h3>' + (index + 1) + '. ' + escapeHtml(conflict.title) + '</h3><div class="backup-values">' +
        '<div><strong>' + localLabel + '</strong><pre>' + escapeHtml(describeBackupValue(conflict.current)) + '</pre></div>' +
        '<div><strong>' + importedLabel + '</strong><pre>' + escapeHtml(describeBackupValue(conflict.incoming)) + '</pre></div></div>' +
        (editable ? '<div class="backup-choices">' + ['current', 'incoming'].map(function (choice) {
          return '<button type="button" class="btn ghost" data-backup-conflict="' + escapeHtml(conflict.id) + '" data-backup-choice="' + choice +
            '" aria-pressed="' + (conflict.choice === choice) + '">' + (conflict.scope === 'current' ? (choice === 'current' ? '采用记录一' : '采用记录二') : choiceLabels[choice]) + '</button>';
        }).join('') + '</div>' : '') + '</section>';
    }).join('');
  }

  function renderImportReview(message) {
    var pending = pendingImport;
    if (pending.documents) {
      pending.imported = validateBackupState(TianDaoFolder.assemble(pending.documents, defaultState(), pending.partial ? state : null));
      if (pending.partial) { importMode = 'merge'; }
    }
    var imported = pending.imported;
    var plan = TianDaoBackup.planMerge(state, imported, pending.choices, defaultState());
    var merging = importMode === 'merge';
    openDetailModal('检查导入数据', importModesHtml(pending.partial) +
      (pending.partial ? '<p class="hint">仅导入所选文档，未选择的现有数据会保留。' +
        (pending.documents.some(function (doc) { return doc.type === 'profile'; }) ? '属性中的技能基准若有冲突，可逐项确认。' :
          '缺失的关联技能以 0 基准小时建立，已有技能的基准小时不变。') + '</p>' : '') + '<p class="backup-summary">来源：' + escapeHtml(pending.name) + '<br>' +
      imported.entries.length + ' 条时间记录 · ' + imported.notes.length + ' 条备注 · ' + imported.skills.length + ' 项技能 · ' + imported.quests.side.length + ' 条支线</p>' +
      (message ? '<p class="backup-warning">' + escapeHtml(message) + '</p>' : '') +
      (merging ? '<p class="backup-summary" role="status">已识别 ' + plan.duplicates + ' 项重复数据，' + plan.conflicts.length + ' 项冲突，剩余 ' + plan.unresolved + ' 项待处理。</p>' +
        (plan.conflicts.length ? '<div class="backup-bulk"><button type="button" class="btn ghost" data-backup-all="current">全部保留当前</button>' +
          '<button type="button" class="btn ghost" data-backup-all="incoming">全部采用导入</button></div>' : '<p class="hint">没有冲突，可以直接兼容扩充。</p>') +
        '<p class="hint">当前日志被替换的部分会保存在个人日志回收站。</p>' + renderBackupConflicts(plan, '当前数据', '导入数据', true) :
        '<p class="backup-warning">确认后将替换当前的 ' + state.entries.length + ' 条时间记录、' + state.notes.length + ' 条备注及全部属性、技能、任务和点数。原有日志被替换或移除的部分会保存在个人日志回收站。</p>'),
      pending.fromPaste ? detailView : null);
    el.detailUploadImport.textContent = merging ? '确认兼容扩充' : '确认覆盖导入';
    el.detailUploadImport.disabled = merging && plan.unresolved > 0;
    el.detailUploadImport.classList.remove('hidden');
    el.detailChooseImport.classList.remove('hidden');
    if (pending.documents) {
      el.detailChooseImport.classList.add('hidden');
      el.detailFolderBack.classList.remove('hidden');
    }
  }

  el.detailBody.addEventListener('input', function (event) {
    if (event.target.id !== 'importJsonInput' || !detailView) { return; }
    detailView.text = event.target.value;
    saveDetailView(detailView);
  });
  el.detailBody.addEventListener('change', function (event) {
    if (event.target.name !== 'backupImportMode') { return; }
    importMode = event.target.value;
    if (pendingImport && pendingImport.partial) { importMode = 'merge'; }
    if (detailView && detailView.kind === 'import') { detailView.mode = importMode; saveDetailView(detailView); }
    if (pendingImport) {
      renderImportReview();
      el.detailBody.querySelector('input[name="backupImportMode"][value="' + importMode + '"]').focus({ preventScroll: true });
    }
  });
  el.detailBody.addEventListener('click', function (event) {
    if (!pendingImport) { return; }
    var button = event.target.closest('[data-backup-conflict], [data-backup-all]');
    if (!button) { return; }
    var scrollTop = el.detailBody.scrollTop;
    if (button.dataset.backupAll) {
      TianDaoBackup.planMerge(state, pendingImport.imported, pendingImport.choices, defaultState()).conflicts.forEach(function (conflict) {
        pendingImport.choices[conflict.id] = button.dataset.backupAll;
      });
    } else { pendingImport.choices[button.dataset.backupConflict] = button.dataset.backupChoice; }
    renderImportReview();
    el.detailBody.scrollTop = scrollTop;
    if (button.dataset.backupConflict) {
      var replacement = Array.prototype.find.call(el.detailBody.querySelectorAll('[data-backup-conflict]'), function (item) {
        return item.dataset.backupConflict === button.dataset.backupConflict && item.dataset.backupChoice === button.dataset.backupChoice;
      });
      if (replacement) { replacement.focus({ preventScroll: true }); }
    }
  });

  function commitBackupImport() {
    syncBackupState();
    var pending = pendingImport;
    if (pending.partial) { importMode = 'merge'; }
    if (pending.baseline !== backupFingerprint(state)) {
      pending.choices = {};
      pending.baseline = backupFingerprint(state);
      renderImportReview('当前数据已变化，已重新检查，请重新处理冲突并确认。');
      return;
    }
    var plan = TianDaoBackup.planMerge(state, pending.imported, pending.choices, defaultState());
    if (importMode === 'merge' && plan.unresolved) { renderImportReview(); return; }
    var previousState = state;
    var previousPrimary = window.localStorage.getItem(STORAGE_KEY);
    var previousBackup = window.localStorage.getItem(STORAGE_BACKUP_KEY);
    state = importMode === 'merge' ? plan.state : cloneState(pending.imported);
    if (pending.documents && pending.documents.some(function (doc) { return doc.type === 'preferences'; })) {
      ['ui', 'viewDate', 'entryCategory', 'noticeSeenCount'].forEach(function (key) { state[key] = cloneState(pending.imported[key]); });
    }
    state = TianDaoBackup.preserveDisplacedEntries(previousState, state, new Date().toISOString());
    if (!persist(true)) {
      state = previousState;
      // 主存储失败时，尽力恢复导入前的快照。
      try {
        if (previousPrimary === null) { window.localStorage.removeItem(STORAGE_KEY); }
        else { window.localStorage.setItem(STORAGE_KEY, previousPrimary); }
        if (previousBackup === null) { window.localStorage.removeItem(STORAGE_BACKUP_KEY); }
        else { window.localStorage.setItem(STORAGE_BACKUP_KEY, previousBackup); }
      } catch (error) { console.error('[import] RESTORE_FAILED', error); }
      persistedSnapshot = cloneState(state);
      renderImportReview('数据保存失败，导入未完成。请检查浏览器存储空间后重试。');
      return;
    }
    clearQuestUpgradeTimers();
    editingEntryId = null;
    syncCollapseState();
    closeDetailModal();
    fullRender();
    applyActiveTabView(state.ui.activeTab);
    toast('宿主数据已' + (importMode === 'merge' ? '兼容扩充' : '覆盖导入') + '，面板已重新同步。', { level: 'SYSTEM' });
  }

  function copyBackupJson() {
    function copied() { toast('系统数据已复制到剪贴板。', { level: 'SYSTEM' }); }
    function failed() { toast('复制失败，请宿主在弹窗中手动选择系统数据。', { level: 'WARN' }); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(backupCopyText).then(copied, failed);
      return;
    }
    var textarea = document.createElement('textarea');
    textarea.value = backupCopyText;
    textarea.setAttribute('readonly', 'readonly');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    (dialogs.activeMask() || document.body).appendChild(textarea);
    textarea.select();
    var copiedByCommand = false;
    try { copiedByCommand = document.execCommand('copy'); } catch (e) { copiedByCommand = false; }
    textarea.remove();
    if (copiedByCommand) { copied(); } else { failed(); }
  }

  el.exportData.addEventListener('click', exportSelectedBackup);

  el.detailPasteImport.addEventListener('click', function () {
    var input = document.getElementById('importJsonInput');
    if (!input || !navigator.clipboard || !navigator.clipboard.readText) {
      toast('当前环境不支持读取剪贴板，请宿主手动粘贴系统数据。', { level: 'WARN' });
      return;
    }
    navigator.clipboard.readText().then(function (text) {
      if (!input.isConnected || !detailView || detailView.kind !== 'import') { return; }
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
      toast('JSON 数据已粘贴到导入框。', { level: 'SYSTEM' });
    }, function () {
      toast('读取剪贴板失败，请宿主手动粘贴系统数据。', { level: 'WARN' });
    });
  });

  el.detailUploadImport.addEventListener('click', function () {
    if (pendingImport) {
      try { commitBackupImport(); } catch (error) { backupError(error); }
      return;
    }
    var input = document.getElementById('importJsonInput');
    if (input && input.value.trim()) {
      importJsonText(input.value);
      return;
    }
    chooseBackupFile();
  });

  function importJsonText(rawText, filename) {
    try {
      var imported = readBackupText(rawText);
      syncBackupState();
      var fromPaste = !filename && detailView && detailView.kind === 'import';
      if (fromPaste) { detailView.text = rawText; }
      pendingImport = { imported: imported, name: filename || '粘贴的数据', fromPaste: fromPaste, choices: {}, baseline: backupFingerprint(state) };
      renderImportReview();
    } catch (e) {
      toast('导入文件格式异常，数据未变更。' + (e instanceof SyntaxError ? '' : e.message), { level: 'ERROR' });
    }
  }

  async function chooseBackupFile() {
    if (backupBusy) { return; }
    if (!window.showOpenFilePicker) { el.importFile.click(); return; }
    backupBusy = true;
    var session = backupSession, readVersion = ++importReadVersion;
    try {
      var handles = await window.showOpenFilePicker(backupLocations.options('import-file', { multiple: false,
        types: [{ description: '系统数据备份', accept: { 'application/json': ['.json', '.txt'] } }] }));
      var file = await handles[0].getFile();
      var raw = await file.text();
      if (session !== backupSession || readVersion !== importReadVersion) { return; }
      await backupLocations.remember('import-file', handles[0]);
      if (session !== backupSession || readVersion !== importReadVersion) { return; }
      importJsonText(raw, file.name);
    } catch (error) { backupError(error); }
    finally { backupBusy = false; }
  }

  el.importBtn.addEventListener('click', importSelectedBackup);
  el.importFile.addEventListener('change', function () {
    var file = el.importFile.files && el.importFile.files[0];
    if (!file) { return; }
    var session = backupSession;
    var readVersion = ++importReadVersion;
    var reader = new FileReader();
    reader.onload = function () {
      if (session !== backupSession || readVersion !== importReadVersion || el.detailModal.classList.contains('hidden')) { return; }
      importJsonText(reader.result, file.name);
    };
    reader.onerror = function () {
      toast('导入文件读取失败，数据未变更。', { level: 'ERROR' });
    };
    reader.onabort = function () {
      toast('导入文件读取已取消，数据未变更。', { level: 'WARN' });
    };
    reader.readAsText(file, 'UTF-8');
    el.importFile.value = '';
  });

  el.resetAll.addEventListener('click', function () {
    openConfirmModal('确认重置全部本地数据？此操作不可撤销，请宿主先导出备份。', function () {
      if (!commitChange(function () { state = defaultState(); }, '重置保存失败，原数据已保留，请稍后重试。', true)) { return; }
      saveDetailView(null);
      clearQuestUpgradeTimers();
      syncCollapseState();
      toast('系统已解绑，并恢复为初始状态。', { level: 'SYSTEM' });
      fullRender();
    });
  });

  /* ---------- 日志生成 ---------- */
  function buildLogLines(dateStr) {
    var list = byDate(dateStr);
    var limit = dayLimit(dateStr);
    var isToday = dateStr === todayStr();
    var lines = [{
      time: '00:00:00',
      level: 'SYSTEM',
      message: '天道酬勤面板启动，载入 ' + dateStr + ' 时间线……',
      id: null
    }];

    if (!list.length) {
      lines.push({
        time: '00:00:00',
        level: limit > 0 ? 'ERROR' : 'SYSTEM',
        message: limit > 0
          ? '当天还没有记录。'
          : '新的一天刚刚开始，尚无需要复写的时间。',
        id: null
      });
      return lines;
    }

    var cursor = 0;
    list.forEach(function (e) {
      var gapEnd = Math.min(e.start, limit);
      if (gapEnd > cursor) {
        lines.push({
          time: toClock(cursor),
          level: 'WARN',
          message: '未记录时段 ' + toClock(cursor) + '-' + toClock(gapEnd) +
            '（' + hours(gapEnd - cursor) + ' h）：这段时间尚未记录。',
          id: null
        });
      }
      lines.push({
        time: toClock(e.start),
        level: e.level,
        message: toClock(e.start) + '-' + toClock(e.end) + ' [' + e.category + '] ' +
          e.activity + '（' + hours(e.end - e.start) + ' h；复写时间：' + formatCreatedAt(e.createdAt) + '）',
        category: e.category,
        activity: e.activity,
        createdAt: e.createdAt,
        id: e.id
      });
      cursor = Math.max(cursor, e.end);
    });

    if (cursor < limit) {
      lines.push({
        time: toClock(cursor),
        level: 'WARN',
        message: '未记录时段 ' + toClock(cursor) + '-' + toClock(limit) + '（' + hours(limit - cursor) +
          ' h）：这段时间尚未记录。',
        id: null
      });
    }

    var filled = filledMinutesUpTo(list, limit);
    var closed = filled >= limit;
    lines.push({
      time: isToday ? toClock(limit) : '23:59:59',
      level: closed ? 'SYSTEM' : 'WARN',
      message: closed
        ? (isToday
          ? '截至 ' + toClock(limit) + '，当日时间线已闭合，共 ' + list.length + ' 条记录。'
          : '当日时间线已填满，日志归档完成，共 ' + list.length + ' 条记录。')
        : '当日日志尚未闭合，截至 ' + toClock(limit) + ' 仍有 ' + hours(limit - filled) + ' h 尚未记录。',
      id: null
    });
    return lines;
  }

  /* ---------- 渲染：时间轴 / 日志 / 统计 ---------- */
  function timelineZoomRange() {
    return timelineZoom.end - timelineZoom.start;
  }

  function normalizeTimelineCursors(saved, range) {
    var result = {};
    var hasSnap = saved && ['start', 'end'].some(function (name) {
      return saved[name] && saved[name].snap !== null && saved[name].snap !== undefined;
    });
    ['start', 'end'].forEach(function (name) {
      var item = saved && saved[name];
      var ratio = item && Number(item.ratio);
      var rangeRatio = item && item.rangeRatio !== null && item.rangeRatio !== undefined ? Number(item.rangeRatio) : NaN;
      var snap = item && item.snap !== null && item.snap !== undefined ? Number(item.snap) : null;
      ratio = item && Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : (name === 'start' ? 0 : 1);
      if (!Number.isFinite(rangeRatio)) {
        rangeRatio = hasSnap && range && Number.isFinite(Number(range[name])) ? Number(range[name]) / DAY_MINUTES : ratio;
      }
      result[name] = {
        ratio: ratio,
        rangeRatio: Math.max(0, Math.min(1, rangeRatio)),
        snap: snap !== null && Number.isFinite(snap) && snap >= 0 && snap <= DAY_MINUTES ? snap : null
      };
    });
    var minGap = 60 / DAY_MINUTES;
    result.end.rangeRatio = Math.max(minGap, result.end.rangeRatio);
    result.start.rangeRatio = Math.min(result.start.rangeRatio, result.end.rangeRatio - minGap);
    ['start', 'end'].forEach(function (name) {
      var item = result[name];
      if (item.snap !== null && range) {
        var position = timelineNotePosition(item.snap, range.start, range.end);
        if (position === null) { item.snap = null; }
        else { item.ratio = position / 100; }
      }
      if (item.snap === null) { item.ratio = item.rangeRatio; }
    });
    if (result.start.ratio > result.end.ratio) {
      ['start', 'end'].forEach(function (name) {
        result[name].snap = null;
        result[name].ratio = result[name].rangeRatio;
      });
    }
    return result;
  }

  function timelineCursorMinutes(name) {
    var cursor = timelineCursors[name];
    return cursor.snap !== null ? cursor.snap : cursor.rangeRatio * DAY_MINUTES;
  }

  function isRegressionNote(note) {
    return (state.noteCompletions || []).some(function (item) { return item.id === note.id && item.hours < 0; });
  }

  function currentNoteScope() {
    var filter = state.ui.noteFilter;
    var period = state.ui.notePeriod;
    var range = period === 'all' ? null : TianDaoHistory.periodDates(state.viewDate, period);
    var dateLabel = range ? range.startDate : '全部日期';
    if (range && range.endDate !== range.startDate) { dateLabel += ' 至 ' + range.endDate; }
    return { filter: filter, range: range, dateLabel: dateLabel,
      label: { pending: '未完成', completed: '已完成', trash: '回收站' }[filter],
      scrollKey: range ? filter + ':' + period + ':' + range.startDate : filter };
  }

  function filteredNotes(scope) {
    return state.notes.filter(function (note) {
      if (scope.range && (note.date < scope.range.startDate || note.date > scope.range.endDate)) { return false; }
      if (isRegressionNote(note)) { return false; }
      if (scope.filter === 'trash') { return !!note.deletedAt; }
      return !note.deletedAt && (scope.filter === 'completed' ? !!completionForNote(note.id) : !completionForNote(note.id));
    }).sort(function (a, b) {
      return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    });
  }

  function notesByDate(dateStr) {
    return state.notes.filter(function (note) { return !note.deletedAt && !isRegressionNote(note) && note.date === dateStr; }).sort(function (a, b) {
      return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    });
  }

  function noteMinutes(note) {
    var date = new Date(note.createdAt);
    return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  }

  function timelineNotePosition(minutes, start, end) {
    if (end <= start || minutes < start - 1e-7 || minutes > end + 1e-7) { return null; }
    return Math.max(0, Math.min(100, (minutes - start) / (end - start) * 100));
  }

  function renderTimelineNoteLines() {
    var lines = document.createElement('div');
    lines.className = 'timeline-note-lines';
    lines.setAttribute('aria-hidden', 'true');
    var seconds = {};
    notesByDate(state.viewDate).forEach(function (note) {
      var second = Math.round(noteMinutes(note) * 60);
      if (seconds[second]) { return; }
      seconds[second] = true;
      var position = timelineNotePosition(second / 60, timelineZoom.start, timelineZoom.end);
      if (position === null) { return; }
      var line = document.createElement('span');
      line.className = 'timeline-note-line';
      line.setAttribute('data-note-second', String(second));
      line.style.left = position + '%';
      lines.appendChild(line);
    });
    var previous = el.timeline.querySelector('.timeline-note-lines');
    if (previous) { previous.replaceWith(lines); } else { el.timeline.appendChild(lines); }
  }

  function renderTimelineNoteMarkers() {
    var groups = {};
    notesByDate(state.viewDate).forEach(function (note) {
      var second = Math.round(noteMinutes(note) * 60);
      if (!groups[second]) { groups[second] = []; }
      groups[second].push(note);
    });
    el.timelineNoteMarkers.innerHTML = Object.keys(groups).map(function (second) {
      var notes = groups[second];
      var label = '备注 ' + toClock(Number(second) / 60) + '：' + notes.map(function (note) { return note.text; }).join('\n');
      return '<button type="button" class="timeline-note-marker" data-note-second="' + second +
        '" aria-label="' + escapeHtml(label) + '" title="' + escapeHtml(label) + '"></button>';
    }).join('');
    updateTimelineNoteMarkerPositions();
    setTimelineNotePriority(null);
    syncTimelineCursorSnapStyles();
    renderTimelineNoteLines();
  }

  function updateTimelineNoteMarkerPositions() {
    Array.prototype.forEach.call(el.timelineNoteMarkers.querySelectorAll('[data-note-second]'), function (marker) {
      var minutes = Number(marker.getAttribute('data-note-second')) / 60;
      var linked = ['start', 'end'].some(function (name) {
        return timelineCursors[name].snap !== null && Math.abs(minutes - timelineCursorMinutes(name)) < 1e-7;
      });
      var position = timelineNotePosition(minutes, timelineZoom.start, timelineZoom.end);
      marker.hidden = position === null;
      marker.style.left = (position === null ? 0 : position) + '%';
      marker.classList.toggle('is-linked', linked);
    });
  }

  function timelineSnapKind(minutes, logPoints, notePoints) {
    if (notePoints.some(function (point) { return Math.abs(minutes - point) < 1e-7; })) { return 'note'; }
    if (logPoints.some(function (point) { return Math.abs(minutes - point) < 1e-7; })) { return 'log'; }
    return '';
  }

  function syncTimelineCursorSnapStyles() {
    var logPoints = byDate(state.viewDate).map(function (entry) { return (entry.start + entry.end) / 2; });
    var notePoints = notesByDate(state.viewDate).map(noteMinutes);
    ['start', 'end'].forEach(function (name) {
      var cursor = name === 'start' ? el.timelineStartCursor : el.timelineEndCursor;
      var kind = timelineCursors[name].snap !== null
        ? timelineSnapKind(timelineCursorMinutes(name), logPoints, notePoints) : '';
      cursor.classList.toggle('note-linked', kind === 'note');
      cursor.classList.toggle('log-linked', kind === 'log');
    });
  }

  function setTimelineNotePriority(second) {
    Array.prototype.forEach.call(el.timelineNoteMarkers.querySelectorAll('[data-note-second]'), function (marker) {
      marker.classList.toggle('is-priority', second !== null && !marker.hidden && Number(marker.getAttribute('data-note-second')) === second);
    });
  }

  function prioritizeTimelineCursorNote(cursorName) {
    var seconds = timelineCursorMinutes(cursorName) * 60;
    var second = Math.round(seconds);
    var marker = Math.abs(seconds - second) < 1e-4
      ? el.timelineNoteMarkers.querySelector('[data-note-second="' + second + '"]') : null;
    setTimelineNotePriority(marker ? second : null);
  }

  el.timelineRuler.addEventListener('pointerleave', function () {
    if (el.timelineRuler.querySelector('.dragging')) { return; }
    if (document.activeElement === el.timelineStartCursor) { prioritizeTimelineCursorNote('start'); }
    else if (document.activeElement === el.timelineEndCursor) { prioritizeTimelineCursorNote('end'); }
    else { setTimelineNotePriority(null); }
  });

  el.timelineNoteMarkers.addEventListener('focusin', function (event) {
    var marker = event.target.closest('[data-note-second]');
    if (!marker) { return; }
    var second = Number(marker.getAttribute('data-note-second'));
    setTimelineNotePriority(second);
  });

  el.timelineRuler.addEventListener('focusout', function (event) {
    if (event.relatedTarget && el.timelineRuler.contains(event.relatedTarget)) { return; }
    if (!el.timelineRuler.matches(':hover') && !el.timelineRuler.querySelector('.dragging')) {
      setTimelineNotePriority(null);
    }
  });

  el.timelineNoteMarkers.addEventListener('click', function (event) {
    var marker = event.target.closest('[data-note-second]');
    if (!marker) { return; }
    showTimelineNotes(Number(marker.getAttribute('data-note-second')));
  });
  function showTimelineNotes(second) {
    var notes = notesByDate(state.viewDate).filter(function (note) { return Math.round(noteMinutes(note) * 60) === second; });
    if (!notes.length) { return; }
    openDetailModal('备注 · ' + toClock(second / 60), notes.map(function (note) {
      return '<div class="detail-row detail-row-description"><span>' + escapeHtml(formatCreatedAt(note.createdAt)) +
        '</span><b>' + escapeHtml(note.text) + '</b></div>';
    }).join(''), { kind: 'notes', date: state.viewDate, second: second });
  }

  function updateTimelineZoomLabel() {
    timelineCursors = normalizeTimelineCursors(timelineCursors, timelineZoom);
    var span = timelineZoom.end - timelineZoom.start;
    el.timelineAxis.innerHTML = [0, 1, 2, 3, 4].map(function (index) {
      var mark = Math.round((timelineZoom.start + span * index / 4) * 60) / 60;
      return '<span>' + toClock(mark) + '</span>';
    }).join('');
    ['start', 'end'].forEach(function (name) {
      var item = timelineCursors[name];
      var cursor = name === 'start' ? el.timelineStartCursor : el.timelineEndCursor;
      var minutes = timelineCursorMinutes(name);
      cursor.style.left = (item.ratio * 100) + '%';
      cursor.setAttribute('aria-valuemin', '0');
      cursor.setAttribute('aria-valuemax', String(DAY_MINUTES));
      cursor.setAttribute('aria-valuestep', '1');
      cursor.setAttribute('aria-valuenow', String(minutes));
      cursor.setAttribute('aria-valuetext', toClock(minutes));
      cursor.setAttribute('data-value', toClock(minutes));
      cursor.title = (item.snap !== null ? '吸附 ' : (name === 'start' ? '开始 ' : '结束 ')) +
        toClock(minutes) + '，拖动选择时间范围';
    });
    state.ui.timelineCursors = normalizeTimelineCursors(timelineCursors);
    updateTimelineNoteMarkerPositions();
    syncTimelineCursorSnapStyles();
  }

  function setTimelineZoom(start, end, anchor, save) {
    var span = Math.max(60, Math.min(DAY_MINUTES, end - start));
    var boundedStart = Math.max(0, Math.min(DAY_MINUTES - span, start));
    timelineZoom.start = boundedStart;
    timelineZoom.end = boundedStart + span;
    timelineZoom.anchor = anchor === undefined ? timelineZoom.anchor : anchor;
    state.ui.timelineZoom = { start: timelineZoom.start, end: timelineZoom.end };
    setTimelineNotePriority(null);
    renderTimeline(byDate(state.viewDate));
    if (save !== false) { persistUi(); }
  }

  function timelineBlankSegments(dateStr) {
    var todayIndex = dateIndex(todayStr());
    var targetIndex = dateIndex(dateStr);
    if (targetIndex > todayIndex) { return []; }

    var dayStart = dateTimeStamp(dateStr, 0);
    var dayEnd = dayStart + DAY_MINUTES;
    var limit = targetIndex === todayIndex ? dateTimeStamp(dateStr, nowMinutes()) : dayEnd;
    if (limit <= dayStart) { return []; }

    var intervals = state.entries.map(function (entry) {
      return { start: Math.max(dayStart, entryStartStamp(entry)), end: Math.min(limit, entryEndStamp(entry)) };
    }).filter(function (interval) {
      return interval.end > interval.start;
    }).sort(function (a, b) { return a.start - b.start; });
    var merged = [];
    intervals.forEach(function (interval) {
      var last = merged[merged.length - 1];
      if (last && interval.start <= last.end) {
        last.end = Math.max(last.end, interval.end);
      } else {
        merged.push({ start: interval.start, end: interval.end });
      }
    });

    var gaps = [];
    function addGap(start, end) {
      var cappedEnd = Math.min(end, limit);
      if (cappedEnd <= start || cappedEnd <= dayStart || start >= limit) { return; }
      var chunkStart = start;
      while (chunkStart < cappedEnd) {
        var chunkEnd = Math.min(chunkStart + DAY_MINUTES, cappedEnd);
        var visibleStart = Math.max(chunkStart, dayStart);
        var visibleEnd = Math.min(chunkEnd, limit);
        if (visibleEnd > visibleStart) {
          gaps.push({
            start: chunkStart,
            end: chunkEnd,
            visibleStart: visibleStart,
            visibleEnd: visibleEnd
          });
        }
        chunkStart = chunkEnd;
      }
    }

    if (!merged.length) {
      addGap(dayStart, limit);
    } else {
      if (merged[0].start > dayStart) { addGap(dayStart, merged[0].start); }
      for (var i = 1; i < merged.length; i++) {
        if (merged[i].start > merged[i - 1].end) {
          addGap(merged[i - 1].end, merged[i].start);
        }
      }
      addGap(merged[merged.length - 1].end, limit);
    }
    return gaps;
  }

  function renderTimeline(list) {
    el.timeline.innerHTML = '';
    var viewStart = timelineZoom.start;
    var viewSpan = timelineZoomRange();
    var dayStart = dateTimeStamp(state.viewDate, 0);
    renderedTimelineBlanks = timelineBlankSegments(state.viewDate);
    renderedTimelineBlanks.forEach(function (blank, index) {
      var visibleStart = Math.max(blank.visibleStart - dayStart, viewStart);
      var visibleEnd = Math.min(blank.visibleEnd - dayStart, timelineZoom.end);
      if (visibleEnd <= visibleStart) { return; }
      var blankStart = stampParts(blank.start);
      var blankEnd = stampParts(blank.end);
      var blankSlot = document.createElement('div');
      blankSlot.className = 'slot blank';
      blankSlot.setAttribute('role', 'button');
      blankSlot.setAttribute('tabindex', '0');
      blankSlot.setAttribute('data-blank-index', String(index));
      blankSlot.setAttribute('aria-label', '空白 ' + blankStart.date + ' ' + toClock(blankStart.minutes) + ' 至 ' + blankEnd.date + ' ' + toClock(blankEnd.minutes));
      blankSlot.style.left = ((visibleStart - viewStart) / viewSpan * 100) + '%';
      blankSlot.style.width = ((visibleEnd - visibleStart) / viewSpan * 100) + '%';
      blankSlot.setAttribute('data-tooltip', '未复写 · ' + blankStart.date + ' ' + toClock(blankStart.minutes) + '-' + blankEnd.date + ' ' + toClock(blankEnd.minutes));
      el.timeline.appendChild(blankSlot);
    });
    list.forEach(function (e) {
      var visibleStart = Math.max(e.start, viewStart);
      var visibleEnd = Math.min(e.end, timelineZoom.end);
      if (visibleEnd <= visibleStart) { return; }
      var slot = document.createElement('div');
      slot.className = 'slot ' + e.level;
      slot.setAttribute('role', 'button');
      slot.setAttribute('tabindex', '0');
      slot.setAttribute('data-entry-id', e.id);
      slot.setAttribute('aria-label', toClock(e.start) + '-' + toClock(e.end) + ' ' + e.category + '：' + e.activity);
      slot.style.left = ((visibleStart - viewStart) / viewSpan * 100) + '%';
      slot.style.width = ((visibleEnd - visibleStart) / viewSpan * 100) + '%';
      slot.setAttribute('data-tooltip', toClock(e.start) + '-' + toClock(e.end) + ' · ' + e.category + ' · ' + e.activity);
      el.timeline.appendChild(slot);
    });
    updateTimelineZoomLabel();
    renderTimelineNoteLines();
  }

  function showTimelineEntry(entry) {
    var startParts = stampParts(entryStartStamp(entry));
    var endParts = stampParts(entryEndStamp(entry));
    var startText = startParts.date;
    var endText = endParts.date;
    var dateText = startText === endText
      ? '日期：' + escapeHtml(startText)
      : '开始：' + escapeHtml(startText) + '　结束：' + escapeHtml(endText);
    openDetailModal(toClock(startParts.minutes) + '-' + toClock(endParts.minutes),
      '<div class="timeline-detail-time">' + dateText + '</div>' +
      '<div class="detail-row"><span>技能</span><b>' + escapeHtml(entry.category || '无') + '</b></div>' +
      '<div class="detail-row"><span>作为</span><b>' + escapeHtml(entry.activity) + '</b></div>' +
      '<div class="detail-row"><span>记录等级</span><b>' + escapeHtml(entry.level || 'INFO') + '</b></div>' +
      '<div class="detail-row"><span>投入时间</span><b>' + hours(entryDuration(entry)) + ' h</b></div>' +
      '<div class="detail-row"><span>记录时间</span><b>' + escapeHtml(formatCreatedAt(entry.createdAt)) + '</b></div>',
      { kind: 'entry', date: state.viewDate, id: entry.id });
    pendingEntryEdit = entry;
    el.detailFillBlank.textContent = '跳转到记录并修改';
    el.detailFillBlank.classList.remove('hidden');
  }

  function timelineEntryFromTarget(target) {
    var id = target && target.getAttribute && target.getAttribute('data-entry-id');
    if (!id) { return null; }
    return state.entries.filter(function (entry) { return entry.id === id; })[0] || null;
  }

  function timelineBlankFromTarget(target) {
    var index = target && target.getAttribute && target.getAttribute('data-blank-index');
    return index === null ? null : renderedTimelineBlanks[Number(index)] || null;
  }

  function showTimelineBlank(blank) {
    var start = stampParts(blank.start);
    var end = stampParts(blank.end);
    pendingBlankRange = blank;
    pendingEntryEdit = null;
    el.detailFillBlank.textContent = '跳转到记录并补充';
    openDetailModal('空白时间段',
      '<div class="timeline-detail-time">开始：' + escapeHtml(start.date) + ' ' + toClock(start.minutes) + '<br>结束：' + escapeHtml(end.date) + ' ' + toClock(end.minutes) + '</div>' +
      '<div class="detail-row"><span>状态</span><b>尚未复写</b></div>' +
      '<div class="detail-row"><span>持续时间</span><b>' + hours(blank.end - blank.start) + ' h</b></div>',
      { kind: 'blank', date: state.viewDate, start: blank.start, end: blank.end });
    el.detailFillBlank.classList.remove('hidden');
  }

  el.timeline.addEventListener('click', function (event) {
    var entry = timelineEntryFromTarget(event.target);
    if (entry) {
      var displayEntry = byDate(state.viewDate).filter(function (item) { return item.id === entry.id; })[0] || entry;
      timelineZoom.anchor = (displayEntry.start + displayEntry.end) / 2;
      showTimelineEntry(entry);
      return;
    }
    var blank = timelineBlankFromTarget(event.target);
    if (blank) {
      var dayStart = dateTimeStamp(state.viewDate, 0);
      timelineZoom.anchor = ((blank.visibleStart - dayStart) + (blank.visibleEnd - dayStart)) / 2;
      showTimelineBlank(blank);
    }
  });

  el.timeline.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ') { return; }
    var entry = timelineEntryFromTarget(event.target);
    if (entry) {
      event.preventDefault();
      var displayEntry = byDate(state.viewDate).filter(function (item) { return item.id === entry.id; })[0] || entry;
      timelineZoom.anchor = (displayEntry.start + displayEntry.end) / 2;
      showTimelineEntry(entry);
      return;
    }
    var blank = timelineBlankFromTarget(event.target);
    if (blank) {
      event.preventDefault();
      var dayStart = dateTimeStamp(state.viewDate, 0);
      timelineZoom.anchor = ((blank.visibleStart - dayStart) + (blank.visibleEnd - dayStart)) / 2;
      showTimelineBlank(blank);
    }
  });

  el.timeline.addEventListener('pointerover', function (event) {
    var entry = timelineEntryFromTarget(event.target);
    var blank = timelineBlankFromTarget(event.target);
    if (entry) {
      var displayEntry = byDate(state.viewDate).filter(function (item) { return item.id === entry.id; })[0] || entry;
      timelineZoom.anchor = (displayEntry.start + displayEntry.end) / 2;
    } else if (blank) {
      var dayStart = dateTimeStamp(state.viewDate, 0);
      timelineZoom.anchor = ((blank.visibleStart - dayStart) + (blank.visibleEnd - dayStart)) / 2;
    }
  });

  el.timeline.addEventListener('pointermove', function (event) {
    if (event.pointerType !== 'touch') { return; }
    var target = event.target.closest && event.target.closest('.slot');
    Array.prototype.forEach.call(el.timeline.querySelectorAll('.slot.touch-active'), function (slot) {
      if (slot !== target) { slot.classList.remove('touch-active'); }
    });
    if (target) { target.classList.add('touch-active'); }
  });

  el.timeline.addEventListener('pointerleave', function () {
    Array.prototype.forEach.call(el.timeline.querySelectorAll('.slot.touch-active'), function (slot) {
      slot.classList.remove('touch-active');
    });
  });

  function timelineSnapPoints() {
    var points = [];
    byDate(state.viewDate).forEach(function (entry) { points.push((entry.start + entry.end) / 2); });
    notesByDate(state.viewDate).forEach(function (note) { points.push(noteMinutes(note)); });
    return points.sort(function (a, b) {
      return a - b;
    }).filter(function (minutes, index, list) { return index === 0 || minutes !== list[index - 1]; });
  }

  function timelineZoomFromCursors() {
    // rangeRatio 保存普通拖动选定的起止时间，吸附只改变 ratio 和 snap。
    return { start: timelineCursors.start.rangeRatio * DAY_MINUTES, end: timelineCursors.end.rangeRatio * DAY_MINUTES };
  }

  function moveTimelineCursor(cursor, event, drag) {
    var rect = el.timelineNoteMarkers.getBoundingClientRect();
    if (!rect.width) { return; }
    var previousX = drag.lastX;
    var distance = event.clientX - previousX;
    if (Math.abs(distance) < 1e-7) { return; }
    drag.lastX = event.clientX;
    var item = timelineCursors[cursor];
    var previousPointerX = Math.max(rect.left, Math.min(rect.right, previousX - drag.offset));
    var current = timelineCursorMinutes(cursor);
    var minRatio = cursor === 'start' ? 0 : timelineCursors.start.rangeRatio + 60 / DAY_MINUTES;
    var maxRatio = cursor === 'start' ? timelineCursors.end.rangeRatio - 60 / DAY_MINUTES : 1;
    if (drag.released && Math.abs(event.clientX - drag.released.x) > 18) { drag.released = null; }
    if (drag.snap) {
      var fromSnap = event.clientX - drag.snap.x;
      if (Math.abs(fromSnap) < 10) { return; }
      distance = fromSnap - Math.sign(fromSnap) * 10;
      drag.released = { minutes: drag.snap.minutes, x: event.clientX };
      drag.snap = null;
    }
    var pointerX = Math.max(rect.left, Math.min(rect.right, event.clientX - drag.offset));
    var direction = distance > 0 ? 1 : -1;
    // 吸附只选择当前画面上的时刻，保留控制缩放的 rangeRatio。
    var candidates = [];
    timelineSnapPoints().forEach(function (point) {
      if ((item.snap !== null && Math.abs(point - current) < 1e-7) ||
          (drag.released && Math.abs(point - drag.released.minutes) < 1e-7)) { return; }
      var visible = timelineNotePosition(point, timelineZoom.start, timelineZoom.end);
      if (visible === null) { return; }
      var ratio = visible / 100;
      if (cursor === 'start' ? ratio >= timelineCursors.end.ratio : ratio <= timelineCursors.start.ratio) { return; }
      var x = rect.left + ratio * rect.width;
      if (Math.abs(x - pointerX) <= 6 || (direction > 0
        ? x > previousPointerX && x <= pointerX
        : x < previousPointerX && x >= pointerX)) {
        candidates.push({ minutes: point, ratio: ratio, x: x });
      }
    });
    candidates.sort(function (a, b) { return Math.abs(a.x - pointerX) - Math.abs(b.x - pointerX); });
    if (candidates.length) {
      item.snap = candidates[0].minutes;
      item.ratio = candidates[0].ratio;
      drag.snap = { minutes: item.snap, x: event.clientX };
      updateTimelineZoomLabel();
    } else {
      item.snap = null;
      item.ratio = Math.max(minRatio, Math.min(maxRatio, (pointerX - rect.left) / rect.width));
      var other = timelineCursors[cursor === 'start' ? 'end' : 'start'];
      if (other.snap !== null) {
        item.ratio = cursor === 'start' ? Math.min(item.ratio, other.ratio) : Math.max(item.ratio, other.ratio);
      }
      item.rangeRatio = item.ratio;
      var range = timelineZoomFromCursors();
      setTimelineZoom(range.start, range.end, null, false);
    }
    if (drag.snap && timelineCursors[cursor].snap === null) { drag.snap = null; }
    prioritizeTimelineCursorNote(cursor);
  }

  function bindTimelineCursor(cursorElement, cursorName) {
    var drag = null;
    function finishDrag() {
      if (!drag) { return; }
      drag = null;
      cursorElement.classList.remove('dragging');
      persistUi();
      prioritizeTimelineCursorNote(cursorName);
    }
    cursorElement.addEventListener('pointerenter', function () { prioritizeTimelineCursorNote(cursorName); });
    cursorElement.addEventListener('focus', function () { prioritizeTimelineCursorNote(cursorName); });
    cursorElement.addEventListener('pointerdown', function (event) {
      if (!event.isPrimary || event.button !== 0) { return; }
      event.preventDefault();
      event.stopPropagation();
      var current = timelineCursorMinutes(cursorName);
      var rect = el.timelineNoteMarkers.getBoundingClientRect();
      drag = {
        offset: event.clientX - rect.left - timelineCursors[cursorName].ratio * rect.width,
        lastX: event.clientX,
        snap: timelineCursors[cursorName].snap !== null ? { minutes: current, x: event.clientX } : null,
        released: null
      };
      cursorElement.classList.add('dragging');
      cursorElement.setPointerCapture(event.pointerId);
      prioritizeTimelineCursorNote(cursorName);
    });
    cursorElement.addEventListener('pointermove', function (event) {
      if (drag && cursorElement.hasPointerCapture(event.pointerId)) {
        moveTimelineCursor(cursorName, event, drag);
      }
    });
    cursorElement.addEventListener('pointerup', function (event) {
      event.preventDefault();
      event.stopPropagation();
      finishDrag();
      if (cursorElement.hasPointerCapture(event.pointerId)) {
        cursorElement.releasePointerCapture(event.pointerId);
      }
    });
    cursorElement.addEventListener('pointercancel', function () {
      finishDrag();
    });
    cursorElement.addEventListener('lostpointercapture', function () {
      finishDrag();
    });
    cursorElement.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
    });
    cursorElement.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') { return; }
      event.preventDefault();
      if (drag) { return; }
      var rect = el.timelineNoteMarkers.getBoundingClientRect();
      var x = rect.left + timelineCursors[cursorName].ratio * rect.width;
      moveTimelineCursor(cursorName, { clientX: x + (event.key === 'ArrowLeft' ? -60 : 60) / DAY_MINUTES * rect.width }, {
        offset: 0, lastX: x, snap: null, released: null
      });
      persistUi();
    });
  }

  bindTimelineCursor(el.timelineStartCursor, 'start');
  bindTimelineCursor(el.timelineEndCursor, 'end');

  function resetTimelineZoom() {
    timelineCursors = normalizeTimelineCursors(null);
    setTimelineZoom(0, DAY_MINUTES, null);
  }

  el.timeline.addEventListener('dblclick', function () {
    resetTimelineZoom();
  });

  [el.timelineRuler, el.timelineAxis].forEach(function (surface) {
    surface.addEventListener('dblclick', function (event) {
      if (event.target.closest('.timeline-cursor, [data-note-second]')) { return; }
      resetTimelineZoom();
    });
  });

  function renderLog(dateStr) {
    hideLogEntryTooltip();
    el.logDateLabel.textContent = dateStr;
    el.logView.innerHTML = buildLogLines(dateStr).map(function (l) {
      if (l.id) {
        return '<div class="log-line log-entry"><div class="log-entry-content">' +
          '<div class="log-entry-head"><span class="ts">[' + l.time + ']</span> ' +
          '<span class="lv-' + l.level + '">[' + l.level + ']</span> ' +
          '<span class="msg">[' + escapeHtml(l.category || '无') + ']</span></div>' +
          '<div class="msg log-entry-activity">' + escapeHtml(l.activity) +
          '<span class="log-entry-created-at">（复写时间：' + escapeHtml(formatCreatedAt(l.createdAt)) + '）</span></div></div>' +
          '<button class="del" data-del="' + escapeHtml(l.id) + '" title="删除该时间段">[x]</button></div>';
      }
      return '<div class="log-line"><span class="ts">[' + l.time + ']</span> ' +
        '<span class="lv-' + l.level + '">[' + l.level + ']</span> ' +
        '<span class="msg">' + escapeHtml(l.message) + '</span>' +
        (l.id ? ' <button class="del" data-del="' + escapeHtml(l.id) + '" title="删除该时间段">[x]</button>' : '') +
        '</div>';
    }).join('');
    Array.prototype.forEach.call(el.logView.querySelectorAll('.log-entry'), function (line) {
      var entry = state.entries.filter(function (item) {
        return item.id === line.querySelector('[data-del]').getAttribute('data-del');
      })[0];
      if (!entry) { return; }
      var start = stampParts(entryStartStamp(entry));
      var end = stampParts(entryEndStamp(entry));
      line.setAttribute('role', 'button');
      line.setAttribute('tabindex', '0');
      line.setAttribute('data-entry-id', entry.id);
      line.setAttribute('data-tooltip', '开始：' + start.date + ' ' + toClock(start.minutes) + '\n结束：' + end.date + ' ' + toClock(end.minutes) + '\n时间长度：' + hours(entryDuration(entry)) + ' h');
    });
    el.logView.scrollTop = state.ui.logScrollTop;
  }

  function renderRegressions() {
    var counted = new Set();
    var records = state.noteCompletions.filter(function (item) {
      if (item.hours >= 0 || counted.has(item.id)) { return false; }
      counted.add(item.id);
      return true;
    }).sort(function (a, b) { return Date.parse(a.completedAt) - Date.parse(b.completedAt); });
    el.regressionCountLabel.textContent = records.length + ' 条';
    el.regressionView.innerHTML = records.length ? records.map(function (item) {
      var skill = state.skills.find(function (skill) { return skill.id === item.skillId; });
      return '<div class="log-line regression-entry"><time class="ts" datetime="' + escapeHtml(item.completedAt) + '">[' +
        escapeHtml(formatCreatedAt(item.completedAt)) + ']</time><div class="msg">' + escapeHtml(skill ? skill.name : item.skillName) +
        ' · ' + item.hours + ' 小时</div></div>';
    }).join('') : '<div class="empty">暂无退步记录。</div>';
  }

  function renderNotes() {
    var scope = currentNoteScope();
    var notes = filteredNotes(scope);
    var filter = scope.filter;
    el.noteFilter.value = filter;
    el.notePeriod.value = state.ui.notePeriod;
    [el.noteFilter, el.notePeriod].forEach(function (select) {
      var item = customSelects.find(function (item) { return item.select === select; });
      if (item) { syncCustomSelect(item); }
    });
    el.notePeriodNav.classList.toggle('hidden', !scope.range);
    el.noteRangeLabel.textContent = scope.dateLabel;
    if (scope.range) {
      var navLabels = { day: ['前一天', '后一天'], week: ['上一周', '下一周'], month: ['上个月', '下个月'] }[state.ui.notePeriod];
      el.prevNotePeriod.textContent = navLabels[0];
      el.nextNotePeriod.textContent = navLabels[1];
      el.prevNotePeriod.disabled = !isValidDateString(scope.range.previousDate);
      el.nextNotePeriod.disabled = !isValidDateString(scope.range.nextDate);
    }
    el.noteCountLabel.textContent = scope.label + ' · ' + notes.length + ' 条';
    el.clearNotes.textContent = filter === 'trash' ? (scope.range ? '彻底删除所示备注' : '清空回收站') : '移入回收站';
    el.noteView.innerHTML = notes.length ? notes.map(function (note) {
      var completion = completionForNote(note.id);
      var actions = '<div class="note-actions">' +
        '<button type="button" class="del" data-note-del="' + escapeHtml(note.id) + '" aria-label="' + (filter === 'trash' ? '彻底删除该备注' : '将该备注移入回收站') + '" title="' + (filter === 'trash' ? '彻底删除' : '移入回收站') + '">[x]</button>' + (filter === 'trash' ?
          '<button type="button" class="del" data-note-restore="' + escapeHtml(note.id) + '" aria-label="恢复该备注" title="恢复该备注">↶</button>' :
          '<button type="button" class="del note-done" data-note-complete="' + escapeHtml(note.id) + '" aria-label="' + (completion ? '已完成' : '完成该备注') + '" title="' + (completion ? '已完成，小时已计入技能' : '完成并计入技能进度') + '"' + (completion ? ' disabled' : '') + '>[✓]</button>') +
        (filter === 'trash' ? '<button type="button" class="del" data-note-copy="' + escapeHtml(note.id) + '" aria-label="复制备注内容" title="复制备注内容">复制</button>' : '') + '</div>';
      return '<div class="log-line note-entry' + (note.deletedAt ? '' : ' note-edit-trigger') + '"' +
        (note.deletedAt ? '' : ' data-note-edit="' + escapeHtml(note.id) + '" role="button" tabindex="0" aria-label="修改备注" title="点击修改备注"') + '><div class="note-entry-head">' +
        '<time class="ts" datetime="' + escapeHtml(note.createdAt) + '">[' + escapeHtml(formatCreatedAt(note.createdAt)) + ']</time>' + actions + '</div>' +
        '<div class="log-entry-content">' +
        '<div class="msg log-entry-activity">' + escapeHtml(note.text) + '</div>' +
        (completion ? '<div class="note-completion">' + (completion.hours < 0 ? '退步' : '已完成') + ' · ' + escapeHtml(completion.skillName) + ' ' + (completion.hours > 0 ? '+' : '') + completion.hours + ' 小时</div>' : '') +
        (note.deletedAt ? '<div class="trash-entry-meta">删除于 ' + escapeHtml(formatCreatedAt(note.deletedAt)) + '</div>' : '') + '</div></div>';
    }).join('') : '<div class="empty">' + (scope.range ? '此时段' : '') + '暂无' + (filter === 'trash' ? '已删除的' : scope.label) + '备注。</div>';
    el.noteView.scrollTop = state.ui.noteScrollTops[scope.scrollKey] || 0;
  }

  function rememberNoteScroll() {
    if (!el.noteView.clientHeight) { return; }
    var key = currentNoteScope().scrollKey;
    var top = Math.max(0, el.noteView.scrollTop);
    if (top || state.ui.noteScrollTops[key]) { state.ui.noteScrollTops[key] = top; }
  }

  el.noteView.addEventListener('scroll', function () {
    if (!el.noteView.clientHeight) { return; }
    rememberNoteScroll();
    scheduleScrollSave();
  }, { passive: true });

  function timelineSlotsForEntry(entryId) {
    return Array.prototype.filter.call(el.timeline.querySelectorAll('.slot[data-entry-id]'), function (slot) {
      return slot.getAttribute('data-entry-id') === entryId;
    });
  }

  function setTimelineEntryLinked(entryId, linked) {
    timelineSlotsForEntry(entryId).forEach(function (slot) {
      slot.classList.toggle('log-linked', linked);
    });
  }

  function logEntryFromTarget(target) {
    var line = target && target.closest && target.closest('.log-entry[data-entry-id]');
    if (!line) { return null; }
    return state.entries.filter(function (entry) {
      return entry.id === line.getAttribute('data-entry-id');
    })[0] || null;
  }

  var tooltipLogLine = null;
  function hideLogEntryTooltip() {
    if (tooltipLogLine) { tooltipLogLine.removeAttribute('aria-describedby'); }
    tooltipLogLine = null;
    el.logEntryTooltip.classList.add('hidden');
  }

  function showLogEntryTooltip(line) {
    if (!line) { return; }
    hideLogEntryTooltip();
    tooltipLogLine = line;
    var tooltip = el.logEntryTooltip;
    tooltip.textContent = line.getAttribute('data-tooltip');
    tooltip.classList.remove('hidden');
    line.setAttribute('aria-describedby', 'logEntryTooltip');
    var viewport = window.visualViewport;
    var leftEdge = viewport ? viewport.offsetLeft : 0;
    var topEdge = viewport ? viewport.offsetTop : 0;
    var width = viewport ? viewport.width : window.innerWidth;
    var height = viewport ? viewport.height : window.innerHeight;
    tooltip.style.maxWidth = Math.max(0, Math.min(360, width - 24)) + 'px';
    tooltip.style.maxHeight = Math.max(0, height - 24) + 'px';
    var lineRect = line.getBoundingClientRect();
    var tooltipRect = tooltip.getBoundingClientRect();
    var above = lineRect.top - tooltipRect.height - 6;
    var below = lineRect.bottom + 6;
    var logTop = Math.max(topEdge + 12, el.logView.getBoundingClientRect().top + 1);
    var top = above;
    if (above < logTop) {
      top = below + tooltipRect.height <= topEdge + height - 12 || above < topEdge + 12 ? below : above;
    }
    tooltip.style.left = Math.max(leftEdge + 12, Math.min(lineRect.left + 8, leftEdge + width - tooltipRect.width - 12)) + 'px';
    tooltip.style.top = Math.max(topEdge + 12, Math.min(top, topEdge + height - tooltipRect.height - 12)) + 'px';
  }

  function enterLogEntry(event) {
    var line = event.target.closest('.log-entry[data-entry-id]');
    if (!line || (event.relatedTarget && line.contains(event.relatedTarget))) { return; }
    setTimelineEntryLinked(line.getAttribute('data-entry-id'), true);
    showLogEntryTooltip(line);
  }

  function leaveLogEntry(event) {
    var line = event.target.closest('.log-entry[data-entry-id]');
    if (!line || (event.relatedTarget && line.contains(event.relatedTarget))) { return; }
    setTimelineEntryLinked(line.getAttribute('data-entry-id'), false);
    hideLogEntryTooltip();
  }

  el.logView.addEventListener('mouseover', enterLogEntry);
  el.logView.addEventListener('mouseout', leaveLogEntry);
  el.logView.addEventListener('focusin', enterLogEntry);
  el.logView.addEventListener('focusout', leaveLogEntry);
  document.addEventListener('scroll', function () {
    if (tooltipLogLine && tooltipLogLine.contains(document.activeElement)) {
      var rect = tooltipLogLine.getBoundingClientRect();
      var logRect = el.logView.getBoundingClientRect();
      if (rect.bottom > Math.max(0, logRect.top) && rect.top < Math.min(window.innerHeight, logRect.bottom)) {
        showLogEntryTooltip(tooltipLogLine);
        return;
      }
    }
    hideLogEntryTooltip();
  }, true);
  window.addEventListener('resize', hideLogEntryTooltip);

  function openLogEntryDetail(event) {
    if (event.target.closest && event.target.closest('[data-del]')) { return; }
    var entry = logEntryFromTarget(event.target);
    if (!entry) { return; }
    event.preventDefault();
    setTimelineEntryLinked(entry.id, true);
    showTimelineEntry(entry);
  }

  el.logView.addEventListener('click', openLogEntryDetail);
  el.logView.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ') { return; }
    if (event.target.closest && event.target.closest('[data-del]')) { return; }
    openLogEntryDetail(event);
  });

  function renderFocus() {
    renderFocusOptions();
    var focus = state.focus;
    var skill = focus ? skillByName(focus) : null;
    el.focusLabel.textContent = skill ? skill.name : '未设定';
    if (!skill) {
      el.focusFill.style.width = '0%';
      el.focusPercent.textContent = '0.000%';
      el.focusHint.textContent = state.skills.length
        ? '未设定主修方向，请宿主从已有技能中选择一项，进度将直接沿用该技能的累计小时。'
        : '尚无技能可供选择，请宿主先记录技能，再指定主修方向。';
      return;
    }
    // 主修方向即技能：进度直接沿用该技能已累计的小时，不会从零开始。
    var h = effectiveHours(skill);
    var percent = Math.max(0, Math.min(h / GOAL_HOURS * 100, 100));
    var currentLevel = levelForHours(h);
    var currentLevelIndex = SKILL_LEVELS.indexOf(currentLevel);
    var nextLevel = SKILL_LEVELS[currentLevelIndex + 1];
    el.focusFill.style.width = percent + '%';
    el.focusPercent.textContent = percent.toFixed(3) + '%';
    el.focusHint.textContent = nextLevel
      ? '技能「' + skill.name + '」当前等级 ' + currentLevel.label +
        '，已累计 ' + h.toFixed(1) + ' h，距离「' + nextLevel.label + '」还差 ' +
        Math.max(nextLevel.minHours - h, 0).toFixed(1) + ' h。'
      : '技能「' + skill.name + '」当前等级 ' + currentLevel.label +
        '，已累计 ' + h.toFixed(1) + ' h，当前阶段已达上限。';
  }

  function renderCategories() {
    renderCategoryOptions();
    if (!state.skills.length && !state.entries.length) {
      el.catList.innerHTML = '<li><span>暂无数据</span><span>0.0 h</span></li>';
      return;
    }
    var map = Object.create(null);
    state.skills.forEach(function (s2) {
      map['skill:' + normalize(s2.name)] = { name: s2.name, hours: effectiveHours(s2), known: true };
    });
    state.entries.forEach(function (e) {
      var category = String(e.category || '').trim();
      var key;
      if (category) {
        key = 'skill:' + normalize(category);
        if (!map[key]) { map[key] = { name: category, hours: 0, known: false }; }
      } else {
        var level = notificationLevel(e.level || 'INFO');
        var levelLabel = {
          INFO: '常规',
          TRAIN: '修行',
          WARN: '消耗',
          ERROR: '虚度'
        }[level] || level;
        key = 'level:' + level;
        if (!map[key]) { map[key] = { name: levelLabel, hours: 0, known: false }; }
      }
      if (!map[key].known) { map[key].hours += entryDuration(e) / 60; }
    });
    var rows = Object.keys(map).sort(function (x, y) { return map[y].hours - map[x].hours; });
    el.catList.innerHTML = rows.map(function (key) {
      var row = map[key];
      var suffix = row.known ? ' · ' + levelForHours(row.hours).label : '';
      return '<li><span>' + escapeHtml(row.name) + escapeHtml(suffix) + '</span><span>' +
        row.hours.toFixed(1) + ' h</span></li>';
    }).join('');
  }

  /* ---------- 宿主信息完整度 ---------- */
  function renderPolish() {
    var checks = [
      state.host.name && state.host.name !== DEFAULT_HOST_NAME,
      !!state.host.weight,
      !!state.host.education,
      !!state.host.talent,
      !!state.host.property,
      !!state.host.status,
      state.skills.length > 0,
      state.achievements.length > 0
    ];
    var filled = checks.filter(Boolean).length;
    var percent = Math.round(filled / checks.length * 100);
    polishPercentValue = percent;
    el.polishPercent.textContent = percent + '%';
    el.polishFill.style.width = percent + '%';
    renderProgressFloat(percent);
    renderAttrSummaries();
    renderPlusVisibility();

    var tier = percent >= 100 ? 4 : percent >= 75 ? 3 : percent >= 50 ? 2 : percent >= 25 ? 1 : 0;
    document.body.className = document.body.className.replace(/\bpolish-\d\b/g, '').trim();
    document.body.classList.add('polish-' + tier);

    var hints = [
      '面板已恢复至初始状态。',
      '检测到属性数据流入，面板开始泛起微光。',
      '属性完整度过半，系统外壳纹路逐渐显现。',
      '属性接近完整，面板特效即将全部激活。',
      '属性已全部复写！完整版面板特效已激活。'
    ];
    // 静态提示文字已移除：完整度跨过新的档位时才以弹窗形式提示一次。
    if (lastPolishTier !== null && tier !== lastPolishTier) { toast(hints[tier]); }
    lastPolishTier = tier;
    updatePolishFloat();
  }

  var lastPolishTier = null;
  var polishPercentValue = 0;

  function renderAttrSummaries() {
    // 技能不展示「几项」，具体技能由下方的技能列表逐条呈现。
    var skills = visibleSkills();
    var achievements = visibleAchievements();
    el.attrSkillSummary.textContent = skills.length
      ? skills.map(function (s2) { return s2.name; }).join('、')
      : '暂无';
    el.skillListToggle.title = skills.length
      ? '技能名称按等级从高到低排列，点击展开或折叠技能项'
      : '暂无技能';
    el.attrAchSummary.textContent = achievements.length
      ? achievements.length + ' 项 · 成就点 ' + state.points.achievement
      : '暂无';
  }

  /* ---------- 手机端：宿主信息完整度进度条吸附显示 ---------- */
  function isNarrowScreen() {
    return window.matchMedia && window.matchMedia('(max-width: 720px)').matches;
  }

  function updatePolishFloat() {
    var attrActive = document.querySelector('.tab-panel[data-tab-panel="attr"]');
    var visiblePanel = attrActive && attrActive.classList.contains('active');
    if (!isNarrowScreen()) {
      el.polishFloat.classList.add('hidden');
      return;
    }
    var progressMode = getPriorityProgressMode();
    if (progressMode === 'polish') { renderProgressFloat(polishPercentValue); }
    else { renderTaskFloat(); }
    if (!visiblePanel) {
      el.polishFloat.classList.remove('at-top');
      el.polishFloat.classList.add('at-bottom');
      el.polishFloat.classList.remove('hidden');
      return;
    }
    var rect = el.polishBlock.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      el.polishFloat.classList.add('at-bottom');
      el.polishFloat.classList.remove('hidden');
      return;
    }
    var viewport = window.visualViewport;
    var viewportTop = viewport ? viewport.offsetTop : 0;
    var viewportBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
    var inView = rect.bottom > viewportTop && rect.top < viewportBottom;
    if (inView) {
      el.polishFloat.classList.add('hidden');
      return;
    }
    // 浮动条始终贴在视觉视口底部；视口高度变化时其顶部坐标随之变化。
    el.polishFloat.classList.remove('at-top');
    el.polishFloat.classList.add('at-bottom');
    el.polishFloat.classList.remove('hidden');
  }

  function renderProgressFloat(percent) {
    el.polishFloatLabel.textContent = '宿主信息完整度';
    el.polishFloatPercent.textContent = percent + '%';
    el.polishFloatFill.style.width = percent + '%';
  }

  function getPriorityProgressMode() {
    if (polishPercentValue < 100) { return 'polish'; }
    var sideTasks = state.quests.side;
    if (sideTasks.some(function (q) { return q.status !== 'done'; })) { return 'side'; }
    return 'main';
  }

  function renderTaskFloat() {
    var mainTotal = availableMainQuestTotal();
    var mainCompleted = Math.min(state.quests.mainCompleted, mainTotal);
    var sideTasks = state.quests.side;
    var sideDone = sideTasks.filter(function (q) { return q.status === 'done'; }).length;
    var useSide = getPriorityProgressMode() === 'side';
    var completed = useSide ? sideDone : mainCompleted;
    var total = useSide ? sideTasks.length : mainTotal;
    var label = useSide ? '支线任务' : '主线任务';
    var percent = total ? Math.min(completed / total * (useSide ? 100 : 99), useSide ? 100 : 99) : 0;
    el.polishFloatLabel.textContent = label;
    el.polishFloatPercent.textContent = useSide ? completed + '/' + total : completed + '/' + MAIN_QUEST_TOTAL_LABEL;
    el.polishFloatFill.style.width = percent + '%';
  }

  window.addEventListener('scroll', function () {
    var debugStart = debugStepStart();
    updatePolishFloat();
    debugStepEnd('window.scroll.updatePolishFloat', debugStart, { scrollY: window.scrollY });
  }, { passive: true });
  window.addEventListener('resize', function () {
    var debugStart = debugStepStart();
    updatePolishFloat();
    debugStepEnd('window.resize.updatePolishFloat', debugStart, { width: window.innerWidth, height: window.innerHeight });
  });

  /* ---------- 积分展示 ---------- */
  function renderPoints() {
    el.pAch.textContent = state.points.achievement;
    el.pContrib.textContent = state.points.contribution;
    el.pAttr.textContent = state.points.attribute;
  }

  /* ---------- 版本号 ---------- */
  function userVersionText() {
    return state.quests.mainCompleted > 0
      ? 'v0.1' + pad3(state.quests.mainCompleted)
      : 'v0.1';
  }
  function renderVersion() {
    el.userVersion.textContent = userVersionText();
  }

  /* ---------- 任务系统 ---------- */
  function availableMainQuestTotal() {
    return Math.min(Math.max(Number(state.quests.mainRevealed) || 0, 0), MAIN_QUEST_CLUES.length);
  }

  function hasCompletedPublishedMainQuests() {
    var total = availableMainQuestTotal();
    return total > 0 && state.quests.mainCompleted >= total;
  }

  function syncMainQuestAvailability() {
    var total = MAIN_QUEST_CLUES.length;
    var versionChanged = state.quests.lastSeenAppVersion !== APP_VERSION;
    var hasNewQuests = total > state.quests.mainRevealed;
    if (!versionChanged && !hasNewQuests) { return; }
    if (hasNewQuests) {
      state.quests.mainRevealed = total;
    }
    state.quests.lastSeenAppVersion = APP_VERSION;
    persist();
  }

  /* ---------- 跨日期检索与投入复盘 ---------- */
  var reviewTimer = null;
  var reviewRows = [];
  function reviewSkillValue() {
    return state.ui.review.skill === 'all' ? null : state.ui.review.skill.slice(5);
  }
  function renderReview() {
    var review = state.ui.review;
    var names = TianDaoHistory.skillNames(state);
    var choices = '<option value="all">全部技能</option><option value="name:">未指定技能</option>' + names.map(function (name) {
      return '<option value="name:' + escapeHtml(name) + '">' + escapeHtml(name) + '</option>';
    }).join('');
    if (el.reviewSkill.innerHTML !== choices) { el.reviewSkill.innerHTML = choices; }
    if (review.skill !== 'all' && review.skill !== 'name:' && !names.includes(review.skill.slice(5))) { review.skill = 'all'; }
    [['reviewPeriod', 'period'], ['reviewAnchor', 'anchor'], ['reviewSkill', 'skill'], ['reviewQuery', 'query'],
      ['reviewKind', 'kind'], ['reviewStart', 'startDate'], ['reviewEnd', 'endDate']].forEach(function (pair) {
      if (el[pair[0]].value !== review[pair[1]]) { el[pair[0]].value = review[pair[1]]; }
    });
    el.reviewTrash.checked = review.includeTrash;
    ['reviewPeriod', 'reviewSkill', 'reviewKind'].forEach(function (id) {
      var item = customSelects.find(function (select) { return select.select === el[id]; });
      if (item) { syncCustomSelect(item); }
    });
    try {
      var trend = TianDaoHistory.trend(state, review.anchor, review.period, reviewSkillValue());
      el.reviewRange.textContent = trend.startDate + ' 至 ' + trend.endDate;
      el.reviewSummary.innerHTML = [['累计投入', trend.totalHours.toFixed(2) + ' h'], ['日志时长', trend.logHours.toFixed(2) + ' h'],
        ['备注补记', trend.noteHours.toFixed(2) + ' h'], ['退步扣减', trend.regressionHours.toFixed(2) + ' h'], ['有投入的日期', trend.activeDays + ' 天'],
        [review.period === 'month' ? '较上月' : '较上周', (trend.changeHours > 0 ? '+' : '') + trend.changeHours.toFixed(2) + ' h']].map(function (item) {
        return '<div><span>' + item[0] + '</span><b>' + item[1] + '</b></div>';
      }).join('');
      var positiveMaximum = Math.max(0, ...trend.days.map(function (day) { return day.logHours + day.noteHours; }));
      var negativeMaximum = Math.max(0, ...trend.days.map(function (day) { return -day.regressionHours; }));
      var scale = 120 / Math.max(1, positiveMaximum + negativeMaximum);
      el.reviewChart.innerHTML = trend.days.map(function (day) {
        var label = day.date + '：日志 ' + day.logHours.toFixed(2) + ' 小时，备注补记 ' + day.noteHours.toFixed(2) + ' 小时，退步扣减 ' + day.regressionHours.toFixed(2) + ' 小时';
        return '<li tabindex="0" aria-label="' + label + '" title="' + label + '"><div class="review-bar" aria-hidden="true">' +
          '<span class="review-bar-label">' + (day.totalHours ? day.totalHours.toFixed(1) : '') + '</span>' +
          '<div class="review-bar-positive" style="height:' + (positiveMaximum * scale) + 'px">' +
          '<span class="review-bar-note" style="height:' + (day.noteHours * scale) + 'px"></span>' +
          '<span class="review-bar-log" style="height:' + (day.logHours * scale) + 'px"></span></div>' +
          (negativeMaximum ? '<div class="review-bar-negative" style="height:' + (negativeMaximum * scale) + 'px">' +
            '<span class="review-bar-regression" style="height:' + (-day.regressionHours * scale) + 'px"></span></div>' : '') + '</div>' + day.date.slice(5) + '</li>';
      }).join('');
    } catch (error) {
      el.reviewRange.textContent = error.message;
      el.reviewSummary.innerHTML = ''; el.reviewChart.innerHTML = '';
    }
    try {
      var results = TianDaoHistory.search(state, Object.assign({}, review, { skill: reviewSkillValue() }));
      review.page = results.page;
      reviewRows = results.rows;
      el.reviewCount.textContent = '找到 ' + results.total + ' 条记录，按日期从新到旧排列';
      el.reviewResults.innerHTML = results.rows.length ? results.rows.map(function (row) {
        var label = row.kind === 'entry' ? '日志' : row.kind === 'regression' ? '退步' : row.completed ? '已完成备注' : '未完成备注';
        var date = row.kind === 'entry' ? row.date + ' ' + toClock(row.start) + ' → ' + row.endDate + ' ' + toClock(row.end) : row.date;
        return '<article class="review-result"><div class="review-result-meta">' + label + (row.trash ? ' · 回收站' : '') + ' · ' + date +
          '<br>' + escapeHtml(row.skill || '未指定技能') + (row.hours ? ' · ' + Number(row.hours).toFixed(2) + ' 小时' : '') + '</div>' +
          '<div class="review-result-text">' + escapeHtml(row.text) + '</div>' +
          (!row.trash && row.kind !== 'regression' ? '<button type="button" class="btn ghost" data-review-key="' + escapeHtml(row.key) + '">' +
            (row.kind === 'entry' ? '查看当日时间轴' : '修改备注') + '</button>' : '') + '</article>';
      }).join('') : '<p class="empty">没有匹配的记录，可调整关键词、日期或技能。</p>';
      el.reviewPage.textContent = (results.page + 1) + ' / ' + results.pages;
      el.reviewPrevious.disabled = results.page <= 0;
      el.reviewNext.disabled = results.page + 1 >= results.pages;
    } catch (error) {
      reviewRows = [];
      el.reviewCount.textContent = error.message;
      el.reviewResults.innerHTML = ''; el.reviewPage.textContent = '';
      el.reviewPrevious.disabled = true; el.reviewNext.disabled = true;
    }
  }

  var reviewFields = { reviewPeriod: 'period', reviewAnchor: 'anchor', reviewSkill: 'skill', reviewQuery: 'query',
    reviewKind: 'kind', reviewStart: 'startDate', reviewEnd: 'endDate', reviewTrash: 'includeTrash' };
  Object.keys(reviewFields).forEach(function (id) {
    el[id].addEventListener(id === 'reviewQuery' ? 'input' : 'change', function () {
      state.ui.review[reviewFields[id]] = id === 'reviewTrash' ? el[id].checked : el[id].value;
      state.ui.review.page = 0;
      persistUi();
      window.clearTimeout(reviewTimer);
      if (id === 'reviewQuery') { reviewTimer = window.setTimeout(renderReview, 150); }
      else { renderReview(); }
    });
  });
  el.reviewClear.addEventListener('click', function () {
    Object.assign(state.ui.review, { query: '', skill: 'all', kind: 'all', startDate: '', endDate: '', includeTrash: false, page: 0 });
    persistUi(); renderReview();
  });
  [el.reviewPrevious, el.reviewNext].forEach(function (button, index) {
    button.addEventListener('click', function () { state.ui.review.page += index ? 1 : -1; renderReview(); persistUi(); });
  });
  el.reviewResults.addEventListener('click', function (event) {
    var button = event.target.closest('[data-review-key]');
    var row = button && reviewRows.find(function (item) { return item.key === button.dataset.reviewKey; });
    if (!row) { return; }
    if (row.kind === 'note') { openNoteEditModal(row.id); }
    else { setViewDate(row.jumpDate); setActiveTab('timeline'); }
  });

  var questUpgradeTimers = [];
  var pendingTaskSubmission = null;

  function updateTaskProgressVisual() {
    var progress = Number(el.taskProgress.value) || 0;
    el.taskProgressFill.style.width = progress + '%';
    el.taskProgressCursor.style.left = progress + '%';
    el.taskProgressCursor.setAttribute('aria-valuenow', String(progress));
    el.taskProgressCursor.setAttribute('data-value', progress + '%');
    saveDialogDrafts();
  }

  function closeTaskSubmitModal() {
    pendingTaskSubmission = null;
    dialogs.close(el.taskSubmitModal, !restoringUi);
    if (!restoringUi && state.ui.taskSubmitDraft) { state.ui.taskSubmitDraft = null; persistUi(); }
  }

  function openTaskSubmitModal(task, draftProgress) {
    task.mainCompleted = state.quests.mainCompleted;
    pendingTaskSubmission = task;
    var progress = Math.max(0, Math.min(99, Number(task.progress) || 0));
    el.taskSubmitTitle.textContent = '提交当前任务';
    el.taskSubmitBody.innerHTML = '<div class="task-submit-name">' + escapeHtml(task.title) + '</div>' +
      '<div class="task-submit-description">' + escapeHtml(task.desc || '当前任务') + '</div>';
    el.taskProgressPreviousCursor.style.left = progress + '%';
    el.taskProgressPreviousCursor.setAttribute('data-value', progress + '%');
    el.taskProgress.value = String(typeof draftProgress === 'number' ? draftProgress : 100);
    updateTaskProgressVisual();
    dialogs.open(el.taskSubmitModal, closeTaskSubmitModal, el.taskProgressCursor);
    el.taskProgressCursor.focus({ preventScroll: true });
  }

  el.taskProgressCursor.addEventListener('pointerdown', function (event) {
    event.preventDefault();
    el.taskProgressCursor.classList.add('dragging');
    el.taskProgressCursor.setPointerCapture(event.pointerId);
    setTaskProgressFromPointer(event);
  });
  el.taskProgressCursor.addEventListener('pointermove', function (event) {
    if (el.taskProgressCursor.hasPointerCapture(event.pointerId)) { setTaskProgressFromPointer(event); }
  });
  el.taskProgressCursor.addEventListener('pointerup', function (event) {
    el.taskProgressCursor.classList.remove('dragging');
    if (el.taskProgressCursor.hasPointerCapture(event.pointerId)) { el.taskProgressCursor.releasePointerCapture(event.pointerId); }
  });
  el.taskProgressCursor.addEventListener('click', function (event) {
    event.stopPropagation();
  });
  el.taskProgressRuler.addEventListener('click', function (event) {
    setTaskProgressFromPointer(event);
  });
  function setTaskProgressFromPointer(event) {
    var rect = document.getElementById('taskProgressRuler').getBoundingClientRect();
    var progress = Math.round(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * 100);
    el.taskProgress.value = String(progress);
    updateTaskProgressVisual();
  }
  el.taskProgressCursor.addEventListener('keydown', function (event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') { return; }
    event.preventDefault();
    var delta = event.key === 'ArrowLeft' ? -1 : 1;
    el.taskProgress.value = String(Math.max(0, Math.min(100, Number(el.taskProgress.value) + delta)));
    updateTaskProgressVisual();
  });
  el.taskSubmitCancel.addEventListener('click', closeTaskSubmitModal);
  el.taskSubmitModal.addEventListener('click', function (event) {
    if (event.target === el.taskSubmitModal) { closeTaskSubmitModal(); }
  });
  el.taskSubmitModal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { closeTaskSubmitModal(); }
  });
  el.taskSubmitConfirm.addEventListener('click', function () {
    if (!pendingTaskSubmission) { return; }
    var progress = Math.max(0, Math.min(100, Number(el.taskProgress.value) || 0));
    var task = pendingTaskSubmission;
    syncBackupState();
    if (task.kind === 'main') {
      if (!state.quests.mainAccepted || task.mainCompleted !== state.quests.mainCompleted) {
        closeTaskSubmitModal(); refreshAll(); toast('任务已变化，请查看最新进度。', { level: 'WARN' }); return;
      }
      if (progress >= 100) {
        if (!submitMainQuest()) { return; }
      } else {
        if (!commitChange(function () { state.quests.mainProgress = progress; state.ui.taskSubmitDraft = null; })) { return; }
        renderMainQuest();
        updatePolishFloat();
        toast('主线任务当前进展已记录：' + progress + '%。', { level: 'SYSTEM' });
      }
      closeTaskSubmitModal();
      return;
    }
    var quest = state.quests.side.find(function (item) { return item.id === task.quest.id && item.status === 'accepted'; });
    if (!quest) { closeTaskSubmitModal(); refreshAll(); toast('任务已变化，请查看最新进度。', { level: 'WARN' }); return; }
    if (progress >= 100) {
      if (!completeSideQuest(quest)) { return; }
    } else {
      if (!commitChange(function () { quest.progress = progress; state.ui.taskSubmitDraft = null; })) { return; }
      toast('支线任务当前进展已记录：' + progress + '%。', { level: 'SYSTEM' });
    }
    closeTaskSubmitModal();
    renderSideQuests();
    updatePolishFloat();
  });

  function clearQuestUpgradeTimers() {
    questUpgradeTimers.forEach(function (timer) { window.clearTimeout(timer); });
    questUpgradeTimers = [];
  }

  function onOpenQuestTab() {
    syncMainQuestAvailability();
    renderMainQuest();
    renderSideQuests();
    updatePolishFloat();
    updateQuestBadge();
    syncCustomSelects();
  }

  function previousVersionTag() {
    var parts = APP_VERSION.split('.');
    var minor = Number(parts[1] || 0);
    return parts[0] + '.' + Math.max(minor - 1, 0);
  }

  function currentClueIndex() { return state.quests.mainCompleted; } // 0-based，指向下一条待完成线索

  function renderMainQuest() {
    var total = availableMainQuestTotal();
    var completed = state.quests.mainCompleted;
    if (!total) {
      el.mainQuestBody.innerHTML = '<p class="hint">主线任务尚未加载，请宿主稍候……</p>';
      return;
    }
    var currentProgress = completed < total ? Math.max(0, Math.min(99, Number(state.quests.mainProgress) || 0)) : 0;
    var progress = total ? Math.min((completed + currentProgress / 100) / total * 99, 99) : 0;
    var html = '<div class="quest-progress">系统升级，解锁系统面板全部功能 · 进度 ' + completed + '/' + MAIN_QUEST_TOTAL_LABEL + '（' + progress.toFixed(0) + '%）</div>' +
      '<div class="progress-bar"><div class="progress-fill" style="width:' + progress + '%"></div></div>';

    MAIN_QUEST_CLUES.slice(0, total).forEach(function (clue, index) {
      var status = index < completed ? '已完成' : (index === completed ? '进行中' : '未开始');
      var actions = '';
      if (index === completed && completed < total) {
        actions = '<div class="quest-actions">' +
          (state.quests.mainAccepted
            ? '<button type="button" class="btn" id="questSubmit">提交任务</button>'
            : '<button type="button" class="btn" id="questAccept">领取任务</button>') +
          '<button type="button" class="btn ghost" id="questGuide">查看指引</button>' +
          '<div class="quest-current-progress">当前进展：' + (Number(state.quests.mainProgress) || 0) + '%</div>' +
          '</div>';
      }
      html += '<div class="quest-card quest-main-' + (index < completed ? 'done' : index === completed ? 'active' : 'locked') + '">' +
        '<div class="quest-title">线索 ' + (index + 1) + '：' + escapeHtml(clue) + ' <span class="quest-status">[' + status + ']</span></div>' +
        actions + '</div>';
    });

    if (completed >= total) {
      html += '<p class="hint">当前已发布的主线任务线索已全部完成，系统等级 ' + userVersionText() + '。</p>';
    }
    el.mainQuestBody.innerHTML = html;

    var guideBtn = document.getElementById('questGuide');
    if (guideBtn) {
      guideBtn.addEventListener('click', function () {
        // 指引内容由开发者在 MAIN_QUEST_GUIDES 中自定义，留空即提示暂无提示。
        var guide = (MAIN_QUEST_GUIDES[completed] || '').trim();
        toast(guide ? '任务指引：' + guide : '暂无提示。', { level: 'SYSTEM' });
      });
    }
    var acceptBtn = document.getElementById('questAccept');
    if (acceptBtn) {
      acceptBtn.addEventListener('click', function () {
        if (!commitChange(function () { state.quests.mainAccepted = true; })) { return; }
        var blessing = MAIN_QUEST_BLESSINGS[Math.floor(Math.random() * MAIN_QUEST_BLESSINGS.length)];
        toast('已领取主线任务线索 ' + (completed + 1) + '，祝宿主' + blessing + '。', { level: 'SYSTEM' });
        renderMainQuest();
      });
    }
    var submitBtn = document.getElementById('questSubmit');
    if (submitBtn) {
      submitBtn.addEventListener('click', function () {
        openTaskSubmitModal({ kind: 'main', title: MAIN_QUEST_CLUES[completed], desc: '系统升级任务', progress: state.quests.mainProgress });
      });
    }
  }

  function submitMainQuest() {
    if (!commitChange(function () {
      state.quests.mainCompleted += 1;
      state.quests.mainAccepted = false;
      state.quests.mainProgress = 0;
      state.points.attribute += 5;
      state.ui.taskSubmitDraft = null;
    })) { return false; }
    clearQuestUpgradeTimers();
    renderPoints();
    renderVersion();
    updatePolishFloat();
    renderMainQuest();
    updateQuestBadge();
    toast('系统正在升级……', { level: 'REWARD' });
    toast('系统升级完成。', { level: 'REWARD' });
    toast('系统等级已提升至 ' + userVersionText() + '，获得属性点 +5。', { level: 'REWARD' });
    return true;
  }

  function completeSideQuest(quest) {
    var contributionReward = quest.rewardAttr + quest.rewardAchievement;
    if (!commitChange(function () {
      quest.completionCount = (Number(quest.completionCount) || 0) + 1;
      quest.status = 'done';
      quest.progress = 0;
      state.points.attribute += quest.rewardAttr;
      state.points.contribution += contributionReward;
      state.points.achievement += quest.rewardAchievement;
      state.achievements.push({ id: uid(), name: quest.title, points: quest.rewardAchievement,
        desc: quest.desc || '完成支线任务结算', questId: quest.id });
      state.ui.taskSubmitDraft = null;
    })) { return false; }
    toast('支线任务【' + quest.title + '】已完成，属性点 +' + quest.rewardAttr +
      '，成就点 +' + quest.rewardAchievement + '，贡献点 +' + contributionReward + '。', { level: 'REWARD' });
    refreshAll();
    return true;
  }

  el.sideQuestForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var title = el.sideTitle.value.trim();
    if (!title) {
      toast('请宿主先填写任务名称。', { level: 'WARN' });
      el.sideTitle.focus();
      return;
    }
    var desc = el.sideDesc.value.trim();
    // 奖励允许为负数，用于记录任务带来的点数扣减。
    var attrValue = Number(el.sideRewardAttr.value);
    var achievementValue = Number(el.sideRewardAchievement.value);
    var rewardAttr = Number.isFinite(attrValue) ? Math.floor(attrValue) : 0;
    var rewardAchievement = Number.isFinite(achievementValue) ? Math.floor(achievementValue) : 0;
    if (!commitChange(function () {
      state.quests.side.push({ id: uid(), title: title, desc: desc,
        rewardAttr: rewardAttr, rewardAchievement: rewardAchievement, status: 'open', completionCount: 0 });
      delete state.ui.formDrafts.sideQuest;
    })) { return; }
    toast('宿主已发布支线任务【' + title + '】。', { level: 'SYSTEM' });
    el.sideQuestForm.reset();
    el.sideRewardAttr.value = 1;
    el.sideRewardAchievement.value = 1;
    delete state.ui.formDrafts.sideQuest;
    persistUi();
    // 发布后立即刷新「已发布支线任务」，不需要切换标签页。
    refreshAll();
  });

  el.sideQuestsCard.addEventListener('click', function (event) {
    var target = event.target.closest('button');
    if (!target) { return; }
    if (target.hasAttribute('data-quest-description')) {
      var descriptionQuestId = target.dataset.questDescription;
      var expandedIds = state.ui.expandedQuestDescriptionIds;
      var expand = !expandedIds.includes(descriptionQuestId);
      if (expand) { expandedIds.push(descriptionQuestId); }
      else { state.ui.expandedQuestDescriptionIds = expandedIds.filter(function (id) { return id !== descriptionQuestId; }); }
      document.getElementById(target.getAttribute('aria-controls')).hidden = !expand;
      target.setAttribute('aria-expanded', String(expand));
      target.textContent = expand ? '收起描述' : '展开描述';
      persistUi();
      return;
    }
    var id = target.getAttribute('data-accept') || target.getAttribute('data-submit') || target.getAttribute('data-del-quest') ||
      target.getAttribute('data-hide-quest') || target.getAttribute('data-show-quest');
    if (!id) { return; }
    var quest = state.quests.side.find(function (q) { return q.id === id; });
    var isNewReminder = !quest && id === MEMORY_REMINDER.id && target.hasAttribute('data-accept');
    if (isNewReminder) { quest = Object.assign({}, MEMORY_REMINDER); }
    if (!quest) { return; }

    if (target.hasAttribute('data-accept')) {
      if (quest.status === 'accepted') { return; }
      if (!commitChange(function () {
        quest.status = 'accepted';
        if (isNewReminder) { state.quests.side.push(quest); }
      })) { return; }
      var blessing = SIDE_QUEST_BLESSINGS[Math.floor(Math.random() * SIDE_QUEST_BLESSINGS.length)];
      toast('已领取支线任务【' + quest.title + '】，祝宿主' + blessing + '。', { level: 'SYSTEM' });
    } else if (target.hasAttribute('data-submit') && quest.status === 'accepted') {
      openTaskSubmitModal({ kind: 'side', title: quest.title, desc: quest.desc, progress: quest.progress, quest: quest });
      return;
    } else if (target.hasAttribute('data-del-quest')) {
      var resetReminder = id === MEMORY_REMINDER.id;
      var message = resetReminder
        ? '确认重置支线任务【' + quest.title + '】？进展和完成次数将清零，任务将回到已发布列表供重新领取。'
        : '确认删除支线任务【' + quest.title + '】？';
      openConfirmModal(message + '已获得的奖励和成就会保留。', function () {
        if (!commitChange(function () {
          state.quests.side = state.quests.side.filter(function (q) { return q.id !== id; });
          state.ui.expandedQuestDescriptionIds = state.ui.expandedQuestDescriptionIds.filter(function (questId) { return questId !== id; });
        })) { return; }
        toast('支线任务【' + quest.title + '】' + (resetReminder ? '已重置，可重新领取。' : '已删除。'), { level: 'SYSTEM' });
        refreshAll();
      });
      return;
    } else if (target.hasAttribute('data-hide-quest') || target.hasAttribute('data-show-quest')) {
      var hide = target.hasAttribute('data-hide-quest');
      if (!commitChange(function () { quest.hidden = hide; })) { return; }
      toast('支线任务【' + quest.title + '】' + (hide ? '已隐藏。' : '已重新显示。'), { level: 'SYSTEM' });
    }
    refreshAll();
  });

  el.hiddenSideQuestToggle.addEventListener('click', function () {
    hiddenSideQuestListCollapsed = !hiddenSideQuestListCollapsed;
    renderHiddenSideQuestToggle();
    persistCollapseState();
  });

  function renderSideQuests() {
    var visibleQuests = state.quests.side.filter(function (q) { return q.hidden !== true; });
    var hiddenQuests = state.quests.side.filter(function (q) { return q.hidden === true; });
    var hasReminder = state.quests.side.some(function (q) { return q.id === MEMORY_REMINDER.id; });
    if (!hasReminder) { visibleQuests.push(MEMORY_REMINDER); }
    el.sideQuestList.innerHTML = visibleQuests.length ? visibleQuests.map(renderSideQuestItem).join('')
      : '<li class="empty">所有支线任务都已隐藏。</li>';
    el.hiddenSideQuestsBlock.classList.toggle('hidden', !hiddenQuests.length);
    if (hiddenQuests.length) {
      el.hiddenSideQuestList.innerHTML = hiddenQuests.map(renderSideQuestItem).join('');
      renderHiddenSideQuestToggle();
    } else {
      el.hiddenSideQuestList.innerHTML = '';
    }
  }

  function renderSideQuestItem(q, index) {
      var isHidden = q.hidden === true;
      var statusLabel = { open: '未领取', accepted: '进行中', done: '已完成' }[q.status];
      var completionCount = Math.max(0, Math.floor(Number(q.completionCount) || 0));
      var actions = '';
      var reward = '奖励：属性点 +' + q.rewardAttr + ' ／ 成就点 +' + q.rewardAchievement +
        ' ／ 贡献点 +' + (q.rewardAttr + q.rewardAchievement);
      if (q.status === 'open' || q.status === 'done') {
        actions = '<button type="button" class="btn ghost" data-accept="' + escapeHtml(q.id) + '">' +
          (q.status === 'done' ? '重新领取' : '领取任务') + '</button>';
      } else if (q.status === 'accepted') {
        actions = '<button type="button" class="btn" data-submit="' + escapeHtml(q.id) + '">提交任务</button>';
      }
      if (typeof q.desc === 'string' && q.desc.trim()) {
        var panelId = (isHidden ? 'hiddenQuestDesc-' : 'sideQuestDesc-') + index;
        var expanded = state.ui.expandedQuestDescriptionIds.includes(q.id);
        actions += '<button type="button" class="btn ghost" data-quest-description="' + escapeHtml(q.id) +
          '" aria-controls="' + panelId + '" aria-expanded="' + expanded + '">' + (expanded ? '收起描述' : '展开描述') + '</button>' +
          '<div class="quest-desc" id="' + panelId + '"' + (expanded ? '' : ' hidden') + '>' + escapeHtml(q.desc) + '</div>';
      }
      if (q !== MEMORY_REMINDER) {
        actions += '<button type="button" class="btn ghost" data-' + (isHidden ? 'show' : 'hide') + '-quest="' + escapeHtml(q.id) + '">' + (isHidden ? '显示任务' : '隐藏任务') + '</button>';
        actions += '<button type="button" class="btn ghost danger" data-del-quest="' + escapeHtml(q.id) + '">' +
          (q.id === MEMORY_REMINDER.id ? '重置任务' : '删除任务') + '</button>';
      }
      if (q.status === 'accepted') {
        actions += '<div class="quest-current-progress">当前进展：' + (Number(q.progress) || 0) + '%</div>';
      }
      var rewardClass = q.status === 'done' ? '' : ' quest-reward-pending';
      return '<li class="quest-item quest-' + q.status + (isHidden ? ' quest-hidden' : '') + '">' +
        '<div class="quest-title"><span>' + escapeHtml(q.title) + '</span> <span class="quest-status">[' + statusLabel + ']</span>' +
        (completionCount > 0 ? ' <span class="quest-completion-count">[已完成 ' + completionCount + ' 次]</span>' : '') + '</div>' +
        '<div class="quest-reward' + rewardClass + '">' + reward + '</div>' +
        '<div class="quest-actions">' + actions + '</div></li>';
  }

  function renderHiddenSideQuestToggle() {
    el.hiddenSideQuestList.classList.toggle('hidden', hiddenSideQuestListCollapsed);
    el.hiddenSideQuestToggle.textContent = hiddenSideQuestListCollapsed ? '展开' : '折叠';
    el.hiddenSideQuestToggle.setAttribute('aria-expanded', String(!hiddenSideQuestListCollapsed));
    el.hiddenSideQuestToggle.setAttribute('aria-label', hiddenSideQuestListCollapsed ? '展开隐藏支线任务' : '折叠隐藏支线任务');
    el.hiddenSideQuestToggle.title = hiddenSideQuestListCollapsed ? '展开隐藏支线任务' : '折叠隐藏支线任务';
  }

  function updateQuestBadge() {
    var pendingMain = (availableMainQuestTotal() > state.quests.mainCompleted) ? 1 : 0;
    var pendingSide = state.quests.side.filter(function (q) { return q.status !== 'done'; }).length;
    if (pendingMain + pendingSide > 0) { flashTab('quest'); }
  }

  /* ---------- 提示标签页 ---------- */
  function renderNotifications() {
    var list = state.notifications.slice();
    if (!list.length) {
      el.noticeView.innerHTML = '<div class="log-line"><span class="msg">暂无提示记录。</span></div>';
    } else {
      el.noticeView.innerHTML = list.map(function (n) {
        var d = new Date(n.ts);
        var level = notificationLevel(n.level);
        var dateTime = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
          pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
        return '<div class="log-line notice-line notice-' + level.toLowerCase() + '"><span class="ts">[' + dateTime + ']</span> ' +
          '<span class="msg">' +
          escapeHtml(n.text) + '</span>' + (n.count > 1 ? ' <span class="hint">(×' + n.count + ')</span>' : '') +
          '</div>';
      }).join('');
      el.noticeView.scrollTop = state.ui.noticeScrollTop;
    }
    updateNoticeBadge();
  }

  function updateNoticeBadge() {
    var unread = Math.max(state.notifications.length - state.noticeSeenCount, 0);
    if (unread > 0) { flashTab('notice'); }
  }

  /* 不使用红点与数字角标：仅让对应标签高亮 1 秒作为提醒。 */
  var flashTimers = {};
  function flashTab(tab) {
    var btn = document.querySelector('.tab-btn[data-tab="' + tab + '"]');
    if (!btn || btn.classList.contains('active')) { return; }
    btn.classList.add('flash');
    if (flashTimers[tab]) { window.clearTimeout(flashTimers[tab]); }
    flashTimers[tab] = window.setTimeout(function () {
      btn.classList.remove('flash');
      flashTimers[tab] = null;
    }, 1000);
  }

  el.clearNotices.addEventListener('click', function () {
    openConfirmModal('确认清空全部提示记录？此操作不可撤销。', function () {
      if (!commitChange(function () { state.notifications = []; state.noticeSeenCount = 0; })) { return; }
      renderNotifications();
    });
  });

  /* ---------- 异常检测彩蛋 ---------- */
  var eggTimer = null;
  var eggValue = 100;

  function openEgg() {
    eggValue = 100;
    el.eggCount.textContent = eggValue;
    el.eggCount.classList.remove('negative');
    dialogs.open(el.eggMask, closeEgg, el.eggClose);
    startEggTimer();
  }

  function startEggTimer() {
    stopEggTimer();
    eggTimer = window.setInterval(function () {
      eggValue -= 1;
      el.eggCount.textContent = eggValue;
      el.eggCount.classList.toggle('negative', eggValue < 0);
    }, 1000);
  }

  function stopEggTimer() {
    if (eggTimer) { window.clearInterval(eggTimer); eggTimer = null; }
  }

  function closeEgg() { stopEggTimer(); dialogs.close(el.eggMask); }
  el.eggClose.addEventListener('click', closeEgg);

  el.eggPause.addEventListener('click', function () {
    stopEggTimer();
  });

  el.eggBoost.addEventListener('click', function () {
    eggValue = eggValue >= 0 ? -1 : eggValue - 100;
    el.eggCount.textContent = eggValue;
    el.eggCount.classList.add('negative');
    if (!eggTimer) { startEggTimer(); }
  });

  /* ---------- 汇总渲染 ---------- */
  function render() {
    if (practice) { practice.update(state); }
    var list = byDate(state.viewDate);
    var filled = filledMinutes(list);
    var todayList = byDate(todayStr());

    var todayLimit = dayLimit(todayStr());
    var todayFilledNow = filledMinutesUpTo(todayList, todayLimit);
    el.todayFilled.textContent = hours(todayFilledNow) + ' h';
    // 今日缺失只统计「已经过去却没有复写」的时间。
    el.todayMissing.textContent = hours(Math.max(todayLimit - todayFilledNow, 0)) + ' h';
    el.totalHours.textContent = hours(rawMinutes(state.entries)) + ' h';
    el.skillCount.textContent = state.skills.length;

    var limit = dayLimit(state.viewDate);
    var filledNow = filledMinutesUpTo(list, limit);
    var displayedFilled = state.viewDate === todayStr() ? filledNow : filled;
    var coverage = Math.min(displayedFilled / DAY_MINUTES * 100, 100);
    el.coverageFill.style.width = coverage + '%';
    el.coverageHint.textContent = state.viewDate + ' 时间线覆盖 ' + coverage.toFixed(1) + '%（' +
      hours(displayedFilled) + ' h / 24.0 h）' +
      (filledNow >= limit
        ? ' · 截至 ' + toClock(limit) + ' 的日志已闭合。'
        : ' · 截至 ' + toClock(limit) + ' 仍有 ' + hours(limit - filledNow) +
          ' h 尚未记录。');

    renderTimeline(list);
    renderTimelineNoteMarkers();
    renderLog(state.viewDate);
    renderNotes();
    renderRegressions();
    renderRegressionSkills();
    el.logTrash.textContent = '回收站 · ' + state.trashEntries.length;
    if (logTrashOpen) { renderLogTrashModal(); }
    renderFocus();
    renderCategories();
  }

  /* 任何数据变更后统一调用：所有面板即时刷新，不依赖切换标签页。 */
  function refreshAll() {
    var refreshStart = debugStepStart();
    syncDebugAccess();
    var stepStart = debugStepStart();
    el.hostName.textContent = state.host.name;
    debugStepEnd('refresh.hostName', stepStart);

    stepStart = debugStepStart();
    render();
    debugStepEnd('refresh.render', stepStart);

    stepStart = debugStepStart();
    renderSkills();
    debugStepEnd('refresh.renderSkills', stepStart);

    stepStart = debugStepStart();
    renderHiddenSkills();
    debugStepEnd('refresh.renderHiddenSkills', stepStart);

    stepStart = debugStepStart();
    renderSkillListToggle();
    debugStepEnd('refresh.renderSkillListToggle', stepStart);

    stepStart = debugStepStart();
    renderAchievements();
    debugStepEnd('refresh.renderAchievements', stepStart);

    stepStart = debugStepStart();
    renderHiddenAchievements();
    debugStepEnd('refresh.renderHiddenAchievements', stepStart);

    stepStart = debugStepStart();
    renderPolish();
    debugStepEnd('refresh.renderPolish', stepStart);

    stepStart = debugStepStart();
    renderPoints();
    debugStepEnd('refresh.renderPoints', stepStart);

    stepStart = debugStepStart();
    renderVersion();
    debugStepEnd('refresh.renderVersion', stepStart);

    stepStart = debugStepStart();
    renderMainQuest();
    debugStepEnd('refresh.renderMainQuest', stepStart);

    stepStart = debugStepStart();
    renderSideQuests();
    debugStepEnd('refresh.renderSideQuests', stepStart);

    stepStart = debugStepStart();
    updateQuestBadge();
    debugStepEnd('refresh.updateQuestBadge', stepStart);

    stepStart = debugStepStart();
    syncCustomSelects();
    if (state.ui.activeTab === 'review') { renderReview(); }
    debugStepEnd('refresh.syncCustomSelects', stepStart);
    debugStepEnd('refreshAll.total', refreshStart, { activeTab: state.ui.activeTab });
  }

  function fullRender() {
    applyActiveTabView(state.ui.activeTab);
    el.viewDate.value = state.viewDate;
    var hostInputs = Object.assign({}, state.host, state.ui.attributeDrafts);
    el.attrWeight.value = hostInputs.weight;
    el.attrEdu.value = hostInputs.education;
    el.attrTalent.value = hostInputs.talent;
    el.attrProperty.value = hostInputs.property;
    el.attrStatus.value = hostInputs.status;

    refreshAll();
    applyEntryDefaults();
    restoreEntryDraft();
    restoreInteractionDrafts();
    renderNotifications();
    renderBackupStatus();
    restoreScrollAreas();
  }

  /* ---------- 初始化 ---------- */
  function init() {
    var initStart = debugStepStart();
    var stepStart = debugStepStart();
    fillSkillLevelSelect();
    debugStepEnd('init.fillSkillLevelSelect', stepStart);

    stepStart = debugStepStart();
    requestPersistentStorage();
    debugStepEnd('init.requestPersistentStorage', stepStart);

    stepStart = debugStepStart();
    checkTamperOnBoot();
    debugStepEnd('init.checkTamperOnBoot', stepStart);

    stepStart = debugStepStart();
    syncMainQuestAvailability();
    debugStepEnd('init.syncMainQuestAvailability', stepStart);

    stepStart = debugStepStart();
    setActiveTab(state.ui.activeTab || 'attr', true);
    debugStepEnd('init.setActiveTab', stepStart);

    stepStart = debugStepStart();
    fullRender();
    debugStepEnd('init.fullRender', stepStart);
    restoreDetailView();

    stepStart = debugStepStart();
    window.setTimeout(function () {
      window.scrollTo(0, state.ui.pageScrollTop || 0);
    }, 0);
    debugStepEnd('init.restoreScroll.schedule', stepStart);

    stepStart = debugStepStart();
    setupClickHints();
    debugStepEnd('init.setupClickHints', stepStart);

    stepStart = debugStepStart();
    updatePolishFloat();
    debugStepEnd('init.updatePolishFloat', stepStart);

    if (state.firstRun && !state.notifications.length) {
      state.firstRun = false;
      persist();
      toast('恭喜您获得天道酬勤系统面板！', { level: 'SYSTEM' });
      window.setTimeout(function () {
        toast('请宿主点击基础属性中的「宿主」称号以完成系统绑定。', { level: 'SYSTEM' });
      }, 1600);
    } else {
      state.firstRun = false;
      if (needsPrimaryRestore || !state.dataRevision) { persist(); }
      var total = rawMinutes(state.entries) / 60;
      if (state.entries.length) {
        toast('欢迎回来，宿主。已载入 ' + state.entries.length + ' 条时间记录，累计修行 ' +
          total.toFixed(1) + ' h。', { level: 'SYSTEM', transient: true });
      }
    }
    debugStepEnd('init.total', initStart, { activeTab: state.ui.activeTab });
    renderDebugPanel();
  }

  if (window.PracticeLink && window.PracticeGrowth) {
    practice = window.PracticeGrowth.create(function () {
      renderSkills();
      renderHiddenSkills();
      renderFocus();
      if (state.ui.activeTab === 'review') { renderReview(); }
    }, function (text) {
      var name = String(text).trim();
      if (!name || name.length > 24) { throw new Error('请填写 1 至 24 字的技能名称。'); }
      if (skillByName(name)) { throw new Error('已有同名技能，请在属性页查看或恢复显示。'); }
      if (!commitChange(function () { state.skills.push({ id: uid(), name: name, hours: 0 }); })) {
        throw new Error('技能保存失败，请检查浏览器空间。');
      }
      refreshAll();
    });
  }
  init();
})();
