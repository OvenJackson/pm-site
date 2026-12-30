/* =========================================================
   产品项目管理 · 应用逻辑
   纯静态：数据来自 data/data.js，修改存于 localStorage
   ========================================================= */
(function () {
  'use strict';

  var D = window.PM_DATA;
  if (!D) return;

  var WBS_REMOVED = ['TPU降单耗/提生产效率/降制造', 'PETG、PETG-Basic原料替代', 'PLA-哑光、PLA-Basic、PLA+、PLA-ST国产化3代项目', 'PLA金属免喷涂性能优化'];

  /* 兼容新版 build_data.py 生成的字段（key / out / month 等） */
  (function normalizeData() {
    if (!D.meta) D.meta = {};
    if (!D.keyProjects && D.key) D.keyProjects = D.key;
    if (!D.outsourcing && D.out) D.outsourcing = D.out;
    D.meta.snapshot = D.meta.snapshot || D.meta.today || D.meta.generated || '';

    // 从 WBS 任务清单中移除指定项目
    D.wbs = (D.wbs || []).filter(function (w) { return WBS_REMOVED.indexOf(w.name) < 0; });

    // 统一 PETG丝绸 名称，确保重点项目 / 年度 MAP 与 WBS 一致
    (function alignPetgSilk() {
      var canon = 'PETG丝绸';
      var wbsHit = (D.wbs || []).some(function (w) { return w.name === canon; });
      if (!wbsHit) return;
      var isVariant = function (n) {
        n = String(n || '').trim();
        return n === canon || (n.indexOf('PETG丝绸') >= 0 && n.indexOf('PLA') < 0);
      };
      [D.keyProjects, D.pool].forEach(function (arr) {
        (arr || []).forEach(function (x) { if (isVariant(x.name)) x.name = canon; });
      });
      (D.map || []).forEach(function (g) {
        (g.items || []).forEach(function (it) {
          if (isVariant(it.text) || isVariant(it.match) || it.text === canon) { it.text = canon; it.raw = canon; it.match = canon; }
        });
      });
      var seen = {};
      D.keyProjects = (D.keyProjects || []).filter(function (k) {
        if (k.name !== canon) return true;
        if (seen[k.name]) return false;
        seen[k.name] = true; return true;
      });
      var pseen = {};
      D.pool = (D.pool || []).filter(function (p) {
        if (p.name !== canon) return true;
        if (pseen[p.name]) return false;
        pseen[p.name] = true; return true;
      });
    })();

    // 合并 TPU-90A / TPU-85A 为 TPU85A/90A
    (function mergeTpuNames() {
      var canon = 'TPU85A/90A';
      var aliases = ['TPU-90A', 'TPU-85A', 'TPU90A/85A'];
      var primary = null;
      (D.pool || []).forEach(function (p) { if (!primary && aliases.indexOf(p.name) >= 0) primary = p; });
      if (primary) primary.name = canon;
      var seen = false;
      D.pool = (D.pool || []).filter(function (p) {
        if (aliases.indexOf(p.name) >= 0) return false;
        if (p.name === canon) { if (seen) return false; seen = true; }
        return true;
      });
      (D.keyProjects || []).forEach(function (k) { if (aliases.indexOf(k.name) >= 0) k.name = canon; });
      var kseen = false;
      D.keyProjects = (D.keyProjects || []).filter(function (k) {
        if (k.name !== canon) return true;
        if (kseen) return false;
        kseen = true;
        return true;
      });
      (D.map || []).forEach(function (g) {
        (g.items || []).forEach(function (it) {
          if (aliases.indexOf(it.text) >= 0 || it.text === canon) { it.text = canon; it.raw = canon; it.match = canon; }
        });
      });
    })();

    // 合并 rPET 系列重复项目：保留唯一 rPETG，删除 rPET / rPLA / rPET-rPETG-rPLA 冗余项
    (function mergeRPetNames() {
      var canon = 'rPETG';
      var pool = D.pool || [];
      var combined = pool.filter(function (p) { return p.name === 'rPET/rPETG/rPLA'; })[0];
      var hasCanon = pool.some(function (p) { return p.name === canon; });
      if (combined && !hasCanon) { combined.name = canon; combined.isKey = true; hasCanon = true; }
      var seen = false;
      D.pool = pool.filter(function (p) {
        if (p.name === 'rPET' || p.name === 'rPLA' || p.name === 'rPET/rPETG/rPLA') return false;
        if (p.name === canon) { if (seen) return false; seen = true; }
        return true;
      });
      (D.keyProjects || []).forEach(function (k) {
        if (k.name === 'rPET/rPETG/rPLA' || k.name === 'rPET' || k.name === 'rPLA') k.name = canon;
      });
      var keySeen = false;
      D.keyProjects = (D.keyProjects || []).filter(function (k) {
        if (k.name !== canon) return true;
        if (keySeen) return false;
        keySeen = true;
        return true;
      });
      (D.map || []).forEach(function (g) {
        (g.items || []).forEach(function (it) {
          if (it.text === 'rPET' || it.text === 'rPLA' || it.text === 'rPET/rPETG/rPLA' || it.text === canon) {
            it.text = canon; it.raw = canon; it.match = canon;
          }
        });
      });
    })();

    // 以重点项目表中的同名项目校准计划时间，避免出现失真的超长延期
    var keyByName = {};
    (D.keyProjects || []).forEach(function (k) { keyByName[k.name] = k; });
    (D.pool || []).forEach(function (p) {
      var k = keyByName[p.name];
      if (!k) return;
      if (k.plan && (!p.plan || k.plan > p.plan)) {
        p.planRaw = p.plan;
        p.plan = k.plan;
        p.reconciled = true;
      }
      if (!p.priority && k.priority) p.priority = k.priority;
      if (p.done === '已完成' && !p.actual && k.actual) p.actual = k.actual;
    });
    // 已完成但无计划完成时间的项目，按实际完成时间展示
    (D.keyProjects || []).concat(D.pool || []).forEach(function (x) {
      if (x && x.done === '已完成' && !x.plan && x.actual) x.plan = x.actual;
    });
    var monthMap = {};
    var addMonth = function (key) {
      if (!key) return;
      var m = String(key).match(/(\d{4})\D?(\d{1,2})/);
      if (!m) return;
      var k = m[1] + '-' + String(m[2]).padStart(2, '0');
      var y = +m[1], mo = +m[2];
      monthMap[k] = { key: k, label: k.replace('-', '.'), year: y, short: mo + '月', cn: y + '年' + mo + '月' };
    };
    for (var y = 2026; y <= 2027; y++) {
      for (var m = 1; m <= 12; m++) {
        if (y === 2027 && m > 4) break;
        addMonth(y + '-' + String(m).padStart(2, '0'));
      }
    }
    (D.meta.months || []).forEach(function (m) { addMonth(m.key || m.month || m.label); });
    D.meta.months = Object.keys(monthMap).sort().map(function (k) { return monthMap[k]; });

    var norm = function (s) {
      return String(s || '').replace(/[（(].*?[)）]/g, '').replace(/[\s\-_/、，,。·.]+/g, '').toLowerCase();
    };
    var poolMap = {};
    (D.pool || []).forEach(function (p) { poolMap[norm(p.name)] = p; });
    var findPool = function (text) {
      var t = norm(text);
      if (!t) return null;
      if (poolMap[t]) return poolMap[t];
      var hit = null;
      Object.keys(poolMap).forEach(function (k) {
        if (!hit && k && (k.indexOf(t) >= 0 || t.indexOf(k) >= 0) && Math.min(k.length, t.length) >= 4) hit = poolMap[k];
      });
      return hit;
    };
    (D.map || []).forEach(function (g) {
      (g.items || []).forEach(function (it) {
        if (it.col == null) {
          var idx = 0;
          for (var i = 0; i < D.meta.months.length; i++) { if (D.meta.months[i].key === it.month) { idx = i; break; } }
          it.col = idx;
        }
        if (!it.status) {
          var p = findPool(it.text);
          if (String(it.raw || '').indexOf('*延期') === 0) it.status = 'delay';
          else if (p) {
            it.match = p.name;
            if (p.status === '暂停') it.status = 'paused';
            else if (p.status === '取消') it.status = 'cancel';
            else if (p.done === '已完成') it.status = 'done';
            else if (p.status === '未开展') it.status = 'planned';
            else it.status = 'active';
          } else it.status = 'active';
        }
      });
    });
    (D.wbs || []).forEach(function (w) {
      (w.phases || []).forEach(function (ph) {
        (ph.tasks || []).forEach(function (t) {
          if (!t.taskKey) t.taskKey = w.name + '|' + t.seq;
        });
      });
    });
  })();

  /* ---------------- 基础工具 ---------------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var esc = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var TODAY = iso(new Date());
  function refreshToday() { var t = iso(new Date()); if (t !== TODAY) { TODAY = t; return true; } return false; }
  var parse = function (s) { return s ? new Date(s + 'T00:00:00') : null; };
  var diffDays = function (a, b) {
    if (!a || !b) return null;
    return Math.round((parse(b) - parse(a)) / 86400000);
  };
  var fmt = function (s) { return s ? String(s).replace(/-/g, '.') : '—'; };
  var fmtCN = function (s) {
    if (!s) return '—';
    var p = String(s).split('-');
    return p[0] + '年' + Number(p[1]) + '月' + Number(p[2]) + '日';
  };
  var uniq = function (arr) { return Array.from(new Set(arr.filter(Boolean))); };
  var clamp = function (n, a, b) { return Math.max(a, Math.min(b, n)); };
  var pct = function (a, b) { return b ? Math.round((a / b) * 100) : 0; };

  var COLORS = {
    done: '已完成', active: '进行中', delay: '延期', paused: '暂停', planned: '未开展', cancel: '取消'
  };
  var chip = function (state, text) {
    return '<span class="chip ' + state + '"><i class="dot"></i>' + esc(text || COLORS[state] || state) + '</span>';
  };
  var tag = function (text, cls) { return '<span class="tag ' + (cls || '') + '">' + esc(text) + '</span>'; };

  /* ---------------- 本地修改（localStorage） ---------------- */
  var OV_KEY = 'pm_overrides_v1';
  var TS_KEY = 'pm_last_save';
  var localTs = 0;
  try { localTs = parseInt(localStorage.getItem(TS_KEY) || '0', 10) || 0; } catch (e) { localTs = 0; }
  var filePayload = window.PM_LOCAL_FILE || null;
  var serverPayload = window.PM_LOCAL_SAVE || null;
  var onlinePayload = window.PM_ONLINE_STATE || null;
  var onlineMode = !!window.PM_ONLINE_MODE;
  var onlineEnabled = !!onlinePayload || onlineMode;
  var onlinePollTimer = null;
  var ONLINE_TOKEN = '';
  try {
    var usp = new URLSearchParams(location.search);
    ONLINE_TOKEN = usp.get('edit') || '';
    if (ONLINE_TOKEN) {
      localStorage.setItem('pm_edit_token', ONLINE_TOKEN);
      if (history.replaceState) history.replaceState(null, '', location.pathname + location.hash);
    } else ONLINE_TOKEN = localStorage.getItem('pm_edit_token') || '';
  } catch (e) {}
  var onlineReadOnly = !!(onlineEnabled && window.PM_ONLINE_REQUIRED && !ONLINE_TOKEN);
  var payloads = [filePayload, serverPayload].filter(Boolean);
  var lastSaveTs = localTs;
  payloads.forEach(function (p) { lastSaveTs = Math.max(lastSaveTs, Number(p.ts || 0)); });
  if (onlinePayload) lastSaveTs = Math.max(lastSaveTs, Number(onlinePayload.ts || 0));
  function touchSave() {
    lastSaveTs = Date.now();
    try { localStorage.setItem(TS_KEY, String(lastSaveTs)); } catch (e) {}
  }
  var OV = {};
  try { OV = JSON.parse(localStorage.getItem(OV_KEY) || '{}') || {}; } catch (e) { OV = {}; }
  var hasLocalOv = false;
  try { hasLocalOv = !!localStorage.getItem(OV_KEY); } catch (e) { hasLocalOv = false; }
  payloads.forEach(function (p) {
    if (!hasLocalOv && p.ov) OV = mergeOverrideData(OV, p.ov, Number(p.ts || 0) > localTs);
  });
  if (onlinePayload && onlinePayload.ov) OV = mergeOverrideData(OV, onlinePayload.ov, Number(onlinePayload.ts || 0) >= localTs);
  var SERVER_API = 'http://127.0.0.1:8765/api/save-overrides';
  var serverEnabled = typeof window.PM_LOCAL_SAVE !== 'undefined';
  var serverSaveTimer = null;
  function scheduleServerSave() {
    if (!serverEnabled) return;
    if (serverSaveTimer) clearTimeout(serverSaveTimer);
    serverSaveTimer = setTimeout(function () {
      try {
        fetch(SERVER_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ app: APP, ov: OV, ts: lastSaveTs })
        });
      } catch (e) {}
    }, 250);
  }
  var onlineSaveTimer = null, onlineLastSave = 0, onlineRoNotified = false, onlineCheckBusy = false, onlineReloading = false;
  function scheduleOnlineSave() {
    if (!onlineEnabled) return;
    if (onlineReadOnly) {
      if (!onlineRoNotified) { onlineRoNotified = true; toast('当前为只读模式，请使用带编辑口令的链接'); }
      return;
    }
    if (onlineSaveTimer) clearTimeout(onlineSaveTimer);
    onlineSaveTimer = setTimeout(function () {
      onlineSaveTimer = null;
      onlineLastSave = Date.now();
      try {
        fetch('/api/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Edit-Token': ONLINE_TOKEN },
          body: JSON.stringify({ app: APP, ov: OV, ts: lastSaveTs })
        }).then(function (r) {
          if (!r.ok) { toast('在线保存失败，请检查编辑权限'); return null; }
          return r.json();
        }).then(function (res) {
          if (res && res.ts) {
            lastSaveTs = Number(res.ts) || lastSaveTs;
            try { localStorage.setItem(TS_KEY, String(lastSaveTs)); } catch (e) {}
          }
        }).catch(function () {});
      } catch (e) {}
    }, 300);
  }
  function saveNow() {
    if (onlineEnabled && onlineReadOnly) {
      toast('当前为只读模式，请使用带编辑口令的链接');
      return;
    }
    touchSave();
    try { localStorage.setItem(APP_KEY, JSON.stringify(APP)); localStorage.setItem(OV_KEY, JSON.stringify(OV)); } catch (e) {}
    if (serverSaveTimer) { clearTimeout(serverSaveTimer); serverSaveTimer = null; }
    if (onlineSaveTimer) { clearTimeout(onlineSaveTimer); onlineSaveTimer = null; }
    scheduleFileSave();
    if (serverEnabled) {
      try {
        fetch(SERVER_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ app: APP, ov: OV, ts: lastSaveTs })
        });
      } catch (e) {}
    }
    if (onlineEnabled) {
      onlineLastSave = Date.now();
      try {
        fetch('/api/state', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Edit-Token': ONLINE_TOKEN },
          body: JSON.stringify({ app: APP, ov: OV, ts: lastSaveTs })
        }).then(function (r) {
          if (!r.ok) throw new Error('save failed');
          return r.json();
        }).then(function (res) {
          if (res && res.ts) {
            lastSaveTs = Number(res.ts) || lastSaveTs;
            try { localStorage.setItem(TS_KEY, String(lastSaveTs)); } catch (e) {}
          }
          toast('已保存');
        }).catch(function () { toast('在线保存失败，已保存到本机'); });
      } catch (e) { toast('在线保存失败，已保存到本机'); }
    } else {
      toast('已保存到本机');
    }
  }

  function storeOnlineState(s) {
    try {
      localStorage.setItem(APP_KEY, JSON.stringify(s.app || {}));
      localStorage.setItem(OV_KEY, JSON.stringify(s.ov || {}));
      localStorage.setItem(TS_KEY, String(Number(s.ts || 0)));
    } catch (e) {}
  }
  function applyOnlineState(s) {
    if (!s) return false;
    if (s.required && !ONLINE_TOKEN) onlineReadOnly = true;
    var sts = Number(s.ts || 0);
    if (sts > lastSaveTs && !onlineReloading) {
      onlineReloading = true;
      storeOnlineState(s);
      location.reload();
      return true;
    }
    return false;
  }
  function checkOnlineState() {
    if (!onlineEnabled || onlineCheckBusy || onlineReloading) return;
    if (onlineSaveTimer || Date.now() - onlineLastSave < 1200) return;
    onlineCheckBusy = true;
    fetch('api/state?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      return r.ok ? r.json() : null;
    }).then(function (s) {
      onlineCheckBusy = false;
      applyOnlineState(s);
    }).catch(function () { onlineCheckBusy = false; });
  }
  function startOnlinePolling() {
    if (!onlineMode || onlinePollTimer) return;
    onlinePollTimer = setInterval(checkOnlineState, 2500);
    window.addEventListener('focus', checkOnlineState);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) checkOnlineState(); });
    window.addEventListener('storage', function (ev) {
      if (ev.key === APP_KEY || ev.key === OV_KEY) location.reload();
    });
  }
  function bootstrapOnline() {
    if (!onlineMode) return;
    fetch('api/state?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('no api');
      return r.json();
    }).then(function (s) {
      if (s.required && !ONLINE_TOKEN) {
        onlineReadOnly = true;
        if (!onlineRoNotified) { onlineRoNotified = true; toast('当前为只读模式，请使用带编辑口令的链接'); }
      } else {
        onlineReadOnly = false;
      }
      var sts = Number(s.ts || 0);
      if (sts > lastSaveTs) {
        storeOnlineState(s);
        location.reload();
        return;
      }
      if (!onlineReadOnly && localTs > sts && (localStorage.getItem(APP_KEY) || localStorage.getItem(OV_KEY))) scheduleOnlineSave();
      startOnlinePolling();
    }).catch(function () { startOnlinePolling(); });
  }
  function initOnlineSync() {
    if (!onlinePayload || !window.EventSource) return;
    try {
      var es = new EventSource('/api/events');
      es.addEventListener('state', function () {
        if (Date.now() - onlineLastSave < 2000) return;
        fetch('/api/state').then(function (r) { return r.json(); }).then(function (s) {
          if (Number(s.ts || 0) > lastSaveTs) location.reload();
        }).catch(function () {});
      });
    } catch (e) {}
  }

  function uniqList(arr) {
    var seen = {}, out = [];
    (arr || []).forEach(function (v) { var k = String(v); if (!seen[k]) { seen[k] = 1; out.push(v); } });
    return out;
  }
  function mergeByKey(secondary, primary, keyFn) {
    var map = {}, order = [];
    (secondary || []).forEach(function (it) { var k = keyFn(it); if (!(k in map)) order.push(k); map[k] = it; });
    (primary || []).forEach(function (it) { var k = keyFn(it); if (!(k in map)) order.push(k); map[k] = it; });
    return order.map(function (k) { return map[k]; });
  }
  function mergeOverrideData(a, b, primaryIsB) {
    var primary = primaryIsB ? b : a, secondary = primaryIsB ? a : b;
    var out = {};
    Object.keys(secondary || {}).forEach(function (scope) { out[scope] = Object.assign({}, secondary[scope] || {}); });
    Object.keys(primary || {}).forEach(function (scope) { out[scope] = Object.assign({}, out[scope] || {}, primary[scope] || {}); });
    return out;
  }
  function mergeAppData(a, b, primaryIsB) {
    var primary = primaryIsB ? b : a, secondary = primaryIsB ? a : b;
    var out = {};
    Object.keys(secondary || {}).forEach(function (k) { out[k] = secondary[k]; });
    Object.keys(primary || {}).forEach(function (k) { out[k] = primary[k]; });
    ['poolPatches', 'keyPatches', 'wbsOverride', 'mapPlan', 'wbsNotDo', 'wbsHidden', 'outsourceMoves', 'outsourcePatches', 'outOrder', 'colorPatches'].forEach(function (k) {
      out[k] = Object.assign({}, (secondary && secondary[k]) || {}, (primary && primary[k]) || {});
    });
    out.poolAdded = mergeByKey(secondary && secondary.poolAdded, primary && primary.poolAdded, function (p) { return p && p.id; });
    out.outsourceAdded = mergeByKey(secondary && secondary.outsourceAdded, primary && primary.outsourceAdded, function (o) { return o && o.id; });
    out.outsourceDeleted = uniqList([].concat((secondary && secondary.outsourceDeleted) || [], (primary && primary.outsourceDeleted) || []));
    out.colorDeleted = uniqList([].concat((secondary && secondary.colorDeleted) || [], (primary && primary.colorDeleted) || []));
    out.colorAdded = mergeByKey(secondary && secondary.colorAdded, primary && primary.colorAdded, function (c) { return c && c.id; });
    out.recycle = mergeByKey(secondary && secondary.recycle, primary && primary.recycle, function (r) { return r && r.project ? r.project.id : JSON.stringify(r); });
    out.purged = uniqList([].concat((secondary && secondary.purged) || [], (primary && primary.purged) || []));
    out.purgedNames = uniqList([].concat((secondary && secondary.purgedNames) || [], (primary && primary.purgedNames) || []));
    out.unkeyed = uniqList([].concat((secondary && secondary.unkeyed) || [], (primary && primary.unkeyed) || []));
    return out;
  }

  var ovCount = function () {
    return Object.keys(OV).reduce(function (n, k) {
      return n + (OV[k] && typeof OV[k] === 'object' ? Object.keys(OV[k]).length : 0);
    }, 0);
  };
  var saveOV = function () { touchSave(); try { localStorage.setItem(OV_KEY, JSON.stringify(OV)); } catch (e) {} updateOvBadge(); scheduleServerSave(); scheduleFileSave(); scheduleOnlineSave(); queueHistorySnapshot(); };
  var setOV = function (scope, id, patch) {
    OV[scope] = OV[scope] || {};
    OV[scope][id] = Object.assign({}, OV[scope][id] || {}, patch);
    saveOV();
  };
  var updateOvBadge = function () {
    var el = $('#ovBadge'); if (!el) return;
    var n = ovCount();
    el.hidden = !n;
    el.textContent = '本地修改 ' + n;
    el.title = '修改记录保存在本浏览器，可点击侧栏“导出修改”备份';
  };
  var toast = function (msg) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.hidden = true; }, 2200);
  };

  /* ---------------- 可编辑数据（新增/编辑/删除/回收站/排期） ---------------- */
  var APP_KEY = 'pm_app_v1';
  var APP = { poolAdded: [], poolPatches: {}, keyPatches: {}, startOverrides: {}, recycle: [], purged: [], purgedNames: [], unkeyed: [], wbsOverride: {}, mapPlan: {}, wbsNotDo: {}, wbsHidden: {}, wbsDeleted: [], outsourceMoves: {}, outsourceAdded: [], outsourcePatches: {}, outsourceDeleted: [], outOrder: {}, colorAdded: [], colorPatches: {}, colorDeleted: [], delayRecords: {}, wbsAutoDone: {} };
  try {
    var _app = JSON.parse(localStorage.getItem(APP_KEY) || '{}') || {};
    Object.keys(APP).forEach(function (k) { if (_app[k] != null) APP[k] = _app[k]; });
    delete APP.clearBuiltinKeys;
    delete APP.clearBuiltinWbs;
    delete APP.clearedKeyWbs;
  } catch (e) {}
  var hasLocalApp = false;
  try { hasLocalApp = !!localStorage.getItem(APP_KEY); } catch (e) { hasLocalApp = false; }
  payloads.forEach(function (p) {
    if (hasLocalApp || !p.app) return;
    var mergedApp = mergeAppData(APP, p.app, Number(p.ts || 0) > localTs);
    Object.keys(mergedApp).forEach(function (k) { APP[k] = mergedApp[k]; });
  });
  if (onlinePayload && onlinePayload.app) {
    var onlineApp = mergeAppData(APP, onlinePayload.app, Number(onlinePayload.ts || 0) >= localTs);
    Object.keys(onlineApp).forEach(function (k) { APP[k] = onlineApp[k]; });
  }
  function appSave() { touchSave(); try { localStorage.setItem(APP_KEY, JSON.stringify(APP)); } catch (e) {} scheduleServerSave(); scheduleFileSave(); scheduleOnlineSave(); queueHistorySnapshot(); }
  function revivePurgedName(name) {
    if (!name) return;
    APP.purgedNames = (APP.purgedNames || []).filter(function (n) { return n !== name; });
    APP.unkeyed = (APP.unkeyed || []).filter(function (n) { return n !== name; });
  }
  function dedupeAddedPool() {
    var seen = {}, out = [];
    (APP.poolAdded || []).slice().reverse().forEach(function (p) {
      if (!p || seen[p.name]) return;
      seen[p.name] = true;
      out.push(p);
    });
    APP.poolAdded = out.reverse();
  }
  function reviveAddedNames() {
    var added = {};
    (APP.poolAdded || []).forEach(function (p) { if (p && p.name) added[p.name] = true; });
    APP.purgedNames = (APP.purgedNames || []).filter(function (n) { return !added[n]; });
  }
  function cloneObj(o) { return JSON.parse(JSON.stringify(o)); }
  function uid(prefix) { return (prefix || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  var historyReady = false, histRestoring = false, histTimer = null;
  function undoSnapshot() {
    return { app: cloneObj(APP), ov: cloneObj(OV), ts: lastSaveTs };
  }
  function sameUndoData(snap) {
    try {
      return JSON.stringify(snap.app || {}) === JSON.stringify(APP) && JSON.stringify(snap.ov || {}) === JSON.stringify(OV);
    } catch (e) { return false; }
  }
  function initHistoryUndo() {
    if (!window.history || !history.replaceState) return;
    try {
      history.replaceState({ pmUndo: undoSnapshot() }, '', location.href);
      historyReady = true;
    } catch (e) { historyReady = false; }
  }
  function ensureHistorySnapshot() {
    if (!historyReady || histRestoring) return;
    try {
      if (!history.state || !history.state.pmUndo) history.replaceState({ pmUndo: undoSnapshot() }, '', location.href);
    } catch (e) {}
  }
  function queueHistorySnapshot() {
    if (!historyReady || histRestoring) return;
    if (histTimer) clearTimeout(histTimer);
    histTimer = setTimeout(function () {
      histTimer = null;
      if (!historyReady || histRestoring) return;
      try { history.pushState({ pmUndo: undoSnapshot() }, '', location.href); } catch (e) {}
    }, 0);
  }
  function restoreHistoryEntry() {
    window.addEventListener('popstate', function (ev) {
      if (!historyReady || histRestoring) return;
      var snap = ev.state && ev.state.pmUndo;
      if (!snap) return;
      if (sameUndoData(snap)) return;
      var msg = (snap.ts || 0) < lastSaveTs ? '已撤回上一步' : (snap.ts || 0) > lastSaveTs ? '已还原下一步' : '已恢复历史版本';
      histRestoring = true;
      try {
        localStorage.setItem(APP_KEY, JSON.stringify(snap.app || {}));
        localStorage.setItem(OV_KEY, JSON.stringify(snap.ov || {}));
        localStorage.setItem(TS_KEY, String(Date.now()));
        sessionStorage.setItem('pm_undo_msg', msg);
      } catch (e) { histRestoring = false; return; }
      location.reload();
    });
  }
  function showUndoToast() {
    try {
      var msg = sessionStorage.getItem('pm_undo_msg');
      if (!msg) return;
      sessionStorage.removeItem('pm_undo_msg');
      setTimeout(function () { toast(msg); }, 350);
    } catch (e) {}
  }

  var PROJECT_TYPES = ['新产品开发', '性能优化', '原料替代', '行业应用/大客户', '配件', '呆滞料处理'];
  function isShortType(t) { return t === '原料替代' || t === '性能优化'; }

  function applyCustomData() {
    dedupeAddedPool();
    reviveAddedNames();
    var recycleIds = {};
    (APP.recycle || []).forEach(function (r) { if (r && r.project) recycleIds[r.project.id] = true; });
    var purgedIds = {};
    (APP.purged || []).forEach(function (id) { purgedIds[id] = true; });
    var unkeyed = {};
    (APP.unkeyed || []).forEach(function (n) { unkeyed[n] = true; });
    var recycleNames = {};
    (APP.recycle || []).forEach(function (r) { if (r && r.project) recycleNames[r.project.name] = true; });
    var purgedNames = {};
    (APP.purgedNames || []).forEach(function (n) { purgedNames[n] = true; });

    (APP.poolAdded || []).forEach(function (p) {
      if (!D.pool.some(function (x) { return x.id === p.id; })) D.pool.push(cloneObj(p));
    });
    Object.keys(APP.poolPatches || {}).forEach(function (id) {
      var p = D.pool.filter(function (x) { return x.id === id; })[0];
      if (p) Object.assign(p, APP.poolPatches[id]);
    });
    var seenPoolNames = {};
    D.pool = D.pool.slice().reverse().filter(function (p) {
      if (!p || seenPoolNames[p.name]) return false;
      seenPoolNames[p.name] = true;
      return true;
    }).reverse();
    (APP.outsourceAdded || []).forEach(function (o) {
      if (o && !D.outsourcing.some(function (x) { return x.id === o.id; })) D.outsourcing.push(cloneObj(o));
    });
    Object.keys(APP.outsourcePatches || {}).forEach(function (id) {
      var o = D.outsourcing.filter(function (x) { return x.id === id; })[0];
      if (o && APP.outsourcePatches[id]) Object.assign(o, APP.outsourcePatches[id]);
    });
    Object.keys(APP.outsourceMoves || {}).forEach(function (id) {
      var o = D.outsourcing.filter(function (x) { return x.id === id; })[0];
      if (o) o.progress = APP.outsourceMoves[id];
    });
    var outDel = {};
    (APP.outsourceDeleted || []).forEach(function (id) { outDel[id] = true; });
    D.outsourcing = D.outsourcing.filter(function (o) { return !outDel[o.id]; });
    (APP.colorAdded || []).forEach(function (c) {
      if (c && !D.colors.some(function (x) { return x.id === c.id; })) D.colors.push(cloneObj(c));
    });
    Object.keys(APP.colorPatches || {}).forEach(function (id) {
      var c = D.colors.filter(function (x) { return x.id === id; })[0];
      if (c && APP.colorPatches[id]) Object.assign(c, APP.colorPatches[id]);
    });
    var colorGone = {};
    (APP.colorDeleted || []).forEach(function (id) { colorGone[id] = true; });
    (APP.recycle || []).forEach(function (r) { if (r && r.kind === 'color' && r.color) colorGone[r.color.id] = true; });
    D.colors = D.colors.filter(function (c) { return !colorGone[c.id]; });
    D.pool = D.pool.filter(function (p) { return !recycleIds[p.id] && !purgedIds[p.id]; });

    Object.keys(APP.keyPatches || {}).forEach(function (id) {
      var patch = APP.keyPatches[id];
      if (!patch) return;
      var k = D.keyProjects.filter(function (x) { return x.id === id; })[0];
      var byName = false;
      if (!k && id.indexOf('kp') === 0 && patch.name) {
        k = D.keyProjects.filter(function (x) { return x.name === patch.name; })[0];
        byName = !!k;
      }
      if (!k) return;
      if (byName) {
        var clean = cloneObj(patch); delete clean.id; delete clean.name;
        Object.assign(k, clean);
      } else if (patch.name === k.name || id.indexOf('kp') === 0) {
        Object.assign(k, patch);
      }
    });
    D.keyProjects = D.keyProjects.filter(function (k) {
      return !unkeyed[k.name] && !purgedIds[k.id] && !recycleIds[k.id] && !recycleNames[k.name] && !purgedNames[k.name];
    });
    var keyIds = {};
    D.keyProjects = D.keyProjects.filter(function (k) {
      if (keyIds[k.id]) return false;
      keyIds[k.id] = true;
      return true;
    });
    D.pool.forEach(function (p) {
      if (p.isKey && !unkeyed[p.name] && !D.keyProjects.some(function (k) { return k.name === p.name; })) {
        D.keyProjects.push(poolToKey(p));
      }
    });
    var seenKeyNames = {};
    D.keyProjects = D.keyProjects.slice().reverse().filter(function (k) {
      if (seenKeyNames[k.name]) return false;
      seenKeyNames[k.name] = true;
      return true;
    }).reverse();

    Object.keys(APP.mapPlan || {}).forEach(function (name) {
      D.pool.forEach(function (p) { if (p.name === name) p.plan = APP.mapPlan[name]; });
      D.keyProjects.forEach(function (k) { if (k.name === name) k.plan = APP.mapPlan[name]; });
    });
    Object.keys(APP.delayRecords || {}).forEach(function (name) {
      var recs = cloneObj(APP.delayRecords[name] || []);
      D.pool.forEach(function (p) { if (p.name === name) p.delayRecords = cloneObj(recs); });
      D.keyProjects.forEach(function (k) { if (k.name === name) k.delayRecords = cloneObj(recs); });
    });

    Object.keys(APP.wbsOverride || {}).forEach(function (name) {
      var phases = APP.wbsOverride[name];
      var w = D.wbs.filter(function (x) { return x.name === name; })[0];
      if (w) w.phases = cloneObj(phases);
      else D.wbs.push({ name: name, priority: '', phases: cloneObj(phases) });
    });
    D.wbs = D.wbs.filter(function (w) { return WBS_REMOVED.indexOf(w.name) < 0; });
    Object.keys(APP.wbsHidden || {}).forEach(function (name) {
      D.wbs = D.wbs.filter(function (w) { return w.name !== name; });
    });
    (APP.wbsDeleted || []).forEach(function (name) {
      D.wbs = D.wbs.filter(function (w) { return w.name !== name; });
    });
    migrateAllWbsLayouts();
    D.wbs.forEach(function (w) { syncWbsProjectCompletion(w.name, false); });
  }

  function poolToKey(p) {
    return {
      type: p.type, status: p.status, done: p.done, name: p.name, owner: p.owner,
      founded: p.founded, started: p.started, plan: p.plan, actual: p.actual,
      priority: p.priority, note: p.note, link: '', id: 'kp' + p.id.replace(/^p/, '')
    };
  }

  /* ---------- 工作日与 WBS 排期（与 project-dev-schedule 技能一致） ---------- */
  var HOLIDAYS = {}, MAKEUP_WORKDAYS = {};
  (function () {
    var ranges = [
      [2026,1,1,3],[2026,2,15,23],[2026,4,4,6],[2026,5,1,5],[2026,6,19,21],[2026,9,25,27],[2026,10,1,7],
      [2027,1,1,3],[2027,2,5,13],[2027,4,3,5],[2027,5,1,5],[2027,6,9,9],[2027,9,15,15],[2027,10,1,7]
    ];
    ranges.forEach(function (r) {
      var d = new Date(r[0], r[1] - 1, r[2]);
      var end = new Date(r[0], r[1] - 1, r[3]);
      while (d <= end) { HOLIDAYS[iso(d)] = true; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); }
    });
    ['2027-01-31','2027-02-14','2027-05-08','2027-09-26','2027-10-09'].forEach(function (d) { MAKEUP_WORKDAYS[d] = true; });
  })();
  function isWorkdayDate(d) {
    var k = iso(d);
    if (MAKEUP_WORKDAYS[k]) return true;
    return !HOLIDAYS[k] && d.getDay() !== 0 && d.getDay() !== 6;
  }
  function nextWd(d) { d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); while (!isWorkdayDate(d)) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); return d; }
  function prevWd(d) { d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1); while (!isWorkdayDate(d)) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1); return d; }
  function addWdBack(end, n) { var d = new Date(end.getFullYear(), end.getMonth(), end.getDate()), c = 1; while (c < n) { d = prevWd(d); c++; } return d; }
  function workdaysBetween(s, e) { var d = new Date(s.getFullYear(), s.getMonth(), s.getDate()), c = 0; while (d <= e) { if (isWorkdayDate(d)) c++; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); } return c; }
  function firstWd(y, m) { var d = new Date(y, m - 1, 1); while (!isWorkdayDate(d)) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); return d; }
  function lastWd(y, m) { var d = new Date(y, m, 0); while (!isWorkdayDate(d)) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1); return d; }
  function addMonthsDate(d, n) { var y = d.getFullYear(), m = d.getMonth() + n, last = new Date(y, m + 1, 0).getDate(); return new Date(y, m, Math.min(d.getDate(), last)); }
  function normalizeWorkdayRange(start, end) {
    var s = start ? parse(start) : null, e = end ? parse(end) : null;
    if (s && !isWorkdayDate(s)) s = nextWd(s);
    if (e && !isWorkdayDate(e)) e = prevWd(e);
    if (s && e && s > e) { var fixed = nextWd(e); s = fixed; e = fixed; }
    return { start: s ? iso(s) : start, end: e ? iso(e) : end };
  }
  function fitStageDurations(durs, cap, milestones) {
    var total = durs.reduce(function (a, b) { return a + b; }, 0);
    var guard = 0;
    while (total > cap && guard++ < 2000) {
      var big = -1;
      for (var i = 0; i < durs.length; i++) if (durs[i] > 1 && (big < 0 || durs[i] > durs[big])) big = i;
      if (big < 0) break;
      durs[big]--; total--;
    }
    guard = 0;
    while (total < cap && guard++ < 2000) {
      var small = -1;
      for (var j = 0; j < durs.length; j++) {
        if (milestones && milestones[j]) continue;
        if (small < 0 || durs[j] < durs[small]) small = j;
      }
      if (small < 0) {
        for (var k = 0; k < durs.length; k++) if (small < 0 || durs[k] < durs[small]) small = k;
      }
      if (small < 0) break;
      durs[small]++; total++;
    }
    return durs;
  }

  var WBS_TPL = {
    4: { budgets: [1, 1, 1, 1, 1], stages: [
      { name: '一、产品规划设计阶段', tasks: [['1.1','需求评估','产品部',15,'',false,'《产品需求调研分析报告》'],['1.2','TR1 需求评审','产品部',1,'1.1',true,'《产品机会卡》'],['1.3','产品规划设计方案','产品部',5,'1.2',false,'《产品概念建议书》'],['1.4','CDCP 产品概念决策评审','产品部',1,'1.3',true,'']] },
      { name: '二、产品计划阶段', tasks: [['2.1','原料路线与技术方案设计（预研）','3D产品开发部',13,'1.4',false,'-'],['2.2','TR2 设计方案评审','3D产品开发部',1,'2.1',true,'-'],['2.3','产品立项评估','产品部',5,'2.2',false,'《产品立项建议书》'],['2.4','制定项目计划','产品部',1,'2.3',false,'《项目开发计划书》'],['2.5','PDCP 产品立项决策评审','产品部',1,'2.4',true,'《产品立项决议书》'],['2.6','项目立项','3D产品开发部',1,'2.5',true,'']] },
      { name: '三、产品开发小试阶段', tasks: [['3.1','小试制样及内部分析检测','3D产品开发部',21,'2.6',false,'线条/样条测试报告'],['3.2','TR3 小试技术评审','发展部/3D产品开发部',1,'3.1',true,'《小试样品验收评审报告》']] },
      { name: '四、产品开发中试阶段', tasks: [['4.1','中试制样及内部分析检测','工艺部/3D产品开发部',21,'3.2',false,'-'],['4.2','TR4 中试技术评审','3D产品开发部',1,'4.1',true,'《产品中试报告》']] },
      { name: '五、产品开发试产阶段', tasks: [['5.1','首批量产生产及内部分析检测','工艺部/生产部/3D产品开发部',15,'4.2',false,'《小批量试产报告》'],['5.2','TR5 量产技术评审','3D产品开发部',1,'5.1',true,''],['5.3','产品验收/结题','3D产品开发部',5,'5.2',false,'《产品验收报告》'],['5.4','ADCP 产品中试转产评审','3D产品开发部',1,'5.3',true,'']] }
    ] },
    6: { budgets: [1, 1, 2, 2, 1], stages: [
      { name: '一、产品规划设计阶段', tasks: [['1.1','需求评估','产品部',15,'',false,'《产品需求调研分析报告》'],['1.2','TR1 需求评审','产品部',1,'1.1',true,'《产品机会卡》'],['1.3','产品规划设计方案','产品部',5,'1.2',false,'《产品概念建议书》'],['1.4','CDCP 产品概念决策评审','产品部',1,'1.3',true,'']] },
      { name: '二、产品计划阶段', tasks: [['2.1','原料路线与技术方案设计（预研）','3D产品开发部',13,'1.4',false,'-'],['2.2','TR2 设计方案评审','3D产品开发部',1,'2.1',true,'-'],['2.3','产品立项评估','产品部',5,'2.2',false,'《产品立项建议书》'],['2.4','制定项目计划','产品部',1,'2.3',false,'《项目开发计划书》'],['2.5','PDCP 产品立项决策评审','产品部',1,'2.4',true,'《产品立项决议书》'],['2.6','项目立项','3D产品开发部',1,'2.5',true,'']] },
      { name: '三、产品开发小试阶段', tasks: [['3.1','小试制样及内部分析检测','3D产品开发部',30,'2.6',false,'线条/样条测试报告'],['3.2','外发小试','产品部',13,'3.1',false,'小试外发测试报告'],['3.3','TR3 小试技术评审','发展部/3D产品开发部',1,'3.2',true,'《小试样品验收评审报告》']] },
      { name: '四、产品开发中试阶段', tasks: [['4.1','中试制样及内部分析检测','工艺部/3D产品开发部',43,'3.3',false,'-'],['4.2','TR4 中试技术评审','3D产品开发部',1,'4.1',true,'《产品中试报告》']] },
      { name: '五、产品开发试产阶段', tasks: [['5.1','首批量产生产及内部分析检测','工艺部/生产部/3D产品开发部',15,'4.2',false,'《小批量试产报告》'],['5.2','TR5 量产技术评审','3D产品开发部',1,'5.1',true,''],['5.3','产品验收/结题','3D产品开发部',5,'5.2',false,'《产品验收报告》'],['5.4','ADCP 产品中试转产评审','3D产品开发部',1,'5.3',true,'']] }
    ] }
  };

  function buildWbsProject(name, months, planDate) {
    var tpl = WBS_TPL[months] || WBS_TPL[4];
    var planEnd = planDate ? parse(planDate) : null;
    if (!planEnd) return null;
    if (!isWorkdayDate(planEnd)) planEnd = prevWd(planEnd);
    var totalMonths = tpl.budgets.reduce(function (a, b) { return a + b; }, 0);
    var cdcpMonth = addMonthsDate(planEnd, -(totalMonths - 1));
    var cursor = { y: cdcpMonth.getFullYear(), m: cdcpMonth.getMonth() + 1 };
    var phases = [];
    tpl.stages.forEach(function (st, si) {
      var n = tpl.budgets[si];
      var sy = cursor.y, sm = cursor.m, ey = sy, em = sm + n - 1;
      while (em > 12) { em -= 12; ey++; }
      var bstart = firstWd(sy, sm), bend = lastWd(ey, em);
      if (si === tpl.stages.length - 1) bend = planEnd;
      var cap = workdaysBetween(bstart, bend);
      var orig = st.tasks.map(function (x) { return x[3]; });
      var durs = fitStageDurations(orig.slice(), cap, st.tasks.map(function (x) { return !!x[5]; }));
      var tasks = [];
      var end = bend;
      for (var k = st.tasks.length - 1; k >= 0; k--) {
        var def = st.tasks[k], dur = durs[k];
        var s = addWdBack(end, dur);
        tasks.unshift({
          seq: def[0], name: def[1], status: '正常', done: '未完成', dept: def[2], days: dur,
          prev: def[4], month: s.getFullYear() + '年' + (s.getMonth() + 1) + '月',
          start: iso(s), end: iso(end), actual: null, milestone: def[5], output: def[6] === '-' ? '' : def[6],
          note: dur !== orig[k] ? '工时压缩 ' + orig[k] + '→' + dur : '',
          taskKey: name + '|' + def[0]
        });
        end = prevWd(s);
      }
      phases.push({ name: st.name, tasks: tasks });
      cursor = { y: ey, m: em + 1 };
      if (cursor.m > 12) { cursor.m -= 12; cursor.y++; }
    });
    return { name: name, priority: '', phases: phases };
  }

  function wbsStageBudgets(w) {
    var three = w.phases.length === 3;
    var six = w.phases.some(function (ph) {
      return ph.tasks.some(function (t) { return String(t.name).indexOf('外发小试') >= 0; });
    });
    return w.phases.map(function (ph) {
      var n = ph.name || '';
      if (three) return 1;
      if (n.indexOf('产品计划') >= 0) return 1;
      if (n.indexOf('小试') >= 0 || n.indexOf('中试') >= 0) return six ? 2 : 1;
      return 1;
    });
  }

  function findWbsExactOrAlias(name) {
    if (!name) return null;
    var w = findWbs(name);
    if (w) return w;
    if (WBS_ALIAS[name]) return findWbs(WBS_ALIAS[name]);
    return null;
  }
  function wbsIsCustom(w) {
    return !!(w && w.phases && w.phases.some(function (ph) {
      return ph._custom || ph.start || ph.end || ph.notDo != null;
    }));
  }
  function reflowWbsStageSchedule(w) {
    if (!w || !w.phases || !w.phases.length) return;
    if (wbsIsCustom(w)) return;
    var meta = wbsProjectMeta(w.name);
    var plan = meta && meta.plan;
    if (!plan) {
      var ends = w.phases.reduce(function (a, ph) {
        ph.tasks.forEach(function (t) { if (t.end) a.push(t.end); });
        return a;
      }, []).sort();
      plan = ends.length ? ends[ends.length - 1] : null;
    }
    var planEnd = plan ? parse(plan) : null;
    if (!planEnd) return;
    if (!isWorkdayDate(planEnd)) planEnd = prevWd(planEnd);
    var budgets = wbsStageBudgets(w);
    var totalMonths = budgets.reduce(function (a, b) { return a + b; }, 0);
    var startMonth = addMonthsDate(planEnd, -(totalMonths - 1));
    var cursor = { y: startMonth.getFullYear(), m: startMonth.getMonth() + 1 };
    w.phases.forEach(function (ph, pi) {
      var n = budgets[pi];
      var sy = cursor.y, sm = cursor.m, ey = sy, em = sm + n - 1;
      while (em > 12) { em -= 12; ey++; }
      var bstart = firstWd(sy, sm), bend = lastWd(ey, em);
      if (pi === w.phases.length - 1) bend = planEnd;
      var cap = Math.max(1, workdaysBetween(bstart, bend));
      var tasks = ph.tasks;
      var durs = tasks.map(function (t) {
        var e = taskEff(t);
        return Math.max(1, +(e.days || 1));
      });
      var fitted = fitStageDurations(durs.slice(), cap, tasks.map(function (t) { return !!t.milestone; }));
      var end = bend;
      for (var k = tasks.length - 1; k >= 0; k--) {
        var t = tasks[k], dur = fitted[k];
        var s = addWdBack(end, dur);
        t.start = iso(s);
        t.end = iso(end);
        t.days = dur;
        t.month = s.getFullYear() + '年' + (s.getMonth() + 1) + '月';
        var o = (OV.wbs || {})[t.taskKey];
        if (o && (Object.prototype.hasOwnProperty.call(o, 'start') || Object.prototype.hasOwnProperty.call(o, 'end'))) {
          o.start = t.start;
          o.end = t.end;
        }
        end = prevWd(s);
      }
      cursor = { y: ey, m: em + 1 };
      if (cursor.m > 12) { cursor.m -= 12; cursor.y++; }
    });
  }

  function findWbs(name) { return D.wbs.filter(function (w) { return w.name === name; })[0] || null; }
  function findWbsAny(name) { return findWbs(name) || (name ? wbsFor(name) : null); }
  function hideWbs(name) {
    var w = findWbsAny(name);
    if (!w) return;
    APP.wbsHidden[name] = cloneObj(w.phases);
    delete APP.wbsOverride[name];
    D.wbs = D.wbs.filter(function (x) { return x.name !== w.name; });
    delete WBS_BY_NORM[normalize(w.name)];
    appSave();
  }
  function restoreWbs(name) {
    var phases = APP.wbsHidden[name];
    if (!phases) return false;
    phases = cloneObj(phases);
    migrateWbsPhases(phases, name);
    if (!findWbs(name)) D.wbs.push({ name: name, priority: '', phases: cloneObj(phases) });
    APP.wbsOverride[name] = cloneObj(phases);
    WBS_BY_NORM[normalize(name)] = findWbs(name);
    delete APP.wbsHidden[name];
    appSave();
    return true;
  }
  function toggleNotDo(taskKey) {
    var w = D.wbs.filter(function (x) { return flattenWbs(x).some(function (t) { return t.taskKey === taskKey; }); })[0] ||
      D.wbs.filter(function (x) { return x.name === state.wbs.proj; })[0];
    if (!w) return;
    var phase = w.phases.filter(function (ph) { return ph.tasks.some(function (t) { return t.taskKey === taskKey; }); })[0];
    if (!phase) return;
    var target = phase.tasks.filter(function (t) { return t.taskKey === taskKey; })[0];
    var eff = taskEff(target);
    var ends = phase.tasks.map(taskEff).map(function (t) { return t.end; }).filter(Boolean).sort();
    var phaseEnd = ends.length ? ends[ends.length - 1] : null;

    if (!eff.notDo) {
      var orig = {};
      phase.tasks.forEach(function (t) { orig[t.taskKey] = taskEff(t).days; });
      var active = phase.tasks.filter(function (t) { return t.taskKey !== taskKey && !taskEff(t).notDo; });
      var poolDays = +(eff.days || 0);
      if (active.length && poolDays > 0) {
        var base = Math.floor(poolDays / active.length), rem = poolDays % active.length;
        active.forEach(function (t, i) {
          var nd = (taskEff(t).days || 0) + base + (i < rem ? 1 : 0);
          setOV('wbs', t.taskKey, { days: nd });
        });
      }
      setOV('wbs', taskKey, { notDo: true, done: '未完成' });
      APP.wbsNotDo[taskKey] = { origDays: orig };
    } else {
      var entry = APP.wbsNotDo[taskKey];
      if (entry) {
        phase.tasks.forEach(function (t) {
          if (entry.origDays[t.taskKey] != null) setOV('wbs', t.taskKey, { days: entry.origDays[t.taskKey] });
        });
      }
      setOV('wbs', taskKey, { notDo: false });
      delete APP.wbsNotDo[taskKey];
    }

    if (phaseEnd) {
      var end = parse(phaseEnd);
      for (var i = phase.tasks.length - 1; i >= 0; i--) {
        var t = phase.tasks[i], e = taskEff(t);
        if (e.notDo) continue;
        var dur = Math.max(1, +(e.days || 1));
        var s = addWdBack(end, dur);
        setOV('wbs', t.taskKey, { start: iso(s), end: iso(end) });
        end = prevWd(s);
      }
    }
    appSave();
    var y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  function shiftWbsMonths(name, delta) {
    if (!delta) return;
    var w = findWbsAny(name);
    if (!w) return;
    w.phases.forEach(function (ph) {
      if (ph.start) ph.start = iso(addMonthsDate(parse(ph.start), delta));
      if (ph.end) ph.end = iso(addMonthsDate(parse(ph.end), delta));
      ph.tasks.forEach(function (t) {
        if (t.start) t.start = iso(addMonthsDate(parse(t.start), delta));
        if (t.end) t.end = iso(addMonthsDate(parse(t.end), delta));
        if (t.start) t.month = parse(t.start).getFullYear() + '年' + (parse(t.start).getMonth() + 1) + '月';
      });
    });
    APP.wbsOverride[w.name] = cloneObj(w.phases);
    appSave();
  }

  function upsertWbs(name, months, planDate) {
    var w = buildWbsProject(name, months, planDate);
    if (!w) return null;
    APP.wbsDeleted = (APP.wbsDeleted || []).filter(function (n) { return n !== name; });
    var old = findWbs(name);
    var oldByKey = {}, oldBySeq = {};
    if (old) old.phases.forEach(function (ph) {
      ph.tasks.forEach(function (t) {
        oldByKey[t.taskKey] = t;
        if (!oldBySeq[t.seq]) oldBySeq[t.seq] = t;
      });
    });
    w.phases.forEach(function (ph) {
      ph.tasks.forEach(function (t) {
        var src = oldByKey[t.taskKey] || oldBySeq[t.seq];
        if (!src || (src.name && t.name && src.name !== t.name)) return;
        ['done', 'actual', 'status', 'notDo'].forEach(function (f) {
          if (Object.prototype.hasOwnProperty.call(src, f)) t[f] = src[f];
        });
      });
    });
    if (OV.wbs) {
      var changed = false, progress = {}, newKeys = {};
      w.phases.forEach(function (ph) { ph.tasks.forEach(function (t) { newKeys[t.taskKey] = true; }); });
      Object.keys(OV.wbs).forEach(function (k) {
        if (k.indexOf(name + '|') !== 0) return;
        changed = true;
        var o = OV.wbs[k] || {}, keep = {};
        if (newKeys[k]) {
          ['done', 'actual', 'notDo'].forEach(function (f) {
            if (Object.prototype.hasOwnProperty.call(o, f)) keep[f] = o[f];
          });
          if (Object.keys(keep).length) progress[k] = keep;
        }
        delete OV.wbs[k];
      });
      Object.keys(progress).forEach(function (k) { OV.wbs[k] = progress[k]; });
      if (changed) saveOV();
    }
    if (old) { old.phases = w.phases; }
    else D.wbs.push(w);
    APP.wbsOverride[name] = cloneObj(w.phases);
    WBS_BY_NORM[normalize(name)] = old || w;
    appSave();
    return w;
  }

  function applyWbsPhases(name, phases, months) {
    if (!name || !phases || !phases.length) return null;
    var existing = findWbsExactOrAlias(name);
    var target = existing ? existing.name : name;
    var copy = cloneObj(phases);
    copy.forEach(function (ph) {
      wbsDerivePhaseRange(ph);
      ph._custom = true;
      ph.tasks.forEach(function (t) { t.taskKey = target + '|' + t.seq; });
    });
    APP.wbsDeleted = (APP.wbsDeleted || []).filter(function (n) { return n !== target && n !== name; });
    delete APP.wbsHidden[target];
    delete APP.wbsHidden[name];
    if (OV.wbs) {
      Object.keys(OV.wbs).forEach(function (k) {
        if (k.indexOf(target + '|') !== 0) return;
        var o = OV.wbs[k] || {}, keep = {};
        ['done', 'actual'].forEach(function (f) { if (Object.prototype.hasOwnProperty.call(o, f)) keep[f] = o[f]; });
        if (Object.keys(keep).length) OV.wbs[k] = keep; else delete OV.wbs[k];
      });
      saveOV();
    }
    var old = findWbs(target);
    if (old) old.phases = copy;
    else D.wbs.push({ name: target, priority: '', phases: copy });
    APP.wbsOverride[target] = cloneObj(copy);
    WBS_BY_NORM[normalize(target)] = old || findWbs(target);
    appSave();
    return copy;
  }

  function setProjectDelayRecords(name, recs) {
    if (!name) return;
    var list = cloneObj(recs || []);
    APP.delayRecords = APP.delayRecords || {};
    APP.delayRecords[name] = cloneObj(list);
    D.pool.forEach(function (p) { if (p.name === name) p.delayRecords = cloneObj(list); });
    D.keyProjects.forEach(function (k) { if (k.name === name) k.delayRecords = cloneObj(list); });
  }

  function monthDelta(a, b) {
    if (!a || !b) return 0;
    var da = parse(a), db = parse(b);
    return (db.getFullYear() - da.getFullYear()) * 12 + (db.getMonth() - da.getMonth());
  }

  /* ---------------- 数据派生 ---------------- */
  function normalize(s) {
    return String(s || '').replace(/[（(].*?[)）]/g, '').replace(/[\s\-_/、，,。·.]+/g, '').toLowerCase();
  }

  var WBS_ALIAS = {
    'PC阻燃（无卤阻燃）': 'PC阻燃',
    'PLA-Metal性能优化（金/铜）': 'PLA金属免喷涂性能优化',
    'PETG哑光白点优化': 'PETG哑光白点析出优化',
    'PA6玻纤': 'PA6-GF',
    'TPU-85A': 'TPU85A/90A',
    'TPU-90A': 'TPU85A/90A',
    'TPU-75A（2.85mm)': 'TPU75A(2.85mm)',
    'PLA-哑光、PLA-Basic、PLA+国产化2026年3代': 'PLA-哑光、PLA-Basic、PLA+、PLA-ST国产化3代项目'
  };
  applyCustomData();

  var WBS_BY_NORM = {};
  D.wbs.forEach(function (w) { WBS_BY_NORM[normalize(w.name)] = w; });
  D.wbs.forEach(reflowWbsStageSchedule);
  var D_ALL = {
    pool: D.pool.slice(), keyProjects: D.keyProjects.slice(), wbs: D.wbs.slice(),
    colors: D.colors.slice(), outsourcing: D.outsourcing.slice(),
    months: (D.meta.months || []).slice()
  };
  function yearMonths(year) {
    var y = String(year), out = [];
    for (var m = 1; m <= 12; m++) out.push({ label: y + '.' + pad(m), key: y + '-' + pad(m), year: +y, short: m + '月' });
    return out;
  }

  function yearNum(v) { return v && /^\d{4}/.test(String(v)) ? +String(v).slice(0, 4) : null; }
  function yearDatesMatch(dates, done, actual) {
    var years = (dates || []).map(yearNum).filter(function (n) { return n != null; });
    if (!years.length) return false;
    var min = Math.min.apply(null, years), max = Math.max.apply(null, years);
    var end = done ? (yearNum(actual) || max) : null;
    var y = +state.year;
    if (years.indexOf(y) >= 0) return true;
    if (end != null) return y >= min && y <= end;
    return y >= min;
  }
  function allWbsByName(name) {
    if (!name) return null;
    if (WBS_ALIAS[name]) {
      var alias = WBS_ALIAS[name];
      var hit = D_ALL.wbs.filter(function (w) { return w.name === alias; })[0];
      if (hit) return hit;
    }
    var n = normalize(name);
    return D_ALL.wbs.filter(function (w) { return normalize(w.name) === n; })[0] || null;
  }
  function allWbsDates(w) {
    var out = [];
    if (!w) return out;
    w.phases.forEach(function (ph) {
      ph.tasks.forEach(function (t) {
        var e = taskEff(t);
        if (e.start) out.push(e.start);
        if (e.end) out.push(e.end);
        if (e.actual) out.push(e.actual);
      });
    });
    return out;
  }
  function projectAllDates(p) {
    var out = [];
    ['founded', 'started', 'plan', 'actual', 'smallReview', 'pilotReview'].forEach(function (k) { if (p[k]) out.push(p[k]); });
    delayRecordsOf(p).forEach(function (r) { if (r && r.plan) out.push(r.plan); });
    return out.concat(allWbsDates(allWbsByName(p.name)));
  }
  function projectMatchesYear(p) {
    if (!state.year) return true;
    if (!p.plan) return true;
    var y = +state.year;
    if (yearNum(p.plan) === y) return true;
    return delayRecordsOf(p).some(function (r) { return r && r.plan && yearNum(r.plan) === y; });
  }
  function wbsMatchesYear(w) {
    if (!state.year) return true;
    var y = String(state.year);
    var taskEffs = flattenWbs(w).map(taskEff);
    var hasTaskInYear = taskEffs.some(function (t) {
      if (t.notDo) return false;
      return [t.start, t.end, t.actual].some(function (d) { return d && d.slice(0, 4) === y; });
    });
    if (hasTaskInYear) return true;
    var meta = D_ALL.keyProjects.concat(D_ALL.pool).filter(function (x) { return x.name === w.name; })[0];
    if (meta) return projectMatchesYear(meta);
    var tasks = taskEffs;
    var dates = [];
    tasks.forEach(function (t) { if (t.start) dates.push(t.start); if (t.end) dates.push(t.end); if (t.actual) dates.push(t.actual); });
    var active = tasks.filter(function (t) { return !t.notDo; });
    var done = active.length > 0 && active.every(function (t) { return t.done === '已完成'; });
    var actual = active.map(function (t) { return t.actual; }).filter(Boolean).sort().pop() || null;
    return yearDatesMatch(dates, done, actual);
  }
  function recordMatchesYear(rec, fields, done, actual) {
    if (!state.year) return true;
    var dates = [];
    fields.forEach(function (k) { if (rec[k]) dates.push(rec[k]); });
    return yearDatesMatch(dates, done, actual);
  }
  function mergeRecords(all, cur, keyFn) {
    var map = {};
    all.forEach(function (x) { map[keyFn(x)] = x; });
    cur.forEach(function (x) { map[keyFn(x)] = x; });
    return Object.keys(map).map(function (k) { return map[k]; });
  }
  function syncYearData() {
    if (!D_ALL) return;
    D_ALL.pool = mergeRecords(D_ALL.pool, D.pool, function (x) { return x.id; });
    D_ALL.keyProjects = mergeRecords(D_ALL.keyProjects, D.keyProjects, function (x) { return x.id; });
    D_ALL.wbs = mergeRecords(D_ALL.wbs, D.wbs, function (x) { return x.name; });
    D_ALL.colors = mergeRecords(D_ALL.colors, D.colors, function (x) { return x.id; });
    D_ALL.outsourcing = mergeRecords(D_ALL.outsourcing, D.outsourcing, function (x) { return x.id; });

    var recycleIds = {}, recycleNames = {}, purgedIds = {}, purgedNames = {}, keyGone = {};
    var colorGone = {}, outGone = {}, wbsGone = {}, wbsHidden = {};
    (APP.recycle || []).forEach(function (r) {
      if (!r) return;
      if (r.project) { recycleIds[r.project.id] = true; recycleNames[r.project.name] = true; if (r.key) keyGone[r.key.id] = true; }
      if (r.kind === 'color' && r.color) colorGone[r.color.id] = true;
    });
    (APP.purged || []).forEach(function (id) { purgedIds[id] = true; });
    (APP.purgedNames || []).forEach(function (n) { purgedNames[n] = true; });
    (APP.unkeyed || []).forEach(function (n) { keyGone[n] = true; });
    (APP.colorDeleted || []).forEach(function (id) { colorGone[id] = true; });
    (APP.outsourceDeleted || []).forEach(function (id) { outGone[id] = true; });
    (APP.wbsDeleted || []).forEach(function (n) { wbsGone[n] = true; });
    Object.keys(APP.wbsHidden || {}).forEach(function (n) { wbsHidden[n] = true; });

    D_ALL.pool = D_ALL.pool.filter(function (p) { return !recycleIds[p.id] && !purgedIds[p.id] && !purgedNames[p.name]; });
    D_ALL.keyProjects = D_ALL.keyProjects.filter(function (k) {
      return !recycleIds[k.id] && !purgedIds[k.id] && !purgedNames[k.name] && !keyGone[k.name] && !keyGone[k.id];
    });
    D_ALL.colors = D_ALL.colors.filter(function (c) { return !colorGone[c.id]; });
    D_ALL.outsourcing = D_ALL.outsourcing.filter(function (o) { return !outGone[o.id]; });
    D_ALL.wbs = D_ALL.wbs.filter(function (w) { return !wbsGone[w.name] && !wbsHidden[w.name]; });

    if (!state.year) {
      D.pool = D_ALL.pool;
      D.keyProjects = D_ALL.keyProjects;
      D.wbs = D_ALL.wbs;
      D.colors = D_ALL.colors;
      D.outsourcing = D_ALL.outsourcing;
      D.meta.months = D_ALL.months;
      return;
    }
    var y = String(state.year);
    D.meta.months = yearMonths(y);
    D.pool = D_ALL.pool.filter(projectMatchesYear);
    D.keyProjects = D_ALL.keyProjects.filter(projectMatchesYear);
    D.wbs = D_ALL.wbs.filter(wbsMatchesYear);
    D.colors = D_ALL.colors.filter(function (c) { return recordMatchesYear(c, ['request', 'due', 'finish'], c.done === '已完成', c.finish); });
    D.outsourcing = D_ALL.outsourcing.filter(function (o) {
      var done = !!(o.adopted || o.progress === '完成引进' || o.progress === '不引进');
      var actual = [o.adoptDate, o.actualDate, o.confirm2Date, o.sample2Date, o.confirm1Date, o.sample1Date].filter(Boolean).sort().pop() || null;
      return recordMatchesYear(o, ['sample1Date', 'confirm1Date', 'sample2Date', 'confirm2Date', 'adoptDate', 'actualDate', 'planAdopt'], done, actual);
    });
    if (state.overview) {
      var cal = state.overview.calMonth || '';
      if (cal.slice(0, 4) !== y) state.overview.calMonth = y + '-' + (currentMonthKey().slice(5) || '01');
      if (state.overview.typeMonth && state.overview.typeMonth.slice(0, 4) !== y) state.overview.typeMonth = '';
      if (state.overview.wbsMonth && state.overview.wbsMonth.slice(0, 4) !== y) state.overview.wbsMonth = '';
    }
    if (state.wbs && state.wbs.month && state.wbs.month.slice(0, 4) !== y) state.wbs.month = '';
    if (state.map && state.map.month) {
      state.map.month = msList(state.map.month).filter(function (m) {
        return D.meta.months.some(function (x) { return x.key === m; });
      });
    }
  }
  function yearFilterYears() {
    var ys = {};
    var add = function (v) { var y = yearNum(v); if (y) ys[y] = true; };
    D_ALL.pool.forEach(function (p) { projectAllDates(p).forEach(add); });
    D_ALL.keyProjects.forEach(function (p) { projectAllDates(p).forEach(add); });
    D_ALL.colors.forEach(function (c) { ['request', 'due', 'finish'].forEach(function (k) { add(c[k]); }); });
    D_ALL.outsourcing.forEach(function (o) { ['sample1Date', 'confirm1Date', 'sample2Date', 'confirm2Date', 'adoptDate', 'actualDate', 'planAdopt'].forEach(function (k) { add(o[k]); }); });
    (D_ALL.months || []).forEach(function (m) { add(m.key); });
    return Object.keys(ys).sort();
  }
  function refreshYearFilter() {
    var sel = $('#yearFilter');
    if (!sel) return;
    var years = yearFilterYears();
    var compact = !!($('#sidebar') && $('#sidebar').classList.contains('collapsed'));
    var html = '<option value="">' + (compact ? 'Y' : '全部') + '</option>' + years.map(function (y) { return '<option value="' + y + '">' + y + (compact ? '' : ' 年') + '</option>'; }).join('');
    if (sel.innerHTML !== html) sel.innerHTML = html;
    sel.value = state.year || '';
    sel.classList.toggle('is-all', !sel.value);
  }

  function wbsFor(name) {
    if (!name) return null;
    if (WBS_ALIAS[name]) {
      var alias = WBS_ALIAS[name];
      var hit = D.wbs.filter(function (w) { return w.name === alias; })[0];
      if (hit) return hit;
    }
    var n = normalize(name);
    if (WBS_BY_NORM[n]) return WBS_BY_NORM[n];
    var contain = D.wbs.filter(function (w) {
      var wn = normalize(w.name);
      return wn && (wn.indexOf(n) >= 0 || n.indexOf(wn) >= 0) && Math.min(wn.length, n.length) >= 4;
    });
    return contain[0] || null;
  }

  function flattenWbs(proj) {
    var out = [];
    proj.phases.forEach(function (ph) {
      ph.tasks.forEach(function (t) { out.push(Object.assign({}, t, { phase: ph.name, project: proj.name })); });
    });
    return out;
  }
  function taskEff(t) {
    var o = (OV.wbs || {})[t.taskKey] || {};
    var notDo = Object.prototype.hasOwnProperty.call(o, 'notDo') ? !!o.notDo : !!t.notDo;
    var done = notDo ? '未完成' : (o.done || t.done);
    var actual = Object.prototype.hasOwnProperty.call(o, 'actual') ? o.actual : t.actual;
    var range = normalizeWorkdayRange(o.start || t.start, o.end || t.end);
    var start = range.start, end = range.end;
    return Object.assign({}, t, {
      done: done, actual: actual, status: o.status || t.status,
      days: o.days != null ? o.days : t.days,
      start: start, end: end, notDo: notDo,
      late: !notDo && done !== '已完成' && end && end < TODAY
    });
  }
  function phaseAllNotDo(ph) {
    if (!ph) return false;
    if (ph.notDo) return true;
    var tasks = (ph.tasks || []).map(taskEff);
    return tasks.length > 0 && tasks.every(function (t) { return t.notDo; });
  }
  function addWdForward(d, n) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()), c = 0;
    while (c < n) { x = nextWd(x); c++; }
    return x;
  }
  function buildDelayViews(tasks, recs) {
    var map = {};
    if (!recs || !recs.length) return map;
    recs.forEach(function (rec) {
      if (!rec.plan || !rec.node) return;
      var idx = -1;
      for (var i = 0; i < tasks.length; i++) {
        if (String(tasks[i].seq) === String(rec.node) || tasks[i].name === rec.nodeName) { idx = i; break; }
      }
      if (idx < 0) return;
      var subset = tasks.slice(idx);
      var prev = null;
      for (var pi = idx - 1; pi >= 0; pi--) {
        if (!tasks[pi].notDo) { prev = tasks[pi]; break; }
      }
      var anchor = (prev && (prev.actual || prev.end)) || tasks[idx].actual || tasks[idx].start || TODAY;
      var anchorDate = parse(anchor);
      var cursorStart = nextWd(anchorDate);
      var planDate = parse(rec.plan);
      if (!isWorkdayDate(planDate)) planDate = prevWd(planDate);
      var origDays = subset.map(function (t) { return Math.max(1, +(t.days || 1)); });
      var totalOrig = origDays.reduce(function (a, b) { return a + b; }, 0);
      var totalWork = workdaysBetween(cursorStart, planDate);
      if (totalWork < 1) totalWork = totalOrig;
      var newDays = origDays.slice();
      if (totalWork > totalOrig) {
        var extra = totalWork - totalOrig;
        var longest = 0;
        for (var j = 1; j < newDays.length; j++) if (newDays[j] > newDays[longest]) longest = j;
        newDays[longest] += extra;
      } else if (totalWork < totalOrig) {
        var deficit = totalOrig - totalWork;
        var order = newDays.map(function (d, i) { return i; }).sort(function (a, b) { return newDays[b] - newDays[a]; });
        while (deficit > 0) {
          var changed = false;
          for (var oi = 0; oi < order.length && deficit > 0; oi++) {
            var di = order[oi];
            if (newDays[di] > 1) { newDays[di]--; deficit--; changed = true; }
          }
          if (!changed) break;
        }
      }
      var cursor = cursorStart;
      subset.forEach(function (t, i) {
        var days = Math.max(1, newDays[i]);
        var endDate = addWdForward(cursor, days - 1);
        if (!map[t.taskKey]) map[t.taskKey] = [];
        map[t.taskKey].push({ seq: rec.seq, type: changeTypeOfRec(rec), start: iso(cursor), end: iso(endDate), days: days });
        cursor = nextWd(endDate);
      });
      var lastTask = subset[subset.length - 1];
      var lastViews = lastTask ? map[lastTask.taskKey] : null;
      var lastView = (lastViews && lastViews.length) ? lastViews[lastViews.length - 1] : null;
      if (lastView && planDate >= parse(lastView.start)) {
        lastView.end = iso(planDate);
        lastView.days = Math.max(1, workdaysBetween(parse(lastView.start), planDate));
      }
    });
    Object.keys(map).forEach(function (k) { map[k].sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); }); });
    tasks.forEach(function (t) {
      var views = map[t.taskKey];
      if (!views || !views.length) return;
      if (t._delayEdits) {
        views.forEach(function (v) {
          var ed = t._delayEdits[String(v.seq)];
          if (ed && ed.start && ed.end && parse(ed.start) <= parse(ed.end)) {
            v.start = ed.start; v.end = ed.end; v.days = Math.max(1, workdaysBetween(parse(ed.start), parse(ed.end)));
          }
        });
      }
    });
    return map;
  }
  function delayedTaskMap(projName) {
    var w = findWbs(projName);
    if (!w && state.year) w = allWbsByName(projName);
    if (!w) return {};
    var recs = (APP.delayRecords || {})[projName] || [];
    if (!recs.length) return {};
    return buildDelayViews(flattenWbs(w).map(taskEff), recs);
  }
  function enrichTaskStatus(t, views, meta) {
    var c = Object.assign({}, t);
    c._statusEnd = t.end;
    c._statusStart = t.start;
    c._statusLate = t.late;
    c._views = views || [];
    if (meta && hasTimeChangeOnly(meta)) {
      var tv = null;
      (views || []).forEach(function (v) {
        if (changeTypeOfRec(v) === '时间变更' && v.end && (!tv || (+v.seq || 0) >= (+tv.seq || 0))) tv = v;
      });
      if (tv) {
        c._statusEnd = tv.end;
        c._statusStart = tv.start || t.start;
        c._statusLate = !t.notDo && t.done !== '已完成' && tv.end < TODAY;
      }
    }
    return c;
  }
  function taskLate(t) {
    if (!t) return false;
    return t._statusLate != null ? !!t._statusLate : !!t.late;
  }
  function taskRisk(t) {
    if (!t || t.done === '已完成' || t.notDo) return false;
    var end = t._statusEnd || t.end;
    if (!end) return false;
    var d = diffDays(TODAY, end);
    return d != null && d >= 0 && d <= 7;
  }
  function taskStatus(t) {
    if (t.notDo) return { cls: 'gray', text: '不开展' };
    if (taskLate(t)) return { cls: 'rust', text: '延期' };
    if (taskRisk(t)) return { cls: 'amber', text: '延期风险' };
    return { cls: 'teal', text: '正常' };
  }
  function statusSelectHtml(t, attr) {
    var stVal = t.notDo ? 'notdo' : taskLate(t) ? 'delay' : taskRisk(t) ? 'risk' : 'normal';
    var opts = [['normal', '正常'], ['notdo', '不开展'], ['delay', '延期'], ['risk', '延期风险']].map(function (o) {
      var dis = o[0] === 'delay' || o[0] === 'risk';
      return '<option value="' + o[0] + '"' + (dis ? ' disabled' : '') + (stVal === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');
    return '<select class="status-select" ' + (attr || 'data-wbsstatus') + '="' + esc(t.taskKey) + '">' + opts + '</select>';
  }

  var CN_NUM = '一二三四五六七八九';
  function cnNum(s) {
    if (s === '十') return 10;
    var m = s.match(/^十([一二三四五六七八九])$/);
    if (m) return 10 + CN_NUM.indexOf(m[1]) + 1;
    m = s.match(/^([一二三四五六七八九])十([一二三四五六七八九])?$/);
    if (m) return (CN_NUM.indexOf(m[1]) + 1) * 10 + (m[2] ? CN_NUM.indexOf(m[2]) + 1 : 0);
    return CN_NUM.indexOf(s) + 1;
  }
  function phaseRank(name) {
    var m = String(name || '').match(/^\s*([一二三四五六七八九十]+)\s*[、.．]/);
    return m ? cnNum(m[1]) : 999;
  }
  function isSixthPhaseName(name) {
    var n = String(name || '');
    return /^\s*六\s*[、.．]/.test(n) || n.indexOf('产品开发结题阶段') >= 0 || n.indexOf('产品开发/结题阶段') >= 0;
  }
  function phaseNumFromName(name) {
    var m = String(name || '').match(/^\s*([一二三四五六七八九十]+)\s*[、.．]/);
    if (!m) return null;
    var map = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
    var t = m[1];
    if (t === '十') return 10;
    if (t.length === 1) return map[t] || null;
    if (t.length === 2 && t.charAt(0) === '十') { var d = map[t.charAt(1)]; return d ? 10 + d : null; }
    if (t.length === 2 && t.charAt(1) === '十') { var a = map[t.charAt(0)]; return a ? a * 10 : null; }
    return null;
  }
  function migrateWbsPhases(phases, wbsName) {
    var info = { seqMap: {}, keyMap: {}, changed: false };
    if (!phases || !phases.length) return info;
    var before = JSON.stringify(phases);
    var planPh = phases.filter(function (ph) {
      var n = String(ph.name || '');
      return /^\s*二\s*[、.．]/.test(n) || n.indexOf('产品计划阶段') >= 0;
    })[0];
    if (planPh && planPh.tasks && planPh.tasks.length) {
      var tasks = planPh.tasks;
      var tMake = tasks.filter(function (t) { return t && String(t.name || '').indexOf('制定项目计划') >= 0; })[0] || null;
      var tEval = tasks.filter(function (t) { return t && String(t.name || '').indexOf('产品立项评估') >= 0; })[0] || null;
      var tPdcp = tasks.filter(function (t) { return t && String(t.name || '').indexOf('PDCP') >= 0; })[0] || null;
      if (tMake && tEval) {
        [tMake, tPdcp].forEach(function (t) {
          if (!t) return;
          var idx = tasks.indexOf(t);
          if (idx >= 0) tasks.splice(idx, 1);
        });
        var idxEval = tasks.indexOf(tEval);
        var insertAt = idxEval >= 0 ? idxEval + 1 : tasks.length;
        tasks.splice.apply(tasks, [insertAt, 0].concat(tPdcp ? [tMake, tPdcp] : [tMake]));
        tMake.prev = String(tEval.seq);
        if (tPdcp) tPdcp.prev = String(tMake.seq);
        var tProject = tasks.filter(function (t) {
          return t && /项目立项/.test(String(t.name || '')) && String(t.name || '').indexOf('评估') < 0 && t !== tMake && t !== tPdcp;
        })[0] || null;
        if (tProject && tPdcp && tasks.indexOf(tProject) > tasks.indexOf(tPdcp)) tProject.prev = String(tPdcp.seq);
      }
    }
    var ph5 = phases.filter(function (ph) {
      var n = String(ph.name || '');
      return /^\s*五\s*[、.．]/.test(n) || n.indexOf('产品开发试产阶段') >= 0;
    })[0];
    var ph6 = phases.filter(function (ph) { return isSixthPhaseName(ph.name); })[0];
    if (ph6) {
      var movedTasks = (ph6.tasks || []).slice();
      if (movedTasks.length) {
        if (!ph5) {
          ph5 = { name: '五、产品开发试产阶段', tasks: [] };
          phases.push(ph5);
        }
        if (!ph5.tasks) ph5.tasks = [];
        var existingNames = {};
        ph5.tasks.forEach(function (t) { existingNames[String(t && t.seq) + '|' + String(t && t.name)] = true; });
        movedTasks.forEach(function (t) {
          if (!t) return;
          var k = String(t.seq) + '|' + String(t.name);
          if (!existingNames[k]) { ph5.tasks.push(t); existingNames[k] = true; }
        });
        var moved = ph5.tasks.filter(function (t) { return movedTasks.indexOf(t) >= 0; });
        moved.sort(function (a, b) { return String(a.seq).localeCompare(String(b.seq), undefined, { numeric: true }); });
        var baseTasks = ph5.tasks.filter(function (t) { return moved.indexOf(t) < 0; });
        var t52 = baseTasks.length ? baseTasks[baseTasks.length - 1] : null;
        moved.forEach(function (t, i) {
          if (i === 0 && t52) t.prev = String(t52.seq);
          else if (i > 0) t.prev = String(moved[i - 1].seq);
        });
      }
      var i6 = phases.indexOf(ph6);
      if (i6 >= 0) phases.splice(i6, 1);
    }
    var records = [];
    phases.forEach(function (ph) {
      var rank = phaseNumFromName(ph.name);
      if (!rank || !ph.tasks) return;
      ph.tasks.forEach(function (t, i) {
        if (!t) return;
        var oldSeq = String(t.seq == null ? '' : t.seq);
        var newSeq = rank + '.' + (i + 1);
        var oldKey = t.taskKey != null ? String(t.taskKey) : '';
        var base = wbsName || (oldKey.indexOf('|') >= 0 ? oldKey.slice(0, oldKey.indexOf('|')) : '');
        var newKey = base ? base + '|' + newSeq : newSeq;
        records.push({ t: t, oldSeq: oldSeq, newSeq: newSeq, oldKey: oldKey, newKey: newKey });
      });
    });
    records.forEach(function (r) {
      if (r.oldSeq && !Object.prototype.hasOwnProperty.call(info.seqMap, r.oldSeq)) info.seqMap[r.oldSeq] = r.newSeq;
      if (r.oldKey && !Object.prototype.hasOwnProperty.call(info.keyMap, r.oldKey)) info.keyMap[r.oldKey] = r.newKey;
    });
    phases.forEach(function (ph) {
      (ph.tasks || []).forEach(function (t) {
        if (!t || t.prev == null || t.prev === '') return;
        var pv = String(t.prev);
        if (Object.prototype.hasOwnProperty.call(info.seqMap, pv)) t.prev = info.seqMap[pv];
      });
    });
    records.forEach(function (r) {
      r.t.seq = r.newSeq;
      r.t.taskKey = r.newKey;
    });
    info.changed = before !== JSON.stringify(phases);
    return info;
  }
  function migrateAllWbsLayouts() {
    var maps = {};
    var changedApp = false, changedOv = false;
    function mergeInfo(name, info) {
      if (!name || !info) return;
      var m = maps[name] || (maps[name] = { seqMap: {}, keyMap: {} });
      Object.keys(info.seqMap).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(m.seqMap, k)) m.seqMap[k] = info.seqMap[k]; });
      Object.keys(info.keyMap).forEach(function (k) { if (!Object.prototype.hasOwnProperty.call(m.keyMap, k)) m.keyMap[k] = info.keyMap[k]; });
    }
    D.wbs.forEach(function (w) {
      var before = JSON.stringify(w.phases);
      var info = migrateWbsPhases(w.phases, w.name);
      mergeInfo(w.name, info);
      if (before !== JSON.stringify(w.phases)) {
        APP.wbsOverride = APP.wbsOverride || {};
        APP.wbsOverride[w.name] = cloneObj(w.phases);
        changedApp = true;
      }
    });
    Object.keys(APP.wbsOverride || {}).forEach(function (name) {
      if (D.wbs.some(function (w) { return w.name === name; })) return;
      var phases = APP.wbsOverride[name];
      if (!phases) return;
      var info = migrateWbsPhases(phases, name);
      mergeInfo(name, info);
      if (info.changed) changedApp = true;
    });
    Object.keys(APP.wbsHidden || {}).forEach(function (name) {
      var phases = APP.wbsHidden[name];
      if (!phases) return;
      var info = migrateWbsPhases(phases, name);
      mergeInfo(name, info);
      if (info.changed) changedApp = true;
    });
    var allKeyMap = {};
    Object.keys(maps).forEach(function (name) {
      Object.keys(maps[name].keyMap).forEach(function (k) { allKeyMap[k] = maps[name].keyMap[k]; });
    });
    if (OV && OV.wbs) {
      var nextOv = {}, ovChanged = false;
      Object.keys(OV.wbs).forEach(function (k) {
        var nk = Object.prototype.hasOwnProperty.call(allKeyMap, k) ? allKeyMap[k] : k;
        if (nk !== k) ovChanged = true;
        nextOv[nk] = OV.wbs[k];
      });
      if (ovChanged) { OV.wbs = nextOv; changedOv = true; }
    }
    if (APP.wbsNotDo) {
      var nextNotDo = {}, ndChanged = false;
      Object.keys(APP.wbsNotDo).forEach(function (k) {
        var nk = Object.prototype.hasOwnProperty.call(allKeyMap, k) ? allKeyMap[k] : k;
        if (nk !== k) ndChanged = true;
        nextNotDo[nk] = APP.wbsNotDo[k];
      });
      if (ndChanged) { APP.wbsNotDo = nextNotDo; changedApp = true; }
    }
    Object.keys(maps).forEach(function (name) {
      var sm = maps[name].seqMap;
      function fixList(recs) {
        var ch = false;
        (recs || []).forEach(function (r) {
          if (!r || r.node == null) return;
          var old = String(r.node);
          if (Object.prototype.hasOwnProperty.call(sm, old) && sm[old] !== old) { r.node = sm[old]; ch = true; }
        });
        return ch;
      }
      if (APP.delayRecords && APP.delayRecords[name] && fixList(APP.delayRecords[name])) changedApp = true;
      D.pool.concat(D.keyProjects).forEach(function (p) { if (p && p.name === name && p.delayRecords) fixList(p.delayRecords); });
    });
    if (changedApp || changedOv) {
      try {
        localStorage.setItem(APP_KEY, JSON.stringify(APP));
        localStorage.setItem(OV_KEY, JSON.stringify(OV));
        lastSaveTs = Math.max(lastSaveTs, Date.now());
        localStorage.setItem(TS_KEY, String(lastSaveTs));
      } catch (e) {}
    }
  }
  function sortedPhases(proj) {
    return proj.phases.slice().sort(function (a, b) { return phaseRank(a.name) - phaseRank(b.name); });
  }

  function wbsStats(proj) {
    var meta = wbsProjectMeta(proj.name);
    var delayMap = meta && plannedChangeRecs(meta).length ? delayedTaskMap(proj.name) : {};
    var tasks = flattenWbs(proj).map(function (raw) {
      var t = taskEff(raw);
      return enrichTaskStatus(t, delayMap[t.taskKey] || [], meta);
    });
    var active = tasks.filter(function (t) { return !t.notDo; });
    var done = active.filter(function (t) { return t.done === '已完成'; }).length;
    var late = active.filter(taskLate).length;
    var next = active.filter(function (t) { return t.done !== '已完成'; })
      .sort(function (a, b) { return String(a._statusStart || a.start || '').localeCompare(String(b._statusStart || b.start || '')); })[0] || null;
    return { total: active.length, done: done, late: late, pct: pct(done, active.length), next: next, tasks: tasks };
  }

  function syncWbsCompletionForTask(taskKey, persist) {
    var w = D.wbs.filter(function (x) { return flattenWbs(x).some(function (t) { return t.taskKey === taskKey; }); })[0];
    if (w) syncWbsProjectCompletion(w.name, persist);
  }
  function syncWbsProjectCompletion(name, persist) {
    var w = findWbs(name);
    if (!w) return false;
    var active = flattenWbs(w).map(taskEff).filter(function (t) { return !t.notDo; });
    if (!active.length) return false;
    var allDone = active.every(function (t) { return t.done === '已完成'; });
    if (!APP.wbsAutoDone) APP.wbsAutoDone = {};
    var auto = APP.wbsAutoDone[name];
    if (auto === true) auto = { pool: true, key: true };
    if (!auto || typeof auto !== 'object') auto = {};
    var p = D.pool.filter(function (x) { return x.name === name; })[0];
    var k = D.keyProjects.filter(function (x) { return x.name === name; })[0];
    var changed = false;
    var lastActive = active[active.length - 1];
    var actual = (lastActive && lastActive.actual) || active.map(function (t) { return t.actual; }).filter(Boolean).sort().slice(-1)[0] || TODAY;
    if (allDone) {
      if (p && p.done !== '已完成' && p.status !== '取消') {
        p.done = '已完成'; p.actual = p.actual || actual;
        APP.poolPatches[p.id] = cloneObj(p); auto.pool = true; changed = true;
      }
      if (k && k.done !== '已完成' && k.status !== '取消') {
        k.done = '已完成'; k.actual = k.actual || actual;
        APP.keyPatches[k.id] = cloneObj(k); auto.key = true; changed = true;
      }
      if (changed) APP.wbsAutoDone[name] = auto;
    } else if (auto.pool || auto.key) {
      if (auto.pool && p) {
        p.done = '未完成'; p.actual = null;
        APP.poolPatches[p.id] = cloneObj(p); changed = true;
      }
      if (auto.key && k) {
        k.done = '未完成'; k.actual = null;
        APP.keyPatches[k.id] = cloneObj(k); changed = true;
      }
      delete APP.wbsAutoDone[name];
    }
    if (changed && persist) appSave();
    return changed;
  }

  function poolState(p) {
    if (p.done === '已完成') return p.status === '取消' ? 'cancel' : 'done';
    if (p.status === '取消') return 'cancel';
    if (p.status === '暂停') return 'paused';
    if (p.status === '未开展') return 'planned';
    if (!hasTimeChangeOnly(p)) {
      if (p.status === '延期') return 'delay';
      if (p.status === '延期风险') return 'delay';
    }
    var eff = effectivePlanOf(p);
    if (eff && eff < TODAY) return 'delay';
    var d = leftDays(p);
    if (d != null && d >= 0 && d <= 7) return 'delay';
    return 'active';
  }
  function displayStatus(p) {
    var delayN = delayChangeCountOf(p);
    if (delayN > 0 && p.status !== '取消') return { key: 'delay', cls: 'delay', text: delayN > 1 ? delayN + '次延期' : '延期' };
    var s = poolState(p);
    if (s === 'done') {
      var eff = effectivePlanOf(p);
      var lateDone = !!(p.actual && eff && p.actual > eff);
      if (lateDone) {
        var n = delayN || 1;
        return { key: 'delay', cls: 'delay', text: n > 1 ? n + '次延期' : '延期' };
      }
      return { key: 'active', cls: 'active', text: '正常' };
    }
    if (s === 'delay') {
      var d = leftDays(p);
      if (p.status === '延期风险' && !hasTimeChangeOnly(p)) return { key: 'risk', cls: 'risk', text: '延期风险' };
      if (p.status !== '延期' && d != null && d >= 0 && d <= 7) return { key: 'risk', cls: 'risk', text: '延期风险' };
      if (hasTimeChangeOnly(p) && d != null && d >= 0 && d <= 7) return { key: 'risk', cls: 'risk', text: '延期风险' };
      return { key: 'delay', cls: 'delay', text: '延期' };
    }
    if (s === 'paused') return { key: 'paused', cls: 'paused', text: '暂停' };
    if (s === 'planned') return { key: 'planned', cls: 'planned', text: '未开展' };
    if (s === 'cancel') return { key: 'cancel', cls: 'cancel', text: '取消' };
    return { key: 'active', cls: 'active', text: '正常' };
  }
  function displayStatusChip(p) { var dc = delayStatusChip(p); if (dc) return dc; var d = displayStatus(p); return chip(d.cls, d.text); }
  function stateChip(p) {
    var dc = delayStatusChip(p);
    if (dc) return dc;
    var s = poolState(p);
    var timeOnly = hasTimeChangeOnly(p);
    if (s === 'delay' && (p.status !== '延期' || timeOnly)) {
      var d = leftDays(p);
      if ((p.status === '延期风险' && !timeOnly) || (d != null && d >= 0 && d <= 7)) return chip('risk', '延期风险');
      return chip('delay', '延期');
    }
    if (s === 'done') {
      var eff = effectivePlanOf(p);
      var late = !!(p.actual && eff && p.actual > eff);
      if (late) {
        var n = delayChangeCountOf(p) || 1;
        return chip('delay', n > 1 ? n + '次延期' : '延期');
      }
      return chip('done');
    }
    return chip(s);
  }
  function keyRiskInfo(k) {
    if (k.done === '已完成' || k.status === '取消') return null;
    var d = leftDays(k);
    var timeOnly = hasTimeChangeOnly(k);
    if (delayChangeCountOf(k) > 0 || (!timeOnly && k.status === '延期') || (d != null && d < 0)) return { kind: 'delay', days: d };
    if ((!timeOnly && k.status === '延期风险') || (d != null && d >= 0 && d <= 7)) return { kind: 'window', days: d };
    return null;
  }
  function personTag(name) {
    if (!name || name === '—') return '<span class="person-tag empty">—</span>';
    var icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4.4 0-8 2.7-8 6v1h16v-1c0-3.3-3.6-6-8-6z"/></svg>';
    return '<span class="person-tag"><i class="p-avatar">' + icon + '</i>' + esc(name) + '</span>';
  }
  function doneTag(status) {
    var cls = status === '已完成' ? 'done' : status === '取消' ? 'cancel' : '';
    return '<span class="done-tag ' + cls + '">' + esc(status || '未完成') + '</span>';
  }
  var TYPE_CLASS = {
    '新产品开发': 'blue',
    '性能优化': 'purple',
    '原料替代': 'green',
    '行业应用/大客户': 'orange',
    '配件': 'gray',
    '呆滞料处理': 'brown'
  };
  function typeTag(type) {
    if (!type) return '';
    var cls = TYPE_CLASS[type] || 'gray';
    return '<span class="type-tag ' + cls + '">' + esc(type) + '</span>';
  }
  function leftDays(p) {
    var plan = displayPlanOf(p);
    if (!plan) return null;
    return diffDays(TODAY, plan);
  }
  function leftHTML(p) {
    if (p.done === '已完成') {
      var pstart = projectWbsInfo(p.name).firstStart || p.started;
      var cycle = p.actual && pstart ? diffDays(pstart, p.actual) : null;
      return '<span class="num days-done">' + (cycle != null ? cycle + ' 天' : '已完成') + '</span>';
    }
    if (p.status === '取消' || p.status === '暂停' || p.status === '未开展') return '<span class="num faint">—</span>';
    var d = leftDays(p);
    if (d == null) return '<span class="num faint">未定</span>';
    if (d < 0) return '<span class="num days-hot">延期 ' + Math.abs(d) + ' 天</span>';
    return '<span class="num days-ok">剩 ' + d + ' 天</span>';
  }
  function delayRecordsOf(p) {
    if (!p) return [];
    var mapped = (APP.delayRecords || {})[p.name];
    if (mapped) return mapped;
    return p.delayRecords || [];
  }
  function changeTypeOfRec(r) {
    return r && r.type === '时间变更' ? '时间变更' : '延期';
  }
  function plannedChangeRecs(p) {
    return delayRecordsOf(p).filter(function (r) { return !!(r && r.plan); });
  }
  function delayChangeCountOf(p) {
    return plannedChangeRecs(p).filter(function (r) { return changeTypeOfRec(r) === '延期'; }).length;
  }
  function hasTimeChangeOnly(p) {
    var recs = plannedChangeRecs(p);
    return recs.length > 0 && delayChangeCountOf(p) === 0;
  }
  function latestChangeRecOf(p) {
    var recs = plannedChangeRecs(p), last = null;
    recs.forEach(function (r) { if (!last || (+r.seq || 0) >= (+last.seq || 0)) last = r; });
    return last;
  }
  function effectivePlanOf(p) {
    var last = latestChangeRecOf(p);
    return (last && last.plan) || (p && p.plan) || null;
  }
  function latestTimeChangeRecOf(p) {
    var recs = plannedChangeRecs(p), last = null;
    recs.forEach(function (r) { if (changeTypeOfRec(r) === '时间变更' && (!last || (+r.seq || 0) >= (+last.seq || 0))) last = r; });
    return last;
  }
  function displayPlanOf(p) {
    var last = latestTimeChangeRecOf(p);
    return (last && last.plan) || (p && p.plan) || null;
  }
  function lastDelayPlanOf(p) {
    var recs = plannedChangeRecs(p), last = null;
    recs.forEach(function (r) {
      if (!last || (+r.seq || 0) > (+last.seq || 0)) last = r;
    });
    return last ? last.plan : null;
  }
  function planChangeRows(p) {
    var recs = plannedChangeRecs(p).slice().sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); });
    var prev = (p && p.plan) || '';
    return recs.map(function (r) {
      var row = { seq: r.seq, type: changeTypeOfRec(r), from: prev, to: r.plan };
      prev = r.plan;
      return row;
    });
  }
  function changeLineText(row) {
    return '第' + row.seq + '次变更-' + row.type + '-' + (row.from ? fmt(row.from) : '—') + '➡' + fmt(row.to);
  }
  function delayPlanLinesFromList(list, basePlan) {
    var recs = (list || []).filter(function (r) { return !!(r && r.plan); }).slice().sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); });
    var prev = basePlan || '';
    return recs.map(function (r) {
      var row = { seq: r.seq, type: changeTypeOfRec(r), from: prev, to: r.plan };
      prev = r.plan;
      return '<span class="delay-plan-line">' + esc(changeLineText(row)) + '</span>';
    }).join('');
  }
  function delayPlanLines(p) {
    return planChangeRows(p).map(function (row) {
      return '<span class="delay-plan-line">' + esc(changeLineText(row)) + '</span>';
    }).join('');
  }
  function taskDelayPlanLines(views, tagName, cls) {
    tagName = tagName || 'span'; cls = cls || 'delay-plan-line';
    return (views || []).map(function (v) {
      return '<' + tagName + ' class="' + cls + '">第' + esc(v.seq) + '次变更-' + esc(v.type || '延期') + '-' + fmt(v.start) + '➡' + fmt(v.end) + '</' + tagName + '>';
    }).join('');
  }
  function sortedTaskViews(views) {
    return (views || []).filter(function (v) { return !!(v && v.end); }).slice().sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); });
  }
  function latestTaskView(views) {
    var list = sortedTaskViews(views);
    return list.length ? list[list.length - 1] : null;
  }
  function taskEndChangeRows(t, views) {
    var prev = (t && (t.end || t.start)) || '';
    return sortedTaskViews(views).map(function (v) {
      var row = { seq: v.seq, type: v.type || '延期', from: prev, to: v.end };
      prev = v.end;
      return row;
    });
  }
  function taskEndChangeLines(t, views) {
    return taskEndChangeRows(t, views).map(function (row) {
      return '第' + row.seq + '次变更-' + row.type + '-' + fmt(row.from) + '➡' + fmt(row.to);
    }).join(' / ');
  }
  function changeDaysLines(views) {
    return (views || []).map(function (v) {
      return '<small class="delay-sub">第' + esc(v.seq) + '次变更-' + esc(v.type || '延期') + '：' + v.days + ' 天</small>';
    }).join('');
  }
  function wbsPlanTimeHtml(t, views) {
    var orig = fmt(t.start) + '<span class="faint"> → </span>' + fmt(t.end);
    if (views && views.length) orig = '<span class="plan-strike">' + orig + '</span>';
    return orig + taskDelayPlanLines(views, 'small', 'delay-sub');
  }
  function delayBadge(p) {
    var recs = plannedChangeRecs(p);
    if (!recs.length) return '';
    var tip = recs.length + '次变更\n' + recs.map(function (r) { return '第' + r.seq + '次变更-' + changeTypeOfRec(r) + '-' + fmt(r.plan); }).join('\n');
    return '<span class="delay-badge" title="' + esc(tip) + '">!</span>';
  }
  function delayName(name, p) {
    var has = plannedChangeRecs(p).length > 0;
    return '<span class="delay-name' + (has ? ' has-delay' : '') + '">' + esc(name) + delayBadge(p) + '</span>';
  }
  function delayTag(p) {
    var n = plannedChangeRecs(p).length;
    if (!n) return '';
    return '<span class="tag delta">' + n + '次变更</span>';
  }
  function delayChipByCount(n, label) {
    n = Math.max(1, +(n || 1));
    var light = Math.max(36, 86 - (n - 1) * 12);
    var fg = light < 68 ? '#fff' : '#9E1B22';
    var border = 'hsl(357 62% ' + Math.max(28, light - 10) + '%)';
    return '<span class="chip delay-depth" style="background:hsl(357 72% ' + light + '%);color:' + fg + ';border-color:' + border + '">' + esc(label) + '</span>';
  }
  function delayStatusChip(p) {
    var n = delayChangeCountOf(p);
    if (!n || p.status === '取消') return '';
    var label = n === 1 ? '延期' : n + '次延期';
    return delayChipByCount(n, label);
  }
  function delayEditButton(p) {
    if (!p) return '';
    return '<div class="delay-field"><span>变更管理</span><button type="button" class="btn delay-btn" data-delay-open>变更</button></div>';
  }
  function planRange(p) {
    var eff = displayPlanOf(p);
    return '<span class="plan-main">' + (eff ? fmt(eff) : '—') + '</span>' + delayPlanLines(p);
  }

  /* ---------------- 汇总数字 ---------------- */
  function counts() {
    var poolActive = D.pool.filter(function (p) { return p.done !== '已完成' && ['正常', '延期'].indexOf(p.status) >= 0; });
    var poolDone = D.pool.filter(function (p) { return p.done === '已完成'; });
    var keyActive = D.keyProjects.filter(function (k) { return k.done !== '已完成' && k.status !== '取消'; });
    var keyRisk = keyActive.filter(keyRiskInfo);
    var allTasks = [];
    D.wbs.forEach(function (w) { allTasks = allTasks.concat(flattenWbs(w).map(taskEff)); });
    var wbsDone = allTasks.filter(function (t) { return t.done === '已完成'; }).length;
    var wbsLate = allTasks.filter(function (t) { return t.late; }).length;
    var colorDoing = D.colors.filter(function (c) { return c.done !== '已完成' && ['未开展', '取消'].indexOf(colorStatus(c)) < 0; });
    var outDoing = D.outsourcing.filter(function (o) { return o.progress !== '完成引进' && o.progress !== '不引进'; });
    return {
      poolActive: poolActive, poolDone: poolDone, keyActive: keyActive, keyRisk: keyRisk,
      allTasks: allTasks, wbsDone: wbsDone, wbsLate: wbsLate, colorDoing: colorDoing, outDoing: outDoing
    };
  }
  function monthKeyOf(s) {
    if (!s) return null;
    var m = String(s).match(/(\d{4})\D+(\d{1,2})/);
    return m ? m[1] + '-' + pad(m[2]) : null;
  }
  function currentMonthKey() { return TODAY.slice(0, 7); }

  /* ---------------- 路由与页面元信息 ---------------- */
  var VIEWS = {
    overview: { eyebrow: 'COMMAND OVERVIEW', title: '项目总览' },
    map: { eyebrow: 'ANNUAL ROADMAP · 2026—2027', title: '年度开发 MAP' },
    pool: { eyebrow: 'PROJECT WORK POOL', title: '项目工作池' },
    key: { eyebrow: 'KEY PROJECTS · MONITORED', title: '重点项目' },
    wbs: { eyebrow: 'WORK BREAKDOWN STRUCTURE', title: 'WBS 进度' },
    outsource: { eyebrow: 'OUTSOURCING PIPELINE', title: '外协引进' },
    color: { eyebrow: 'COLOR DEVELOPMENT', title: '配色管理' }
  };
  var mapDrag = null, mapSuppressClick = false;
  var state = {
    year: '',
    overview: { calMonth: '', typeMonth: '', wbsMonth: '', cycleTypes: [] },
    map: { type: '', q: '', status: '', pri: '', done: '', month: '' },
    pool: { q: '', type: '', status: '', priority: '', done: '', key: '', sort: 'risk', col: '', dir: 1 },
    key: { q: '', type: '', pri: '', only: '', done: '', month: '', sort: 'risk' },
    out: { q: '', type: '' },
    color: { q: '', spu: '', status: '', dept: '', month: '', quick: '', col: 'due', dir: -1 },
    wbs: { proj: D.wbs[0] ? D.wbs[0].name : '', mode: 'list', only: 'all', month: '', closed: {} }
  };

  function render() {
    refreshToday();
    syncYearData();
    var id = (location.hash || '').replace(/^#\/?/, '') || 'overview';
    if (!VIEWS[id]) id = 'overview';
    closeDrawer();
    document.title = VIEWS[id].title + ' · 产品项目管理';
    $$('.nav-item').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-nav') === id); });
    $('#pageEyebrow').textContent = id === 'map' ? ('ANNUAL ROADMAP · ' + (state.year || 'ALL YEARS')) : VIEWS[id].eyebrow;
    $('#pageTitle').textContent = VIEWS[id].title;
    var view = $('#view');
    var railScroll = null;
    if (id === 'wbs') {
      var railOld = document.querySelector('.wbs-rail');
      if (railOld) railScroll = railOld.scrollTop;
    }
    var html = '';
    if (id === 'overview') html = viewOverview();
    else if (id === 'map') html = viewMap();
    else if (id === 'pool') html = viewPool();
    else if (id === 'key') html = viewKey();
    else if (id === 'wbs') html = viewWbs();
    else if (id === 'outsource') html = viewOutsource();
    else if (id === 'color') html = viewColor();
    view.innerHTML = html;
    bindView(id);
    if (railScroll != null) {
      var railNew = document.querySelector('.wbs-rail');
      if (railNew) railNew.scrollTop = railScroll;
    }
    updateNav();
    ensureHistorySnapshot();
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }

  function rerender(focusId) {
    var caret = null;
    if (focusId) {
      var old = document.getElementById(focusId);
      if (old && old.selectionStart != null) caret = old.selectionStart;
    }
    render();
    if (focusId) {
      var el = document.getElementById(focusId);
      if (el) {
        el.focus();
        if (caret != null) {
          try { el.setSelectionRange(caret, caret); } catch (e) {}
        }
      }
    }
  }

  // 中文输入法在 composition 期间不能重绘，否则会丢失候选词输入
  function bindTextSearch(input, store, key, focusId) {
    if (!input) return;
    var composing = false;
    input.addEventListener('compositionstart', function () {
      composing = true;
      clearTimeout(input._searchTimer);
    });
    input.addEventListener('compositionend', function () {
      composing = false;
      clearTimeout(input._searchTimer);
      store[key] = this.value;
      rerender(focusId);
    });
    input.addEventListener('input', function () {
      store[key] = this.value;
      if (composing) return;
      var self = this;
      clearTimeout(self._searchTimer);
      self._searchTimer = setTimeout(function () { rerender(focusId); }, 220);
    });
  }

  function resetBtn(scope) {
    return '<button class="reset-btn" data-act="reset-filters" data-scope="' + scope + '" title="重置筛选"><span class="rst-ico">⟳</span>重置</button>';
  }
  function ovMonthHtml(plan) {
    var s = plan ? String(plan) : '';
    var big = s ? (+s.slice(5, 7)) + '月' : '待定';
    var small = s ? s.slice(0, 4) + '年' : '';
    return '<span class="ov-month"><b>' + big + '</b><span>' + small + '</span></span>';
  }

  function overviewCalendarEntries(mk) {
    var entries = {};
    var calProjects = state.year ? D_ALL.keyProjects : D.keyProjects;
    calProjects.forEach(function (k) {
      var w = wbsFor(k.name) || (state.year ? allWbsByName(k.name) : null);
      if (w) {
        var dm = delayedTaskMap(k.name);
        flattenWbs(w).map(taskEff).forEach(function (t) {
          if (!t.end) return;
          if (t.notDo) return;
          var views = dm[t.taskKey] || [];
          var view = views.length ? views[views.length - 1] : null;
          var date = view ? view.end : t.end;
          if (!date || date.slice(0, 7) !== mk) return;
          if (state.year && date.slice(0, 4) !== String(state.year)) return;
          (entries[date] = entries[date] || []).push({
            id: k.id, name: k.name, label: t.seq + ' ' + (t.milestone ? '⭐ ' : '') + t.name, taskSeq: t.seq, taskName: t.name,
            done: t.done === '已完成', cls: mapKeyState(k),
            delayed: !!view, t: t, k: k, view: view, isProject: false
          });
        });
      } else {
        var lastRec = latestChangeRecOf(k);
        var date = lastRec ? lastRec.plan : k.plan;
        if (date && state.year && date.slice(0, 4) !== String(state.year)) date = null;
        if (date && date.slice(0, 7) === mk) {
          (entries[date] = entries[date] || []).push({
            id: k.id, name: k.name, label: '项目节点', taskSeq: '—', taskName: '项目节点',
            done: k.done === '已完成', cls: mapKeyState(k),
            delayed: !!lastRec, k: k, view: null, isProject: true
          });
        }
      }
    });
    Object.keys(entries).forEach(function (d) {
      entries[d].sort(function (a, b) {
        var c = String(a.name).localeCompare(String(b.name), 'zh');
        return c || String(a.label).localeCompare(String(b.label), 'zh');
      });
    });
    return entries;
  }

  function openCalendarDayModal(date) {
    var entries = overviewCalendarEntries(date.slice(0, 7))[date] || [];
    var p = parse(date);
    var title = p ? (p.getFullYear() + '年' + (p.getMonth() + 1) + '月' + p.getDate() + '日') : date;
    var h = '<div class="cal-modal-meta"><b>' + esc(title) + '</b><span>共 ' + entries.length + ' 项任务</span></div>';
    h += '<div class="cal-edit-hint">实际完成、状态、完成情况可直接编辑，修改后同步更新 WBS 进度</div>';
    h += '<div class="table-scroll"><table class="tbl cal-day-table"><thead><tr><th>产品 / 项目</th><th>序号</th><th>任务</th><th>责任部门</th><th>工时</th><th>计划时间</th><th>实际完成</th><th>状态</th><th>完成情况</th></tr></thead><tbody>';
    if (!entries.length) h += '<tr><td colspan="9"><div class="empty">当天没有任务</div></td></tr>';
    entries.forEach(function (e) {
      if (e.isProject) {
        var k = e.k;
        h += '<tr>';
        h += '<td class="name">' + esc(k.name) + ' ' + displayStatusChip(k) + '</td><td class="num faint">—</td><td class="t-name">项目节点</td><td class="muted">' + esc(k.owner || '—') + '</td><td class="num">—</td>';
        h += '<td class="num" style="font-size:10.5px">' + fmt(effectivePlanOf(k)) + '</td><td class="num faint">' + fmt(k.actual) + '</td><td>' + displayStatusChip(k) + '</td><td>' + doneTag(k.done) + '</td></tr>';
      } else {
        var t = e.t;
        var planStart = e.view ? e.view.start : t.start;
        var planEnd = e.view ? e.view.end : t.end;
        var days = e.view ? e.view.days : t.days;
        var isDone = t.done === '已完成';
        h += '<tr>';
        h += '<td class="name">' + esc(e.k.name) + ' ' + displayStatusChip(e.k) + '</td><td class="num faint">' + esc(t.seq) + '</td><td class="t-name">' + (t.milestone ? '⭐ ' : '') + esc(t.name) + (e.view ? ' ' + delayChipByCount((e.view.seq || 1), '第' + e.view.seq + '次变更-' + changeTypeOfRec(e.view)) : '') + '</td>';
        h += '<td class="muted" style="font-size:10.5px">' + esc(t.dept || '—') + '</td><td class="num">' + (days == null ? '—' : days) + '</td>';
        h += '<td class="num" style="font-size:10.5px">' + fmt(planStart) + '<span class="faint"> → </span>' + fmt(planEnd) + '</td>';
        h += '<td><input class="date-in" type="date" value="' + esc(t.actual || '') + '" data-wbsactual="' + esc(t.taskKey) + '" title="点击选择实际完成日期"></td>';
        h += '<td class="nowrap">' + statusSelectHtml(t) + '</td>';
        h += '<td><button class="done-toggle ' + (isDone ? 'on' : '') + '" data-wbsdone="' + esc(t.taskKey) + '"' + (t.notDo ? ' disabled' : '') + '><span class="box"></span>' + (isDone ? '已完成' : '未完成') + '</button></td></tr>';
      }
    });
    h += '</tbody></table></div>';
    openModal('当日任务清单', h);
    var modal = document.querySelector('.modal');
    if (modal) modal.classList.add('wide');
    bindCalendarDayModal(date);
  }

  function refreshCalendarDayModal(date) {
    var y = window.scrollY;
    render();
    window.scrollTo(0, y);
    openCalendarDayModal(date);
  }

  function bindCalendarDayModal(date) {
    var body = $('#modalBody');
    if (!body) return;
    $$('[data-wbsdone]', body).forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var key = this.getAttribute('data-wbsdone');
        var nowDone = this.classList.contains('on') ? '未完成' : '已完成';
        setOV('wbs', key, { done: nowDone, actual: nowDone === '已完成' ? TODAY : null });
        syncWbsCompletionForTask(key, true);
        toast(nowDone === '已完成' ? '已标记完成，WBS 已同步' : '已恢复为未完成，WBS 已同步');
        refreshCalendarDayModal(date);
      });
    });
    $$('[data-wbsstatus]', body).forEach(function (sel) {
      sel.addEventListener('click', function (ev) { ev.stopPropagation(); });
      sel.addEventListener('change', function (ev) {
        ev.stopPropagation();
        var key = this.getAttribute('data-wbsstatus');
        var want = this.value === 'notdo';
        var cur = null;
        D.wbs.forEach(function (w) {
          w.phases.forEach(function (ph) {
            ph.tasks.forEach(function (x) { if (x.taskKey === key) cur = taskEff(x); });
          });
        });
        if (cur && !!cur.notDo !== want) {
          toggleNotDo(key);
          syncWbsCompletionForTask(key, true);
          toast('任务状态已更新，WBS 已同步');
        }
        refreshCalendarDayModal(date);
      });
    });
    $$('[data-wbsactual]', body).forEach(function (inp) {
      inp.addEventListener('click', function (ev) { ev.stopPropagation(); });
      inp.addEventListener('change', function () {
        var key = this.getAttribute('data-wbsactual');
        var v = this.value.trim();
        if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('请输入 YYYY-MM-DD 格式的日期'); this.value = this.defaultValue; return; }
        setOV('wbs', key, { actual: v || null });
        if (v) setOV('wbs', key, { done: '已完成' });
        if (syncProjectStartFromWbsActual(key, v || null)) appSave();
        syncWbsCompletionForTask(key, true);
        toast(v ? '实际完成日期已更新，WBS 已同步' : '已清除实际完成日期，WBS 已同步');
        refreshCalendarDayModal(date);
      });
    });
  }

  
function renderOverviewCalendar() {
    var cur = currentMonthKey();
    var mk = state.overview.calMonth || cur;
    if (!/^\d{4}-\d{2}$/.test(mk)) mk = cur;
    var y = +mk.slice(0, 4), mo = +mk.slice(5, 7);
    var first = new Date(y, mo - 1, 1);
    var offset = (first.getDay() + 6) % 7;
    var days = new Date(y, mo, 0).getDate();
    var entries = overviewCalendarEntries(mk);
    var week = ['一', '二', '三', '四', '五', '六', '日'];
    var h = '<div class="panel ov-calendar"><div class="panel-head"><div class="ph-l"><h3>重点项目日历</h3></div>';
    h += '<div class="cal-nav"><button class="cal-nav-btn" data-calnav="prev">‹</button><b>' + y + '年' + mo + '月</b><button class="cal-nav-btn" data-calnav="next">›</button><button class="cal-nav-btn cal-today" data-calnav="today">本月</button></div></div>';
    h += '<div class="cal-grid"><div class="cal-dow">' + week.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>';
    var total = Math.ceil((offset + days) / 7) * 7;
    for (var i = 0; i < total; i++) {
      var day = i - offset + 1;
      if (day < 1 || day > days) { h += '<div class="cal-cell outside"></div>'; continue; }
      var ds = mk + '-' + pad(day);
      var list = entries[ds] || [];
      var weekend = (i % 7) >= 5;
      h += '<div class="cal-cell' + (ds === TODAY ? ' today' : '') + (weekend ? ' weekend' : '') + '" data-caldate="' + esc(ds) + '"><div class="cal-day"><b>' + day + '</b>' + (list.length ? '<em>' + list.length + '</em>' : '') + '</div><div class="cal-items">';
      list.slice(0, 2).forEach(function (it) {
        h += '<button type="button" class="cal-entry ' + it.cls + (it.done ? ' has-check' : '') + '" title="' + esc(it.name + ' · ' + it.label + (it.delayed ? ' · 变更计划' : '')) + '"><span class="ce-project">' + (it.done ? '<i class="ce-check">✓</i>' : '') + esc(it.name) + '</span><span class="ce-task">' + esc(it.label) + '</span></button>';
      });
      if (list.length > 2) h += '<span class="cal-more">+' + (list.length - 2) + ' 项 · 点击查看全部</span>';
      h += '</div></div>';
    }
    h += '</div></div>';
    return h;
  }

  function renderOverviewMapPanel() {
    var months = D.meta.months || [];
    var projects = D.keyProjects || [];
    var cur = currentMonthKey();
    var idx = months.findIndex(function (m) { return m.key === cur; });
    if (idx < 0) idx = 0;
    var focus = [months[idx - 1], months[idx], months[idx + 1]].filter(Boolean);
    var focusH = '';
    focus.forEach(function (m) {
      var items = projects.filter(function (k) { return monthKeyOf(displayPlanOf(k)) === m.key; }).map(function (k) {
        return { k: k, clone: false };
      });
      projects.forEach(function (k) {
        var di = mapDelayInfo(k);
        if (di && monthKeyOf(di.plan) === m.key) items.push({ k: k, clone: true, count: di.count, plan: di.plan });
      });
      focusH += '<div class="ovm-month"><b>' + m.label + '</b>';
      if (!items.length) focusH += '<span class="faint" style="font-size:10px">无项目</span>';
      else {
        var groups = {};
        items.forEach(function (it) {
          var t = it.k.type || '未分类';
          (groups[t] = groups[t] || []).push(it);
        });
        Object.keys(groups).forEach(function (t) {
          focusH += '<div class="ovm-type"><span class="ovm-type-tag">' + esc(t) + '</span><div class="ovm-chips">' + groups[t].map(function (it) {
            var k = it.k;
            if (it.clone) {
              var ctip = k.name + ' · 延期分身\n延期 ' + it.count + ' 次\n延期后计划完成 ' + fmt(it.plan);
              return '<span class="ovm-chip delay-clone" title="' + esc(ctip) + '">' + esc(k.name) + '<span class="map-clone-badge">' + (it.count > 99 ? '99+' : it.count) + '</span></span>';
            }
            return '<span class="ovm-chip ' + mapKeyState(k) + '" title="' + esc(k.name + ' · ' + fmt(displayPlanOf(k))) + '">' + esc((k.done === '已完成' ? '✓ ' : '') + k.name) + '</span>';
          }).join('') + '</div></div>';
        });
      }
      focusH += '</div>';
    });
    return '<div class="panel ov-map-panel"><div class="panel-head"><div class="ph-l"><h3>年度 MAP</h3></div></div><div class="panel-body"><div class="ovm-focus">' + focusH + '</div></div></div>';
  }

  function renderOvMonthPanel() {
    var months = D.meta.months || [];
    if (!months.length) return '';
    var projects = D.keyProjects || [];
    var cur = currentMonthKey();
    var curDate = parse(cur + '-01');
    var nextKey = curDate ? iso(addMonthsDate(curDate, 1)).slice(0, 7) : cur;
    var chartMonths = state.year ? months.slice() : months.filter(function (m) { return m.key <= nextKey; });
    if (!chartMonths.length) chartMonths = months;
    var data = chartMonths.map(function (m) {
      var planned = projects.filter(function (k) { return monthKeyOf(effectivePlanOf(k)) === m.key; });
      var done = planned.filter(function (k) { return k.done === '已完成'; }).length;
      var actual = done;
      var onTimeItems = planned.filter(function (k) { var ep = effectivePlanOf(k); return k.done === '已完成' && k.actual && ep && k.actual <= ep; });
      var onTime = onTimeItems.length;
      return { key: m.key, label: m.label, planned: planned.length, done: done, actual: actual, onTime: onTime, rate: planned.length ? Math.round(done / planned.length * 100) : 0, onTimeRate: planned.length ? Math.round(onTime / planned.length * 100) : 0, doneItems: planned.filter(function (k) { return k.done === '已完成'; }), onTimeItems: onTimeItems, pendingItems: planned.filter(function (k) { return k.done !== '已完成'; }) };
    });
    var W = 760, H = 300, L = 30, R = 16, T = 20, B = 34, cw = W - L - R, ch = H - T - B;
    var maxC = Math.max(1, data.reduce(function (a, d) { return Math.max(a, d.planned, d.actual, d.onTime); }, 0));
    var step = cw / data.length;
    var bars = '', pts = '', ptsOn = '', dots = '', odots = '';
    for (var g = 0; g <= 2; g++) {
      var gy = T + ch - ch * g / 2;
      bars += '<line x1="' + L + '" y1="' + gy + '" x2="' + (W - R) + '" y2="' + gy + '" stroke="#EAE6DC"></line>';
    }
    data.forEach(function (d, i) {
      var x = L + i * step, bw = Math.max(3, step * 0.21);
      var px = x + step * 0.15;
      var ph = d.planned / maxC * ch, ah = d.actual / maxC * ch, oh = d.onTime / maxC * ch;
      var doneNames = d.doneItems.map(function (k) { return k.name; }).join('、') || '无';
      var pendingNames = d.pendingItems.map(function (k) { return k.name; }).join('、') || '无';
      var onTimeNames = d.onTimeItems.map(function (k) { return k.name; }).join('、') || '无';
      var pTip = d.label + ' 计划完成：' + d.planned + ' 项\n已完成：' + d.done + ' 项（' + doneNames + '）\n未完成：' + d.pendingItems.length + ' 项（' + pendingNames + '）';
      var aTip = d.label + ' 实际完成：' + d.actual + ' 项\n已完成项目：' + doneNames;
      var oTip = d.label + ' 按时完成：' + d.onTime + ' 项\n按时完成率：' + d.onTimeRate + '%\n按时完成项目：' + onTimeNames;
      var rTip = d.label + ' 完成率：' + d.rate + '%（' + d.done + '/' + d.planned + '）\n已完成：' + doneNames + '\n未完成：' + pendingNames;
      var overlap = d.rate === d.onTimeRate;
      var cTip = d.label + ' 完成率：' + d.rate + '%（' + d.done + '/' + d.planned + '）\n按时完成率：' + d.onTimeRate + '%\n完成项目：' + doneNames + '\n按时完成项目：' + onTimeNames + '\n未完成项目：' + pendingNames;
      bars += '<rect data-ovm="' + esc(pTip) + '" x="' + px + '" y="' + (T + ch - ph) + '" width="' + bw + '" height="' + ph + '" fill="#8FA3B8"><title>' + esc(pTip) + '</title></rect>';
      bars += '<rect data-ovm="' + esc(aTip) + '" x="' + (px + bw + 2) + '" y="' + (T + ch - ah) + '" width="' + bw + '" height="' + ah + '" fill="#107C10"><title>' + esc(aTip) + '</title></rect>';
      bars += '<rect data-ovm="' + esc(oTip) + '" x="' + (px + 2 * (bw + 2)) + '" y="' + (T + ch - oh) + '" width="' + bw + '" height="' + oh + '" fill="#0078D4"><title>' + esc(oTip) + '</title></rect>';
      var cy = T + ch - d.rate / 100 * ch;
      var oy = T + ch - d.onTimeRate / 100 * ch;
      pts += (i ? ' ' : '') + (x + step / 2) + ',' + cy;
      ptsOn += (i ? ' ' : '') + (x + step / 2) + ',' + oy;
      dots += '<circle data-ovm="' + esc(overlap ? cTip : rTip) + '" cx="' + (x + step / 2) + '" cy="' + cy + '" r="2.6" fill="#CA5010"><title>' + esc(overlap ? cTip : rTip) + '</title></circle>';
      odots += '<circle data-ovm="' + esc(overlap ? cTip : oTip) + '" cx="' + (x + step / 2) + '" cy="' + oy + '" r="7" fill="transparent" pointer-events="all"><title>' + esc(overlap ? cTip : oTip) + '</title></circle>' +
        '<circle cx="' + (x + step / 2) + '" cy="' + oy + '" r="2.4" fill="#F2C811" pointer-events="none"></circle>';
      bars += '<text x="' + (x + step / 2) + '" y="' + (H - 8) + '" font-size="9.5" text-anchor="middle" fill="#4B4A47">' + d.label.slice(2) + '</text>';
    });
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="重点项目月度完成情况">' + bars +
      '<polyline points="' + ptsOn + '" fill="none" stroke="#F2C811" stroke-width="1.8" stroke-dasharray="5 4"></polyline>' +
      '<polyline points="' + pts + '" fill="none" stroke="#CA5010" stroke-width="1.8"></polyline>' + dots + odots +
      '<text x="' + (L - 4) + '" y="' + (T + 4) + '" font-size="9.5" text-anchor="end" fill="#4B4A47">' + maxC + '</text>' +
      '<text x="' + (L - 4) + '" y="' + (T + ch) + '" font-size="9.5" text-anchor="end" fill="#4B4A47">0</text></svg>';

    var curKey = currentMonthKey();
    var curIdx = data.findIndex(function (d) { return d.key === curKey; });
    var curStat = curIdx >= 0 ? data[curIdx] : null;
    var prevStat = curIdx > 0 ? data[curIdx - 1] : null;
    var rateDelta = curStat && prevStat ? curStat.onTimeRate - prevStat.onTimeRate : null;
    var rateTxt = curStat ? curStat.onTimeRate + '%' : '—';
    var deltaTxt = rateDelta == null ? '— 环比上月' : rateDelta > 0 ? '↑ 环比上月增长 ' + rateDelta + '%' : rateDelta < 0 ? '↓ 环比上月下降 ' + Math.abs(rateDelta) + '%' : '→ 环比上月持平';
    return '<div class="panel ov-month-panel"><div class="panel-head"><div class="ph-l"><h3>重点项目月度完成情况</h3></div><div class="ov-rate-kpi"><span>本月按时完成率</span><b>' + rateTxt + '</b><em class="' + (rateDelta > 0 ? 'up' : rateDelta < 0 ? 'down' : '') + '">' + deltaTxt + '</em></div></div><div class="panel-body"><div class="ovm-chart"><div class="legend" style="margin-bottom:2px"><span><i style="background:#8FA3B8"></i>计划完成</span><span><i style="background:#107C10"></i>实际完成</span><span><i style="background:#0078D4"></i>按时完成</span><span><i style="background:#CA5010"></i>完成率</span><span><i style="background:none;border-top:2px dashed #F2C811;height:0;border-radius:0"></i>按时完成率</span></div>' + svg + '<div class="ovm-tip" hidden></div></div></div></div>';
  }

  function ovTypeData() {
    var months = D.meta.months || [];
    var projects = D.keyProjects || [];
    var typeMonth = state.overview.typeMonth || '';
    var list = projects.filter(function (k) { return !typeMonth || monthKeyOf(effectivePlanOf(k)) === typeMonth; });
    var order = ['原料替代', '新产品开发', '性能优化', '行业应用/大客户', '配件', '呆滞料处理'];
    var count = {};
    list.forEach(function (k) { var t = k.type || '未分类'; count[t] = (count[t] || 0) + 1; });
    var names = Object.keys(count).sort(function (a, b) {
      var c = count[b] - count[a];
      if (c) return c;
      return (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b));
    });
    var colors = ['#0078D4', '#8764B8', '#107C10', '#CA5010', '#8A8886', '#00B7C3', '#8E562E'];
    var label = typeMonth ? ((months.filter(function (m) { return m.key === typeMonth; })[0] || {}).label || typeMonth) : '全部月份';
    return { months: months, typeMonth: typeMonth, list: list, count: count, names: names, colors: colors, total: list.length, label: label };
  }

  var OV_TYPE_COLORS = {
    '新产品开发': '#0078D4', '性能优化': '#8764B8', '原料替代': '#107C10',
    '行业应用/大客户': '#CA5010', '配件': '#8A8886', '呆滞料处理': '#8E562E'
  };
  function ovTypeColor(t, i) {
    return OV_TYPE_COLORS[t] || ['#0078D4', '#8764B8', '#107C10', '#CA5010', '#8A8886', '#00B7C3', '#8E562E'][i % 7];
  }

  function renderOvTypePanel() {
    var d = ovTypeData();
    var acc = 0;
    var segs = d.names.map(function (t, i) {
      var p = d.total ? d.count[t] / d.total * 100 : 0;
      var pct = Math.round(p);
      var seg = '<circle class="ov-donut-seg" cx="50" cy="50" r="40" fill="none" stroke="' + ovTypeColor(t, i) + '" stroke-width="16" pathLength="100" stroke-dasharray="' + p + ' ' + (100 - p) + '" stroke-dashoffset="' + (-acc) + '" transform="rotate(-90 50 50)" data-type="' + esc(t) + '" data-count="' + d.count[t] + '" data-pct="' + pct + '"><title>' + esc(t + ' · ' + d.count[t] + ' 项 · ' + pct + '%') + '</title></circle>';
      acc += p;
      return seg;
    }).join('');
    var donut = '<div class="ov-type-donut-box"><svg class="ov-type-donut-svg" viewBox="0 0 100 100" role="img" aria-label="项目类型占比"><circle cx="50" cy="50" r="40" fill="none" stroke="var(--surface-2)" stroke-width="16"></circle>' + segs + '</svg><div class="ov-type-donut-center"><b>' + d.total + '</b><span>项目</span></div><div class="ov-type-donut-tip" id="ovTypeTip" hidden></div></div>';
    var legend = d.names.map(function (t, i) {
      var p = d.total ? Math.round(d.count[t] / d.total * 100) : 0;
      return '<div><i style="background:' + ovTypeColor(t, i) + '"></i><span>' + esc(t) + '</span><b>' + d.count[t] + ' 项</b><em>' + p + '%</em></div>';
    }).join('') || '<span class="faint" style="font-size:10px">暂无数据</span>';
    var opts = '<option value="">全部月份</option>' + d.months.map(function (m) {
      return '<option value="' + m.key + '"' + (d.typeMonth === m.key ? ' selected' : '') + '>' + m.label + '</option>';
    }).join('');
    return '<div class="panel ov-type-panel"><div class="panel-head"><div class="ph-l"><h3>项目类型占比</h3></div><div class="ov-month-filter"><label>月份</label><select id="ov-type-month">' + opts + '</select></div></div><div class="panel-body ov-type-share"><div class="ov-type-donut-wrap">' + donut + '<div class="ov-type-legend">' + legend + '</div></div></div></div>';
  }

  function cycleStageStat(values) {
    var arr = (values || []).filter(function (n) { return n != null; });
    if (!arr.length) return { min: null, max: null, avg: null };
    return {
      min: Math.min.apply(null, arr),
      max: Math.max.apply(null, arr),
      avg: Math.round(arr.reduce(function (a, b) { return a + b; }, 0) / arr.length)
    };
  }

  function renderProductCyclePanel() {
    var projects = allCycleProjects();
    var order = ['原料替代', '新产品开发', '性能优化', '行业应用/大客户', '配件', '呆滞料处理'];
    var allTypes = uniq(projects.map(function (p) { return p.type || '未分类'; })).sort(function (a, b) {
      var ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'zh');
    });
    var selected = state.overview.cycleTypes || [];
    var filtered = projects.filter(function (p) { return msHas(p.type || '未分类', selected); });
    var metrics = [
      { key: 'product', label: '产品开发周期', short: '产品开发', fn: productDevCycle },
      { key: 'small', label: '小试周期', short: '小试', fn: projectSmallCycle },
      { key: 'pilot', label: '中试周期', short: '中试', fn: projectPilotCycle }
    ].map(function (m) {
      return Object.assign({ key: m.key, label: m.label, short: m.short }, cycleStageStat(filtered.map(m.fn).filter(function (n) { return n != null; })));
    });
    var cards = '<div class="ov-cycle-metric-grid">' + metrics.map(function (m) {
      return '<div class="ov-cycle-metric-card ov-cycle-metric-' + m.key + '" data-act="open-cycle-dim" data-dim="' + m.key + '" role="button" tabindex="0">' +
        '<div class="ov-cycle-metric-title">' + m.label + '</div>' +
        '<div class="ov-cycle-metric-range"><span>最长 <b>' + (m.max == null ? '—' : m.max) + '</b>Max</span><i>/</i><span>最短 <b>' + (m.min == null ? '—' : m.min) + '</b>Min</span></div>' +
        '<div class="ov-cycle-metric-avg">平均 <b>' + (m.avg == null ? '—' : m.avg) + ' 天</b></div>' +
        '</div>';
    }).join('') + '</div>';
    var filter = multiField('ov-cycle-type', '全部类型', allTypes.map(function (t) { return [t, t]; }), selected);
    return '<div class="panel ov-cycle-panel"><div class="panel-head"><div class="ph-l"><h3>周期</h3></div><div class="ph-r ov-cycle-filter">' + filter + resetBtn('cycle') + '</div></div><div class="panel-body ov-cycle-body">' + cards + '</div></div>';
  }
function renderMonthlyWbsProgressPanel() {
    var months = D.meta.months || [];
    if (!months.length) return '';
    var cur = currentMonthKey();
    var wm = state.overview.wbsMonth;
    if (!wm || !months.some(function (m) { return m.key === wm; })) {
      wm = months.some(function (m) { return m.key === cur; }) ? cur : months[0].key;
    }
    state.overview.wbsMonth = wm;
    var rows = monthTaskRows(wm).filter(function (r) { return !r.t.notDo; });
    var total = rows.length;
    var done = rows.filter(function (r) { return r.t.done === '已完成'; }).length;
    var open = total - done;
    var risk = rows.filter(function (r) { return r.t.done !== '已完成' && taskRisk(r.t); }).length;
    var rate = total ? Math.round(done / total * 100) : 0;
    var label = (months.filter(function (m) { return m.key === wm; })[0] || {}).label || wm;
    var opts = months.map(function (m) {
      return '<option value="' + m.key + '"' + (wm === m.key ? ' selected' : '') + '>' + m.label + '</option>';
    }).join('');
    return '<div class="panel ov-progress-panel"><div class="panel-head"><div class="ph-l"><h3>月度 WBS 完成进度</h3></div><div class="ov-month-filter"><label>月份</label><select id="ov-wbs-month">' + opts + '</select></div></div><div class="panel-body"><div class="ov-progress-wrap"><div class="ov-progress-donut" style="background:conic-gradient(#0078D4 0 ' + rate + '%, #EDEBE9 ' + rate + '% 100%)"><div><b>' + rate + '%</b><span>' + esc(label) + '</span></div></div><div class="ov-progress-stats"><div><span>已完成</span><b>' + done + ' / ' + total + '</b></div><div><span>未完成</span><b>' + open + '</b></div><div><span>延期</span><b>' + risk + '</b></div></div></div></div></div>';
  }

  
  function viewOverview() {
    var c = counts();
    var all = c.allTasks.length;
    var curM = currentMonthKey();
    var monthTasks = c.allTasks.filter(function (t) { return monthKeyOf(t.end || t.month) === curM; });
    var monthDone = monthTasks.filter(function (t) { return t.done === '已完成'; }).length;

    var months = [];
    var ends = c.allTasks.map(function (t) { return monthKeyOf(t.end || t.month); }).filter(Boolean).sort();
    if (ends.length) {
      var first = ends[0], last = ends[ends.length - 1];
      var fy = +first.slice(0, 4), fm = +first.slice(5, 7);
      var ly = +last.slice(0, 4), lm = +last.slice(5, 7);
      var cursor = new Date(fy, fm - 1, 1);
      var stop = new Date(ly, lm - 1, 1);
      while (cursor <= stop && months.length < 18) {
        var dk = cursor.getFullYear() + '-' + pad(cursor.getMonth() + 1);
        months.push({ key: dk, label: (cursor.getMonth() + 1) + '月', year: cursor.getFullYear() });
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      }
    }
    var mstat = months.map(function (m) {
      var ts = c.allTasks.filter(function (t) { return monthKeyOf(t.end || t.month) === m.key; });
      return { m: m, total: ts.length, done: ts.filter(function (t) { return t.done === '已完成'; }).length };
    });
    var maxM = Math.max.apply(null, mstat.map(function (x) { return x.total; }).concat([1]));

    var funnel = ['寻源中', '一轮测试', '二轮测试', '完成引进', '不引进'].map(function (stage) {
      return { stage: stage, n: D.outsourcing.filter(function (o) { return o.progress === stage; }).length };
    });
    var maxF = Math.max.apply(null, funnel.map(function (f) { return f.n; }).concat([1]));

    var colorDone = D.colors.filter(function (x) { return x.done === '已完成'; }).length;
    var colorDoing = D.colors.filter(function (x) { return x.done !== '已完成' && colorStatus(x) === '正常'; }).length;
    var colorPaused = D.colors.filter(function (x) { return x.done !== '已完成' && colorStatus(x) === '未开展'; }).length;
    var colorOff = D.colors.length - colorDone - colorDoing - colorPaused;
    var colorPct = pct(colorDone, D.colors.length);
    var colorDoingPct = pct(colorDone + colorDoing, D.colors.length);

    var poolDone = D.pool.filter(function (p) { return p.done === '已完成'; }).length;
    var poolRate = pct(poolDone, D.pool.length);
    var keyTotal = D.keyProjects.length;
    var keyDone = D.keyProjects.filter(function (k) { return k.done === '已完成'; }).length;
    var keyOpen = D.keyProjects.filter(function (k) { return k.done !== '已完成' && k.status !== '取消'; }).length;
    var keyRate = pct(keyDone, keyTotal);
    var keyRisk = D.keyProjects.filter(keyRiskInfo).length;
    var keyDelayed = D.keyProjects.filter(function (k) {
      var info = keyRiskInfo(k);
      return info && info.kind === 'delay';
    }).length;
    var keyWindow = D.keyProjects.filter(function (k) {
      var info = keyRiskInfo(k);
      return info && info.kind === 'window';
    }).length;
    var keyMonth = D.keyProjects.filter(function (k) {
      if (k.done === '已完成' || k.status === '取消') return false;
      var eff = lastDelayPlanOf(k) || k.plan;
      return !!(eff && eff.slice(0, 7) === curM);
    }).length;
    var pcycle = productCycleStats(allCycleProjects());

    var risks = collectRisks();
    var keyRisks = risks.filter(function (r) { return r.kind === '重点'; });
    var wbsRisks = risks.filter(function (r) { return r.kind === 'WBS'; });

    var keyList = c.keyActive.slice().sort(function (a, b) {
      var ma = monthKeyOf(displayPlanOf(a)) || '9999-99', mb = monthKeyOf(displayPlanOf(b)) || '9999-99';
      if (ma !== mb) return ma.localeCompare(mb);
      var rank = function (k) {
        var sk = displayStatus(k).key;
        return sk === 'delay' ? 0 : sk === 'risk' ? 1 : sk === 'active' ? 2 : 3;
      };
      var ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      var pa = (a.priority || 'P9'), pb = (b.priority || 'P9');
      if (pa !== pb) return pa.localeCompare(pb);
      return String(displayPlanOf(a) || '').localeCompare(String(displayPlanOf(b) || ''));
    });

    var overviewNextHtml = function (st) {
      if (!st || !st.next) return '';
      var nv = latestTaskView(st.next._views || []);
      return '<span class="mr-next"><i>下一任务</i>' + esc(st.next.name) + ' · ' + fmt(st.next.end || st.next.start) +
        (nv ? ' · <span class="delay-next">变更：' + fmt(nv.end) + '</span>' : '') + '</span>';
    };
    var keyProgressRow = function (k, i) {
      var w = wbsFor(k.name);
      var st = w ? wbsStats(w) : null;
      var risk = keyRiskInfo(k);
      var d = leftDays(k);
      var row = '<div class="mini-row key-row" data-act="open-key" data-id="' + k.id + '" style="cursor:pointer">';
      row += '<span class="mr-idx">' + pad(i + 1) + '</span>';
      var effKeyPlan = displayPlanOf(k);
      row += ovMonthHtml(effKeyPlan);
      row += '<div class="mr-main"><div class="mr-name">' + esc(k.name) + typeTag(k.type) + personTag(k.owner) +
        (k.priority ? tag(k.priority, k.priority === 'P0' ? 'rust' : k.priority === 'P1' ? 'amber' : 'gray') : '') + '</div>';
      row += '<div class="mr-sub"><span class="mr-sub-base">' + (st ? 'WBS ' + st.pct + '% · ' + st.done + '/' + st.total + ' 任务' : esc(k.phase || '未建立 WBS')) + '</span>' +
        overviewNextHtml(st) + '</div>';
      if (st) {
        row += '<div class="kc-prog" style="margin-top:7px"><div class="bar thin"><i class="' + (st.late ? 'delay' : '') + '" style="width:' + st.pct + '%"></i></div><b style="font-size:10px;color:var(--faint)">' + st.pct + '%</b></div>';
      }
      row += '</div>';
      row += '<div class="mr-right"><div class="ov-statusline">' + stateChip(k) + '<span class="plan-chip">计划完成 ' + fmt(displayPlanOf(k)) + '</span></div>' +
        delayPlanLines(k) +
        '<span class="mr-days ' + (risk ? 'hot' : '') + '">' + (d == null ? '' : (d < 0 ? '延期 ' + Math.abs(d) + ' 天' : '剩 ' + d + ' 天')) + '</span></div>';
      row += '</div>';
      return row;
    };

    var riskRow = function (r, i) {
      var daysTxt = r.days == null ? '—' : (r.days < 0 ? '延期 ' + Math.abs(r.days) + ' 天' : '剩 ' + r.days + ' 天');
      var isWbs = r.kind === 'WBS';
      var statusChip = isWbs ? (r.days != null && r.days >= 0 ? chip('risk', '延期风险') : chip('delay', '延期')) : stateChip({ status: r.status, done: r.done, plan: r.plan });
      var planLabel = isWbs ? '计划结束 ' : '计划完成 ';
      var title;
      if (isWbs) {
        title = '<span class="wbs-task">' + esc(r.task || r.name) + '</span>' +
          '<span class="wbs-product">（' + esc(r.name) + '）</span>' +
          personTag(r.owner || '—');
      } else {
        title = esc(r.name) + (r.type ? typeTag(r.type) : '') + (r.owner ? personTag(r.owner) : '') +
          (r.priority ? tag(r.priority, r.priority === 'P0' ? 'rust' : r.priority === 'P1' ? 'amber' : 'gray') : '');
      }
      var delayLines = isWbs ? taskDelayPlanLines(r.delayViews) : delayPlanLinesFromList(r.delayRecords);
      return '<div class="mini-row key-row" data-act="' + r.act + '" data-id="' + esc(r.id) + '" style="cursor:pointer">' +
        '<span class="mr-idx">' + pad((i || 0) + 1) + '</span>' + ovMonthHtml(r.plan) +
        '<div class="mr-main"><div class="mr-name">' + title + '</div></div>' +
        '<div class="mr-right"><div class="ov-statusline">' + statusChip + '<span class="plan-chip">' + planLabel + fmt(r.plan) + '</span></div>' + delayLines +
        '<span class="mr-days hot">' + daysTxt + '</span></div></div>';
    };
    var keyById = {};
    D.keyProjects.forEach(function (k) { keyById[k.id] = k; });
    var keyRiskHtml = keyRisks.map(function (r, i) {
      var k = keyById[r.id] || D.keyProjects.filter(function (x) { return x.name === r.name; })[0];
      return k ? keyProgressRow(k, i) : riskRow(r, i);
    }).join('');
    var emptyGroup = '<div class="empty"><b>当前没有相关风险项</b></div>';

    var h = '';
    h += '<div class="overview-hero" data-act="goto-pool">';
    h += '<div class="oh-l"><h2>总项目池</h2></div>';
    h += '<div class="oh-r">';
    h += '<div><span>项目总数</span><b>' + D.pool.length + '<em>项</em></b></div>';
    h += '<div><span>已完成</span><b>' + poolDone + '<em>项</em></b></div>';
    h += '<div><span>完成率</span><b>' + poolRate + '<em>%</em></b></div>';
    h += '</div></div>';

    h += '<div class="kpis overview-kpis">';
    h += kpi('重点项目总数', keyTotal, '项', 'info', '01', '占项目池 ' + keyTotal + ' / ' + D.pool.length + ' · ' + pct(keyTotal, D.pool.length) + '%', 'goto-key', '', '', '');
    h += kpi('未完成', keyOpen, '项', 'warm', '02', '占重点项目 ' + pct(keyOpen, keyTotal) + '%', 'goto-key', '', '', 'open');
    h += kpi('延期风险项目总数', keyWindow, '项', 'ok', '03', '7 天内到期 ' + keyWindow + ' 项', 'goto-key', 'risk', '');
    h += kpi('已延期项目总数', keyDelayed, '项', 'warn', '04', '占重点项目 ' + pct(keyDelayed, keyTotal) + '%', 'goto-key', 'delay', '');
    h += kpi('本月重点关注', keyMonth, '项', 'mute', '05', '本月 WBS 任务 ' + monthTasks.length + ' 条', 'goto-key', '', 'current');
    h += kpi('平均开发周期', pcycle.avg, '天', 'info', '06', '最长 ' + (pcycle.max == null ? '—' : pcycle.max + ' 天') + ' · 最短 ' + (pcycle.min == null ? '—' : pcycle.min + ' 天'), 'open-product-cycle');
    h += '</div>';

    h += '<div class="ov-month-row">' + renderOvMonthPanel() + '<div class="ov-type-col">' + renderProductCyclePanel() + renderOvTypePanel() + '</div></div>';
    h += '<div class="ov-top-row">' + renderOverviewCalendar() + '<div class="ov-right-col">' + renderOverviewMapPanel() + renderMonthlyWbsProgressPanel() + '</div></div>';
    h += '<div class="grid-2">';
    h += '<div class="panel"><div class="panel-head"><div class="ph-l"><h3>重点项目推进</h3><span class="ph-sub">仅展示未完成 · 共 ' + keyList.length + ' 项 · 滚动查看全部</span></div><button class="panel-link" data-nav="key">全部重点项目 →</button></div><div class="panel-body tight"><div class="key-scroll">';
    if (!keyList.length) h += '<div class="empty"><b>暂无未完成重点项目</b></div>';
    keyList.forEach(function (k, i) {
      h += keyProgressRow(k, i);
    });
    h += '</div></div></div>';

    h += '<div class="panel"><div class="panel-head"><div class="ph-l"><h3>风险与预警</h3><span class="ph-sub">按延期天数排序</span></div>';
    h += '<div class="risk-tools"><div class="risk-tabs"><button class="on" data-risk-dim="key">重点项目</button><button data-risk-dim="wbs">WBS</button></div><span class="risk-count" id="riskCount">' + keyRisks.length + ' 项</span></div></div>';
    h += '<div class="panel-body tight"><div class="risk-group" data-risk-dim="key" data-count="' + keyRisks.length + '">';
    h += keyRisks.length ? keyRiskHtml : emptyGroup;
    h += '</div><div class="risk-group" data-risk-dim="wbs" data-count="' + wbsRisks.length + '" hidden>';
    h += wbsRisks.length ? wbsRisks.map(riskRow).join('') : emptyGroup;
    h += '</div></div></div>';
    h += '</div>';

    return h;
  }

  function kpi(label, value, unit, tone, idx, foot, act, only, month, done) {
    var attr = act ? ' data-act="' + act + '" data-keyonly="' + (only || '') + '" data-keymonth="' + (month || '') + '" data-keydone="' + (done || '') + '"' : '';
    return '<div class="kpi ' + tone + '"' + attr + '><div class="k-top"><span class="k-label">' + label + '</span><span class="k-idx">' + idx + '</span></div>' +
      '<div class="k-value"><b>' + value + '</b><i>' + unit + '</i></div><div class="k-foot">' + foot + '</div></div>';
  }

  function colorCycleStats() {
    var list = D.colors.filter(function (c) { return c.done === '已完成' && c.request && c.finish; })
      .map(function (c) { return diffDays(c.request, c.finish); }).filter(function (n) { return n != null && n >= 0; });
    if (!list.length) return { avg: '—', min: null, max: null };
    return {
      avg: Math.round(list.reduce(function (a, b) { return a + b; }, 0) / list.length),
      min: Math.min.apply(null, list),
      max: Math.max.apply(null, list)
    };
  }
  function avgProjectCycle(list) {
    var vals = (list || []).filter(function (p) {
      var start = projectStartDate(p) || p.founded;
      return p.done === '已完成' && start && p.actual;
    }).map(function (p) { return diffDays(projectStartDate(p) || p.founded, p.actual); })
      .filter(function (n) { return n != null && n >= 0; });
    if (!vals.length) return '—';
    return Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length);
  }

  function wbsProjectMeta(name) {
    var all = D.keyProjects.concat(D.pool);
    for (var i = 0; i < all.length; i++) {
      var w = wbsFor(all[i].name);
      if (w && w.name === name) return all[i];
    }
    return null;
  }

  function wbsOrderMeta(w) {
    var st = wbsStats(w);
    var meta = wbsProjectMeta(w.name);
    var done = meta ? (meta.done === '已完成' || meta.status === '取消') : (st.total > 0 && st.done === st.total);
    var end = meta && meta.plan ? meta.plan : (st.tasks.map(function (t) { return t.end; }).filter(Boolean).sort().pop() || null);
    return { done: done ? 1 : 0, end: end || '9999-99-99', pri: w.priority || (meta && meta.priority) || 'P9' };
  }

  function sortWbsProjects(list) {
    return list.slice().sort(function (a, b) {
      var x = wbsOrderMeta(a), y = wbsOrderMeta(b);
      if (x.done !== y.done) return x.done - y.done;
      if (x.end !== y.end) return x.end.localeCompare(y.end);
      if (x.pri !== y.pri) return x.pri.localeCompare(y.pri);
      return a.name.localeCompare(b.name, 'zh');
    });
  }

  function collectRisks() {
    var risks = [];
    var riskyKey = {};
    var wbsDelayCache = {};
    D.keyProjects.forEach(function (k) {
      if (k.done === '已完成' || k.status === '取消') return;
      var info = keyRiskInfo(k);
      if (info) {
        riskyKey[k.name] = true;
        risks.push({
          kind: '重点', name: k.name, sub: k.phase || '重点项目',
          days: info.days == null ? -1 : info.days,
          plan: k.plan, type: k.type, owner: k.owner, priority: k.priority,
          status: k.status, done: k.done, delayRecords: delayRecordsOf(k),
          act: 'open-key', id: k.id
        });
      }
    });
    D.pool.forEach(function (p) {
      if (p.done === '已完成' || ['取消', '暂停', '未开展'].indexOf(p.status) >= 0) return;
      if (riskyKey[p.name]) return;
      var d = leftDays(p);
      if (p.status === '延期' || (d != null && d <= 7)) {
        risks.push({
          kind: '项目池', name: p.name, sub: p.phase || p.type,
          days: d == null ? -1 : d,
          plan: p.plan, type: p.type, owner: p.owner, priority: p.priority,
          status: p.status, done: p.done, delayRecords: delayRecordsOf(p),
          act: 'open-pool', id: p.id
        });
      }
    });
    D.wbs.forEach(function (w) {
      var meta = wbsProjectMeta(w.name);
      var dm = wbsDelayCache[w.name] || (wbsDelayCache[w.name] = w ? delayedTaskMap(w.name) : {});
      flattenWbs(w).map(taskEff).forEach(function (t) {
        var dviews = dm[t.taskKey] || [];
        var et = enrichTaskStatus(t, dviews, meta);
        if (et.done === '已完成' || !et._statusEnd || !et.milestone) return;
        var d = diffDays(TODAY, et._statusEnd);
        if (!taskLate(et) && !(d != null && d >= 0 && d <= 7)) return;
        risks.push({
          kind: 'WBS', name: w.name, sub: t.name + ' · ' + t.phase,
          task: t.name, phase: t.phase,
          days: d == null ? -1 : d, plan: t.end,
          type: meta ? meta.type : '', owner: meta ? meta.owner : '',
          priority: w.priority || (meta ? meta.priority : ''),
          status: '延期', done: t.done, delayViews: dviews,
          act: 'goto-wbs', id: w.name
        });
      });
    });
    D.outsourcing.forEach(function (o) {
      if (!o.adopted && o.planAdopt && o.planAdopt < TODAY) {
        risks.push({
          kind: '外协', name: o.name, sub: o.progress + ' · ' + o.supplier,
          days: diffDays(TODAY, o.planAdopt), plan: o.planAdopt,
          type: o.ptype, owner: '', priority: '', status: '正常', done: o.adopted ? '已完成' : '未完成',
          act: 'open-out', id: o.id
        });
      }
    });
    return risks.sort(function (a, b) { return a.days - b.days; });
  }

  /* ---------------- 页面：年度 MAP ---------------- */
  function mapKeyState(k) {
    if (k.status === '取消') return 'cancel';
    if (k.status === '暂停') return 'paused';
    if (k.done === '已完成') return 'done';
    if (delayChangeCountOf(k) > 0) return 'delay';
    var info = keyRiskInfo(k);
    if (info && info.kind === 'delay') return 'delay';
    if (info && info.kind === 'window') return 'risk';
    if (k.status === '未开展') return 'planned';
    return 'active';
  }

  function mapDelayInfo(k) {
    if (!k || k.done === '已完成') return null;
    var recs = plannedChangeRecs(k).filter(function (r) { return changeTypeOfRec(r) === '延期'; });
    if (!recs.length) return null;
    var last = null;
    recs.forEach(function (r) { if (!last || (+r.seq || 0) >= (+last.seq || 0)) last = r; });
    return { plan: last.plan, count: recs.length };
  }
  function mapPrimaryMonth(k, byActual) {
    if (byActual && k.done === '已完成' && k.actual) return monthKeyOf(k.actual);
    return monthKeyOf(displayPlanOf(k));
  }

  function viewMap() {
    var st = state.map;
    var q = (st.q || '').toLowerCase();
    var TYPE_ORDER = ['原料替代', '性能优化', '呆滞料处理', '新产品开发', '行业应用/大客户', '配件'];
    var TYPE_HEX = {
      '新产品开发': '#0078D4', '性能优化': '#8764B8', '原料替代': '#107C10',
      '行业应用/大客户': '#CA5010', '配件': '#8A8886', '呆滞料处理': '#8E562E'
    };
    var allTypes = uniq(D.keyProjects.map(function (k) { return k.type; })).sort(function (a, b) {
      var ia = TYPE_ORDER.indexOf(a), ib = TYPE_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });

    var doneSel = msList(st.done);
    var monthSel = msList(st.month);
    var byActualForDone = doneSel.indexOf('done') >= 0;
    var months = D.meta.months.slice();
    if (!state.year && months.length) {
      var lastKey = months[months.length - 1].key;
      var maxKey = lastKey;
      D.keyProjects.forEach(function (k) {
        var mk = byActualForDone && k.done === '已完成' && k.actual ? monthKeyOf(k.actual) : monthKeyOf(displayPlanOf(k));
        if (mk && mk > maxKey) maxKey = mk;
        var di = mapDelayInfo(k);
        if (di) {
          var dmk = monthKeyOf(di.plan);
          if (dmk && dmk > maxKey) maxKey = dmk;
        }
      });
      if (maxKey > lastKey) {
        var ey = +lastKey.slice(0, 4), em = +lastKey.slice(5, 7);
        var ty = +maxKey.slice(0, 4), tm = +maxKey.slice(5, 7);
        while (ey < ty || (ey === ty && em < tm)) {
          em++;
          if (em > 12) { em = 1; ey++; }
          var key = ey + '-' + pad(em);
          months.push({ key: key, label: key.replace('-', '.'), year: ey, short: em + '月', cn: ey + '年' + em + '月' });
        }
      }
    }
    var firstMonthKey = months.length ? months[0].key : '2026-01';
    var list = D.keyProjects.filter(function (k) {
      var mainPlan = displayPlanOf(k);
      var di = mapDelayInfo(k);
      var hasInWindow = (mainPlan && mainPlan.slice(0, 7) >= firstMonthKey) || (di && di.plan && String(di.plan).slice(0, 7) >= firstMonthKey);
      if (!state.year && !hasInWindow) return false;
      if (!msHas(k.type, st.type)) return false;
      if (!msHas(k.priority || '', st.pri)) return false;
      if (!msHas(displayStatus(k).key, st.status)) return false;
      if (!msDoneMatch(k.done, st.done)) return false;
      if (q && (k.name + ' ' + k.owner + ' ' + k.type + ' ' + (k.note || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });

    if (monthSel.length) {
      list = list.filter(function (k) {
        var mk = mapPrimaryMonth(k, byActualForDone);
        if (mk && monthSel.indexOf(mk) >= 0) return true;
        var di = mapDelayInfo(k);
        if (!di) return false;
        var dmk = monthKeyOf(di.plan);
        return !!(dmk && monthSel.indexOf(dmk) >= 0);
      });
    }
    var hasUndef = !monthSel.length && list.some(function (k) {
      var mk = mapPrimaryMonth(k, byActualForDone);
      if (!mk) return true;
      if (months.some(function (m) { return m.key === mk; })) return false;
      return !state.year;
    });
    var curIdx = months.findIndex(function (m) { return m.label.replace('.', '-') === currentMonthKey(); });
    var keyOpen = D.keyProjects.filter(function (k) { return k.done !== '已完成' && k.status !== '取消'; }).length;
    var keyRiskN = D.keyProjects.filter(keyRiskInfo).length;

    var mapPlanTitle = state.year ? state.year + '年重点项目规划' : '所有重点项目规划';
    var h = '<div class="page-head"><div><h2>' + mapPlanTitle + '</h2>';
    h += '</div>';
    h += '<div class="head-meta"><div><span>重点项目</span><b>' + D.keyProjects.length + '</b></div><div><span>未完成</span><b>' + keyOpen + '</b></div><div><span>延期与风险</span><b>' + keyRiskN + '</b></div><div><span>平均开发周期</span><b>' + productCycleStats(D.keyProjects).avg + ' 天</b></div></div></div>';

    h += '<div class="map-toolbar">';
    h += '<div class="field no-caret"><input id="map-q" type="search" placeholder="搜索项目 / 负责人" value="' + esc(st.q) + '"></div>';
    h += multiField('map-type', '全部类型', allTypes.map(function (t) { return [t, t]; }), st.type);
    h += multiField('map-status', '全部状态', [['active', '正常'], ['risk', '延期风险'], ['delay', '延期'], ['planned', '未开展'], ['paused', '暂停'], ['cancel', '取消']], st.status);
    h += multiField('map-pri', '全部优先级', [['P0', 'P0'], ['P1', 'P1'], ['P2', 'P2']], st.pri);
    h += multiField('map-done', '全部完成情况', [['done', '已完成'], ['open', '未完成']], st.done);
    h += multiField('map-month', '全部月份', months.map(function (m) { return [m.key, m.label]; }), st.month);
    h += resetBtn('map');
    h += '<span class="count-pill">显示 <b>' + list.length + '</b> / ' + D.keyProjects.length + '</span>';
    h += '<div class="legend" style="margin-left:auto"><span><i class="lg-kdone"></i>已完成</span><span><i class="lg-kactive"></i>进行中</span><span><i class="lg-krisk"></i>延期风险</span><span><i class="lg-kdelay"></i>延期</span><span><i class="lg-kplanned"></i>未开展</span><span><i class="lg-kpaused"></i>暂停 / 取消</span></div>';
    h += '</div>';

    var rows = allTypes.map(function (t) {
      var items = list.filter(function (k) { return k.type === t; });
      return { type: t, items: items };
    }).filter(function (g) { return g.items.length; });

    if (!rows.length) {
      h += '<div class="panel"><div class="empty"><b>没有匹配的重点项目</b>调整筛选条件试试</div></div>';
    } else {
      var yearGroups = [];
      months.forEach(function (m, mi) {
        var yy = m.key ? m.key.slice(0, 4) : String(m.year);
        var last = yearGroups[yearGroups.length - 1];
        if (last && last.year === yy) last.span++;
        else yearGroups.push({ year: yy, start: mi + 2, span: 1 });
      });
      var gridCols = '148px repeat(' + months.length + ',minmax(102px,1fr))' + (hasUndef ? ' 92px' : '');
      var gridMin = 148 + months.length * 102 + (hasUndef ? 92 : 0);
      h += '<div class="map-shell"><div class="map-grid kg-grid' + (hasUndef ? ' with-undef' : '') + '" style="grid-template-columns:' + gridCols + ';min-width:' + gridMin + 'px">';
      h += '<div class="map-corner">开发类型 / 月份</div>';
      yearGroups.forEach(function (g, gi) {
        h += '<div class="map-year' + (gi ? ' y27' : '') + '" style="grid-column:' + g.start + ' / span ' + g.span + '">' + esc(g.year) + '</div>';
      });
      if (hasUndef) h += '<div class="map-undef" style="grid-column:' + (months.length + 2) + ';grid-row:1 / 3">窗口外 / 待定</div>';
      months.forEach(function (m, i) {
        h += '<div class="map-mh ' + ((i + 1) % 3 === 0 ? 'q-end ' : '') + (i === curIdx ? 'now' : '') + '" style="grid-column:' + (i + 2) + ';grid-row:2">' + m.short + (i === curIdx ? '<em>本月</em>' : '') + '</div>';
      });

      rows.forEach(function (g, gi) {
        var r = gi + 3;
        h += '<div class="map-type" style="grid-row:' + r + ';box-shadow:inset 3px 0 0 ' + (TYPE_HEX[g.type] || '#8A8886') + '"><b>' + esc(g.type) + '</b><em>共 ' + g.items.length + ' 项</em></div>';
        var cells = months.map(function () { return []; });
        var undef = [];
        g.items.slice().sort(function (a, b) {
          var ra = a.done === '已完成' ? 2 : (keyRiskInfo(a) ? 0 : 1);
          var rb = b.done === '已完成' ? 2 : (keyRiskInfo(b) ? 0 : 1);
          if (ra !== rb) return ra - rb;
          var pa = a.priority || 'P9', pb = b.priority || 'P9';
          if (pa !== pb) return pa.localeCompare(pb);
          return a.name.localeCompare(b.name, 'zh');
        }).forEach(function (k) {
          var mk = mapPrimaryMonth(k, byActualForDone);
          var ci = mk ? months.findIndex(function (m) { return m.key === mk; }) : -1;
          if (ci >= 0 && (!monthSel.length || monthSel.indexOf(months[ci].key) >= 0)) cells[ci].push(k);
          else if (!monthSel.length && ci < 0 && (!state.year || !displayPlanOf(k))) undef.push(k);
          var di = mapDelayInfo(k);
          if (di) {
            var dmk = monthKeyOf(di.plan);
            var dci = dmk ? months.findIndex(function (m) { return m.key === dmk; }) : -1;
            if (dci >= 0 && (!monthSel.length || monthSel.indexOf(months[dci].key) >= 0)) cells[dci].push({ clone: true, k: k, count: di.count, plan: di.plan });
          }
        });
        cells.forEach(function (items, ci) {
          h += '<div class="map-cell ' + ((ci + 1) % 3 === 0 ? 'q-end ' : '') + (ci === curIdx ? 'now' : '') + '" data-maptype="' + esc(g.type) + '" data-month="' + esc(months[ci].label) + '" style="grid-row:' + r + ';grid-column:' + (ci + 2) + '">';
          items.forEach(function (it) {
            h += (it && it.clone) ? mapDelayChip(it.k, it.count, it.plan) : mapChip(it);
          });
          h += '</div>';
        });
        if (hasUndef) {
          h += '<div class="map-cell" style="grid-row:' + r + ';grid-column:' + (months.length + 2) + '">';
          undef.forEach(function (it) { h += mapChip(it); });
          h += '</div>';
        }
      });
      h += '</div></div>';
    }

    var firstLabel = months.length ? months[0].label : '2026.01';
    var lastLabel = months.length ? months[months.length - 1].label : '2027.04';
    h += '<div class="map-foot"><span>提示：默认按最近一次时间变更后的计划完成时间落位（无时间变更则按原计划）；完成情况筛选包含“已完成”时，已完成项目按实际完成月份落位；有延期变更的项目在最近一次延期变更计划完成月份生成深红色底纹分身，右上角为延期次数角标，项目完成后分身消失；时间变更在最新计划完成时间前 7 天内显示延期风险，超过后显示延期。默认视图下计划时间早于 ' + firstLabel + ' 的重点项目不展示；未填写计划完成时间的项目归入“窗口外 / 待定”。</span><span>共 ' + D.keyProjects.length + ' 个重点项目 · 横向滚动查看 ' + firstLabel + ' — ' + lastLabel + '</span></div>';
    return h;
  }

  function mapChip(k) {
    var st = mapKeyState(k);
    var eff = effectivePlanOf(k);
    var dateTxt = eff ? fmt(eff) : '计划待定';
    var recs = plannedChangeRecs(k);
    var delayTxt = recs.length ? '\n' + recs.map(function (r) { return '第' + r.seq + '次变更-' + changeTypeOfRec(r) + '-' + fmt(r.plan); }).join(' / ') : '';
    var title = k.name + ' · ' + (k.type || '') + '\n负责人 ' + (k.owner || '—') +
      ' · 优先级 ' + (k.priority || '—') + '\n计划完成 ' + dateTxt + delayTxt +
      (k.done === '已完成' ? '\n已完成' + (k.actual ? '（实际 ' + fmt(k.actual) + '）' : '') : '');
    return '<button class="map-chip kg-chip ' + st + '" data-act="open-key" data-id="' + esc(k.id) + '" data-maptype="' + esc(k.type) + '" title="' + esc(title) + '">' +
      delayName((k.done === '已完成' ? '✓ ' : '') + k.name, k) +
      '<span class="map-chip-del" data-act="del-key" data-id="' + esc(k.id) + '" title="取消重点项目">×</span></button>';
  }

  function mapDelayChip(k, count, plan) {
    var recs = plannedChangeRecs(k).filter(function (r) { return changeTypeOfRec(r) === '延期'; }).slice().sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); });
    var tip = k.name + ' · 延期分身\n共 ' + count + ' 次延期变更\n延期后计划完成 ' + fmt(plan) +
      (recs.length ? '\n' + recs.map(function (r) { return '第' + r.seq + '次变更-延期-' + fmt(r.plan); }).join(' / ') : '');
    return '<button class="map-chip kg-chip delay-clone" data-act="open-key" data-id="' + esc(k.id) + '" data-delay-clone="1" title="' + esc(tip) + '">' +
      esc(k.name) + '<span class="map-clone-badge">' + (count > 99 ? '99+' : count) + '</span></button>';
  }

  function moveMapChip(id, type, label) {
    var k = D.keyProjects.filter(function (x) { return x.id === id; })[0];
    if (!k || k.type !== type) return;
    var parts = String(label).split('.');
    var newPlan = iso(lastWd(+parts[0], +parts[1]));
    var oldPlan = k.plan;
    if (oldPlan === newPlan) return;
    k.plan = newPlan;
    APP.mapPlan[k.name] = newPlan;
    var p = D.pool.filter(function (x) { return x.name === k.name; })[0];
    if (p) { p.plan = newPlan; APP.poolPatches[p.id] = cloneObj(p); }
    shiftWbsMonths(k.name, monthDelta(oldPlan, newPlan));
    appSave();
    var shell = document.querySelector('.map-shell');
    var shellLeft = shell ? shell.scrollLeft : 0, shellTop = shell ? shell.scrollTop : 0;
    var pageY = window.scrollY;
    render();
    var shell2 = document.querySelector('.map-shell');
    if (shell2) { shell2.scrollLeft = shellLeft; shell2.scrollTop = shellTop; }
    window.scrollTo(0, pageY);
    toast('已移动到 ' + label + '，WBS 任务排期已同步');
  }

  function parseCsvRows(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    var rows = [], row = [], cur = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else {
        if (ch === '"') q = true;
        else if (ch === ',') { row.push(cur); cur = ''; }
        else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
        else if (ch !== '\r') cur += ch;
      }
    }
    row.push(cur);
    if (row.length > 1 || String(row[0]).trim()) rows.push(row);
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
  }
  function normImportDate(v) {
    var s = String(v || '').trim();
    if (!s) return '';
    var m = s.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    return m ? m[1] + '-' + pad(m[2]) + '-' + pad(m[3]) : '';
  }
  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      if (document.querySelector('script[src="' + url + '"]')) { resolve(); return; }
      var s = document.createElement('script');
      s.src = url; s.onload = resolve; s.onerror = function () { reject(new Error('加载组件失败')); };
      document.head.appendChild(s);
    });
  }
  function decodeTextBuf(buf) {
    var bytes = new Uint8Array(buf);
    var txt = '';
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) { try { return new TextDecoder('utf-16le').decode(buf); } catch (e) {} }
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) { try { return new TextDecoder('utf-16be').decode(buf); } catch (e) {} }
    try { txt = new TextDecoder('utf-8').decode(buf); } catch (e) {}
    if (!txt || txt.indexOf('\uFFFD') >= 0) { try { txt = new TextDecoder('gbk').decode(buf); } catch (e) {} }
    return txt;
  }
  function rowsFromText(text) {
    return String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
      if (l.indexOf(',') >= 0) return parseCsvRows(l)[0] || [];
      if (l.indexOf('\t') >= 0) return l.split(/\t+/);
      if (/\s{2,}/.test(l)) return l.split(/\s{2,}/);
      return l.split(/\s+/);
    });
  }
  function handleImportFile(f, onRows) {
    var ext = (f.name.split('.').pop() || '').toLowerCase();
    var finish = function (rows) {
      rows = (rows || []).filter(function (r) { return r.some(function (c) { return String(c).trim(); }); });
      if (!rows.length) { toast('未识别到可导入的数据，请确认文件内容'); return; }
      if (typeof onRows === 'function') { onRows(rows); return; }
      openImportPreview(rows);
    };
    if (ext === 'csv' || ext === 'txt') {
      var r = new FileReader();
      r.onload = function () { finish(parseCsvRows(decodeTextBuf(r.result))); };
      r.readAsArrayBuffer(f);
    } else if (ext === 'xlsx' || ext === 'xls' || ext === 'xlsm') {
      toast('正在解析 Excel…');
      var parseExcel = function () {
        var r = new FileReader();
        r.onload = function () {
          try {
            var wb = XLSX.read(new Uint8Array(r.result), { type: 'array' });
            var ws = wb.Sheets[wb.SheetNames[0]];
            finish(XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }));
          } catch (err) { toast('Excel 解析失败：' + err.message); }
        };
        r.readAsArrayBuffer(f);
      };
      if (window.XLSX) parseExcel();
      else loadScript('assets/xlsx.full.min.js').then(parseExcel).catch(function () { loadScript('https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js').then(parseExcel).catch(function () { toast('Excel 解析组件加载失败'); }); });
    } else if (ext === 'pdf') {
      toast('正在解析 PDF…');
      loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js').then(function () {
        if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        var r = new FileReader();
        r.onload = function () {
          pdfjsLib.getDocument({ data: new Uint8Array(r.result) }).promise.then(function (pdf) {
            var texts = [];
            var next = function (p) {
              if (p > pdf.numPages) { finish(rowsFromText(texts.join('\n'))); return; }
              pdf.getPage(p).then(function (page) {
                page.getTextContent().then(function (tc) {
                  var cur = '';
                  tc.items.forEach(function (it) { cur += it.str; cur += it.hasEOL ? '\n' : ' '; });
                  texts.push(cur);
                  next(p + 1);
                });
              });
            };
            next(1);
          }).catch(function () { toast('PDF 解析失败'); });
        };
        r.readAsArrayBuffer(f);
      }).catch(function () { toast('PDF 解析组件加载失败，请联网'); });
    } else if (['png', 'jpg', 'jpeg', 'bmp', 'webp'].indexOf(ext) >= 0) {
      toast('正在识别图片文字…');
      loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js').then(function () {
        Tesseract.recognize(f, 'chi_sim+eng').then(function (res) {
          finish(rowsFromText(res && res.data ? res.data.text : ''));
        }).catch(function () { toast('图片识别失败'); });
      }).catch(function () { toast('图片识别组件加载失败，请联网'); });
    } else {
      toast('不支持的文件类型，请使用 Excel / CSV / PDF / 图片');
    }
  }
  function openImportPicker() {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.csv,.txt,.xls,.xlsx,.xlsm,.pdf,.png,.jpg,.jpeg,.bmp,.webp';
    inp.style.display = 'none'; inp.id = 'importFileInput';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (f) handleImportFile(f);
      setTimeout(function () { if (inp.parentNode) inp.parentNode.removeChild(inp); }, 2000);
    });
    inp.click();
  }
  function openImportPreview(rows) {
    var headerRow = -1;
    for (var hi = 0; hi < Math.min(rows.length, 8); hi++) {
      var joined = rows[hi].map(function (c) { return String(c || '').replace(/\s+/g, ''); });
      if (joined.some(function (c) { return c.indexOf('项目名称') >= 0 || /^(项目名|产品名称|项目|名称)$/.test(c); })) { headerRow = hi; break; }
    }
    var headers = headerRow >= 0 ? rows[headerRow].map(function (h) { return String(h).replace(/\s+/g, ''); }) : [];
    function findIdx(test) { for (var i = 0; i < headers.length; i++) { if (test(headers[i])) return i; } return -1; }
    var idx = {
      name: findIdx(function (h) { return h.indexOf('项目名称') >= 0 || /^(项目名|产品名称|项目|名称)$/.test(h); }),
      type: findIdx(function (h) { return h.indexOf('产品开发类型') >= 0 || h === '类型'; }),
      status: findIdx(function (h) { return h.indexOf('项目状态') >= 0 || h === '状态'; }),
      owner: findIdx(function (h) { return h.indexOf('项目成员') >= 0 || h.indexOf('负责人') >= 0; }),
      plan: findIdx(function (h) { return h.indexOf('计划完成') >= 0; }),
      priority: findIdx(function (h) { return h.indexOf('优先级') >= 0; }),
      months: findIdx(function (h) { return h.indexOf('周期') >= 0; }),
      anchorDate: findIdx(function (h) { return h.indexOf('锚点完成日期') >= 0 || h.indexOf('锚定完成日期') >= 0; }),
      anchor: findIdx(function (h) { return h.indexOf('锚点任务') >= 0 || h.indexOf('锚定任务') >= 0; }),
      isKey: findIdx(function (h) { return h.indexOf('年度重点项目') >= 0; }),
      genWbs: findIdx(function (h) { return h.indexOf('WBS任务清单') >= 0; }),
      note: findIdx(function (h) { return h.indexOf('备注') >= 0; })
    };
    var dataRows = headerRow >= 0 ? rows.slice(headerRow + 1) : rows.slice();
    if (idx.name < 0) {
      var colN = dataRows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
      var best = 0, bestScore = -1;
      for (var c = 0; c < colN; c++) {
        var score = 0;
        dataRows.forEach(function (r) {
          var v = String(r[c] == null ? '' : r[c]).trim();
          if (!v || /^\d+(\.\d+)?$/.test(v)) return;
          score += Math.min(v.length, 30);
          if (/[\u4e00-\u9fa5A-Za-z]/.test(v)) score += 3;
        });
        if (score > bestScore) { bestScore = score; best = c; }
      }
      idx.name = best;
      if (headerRow < 0 && best === 0) {
        idx.type = 1; idx.status = 2; idx.owner = 3; idx.plan = 4; idx.priority = 5;
        idx.months = 6; idx.anchorDate = 8; idx.anchor = 7; idx.isKey = 9; idx.genWbs = 10; idx.note = 11;
      }
    }
    var items = dataRows.map(function (r) {
      var get = function (k) { var ix = idx[k]; return ix >= 0 ? String(r[ix] == null ? '' : r[ix]).trim() : ''; };
      var type = get('type') || '新产品开发';
      if (PROJECT_TYPES.indexOf(type) < 0) type = '新产品开发';
      var plan = normImportDate(get('plan'));
      var monthsRaw = get('months').match(/[46]/);
      var months = monthsRaw ? monthsRaw[0] : '';
      var anchorRaw = get('anchor').match(/([1-5])\.(\d)/);
      var anchor = anchorRaw ? anchorRaw[1] + '.' + anchorRaw[2] : '';
      var anchorDate = normImportDate(get('anchorDate'));
      if (plan && !anchorDate) anchorDate = plan;
      if (plan && !anchor) anchor = '5.4';
      var truthy = function (v) { return /^(是|y|yes|true|1|√|✓)$/i.test(String(v || '').trim()); };
      return {
        name: get('name'), type: type, status: get('status') || '未开展', owner: get('owner'),
        plan: plan, priority: get('priority'), months: months, anchor: anchor, anchorDate: anchorDate,
        isKey: truthy(get('isKey')), genWbs: truthy(get('genWbs')), note: get('note')
      };
    }).filter(function (x) { return x.name && x.name.indexOf('项目名称') < 0 && /[\u4e00-\u9fa5A-Za-z]/.test(x.name); });
    if (!items.length) { toast('未识别到项目名称列或数据为空'); return; }

    function sel(field, val, opts) {
      return '<select class="imp-inp" data-field="' + field + '">' + opts.map(function (o) {
        return '<option value="' + esc(o) + '"' + (val === o ? ' selected' : '') + '>' + esc(o) + '</option>';
      }).join('') + '</select>';
    }
    var typeOpts = PROJECT_TYPES;
    var statusOpts = ['正常', '未开展', '暂停', '取消'];
    var monthOpts = ['', '4', '6'];
    var anchorOpts = ['', '1.4', '2.6', '3.2', '4.2', '5.4'];
    var priOpts = ['', 'P0', 'P1', 'P2'];
    var boolOpts = ['否', '是'];
    var h = '<div class="imp-bar"><span>共识别 <b>' + items.length + '</b> 个项目，请确认各维度后点击保存导入。</span><button type="button" class="btn" data-imp-template>下载 CSV 模板</button></div>';
    h += '<div class="imp-wrap"><table class="tbl imp-tbl"><thead><tr><th>导入</th><th>项目名称</th><th>产品开发类型</th><th>项目状态</th><th>项目成员</th><th>计划完成时间</th><th>优先级</th><th>WBS周期</th><th>锚点任务</th><th>锚点完成日期</th><th>年度重点项目</th><th>WBS任务清单</th><th>备注</th></tr></thead><tbody>';
    items.forEach(function (it) {
      h += '<tr>';
      h += '<td><input type="checkbox" class="imp-sel" checked></td>';
      h += '<td><input class="imp-inp imp-name" data-field="name" value="' + esc(it.name) + '"></td>';
      h += '<td>' + sel('type', it.type, typeOpts) + '</td>';
      h += '<td>' + sel('status', it.status, statusOpts) + '</td>';
      h += '<td><input class="imp-inp" data-field="owner" value="' + esc(it.owner) + '"></td>';
      h += '<td><input class="imp-inp" type="date" data-field="plan" value="' + esc(it.plan) + '"></td>';
      h += '<td>' + sel('priority', it.priority, priOpts) + '</td>';
      h += '<td>' + sel('months', it.months, monthOpts) + '</td>';
      h += '<td>' + sel('anchor', it.anchor, anchorOpts) + '</td>';
      h += '<td><input class="imp-inp" type="date" data-field="anchorDate" value="' + esc(it.anchorDate) + '"></td>';
      h += '<td>' + sel('isKey', it.isKey ? '是' : '否', boolOpts) + '</td>';
      h += '<td>' + sel('genWbs', it.genWbs ? '是' : '否', boolOpts) + '</td>';
      h += '<td><input class="imp-inp" data-field="note" value="' + esc(it.note) + '"></td>';
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="form-actions" style="margin-top:12px"><button type="button" class="btn" data-modal-close>取消</button><button type="button" class="btn primary" data-imp-save>保存导入</button></div>';
    openModal('批量导入项目', h);
    var modal = document.querySelector('.modal'); if (modal) modal.classList.add('wide');
    $$('#modalBody [data-imp-template]').forEach(function (b) { b.addEventListener('click', downloadImportTemplate); });
    $$('#modalBody [data-imp-save]').forEach(function (b) { b.addEventListener('click', saveImportedProjects); });
    var all = $('#modalBody .imp-sel-all');
  }
  function downloadImportTemplate() {
    var csv = '\uFEFF项目名称,产品开发类型,项目状态,项目成员,计划完成时间,优先级,WBS项目周期,WBS锚点任务,锚点完成日期,年度重点项目,WBS任务清单生成,备注\n示例项目,新产品开发,未开展,张三,2027-03-31,P1,6,5.4,2027-03-31,是,是,示例导入\n';
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = '批量导入项目模板.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function saveImportedProjects() {
    var trs = $$('#modalBody .imp-tbl tbody tr');
    var added = 0, skipped = 0, addedNames = {};
    trs.forEach(function (tr) {
      var chk = tr.querySelector('.imp-sel');
      if (chk && !chk.checked) return;
      var fv = function (f) { var el = tr.querySelector('[data-field="' + f + '"]'); return el ? (el.type === 'checkbox' ? el.checked : el.value.trim()) : ''; };
      var data = {
        name: fv('name'), type: fv('type'), status: fv('status'), owner: fv('owner'), plan: fv('plan'),
        priority: fv('priority'), months: fv('months'), anchor: fv('anchor'), anchorDate: fv('anchorDate'),
        isKey: fv('isKey') === '是', genWbs: fv('genWbs') === '是', note: fv('note')
      };
      if (!data.name || D.pool.some(function (p) { return p.name === data.name; }) || addedNames[data.name]) { skipped++; return; }
      if (PROJECT_TYPES.indexOf(data.type) < 0) data.type = '新产品开发';
      if (['正常', '未开展', '暂停', '取消'].indexOf(data.status) < 0) data.status = '未开展';
      if (data.months !== '4' && data.months !== '6') data.months = isShortType(data.type) ? '4' : '6';
      if (!data.plan && data.anchorDate && data.months) data.plan = planFromAnchor(+data.months, data.anchor, data.anchorDate) || '';
      if (data.plan && !data.anchorDate) data.anchorDate = data.plan;
      if (data.plan && !data.anchor) data.anchor = '5.4';
      var canGen = !!(data.plan && data.months && data.anchor && data.anchorDate);
      var gen = (data.genWbs || data.isKey) && canGen;
      var p = { id: uid('p'), type: data.type, status: data.status, done: '未完成', name: data.name, must: '□', owner: data.owner, founded: TODAY, started: TODAY, plan: data.plan || null, actual: null, priority: data.priority, phase: '', note: data.note, isKey: !!data.isKey };
      revivePurgedName(data.name);
      D.pool.push(p);
      APP.poolAdded.push(cloneObj(p));
      if (data.isKey) ensureKey(p);
      if (gen) upsertWbs(data.name, +data.months, data.plan);
      addedNames[data.name] = true; added++;
    });
    appSave();
    closeModal();
    render();
    toast('已导入 ' + added + ' 个项目' + (skipped ? '，跳过 ' + skipped + ' 个' : ''));
  }

  /* ---------------- 页面：工作池 ---------------- */
  function viewPool() {
    var st = state.pool;
    var types = uniq(D.pool.map(function (p) { return p.type; }));
    var list = D.pool.map(function (p) {
      var s = poolState(p);
      var d = leftDays(p);
      return { p: p, s: s, st: displayStatus(p).key, d: d };
    }).filter(function (x) {
      var p = x.p;
      if (st.q) {
        var hay = (p.name + ' ' + p.owner + ' ' + p.type + ' ' + p.note + ' ' + p.phase).toLowerCase();
        if (hay.indexOf(st.q.toLowerCase()) < 0) return false;
      }
      if (!msHas(p.type, st.type)) return false;
      if (!msHas(x.st, st.status)) return false;
      if (!msDoneMatch(p.done, st.done)) return false;
      if (!msHas(p.priority, st.priority)) return false;
      var keyProj = p.isKey || D.keyProjects.some(function (k) { return k.name === p.name; });
      if (!msHas(keyProj ? 'key' : 'normal', st.key)) return false;
      return true;
    });
    if (st.col) {
      var poolSortVal = function (x, key) {
        var p = x.p;
        if (key === 'name') return p.name;
        if (key === 'type') return p.type || '';
        if (key === 'owner') return p.owner || '';
        if (key === 'priority') return p.priority || '';
        if (key === 'phase') return p.phase || '';
        if (key === 'started') return projectStartDate(p) || null;
        if (key === 'plan') return p.plan || null;
        if (isAccessoryProject(p)) {
          if (key === 'founded' || key === 'small' || key === 'pilot' || key === 'smallcycle' || key === 'smallcycle2' || key === 'pilotcycle') return null;
        }
        if (key === 'founded') return projectKickDate(p);
        if (key === 'small') return projectSmallDate(p);
        if (key === 'pilot') return projectPilotDate(p);
        if (key === 'actual') return p.actual || null;
        if (key === 'left') return leftDays(p);
        if (key === 'smallcycle') return projectSmallCycle(p);
        if (key === 'smallcycle2') return projectSmallCycle2(p);
        if (key === 'pilotcycle') return projectPilotCycle(p);
        if (key === 'devcycle') return productDevCycle(p);
        if (key === 'status') return displayStatus(p).text;
        if (key === 'done') return p.done || '';
        if (key === 'note') return p.note || '';
        return '';
      };
      list.sort(function (a, b) { return sortCompare(poolSortVal(a, st.col), poolSortVal(b, st.col), st.dir || 1); });
    } else if (st.sort === 'risk') {
      var rank = function (s) {
        if (s === 'delay') return 0;
        if (s === 'active') return 1;
        if (s === 'done') return 3;
        return 4;
      };
      list.sort(function (a, b) {
        var ra = rank(a.s), rb = rank(b.s);
        if (ra !== rb) return ra - rb;
        return (a.d == null ? 9999 : a.d) - (b.d == null ? 9999 : b.d);
      });
    } else if (st.sort === 'plan') {
      list.sort(function (a, b) { return String(a.p.plan || '9999').localeCompare(String(b.p.plan || '9999')); });
    } else if (st.sort === 'name') {
      list.sort(function (a, b) { return a.p.name.localeCompare(b.p.name, 'zh'); });
    }

    var stat = { done: 0, delay: 0, active: 0, paused: 0, planned: 0, cancel: 0 };
    D.pool.forEach(function (p) { stat[poolState(p)] = (stat[poolState(p)] || 0) + 1; });

    var h = '<div class="page-head"><div><h2>全部项目规划</h2><p>覆盖新产品开发、性能优化、原料替代、行业应用、配件与呆滞料处理。</p></div><div class="head-meta"><div><span>项目总数</span><b>' + D.pool.length + '</b></div><div><span>已完成</span><b>' + stat.done + '</b></div><div><span>延期</span><b>' + stat.delay + '</b></div><div><span>平均开发周期</span><b>' + productCycleStats(D.pool).avg + ' 天</b></div></div></div>';

    h += '<div class="toolbar">';
    h += '<div class="field no-caret"><input id="pool-q" type="search" placeholder="搜索产品 / 负责人 / 备注" value="' + esc(st.q) + '"></div>';
    h += multiField('pool-type', '全部类型', types.map(function (t) { return [t, t]; }), st.type);
    h += multiField('pool-status', '全部状态', [['active', '正常'], ['risk', '延期风险'], ['delay', '延期'], ['planned', '未开展'], ['paused', '暂停'], ['cancel', '取消']], st.status);
    h += multiField('pool-done', '全部完成情况', [['done', '已完成'], ['open', '未完成']], st.done);
    h += multiField('pool-pri', '全部优先级', [['P0', 'P0'], ['P1', 'P1'], ['P2', 'P2']], st.priority);
    h += multiField('pool-key', '全部项目', [['key', '重点项目'], ['normal', '非重点项目']], st.key);
    h += resetBtn('pool');
    h += '<button class="btn primary" data-act="add-pool">＋ 新增项目</button>';
    h += '<button class="btn" data-act="open-recycle">回收站' + (APP.recycle.length ? ' (' + APP.recycle.length + ')' : '') + '</button>';
    h += '<div class="spacer"></div><span class="count-pill">筛选 <b>' + list.length + '</b> / ' + D.pool.length + '</span>';
    h += '<div class="seg" style="margin-left:6px"><button class="' + (st.sort === 'risk' ? 'on' : '') + '" data-poolsort="risk">风险优先</button><button class="' + (st.sort === 'plan' ? 'on' : '') + '" data-poolsort="plan">计划时间</button><button class="' + (st.sort === 'name' ? 'on' : '') + '" data-poolsort="name">名称</button></div>';
    h += '</div>';

    h += '<div class="panel"><div class="panel-body flush"><div class="table-scroll"><table class="tbl"><thead><tr>';
    h += sortTh('pool', 'name', '产品 / 项目') + sortTh('pool', 'type', '类型') + sortTh('pool', 'owner', '负责人') + sortTh('pool', 'priority', '优先级') + sortTh('pool', 'plan', '计划完成') + sortTh('pool', 'started', '项目启动') + sortTh('pool', 'founded', '立项时间') + sortTh('pool', 'small', '小试完成时间') + sortTh('pool', 'pilot', '中试评审时间') + sortTh('pool', 'actual', '实际完成时间') + sortTh('pool', 'left', '剩余 / 周期') + sortTh('pool', 'smallcycle', '小试周期') + sortTh('pool', 'smallcycle2', '小试周期2') + sortTh('pool', 'pilotcycle', '中试周期') + sortTh('pool', 'devcycle', '产品开发周期') + sortTh('pool', 'status', '状态') + sortTh('pool', 'done', '完成情况') + sortTh('pool', 'note', '备注') + '<th>操作</th>';
    h += '</tr></thead><tbody>';
    list.forEach(function (x) {
      var p = x.p;
      h += '<tr data-act="open-pool" data-id="' + p.id + '" class="' + (x.s === 'cancel' ? 'dim' : '') + '">';
      var isKeyProj = p.isKey || D.keyProjects.some(function (k) { return k.name === p.name; });
      h += '<td class="name">' + (isKeyProj ? '<span class="key-star">⭐</span>' : '') + delayName(p.name, p) + '</td>';
      h += '<td class="nowrap">' + typeTag(p.type) + '</td>';
      h += '<td class="nowrap">' + personTag(p.owner) + '</td>';
      h += '<td>' + (p.priority ? tag(p.priority, p.priority === 'P0' ? 'rust' : p.priority === 'P1' ? 'amber' : 'gray') : '<span class="faint">—</span>') + '</td>';
      var pinfo = projectWbsInfo(p.name);
      var pStart = projectStartDate(p);
      var accessory = isAccessoryProject(p);
      var pFound = accessory ? null : projectKickDate(p);
      var pSmall = accessory ? null : projectSmallDate(p);
      var pPilot = accessory ? null : projectPilotDate(p);
      var smallCycle = accessory ? null : projectSmallCycle(p);
      var smallCycle2 = accessory ? null : projectSmallCycle2(p);
      var pilotCycle = accessory ? null : projectPilotCycle(p);
      var devCycle = productDevCycle(p);
      h += '<td class="num plan-cell">' + planRange(p) + '</td>';
      h += '<td class="num">' + fmt(pStart) + '</td>';
      h += '<td class="num">' + (accessory ? '' : fmt(pFound)) + '</td>';
      h += '<td class="num">' + (accessory ? '' : fmt(pSmall)) + '</td>';
      h += '<td class="num">' + (accessory ? '' : fmt(pPilot)) + '</td>';
      h += '<td class="num">' + fmt(p.actual) + '</td>';
      h += '<td>' + leftHTML(p) + '</td>';
      h += '<td class="num">' + (accessory ? '' : (smallCycle != null ? smallCycle + ' 天' : '—')) + '</td>';
      h += '<td class="num">' + (accessory ? '' : (smallCycle2 != null ? smallCycle2 + ' 天' : '—')) + '</td>';
      h += '<td class="num">' + (accessory ? '' : (pilotCycle != null ? pilotCycle + ' 天' : '—')) + '</td>';
      h += '<td class="num">' + (devCycle != null ? devCycle + ' 天' : '—') + '</td>';
      h += '<td>' + displayStatusChip(p) + '</td>';
      h += '<td class="nowrap">' + doneTag(p.done) + '</td>';
      h += '<td class="ellip" title="' + esc(p.note) + '">' + esc(p.note || '—') + '</td>';
      h += '<td><div class="row-actions"><button data-act="edit-pool" data-id="' + p.id + '">编辑</button><button data-act="del-pool" data-id="' + p.id + '">删除</button></div></td>';
      h += '</tr>';
    });
    if (!list.length) h += '<tr><td colspan="19"><div class="empty"><b>没有匹配的项目</b>调整筛选条件试试</div></td></tr>';
    h += '</tbody></table></div></div></div>';
    return h;
  }

  function selectField(id, allLabel, options, value) {
    var h = '<div class="field"><select id="' + id + '"><option value="">' + esc(allLabel) + '</option>';
    options.forEach(function (o) {
      h += '<option value="' + esc(o[0]) + '"' + (value === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    });
    h += '</select></div>';
    return h;
  }

  function msList(value) {
    if (Array.isArray(value)) return value.filter(function (v) { return v != null && v !== ''; });
    if (value == null || value === '') return [];
    return String(value).split(',').filter(Boolean);
  }
  function msHas(value, selected) {
    var vals = msList(selected);
    return !vals.length || vals.indexOf(value) >= 0;
  }
  function msDoneMatch(done, selected) {
    var vals = msList(selected);
    if (!vals.length) return true;
    return vals.indexOf(done === '已完成' ? 'done' : 'open') >= 0;
  }
  function multiField(id, allLabel, options, value) {
    var vals = msList(value);
    var allOn = !vals.length;
    var chosen = options.filter(function (o) { return vals.indexOf(o[0]) >= 0; });
    var labels = chosen.map(function (o) { return o[1]; });
    var text = allOn ? allLabel : (labels.length <= 2 ? labels.join(' / ') : labels.slice(0, 2).join(' / ') + ' +' + (labels.length - 2));
    var h = '<div class="field msel no-caret"><details class="msel-details" data-msid="' + id + '">';
    h += '<summary class="msel-summary' + (allOn ? '' : ' active') + '" title="' + esc(allOn ? allLabel : labels.join('、')) + '"><span class="msel-text">' + esc(text) + '</span><span class="msel-arrow">▾</span></summary>';
    h += '<div class="msel-menu">';
    h += '<label class="msel-opt msel-all"><input type="checkbox" data-msall="' + id + '"' + (allOn ? ' checked' : '') + '><span>' + esc(allLabel) + '</span></label>';
    options.forEach(function (o) {
      var on = vals.indexOf(o[0]) >= 0;
      h += '<label class="msel-opt"><input type="checkbox" data-msval="' + esc(o[0]) + '"' + (on ? ' checked' : '') + '><span>' + esc(o[1]) + '</span></label>';
    });
    h += '</div></details></div>';
    return h;
  }
  var MS_FILTERS = {
    'map-type': ['map', 'type'], 'map-status': ['map', 'status'], 'map-pri': ['map', 'pri'], 'map-done': ['map', 'done'], 'map-month': ['map', 'month'],
    'pool-type': ['pool', 'type'], 'pool-status': ['pool', 'status'], 'pool-done': ['pool', 'done'], 'pool-pri': ['pool', 'priority'], 'pool-key': ['pool', 'key'],
    'key-type': ['key', 'type'], 'key-status': ['key', 'only'], 'key-pri': ['key', 'pri'], 'key-done': ['key', 'done'], 'key-month': ['key', 'month'],
    'out-type': ['out', 'type'],
    'color-spu': ['color', 'spu'], 'color-status': ['color', 'status'], 'color-dept': ['color', 'dept'], 'color-month': ['color', 'month'],
    'ov-cycle-type': ['overview', 'cycleTypes']
  };

  function sortTh(scope, key, label) {
    var st = state[scope] || {};
    var active = st.col === key;
    var ind = active ? (st.dir < 0 ? '↓' : '↑') : '↕';
    return '<th class="sortable' + (active ? ' sorted' : '') + '" data-sortscope="' + scope + '" data-sortkey="' + key + '">' + label + '<span class="sort-ind">' + ind + '</span></th>';
  }

  function sortCompare(a, b, dir) {
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    if (typeof a === 'number' && typeof b === 'number') return (a - b) * dir;
    return String(a).localeCompare(String(b), 'zh') * dir;
  }

  /* ---------------- 页面：重点项目 ---------------- */
  function viewKey() {
    var st = state.key;
    var types = uniq(D.keyProjects.map(function (k) { return k.type; }));
    var keyMonths = uniq(D.keyProjects.map(function (k) { return monthKeyOf(displayPlanOf(k)); }).filter(Boolean).concat([currentMonthKey()])).sort();
    var list = D.keyProjects.filter(function (k) {
      if (!msHas(k.type, st.type)) return false;
      if (!msHas(k.priority || '', st.pri)) return false;
      if (st.q && (k.name + ' ' + k.owner + ' ' + k.type + ' ' + (k.note || '')).toLowerCase().indexOf(st.q.toLowerCase()) < 0) return false;
      if (!msDoneMatch(k.done, st.done)) return false;
      if (!msHas(monthKeyOf(displayPlanOf(k)) || '', st.month)) return false;
      if (!msHas(displayStatus(k).key, st.only)) return false;
      return true;
    });
    if (st.sort === 'plan') {
      list.sort(function (a, b) { return String(displayPlanOf(a) || '9999').localeCompare(String(displayPlanOf(b) || '9999')); });
    } else if (st.sort === 'name') {
      list.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh'); });
    } else {
      var riskRank = function (k) {
        if (k.done === '已完成') return k.status === '延期' ? 3 : 4;
        var dk = displayStatus(k).key;
        if (dk === 'delay') return 0;
        if (dk === 'risk') return 1;
        if (dk === 'cancel') return 6;
        return 2;
      };
      list.sort(function (a, b) {
        var ra = riskRank(a), rb = riskRank(b);
        if (ra !== rb) return ra - rb;
        var pa = String(displayPlanOf(a) || '9999-99-99'), pb = String(displayPlanOf(b) || '9999-99-99');
        if (pa !== pb) return pa.localeCompare(pb);
        if ((a.priority || 'P9') !== (b.priority || 'P9')) return (a.priority || 'P9').localeCompare(b.priority || 'P9');
        return a.name.localeCompare(b.name, 'zh');
      });
    }
    var keyOpenN = D.keyProjects.filter(function (k) { return k.done !== '已完成' && k.status !== '取消'; }).length;
    var riskN = D.keyProjects.filter(function (k) { return displayStatus(k).key === 'risk'; }).length;
    var delayN = D.keyProjects.filter(function (k) { return displayStatus(k).key === 'delay'; }).length;

    var h = '<div class="page-head"><div><h2>确认开展的重点监控项目</h2></div><div class="head-meta"><div><span>重点项目</span><b>' + D.keyProjects.length + '</b></div><div><span>未完成</span><b>' + keyOpenN + '</b></div><div><span>延期风险</span><b>' + riskN + '</b></div><div><span>延期</span><b>' + delayN + '</b></div><div><span>平均开发周期</span><b>' + productCycleStats(D.keyProjects).avg + ' 天</b></div></div></div>';

    h += '<div class="toolbar">';
    h += '<div class="field no-caret"><input id="key-q" type="search" placeholder="搜索项目 / 负责人" value="' + esc(st.q) + '"></div>';
    h += multiField('key-type', '全部类型', types.map(function (t) { return [t, t]; }), st.type);
    h += multiField('key-status', '全部状态', [['active', '正常'], ['risk', '延期风险'], ['delay', '延期'], ['planned', '未开展'], ['paused', '暂停'], ['cancel', '取消']], st.only);
    h += multiField('key-pri', '全部优先级', [['P0', 'P0'], ['P1', 'P1'], ['P2', 'P2']], st.pri);
    h += multiField('key-done', '全部完成情况', [['done', '已完成'], ['open', '未完成']], st.done);
    h += multiField('key-month', '全部月份', keyMonths.map(function (m) { return [m, m.replace('-', '.')]; }), st.month);
    h += resetBtn('key');
    h += '<div class="spacer"></div><span class="count-pill">筛选 <b>' + list.length + '</b> / ' + D.keyProjects.length + '</span>';
    h += '<div class="seg" style="margin-left:6px"><button class="' + (st.sort === 'risk' ? 'on' : '') + '" data-keysort="risk">风险优先</button><button class="' + (st.sort === 'plan' ? 'on' : '') + '" data-keysort="plan">计划时间</button><button class="' + (st.sort === 'name' ? 'on' : '') + '" data-keysort="name">名称</button></div>';
    h += '</div>';

    h += '<div class="key-grid">';
    list.forEach(function (k) {
      var s = poolState(k);
      var w = wbsFor(k.name);
      var ws = w ? wbsStats(w) : null;
      var d = leftDays(k);
      h += '<div class="key-card ' + s + '" data-act="open-key" data-id="' + k.id + '">';
      h += '<div class="kc-main">';
      var effPlanKey = displayPlanOf(k);
      var planStr = effPlanKey ? String(effPlanKey) : '';
      var mBig = planStr ? (+planStr.slice(5, 7)) + '月' : '待定';
      var mSmall = planStr ? planStr.slice(0, 4) + '年' : '计划完成';
      h += '<div class="kc-name-row">';
      h += '<div class="kc-month"><b>' + mBig + '</b><span>' + mSmall + '</span></div>';
      h += '<div class="kc-title-wrap">';
      h += '<h4 class="kc-name">' + delayName(k.name, k) + (k.priority ? tag(k.priority, k.priority === 'P0' ? 'rust' : k.priority === 'P1' ? 'amber' : 'gray') : '') + typeTag(k.type) + personTag(k.owner) + '</h4>';
      var kSub = ws ? 'WBS ' + ws.pct + '% · ' + ws.done + '/' + ws.total + ' 任务' : '未建立 WBS';
      h += '<div class="kc-sub"><span class="kc-sub-base">' + kSub + '</span></div>';
      h += '</div></div>';
      h += '<div class="kc-prog"><div class="bar thin"><i class="' + (ws && ws.late ? 'delay' : ws && ws.tasks.filter(taskRisk).length ? 'risk' : '') + '" style="width:' + (ws ? ws.pct : 0) + '%"></i></div><b>' + (ws ? ws.pct + '%' : '—') + '</b></div>';
      if (ws && ws.next) {
        var nextViews = ws.next._views || [];
        var nextChangeHtml = taskEndChangeRows(ws.next, nextViews).map(function (row) {
          return '<span class="delay-next kc-change-line">第' + esc(row.seq) + '次变更-' + esc(row.type) + '-' + fmt(row.from) + '➡' + fmt(row.to) + '</span>';
        }).join('');
        h += '<div class="kc-note"><span class="mr-next"><span class="kc-next-base">下一任务：' + esc(ws.next.name) + ' · 计划完成 ' + fmt(ws.next.end || ws.next.start) + '</span>' + nextChangeHtml + '</span></div>';
      }
      h += '</div>';
      h += '<div class="kc-right">';
      h += '<div class="ov-statusline">' + displayStatusChip(k) + doneTag(k.done) + '</div>';
      h += '<span class="plan-chip">计划完成 ' + fmt(displayPlanOf(k)) + '</span>' + delayPlanLines(k);
      if (k.done === '已完成') h += '<span class="plan-chip">实际完成 ' + fmt(k.actual) + '</span>';
      if (k.done !== '已完成') {
        h += '<span class="mr-days ' + (keyRiskInfo(k) ? 'hot' : '') + '">' + (d == null ? '未设定计划' : d < 0 ? '延期 ' + Math.abs(d) + ' 天' : '剩 ' + d + ' 天') + '</span>';
      }
      if (!isAccessoryProject(k)) {
        var devCycle = productDevCycle(k);
        var smallCycle = projectSmallCycle(k);
        var pilotCycle = projectPilotCycle(k);
        h += '<div class="kc-cycle-stats">';
        h += '<div>小试周期：<b>' + (smallCycle != null ? smallCycle + '天' : '—') + '</b></div>';
        h += '<div>中试周期：<b>' + (pilotCycle != null ? pilotCycle + '天' : '—') + '</b></div>';
        if (devCycle != null) h += '<div>产品开发周期：<b>' + devCycle + '天</b></div>';
        h += '</div>';
      }
      h += '<span class="row-actions"><button data-act="edit-key" data-id="' + k.id + '">编辑</button><button data-act="del-key" data-id="' + k.id + '">删除</button></span>';
      h += '</div></div>';
    });
    if (!list.length) h += '<div class="panel"><div class="empty"><b>没有匹配的重点项目</b>调整筛选条件试试</div></div>';
    h += '</div>';
    return h;
  }

  /* ---------------- 页面：外协 ---------------- */
  var OUT_STAGES = [
    { key: '寻源', label: '寻源', progress: '寻源中' },
    { key: '一轮', label: '一轮', progress: '一轮测试' },
    { key: '二轮', label: '二轮', progress: '二轮测试' },
    { key: '引进', label: '引进', progress: '引进' },
    { key: '引进结束', label: '引进结束', progress: '完成引进' },
    { key: '不引进', label: '不引进', progress: '不引进' }
  ];
  var OUT_BALL_COLORS = ['#0078D4', '#8764B8', '#107C10', '#CA5010', '#8E562E', '#D13438', '#00B7C3', '#5C2D91', '#E3008C', '#498205'];
  function outStageIndex(progress) {
    if (!progress || progress === '寻源中' || progress === '寻源') return 0;
    if (progress === '一轮测试' || progress === '一轮') return 1;
    if (progress === '二轮测试' || progress === '二轮') return 2;
    if (progress === '引进') return 3;
    if (progress === '完成引进' || progress === '引进结束') return 4;
    if (progress === '不引进') return 5;
    return 0;
  }
  function outBallColor(o) {
    if (o && /^#[0-9a-fA-F]{6}$/.test(o.color || '')) return o.color;
    var s = (o.ptype || o.name || '') + '';
    var n = 0;
    for (var i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0;
    return OUT_BALL_COLORS[n % OUT_BALL_COLORS.length];
  }
  function outBallHtml(o) {
    var st = outStatus(o);
    var cls = 'out-ball';
    if (st === '延期') cls += ' st-delay';
    else if (st === '延期风险') cls += ' st-risk';
    else if (st === '取消') cls += ' st-cancel';
    else if (st === '待启动') cls += ' st-pending';
    return '<div class="' + cls + '" draggable="true" data-act="open-out" data-id="' + esc(o.id) + '" data-outid="' + esc(o.id) + '" style="--ball-color:' + outBallColor(o) + '" title="' + esc(o.name + ' · ' + (o.supplier || '') + ' · ' + st) + '"><span>' + esc(o.name) + '</span></div>';
  }
  function outStatus(o) {
    var idx = outStageIndex(o.progress);
    if (idx === 5) return '取消';
    if (o.statusManual && ['待启动', '正常', '延期风险', '延期'].indexOf(o.status) >= 0) return o.status;
    if (idx === 4) return '正常';
    var left = diffDays(iso(new Date()), o.planAdopt);
    if (left === null) return '正常';
    if (left < 0) return '延期';
    if (left <= 7) return '延期风险';
    return '正常';
  }
  function outProgressPct(o) {
    var idx = outStageIndex(o.progress);
    if (idx >= 5) return 0;
    if (outStatus(o) === '待启动') return 0;
    return [12.5, 25, 50, 75, 100][idx];
  }
  function outStatusChip(status) {
    var cls = status === '延期' ? 'delay' : status === '延期风险' ? 'risk' : status === '取消' ? 'cancel' : status === '待启动' ? 'paused' : 'done';
    return chip(cls, status);
  }
  function outTypeOpts(selected) {
    var types = uniq(D.outsourcing.map(function (o) { return o.ptype; }).filter(Boolean));
    if (!types.length) types = ['特种工程'];
    return types.map(function (t) {
      return '<option value="' + esc(t) + '"' + (selected === t ? ' selected' : '') + '>' + esc(t) + '</option>';
    }).join('');
  }
  function outAddRowHtml(color, ptype) {
    return '<div class="out-add-row">' +
      '<label>产品名称 *<input data-oaf="name" placeholder="请输入产品名称" value=""></label>' +
      '<label>产品类型<select data-oaf="ptype">' + outTypeOpts(ptype) + '</select></label>' +
      '<label>状态<select data-oaf="status"><option value="待启动" selected>待启动</option><option value="正常">正常</option></select></label>' +
      '<label>计划完成引进时间<input type="date" data-oaf="planAdopt"></label>' +
      '<label>颜色标签<input type="color" data-oaf="color" value="' + esc(color || '#0078D4') + '"></label>' +
      '<button type="button" class="btn out-row-del" data-outrowdel title="移除该产品">×</button>' +
      '</div>';
  }
  function openOutAdd() {
    var h = '<form id="outAddForm">';
    h += '<div class="out-form-tip">可一次添加多个产品；保存后全部进入寻源池，小球颜色使用所选颜色标签。</div>';
    h += '<div id="outAddRows" class="out-add-rows">' + outAddRowHtml(OUT_BALL_COLORS[0]) + '</div>';
    h += '<div class="out-add-tools"><button type="button" id="outAddLine" class="btn">+ 添加一行</button></div>';
    h += '<div class="form-actions"><button type="button" class="btn" data-modal-close>取消</button><button type="submit" class="btn primary">保存</button></div>';
    h += '</form>';
    openModal('新增外协产品', h);
    var rows = $('#outAddRows');
    $('#outAddLine').addEventListener('click', function () {
      rows.insertAdjacentHTML('beforeend', outAddRowHtml(OUT_BALL_COLORS[rows.children.length % OUT_BALL_COLORS.length]));
    });
    rows.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-outrowdel]');
      if (!b) return;
      if (rows.children.length <= 1) { toast('至少保留一行产品信息'); return; }
      b.closest('.out-add-row').remove();
    });
    $('#outAddForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var items = [], bad = null;
      $$('.out-add-row', rows).forEach(function (row) {
        var nameEl = row.querySelector('[data-oaf="name"]');
        var item = {
          name: nameEl.value.trim(),
          ptype: row.querySelector('[data-oaf="ptype"]').value,
          status: row.querySelector('[data-oaf="status"]').value || '待启动',
          planAdopt: row.querySelector('[data-oaf="planAdopt"]').value || '',
          color: row.querySelector('[data-oaf="color"]').value || '#0078D4'
        };
        if (!item.name && !bad) bad = nameEl;
        items.push(item);
      });
      if (bad) { bad.focus(); toast('产品名称为必填项'); return; }
      if (!items.length) { toast('请至少添加一个产品'); return; }
      items.forEach(function (d) {
        var o = {
          id: uid('o'), name: d.name, status: d.status || '待启动', statusManual: true, progress: '寻源中', ptype: d.ptype,
          supplier: '', sample1Date: null, sample1: '', result1: '', confirm1Date: null,
          round2: false, sample2Date: null, sample2: '', result2: '', adopted: false,
          adoptDate: null, actualDate: '', planAdopt: d.planAdopt || null, color: d.color
        };
        D.outsourcing.push(o);
        APP.outsourceAdded.push(cloneObj(o));
      });
      appSave();
      closeModal();
      render();
      toast('已新增 ' + items.length + ' 个产品，进入寻源池');
    });
  }
  function openOutEdit(id) {
    var o = D.outsourcing.filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    var status = outStatus(o);
    var statusOpts = ['待启动', '正常', '延期风险', '延期', '取消'].map(function (s) {
      return '<option value="' + s + '"' + (status === s ? ' selected' : '') + '>' + s + '</option>';
    }).join('');
    var h = '<form id="outEditForm" class="form-grid">';
    h += '<label class="full">产品名称 *<input name="name" required value="' + esc(o.name || '') + '"></label>';
    h += '<label>供应商<input name="supplier" value="' + esc(o.supplier || '') + '"></label>';
    h += '<label>产品类型<select name="ptype">' + outTypeOpts(o.ptype) + '</select></label>';
    h += '<label>状态<select name="status">' + statusOpts + '</select></label>';
    h += '<label>计划完成时间<input type="date" name="planAdopt" value="' + esc(o.planAdopt || '') + '"></label>';
    h += '<label>实际完成时间<input type="date" name="actualDate" value="' + esc(o.actualDate || o.adoptDate || '') + '"></label>';
    h += '<label>颜色标签<input type="color" name="color" value="' + esc(/^#[0-9a-fA-F]{6}$/.test(o.color || '') ? o.color : outBallColor(o)) + '"></label>';
    h += '<div class="full out-status-line"><span>状态标签</span><span id="outEditStatusPreview">' + outStatusChip(status) + '</span><small>状态可手动调整；待启动时进度停在寻源，放入不引进后自动显示取消</small></div>';
    h += '<div class="form-actions out-edit-actions"><button type="button" class="btn danger-solid out-del-btn" id="outEditDel">删除</button><button type="button" class="btn" data-modal-close>取消</button><button type="submit" class="btn primary">保存</button></div>';
    h += '</form>';
    openModal('编辑外协产品', h);
    var statusEl = $('#outEditForm').elements['status'];
    statusEl.addEventListener('change', function () {
      var pv = $('#outEditStatusPreview');
      if (pv) pv.innerHTML = outStatusChip(this.value);
    });
    $('#outEditDel').addEventListener('click', function () {
      if (!confirm('确定删除“' + o.name + '”吗？删除后不可恢复。')) return;
      APP.outsourceDeleted = APP.outsourceDeleted || [];
      if (APP.outsourceDeleted.indexOf(id) < 0) APP.outsourceDeleted.push(id);
      D.outsourcing = D.outsourcing.filter(function (x) { return x.id !== id; });
      APP.outsourceAdded = (APP.outsourceAdded || []).filter(function (x) { return x && x.id !== id; });
      delete APP.outsourcePatches[id];
      delete APP.outsourceMoves[id];
      Object.keys(APP.outOrder || {}).forEach(function (k) {
        APP.outOrder[k] = (APP.outOrder[k] || []).filter(function (x) { return x !== id; });
      });
      appSave();
      closeModal();
      closeDrawer();
      render();
      toast('已删除该外协产品');
    });
    $('#outEditForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var el = this.elements;
      var name = el['name'].value.trim();
      if (!name) { toast('请输入产品名称'); el['name'].focus(); return; }
      var newStatus = el['status'].value;
      var oldProg = o.progress;
      var newProg = o.progress;
      if (newStatus === '待启动') newProg = '寻源中';
      else if (newStatus === '取消') newProg = '不引进';
      else if (outStageIndex(o.progress) === 5) newProg = '寻源中';
      var patch = {
        name: name,
        supplier: el['supplier'].value.trim(),
        ptype: el['ptype'].value,
        status: newStatus,
        statusManual: true,
        planAdopt: el['planAdopt'].value || null,
        actualDate: el['actualDate'].value || '',
        color: el['color'].value || outBallColor(o),
        progress: newProg,
        adopted: newProg === '完成引进'
      };
      Object.assign(o, patch);
      APP.outsourcePatches[id] = Object.assign({}, APP.outsourcePatches[id] || {}, patch);
      if (newProg !== oldProg) APP.outsourceMoves[id] = newProg;
      appSave();
      closeModal();
      render();
      openOut(id);
      toast('已保存外协产品信息');
    });
  }
  
function outOrderedBalls(arr, prog) {
    var order = (APP.outOrder || {})[prog] || [];
    var pos = {};
    order.forEach(function (id, i) { pos[id] = i; });
    return arr.slice().sort(function (a, b) {
      var ia = pos[a.id], ib = pos[b.id];
      if (ia == null && ib == null) return 0;
      if (ia == null) return 1;
      if (ib == null) return -1;
      return ia - ib;
    });
  }
  function viewOutsource() {
    var st = state.out;
    var types = uniq(D.outsourcing.map(function (o) { return o.ptype; }));
    var list = D.outsourcing.filter(function (o) {
      if (!msHas(o.ptype, st.type)) return false;
      if (st.q && (o.name + ' ' + o.supplier + ' ' + o.sample1 + ' ' + o.result1 + ' ' + o.result2).toLowerCase().indexOf(st.q.toLowerCase()) < 0) return false;
      return true;
    });
    var buckets = {};
    OUT_STAGES.forEach(function (s) { buckets[s.progress] = []; });
    list.forEach(function (o) { buckets[OUT_STAGES[outStageIndex(o.progress)].progress].push(o); });
    Object.keys(buckets).forEach(function (k) { buckets[k] = outOrderedBalls(buckets[k], k); });
    var pool = buckets['寻源中'] || [];
    var inTest = (buckets['一轮测试'] || []).length + (buckets['二轮测试'] || []).length;
    var adopted = (buckets['完成引进'] || []).length;

    var h = '<div class="page-head"><div><h2>外协产品引进进度</h2></div><div class="head-meta"><div><span>跟单记录</span><b>' + D.outsourcing.length + '</b></div><div><span>已引进</span><b>' + adopted + '</b></div><div><span>在测</span><b>' + inTest + '</b></div></div></div>';

    h += '<div class="toolbar"><div class="field no-caret"><input id="out-q" type="search" placeholder="搜索产品 / 供应商 / 测试结果" value="' + esc(st.q) + '"></div>';
    h += multiField('out-type', '全部品类', types.map(function (t) { return [t, t]; }), st.type);
    h += '<button type="button" class="btn primary out-add-btn" data-act="out-add"><b>+</b> 新增</button>';
    h += '<div class="spacer"></div><span class="count-pill">显示 <b>' + list.length + '</b> / ' + D.outsourcing.length + '</span></div>';

    h += '<div class="out-board">';
    h += '<div class="out-pool-block"><div class="out-block-head"><div><b>寻源池</b></div><em>' + pool.length + ' 个</em></div>';
    h += '<div class="out-container out-pool" data-outstage="寻源中">' + (pool.length ? pool.map(outBallHtml).join('') : '') + '</div></div>';

    h += '<div class="out-lower"><div class="out-bowls">';
    [1, 2, 3, 4].forEach(function (idx) {
      var s = OUT_STAGES[idx], arr = buckets[s.progress] || [];
      h += '<div class="out-bowl-block"><div class="out-bowl-head"><b>' + s.label + '</b><em>' + arr.length + '</em></div>';
      h += '<div class="out-container out-bowl" data-outstage="' + s.progress + '">' + (arr.length ? arr.map(outBallHtml).join('') : '<div class="out-empty">空</div>') + '</div></div>';
    });
    h += '</div>';
    var trash = buckets['不引进'] || [];
    h += '<div class="out-trash-block"><div class="out-trash-head"><b>不引进</b><em>' + trash.length + '</em></div>';
    h += '<div class="out-container out-trash" data-outstage="不引进">' + (trash.length ? trash.map(outBallHtml).join('') : '') + '</div></div>';
    h += '</div></div>';

    h += '<div class="out-hint">拖动小球可跨容器移动，也可在同一容器内调整左右/上下顺序；点击小球查看产品进度、基本信息和样品测试记录。</div>';
    return h;
  }

  var COLOR_STATUSES = ['延期', '延期风险', '正常', '取消', '未开展'];
  function colorStatus(c) {
    if (!c) return '正常';
    if (c.done === '已完成') {
      if (c.finish && c.due && String(c.finish) > String(c.due)) return '延期';
      if (COLOR_STATUSES.indexOf(c.status) >= 0) return c.status;
      if (c.status === '未启动' || c.status === '暂停') return '未开展';
      return '正常';
    }
    if (c.status === '取消') return '取消';
    if (c.due) {
      var d = diffDays(TODAY, c.due);
      if (d != null) {
        if (d < 0) return '延期';
        if (d <= 7) return '延期风险';
      }
    }
    if (c.status === '未启动' || c.status === '暂停') return '未开展';
    if (COLOR_STATUSES.indexOf(c.status) >= 0) return c.status;
    return '正常';
  }
  function colorStatusChip(status) {
    var cls = status === '延期' ? 'delay' : status === '延期风险' ? 'risk' : status === '取消' ? 'cancel' : status === '未开展' ? 'planned' : 'done';
    return chip(cls, status);
  }
  function isColorDone(c) { return c.done === '已完成'; }
  function isColorOpen(c) { return c.done !== '已完成'; }
  function isColorDoing(c) { return c.done !== '已完成' && colorStatus(c) === '正常'; }
  function isColorDelayed(c) { return c.done !== '已完成' && (colorStatus(c) === '延期' || colorStatus(c) === '延期风险'); }
  function colorMonthStats() {
    var map = {};
    var ensure = function (key) {
      if (!key) return null;
      if (!map[key]) map[key] = { key: key, label: key.replace('-', '.'), short: (+key.slice(5)) + '月', planned: 0, done: 0, onTime: 0 };
      return map[key];
    };
    (D.meta.months || []).forEach(function (m) { ensure(m.key); });
    D.colors.forEach(function (c) {
      var d = ensure(c.due ? String(c.due).slice(0, 7) : '');
      if (!d) return;
      d.planned++;
      if (c.done === '已完成') {
        d.done++;
        if (c.finish && c.due && c.finish <= c.due) d.onTime++;
      }
    });
    return Object.keys(map).sort().map(function (k) {
      var d = map[k];
      d.rate = d.planned ? Math.round(d.done / d.planned * 100) : 0;
      d.onTimeRate = d.planned ? Math.round(d.onTime / d.planned * 100) : 0;
      return d;
    });
  }
  function viewColor() {
    var st = state.color;
    var curKey = currentMonthKey();
    var spus = uniq(D.colors.map(function (c) { return c.spu; }));
    var depts = uniq(D.colors.map(function (c) { return c.dept; }));
    var dueMonths = uniq(D.colors.map(function (c) { return c.due ? String(c.due).slice(0, 7) : ''; }).filter(Boolean)).sort();
    var monthSel = msList(st.month);
    var list = D.colors.filter(function (c) {
      var cs = colorStatus(c);
      if (!msHas(c.spu, st.spu)) return false;
      if (!msHas(cs, st.status)) return false;
      if (!msHas(c.dept, st.dept)) return false;
      if (monthSel.length) {
        var cm = c.due ? String(c.due).slice(0, 7) : '';
        if (monthSel.indexOf(cm) < 0) return false;
      }
      if (st.quick === 'done' && !isColorDone(c)) return false;
      if (st.quick === 'doing' && !isColorDoing(c)) return false;
      if (st.quick === 'open' && !isColorOpen(c)) return false;
      if (st.quick === 'delay' && !isColorDelayed(c)) return false;
      if (st.q && (c.spu + ' ' + c.color + ' ' + c.ctype + ' ' + c.ref + ' ' + c.note).toLowerCase().indexOf(st.q.toLowerCase()) < 0) return false;
      return true;
    });
    var colorSortVal = function (c, key) {
      if (key === 'spu') return c.spu || '';
      if (key === 'color') return c.color || '';
      if (key === 'ctype') return c.ctype || '';
      if (key === 'dept') return c.dept || '';
      if (key === 'due') return c.due || null;
      if (key === 'trial') return c.trial || '';
      if (key === 'finish') return c.finish || null;
      if (key === 'cycle') {
        if (c.done === '已完成' && c.request && c.finish) return diffDays(c.request, c.finish);
        return c.due ? diffDays(TODAY, c.due) : null;
      }
      if (key === 'status') return colorStatus(c);
      if (key === 'done') return c.done || '';
      if (key === 'note') return c.note || '';
      return '';
    };
    list.sort(function (a, b) { return sortCompare(colorSortVal(a, st.col), colorSortVal(b, st.col), st.dir || 1); });
    var done = D.colors.filter(isColorDone).length;
    var delayed = D.colors.filter(isColorDelayed).length;
    var open = D.colors.filter(isColorOpen).length;
    var monthOpen = D.colors.filter(function (c) { return isColorOpen(c) && c.due && String(c.due).slice(0, 7) === curKey; }).length;
    var monthDelayed = D.colors.filter(function (c) { return isColorDelayed(c) && c.due && String(c.due).slice(0, 7) === curKey; }).length;
    var ccs = colorCycleStats();

    var monthStats = colorMonthStats();
    var curDate = parse(curKey + '-01');
    var prevKey = curDate ? iso(addMonthsDate(curDate, -1)).slice(0, 7) : '';
    var curStat = monthStats.filter(function (d) { return d.key === curKey; })[0] || null;
    var prevStat = monthStats.filter(function (d) { return d.key === prevKey; })[0] || null;
    var curRate = curStat && curStat.planned ? curStat.onTimeRate : null;
    var prevRate = prevStat && prevStat.planned ? prevStat.onTimeRate : null;
    var rateDelta = curRate != null && prevRate != null ? curRate - prevRate : null;
    var cmpTxt = rateDelta == null ? '环比上月 —' : rateDelta > 0 ? '↑ 环比上月 +' + rateDelta + '%' : rateDelta < 0 ? '↓ 环比上月 ' + rateDelta + '%' : '→ 环比上月持平';
    var doneColors = D.colors.filter(function (c) { return c.done === '已完成' && c.due && c.finish; });
    var allOnTime = doneColors.filter(function (c) { return c.finish <= c.due; }).length;
    var allRate = doneColors.length ? Math.round(allOnTime / doneColors.length * 100) : 0;
    var onTimeFoot = '<span style="display:block;white-space:normal;line-height:1.5">' + cmpTxt + '<br>全部项目按时完成率 ' + allRate + '%</span>';

    var h = '';

    h += '<div class="kpis" style="grid-template-columns:repeat(6,minmax(0,1fr))">';
    h += kpi('配色需求', D.colors.length, '条', 'info', '01', '覆盖 ' + spus.length + ' 个 SPU');
    h += kpi('已完成', done, '条', 'ok', '02', '完成率 ' + pct(done, D.colors.length) + '%', 'color-quick', '', '', 'done');
    h += kpi('未完成', open, '条', 'warm', '03', '本月未完成 ' + monthOpen + ' 条', 'color-quick', '', '', 'open');
    h += kpi('延期未完成', delayed, '条', 'mute', '04', '本月延期未完成 ' + monthDelayed + ' 条', 'color-quick', '', '', 'delay');
    h += kpi('按时完成率', curRate == null ? '—' : curRate, curRate == null ? '' : '%', 'ok', '05', onTimeFoot, 'color-ontime');
    h += kpi('平均周期', ccs.avg, '天', 'info', '06', '最长 ' + (ccs.max == null ? '—' : ccs.max + ' 天') + ' · 最短 ' + (ccs.min == null ? '—' : ccs.min + ' 天'), 'color-cycle-top');
    h += '</div>';

    h += '<div class="toolbar"><div class="field no-caret"><input id="color-q" type="search" placeholder="搜索 SPU / 颜色 / 参考" value="' + esc(st.q) + '"></div>';
    h += multiField('color-spu', '全部 SPU', spus.map(function (s) { return [s, s]; }), st.spu);
    h += multiField('color-status', '全部状态', COLOR_STATUSES.map(function (s) { return [s, s]; }), st.status);
    h += multiField('color-dept', '全部需求部门', depts.map(function (s) { return [s, s]; }), st.dept);
    h += multiField('color-month', '全部月份', dueMonths.map(function (m) { return [m, m.replace('-', '.')]; }), st.month);
    h += resetBtn('color');
    h += '<button class="btn primary" data-act="color-add">＋ 新增项目</button>';
    h += '<button class="btn" data-act="open-recycle">回收站' + (APP.recycle.length ? ' (' + APP.recycle.length + ')' : '') + '</button>';
    h += '<div class="spacer"></div><span class="count-pill">显示 <b>' + list.length + '</b> / ' + D.colors.length + '</span></div>';

    h += '<div class="panel"><div class="panel-body flush"><div class="table-scroll"><table class="tbl"><thead><tr>';
    h += sortTh('color', 'spu', 'SPU') + sortTh('color', 'color', '颜色') + sortTh('color', 'ctype', '项目类型') + sortTh('color', 'dept', '需求部门') + sortTh('color', 'due', '期望交付') + sortTh('color', 'trial', '试色方式') + sortTh('color', 'finish', '完成时间') + sortTh('color', 'cycle', '周期 / 剩余') + sortTh('color', 'status', '状态') + sortTh('color', 'done', '完成情况') + sortTh('color', 'note', '备注') + '<th>操作</th>';
    h += '</tr></thead><tbody>';
    list.forEach(function (c) {
      var s = poolState({ status: c.status, done: c.done, plan: c.due });
      var cyc = (c.request && c.finish) ? diffDays(c.request, c.finish) : null;
      var left = c.due ? diffDays(TODAY, c.due) : null;
      h += '<tr data-act="open-color" data-id="' + c.id + '">';
      h += '<td class="name">' + esc(c.spu) + '</td>';
      h += '<td><span class="swatch" style="' + colorStyle(c.color, c.ref) + '"></span> <b style="font-weight:600">' + esc(c.color) + '</b>' + (c.ref ? '<small style="display:block;color:var(--faint);font-size:9.5px;margin-left:20px">' + esc(c.ref) + '</small>' : '') + '</td>';
      h += '<td class="muted nowrap">' + esc(c.ctype) + '</td>';
      h += '<td class="nowrap">' + esc(c.dept) + '</td>';
      h += '<td class="num">' + fmt(c.due) + '</td>';
      h += '<td class="muted nowrap">' + esc(c.trial || '—') + '</td>';
      h += '<td class="num">' + fmt(c.finish) + '</td>';
      h += '<td class="num ' + (c.done === '已完成' ? 'days-done' : (left != null && left < 0 ? 'days-hot' : '')) + '">' + (c.done === '已完成' ? (cyc != null ? cyc + ' 天' : '—') : left == null ? '—' : left < 0 ? '延期 ' + Math.abs(left) + ' 天' : '剩 ' + left + ' 天') + '</td>';
      h += '<td>' + colorStatusChip(colorStatus(c)) + '</td>';
      h += '<td class="nowrap">' + doneTag(c.done) + '</td>';
      h += '<td class="ellip" title="' + esc(c.note) + '">' + esc(c.note || '—') + '</td>';
      h += '<td><div class="row-actions"><button data-act="color-del" data-id="' + esc(c.id) + '">删除</button></div></td>';
      h += '</tr>';
    });
    if (!list.length) h += '<tr><td colspan="12"><div class="empty"><b>没有匹配的配色需求</b>调整筛选条件试试</div></td></tr>';
    h += '</tbody></table></div></div></div>';
    return h;
  }

  var COLOR_KEYS = [
    ['深灰', '#4B4B48'], ['浅灰', '#B9B9B1'], ['灰', '#8A8A82'], ['冷白', '#EEF0EA'], ['白', '#F2EFE4'],
    ['鎏金', '#C9A227'], ['金', '#C7A24B'], ['银', '#C2C6C4'], ['朱砂', '#B6402F'], ['消防红', '#C0392B'],
    ['红', '#BC3A2C'], ['桃粉', '#E9A6B4'], ['粉', '#E7A2B2'], ['黄', '#E0B32B'], ['杏', '#E7B98C'],
    ['橙', '#D97C2C'], ['天青', '#7FBFC4'], ['青', '#4A9E9B'], ['薄荷', '#8FD0B4'], ['绿', '#4C8A5F'],
    ['薰衣草', '#A997C9'], ['紫', '#7C5AA5'], ['咖啡', '#5C4232'], ['咖', '#5C4232'], ['棕', '#6E4B36'],
    ['米', '#E4D6B4'], ['灰棕', '#7A6653'], ['黑', '#1E1E1C']
  ];
  var PANTONE_HEX = {
    '186C': '#C8102E', '185C': '#E4002B', '187C': '#C60C30', '200C': '#BA0B2F',
    '202C': '#862633', '234C': '#A2006D', '268C': '#753BBD', '286C': '#0033A0',
    '293C': '#003DA5', '300C': '#005EB8', '306C': '#00B5E2', '320C': '#009CA6',
    '348C': '#00843D', '354C': '#00B140', '375C': '#97D700', '382C': '#C4D600',
    '420C': '#C7C9C7', '421C': '#B0B3B2', '422C': '#9EA2A2', '423C': '#898D8D',
    '424C': '#717575', '425C': '#54585A', '426C': '#25282A', '427C': '#D0D3D4',
    '428C': '#ADB0B2', '429C': '#8A8D8F', '430C': '#7C878E', '431C': '#5B6770',
    '432C': '#333F48', '433C': '#1D252C', '438C': '#3D3935', '469C': '#6B4F3A',
    '484C': '#9A3324', '485C': '#DA291C', '497C': '#3E2B2B', '532C': '#1F2A2C',
    '547C': '#003A4F', '549C': '#6BA5B4', '550C': '#5C8F9C', '552C': '#9BB8C3',
    '561C': '#1F5A4A', '562C': '#006A52', '563C': '#00A499', '564C': '#52B5A8',
    '568C': '#00A6A0', '570C': '#6CC24A', '574C': '#4A5C2A', '575C': '#6B7F2E',
    '576C': '#7C9A34', '577C': '#A3BE6C', '578C': '#D5DDA5', '581C': '#7A7A2E',
    '582C': '#9E9E2D', '583C': '#C4C43C', '584C': '#E0E05A', '585C': '#F0F05A',
    '586C': '#F5F58C', '600C': '#F2F0A1', '601C': '#F0EB9C', '602C': '#E8E0A0',
    '603C': '#F2E6A0', '604C': '#F5E6A0', '605C': '#F5E0A0', '606C': '#F5DAA0',
    '607C': '#F5D5A0', '608C': '#F5C9A0', '609C': '#F5BFA0', '610C': '#E8A87C',
    '611C': '#D99C4A', '612C': '#C49A00', '613C': '#B38E00', '614C': '#9E8200',
    '615C': '#8A7500', '616C': '#7A6A00', '617C': '#6B5E00', '618C': '#5A5000',
    '619C': '#4A4300', '620C': '#3D3800', '621C': '#D1D5D0', '622C': '#B4B9B8',
    '623C': '#9AA0A0', '624C': '#7C8383', '625C': '#5E6668', '626C': '#3E484A',
    '627C': '#29353A', '628C': '#C5DCE0', '629C': '#A3CBD3', '630C': '#7FB2C0',
    '631C': '#5A9AAA', '632C': '#3A7F90', '633C': '#006B7D', '634C': '#005A6B',
    '635C': '#A5D8D8', '636C': '#7FC7D0', '637C': '#5AB8C5', '638C': '#00A9C0',
    '639C': '#0099B5', '640C': '#0089A7', '641C': '#006B8A', '642C': '#D1DDE3',
    '643C': '#B8C9D0', '644C': '#9AAEB8', '645C': '#7A94A0', '646C': '#5A7684',
    '647C': '#3E5B6B', '648C': '#1F3E4A', '649C': '#E0E3E5', '650C': '#C7CDD1',
    '651C': '#A9B3BA', '652C': '#8593A0', '653C': '#5A6B7A', '654C': '#1F3A50',
    '655C': '#0F2A3A', '656C': '#DCE5F0', '657C': '#B8CDE0', '658C': '#8AA9C9',
    '659C': '#5A85B5', '660C': '#2A5A9A', '661C': '#003A7A', '662C': '#002A5A',
    '663C': '#E0D0E3', '664C': '#C9B8D0', '665C': '#A997B8', '666C': '#8A75A0',
    '667C': '#5A4A7A', '668C': '#3A2A5A', '669C': '#2A1F4A', '670C': '#F5E0EF',
    '671C': '#F0C9E0', '672C': '#E8A9D0', '673C': '#E07FB8', '674C': '#C95A9A',
    '675C': '#A93A7A', '676C': '#8A2A5A', '677C': '#F5DDE3', '678C': '#F0C9D0',
    '679C': '#E8B0C0', '680C': '#D99AA8', '681C': '#C77A8A', '682C': '#A95A6B',
    '683C': '#8A3A4A', '684C': '#F0D9D9', '685C': '#E8C7C7', '686C': '#D9B0B0',
    '687C': '#C79999', '688C': '#B87F7F', '689C': '#9A5A5A', '690C': '#7A3A3A',
    '7518C': '#6D4C3D', 'COOLGRAY1C': '#D9D9D6', 'COOLGRAY2C': '#D0D1CF',
    'COOLGRAY3C': '#C8C9C7', 'COOLGRAY4C': '#BBBCBC', 'COOLGRAY5C': '#A9ABAD',
    'COOLGRAY6C': '#9B9D9F', 'COOLGRAY7C': '#8E9092', 'COOLGRAY8C': '#828487',
    'COOLGRAY9C': '#747678', 'COOLGRAY10C': '#67696B', 'COOLGRAY11C': '#5A5C5E'
  };
  function colorFromRef(ref) {
    var s = String(ref || '').trim();
    if (!s) return null;
    var hm = s.match(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/);
    if (!hm) hm = s.match(/\b(?:HEX|RGB)\s*[:：]?\s*([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/i);
    if (!hm && /^[0-9a-fA-F]{6}$/.test(s)) hm = [s, s];
    if (hm) {
      var hex = hm[1];
      if (hex.length === 3) hex = hex.split('').map(function (c) { return c + c; }).join('');
      return '#' + hex.toUpperCase();
    }
    var u = s.toUpperCase();
    var gray = u.match(/(?:COOL|WARM)\s*GRAY\s*(\d{1,2})\s*C?/);
    if (gray) {
      var gk = (u.indexOf('WARM') >= 0 ? 'WARMGRAY' : 'COOLGRAY') + (+gray[1]) + 'C';
      if (PANTONE_HEX[gk]) return PANTONE_HEX[gk];
    }
    var pm = u.match(/(?:(?:PANTONE|潘通)\s*)?(?:SOLID\s*COATED\s*)?([A-Z]*\s*\d{3,4})\s*[CU]?\b/);
    if (pm) {
      var code = pm[1].replace(/\s+/g, '');
      var key = /[A-Z]$/.test(code) ? code : code + 'C';
      if (PANTONE_HEX[key]) return PANTONE_HEX[key];
    }
    return null;
  }
  function colorStyle(name, ref) {
    var refHex = colorFromRef(ref);
    if (refHex) return 'background:' + refHex;
    var n = String(name || '');
    if (n.indexOf('透') >= 0) {
      return 'background:repeating-linear-gradient(45deg,#E6E2D6 0 3px,#CBD8D1 3px 6px)';
    }
    for (var i = 0; i < COLOR_KEYS.length; i++) {
      if (n.indexOf(COLOR_KEYS[i][0]) >= 0) return 'background:' + COLOR_KEYS[i][1];
    }
    return 'background:#CFC8B6';
  }

  function isKeyWbsName(name) {
    return D.keyProjects.some(function (k) {
      if (k.name === name) return true;
      var kw = wbsFor(k.name);
      return kw && kw.name === name;
    });
  }
  function wbsPlanDate(w) {
    var meta = wbsProjectMeta(w.name);
    if (meta && meta.plan) return meta.plan;
    var ends = flattenWbs(w).map(taskEff).map(function (t) { return t.end; }).filter(Boolean).sort();
    return ends.length ? ends[ends.length - 1] : null;
  }
  function wbsMonthBlock(plan) {
    var s = plan ? String(plan) : '';
    var big = s ? (+s.slice(5, 7)) + '月' : '待定';
    var small = s ? s.slice(0, 4) + '年' : '';
    return '<span class="wbs-month"><b>' + big + '</b><span>' + small + '</span></span>';
  }

  /* ---------------- 页面：WBS ---------------- */
  function openWbsEditorFromBoard(wbsName) {
    var w = findWbsExactOrAlias(wbsName) || findWbs(wbsName);
    if (!w) return;
    var meta = wbsProjectMeta(w.name);
    var plan = meta && meta.plan ? meta.plan : (wbsPlanDate(w) || '');
    var months = wbsTemplateMonths(w) || '6';
    var delayRecs = meta ? delayRecordsOf(meta) : ((APP.delayRecords || {})[w.name] || []);
    openWbsEditor({
      name: w.name,
      type: meta ? meta.type : '',
      plan: plan,
      months: months,
      anchor: '5.4',
      anchorDate: plan,
      phases: cloneObj(w.phases),
      delayRecords: cloneObj(delayRecs || []),
      onSave: function (res) {
        applyWbsPhases(w.name, res.phases, res.months);
        var projName = meta ? meta.name : w.name;
        if (res.plan) {
          APP.mapPlan[projName] = res.plan;
          D.pool.forEach(function (p) { if (p.name === projName) { p.plan = res.plan; APP.poolPatches[p.id] = cloneObj(p); } });
          D.keyProjects.forEach(function (k) { if (k.name === projName) { k.plan = res.plan; APP.keyPatches[k.id] = cloneObj(k); } });
        }
        if (res.delayRecords) setProjectDelayRecords(projName, res.delayRecords);
        appSave();
        state.wbs.proj = w.name;
        render();
        toast('WBS 进度已更新');
      }
    });
  }
  function viewWbs() {
    var st = state.wbs;
    var proj = D.wbs.filter(function (w) { return w.name === st.proj; })[0] || D.wbs[0];
    if (!proj) return '<div class="empty">暂无 WBS 数据</div>';
    if (st.proj !== proj.name) st.proj = proj.name;
    var stat = wbsStats(proj);
    var meta = wbsProjectMeta(proj.name);
    var riskN = stat.tasks.filter(taskRisk).length;

    var h = '<div class="page-head"><div><h2>项目 WBS 月度任务清单</h2></div><div class="head-meta"><div><span>WBS 项目</span><b>' + D.wbs.length + '</b></div><div><span>任务总数</span><b>' + D.wbs.reduce(function (n, w) { return n + flattenWbs(w).length; }, 0) + '</b></div></div></div>';

    h += '<div class="wbs-layout">';

    h += '<div class="wbs-rail">';
    h += '<div class="wbs-dim-tabs"><button class="' + (st.mode === 'month' ? '' : 'on') + '" data-wbsdim="project">项目</button><button class="' + (st.mode === 'month' ? 'on' : '') + '" data-wbsdim="month">月度</button></div>';
    if (st.mode === 'month') {
      var monthList = (D.meta.months || []).map(function (m) { return { m: m, rows: monthTaskRows(m.key) }; }).filter(function (e) { return e.rows.length > 0; });
      var curM = st.month && monthList.some(function (e) { return e.m.key === st.month; }) ? st.month : (monthList[0] ? monthList[0].m.key : '');
      st.month = curM;
      monthList.forEach(function (e) {
        var names = uniq(e.rows.map(function (r) { return r.w.name; }));
        h += '<button class="wbs-proj month-item ' + (e.m.key === curM ? 'on' : '') + '" data-wbsmonth="' + e.m.key + '">';
        h += '<div class="wp-top"><b>' + e.m.label + '</b><em>' + e.rows.length + ' 条</em></div>';
        h += '<div class="wp-tags month-proj"><span class="mp-line">' + esc(names.join('、')) + '</span></div>';
        h += '</button>';
      });
    } else {
      D.wbs.map(function (w) {
        var s = wbsStats(w);
        var wm = wbsProjectMeta(w.name);
        var pe = wm && wm.plan ? wm.plan : (s.tasks.map(function (t) { return t.end; }).filter(Boolean).sort().pop() || null);
        var isDone = wm ? wm.done === '已完成' : (s.total > 0 && s.done === s.total);
        return { w: w, s: s, wm: wm, done: isDone ? 1 : 0, planEnd: pe, pri: (wm && wm.priority) || w.priority || 'P9' };
      }).sort(function (a, b) {
        if (a.done !== b.done) return a.done - b.done;
        var pa = String(a.planEnd || '9999'), pb = String(b.planEnd || '9999');
        if (pa !== pb) return pa.localeCompare(pb);
        if (a.pri !== b.pri) return a.pri.localeCompare(b.pri);
        return a.w.name.localeCompare(b.w.name, 'zh');
      }).forEach(function (r) {
        var w = r.w, s = r.s, wm = r.wm;
        var wr = s.tasks.filter(taskRisk).length;
        var stateCls = s.late ? ' has-late' : wr ? ' has-risk' : '';
        h += '<button class="wbs-proj' + stateCls + (w.name === proj.name ? ' on' : '') + '" data-wbsproj="' + esc(w.name) + '">';
        var wpri = (wm && wm.priority) || w.priority;
        h += '<div class="wp-top"><div class="wp-name-row">' + wbsMonthBlock(wbsPlanDate(w)) + '<b class="wp-title">' + (isKeyWbsName(w.name) ? '⭐' : '') + esc(w.name) + '</b></div>' + (wpri ? tag(wpri, wpri === 'P0' ? 'rust' : 'amber') : '') + '<span class="wbs-del" data-wbsdel="' + esc(w.name) + '" title="删除 WBS">×</span></div>';
        h += '<div class="wp-tags">' + (wm ? typeTag(wm.type) + personTag(wm.owner) : '') + '</div>';
        h += '<div class="wp-sub"><div class="bar thin"><i class="' + (s.late ? 'delay' : wr ? 'risk' : '') + '" style="width:' + s.pct + '%"></i></div><em>' + s.pct + '%</em><span style="margin-left:6px;font-size:10.5px;color:var(--brand);cursor:pointer;flex:none" data-wbsedit="' + esc(w.name) + '" title="编辑 WBS 进度">✎ 编辑</span></div>';
        h += '</button>';
      });
    }
    h += '</div>';

    h += '<div class="panel">';
    var projEnd = meta && meta.plan ? meta.plan : (stat.tasks.map(function (t) { return t.end; }).filter(Boolean).sort().pop() || null);
    h += '<div class="wbs-head"><div><div class="wbs-title"><h3>' + (st.mode === 'month' ? (st.month ? String(st.month).replace('-', '.') : '月度任务视图') : (isKeyWbsName(proj.name) ? '⭐' : '') + esc(proj.name)) + '</h3>' + (st.mode === 'month' ? '' : (meta ? typeTag(meta.type) + personTag(meta.owner) : '') + (riskN ? tag(riskN + ' 延期风险', 'amber') : '') + (stat.late ? tag(stat.late + ' 延期', 'rust') : '')) + '</div>';
    if (st.mode === 'month') {
      var mrows = st.month ? monthTaskRows(st.month) : [];
      var mActive = mrows.filter(function (r) { return !r.t.notDo; });
      var mDone = mActive.filter(function (r) { return r.t.done === '已完成'; }).length;
      h += '<div class="wh-meta">';
      h += '<div>涉及项目<b>' + uniq(mrows.map(function (r) { return r.w.name; })).length + '</b></div>';
      h += '<div>任务数<b>' + mrows.length + '</b></div>';
      h += '<div>完成率<b>' + (mActive.length ? Math.round(mDone / mActive.length * 100) : 0) + '%</b></div>';
      h += '</div>';
    } else {
      h += '<div class="wh-meta">';
      h += '<div>任务完成<b class="' + (stat.pct >= 60 ? 'ok' : '') + '">' + stat.done + ' / ' + stat.total + '</b></div>';
      h += '<div>完成率<b>' + stat.pct + '%</b></div>';
      h += '<div>计划完成<b>' + fmt(projEnd) + '</b></div>';
      h += '<div>下一任务<b>' + (stat.next ? esc(stat.next.name) + ' · ' + fmt(stat.next.start) : '全部完成') + '</b></div>';
      h += '</div>';
    }
    h += '</div>';
    if (st.mode !== 'month') {
      h += '<div class="wh-r"><div class="seg"><button class="' + (st.mode === 'list' ? 'on' : '') + '" data-wbsmode="list">任务清单</button><button class="' + (st.mode === 'gantt' ? 'on' : '') + '" data-wbsmode="gantt">时间轴</button></div>';
      h += '<div class="seg"><button class="' + ((st.only || 'all') === 'all' ? 'on' : '') + '" data-wbsonly="all">全部</button><button class="' + (st.only === 'month' ? 'on' : '') + '" data-wbsonly="month">本月</button><button class="' + (st.only === 'open' ? 'on' : '') + '" data-wbsonly="open">未完成</button><button class="' + (st.only === 'risk' ? 'on' : '') + '" data-wbsonly="risk">延期风险</button><button class="' + (st.only === 'late' ? 'on' : '') + '" data-wbsonly="late">延期</button></div>';
      h += '<span style="font-family:var(--num);font-size:9px;letter-spacing:.1em;color:var(--faint)">点击任务左侧方框标记完成</span></div>';
    }
    h += '</div>';

    if (st.mode === 'month') h += renderMonthWbs(st);
    else if (st.mode === 'gantt') h += renderGantt(proj, st.only);
    else h += renderTaskList(proj, st);
    h += '</div></div>';
    h += '<div style="margin-top:10px;font-size:10.5px;color:var(--faint)">提醒：页面修改仅保存在本机浏览器（可导出备份）。正式的项目记录请同步更新到《产品项目管理表.xlsx》，再运行 <code style="font-family:var(--num)">python tools/build_data.py</code> 刷新。</div>';
    return h;
  }

  function monthTaskRows(month) {
    var y = +month.slice(0, 4), mo = +month.slice(5, 7);
    var start = month + '-01', end = iso(new Date(y, mo, 0));
    var rows = [];
    var delayMap = {};
    D.wbs.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'zh'); }).forEach(function (w) {
      var wm = wbsProjectMeta(w.name);
      sortedPhases(w).forEach(function (ph) {
        ph.tasks.map(taskEff).forEach(function (t) {
          var due = t.end || t.start;
          var inMonth = !!(due && due >= start && due <= end);
          if (!inMonth && t.taskKey) {
            if (!delayMap[w.name]) delayMap[w.name] = delayedTaskMap(w.name);
            var views = delayMap[w.name][t.taskKey] || [];
            inMonth = views.some(function (v) {
              var vd = v.end || v.start;
              return !!vd && vd >= start && vd <= end;
            });
          }
          if (!inMonth) return;
          rows.push({ w: w, ph: ph, t: t, wm: wm });
        });
      });
    });
    return rows;
  }

  function renderMonthWbs(st) {
    var months = D.meta.months || [];
    if (!months.length) return '<div class="empty">暂无月份数据</div>';
    var month = st.month;
    if (!month || !months.some(function (m) { return m.key === month; })) {
      month = months.some(function (m) { return m.key === currentMonthKey(); }) ? currentMonthKey() : months[0].key;
    }
    st.month = month;
    var rows = monthTaskRows(month);
    var dmCache = {};
    var h = '<div class="panel-body">';
    h += '<div class="table-scroll"><table class="tbl task-tbl"><thead><tr><th style="width:96px">产品/项目</th><th style="width:52px">序号</th><th>任务</th><th style="width:120px">责任部门</th><th style="width:54px">工时</th><th style="width:168px">计划时间</th><th style="width:112px">实际完成</th><th style="width:104px">状态</th><th style="width:82px">完成情况</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var dm = dmCache[r.w.name] || (dmCache[r.w.name] = delayedTaskMap(r.w.name));
      var dviews = dm[r.t.taskKey] || [];
      var t = enrichTaskStatus(r.t, dviews, wbsProjectMeta(r.w.name));
      var isDone = t.done === '已完成', stt = taskStatus(t);
      h += '<tr class="' + (t.notDo ? 'notdo' : taskLate(t) ? 'overdue' : taskRisk(t) ? 'risk' : '') + '" data-act="goto-wbs" data-id="' + esc(r.w.name) + '">';
      h += '<td class="name" style="white-space:normal;word-break:break-all">' + (isKeyWbsName(r.w.name) ? '⭐' : '') + esc(r.w.name) + '</td>';
      h += '<td class="num faint">' + esc(t.seq) + '</td>';
      h += '<td class="t-name"><small>' + esc(r.ph.name) + '</small>' + (t.milestone ? '<span class="ms">★</span>' : '') + esc(t.name) + (t.output ? '<small>' + esc(t.output) + '</small>' : '') + '</td>';
      h += '<td class="muted" style="font-size:10.5px">' + esc(t.dept) + '</td>';
      h += '<td class="num">' + (t.days == null ? '—' : t.days) + changeDaysLines(dviews) + '</td>';
      h += '<td class="num" style="font-size:10.5px">' + wbsPlanTimeHtml(t, dviews) + '</td>';
      h += '<td><input class="date-in" type="date" value="' + esc(t.actual || '') + '" data-wbsactual="' + esc(t.taskKey) + '" title="点击选择实际完成日期"></td>';
      h += '<td class="nowrap">' + tag(stt.text, stt.cls) + '</td>';
      h += '<td><button class="done-toggle ' + (isDone ? 'on' : '') + '" data-wbsdone="' + esc(t.taskKey) + '"' + (t.notDo ? ' disabled' : '') + '><span class="box"></span>' + (isDone ? '已完成' : '未完成') + '</button></td>';
      h += '</tr>';
    });
    if (!rows.length) h += '<tr><td colspan="9"><div class="empty"><b>该月没有任务</b>切换其它月份查看</div></td></tr>';
    h += '</tbody></table></div></div>';
    return h;
  }

  function filterWbsTasks(tasks, only) {
    if (only === 'month') return tasks.filter(function (t) { return monthKeyOf(t._statusEnd || t.end || t.month) === currentMonthKey(); });
    if (only === 'open') return tasks.filter(function (t) { return t.done !== '已完成'; });
    if (only === 'risk') return tasks.filter(function (t) { return taskRisk(t); });
    if (only === 'late') return tasks.filter(function (t) { return taskLate(t); });
    return tasks;
  }

  function renderTaskList(proj, st) {
    var h = '';
    var delayMap = delayedTaskMap(proj.name);
    var meta = wbsProjectMeta(proj.name);
    sortedPhases(proj).forEach(function (ph, pi) {
      var allPhaseBase = ph.tasks.map(taskEff);
      var allPhaseTasks = allPhaseBase.map(function (t) { return enrichTaskStatus(t, delayMap[t.taskKey] || [], meta); });
      var tasks = filterWbsTasks(allPhaseTasks, st.only || 'all');
      if (!tasks.length) return;
      var activeTasks = tasks.filter(function (t) { return !t.notDo; });
      var done = activeTasks.filter(function (t) { return t.done === '已完成'; }).length;
      var late = activeTasks.filter(taskLate).length;
      var risky = activeTasks.filter(taskRisk).length;
      var pStarts = allPhaseBase.map(function (t) { return t.start; }).filter(Boolean).sort();
      var pEnds = allPhaseBase.map(function (t) { return t.end; }).filter(Boolean).sort();
      var pRange = (pStarts.length && pEnds.length) ? fmt(pStarts[0]) + ' → ' + fmt(pEnds[pEnds.length - 1]) : '';
      var phaseDelayMap = {};
      allPhaseBase.forEach(function (t) {
        (delayMap[t.taskKey] || []).forEach(function (v) {
          var key = String(v.seq);
          if (!phaseDelayMap[key]) phaseDelayMap[key] = { seq: v.seq, start: v.start, end: v.end, type: v.type || '延期' };
          else {
            if (v.start && (!phaseDelayMap[key].start || v.start < phaseDelayMap[key].start)) phaseDelayMap[key].start = v.start;
            if (v.end > phaseDelayMap[key].end) { phaseDelayMap[key].end = v.end; phaseDelayMap[key].type = v.type || '延期'; }
          }
        });
      });
      var delayLines = '';
      if (pStarts.length) {
        delayLines = Object.keys(phaseDelayMap).sort(function (a, b) { return (+a || 0) - (+b || 0); }).map(function (k) {
          var d = phaseDelayMap[k];
          return '<span style="color:#C62828">第' + esc(d.seq) + '次变更-' + esc(d.type || '延期') + '-' + fmt(d.start) + '➡' + fmt(d.end) + '</span>';
        }).join('');
      }
      var planBlock = pRange ? '<span style="display:inline-flex;flex-direction:row;align-items:center;gap:10px;flex-wrap:wrap;margin-left:8px;font-size:10.5px;color:#000;font-weight:400"><span>' + pRange + '</span>' + delayLines + '</span>' : '';
      var phaseKey = proj.name + '|' + ph.name;
      var closed = (Object.prototype.hasOwnProperty.call(st.closed, phaseKey) ? !!st.closed[phaseKey] : phaseAllNotDo(ph)) ? ' closed' : '';
      h += '<div class="phase' + closed + '" data-phase="' + esc(ph.name) + '">';
      h += '<div class="phase-head" data-act="toggle-phase" data-phase="' + esc(ph.name) + '">';
      h += '<span class="ph-no">' + (pi + 1) + '</span><b>' + esc(ph.name) + '</b>' + planBlock;
      if (late) h += tag(late + ' 延期', 'rust');
      if (risky) h += tag(risky + ' 延期风险', 'amber');
      h += '<div class="bar thin"><i class="' + (late ? 'delay' : risky ? 'risk' : '') + '" style="width:' + pct(done, activeTasks.length) + '%"></i></div>';
      h += '<span class="ph-pct">' + pct(done, activeTasks.length) + '%</span><span class="caret"></span></div>';
      h += '<div class="phase-body"><table class="tbl task-tbl"><thead><tr><th style="width:52px">序号</th><th>任务</th><th style="width:120px">责任部门</th><th style="width:54px">工时</th><th style="width:168px">计划时间</th><th style="width:112px">实际完成</th><th style="width:104px">状态</th><th style="width:82px">完成情况</th></tr></thead><tbody>';
      tasks.forEach(function (t) {
        var isDone = t.done === '已完成';
        var stt = taskStatus(t);
        var dviews = delayMap[t.taskKey] || [];
        h += '<tr class="' + (t.notDo ? 'notdo' : taskLate(t) ? 'overdue' : taskRisk(t) ? 'risk' : '') + '">';
        h += '<td class="num faint">' + esc(t.seq) + '</td>';
        h += '<td class="t-name">' + (t.milestone ? '<span class="ms">★</span>' : '') + esc(t.name) + (t.output ? '<small>' + esc(t.output) + (t.note ? ' · ' + esc(t.note) : '') + '</small>' : (t.note ? '<small>' + esc(t.note) + '</small>' : '')) + '</td>';
        h += '<td class="muted" style="font-size:10.5px">' + esc(t.dept) + '</td>';
        h += '<td class="num">' + (t.days == null ? '—' : t.days) + changeDaysLines(dviews) + '</td>';
        h += '<td class="num" style="font-size:10.5px">' + wbsPlanTimeHtml(t, dviews) + '</td>';
        h += '<td><input class="date-in" type="date" value="' + esc(t.actual || '') + '" data-wbsactual="' + esc(t.taskKey) + '" title="点击选择实际完成日期"></td>';
        h += '<td class="nowrap">' + tag(stt.text, stt.cls) + '</td>';
        h += '<td><button class="done-toggle ' + (isDone ? 'on' : '') + '" data-wbsdone="' + esc(t.taskKey) + '"' + (t.notDo ? ' disabled' : '') + '><span class="box"></span>' + (isDone ? '已完成' : '未完成') + '</button></td>';
        h += '</tr>';
      });
      h += '</tbody></table></div></div>';
    });
    return h;
  }

  function renderGantt(proj, only) {
    var tasks = filterWbsTasks(flattenWbs(proj).map(taskEff), only || 'all')
      .filter(function (t) { return t.start && t.end; });
    if (!tasks.length) return '<div class="empty">当前筛选条件下没有计划时间，无法生成时间轴</div>';
    var delayMap = delayedTaskMap(proj.name);
    var minD = tasks.reduce(function (a, t) { return t.start < a ? t.start : a; }, tasks[0].start);
    var maxD = tasks.reduce(function (a, t) { return t.end > a ? t.end : a; }, tasks[0].end);
    var min = parse(minD); min = new Date(min.getFullYear(), min.getMonth(), 1);
    var max = parse(maxD); max = new Date(max.getFullYear(), max.getMonth() + 2, 0);
    var total = diffDays(iso(min), iso(max)) + 1;
    var months = [];
    var cursor = new Date(min.getFullYear(), min.getMonth(), 1);
    while (cursor <= max) {
      var next = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      months.push({ label: cursor.getFullYear() + '.' + pad(cursor.getMonth() + 1), start: iso(cursor), frac: diffDays(iso(cursor), iso(next)) / total });
      cursor = next;
    }
    var h = '<div class="gantt"><div class="gantt-inner">';
    h += '<div class="gantt-head" style="--n:' + months.length + '"><div class="g-corner">任务 / 月份</div>';
    months.forEach(function (m) { h += '<div>' + m.label + '</div>'; });
    h += '</div>';

    var todayLeft = null;
    if (iso(min) <= TODAY && TODAY <= iso(max)) todayLeft = diffDays(iso(min), TODAY) / total * 100;

    var gMeta = wbsProjectMeta(proj.name);
    sortedPhases(proj).forEach(function (ph, pi) {
      var gAllBase = ph.tasks.map(taskEff);
      var gAll = gAllBase.map(function (t) { return enrichTaskStatus(t, delayMap[t.taskKey] || [], gMeta); });
      var rows = filterWbsTasks(gAll, only || 'all');
      if (!rows.length) return;
      var gs = gAllBase.map(function (t) { return t.start; }).filter(Boolean).sort();
      var ge = gAllBase.map(function (t) { return t.end; }).filter(Boolean).sort();
      var gRange = (gs.length && ge.length) ? fmt(gs[0]) + ' → ' + fmt(ge[ge.length - 1]) : '';
      var gDelayMap = {};
      gAllBase.forEach(function (t) {
        (delayMap[t.taskKey] || []).forEach(function (v) {
          var key = String(v.seq);
          if (!gDelayMap[key]) gDelayMap[key] = { seq: v.seq, start: v.start, end: v.end, type: v.type || '延期' };
          else {
            if (v.start && (!gDelayMap[key].start || v.start < gDelayMap[key].start)) gDelayMap[key].start = v.start;
            if (v.end > gDelayMap[key].end) { gDelayMap[key].end = v.end; gDelayMap[key].type = v.type || '延期'; }
          }
        });
      });
      var gDelayLines = '';
      if (gs.length) {
        gDelayLines = Object.keys(gDelayMap).sort(function (a, b) { return (+a || 0) - (+b || 0); }).map(function (k) {
          var d = gDelayMap[k];
          return '<span style="color:#C62828">第' + esc(d.seq) + '次变更-' + esc(d.type || '延期') + '-' + fmt(d.start) + '➡' + fmt(d.end) + '</span>';
        }).join('');
      }
      var gPlanBlock = gRange ? '<span style="display:inline-flex;flex-direction:row;align-items:center;gap:10px;flex-wrap:wrap;margin-left:8px;font-size:10px;color:#000;font-weight:400"><span>' + gRange + '</span>' + gDelayLines + '</span>' : '';
      h += '<div class="gantt-phase"><span class="num">' + (pi + 1) + '</span>' + esc(ph.name) + gPlanBlock + '</div>';
      rows.forEach(function (t) {
        var gdvs = delayMap[t.taskKey] || [];
        var gdTitle = gdvs.map(function (v) { return '\n第' + v.seq + '次变更-' + (v.type || '延期') + '-' + fmt(v.start) + '➡' + fmt(v.end); }).join('');
        h += '<div class="gantt-row" style="--n:' + months.length + '">';
        h += '<div class="g-label"><span class="seq">' + esc(t.seq) + '</span><b title="' + esc(t.name) + '">' + esc(t.name) + '</b>' + taskDelayPlanLines(gdvs, 'span', 'g-delay-line') + '</div>';
        h += '<div class="gantt-track" style="--n:' + months.length + '">';
        months.forEach(function (m) {
          var left = diffDays(iso(min), m.start) / total * 100;
          h += '<i class="gline" style="position:absolute;top:0;bottom:0;left:' + left + '%;width:1px;background:var(--line-2)"></i>';
        });
        if (todayLeft != null) h += '<div class="gantt-today" style="left:' + todayLeft + '%"></div>';
        if (t.start && t.end) {
          var l = diffDays(iso(min), t.start) / total * 100;
          var w = (diffDays(t.start, t.end) + 1) / total * 100;
          var cls = t.done === '已完成' ? 'done' : taskLate(t) ? 'late' : taskRisk(t) ? 'risk' : 'now';
          h += '<div class="gantt-bar ' + cls + '" style="left:' + l + '%;width:' + clamp(w, 0.6, 100) + '%" title="' + esc(t.name + ' ' + fmt(t.start) + ' → ' + fmt(t.end) + gdTitle) + '"><span>' + (t.days != null ? t.days + 'd' : '') + '</span></div>';
        }
        h += '</div></div>';
      });
    });
    h += '</div></div>';
    h += '<div class="legend" style="padding:10px 16px;border-top:1px solid var(--line-2)"><span><i style="background:var(--teal)"></i>已完成</span><span><i style="background:var(--blue)"></i>进行中 / 未开始</span><span><i style="background:var(--rust)"></i>已延期</span><span><i style="background:#F2C811"></i>延期风险</span><span><i style="background:var(--rust);opacity:.5"></i>今日</span></div>';
    return h;
  }

  /* ---------------- 抽屉详情 ---------------- */
  function openDrawer(kicker, html) {
    $('#drawerKicker').textContent = kicker;
    $('#drawerBody').innerHTML = html;
    $('#drawer').hidden = false;
    $('#drawerMask').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeDrawer() {
    $('#drawer').hidden = true;
    $('#drawerMask').hidden = true;
    document.body.style.overflow = '';
  }

  /* ---------------- 编辑弹窗：项目 / 重点项目 / 回收站 ---------------- */
  function openModal(title, html) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    var m = document.querySelector('.modal'); if (m) m.style.width = '';
    $('#modalMask').hidden = false;
  }
  function closeModal() {
    $('#modalMask').hidden = true;
    var m = document.querySelector('.modal'); if (m) { m.classList.remove('wide'); m.style.width = ''; }
  }

  var ANCHOR_STAGE = { '1.4': 0, '2.6': 1, '3.2': 2, '4.2': 3, '5.4': 4 };

  function planFromAnchor(months, code, dateStr) {
    var tpl = WBS_TPL[months];
    var stageMap = ANCHOR_STAGE;
    var idx = stageMap[code];
    if (!tpl || idx == null || !dateStr) return null;
    var anchorEnd = parse(dateStr);
    if (!isWorkdayDate(anchorEnd)) anchorEnd = prevWd(anchorEnd);
    var back = 0;
    for (var i = 1; i <= idx; i++) back += tpl.budgets[i];
    var cdcp = addMonthsDate(anchorEnd, -back);
    var target = addMonthsDate(cdcp, months);
    return iso(lastWd(target.getFullYear(), target.getMonth() + 1));
  }

  function syncKeyFromPool(k, p) {
    k.type = p.type; k.status = p.status; k.done = p.done;
    k.owner = p.owner; k.plan = p.plan; k.actual = p.actual;
    k.priority = p.priority; k.note = p.note;
    k.started = p.started; k.founded = p.founded;
    k.smallReview = p.smallReview; k.pilotReview = p.pilotReview;
    return k;
  }
  function ensureKey(p) {
    var k = D.keyProjects.filter(function (x) { return x.name === p.name; })[0];
    if (!k) {
      var orig = (D_ALL && D_ALL.keyProjects || []).filter(function (x) { return x.name === p.name; })[0];
      k = orig ? cloneObj(orig) : poolToKey(p);
      syncKeyFromPool(k, p);
      D.keyProjects.push(k);
    }
    p.isKey = true;
    APP.unkeyed = (APP.unkeyed || []).filter(function (n) { return n !== p.name; });
    APP.mapPlan[p.name] = p.plan || null;
    APP.keyPatches[k.id] = cloneObj(k);
    return k;
  }
  function removeKeyByName(name) {
    D.keyProjects = D.keyProjects.filter(function (k) { return k.name !== name; });
    if (APP.unkeyed.indexOf(name) < 0) APP.unkeyed.push(name);
  }

  function wbsTemplateMonths(w) {
    if (!w || !w.phases || !w.phases.length) return null;
    if (w.phases.length === 3) return '4';
    var six = w.phases.some(function (ph) {
      return ph.tasks.some(function (t) { return String(t.name).indexOf('外发小试') >= 0; });
    });
    return six ? '6' : '4';
  }
  function wbsMatchesMonths(w, months) {
    if (!w || !w.phases) return false;
    var six = w.phases.some(function (ph) {
      return ph.tasks.some(function (t) { return String(t.name).indexOf('外发小试') >= 0; });
    });
    if (months === '6') return w.phases.length === 5 && six;
    return w.phases.length === 5 && !six;
  }

  var WBS_FORM_DRAFT = null;
  var wbsEditorEl = null, wbsEditorCancelCb = null;
  function closeWbsEditor(silent) {
    var cb = wbsEditorCancelCb;
    wbsEditorCancelCb = null;
    if (wbsEditorEl && wbsEditorEl.parentNode) wbsEditorEl.parentNode.removeChild(wbsEditorEl);
    wbsEditorEl = null;
    document.body.style.overflow = '';
    if (!silent && cb) { try { cb(); } catch (e) {} }
  }
  function wbsDerivePhaseRange(ph) {
    if (!ph.start || !ph.end) {
      var ss = (ph.tasks || []).map(function (t) { return t.start; }).filter(Boolean).sort();
      var ee = (ph.tasks || []).map(function (t) { return t.end; }).filter(Boolean).sort();
      if (!ph.start) ph.start = ss.length ? ss[0] : null;
      if (!ph.end) ph.end = ee.length ? ee[ee.length - 1] : null;
    }
    return ph;
  }
  function wbsProtectedMap(durs) {
    var min = Math.min.apply(null, durs), map = {};
    durs.forEach(function (d, i) { if (d === min) map[i] = true; });
    if (Object.keys(map).length === durs.length) map = {};
    return map;
  }
  function wbsFitDurs(durs, cap, protectMap) {
    durs = durs.slice();
    var total = durs.reduce(function (a, b) { return a + b; }, 0), guard = 0;
    while (total > cap && guard++ < 5000) {
      var big = -1;
      for (var i = 0; i < durs.length; i++) if (!protectMap[i] && durs[i] > 1 && (big < 0 || durs[i] > durs[big])) big = i;
      if (big < 0) break;
      durs[big]--; total--;
    }
    while (total < cap && guard++ < 5000) {
      var small = -1;
      for (var j = 0; j < durs.length; j++) if (!protectMap[j] && (small < 0 || durs[j] > durs[small])) small = j;
      if (small < 0) break;
      durs[small]++; total++;
    }
    return durs;
  }
  function wbsScheduleBack(tasks, durs, endDate) {
    var end = parse(endDate);
    if (!end) return;
    for (var i = tasks.length - 1; i >= 0; i--) {
      var s = addWdBack(end, durs[i]);
      tasks[i].start = iso(s); tasks[i].end = iso(end); tasks[i].days = durs[i];
      tasks[i].month = s.getFullYear() + '年' + (s.getMonth() + 1) + '月';
      end = prevWd(s);
    }
  }
  function wbsScheduleForward(tasks, durs, startDate) {
    var cur = parse(startDate);
    if (!cur) return;
    for (var i = 0; i < tasks.length; i++) {
      var e = addWdForward(cur, durs[i] - 1);
      tasks[i].start = iso(cur); tasks[i].end = iso(e); tasks[i].days = durs[i];
      tasks[i].month = cur.getFullYear() + '年' + (cur.getMonth() + 1) + '月';
      cur = nextWd(e);
    }
  }
  function wbsReflowPhase(ph) {
    if (!ph || ph.notDo || !ph.start || !ph.end) return;
    var active = ph.tasks.filter(function (t) { return !t.notDo; });
    if (!active.length) return;
    var cap = Math.max(active.length, workdaysBetween(parse(ph.start), parse(ph.end)));
    var durs = active.map(function (t) { return Math.max(1, +(t.days || 1)); });
    wbsScheduleBack(active, wbsFitDurs(durs, cap, wbsProtectedMap(durs)), ph.end);
  }
  function wbsReflowAround(ph, taskIndex) {
    if (!ph || ph.notDo || !ph.start || !ph.end) return;
    var fixed = ph.tasks[taskIndex];
    if (!fixed || fixed.notDo) return;
    var active = ph.tasks.filter(function (t) { return !t.notDo; });
    var pos = active.indexOf(fixed);
    if (pos < 0) return;
    var before = active.slice(0, pos), after = active.slice(pos + 1);
    if (before.length) {
      var bEnd = prevWd(parse(fixed.start));
      var bCap = Math.max(before.length, workdaysBetween(parse(ph.start), bEnd));
      var bDurs = before.map(function (t) { return Math.max(1, +(t.days || 1)); });
      wbsScheduleBack(before, wbsFitDurs(bDurs, bCap, wbsProtectedMap(bDurs)), iso(bEnd));
    }
    if (after.length) {
      var aStart = nextWd(parse(fixed.end));
      var aCap = Math.max(after.length, workdaysBetween(aStart, parse(ph.end)));
      var aDurs = after.map(function (t) { return Math.max(1, +(t.days || 1)); });
      wbsScheduleForward(after, wbsFitDurs(aDurs, aCap, wbsProtectedMap(aDurs)), iso(aStart));
    }
  }
  function openWbsEditor(ctx) {
    var es = {
      name: ctx.name || '', type: ctx.type || '', plan: ctx.plan || '',
      months: ctx.months || '', anchor: ctx.anchor || '', anchorDate: ctx.anchorDate || '',
      phases: null, delayRecords: cloneObj(ctx.delayRecords || []), ctx: ctx, custom: false
    };
    if (ctx.phases && ctx.phases.length) {
      es.phases = cloneObj(ctx.phases);
      es.custom = es.phases.some(function (ph) { return !!ph._customTasks; });
      es.phases.forEach(function (ph) {
        (ph.tasks || []).forEach(function (t) {
          var eff = taskEff(t);
          t.start = eff.start; t.end = eff.end; t.days = eff.days;
          t.done = eff.done; t.actual = eff.actual; t.notDo = eff.notDo;
          if (eff.status != null) t.status = eff.status;
          delete t._delayStart; delete t._delayEnd;
        });
        wbsDerivePhaseRange(ph);
        if (ph.notDo == null) ph.notDo = false;
        ph.tasks.forEach(function (t) { if (t.notDo == null) t.notDo = false; });
      });
      if (es.anchor) {
        var at0 = null;
        es.phases.forEach(function (ph) { ph.tasks.forEach(function (t) { if (String(t.seq) === String(es.anchor)) at0 = t; }); });
        if (at0 && at0.end) es.anchorDate = at0.end;
      }
    }
    closeWbsEditor();
    var mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.style.zIndex = '300';
    mask.innerHTML = '<style>' +
      '.wbs-editor-top{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:14px;background:var(--surface-3);border:1px solid var(--border);border-radius:8px;margin-bottom:12px}' +
      '.wbs-editor-top label{display:flex;flex-direction:column;gap:6px;font-size:11.5px;color:var(--text-2);font-weight:600}' +
      '.wbs-editor-top select,.wbs-editor-top input{height:32px;border:1px solid var(--border-strong);border-radius:4px;background:var(--surface);color:var(--text);padding:4px 8px;font-size:12px;width:100%;box-sizing:border-box}' +
      '.wbs-editor-hint{font-size:11.5px;color:var(--text-3);margin:0 0 10px;line-height:1.5}' +
      '.wbs-editor-hintbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 10px}' +
      '.wbs-editor-hintbar .wbs-editor-hint{margin:0;flex:1}' +
      '.wbs-editor-hintbar .btn{flex:none;white-space:nowrap}' +
      '.wbs-custom-toolbar{display:flex;align-items:center;gap:10px;margin:0 0 8px}' +
      '.wbs-custom-toolbar .btn{flex:none;white-space:nowrap}' +
      '.wbs-custom-toolbar span{font-size:10.5px;color:var(--text-3)}' +
      '.wbs-custom-line{display:flex;align-items:center;gap:6px}' +
      '.wbs-mini-btn{width:24px;height:24px;border:1px solid var(--border-strong);border-radius:4px;background:var(--surface);color:var(--text-2);font-size:14px;line-height:1;cursor:pointer;padding:0;flex:none}' +
      '.wbs-mini-btn:hover{border-color:var(--brand);color:var(--brand)}' +
      '.wbs-prev-cell{color:var(--text-3)}' +
      '.wbs-editor-wrap{border:1px solid var(--border);border-radius:8px;overflow:auto;max-height:54vh;background:var(--surface)}' +
      '.wbs-editor-table{width:100%;border-collapse:collapse;font-size:11.5px}' +
      '.wbs-editor-table th{position:sticky;top:0;z-index:2;background:var(--surface-3);color:var(--text-2);font-size:11px;font-weight:600;text-align:left;padding:9px 10px;border-bottom:1px solid var(--border)}' +
      '.wbs-editor-table td{padding:7px 10px;border-bottom:1px solid var(--border);vertical-align:middle}' +
      '.wbs-editor-table tr.wbs-phase-row{background:var(--surface-3)}' +
      '.wbs-editor-table tr.wbs-phase-row td{border-top:1px solid var(--border-strong);font-weight:600}' +
      '.wbs-editor-table tr.wbs-task-row:hover{background:rgba(0,0,0,.025)}' +
      '.wbs-editor-table input[type=date]{height:28px;width:132px;font-size:11px;border:1px solid var(--border);border-radius:4px;padding:2px 4px;background:var(--surface);color:var(--text);box-sizing:border-box}' +
      '.wbs-editor-table select{height:28px;font-size:11px;border:1px solid var(--border);border-radius:4px;background:var(--surface);color:var(--text)}' +
      '.wbs-editor-table input[type=text],.wbs-editor-table input[type=number]{height:28px;font-size:11px;border:1px solid var(--border);border-radius:4px;padding:2px 5px;background:var(--surface);color:var(--text);box-sizing:border-box}' +
      '.wbs-prev-input{width:72px}' +
      '.wbs-name-input{flex:1;min-width:130px;width:auto}' +
      '.wbs-days-input{width:54px}' +
      '.wbs-editor-table .wbs-task-name{display:flex;flex-direction:column;gap:2px;line-height:1.35;white-space:normal}' +
      '.wbs-editor-table .wbs-seq{font-size:10px;color:var(--text-3)}' +
      '.wbs-editor-table .wbs-phase-name{display:flex;align-items:center;gap:8px}' +
      '.wbs-editor-table .wbs-phase-tag{font-size:9.5px;font-weight:500;color:var(--text-3);background:var(--surface);border:1px solid var(--border);border-radius:999px;padding:1px 7px}' +
      '.wbs-editor-table .wbs-days{font-variant-numeric:tabular-nums;color:var(--text-2)}' +
      '.wbs-editor-disabled{opacity:.45}' +
      '.wbs-delay-card{border:1px solid var(--border);border-radius:8px;background:var(--surface);padding:12px 14px;margin-bottom:12px}' +
      '.wbs-delay-head{display:flex;align-items:baseline;gap:10px;margin-bottom:8px}' +
      '.wbs-delay-head b{font-size:12px}' +
      '.wbs-delay-head span{font-size:10.5px;color:var(--text-3)}' +
      '.wbs-delay-row{display:flex;align-items:center;gap:10px;padding:4px 0;font-size:11.5px}' +
      '.wbs-delay-seq{color:var(--orange);font-weight:600;min-width:64px}' +
      '.wbs-delay-node{flex:1;color:var(--text-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.wbs-delay-row input{height:28px;border:1px solid var(--border);border-radius:4px;padding:2px 4px;font-size:11px;background:var(--surface);color:var(--text)}' +
      '.wbs-delay-sub{display:block;font-size:9.5px;color:var(--text-3);margin-top:2px;white-space:nowrap}' +
      '.wbs-delay-line{display:flex;align-items:center;gap:4px;margin-top:3px}' +
      '.wbs-delay-line input{width:118px!important}' +
      '.wbs-delay-tag{font-size:9px;color:var(--orange);font-weight:600;min-width:26px}' +
      '.wbs-editor-savebar{display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-top:12px}' +
      '</style><div class="modal" style="width:min(1240px,98vw)"><div class="modal-head"><b>WBS 进度编辑</b><button class="icon-btn" type="button" data-wbs-editor-close title="关闭">✕</button></div><div class="modal-body" id="wbsEditorBody"></div></div>';
    document.body.appendChild(mask);
    wbsEditorEl = mask;
    wbsEditorCancelCb = ctx.onCancel || null;
    document.body.style.overflow = 'hidden';
    var body = $('#wbsEditorBody');
    var lastDelayViews = {};
    function wbsAllTaskEntries() {
      var list = [];
      (es.phases || []).forEach(function (ph, pi) {
        (ph.tasks || []).forEach(function (t, ti) { list.push({ ph: ph, pi: pi, t: t, ti: ti, oldSeq: t.seq == null ? '' : String(t.seq) }); });
      });
      return list;
    }
    function customRenumber() {
      if (!es.phases) return;
      var all = wbsAllTaskEntries();
      es.phases.forEach(function (ph, pi) {
        ph._customTasks = true;
        (ph.tasks || []).forEach(function (t, ti) {
          t.seq = (pi + 1) + '.' + (ti + 1);
          if (es.name) t.taskKey = es.name + '|' + t.seq;
        });
      });
      all.forEach(function (x, idx) {
        var pv = x.t.prev;
        if (pv == null || pv === '') return;
        var ref = null;
        all.forEach(function (y) { if (!ref && y.oldSeq === String(pv)) ref = y; });
        if (ref) x.t.prev = String(ref.t.seq);
        else x.t.prev = idx > 0 ? String(all[idx - 1].t.seq) : '';
      });
    }
    function addCustomPhase() {
      es.custom = true;
      if (!es.phases) es.phases = [];
      es.phases.push({ name: '新阶段' + (es.phases.length + 1), tasks: [], start: null, end: null, notDo: false, _customTasks: true });
      customRenumber();
      render();
    }
    function addCustomTask(pi) {
      var ph = es.phases && es.phases[pi];
      if (!ph) return;
      ph.tasks = ph.tasks || [];
      if (ph.notDo) ph.notDo = false;
      var t = { name: '新任务', seq: '', status: '正常', done: '未完成', dept: '', days: 1, prev: '', month: '', start: '', end: '', actual: null, milestone: false, output: '', note: '', notDo: false, taskKey: '' };
      ph.tasks.push(t);
      customRenumber();
      var all = wbsAllTaskEntries();
      var idx = -1;
      all.forEach(function (x, i) { if (x.t === t) idx = i; });
      if (idx >= 0) {
        var prevSeq = idx > 0 ? String(all[idx - 1].t.seq) : '';
        t.prev = prevSeq;
        if (idx + 1 < all.length) {
          var nt = all[idx + 1].t;
          if (nt.prev == null || nt.prev === '' || String(nt.prev) === prevSeq) nt.prev = String(t.seq);
        }
      }
      render();
    }
    function deleteCustomPhase(pi) {
      if (!es.phases || !es.phases[pi]) return;
      es.phases.splice(pi, 1);
      customRenumber();
      render();
    }
    function deleteCustomTask(pi, ti) {
      var ph = es.phases && es.phases[pi];
      if (!ph || !ph.tasks || !ph.tasks[ti]) return;
      ph.tasks.splice(ti, 1);
      customRenumber();
      render();
    }
    function monthOptsHtml() {
      return [['4', '4 个月'], ['6', '6 个月']].map(function (o) {
        return '<option value="' + o[0] + '"' + (es.months === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('');
    }
    function anchorOptsHtml() {
      return '<option value="">—</option>' + ['1.4|CDCP 产品概念决策评审', '2.6|项目立项', '3.2|TR3 小试技术评审', '4.2|TR4 中试技术评审', '5.4|ADCP 产品中试转产评审'].map(function (x) {
        var a = x.split('|');
        return '<option value="' + a[0] + '"' + (es.anchor === a[0] ? ' selected' : '') + '>' + a[0] + ' ' + a[1] + '</option>';
      }).join('');
    }
    function generate() {
      if (!(es.months && es.anchor && es.anchorDate)) return;
      var plan;
      if (es.anchor === '5.4') {
        var ad = parse(es.anchorDate);
        if (!ad) return;
        if (!isWorkdayDate(ad)) ad = prevWd(ad);
        plan = iso(ad);
      } else {
        plan = planFromAnchor(+es.months, es.anchor, es.anchorDate);
        if (!plan) plan = es.plan;
      }
      if (!plan) return;
      es.plan = plan;
      var nw = buildWbsProject(es.name, +es.months, plan);
      if (!nw) return;
      nw.phases.forEach(function (ph) { delete ph._customTasks; ph.notDo = false; ph.tasks.forEach(function (t) { t.notDo = false; }); wbsDerivePhaseRange(ph); });
      var at = null;
      nw.phases.forEach(function (ph) { ph.tasks.forEach(function (t) { if (String(t.seq) === String(es.anchor)) at = t; }); });
      if (es.anchor === '5.4' && at && at.end) es.anchorDate = at.end;
      es.phases = nw.phases;
      es.custom = false;
      syncAnchorFromPhases();
    }
    function wbsLastActiveEnd() {
      if (!es.phases) return null;
      var last = null;
      es.phases.forEach(function (ph) {
        if (ph.notDo) return;
        ph.tasks.forEach(function (t) { if (!t.notDo && t.end) last = t.end; });
      });
      return last;
    }
    function syncAnchorFromPhases() {
      if (!es.phases) return;
      if (es.anchor) {
        var at = null;
        es.phases.forEach(function (ph) { ph.tasks.forEach(function (t) { if (String(t.seq) === String(es.anchor)) at = t; }); });
        if (at && at.end) es.anchorDate = at.end;
      }
      var lastEnd = wbsLastActiveEnd();
      if (lastEnd) es.plan = lastEnd;
    }
    function scheduleDelayForward(tasks, durs, startIso, seq) {
      var cur = parse(startIso);
      if (!cur) return;
      for (var i = 0; i < tasks.length; i++) {
        var e = addWdForward(cur, durs[i] - 1);
        tasks[i]._delayEdits = tasks[i]._delayEdits || {};
        tasks[i]._delayEdits[String(seq)] = { start: iso(cur), end: iso(e) };
        cur = nextWd(e);
      }
    }
    function cascadePhases(index) {
      if (!es.phases) return;
      var ph = es.phases[index];
      if (!ph || !ph.start || !ph.end) return;
      var nextStart = ph.start;
      for (var i = index - 1; i >= 0; i--) {
        var p = es.phases[i];
        if (!p.start || !p.end) continue;
        var dur = Math.max(1, workdaysBetween(parse(p.start), parse(p.end)));
        var pe = prevWd(parse(nextStart));
        var ps = addWdBack(pe, dur);
        p.start = iso(ps); p.end = iso(pe);
        wbsReflowPhase(p);
        nextStart = p.start;
      }
      var prevEnd = ph.end;
      for (var j = index + 1; j < es.phases.length; j++) {
        var q = es.phases[j];
        if (!q.start || !q.end) continue;
        var dur2 = Math.max(1, workdaysBetween(parse(q.start), parse(q.end)));
        var qs = nextWd(parse(prevEnd));
        var qe = addWdForward(qs, dur2 - 1);
        q.start = iso(qs); q.end = iso(qe);
        wbsReflowPhase(q);
        prevEnd = q.end;
      }
    }
    function normalizeWbsDates() {
      if (es.anchorDate) {
        var ad = parse(es.anchorDate);
        if (ad && !isWorkdayDate(ad)) es.anchorDate = iso(prevWd(ad));
      }
      if (!es.phases) return;
      (es.delayRecords || []).forEach(function (rec) {
        if (!rec.plan) return;
        var d = parse(rec.plan);
        if (d && !isWorkdayDate(d)) rec.plan = iso(prevWd(d));
      });
      es.phases.forEach(function (ph) {
        if (ph.start) { var ps = parse(ph.start); if (ps && !isWorkdayDate(ps)) ph.start = iso(nextWd(ps)); }
        if (ph.end) { var pe = parse(ph.end); if (pe && !isWorkdayDate(pe)) ph.end = iso(prevWd(pe)); }
        ph.tasks.forEach(function (t) {
          if (t.start) { var ts = parse(t.start); if (ts && !isWorkdayDate(ts)) t.start = iso(nextWd(ts)); }
          if (t.end) { var te = parse(t.end); if (te && !isWorkdayDate(te)) t.end = iso(prevWd(te)); }
          if (t.start && t.end) {
            if (parse(t.start) > parse(t.end)) t.end = t.start;
            t.days = Math.max(1, workdaysBetween(parse(t.start), parse(t.end)));
            t.month = parse(t.start).getFullYear() + '年' + (parse(t.start).getMonth() + 1) + '月';
          }
        });
        var starts = ph.tasks.map(function (t) { return t.start; }).filter(Boolean).sort();
        var ends = ph.tasks.map(function (t) { return t.end; }).filter(Boolean).sort();
        if (starts.length && (!ph.start || starts[0] < ph.start)) ph.start = starts[0];
        if (ends.length && (!ph.end || ends[ends.length - 1] > ph.end)) ph.end = ends[ends.length - 1];
      });
    }
    function render() {
      normalizeWbsDates();
      var modalEl = body.closest('.modal');
      var prevModalTop = modalEl ? modalEl.scrollTop : 0;
      var prevWrap = body.querySelector('.wbs-editor-wrap');
      var prevWrapTop = prevWrap ? prevWrap.scrollTop : 0;
      var prevWrapLeft = prevWrap ? prevWrap.scrollLeft : 0;
      var html = '<div class="wbs-editor-top">';
      html += '<label>WBS 项目周期<select data-wbsf="months">' + monthOptsHtml() + '</select></label>';
      html += '<label>WBS 锚点任务<select data-wbsf="anchor">' + anchorOptsHtml() + '</select></label>';
      html += '<label>锚点完成日期<input type="date" data-wbsf="anchorDate" value="' + esc(es.anchorDate) + '"></label>';
      html += '</div>';
      html += '<div class="wbs-editor-hintbar"><div class="wbs-editor-hint">填写周期 / 锚点 / 锚点日期后自动生成进度表。阶段与任务计划时间可直接编辑，任务时间需在阶段范围内；不开展的任务或阶段会置灰。</div><button type="button" class="btn" data-wbs-editor-custom title="自定义任务编辑">自定义</button></div>';
      var delayViews = {};
      if (es.phases) {
        var draftTasks = [];
        es.phases.forEach(function (ph) { ph.tasks.forEach(function (t) { draftTasks.push(Object.assign({}, t, { phase: ph.name })); }); });
        delayViews = buildDelayViews(draftTasks, es.delayRecords);
      }
      lastDelayViews = delayViews;
      if (es.delayRecords && es.delayRecords.length) {
        html += '<div class="wbs-delay-card"><div class="wbs-delay-head"><b>变更计划</b><span>可编辑变更记录；表格内也可编辑任务/阶段的变更计划开始与结束时间</span></div>';
        es.delayRecords.forEach(function (rec) {
          html += '<div class="wbs-delay-row"><span class="wbs-delay-seq">第' + esc(rec.seq) + '次变更-' + esc(changeTypeOfRec(rec)) + '</span><span class="wbs-delay-node">' + esc(rec.nodeName || rec.node || '—') + '</span><input type="date" data-wbsf="delay-plan" data-dseq="' + esc(rec.seq) + '" value="' + esc(rec.plan || '') + '"></div>';
        });
        html += '</div>';
      }
      if (!es.phases) {
        html += '<div class="empty" style="padding:34px 0">填写上面三个维度后自动生成 WBS 进度表</div>';
      } else {
        var allTaskList = [];
        es.phases.forEach(function (ph) { (ph.tasks || []).forEach(function (t) { allTaskList.push(t); }); });
        if (es.custom) {
          html += '<div class="wbs-custom-toolbar"><button type="button" class="btn" data-wbs-add-phase>+ 新增阶段</button><span>阶段为父级、任务为子级；点击阶段行“+”新增任务，所有字段可直接编辑。</span></div>';
        }
        html += '<datalist id="wbsTaskSeqList">' + allTaskList.map(function (t) {
          return '<option value="' + esc(t.seq) + '">' + esc(t.name || '') + '</option>';
        }).join('') + '</datalist>';
        html += '<div class="wbs-editor-wrap"><table class="wbs-editor-table"><thead><tr><th style="width:36%">阶段 / 任务</th><th style="width:9%">上一个任务</th><th>计划开始</th><th>计划结束</th><th>工时</th><th>开展</th></tr></thead><tbody>';
        if (!es.phases.length) {
          html += '<tr><td colspan="6"><div class="empty" style="padding:26px 0">暂未添加阶段，点击上方“+ 新增阶段”</div></td></tr>';
        } else {
        var autoPrevSeq = '';
        es.phases.forEach(function (ph, pi) {
          ph = wbsDerivePhaseRange(ph);
          var phDis = !!ph.notDo;
          var seqMaps = ph.tasks.map(function (t) {
            var m = {};
            (delayViews[t.taskKey] || []).forEach(function (v) { m[String(v.seq)] = v; });
            return m;
          });
          var commonSeqs = null;
          seqMaps.forEach(function (m) {
            var keys = Object.keys(m);
            commonSeqs = commonSeqs === null ? keys : commonSeqs.filter(function (k) { return keys.indexOf(k) >= 0; });
          });
          if (!ph.tasks.length) commonSeqs = [];
          var phaseDelays = (commonSeqs || []).map(function (seq) {
            var ss = [], ee = [];
            seqMaps.forEach(function (m) { var v = m[seq]; if (v) { ss.push(v.start); ee.push(v.end); } });
            ss.sort(); ee.sort();
            return { seq: seq, start: ss[0], end: ee[ee.length - 1] };
          });
          var phaseStartLines = phaseDelays.map(function (d) {
            return '<span class="wbs-delay-line"><span class="wbs-delay-tag">' + esc(d.seq) + '次</span><input type="date" data-wbsf="phase-delay-start" data-pi="' + pi + '" data-seq="' + esc(d.seq) + '" value="' + esc(d.start || '') + '"' + (phDis ? ' disabled' : '') + '></span>';
          }).join('');
          var phaseEndLines = phaseDelays.map(function (d) {
            return '<span class="wbs-delay-line"><span class="wbs-delay-tag">' + esc(d.seq) + '次</span><input type="date" data-wbsf="phase-delay-end" data-pi="' + pi + '" data-seq="' + esc(d.seq) + '" value="' + esc(d.end || '') + '"' + (phDis ? ' disabled' : '') + '></span>';
          }).join('');
          var phaseNameCell = es.custom
            ? '<div class="wbs-custom-line"><input type="text" class="wbs-name-input" data-wbsf="phase-name" data-pi="' + pi + '" value="' + esc(ph.name || '') + '" placeholder="阶段名称"><button type="button" class="wbs-mini-btn" data-wbs-add-task data-pi="' + pi + '" title="新增任务">+</button><button type="button" class="wbs-mini-btn" data-wbs-del-phase data-pi="' + pi + '" title="删除阶段">×</button></div>'
            : '<span class="wbs-phase-name">' + esc(ph.name) + '<span class="wbs-phase-tag">阶段</span></span>';
          html += '<tr class="wbs-phase-row' + (phDis ? ' wbs-editor-disabled' : '') + '"><td>' + phaseNameCell + '</td>' +
            '<td class="wbs-prev-cell">—</td>' +
            '<td><input type="date" data-wbsf="phase-start" data-pi="' + pi + '" value="' + esc(ph.start || '') + '"' + (phDis ? ' disabled' : '') + '>' + phaseStartLines + '</td>' +
            '<td><input type="date" data-wbsf="phase-end" data-pi="' + pi + '" value="' + esc(ph.end || '') + '"' + (phDis ? ' disabled' : '') + '>' + phaseEndLines + '</td>' +
            '<td class="wbs-days">—</td>' +
            '<td><select data-wbsf="phase-notdo" data-pi="' + pi + '"><option value="0"' + (phDis ? '' : ' selected') + '>开展</option><option value="1"' + (phDis ? ' selected' : '') + '>不开展</option></select></td></tr>';
          ph.tasks.forEach(function (t, ti) {
            var dis = phDis || !!t.notDo;
            var defaultPrev = autoPrevSeq;
            autoPrevSeq = String(t.seq);
            var prevVal = t.prev == null ? defaultPrev : t.prev;
            var dvs = delayViews[t.taskKey] || [];
            var startLines = dvs.map(function (v) {
              return '<span class="wbs-delay-line"><span class="wbs-delay-tag">' + esc(v.seq) + '次</span><input type="date" data-wbsf="task-delay-start" data-pi="' + pi + '" data-ti="' + ti + '" data-seq="' + esc(v.seq) + '" value="' + esc(v.start || '') + '"' + (dis ? ' disabled' : '') + '></span>';
            }).join('');
            var endLines = dvs.map(function (v) {
              return '<span class="wbs-delay-line"><span class="wbs-delay-tag">' + esc(v.seq) + '次</span><input type="date" data-wbsf="task-delay-end" data-pi="' + pi + '" data-ti="' + ti + '" data-seq="' + esc(v.seq) + '" value="' + esc(v.end || '') + '"' + (dis ? ' disabled' : '') + '></span>';
            }).join('');
            var taskNameCell = es.custom
              ? '<div class="wbs-custom-line"><span class="wbs-seq">' + esc(t.seq) + '</span><input type="text" class="wbs-name-input" data-wbsf="task-name" data-pi="' + pi + '" data-ti="' + ti + '" value="' + esc(t.name || '') + '" placeholder="任务名称"><button type="button" class="wbs-mini-btn" data-wbs-del-task data-pi="' + pi + '" data-ti="' + ti + '" title="删除任务">×</button></div>'
              : '<span class="wbs-task-name"><span class="wbs-seq">' + esc(t.seq) + '</span>' + esc(t.name) + '</span>';
            var daysInner = (es.custom
              ? '<input type="number" class="wbs-days-input" min="1" step="1" data-wbsf="task-days" data-pi="' + pi + '" data-ti="' + ti + '" value="' + esc(t.days || 1) + '"' + (dis ? ' disabled' : '') + '> 天'
              : (t.days || 0) + ' 天') + changeDaysLines(dvs);
            html += '<tr class="wbs-task-row' + (dis ? ' wbs-editor-disabled' : '') + '"><td>' + taskNameCell + '</td>' +
              '<td><input type="text" class="wbs-prev-input" list="wbsTaskSeqList" data-wbsf="task-prev" data-pi="' + pi + '" data-ti="' + ti + '" value="' + esc(prevVal) + '" placeholder="—"></td>' +
              '<td><input type="date" data-wbsf="task-start" data-pi="' + pi + '" data-ti="' + ti + '" value="' + esc(t.start || '') + '"' + (dis ? ' disabled' : '') + '>' + startLines + '</td>' +
              '<td><input type="date" data-wbsf="task-end" data-pi="' + pi + '" data-ti="' + ti + '" value="' + esc(t.end || '') + '"' + (dis ? ' disabled' : '') + '>' + endLines + '</td>' +
              '<td class="wbs-days">' + daysInner + '</td>' +
              '<td><select data-wbsf="task-notdo" data-pi="' + pi + '" data-ti="' + ti + '"' + (phDis ? ' disabled' : '') + '><option value="0"' + (t.notDo ? '' : ' selected') + '>开展</option><option value="1"' + (t.notDo ? ' selected' : '') + '>不开展</option></select></td></tr>';
          });
        });
        }
        html += '</tbody></table></div>';
      }
      html += '<div class="wbs-editor-savebar"><span style="margin-right:auto;font-size:11px;color:var(--text-3)">保存后返回项目编辑弹窗，再点击“保存”写入 WBS 进度板块。</span><button type="button" class="btn primary" data-wbs-editor-save>保存进度</button></div>';
      body.innerHTML = html;
      if (modalEl) modalEl.scrollTop = prevModalTop;
      var newWrap = body.querySelector('.wbs-editor-wrap');
      if (newWrap) { newWrap.scrollTop = prevWrapTop; newWrap.scrollLeft = prevWrapLeft; }
    }
    body.addEventListener('change', function (ev) {
      var el = ev.target.closest('[data-wbsf]');
      if (!el) return;
      var kind = el.getAttribute('data-wbsf');
      if (kind === 'months') { es.months = el.value; generate(); render(); return; }
      if (kind === 'anchor') { es.anchor = el.value; generate(); render(); return; }
      if (kind === 'anchorDate') { es.anchorDate = el.value; generate(); render(); return; }
      if (kind === 'delay-plan') {
        var dseq = +el.getAttribute('data-dseq');
        var rec = es.delayRecords.filter(function (r) { return +r.seq === dseq; })[0];
        if (rec) {
          var rp = el.value ? parse(el.value) : null;
          if (rp && !isWorkdayDate(rp)) { rp = prevWd(rp); el.value = iso(rp); toast('变更后项目计划完成时间已自动调整到工作日'); }
          rec.plan = el.value || '';
          if (es.phases) es.phases.forEach(function (p) { p.tasks.forEach(function (t) { delete t._delayEdits; delete t._delayStart; delete t._delayEnd; }); });
          render();
        }
        return;
      }
      var pi = +el.getAttribute('data-pi');
      var ph = es.phases && es.phases[pi];
      if (!ph) return;
      if (kind === 'task-prev') {
        var pti = +el.getAttribute('data-ti');
        var pt = ph.tasks[pti];
        if (!pt) return;
        var pv = String(el.value || '').trim();
        if (pv) {
          var validSeq = false, selfSeq = false;
          es.phases.forEach(function (p) {
            (p.tasks || []).forEach(function (x) {
              if (String(x.seq) === pv) { validSeq = true; if (x === pt) selfSeq = true; }
            });
          });
          if (!validSeq) { toast('请输入有效的任务编号'); render(); return; }
          if (selfSeq) { toast('上一个任务不能是当前任务'); render(); return; }
        }
        pt.prev = pv;
        el.value = pv;
        return;
      }
      if (kind === 'phase-name') {
        if (!es.custom) return;
        ph.name = String(el.value || '').trim() || '未命名阶段';
        render(); return;
      }
      if (kind === 'task-name') {
        if (!es.custom) return;
        var nti = +el.getAttribute('data-ti');
        var nt = ph.tasks[nti];
        if (!nt) return;
        nt.name = String(el.value || '').trim() || '未命名任务';
        render(); return;
      }
      if (kind === 'task-days') {
        var dti3 = +el.getAttribute('data-ti');
        var dtd = ph.tasks[dti3];
        if (!dtd) return;
        var ndays = Math.max(1, Math.floor(Number(el.value) || 1));
        var dns = dtd.start || '', dne = dtd.end || '';
        if (dns) dne = iso(addWdForward(parse(dns), ndays - 1));
        else if (dne) dns = iso(addWdBack(parse(dne), ndays));
        if (!dns || !dne) { dtd.days = ndays; render(); return; }
        var dnsp = parse(dns), dnep = parse(dne), dadj = false;
        if (!isWorkdayDate(dnsp)) { dnsp = nextWd(dnsp); dns = iso(dnsp); dadj = true; }
        if (!isWorkdayDate(dnep)) { dnep = prevWd(dnep); dne = iso(dnep); dadj = true; }
        if (dnsp > dnep) { toast('任务开始时间不能晚于结束时间'); render(); return; }
        if ((ph.start && dnsp < parse(ph.start)) || (ph.end && dnep > parse(ph.end))) { toast('任务计划时间需在阶段计划时间范围内'); render(); return; }
        var dactive = ph.tasks.filter(function (x) { return !x.notDo; });
        var dpos = dactive.indexOf(dtd);
        var dbefore = dactive.slice(0, dpos), dafter = dactive.slice(dpos + 1);
        if (dbefore.length && ph.start && workdaysBetween(parse(ph.start), prevWd(dnsp)) < dbefore.length) { toast('调整后阶段前部时间不足'); render(); return; }
        if (dafter.length && ph.end && workdaysBetween(nextWd(dnep), parse(ph.end)) < dafter.length) { toast('调整后阶段后部时间不足'); render(); return; }
        dtd.start = dns; dtd.end = dne; dtd.days = Math.max(1, workdaysBetween(dnsp, dnep));
        dtd.month = dnsp.getFullYear() + '年' + (dnsp.getMonth() + 1) + '月';
        wbsReflowAround(ph, dti3);
        syncAnchorFromPhases();
        if (dadj) toast('计划时间已自动调整到工作日');
        render(); return;
      }
      if (kind === 'task-delay-start' || kind === 'task-delay-end') {
        var dti = +el.getAttribute('data-ti');
        var dt = ph.tasks[dti];
        if (!dt) return;
        var dseq2 = String(el.getAttribute('data-seq'));
        var dviews = lastDelayViews[dt.taskKey] || [];
        var dv = null;
        dviews.forEach(function (v) { if (String(v.seq) === dseq2) dv = v; });
        if (!dv) return;
        var ds = kind === 'task-delay-start' ? el.value : dv.start;
        var de = kind === 'task-delay-end' ? el.value : dv.end;
        if (!ds || !de) { render(); return; }
        var dsp = parse(ds), dep = parse(de), taskDelayAdjusted = false;
        if (!isWorkdayDate(dsp)) { dsp = nextWd(dsp); ds = iso(dsp); taskDelayAdjusted = true; }
        if (!isWorkdayDate(dep)) { dep = prevWd(dep); de = iso(dep); taskDelayAdjusted = true; }
        if (dsp > dep) { toast('变更计划开始时间不能晚于结束时间'); render(); return; }
        dt._delayEdits = dt._delayEdits || {};
        dt._delayEdits[dseq2] = { start: ds, end: de };
        if (taskDelayAdjusted) toast('变更计划时间已自动调整到工作日');
        render(); return;
      }
      if (kind === 'phase-delay-start' || kind === 'phase-delay-end') {
        var pseq = String(el.getAttribute('data-seq'));
        var pEntries = [];
        ph.tasks.forEach(function (t) {
          var a = lastDelayViews[t.taskKey] || [];
          var v = null;
          a.forEach(function (x) { if (String(x.seq) === pseq) v = x; });
          if (v) pEntries.push({ t: t, v: v });
        });
        if (!pEntries.length) return;
        var pStart = null, pEnd = null;
        pEntries.forEach(function (x) { if (!pStart || x.v.start < pStart) pStart = x.v.start; if (!pEnd || x.v.end > pEnd) pEnd = x.v.end; });
        var ps = kind === 'phase-delay-start' ? el.value : pStart;
        var pe = kind === 'phase-delay-end' ? el.value : pEnd;
        if (!ps || !pe) { render(); return; }
        var psp = parse(ps), pep = parse(pe), phaseDelayAdjusted = false;
        if (!isWorkdayDate(psp)) { psp = nextWd(psp); ps = iso(psp); phaseDelayAdjusted = true; }
        if (!isWorkdayDate(pep)) { pep = prevWd(pep); pe = iso(pep); phaseDelayAdjusted = true; }
        if (psp > pep) { toast('阶段变更计划开始时间不能晚于结束时间'); render(); return; }
        var ptasks = pEntries.map(function (x) { return x.t; });
        var pdurs = pEntries.map(function (x) { return Math.max(1, x.v.days || 1); });
        var pcap = Math.max(ptasks.length, workdaysBetween(psp, pep));
        scheduleDelayForward(ptasks, wbsFitDurs(pdurs, pcap, wbsProtectedMap(pdurs)), ps, pseq);
        if (phaseDelayAdjusted) toast('阶段变更计划时间已自动调整到工作日');
        render(); return;
      }
      if (kind === 'phase-notdo') {
        var toOff = el.value === '1';
        if (toOff && !ph.notDo) ph._prevTaskNotDo = ph.tasks.map(function (t) { return !!t.notDo; });
        if (!toOff && ph._prevTaskNotDo) ph.tasks.forEach(function (t, i) { t.notDo = !!ph._prevTaskNotDo[i]; });
        ph.notDo = toOff;
        if (!ph.notDo) wbsReflowPhase(ph);
        syncAnchorFromPhases();
        render(); return;
      }
      if (kind === 'task-notdo') {
        var ti0 = +el.getAttribute('data-ti');
        var t0 = ph.tasks[ti0];
        if (!t0) return;
        t0.notDo = el.value === '1';
        wbsReflowPhase(ph);
        syncAnchorFromPhases();
        render(); return;
      }
      if (kind === 'phase-start' || kind === 'phase-end') {
        var sv = kind === 'phase-start' ? el.value : ph.start;
        var evv = kind === 'phase-end' ? el.value : ph.end;
        if (!sv || !evv) {
          if (kind === 'phase-start') ph.start = sv || '';
          else ph.end = evv || '';
          render(); return;
        }
        var ps = parse(sv), pe = parse(evv), phaseAdjusted = false;
        if (!isWorkdayDate(ps)) { ps = nextWd(ps); sv = iso(ps); phaseAdjusted = true; }
        if (!isWorkdayDate(pe)) { pe = prevWd(pe); evv = iso(pe); phaseAdjusted = true; }
        if (ps > pe) { toast('阶段开始时间不能晚于结束时间'); render(); return; }
        var activeN = ph.tasks.filter(function (t) { return !t.notDo; }).length;
        if (activeN && workdaysBetween(ps, pe) < activeN) { toast('阶段计划时间过短，无法容纳该阶段的任务'); render(); return; }
        ph.start = sv; ph.end = evv;
        wbsReflowPhase(ph);
        cascadePhases(pi);
        syncAnchorFromPhases();
        if (phaseAdjusted) toast('计划时间已自动调整到工作日');
        render(); return;
      }
      if (kind === 'task-start' || kind === 'task-end') {
        var ti = +el.getAttribute('data-ti');
        var t = ph.tasks[ti];
        if (!t) return;
        var ns = kind === 'task-start' ? el.value : t.start;
        var ne = kind === 'task-end' ? el.value : t.end;
        if (!ns || !ne) {
          if (kind === 'task-start') t.start = ns || '';
          else t.end = ne || '';
          render(); return;
        }
        var nsp = parse(ns), nep = parse(ne), taskAdjusted = false;
        if (!isWorkdayDate(nsp)) { nsp = nextWd(nsp); ns = iso(nsp); taskAdjusted = true; }
        if (!isWorkdayDate(nep)) { nep = prevWd(nep); ne = iso(nep); taskAdjusted = true; }
        if (nsp > nep) { toast('任务开始时间不能晚于结束时间'); render(); return; }
        if ((ph.start && nsp < parse(ph.start)) || (ph.end && nep > parse(ph.end))) { toast('任务计划时间需在阶段计划时间范围内'); render(); return; }
        var active = ph.tasks.filter(function (x) { return !x.notDo; });
        var pos = active.indexOf(t);
        var before = active.slice(0, pos), after = active.slice(pos + 1);
        if (before.length && ph.start && workdaysBetween(parse(ph.start), prevWd(nsp)) < before.length) { toast('调整后阶段前部时间不足'); render(); return; }
        if (after.length && ph.end && workdaysBetween(nextWd(nep), parse(ph.end)) < after.length) { toast('调整后阶段后部时间不足'); render(); return; }
        t.start = ns; t.end = ne; t.days = Math.max(1, workdaysBetween(nsp, nep));
        wbsReflowAround(ph, ti);
        syncAnchorFromPhases();
        if (taskAdjusted) toast('计划时间已自动调整到工作日');
        render(); return;
      }
    });
    body.addEventListener('click', function (ev) {
      var addPhaseBtn = ev.target.closest('[data-wbs-add-phase]');
      if (addPhaseBtn) { addCustomPhase(); return; }
      var addTaskBtn = ev.target.closest('[data-wbs-add-task]');
      if (addTaskBtn) { addCustomTask(+addTaskBtn.getAttribute('data-pi')); return; }
      var delPhaseBtn = ev.target.closest('[data-wbs-del-phase]');
      if (delPhaseBtn) { deleteCustomPhase(+delPhaseBtn.getAttribute('data-pi')); return; }
      var delTaskBtn = ev.target.closest('[data-wbs-del-task]');
      if (delTaskBtn) { deleteCustomTask(+delTaskBtn.getAttribute('data-pi'), +delTaskBtn.getAttribute('data-ti')); return; }
      if (ev.target.closest('[data-wbs-editor-custom]')) {
        es.custom = true;
        es.phases = [];
        es.delayRecords = [];
        render();
        toast('已清空阶段与任务，点击“+”新增');
        return;
      }
      if (ev.target.closest('[data-wbs-editor-save]')) {
        if (!es.phases || !es.phases.length) {
          toast(es.custom ? '请先点击“+ 新增阶段”添加阶段' : '请先填写三个维度生成 WBS 进度表');
          return;
        }
        if (es.custom) {
          customRenumber();
          if (!wbsAllTaskEntries().length) { toast('请先点击阶段行内的“+”添加任务'); return; }
          es.phases.forEach(function (ph) { ph._customTasks = true; });
        }
        es.phases.forEach(wbsDerivePhaseRange);
        syncAnchorFromPhases();
        var out = cloneObj(es.phases);
        out.forEach(function (ph) { if (ph.notDo) ph.tasks.forEach(function (t) { t.notDo = true; }); });
        wbsEditorCancelCb = null;
        ctx.onSave({ months: es.months, anchor: es.anchor, anchorDate: es.anchorDate, plan: es.plan, phases: out, delayRecords: cloneObj(es.delayRecords) });
        closeWbsEditor();
      }
    });
    mask.addEventListener('click', function (ev) {
      if (ev.target === mask || (ev.target.closest && ev.target.closest('[data-wbs-editor-close]'))) closeWbsEditor();
    });
    if (es.phases) {
      if (es.custom) customRenumber();
    } else generate();
    render();
  }

  function openProjectForm(mode, id) {
    WBS_FORM_DRAFT = null;
    var isEdit = mode !== 'pool-add';
    var src = null;
    if (mode === 'pool-edit') src = D.pool.filter(function (x) { return x.id === id; })[0];
    else if (mode === 'key-edit') src = D.keyProjects.filter(function (x) { return x.id === id; })[0];
    var w = src ? findWbsAny(src.name) : null;
    var wMonths = wbsTemplateMonths(w);
    var months = '6';
    if (isEdit) months = wMonths === '4' ? '4' : '6';
    if (!isEdit && src && isShortType(src.type)) months = '4';
    var anchorVal = '5.4';
    var anchorDateVal = src && src.plan ? src.plan : '';
    var genOn = !!w;
    var keyOn = !!(src && (src.isKey || mode === 'key-edit'));
    var typeOpts = PROJECT_TYPES.map(function (t) { return '<option value="' + esc(t) + '"' + (src && src.type === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('');
    var priOpts = ['', 'P0', 'P1', 'P2'].map(function (p) { return '<option value="' + p + '"' + (src && (src.priority || '') === p ? ' selected' : '') + '>' + (p || '无') + '</option>'; }).join('');
    var curStatus = src && src.status ? src.status : '未开展';
    var editableStatus = ['正常', '延期风险', '延期', '暂停', '取消', '未开展'];
    var statusOpts = editableStatus.map(function (s) { return '<option value="' + s + '"' + (curStatus === s ? ' selected' : '') + '>' + s + '</option>'; }).join('');
    if (editableStatus.indexOf(curStatus) < 0) statusOpts = '<option value="" selected disabled>—</option>' + statusOpts;
    function switchHtml(name, label, on) {
      return '<div class="toggle-field full"><span class="tf-label">' + label + '</span><div class="switch' + (on ? ' on' : '') + '" data-switch="' + name + '" role="switch" aria-checked="' + (on ? 'true' : 'false') + '"><span class="sw-opt yes">是</span><span class="sw-opt no">否</span><span class="sw-knob"></span></div><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + ' hidden></div>';
    }
    var h = '<form id="projForm" class="form-grid">';
    h += '<div class="form-section full">项目信息</div>';
    h += '<label class="full">项目名称 *<input name="name" required value="' + esc(src ? src.name : '') + '"' + (mode === 'key-edit' ? ' readonly' : '') + '></label>';
    h += '<label>产品开发类型<select name="type">' + typeOpts + '</select></label>';
    h += '<label>项目状态<select name="status">' + statusOpts + '</select></label>';
    h += '<label>项目成员<input name="owner" value="' + esc(src ? src.owner || '' : '') + '"></label>';
    h += '<label>计划完成时间（中试转产）<input type="date" name="plan" value="' + esc(src && src.plan ? src.plan : '') + '"></label>';
    h += '<label>优先级<select name="priority">' + priOpts + '</select></label>';
    h += delayEditButton(src);
    h += '<div class="form-section full">设置</div>';
    h += '<input type="hidden" name="months" value="' + esc(months) + '">';
    h += '<input type="hidden" name="anchor" value="' + esc(anchorVal) + '">';
    h += '<input type="hidden" name="anchorDate" value="' + esc(anchorDateVal) + '">';
    h += switchHtml('isKey', '年度重点项目', keyOn);
    h += switchHtml('genWbs', 'WBS 任务清单生成', genOn);
    h += '<label class="full">备注<textarea name="note" rows="2">' + esc(src ? src.note || '' : '') + '</textarea></label>';
    h += '<div class="form-help">项目名称必填，其余选填。点击“WBS 任务清单生成”为“是”会进入 WBS 进度编辑弹窗：先填写周期 / 锚点 / 锚点日期生成进度表，可调整阶段与任务计划时间，保存后返回本弹窗再点击“保存”即可写入 WBS 进度板块。</div>';
    h += '<div class="form-actions"><button type="button" class="btn imp-open-btn" data-imp-open><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.5h4l1.4 1.6H14.5v8H1.5z"/></svg>批量导入</button><button type="button" class="btn" data-modal-close>取消</button><button type="submit" class="btn primary">保存</button></div>';
    h += '</form>';
    openModal(mode === 'pool-add' ? '新增项目' : (mode === 'key-edit' ? '编辑重点项目' : '编辑项目'), h);
    var form = $('#projForm');
    var delayBtn = form.querySelector('[data-delay-open]');
    if (delayBtn) delayBtn.addEventListener('click', function () { openDelayModal(src, mode === 'key-edit' ? 'key' : 'pool'); });
    var hiddenMonths = form.elements['months'], hiddenAnchor = form.elements['anchor'], hiddenAnchorDate = form.elements['anchorDate'];
    var planEl = form.elements['plan'], typeEl = form.elements['type'];
    var isKeyEl = form.elements['isKey'], genWbsEl = form.elements['genWbs'];
    var swKey = form.querySelector('[data-switch="isKey"]'), swGen = form.querySelector('[data-switch="genWbs"]');
    function setSwitch(name, on) {
      var input = name === 'isKey' ? isKeyEl : genWbsEl;
      var sw = name === 'isKey' ? swKey : swGen;
      input.checked = !!on;
      sw.classList.toggle('on', !!on);
      sw.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    function openWbsEditorForForm() {
      var name = form.elements['name'].value.trim();
      if (!name) { toast('请先填写项目名称'); return; }
      var type = form.elements['type'].value;
      var plan = form.elements['plan'].value || '';
      var m = (hiddenMonths.value === '4' || hiddenMonths.value === '6') ? hiddenMonths.value : (isShortType(type) ? '4' : '6');
      var a = hiddenAnchor.value || '5.4';
      var ad = hiddenAnchorDate.value || plan;
      var exist = findWbsExactOrAlias(name);
      openWbsEditor({
        name: name, type: type, plan: plan, months: m, anchor: a, anchorDate: ad,
        phases: exist ? cloneObj(exist.phases) : null,
        delayRecords: cloneObj(delayRecordsOf(src || { name: name })),
        onSave: function (res) {
          hiddenMonths.value = res.months; hiddenAnchor.value = res.anchor; hiddenAnchorDate.value = res.anchorDate;
          if (res.plan) form.elements['plan'].value = res.plan;
          WBS_FORM_DRAFT = { name: name, phases: res.phases, delayRecords: cloneObj(res.delayRecords || []) };
          setSwitch('genWbs', true);
          toast('WBS 进度已暂存，请返回并点击保存');
        }
      });
    }
    function onYes(name) {
      if (name === 'isKey') { setSwitch('isKey', true); return; }
      openWbsEditorForForm();
    }
    function onNo(name) {
      setSwitch(name, false);
      if (name === 'genWbs') WBS_FORM_DRAFT = null;
    }
    function bindSwitch(name) {
      var sw = name === 'isKey' ? swKey : swGen;
      sw.querySelector('.sw-opt.yes').addEventListener('click', function (e) { e.stopPropagation(); onYes(name); });
      sw.querySelector('.sw-opt.no').addEventListener('click', function (e) { e.stopPropagation(); onNo(name); });
      sw.addEventListener('click', function (e) {
        if (e.target.classList.contains('sw-opt')) return;
        var r = sw.getBoundingClientRect();
        if (e.clientX < r.left + r.width / 2) onYes(name); else onNo(name);
      });
    }
    bindSwitch('isKey'); bindSwitch('genWbs');
    var impBtn = form.querySelector('[data-imp-open]');
    if (impBtn) impBtn.addEventListener('click', function () { openImportPicker(); });
    setSwitch('isKey', keyOn);
    setSwitch('genWbs', genOn);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var el = form.elements;
      var data = {
        name: el['name'].value.trim(), type: el['type'].value, status: el['status'].value, owner: el['owner'].value.trim(),
        plan: el['plan'].value || '', priority: el['priority'].value, months: el['months'].value,
        anchor: el['anchor'].value, anchorDate: el['anchorDate'].value || '', isKey: el['isKey'].checked,
        genWbs: el['genWbs'].checked, wbsPhases: WBS_FORM_DRAFT ? cloneObj(WBS_FORM_DRAFT.phases) : null,
        wbsDelayRecords: WBS_FORM_DRAFT ? cloneObj(WBS_FORM_DRAFT.delayRecords || []) : null,
        note: el['note'].value.trim()
      };
      if (!data.name) { toast('请输入项目名称'); return; }
      if (data.months !== '4' && data.months !== '6') data.months = isShortType(data.type) ? '4' : '6';
      if (!data.plan && data.anchorDate && data.months) data.plan = planFromAnchor(+data.months, data.anchor, data.anchorDate) || '';
      if (data.plan && !/^\d{4}-\d{2}-\d{2}$/.test(data.plan)) { toast('计划完成时间格式应为 YYYY-MM-DD'); return; }
      saveProjectForm(mode, id, data);
    });
  }

  function openDelayModal(project, kind) {
    if (!project) return;
    refreshToday();
    closeDelayModal();
    var records = cloneObj(delayRecordsOf(project)).filter(function (r) { return !!(r && r.plan); });
    records.sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); });
    records.forEach(function (r, i) { r.seq = i + 1; r.type = changeTypeOfRec(r); });
    function defaultTypeFor(seq) {
      var others = records.filter(function (r) { return r && r.plan && String(r.seq) !== String(seq); });
      if (project.status === '延期' || others.some(function (r) { return changeTypeOfRec(r) === '延期'; })) return '延期';
      var lastRec = null;
      others.forEach(function (r) { if (!lastRec || (+r.seq || 0) >= (+lastRec.seq || 0)) lastRec = r; });
      var effPlan = lastRec ? lastRec.plan : project.plan;
      if (!effPlan || effPlan < TODAY) return '延期';
      return '时间变更';
    }
    var hadRecords = records.length > 0;
    if (!records.length) records.push({ seq: 1, type: defaultTypeFor(1), node: '', nodeName: '', plan: '' });
    var last = records[records.length - 1];
    if (hadRecords) {
      var maxSeq = records.reduce(function (m, r) { return Math.max(m, +r.seq || 0); }, 0);
      records.push({ seq: maxSeq + 1, type: defaultTypeFor(maxSeq + 1), node: last.node || '', nodeName: last.nodeName || '', plan: '' });
    }
    var w = findWbs(project.name);
    var tasks = w ? flattenWbs(w) : [];
    var nodeSelect = tasks.length
      ? '<select id="delayNode">' + tasks.map(function (t) { return '<option value="' + esc(t.seq) + '" data-name="' + esc(t.name) + '">' + esc(t.seq) + ' ' + esc(t.name) + '</option>'; }).join('') + '</select>'
      : '<input id="delayNodeText" placeholder="请输入变更节点">';
    var h = '<div class="delay-mask" id="delayMask"><div class="modal delay-modal" role="dialog" aria-modal="true">';
    h += '<div class="modal-head"><b>变更管理 · ' + esc(project.name) + '</b><button class="icon-btn" type="button" id="delayClose" title="关闭">✕</button></div>';
    h += '<div class="modal-body">';
    h += '<div class="delay-grid">';
    h += '<label>序号<input id="delaySeq" readonly></label>';
    h += '<label>变更类型<input id="delayType" readonly></label>';
    h += '<label>变更次数<input id="delayCount" type="number" min="1" max="99" step="1" value="1" title="1 代表第 1 次变更"></label>';
    h += '<label>变更节点' + nodeSelect + '</label>';
    h += '<label>变更后项目计划完成时间<input type="date" id="delayPlan"></label>';
    h += '</div>';
    h += '<div class="delay-history" id="delayHistory"></div>';
    h += '<div class="form-actions delay-actions"><button type="button" class="btn danger-solid delay-reset" id="delayReset">一键重置</button><button type="button" class="btn" id="delayCancel">取消</button><button type="button" class="btn primary" id="delaySave">保存</button></div>';
    h += '</div></div></div>';
    document.body.insertAdjacentHTML('beforeend', h);
    var mask = $('#delayMask');
    var countInput = $('#delayCount'), seqInput = $('#delaySeq'), planInput = $('#delayPlan'), typeInput = $('#delayType');
    var nodeSel = $('#delayNode'), nodeText = $('#delayNodeText');
    var currentSeq = 1;
    function findRec(seq) { return records.filter(function (r) { return +r.seq === +seq; })[0]; }
    function renderHistory() {
      $('#delayHistory').innerHTML = '<b>变更记录</b>' + records.filter(function (r) { return r.plan; }).sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); }).map(function (r) {
        var tp = changeTypeOfRec(r);
        return '<span class="delay-history-item">第' + esc(r.seq) + '次变更-' + esc(tp) + '-' + fmt(r.plan) + ' · ' + esc(r.nodeName || r.node || '—') + '<button type="button" class="delay-record-del" data-delseq="' + esc(r.seq) + '" title="删除该次变更">×</button></span>';
      }).join('');
    }
    function loadSeq(seq) {
      var rec = findRec(seq);
      if (!rec) {
        var lastRec = records[records.length - 1] || {};
        rec = { seq: seq, type: defaultTypeFor(seq), node: lastRec.node || '', nodeName: lastRec.nodeName || '', plan: '' };
        records.push(rec);
        records.sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); });
      }
      currentSeq = rec.seq;
      seqInput.value = rec.seq;
      countInput.value = rec.seq;
      if (nodeSel) {
        var found = false;
        for (var i = 0; i < nodeSel.options.length; i++) {
          if (nodeSel.options[i].value === String(rec.node || '')) { nodeSel.selectedIndex = i; found = true; break; }
        }
        if (!found && rec.node) { nodeSel.insertAdjacentHTML('afterbegin', '<option value="' + esc(rec.node) + '" data-name="' + esc(rec.nodeName || '') + '">' + esc(rec.node) + ' ' + esc(rec.nodeName || '') + '</option>'); nodeSel.value = String(rec.node); }
      } else if (nodeText) nodeText.value = rec.nodeName || rec.node || '';
      planInput.value = rec.plan || '';
      typeInput.value = rec.plan ? changeTypeOfRec(rec) : (rec.type || defaultTypeFor(rec.seq));
      rec.type = typeInput.value;
      renderHistory();
    }
    loadSeq(records[records.length - 1].seq);
    countInput.addEventListener('change', function () {
      var seq = Math.max(1, Math.min(99, Math.floor(+this.value || 1)));
      loadSeq(seq);
    });
    function persist(recs) {
      APP.delayRecords = APP.delayRecords || {};
      APP.delayRecords[project.name] = cloneObj(recs);
      D.pool.forEach(function (p) { if (p.name === project.name) p.delayRecords = cloneObj(recs); });
      D.keyProjects.forEach(function (k) { if (k.name === project.name) k.delayRecords = cloneObj(recs); });
      project.delayRecords = cloneObj(recs);
      appSave();
      render();
    }
    mask.addEventListener('click', function (ev) { if (ev.target === mask) closeDelayModal(); });
    $('#delayClose').addEventListener('click', closeDelayModal);
    $('#delayCancel').addEventListener('click', closeDelayModal);
    $('#delayHistory').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-delseq]');
      if (!b) return;
      var dseq = +b.getAttribute('data-delseq');
      if (!confirm('确定删除第 ' + dseq + ' 次变更记录？')) return;
      var saved = records.filter(function (r) { return r.plan && +r.seq !== dseq; });
      saved.sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); });
      saved.forEach(function (r, i) { r.seq = i + 1; });
      records = saved;
      persist(records);
      if (!records.length) { closeDelayModal(); toast('已删除变更记录'); return; }
      loadSeq(records[records.length - 1].seq);
      toast('已删除变更记录');
    });
    $('#delayReset').addEventListener('click', function () {
      if (!confirm('确定清空该项目的全部变更记录？')) return;
      records = [];
      persist(records);
      closeDelayModal();
      toast('已清空变更记录');
    });
    $('#delaySave').addEventListener('click', function () {
      var rec = findRec(currentSeq);
      if (!rec) return;
      var date = planInput.value;
      if (!date) { planInput.focus(); toast('请选择变更后项目计划完成时间'); return; }
      if (!isWorkdayDate(parse(date))) { planInput.focus(); toast('变更后项目计划完成时间需选择工作日'); return; }
      var nodeVal = nodeSel ? nodeSel.value : (nodeText ? nodeText.value.trim() : '');
      var nodeName = nodeSel ? nodeSel.options[nodeSel.selectedIndex].getAttribute('data-name') : nodeVal;
      var recType = rec.plan ? changeTypeOfRec(rec) : (rec.type || defaultTypeFor(rec.seq));
      rec.node = nodeVal;
      rec.nodeName = nodeName;
      rec.type = recType;
      rec.plan = date;
      records = records.filter(function (r) { return r.plan || +r.seq === +rec.seq; });
      records.sort(function (a, b) { return (+a.seq || 0) - (+b.seq || 0); });
      persist(records);
      closeDelayModal();
      toast('变更信息已保存');
    });
  }

  function closeDelayModal() {
    var m = document.getElementById('delayMask');
    if (m) m.parentNode.removeChild(m);
  }
  function clearDelayRecords(name) {
    if (!name) return;
    if (!confirm('确定删除“' + name + '”的全部变更记录？')) return;
    APP.delayRecords = APP.delayRecords || {};
    APP.delayRecords[name] = [];
    D.pool.forEach(function (p) { if (p.name === name) p.delayRecords = []; });
    D.keyProjects.forEach(function (k) { if (k.name === name) k.delayRecords = []; });
    appSave();
    closeDrawer();
    render();
    toast('已删除变更记录');
  }

function poolAddRowHtml() {
    var typeOpts = PROJECT_TYPES.map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + '</option>'; }).join('');
    var statusOpts = ['未开展', '正常', '暂停'].map(function (t) { return '<option value="' + t + '">' + t + '</option>'; }).join('');
    var priOpts = ['', 'P0', 'P1', 'P2'].map(function (t) { return '<option value="' + t + '">' + (t || '无') + '</option>'; }).join('');
    return '<div class="batch-row pool-batch-row">' +
      '<label>项目名称 *<input data-paf="name" placeholder="请输入项目名称"></label>' +
      '<label>产品开发类型<select data-paf="type">' + typeOpts + '</select></label>' +
      '<label>项目状态<select data-paf="status">' + statusOpts + '</select></label>' +
      '<label>项目成员<input data-paf="owner" placeholder="负责人"></label>' +
      '<label>计划完成时间<input type="date" data-paf="plan"></label>' +
      '<label>优先级<select data-paf="priority">' + priOpts + '</select></label>' +
      '<div class="batch-flags"><label><input type="checkbox" data-paf="isKey">重点</label><label><input type="checkbox" data-paf="genWbs">WBS</label></div>' +
      '<button type="button" class="btn out-row-del" data-prowdel title="移除">×</button>' +
      '<label class="batch-note">备注<input data-paf="note" placeholder="选填"></label>' +
      '</div>';
  }
  function openPoolAdd() {
    var h = '<form id="poolAddForm">';
    h += '<div class="out-form-tip">可一次添加多个项目；勾选 WBS 将进入 WBS 进度编辑弹窗，在弹窗顶部填写周期 / 锚点 / 锚点日期并点击“保存进度”后，项目自动新增并生成 WBS 任务清单。</div>';
    h += '<div id="poolAddRows" class="batch-rows">' + poolAddRowHtml() + '</div>';
    h += '<div class="out-add-tools"><button type="button" id="poolAddLine" class="btn">+ 添加一行</button></div>';
    h += '<div class="form-actions"><button type="button" class="btn imp-open-btn" data-pool-imp><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.5h4l1.4 1.6H14.5v8H1.5z"/></svg>批量导入</button><button type="button" class="btn" data-modal-close>取消</button><button type="submit" class="btn primary">保存</button></div>';
    h += '</form>';
    openModal('新增项目', h);
    var modal = document.querySelector('.modal'); if (modal) modal.classList.add('wide');
    var rows = $('#poolAddRows');
    function rowInfo(row) {
      return {
        name: row.querySelector('[data-paf="name"]').value.trim(),
        type: row.querySelector('[data-paf="type"]').value,
        status: row.querySelector('[data-paf="status"]').value || '未开展',
        owner: row.querySelector('[data-paf="owner"]').value.trim(),
        plan: row.querySelector('[data-paf="plan"]').value || '',
        priority: row.querySelector('[data-paf="priority"]').value,
        isKey: row.querySelector('[data-paf="isKey"]').checked,
        genWbs: row.querySelector('[data-paf="genWbs"]').checked,
        note: row.querySelector('[data-paf="note"]').value.trim()
      };
    }
    function addPoolRowProject(row, res) {
      var d = rowInfo(row);
      if (!d.name) { toast('请输入项目名称'); return false; }
      if (D.pool.some(function (x) { return x.name === d.name; })) { toast('已存在同名项目，请更换项目名称'); return false; }
      var p = {
        id: uid('p'), type: d.type, status: d.status, done: '未完成', name: d.name,
        must: '□', owner: d.owner, founded: TODAY, started: TODAY, plan: res.plan || d.plan || null,
        actual: null, priority: d.priority, phase: '', note: d.note, isKey: !!d.isKey
      };
      revivePurgedName(d.name);
      D.pool.push(p);
      APP.poolAdded.push(cloneObj(p));
      if (d.isKey) ensureKey(p);
      if (res.phases && res.phases.length) applyWbsPhases(d.name, res.phases, res.months);
      else if (p.plan) upsertWbs(d.name, +(res.months || (isShortType(d.type) ? 4 : 6)), p.plan);
      if (res.delayRecords) setProjectDelayRecords(d.name, res.delayRecords);
      appSave();
      if (rows.children.length <= 1) closeModal();
      else if (row.parentNode) row.parentNode.removeChild(row);
      render();
      toast('已新增项目并保存 WBS 进度');
      return true;
    }
    function openRowWbsEditor(row) {
      var gen = row.querySelector('[data-paf="genWbs"]');
      var nameEl = row.querySelector('[data-paf="name"]');
      var d = rowInfo(row);
      if (!d.name) {
        if (gen) gen.checked = false;
        toast('请先填写项目名称');
        if (nameEl) nameEl.focus();
        return;
      }
      var dupRow = $$('.batch-row', rows).some(function (r) { return r !== row && rowInfo(r).name === d.name; });
      if (dupRow || D.pool.some(function (x) { return x.name === d.name; })) {
        if (gen) gen.checked = false;
        toast('已存在同名项目，请更换项目名称');
        return;
      }
      var m = isShortType(d.type) ? '4' : '6';
      openWbsEditor({
        name: d.name, type: d.type, plan: d.plan, months: m, anchor: '5.4', anchorDate: d.plan || '',
        phases: null,
        delayRecords: [],
        onSave: function (res) { addPoolRowProject(row, res); },
        onCancel: function () { if (gen) gen.checked = false; }
      });
    }
    $('#poolAddLine').addEventListener('click', function () {
      rows.insertAdjacentHTML('beforeend', poolAddRowHtml());
    });
    rows.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-prowdel]');
      if (!b) return;
      if (rows.children.length <= 1) { toast('至少保留一行'); return; }
      b.closest('.batch-row').remove();
    });
    rows.addEventListener('change', function (ev) {
      var t = ev.target, row = t.closest('.batch-row');
      if (!row) return;
      if (t.getAttribute('data-paf') === 'genWbs' && t.checked) openRowWbsEditor(row);
    });
    var imp = $('[data-pool-imp]');
    if (imp) imp.addEventListener('click', function () { openImportPicker(); });
    $('#poolAddForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var items = [], bad = null, dup = null, wbsRow = null;
      var seen = {};
      $$('.batch-row', rows).forEach(function (row) {
        var d = rowInfo(row);
        var nameEl = row.querySelector('[data-paf="name"]');
        if (!d.name && !bad) bad = nameEl;
        if (d.name) {
          if (seen[d.name] || D.pool.some(function (x) { return x.name === d.name; })) { if (!dup) dup = d.name; }
          seen[d.name] = true;
        }
        if (d.genWbs && !wbsRow) wbsRow = row;
        items.push(d);
      });
      if (bad) { bad.focus(); toast('项目名称为必填项'); return; }
      if (dup) { toast('项目“' + dup + '”已存在，请修改后保存'); return; }
      if (wbsRow) { openRowWbsEditor(wbsRow); return; }
      items.forEach(function (d) {
        var p = {
          id: uid('p'), type: d.type, status: d.status, done: '未完成', name: d.name,
          must: '□', owner: d.owner, founded: TODAY, started: TODAY, plan: d.plan || null,
          actual: null, priority: d.priority, phase: '', note: d.note, isKey: !!d.isKey
        };
        revivePurgedName(d.name);
        D.pool.push(p);
        APP.poolAdded.push(cloneObj(p));
        if (d.isKey) ensureKey(p);
      });
      appSave();
      closeModal();
      render();
      toast('已新增 ' + items.length + ' 个项目');
    });
  }
  function saveProjectForm(mode, id, data) {
    if (mode === 'pool-add') {
      if (D.pool.some(function (x) { return x.name === data.name; })) { toast('已存在同名项目，请更换项目名称'); return; }
      var p = { id: uid('p'), type: data.type, status: data.status || '未开展', done: '未完成', name: data.name, must: '□', owner: data.owner, founded: TODAY, started: TODAY, plan: data.plan || null, actual: null, priority: data.priority, phase: '', note: data.note, isKey: !!data.isKey };
      revivePurgedName(data.name);
      D.pool.push(p);
      APP.poolAdded.push(cloneObj(p));
      if (data.isKey) ensureKey(p);
      if (data.genWbs && data.plan) {
        if (data.wbsPhases && data.wbsPhases.length) applyWbsPhases(data.name, data.wbsPhases, data.months);
        else upsertWbs(data.name, +(data.months || '4'), data.plan);
      }
      if (data.wbsDelayRecords) setProjectDelayRecords(data.name, data.wbsDelayRecords);
    } else if (mode === 'pool-edit') {
      var p = D.pool.filter(function (x) { return x.id === id; })[0];
      if (!p) return;
      var oldName = p.name, oldPlan = p.plan, wasKey = !!p.isKey;
      p.name = data.name; p.type = data.type; p.status = data.status || '正常'; p.owner = data.owner; p.plan = data.plan || null; p.priority = data.priority; p.note = data.note; p.isKey = !!data.isKey;
      APP.poolPatches[p.id] = cloneObj(p);
      var k = D.keyProjects.filter(function (x) { return x.name === oldName; })[0];
      if (data.isKey) {
        if (!k) k = ensureKey(p);
        else { k.name = p.name; k.type = p.type; k.status = p.status; k.owner = p.owner; k.plan = p.plan; k.priority = p.priority; k.note = p.note; APP.keyPatches[k.id] = cloneObj(k); }
      } else if (k) { removeKeyByName(oldName); }
      if (oldName !== data.name) {
        var w0 = findWbs(oldName);
        if (w0) {
          w0.name = data.name;
          w0.phases.forEach(function (ph) { ph.tasks.forEach(function (t) { t.taskKey = data.name + '|' + t.seq; }); });
          APP.wbsOverride[data.name] = cloneObj(w0.phases);
          delete APP.wbsOverride[oldName];
          WBS_BY_NORM[normalize(data.name)] = w0;
        }
        APP.mapPlan[data.name] = p.plan;
        if (APP.delayRecords && APP.delayRecords[oldName]) {
          APP.delayRecords[data.name] = APP.delayRecords[oldName];
          delete APP.delayRecords[oldName];
        }
      }
      syncWbsPlan(data.name, oldPlan, p.plan, data);
      if (data.wbsDelayRecords) setProjectDelayRecords(data.name, data.wbsDelayRecords);
    } else if (mode === 'key-edit') {
      var k = D.keyProjects.filter(function (x) { return x.id === id; })[0];
      if (!k) return;
      var oldPlan = k.plan;
      k.type = data.type; k.status = data.status || '正常'; k.owner = data.owner; k.plan = data.plan || null; k.priority = data.priority; k.note = data.note;
      APP.keyPatches[k.id] = cloneObj(k);
      var p = D.pool.filter(function (x) { return x.name === k.name; })[0];
      if (p) { p.type = k.type; p.status = k.status; p.owner = k.owner; p.plan = k.plan; p.priority = k.priority; p.note = k.note; p.isKey = !!data.isKey; APP.poolPatches[p.id] = cloneObj(p); }
      if (!data.isKey) removeKeyByName(k.name);
      syncWbsPlan(k.name, oldPlan, k.plan, data);
      if (data.wbsDelayRecords) setProjectDelayRecords(k.name, data.wbsDelayRecords);
    }
    appSave();
    WBS_FORM_DRAFT = null;
    closeModal();
    render();
    toast('已保存');
  }

  function detectMonths(name) {
    var w = findWbs(name);
    if (!w) return '4';
    return w.phases.some(function (ph) { return ph.tasks.some(function (t) { return String(t.name).indexOf('外发小试') >= 0; }); }) ? '6' : '4';
  }

  function syncWbsPlan(name, oldPlan, newPlan, data) {
    if (!newPlan) return;
    if (data.genWbs && data.wbsPhases && data.wbsPhases.length) {
      applyWbsPhases(name, data.wbsPhases, data.months);
      APP.mapPlan[name] = newPlan;
      return;
    }
    var w = findWbsAny(name);
    var genMonths = (data.months === '4' || data.months === '6') ? data.months : (isShortType(data.type) ? '4' : '6');
    if (data.genWbs) {
      if (APP.wbsHidden[name]) { restoreWbs(name); APP.mapPlan[name] = newPlan; return; }
      if (w && wbsIsCustom(w)) {
        if (oldPlan !== newPlan) shiftWbsMonths(name, monthDelta(oldPlan, newPlan));
        APP.mapPlan[name] = newPlan;
        return;
      }
      if (!w || !wbsMatchesMonths(w, genMonths)) {
        var wbsName = w ? w.name : name;
        upsertWbs(wbsName, +genMonths, newPlan);
        APP.mapPlan[name] = newPlan;
        return;
      }
    } else if (w) {
      hideWbs(name);
    }
    if (oldPlan !== newPlan && findWbsAny(name)) shiftWbsMonths(name, monthDelta(oldPlan, newPlan));
    APP.mapPlan[name] = newPlan;
    var ww = findWbsAny(name);
    if (ww) reflowWbsStageSchedule(ww);
  }

  function deletePoolProject(id) {
    var p = D.pool.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    if (!confirm('确定将“' + p.name + '”移入回收站？')) return;
    var k = D.keyProjects.filter(function (x) { return x.name === p.name; })[0];
    var w = findWbs(p.name);
    APP.recycle.push({ project: cloneObj(p), key: k ? cloneObj(k) : null, wbs: w ? cloneObj(w) : null, wasKey: !!k, custom: (APP.poolAdded || []).some(function (x) { return x.id === id; }) });
    D.pool = D.pool.filter(function (x) { return x.id !== id; });
    if (k) D.keyProjects = D.keyProjects.filter(function (x) { return x.id !== k.id; });
    if (w) { D.wbs = D.wbs.filter(function (x) { return x.name !== p.name; }); delete WBS_BY_NORM[normalize(p.name)]; delete APP.wbsOverride[p.name]; }
    appSave(); render(); toast('已移入回收站');
  }

  function deleteKeyProject(id) {
    var k = D.keyProjects.filter(function (x) { return x.id === id; })[0];
    if (!k) return;
    if (!confirm('确定取消“' + k.name + '”的年度重点项目标记？')) return;
    var p = D.pool.filter(function (x) { return x.name === k.name; })[0];
    if (p) { p.isKey = false; APP.poolPatches[p.id] = cloneObj(p); }
    removeKeyByName(k.name);
    appSave(); render(); toast('已从重点项目移除，可在工作池重新勾选');
  }

  function openRecycle() {
    var h = '<div style="font-size:11.5px;color:var(--text-2);margin-bottom:8px">删除的项目和配色需求会暂存于此，可还原或彻底删除。</div>';
    if (!APP.recycle.length) h += '<div class="empty">回收站为空</div>';
    APP.recycle.forEach(function (r) {
      var isColor = r.kind === 'color' && r.color;
      var obj = isColor ? r.color : r.project;
      if (!obj) return;
      var title = isColor ? (obj.spu + ' · ' + obj.color) : obj.name;
      var meta = isColor
        ? '配色需求 · ' + (obj.dept || '—') + ' · 期望交付 ' + fmt(obj.due)
        : (obj.type || '—') + ' · ' + (obj.owner || '—') + ' · 计划完成 ' + fmt(obj.plan) + (r.wasKey ? ' · 年度重点项目' : '');
      h += '<div class="recycle-item"><div><b>' + esc(title) + '</b><div class="rs-meta">' + esc(meta) + '</div></div>';
      h += '<div class="row-actions"><button data-rec="restore" data-rid="' + esc(obj.id) + '" data-rkind="' + (isColor ? 'color' : 'project') + '">还原</button><button data-rec="purge" data-rid="' + esc(obj.id) + '" data-rkind="' + (isColor ? 'color' : 'project') + '">彻底删除</button></div></div>';
    });
    openModal('回收站', h);
    $$('#modalBody [data-rec]').forEach(function (b) {
      b.addEventListener('click', function () {
        var rid = b.getAttribute('data-rid'), act = b.getAttribute('data-rec'), kind = b.getAttribute('data-rkind') || 'project';
        var idx = APP.recycle.findIndex(function (r) {
          var isC = r.kind === 'color' && r.color;
          var oid = isC ? r.color.id : (r.project && r.project.id);
          return (isC ? 'color' : 'project') === kind && oid === rid;
        });
        if (idx < 0) return;
        if (kind === 'color') {
          var snapC = APP.recycle[idx];
          var cname = snapC.color.spu + ' · ' + snapC.color.color;
          if (act === 'restore') {
            APP.recycle.splice(idx, 1);
            if (!D.colors.some(function (x) { return x.id === snapC.color.id; })) D.colors.push(snapC.color);
            APP.colorDeleted = (APP.colorDeleted || []).filter(function (x) { return x !== snapC.color.id; });
            appSave(); toast('已还原');
          } else {
            if (!confirm('彻底删除后不可恢复，确定删除“' + cname + '”？')) return;
            APP.recycle.splice(idx, 1);
            APP.colorDeleted = APP.colorDeleted || [];
            if (APP.colorDeleted.indexOf(snapC.color.id) < 0) APP.colorDeleted.push(snapC.color.id);
            APP.colorAdded = (APP.colorAdded || []).filter(function (x) { return x.id !== snapC.color.id; });
            delete APP.colorPatches[snapC.color.id];
            appSave(); toast('已彻底删除');
          }
        } else if (act === 'restore') {
          var snap = APP.recycle.splice(idx, 1)[0];
          if (!D.pool.some(function (x) { return x.id === snap.project.id; })) D.pool.push(snap.project);
          if (snap.wasKey && snap.key && !D.keyProjects.some(function (x) { return x.id === snap.key.id; })) D.keyProjects.push(snap.key);
          if (snap.wbs && !D.wbs.some(function (x) { return x.name === snap.wbs.name; })) { D.wbs.push(snap.wbs); APP.wbsOverride[snap.wbs.name] = cloneObj(snap.wbs.phases); WBS_BY_NORM[normalize(snap.wbs.name)] = snap.wbs; }
          APP.purged = APP.purged.filter(function (x) { return x !== snap.project.id; });
          APP.purgedNames = (APP.purgedNames || []).filter(function (n) { return n !== snap.project.name; });
          APP.unkeyed = APP.unkeyed.filter(function (n) { return n !== snap.project.name; });
          appSave(); toast('已还原');
        } else {
          if (!confirm('彻底删除后不可恢复，确定删除“' + APP.recycle[idx].project.name + '”？')) return;
          var snap2 = APP.recycle.splice(idx, 1)[0];
          if (APP.purged.indexOf(snap2.project.id) < 0) APP.purged.push(snap2.project.id);
          APP.purgedNames = (APP.purgedNames || []).filter(function (n) { return n !== snap2.project.name; });
          APP.purgedNames.push(snap2.project.name);
          APP.poolAdded = (APP.poolAdded || []).filter(function (x) { return x.id !== snap2.project.id; });
          delete APP.wbsOverride[snap2.project.name];
          delete APP.mapPlan[snap2.project.name];
          if (APP.delayRecords) delete APP.delayRecords[snap2.project.name];
          appSave(); toast('已彻底删除');
        }
        openRecycle(); render();
      });
    });
  }

  function wbsOverrideActual(name, seq, w) {
    var ov = OV.wbs || {};
    var wants = [normalize(name || '')];
    if (w) wants.push(normalize(w.name || ''));
    var suffix = '|' + seq;
    var keys = Object.keys(ov);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (key.slice(-suffix.length) !== suffix) continue;
      var prefix = key.slice(0, -suffix.length);
      if (wants.indexOf(normalize(prefix)) < 0) continue;
      var entry = ov[key];
      if (entry && entry.actual) return entry.actual;
    }
    return null;
  }

  function phaseCycle(tasks, endActual) {
    if (!tasks || !tasks.length || !endActual) return null;
    var starts = tasks.map(function (t) { return t.start; }).filter(Boolean).sort();
    if (!starts.length) return null;
    var d = diffDays(starts[0], endActual);
    return d != null && d >= 0 ? d : null;
  }

  function projectWbsInfo(name) {
    var w = wbsFor(name);
    if (!w) return { w: null, firstStart: null, kickActual: null, kickEnd: null, pilotActual: null, pilotEnd: null, smallActual: null, smallCycle: null, pilotCycle: null };
    var tasks = flattenWbs(w).map(taskEff);
    var first = tasks.filter(function (t) { return t.start; }).sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); })[0];
    var kick = tasks.filter(function (t) { return t.name.indexOf('项目立项') >= 0 || t.seq === '2.6'; })[0];
    var smallTasks = tasks.filter(function (t) { return String(t.phase || '').indexOf('小试') >= 0; });
    var smallStarts = smallTasks.map(function (t) { return t.start; }).filter(Boolean).sort();
    var pilotTasks = tasks.filter(function (t) { return String(t.phase || '').indexOf('中试') >= 0; });
    var small = tasks.filter(function (t) { return t.name.indexOf('小试技术评审') >= 0 || t.name.indexOf('TR3') >= 0; })[0] || (smallTasks.length ? smallTasks[smallTasks.length - 1] : null);
    var pilot = tasks.filter(function (t) { return t.name.indexOf('中试技术评审') >= 0 || t.name.indexOf('TR4') >= 0 || t.seq === '4.2'; })[0] || (pilotTasks.length ? pilotTasks[pilotTasks.length - 1] : null);
    var kickActual = (kick ? (kick.actual || null) : null) || wbsOverrideActual(name, '2.6', w);
    var pilotActual = (pilot ? (pilot.actual || null) : null) || wbsOverrideActual(name, '4.2', w);
    var smallActual = (small ? (small.actual || null) : null) || (small ? wbsOverrideActual(name, small.seq, w) : null);
    return {
      w: w, firstStart: first ? first.start : null,
      kickActual: kickActual,
      kickEnd: kick ? kick.end : null,
      pilotActual: pilotActual,
      pilotEnd: pilot ? pilot.end : null,
      smallActual: smallActual,
      smallStart: smallStarts.length ? smallStarts[0] : null,
      smallCycle: phaseCycle(smallTasks, smallActual),
      pilotCycle: phaseCycle(pilotTasks, pilotActual)
    };
  }

  function isCdcpTaskName(name) {
    var n = String(name || '');
    return n.indexOf('产品概念决策评审') >= 0 || n.indexOf('CDCP') >= 0;
  }
  function shiftIsoDay(dateStr, delta) {
    var d = parse(dateStr);
    if (!d) return null;
    return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta));
  }
  function workdayOnOrAfter(dateStr) {
    var d = parse(dateStr);
    if (!d) return null;
    if (!isWorkdayDate(d)) d = nextWd(d);
    return iso(d);
  }
  function startAfterCdcp(actual) {
    var d = shiftIsoDay(actual, 1);
    return d ? workdayOnOrAfter(d) : null;
  }
  function wbsCdcpTask(w) {
    if (!w) return null;
    var tasks = flattenWbs(w).map(taskEff);
    return tasks.filter(function (t) { return isCdcpTaskName(t.name); })[0] || null;
  }
  function firstCarriedWbsTask(w) {
    if (!w) return null;
    var phases = sortedPhases(w);
    for (var i = 0; i < phases.length; i++) {
      var ph = phases[i];
      if (ph.notDo || phaseAllNotDo(ph)) continue;
      var tasks = (ph.tasks || []).map(taskEff);
      for (var j = 0; j < tasks.length; j++) {
        if (!tasks[j].notDo && tasks[j].start) return tasks[j];
      }
    }
    return null;
  }
  function projectStartInfo(p) {
    if (!p) return { date: null, source: 'none', w: null, cdcp: null, fallback: false };
    var w = wbsFor(p.name);
    if (!w) {
      var d0 = p.started ? workdayOnOrAfter(p.started) : null;
      return { date: d0, source: d0 ? 'manual' : 'none', w: null, cdcp: null, fallback: false };
    }
    var phases = sortedPhases(w);
    var ph1 = phases.filter(function (ph) {
      return phaseNumFromName(ph.name) === 1 || String(ph.name || '').indexOf('产品规划设计阶段') >= 0;
    })[0] || null;
    var cdcp = wbsCdcpTask(w);
    var notCarried = p.status === '未开展' || !ph1 || !!ph1.notDo || phaseAllNotDo(ph1) || !cdcp || !!cdcp.notDo;
    if (!notCarried && cdcp && cdcp.actual) {
      return { date: startAfterCdcp(cdcp.actual), source: 'cdcp', w: w, cdcp: cdcp, fallback: false };
    }
    if (notCarried) {
      var ov = APP.startOverrides && APP.startOverrides[p.name];
      if (ov) return { date: workdayOnOrAfter(ov), source: 'manual', w: w, cdcp: cdcp, fallback: true };
      var first = firstCarriedWbsTask(w);
      return { date: first && first.start ? workdayOnOrAfter(first.start) : null, source: first ? 'firstTask' : 'none', w: w, cdcp: cdcp, fallback: true, firstTask: first };
    }
    return { date: null, source: 'cdcpPending', w: w, cdcp: cdcp, fallback: false };
  }
  function projectStartDate(p) {
    return projectStartInfo(p).date || null;
  }
  function setProjectStartValue(p, k, val) {
    var raw = val || null;
    var v = raw ? workdayOnOrAfter(raw) : null;
    var name = (p && p.name) || (k && k.name);
    if (!name) return;
    var w = wbsFor(name);
    var info = projectStartInfo(p || k);
    if (w) {
      if (info.fallback) {
        APP.startOverrides = APP.startOverrides || {};
        if (v) APP.startOverrides[name] = v;
        else delete APP.startOverrides[name];
      } else if (info.cdcp) {
        var actual = v ? iso(prevWd(parse(v))) : null;
        setOV('wbs', info.cdcp.taskKey, { actual: actual });
        if (v) setOV('wbs', info.cdcp.taskKey, { done: '已完成' });
      }
    }
    if (p) { p.started = v; APP.poolPatches[p.id] = cloneObj(p); }
    if (k) { k.started = v; APP.keyPatches[k.id] = cloneObj(k); }
  }
  function syncProjectStartFromWbsActual(taskKey, actual) {
    var hit = null;
    D.wbs.forEach(function (w) {
      (w.phases || []).forEach(function (ph) {
        (ph.tasks || []).forEach(function (t) {
          if (t && t.taskKey === taskKey && isCdcpTaskName(t.name)) hit = { w: w, t: t };
        });
      });
    });
    if (!hit) return false;
    var start = actual ? startAfterCdcp(actual) : null;
    var changed = false;
    D.pool.forEach(function (p) {
      if (p && p.name === hit.w.name) { p.started = start; APP.poolPatches[p.id] = cloneObj(p); changed = true; }
    });
    D.keyProjects.forEach(function (k) {
      if (k && k.name === hit.w.name) { k.started = start; APP.keyPatches[k.id] = cloneObj(k); changed = true; }
    });
    return changed;
  }
  function productCycleTable(items, activeDim) {
    var focus = activeDim === 'small' || activeDim === 'pilot' ? activeDim : 'product';
    function cycleTh(key, label) {
      return '<th' + (focus === key ? ' class="cycle-focus-col"' : '') + '>' + label + '</th>';
    }
    function cycleTd(key, html) {
      var on = focus === key;
      return '<td class="num' + (on ? ' cycle-focus-col' : '') + '">' + (on ? '<span class="cycle-magnify">' + html + '</span>' : html) + '</td>';
    }
    var h = '<div class="table-scroll"><table class="tbl pool-cycle-tbl"><thead><tr>';
    h += '<th>产品 / 项目</th><th>类型</th><th>负责人</th><th>优先级</th><th>计划完成</th><th>项目启动</th><th>立项时间</th><th>小试完成时间</th><th>中试评审时间</th><th>实际完成时间</th><th>剩余 / 周期</th>' + cycleTh('small', '小试周期') + cycleTh('pilot', '中试周期') + cycleTh('product', '产品开发周期') + '<th>状态</th><th>完成情况</th><th>备注</th>';
    h += '</tr></thead><tbody>';
    if (!items.length) h += '<tr><td colspan="17"><div class="empty">暂无产品开发周期数据</div></td></tr>';
    items.forEach(function (x) {
      var p = x.p, isKey = p.isKey || D.keyProjects.some(function (k) { return k.name === p.name; });
      var accessory = isAccessoryProject(p);
      var smallCycle = accessory ? null : projectSmallCycle(p);
      var pilotCycle = accessory ? null : projectPilotCycle(p);
      var devCycle = accessory ? null : productDevCycle(p);
      h += '<tr>';
      h += '<td class="name">' + (isKey ? '<span class="key-star">⭐</span>' : '') + delayName(p.name, p) + '</td>';
      h += '<td class="nowrap">' + typeTag(p.type) + '</td>';
      h += '<td class="nowrap">' + personTag(p.owner) + '</td>';
      h += '<td>' + (p.priority ? tag(p.priority, p.priority === 'P0' ? 'rust' : p.priority === 'P1' ? 'amber' : 'gray') : '<span class="faint">—</span>') + '</td>';
      h += '<td class="num plan-cell">' + planRange(p) + '</td>';
      h += '<td class="num">' + fmt(projectStartDate(p)) + '</td>';
      h += '<td class="num">' + (accessory ? '' : fmt(projectKickDate(p))) + '</td>';
      h += '<td class="num">' + (accessory ? '' : fmt(projectSmallDate(p))) + '</td>';
      h += '<td class="num">' + (accessory ? '' : fmt(projectPilotDate(p))) + '</td>';
      h += '<td class="num">' + fmt(p.actual) + '</td>';
      h += '<td>' + leftHTML(p) + '</td>';
      h += cycleTd('small', accessory ? '' : (smallCycle != null ? smallCycle + ' 天' : '—'));
      h += cycleTd('pilot', accessory ? '' : (pilotCycle != null ? pilotCycle + ' 天' : '—'));
      h += cycleTd('product', devCycle != null ? devCycle + ' 天' : '—');
      h += '<td>' + displayStatusChip(p) + '</td>';
      h += '<td class="nowrap">' + doneTag(p.done) + '</td>';
      h += '<td class="ellip" title="' + esc(p.note) + '">' + esc(p.note || '—') + '</td>';
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  function cycleDimensionDef(dim) {
    if (dim === 'small') return { name: '小试周期', desc: '2026年12月前计划完成：项目启动至小试完成；2026年12月及之后：产品开发小试阶段周期', val: projectSmallCycle, start: smallCycleStartDate, end: projectSmallDate };
    if (dim === 'pilot') return { name: '中试周期', desc: '小试完成至中试技术评审', val: projectPilotCycle, start: projectSmallDate, end: projectPilotDate };
    return { name: '产品开发周期', desc: '产品开发周期（项目启动至中试技术评审）', val: productDevCycle, start: projectStartDate, end: projectPilotDate };
  }

  function openCycleDimensionModal(dim) {
    var def = cycleDimensionDef(dim);
    var selected = state.overview.cycleTypes || [];
    var items = allCycleProjects().filter(function (p) { return msHas(p.type || '未分类', selected); }).map(function (p) {
      var days = def.val(p);
      return days == null || isAccessoryProject(p) ? null : { p: p, days: days, start: def.start(p), end: def.end(p) };
    }).filter(Boolean);
    if (!items.length) {
      openModal(def.name + ' TOP5', '<div class="empty"><b>暂无' + esc(def.name) + '数据</b><br>' + esc(def.desc) + '日期填写完整后会显示</div>');
      return;
    }
    var longest = items.slice().sort(function (a, b) {
      return b.days - a.days || String(a.p.name).localeCompare(String(b.p.name), 'zh');
    }).slice(0, 5);
    var shortest = items.slice().sort(function (a, b) {
      return a.days - b.days || String(a.p.name).localeCompare(String(b.p.name), 'zh');
    }).slice(0, 5);
    var scope = selected.length ? '筛选类型：' + esc(selected.join('、')) + '；' : '';
    var h = '<div class="drawer-edit-hint">' + scope + '统计口径：' + esc(def.desc) + '；共 ' + items.length + ' 个有效项目。</div>';
    var focusKey = dim === 'small' ? 'small' : dim === 'pilot' ? 'pilot' : 'product';
    h += '<div class="ds-title">' + esc(def.name) + '最长 TOP5</div>' + productCycleTable(longest, focusKey);
    h += '<div class="ds-title" style="margin-top:18px">' + esc(def.name) + '最短 TOP5</div>' + productCycleTable(shortest, focusKey);
    openModal(def.name + ' TOP5', h);
    var modal = document.querySelector('.modal');
    if (modal) modal.classList.add('wide');
  }

  function openProductCycleModal() {
    var stats = productCycleStats(allCycleProjects());
    var all = stats.list;
    if (!all.length) {
      openModal('产品开发周期 TOP5', '<div class="empty"><b>暂无产品开发周期数据</b><br>完成中试技术评审并填写中试评审时间后会显示</div>');
      return;
    }
    var longest = all.slice().sort(function (a, b) { return b.days - a.days || String(a.p.name).localeCompare(String(b.p.name), 'zh'); }).slice(0, 5);
    var shortest = all.slice().sort(function (a, b) { return a.days - b.days || String(a.p.name).localeCompare(String(b.p.name), 'zh'); }).slice(0, 5);
    var h = all.length < 5 ? '<div class="drawer-edit-hint">当前仅有 ' + all.length + ' 个项目填写了实际中试评审时间，后续补充后会纳入 TOP5。</div>' : '';
    h += '<div class="ds-title">产品开发周期最长 TOP5</div>' + productCycleTable(longest);
    h += '<div class="ds-title" style="margin-top:18px">产品开发周期最短 TOP5</div>' + productCycleTable(shortest, 'product');
    openModal('产品开发周期 TOP5', h);
    var modal = document.querySelector('.modal');
    if (modal) modal.classList.add('wide');
  }

  function isAccessoryProject(p) { return !!p && p.type === '配件'; }

  function projectKickDate(p) {
    if (!p) return null;
    var info = projectWbsInfo(p.name);
    return info.kickActual || p.founded || p.started || info.kickEnd || null;
  }

  function projectPilotDate(p) {
    if (!p) return null;
    var info = projectWbsInfo(p.name);
    return info.pilotActual || p.pilotReview || null;
  }

  function projectSmallDate(p) {
    if (!p) return null;
    var info = projectWbsInfo(p.name);
    return info.smallActual || p.smallReview || null;
  }

  function smallCycleUsesPhase(p) {
    var plan = p ? (displayPlanOf(p) || p.plan) : null;
    var mk = plan ? String(plan).slice(0, 7) : '';
    return !!mk && mk >= '2026-12';
  }
  function secondPhaseLastActual(p) {
    if (!p) return null;
    var w = wbsFor(p.name);
    if (!w) return null;
    var phases = sortedPhases(w);
    var ph2 = phases.filter(function (ph) {
      return phaseNumFromName(ph.name) === 2 || String(ph.name || '').indexOf('产品计划阶段') >= 0;
    })[0] || null;
    if (!ph2 || ph2.notDo || phaseAllNotDo(ph2)) return null;
    var tasks = (ph2.tasks || []).map(taskEff).filter(function (t) { return t && !t.notDo; });
    if (!tasks.length) return null;
    var last = tasks[tasks.length - 1];
    return last && last.actual ? last.actual : null;
  }
  function smallCycleStartDate(p) {
    if (!p) return null;
    if (smallCycleUsesPhase(p)) {
      var prevActual = secondPhaseLastActual(p);
      if (prevActual) return startAfterCdcp(prevActual);
      var info = projectWbsInfo(p.name);
      if (info.smallStart) return info.smallStart;
    }
    return projectStartDate(p);
  }
  function projectSmallCycle(p) {
    if (!p || isAccessoryProject(p)) return null;
    var start = smallCycleStartDate(p), end = projectSmallDate(p);
    if (!start || !end) return null;
    var d = diffDays(start, end);
    return d != null && d >= 0 ? d : null;
  }

  function projectPilotCycle(p) {
    if (!p || isAccessoryProject(p)) return null;
    var start = projectSmallDate(p), end = projectPilotDate(p);
    if (!start || !end) return null;
    var d = diffDays(start, end);
    return d != null && d >= 0 ? d : null;
  }

  function projectSmallCycle2(p) {
    if (!p || isAccessoryProject(p)) return null;
    var start = projectKickDate(p), end = projectSmallDate(p);
    if (!start || !end) return null;
    var d = diffDays(start, end);
    return d != null && d >= 0 ? d : null;
  }

  function allCycleProjects() {
    var seen = {}, out = [];
    (D.pool || []).forEach(function (p) { if (!seen[p.name]) { seen[p.name] = true; out.push(p); } });
    (D.keyProjects || []).forEach(function (k) { if (!seen[k.name]) { seen[k.name] = true; out.push(k); } });
    return out;
  }

  function productDevCycle(p) {
    if (!p || isAccessoryProject(p)) return null;
    var start = projectStartDate(p), end = projectPilotDate(p);
    if (!start || !end) return null;
    var d = diffDays(start, end);
    return d != null && d >= 0 ? d : null;
  }

  function productCycleStats(list) {
    var arr = (list || []).map(function (p) { return { p: p, days: productDevCycle(p) }; })
      .filter(function (x) { return x.days != null && !isAccessoryProject(x.p); })
      .sort(function (a, b) { return b.days - a.days || String(a.p.name).localeCompare(String(b.p.name), 'zh'); });
    if (!arr.length) return { list: arr, avg: '—', max: null, min: null };
    var sum = arr.reduce(function (a, x) { return a + x.days; }, 0);
    return { list: arr, avg: Math.round(sum / arr.length), max: arr[0].days, min: arr[arr.length - 1].days };
  }

  function wbsDrawerSection(w) {
    if (!w) return '';
    var s = wbsStats(w);
    var dm = delayedTaskMap(w.name);
    var meta = wbsProjectMeta(w.name);
    var visiblePhases = sortedPhases(w).filter(function (ph) { return !phaseAllNotDo(ph); });
    if (!visiblePhases.length) return '';
    var h = '<div class="drawer-section"><div class="ds-title">WBS 进度</div>';
    h += '<div class="progress-line"><div class="bar"><i class="' + (s.late ? 'delay' : '') + '" style="width:' + s.pct + '%"></i></div><b>' + s.pct + '%</b><span class="faint" style="font-size:10.5px">' + s.done + '/' + s.total + ' 任务 · 延期 ' + s.late + '</span></div>';
    h += '<div class="timeline" style="margin-top:14px">';
    visiblePhases.forEach(function (ph) {
      var tt = ph.tasks.map(function (raw) {
        var t = taskEff(raw);
        return enrichTaskStatus(t, dm[t.taskKey] || [], meta);
      });
      var dd = tt.filter(function (t) { return t.done === '已完成'; }).length;
      var lateN = tt.some(taskLate);
      var risky = tt.some(taskRisk);
      var ends = tt.map(function (t) { return t.end; }).filter(Boolean).sort();
      var planEnd = ends.length ? ends[ends.length - 1] : null;
      var dEnds = {};
      tt.forEach(function (t) {
        (dm[t.taskKey] || []).forEach(function (v) {
          if (!dEnds[v.seq] || String(v.end) > String(dEnds[v.seq].end)) dEnds[v.seq] = { end: v.end, type: v.type || '延期' };
        });
      });
      var prevEnd = planEnd;
      var delayTxt = Object.keys(dEnds).sort(function (a, b) { return (+a || 0) - (+b || 0); }).map(function (seq) {
        var d = dEnds[seq];
        var line = '<span class="delay-inline">第' + esc(seq) + '次变更-' + esc(d.type) + '-' + fmt(prevEnd) + '➡' + fmt(d.end) + '</span>';
        prevEnd = d.end;
        return line;
      }).join('');
      h += '<div class="tl-item ' + (dd === tt.length ? 'done' : lateN ? 'delay' : risky ? 'risk' : '') + '">';
      h += '<span class="tl-dot"></span><div class="tl-main"><b>' + esc(ph.name) + '</b><span>' + dd + ' / ' + tt.length + ' 完成 · ' + pct(dd, tt.length) + '%' + (planEnd ? ' · 计划完成 ' + fmt(planEnd) : '') + delayTxt + '</span></div></div>';
    });
    h += '</div>';
    h += '<button class="btn" style="margin-top:6px;border:1px solid var(--line-strong);background:var(--card);padding:6px 12px;font-size:11.5px" data-act="goto-wbs" data-id="' + esc(w.name) + '">打开 WBS 任务清单 →</button>';
    h += '</div>';
    return h;
  }

  function openPool(id) {
    var p = D.pool.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var key = D.keyProjects.filter(function (k) { return k.name === p.name; })[0];
    var w = wbsFor(p.name);
    var pinfo = projectWbsInfo(p.name);
    var h = '<h3>' + delayName(p.name, p) + '</h3><div class="drawer-tags">' + displayStatusChip(p) + typeTag(p.type) + (p.priority ? tag(p.priority, p.priority === 'P0' ? 'rust' : 'amber') : '') + '</div>';
    if (p.note) h += '<div class="drawer-section"><div class="ds-title">备注 / 风险说明</div><div class="note-box">' + esc(p.note) + '</div></div>';
    h += '<div class="drawer-section"><div class="ds-title">项目信息</div><dl class="kv">';
    h += '<dt>负责人</dt><dd>' + personTag(p.owner) + '</dd>';
    h += '<dt>启动时间</dt><dd><input class="date-in" type="date" value="' + esc(projectStartDate(p) || '') + '" data-pooledit="start" data-id="' + p.id + '"></dd>';
    if (!isAccessoryProject(p)) {
      h += '<dt>立项时间</dt><dd><input class="date-in" type="date" value="' + esc(pinfo.kickActual || p.founded || '') + '" data-pooledit="kick" data-id="' + p.id + '"></dd>';
      h += '<dt>小试完成时间</dt><dd><input class="date-in" type="date" value="' + esc(pinfo.smallActual || p.smallReview || '') + '" data-pooledit="small" data-id="' + p.id + '"></dd>';
      h += '<dt>中试评审时间</dt><dd><input class="date-in" type="date" value="' + esc(pinfo.pilotActual || p.pilotReview || '') + '" data-pooledit="pilot" data-id="' + p.id + '"></dd>';
    }
    var pDispPlan = displayPlanOf(p);
    h += '<dt>计划完成时间</dt><dd><input class="date-in" type="date" value="' + esc(pDispPlan || '') + '" data-pooledit="plan" data-id="' + p.id + '">' + (pDispPlan && p.done !== '已完成' ? ' <span class="faint">（' + (leftDays(p) < 0 ? '延期 ' + Math.abs(leftDays(p)) + ' 天' : '剩 ' + leftDays(p) + ' 天') + '）</span>' : '') + delayPlanLines(p) + '</dd>';
    h += '<dt>实际完成时间</dt><dd><input class="date-in" type="date" value="' + esc(p.actual || '') + '" data-pooledit="actual" data-id="' + p.id + '"></dd>';
    if (!isAccessoryProject(p)) {
      var sc = projectSmallCycle(p), pc = projectPilotCycle(p);
      h += '<dt>小试周期</dt><dd><span class="' + (sc != null ? 'days-done' : 'faint') + '">' + (sc != null ? sc + ' 天' : '—') + '</span></dd>';
      h += '<dt>中试周期</dt><dd><span class="' + (pc != null ? 'days-done' : 'faint') + '">' + (pc != null ? pc + ' 天' : '—') + '</span></dd>';
    }
    var dcycle = productDevCycle(p);
    if (dcycle != null) {
      h += '<dt>产品开发周期</dt><dd><span class="days-done">' + dcycle + ' 天</span></dd>';
    }
    h += '<dt>状态 / 完成情况</dt><dd>' + displayStatusChip(p) + doneTag(p.done) + '</dd>';
    h += '</dl></div>';
    h += wbsDrawerSection(w);
    if (key) h += '<div class="drawer-section"><div class="ds-title">重点项目</div><button class="panel-link" data-act="open-key" data-id="' + key.id + '">该产品已列入重点项目清单 →</button></div>';
    openDrawer('PROJECT DETAIL', h);
    bindPoolInline(p.id);
  }

  function bindPoolInline(id) {
    $$('[data-pooledit]').forEach(function (inp) {
      inp.addEventListener('click', function (ev) { ev.stopPropagation(); });
      inp.addEventListener('change', function () { updatePoolDate(id, this.getAttribute('data-pooledit'), this.value); });
    });
  }

  function updatePoolDate(id, kind, val) {
    var p = D.pool.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var key = D.keyProjects.filter(function (k) { return k.name === p.name; })[0];
    var w = wbsFor(p.name);
    if (kind === 'start') {
      setProjectStartValue(p, key, val);
    } else if (kind === 'kick') {
      p.founded = val || null;
      if (w) {
        var kick = flattenWbs(w).map(taskEff).filter(function (t) { return t.name.indexOf('项目立项') >= 0 || t.seq === '2.6'; })[0];
        if (kick) setOV('wbs', kick.taskKey, { actual: val || null, done: val ? '已完成' : kick.done });
      }
      if (key) { key.founded = val || null; APP.keyPatches[key.id] = cloneObj(key); }
    } else if (kind === 'small') {
      p.smallReview = val || null;
      if (w) {
        var small = flattenWbs(w).map(taskEff).filter(function (t) { return t.name.indexOf('小试技术评审') >= 0 || t.name.indexOf('TR3') >= 0; })[0];
        if (small) setOV('wbs', small.taskKey, { actual: val || null, done: val ? '已完成' : small.done });
      }
      if (key) { key.smallReview = p.smallReview; APP.keyPatches[key.id] = cloneObj(key); }
    } else if (kind === 'pilot') {
      p.pilotReview = val || null;
      if (w) {
        var pilot = flattenWbs(w).map(taskEff).filter(function (t) { return t.name.indexOf('中试技术评审') >= 0 || t.seq === '4.2'; })[0];
        if (pilot) setOV('wbs', pilot.taskKey, { actual: val || null, done: val ? '已完成' : pilot.done });
      }
      if (key) { key.pilotReview = p.pilotReview; APP.keyPatches[key.id] = cloneObj(key); }
    } else if (kind === 'plan') {
      var oldPlan = p.plan;
      p.plan = val || null;
      APP.mapPlan[p.name] = p.plan;
      if (key) { key.plan = p.plan; APP.keyPatches[key.id] = cloneObj(key); }
      if (w && p.plan) shiftWbsMonths(p.name, monthDelta(oldPlan, p.plan));
    } else if (kind === 'actual') {
      p.actual = val || null;
      if (val) p.done = '已完成';
      if (key) { key.actual = p.actual; if (val) key.done = '已完成'; APP.keyPatches[key.id] = cloneObj(key); }
    }
    APP.poolPatches[p.id] = cloneObj(p);
    appSave();
    render();
    openPool(id);
    toast('已更新');
  }

  function openKey(id) {
    var k = D.keyProjects.filter(function (x) { return x.id === id; })[0];
    if (!k) return;
    var w = wbsFor(k.name);
    var kinfo = projectWbsInfo(k.name);
    var h = '<h3>' + delayName(k.name, k) + '</h3><div class="drawer-tags">' + displayStatusChip(k) + typeTag(k.type) + (k.priority ? tag(k.priority, k.priority === 'P0' ? 'rust' : 'amber') : '') + (w ? tag('WBS 已拆解', 'teal') : '') + '</div>';
    if (k.note) h += '<div class="drawer-section"><div class="ds-title">备注 / 跟踪说明</div><div class="note-box">' + esc(k.note) + '</div></div>';
    h += '<div class="drawer-section"><div class="ds-title">项目信息</div><dl class="kv">';
    h += '<dt>负责人</dt><dd>' + personTag(k.owner) + '</dd>';
    h += '<dt>启动时间</dt><dd><input class="date-in" type="date" value="' + esc(projectStartDate(k) || '') + '" data-keyedit="start" data-id="' + k.id + '"></dd>';
    if (!isAccessoryProject(k)) {
      h += '<dt>立项时间</dt><dd><input class="date-in" type="date" value="' + esc(kinfo.kickActual || k.founded || '') + '" data-keyedit="kick" data-id="' + k.id + '"></dd>';
      h += '<dt>小试完成时间</dt><dd><input class="date-in" type="date" value="' + esc(kinfo.smallActual || k.smallReview || '') + '" data-keyedit="small" data-id="' + k.id + '"></dd>';
      h += '<dt>中试评审时间</dt><dd><input class="date-in" type="date" value="' + esc(kinfo.pilotActual || k.pilotReview || '') + '" data-keyedit="pilot" data-id="' + k.id + '"></dd>';
    }
    var kDispPlan = displayPlanOf(k);
    h += '<dt>计划完成时间</dt><dd><input class="date-in" type="date" value="' + esc(kDispPlan || '') + '" data-keyedit="plan" data-id="' + k.id + '">' + (kDispPlan && k.done !== '已完成' ? ' <span class="faint">（' + (leftDays(k) < 0 ? '延期 ' + Math.abs(leftDays(k)) + ' 天' : '剩 ' + leftDays(k) + ' 天') + '）</span>' : '') + delayPlanLines(k) + '</dd>';
    h += '<dt>实际完成时间</dt><dd><input class="date-in" type="date" value="' + esc(k.actual || '') + '" data-keyedit="actual" data-id="' + k.id + '"></dd>';
    if (!isAccessoryProject(k)) {
      var ksc = projectSmallCycle(k), kpc = projectPilotCycle(k);
      h += '<dt>小试周期</dt><dd><span class="' + (ksc != null ? 'days-done' : 'faint') + '">' + (ksc != null ? ksc + ' 天' : '—') + '</span></dd>';
      h += '<dt>中试周期</dt><dd><span class="' + (kpc != null ? 'days-done' : 'faint') + '">' + (kpc != null ? kpc + ' 天' : '—') + '</span></dd>';
    }
    var kcycle = productDevCycle(k);
    if (kcycle != null) {
      h += '<dt>产品开发周期</dt><dd><span class="days-done">' + kcycle + ' 天</span></dd>';
    }
    h += '<dt>状态 / 完成情况</dt><dd>' + displayStatusChip(k) + doneTag(k.done) + '</dd>';
    h += '</dl></div>';
    h += wbsDrawerSection(w);
    openDrawer('KEY PROJECT DETAIL', h);
    bindKeyInline(k.id);
  }

  function bindKeyInline(id) {
    $$('[data-keyedit]').forEach(function (inp) {
      inp.addEventListener('click', function (ev) { ev.stopPropagation(); });
      inp.addEventListener('change', function () { updateKeyDate(id, this.getAttribute('data-keyedit'), this.value); });
    });
  }

  function updateKeyDate(id, kind, val) {
    var k = D.keyProjects.filter(function (x) { return x.id === id; })[0];
    if (!k) return;
    var p = D.pool.filter(function (x) { return x.name === k.name; })[0];
    var w = wbsFor(k.name);
    if (kind === 'start') {
      setProjectStartValue(p, k, val);
    } else if (kind === 'kick') {
      k.founded = val || null;
      if (p) { p.founded = val || null; APP.poolPatches[p.id] = cloneObj(p); }
      if (w) {
        var kick = flattenWbs(w).map(taskEff).filter(function (t) { return t.name.indexOf('项目立项') >= 0 || t.seq === '2.6'; })[0];
        if (kick) setOV('wbs', kick.taskKey, { actual: val || null, done: val ? '已完成' : '未完成' });
      }
    } else if (kind === 'small') {
      k.smallReview = val || null;
      if (p) { p.smallReview = k.smallReview; APP.poolPatches[p.id] = cloneObj(p); }
      if (w) {
        var small = flattenWbs(w).map(taskEff).filter(function (t) { return t.name.indexOf('小试技术评审') >= 0 || t.name.indexOf('TR3') >= 0; })[0];
        if (small) setOV('wbs', small.taskKey, { actual: val || null, done: val ? '已完成' : '未完成' });
      }
    } else if (kind === 'pilot') {
      k.pilotReview = val || null;
      if (p) { p.pilotReview = val || null; APP.poolPatches[p.id] = cloneObj(p); }
      if (w) {
        var pilot = flattenWbs(w).map(taskEff).filter(function (t) { return t.name.indexOf('中试技术评审') >= 0 || t.seq === '4.2'; })[0];
        if (pilot) setOV('wbs', pilot.taskKey, { actual: val || null, done: val ? '已完成' : '未完成' });
      }
    } else if (kind === 'plan') {
      var oldPlan = k.plan;
      k.plan = val || null;
      APP.mapPlan[k.name] = k.plan;
      if (p) { p.plan = k.plan; APP.poolPatches[p.id] = cloneObj(p); }
      if (w && k.plan) shiftWbsMonths(k.name, monthDelta(oldPlan, k.plan));
    } else if (kind === 'actual') {
      k.actual = val || null;
      if (val) k.done = '已完成';
      if (p) {
        p.actual = k.actual;
        if (val) p.done = '已完成';
        APP.poolPatches[p.id] = cloneObj(p);
      }
    }
    APP.keyPatches[k.id] = cloneObj(k);
    appSave();
    render();
    openKey(id);
    toast('已更新');
  }

  function openMap(type, text) {
    var group = D.map.filter(function (g) { return g.type === type; })[0];
    var item = group && group.items.filter(function (it) { return it.text === text; })[0];
    if (!item) return;
    var matched = item.match ? D.pool.filter(function (p) { return p.name === item.match; })[0] : null;
    var h = '<h3>' + esc(item.text) + '</h3><div class="drawer-tags">' + chip(item.status) + tag(type, 'plain') + '</div>';
    h += '<div class="drawer-section"><div class="ds-title">规划信息</div><dl class="kv">';
    h += '<dt>月份</dt><dd>' + esc(D.meta.months[item.col] ? D.meta.months[item.col].label : '—') + '</dd>';
    h += '<dt>原始标注</dt><dd>' + esc(item.raw) + '</dd>';
    h += '<dt>工作类型</dt><dd>' + esc(type) + '</dd>';
    h += '<dt>推导状态</dt><dd>' + chip(item.status) + '</dd>';
    h += '</dl></div>';
    if (matched) {
      h += '<div class="drawer-section"><div class="ds-title">匹配到工作池项目</div><div class="note-box" style="border-left-color:var(--blue)"><b>' + esc(matched.name) + '</b><br>' + esc(matched.owner) + ' · ' + esc(matched.type) + ' · 计划完成 ' + fmt(matched.plan) + delayPlanLines(matched) + '<br>状态：' + esc(matched.status) + ' · ' + esc(poolState(matched) === 'done' ? '已完成' : '未完成') + '</div>';
      h += '<button class="panel-link" style="margin-top:10px" data-act="open-pool" data-id="' + matched.id + '">打开项目详情 →</button></div>';
      var mw = wbsFor(matched.name);
      if (mw) h += wbsDrawerSection(mw);
    } else {
      h += '<div class="drawer-section"><div class="ds-title">说明</div><div class="note-box">该规划条目未直接匹配到工作池项目，状态按原文推导。</div></div>';
    }
    openDrawer('ROADMAP ITEM', h);
  }

  function openOut(id) {
    var o = D.outsourcing.filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    var stageIdx = outStageIndex(o.progress);
    var stageNo = stageIdx >= 5 ? 0 : stageIdx;
    var pctRaw = outProgressPct(o);
    var pct = Math.round(pctRaw);
    var stageName = OUT_STAGES[stageIdx] ? OUT_STAGES[stageIdx].label : '寻源';
    var statusText = outStatus(o);
    var statusOpts = ['待启动', '正常', '延期风险', '延期', '取消'].map(function (s) {
      return '<option value="' + s + '"' + (statusText === s ? ' selected' : '') + '>' + s + '</option>';
    }).join('');
    var h = '<h3>' + esc(o.name) + '</h3><div class="drawer-tags">' + outStatusChip(statusText) + chip(o.progress === '完成引进' ? 'done' : o.progress === '不引进' ? 'paused' : 'active', o.progress) + tag(o.ptype, 'plain') + '</div>';
    h += '<div class="drawer-section"><div class="ds-title">引进进度</div>';
    if (stageIdx >= 5) {
      h += '<div class="out-progress-note danger">当前处于「不引进」垃圾桶，未进入引进流程。</div>';
    } else {
      h += '<div class="out-progress-bar"><div class="out-progress-fill" style="width:' + pct + '%"></div><span class="out-progress-pct">' + pct + '%</span></div>';
      h += '<div class="out-progress-labels">';
      for (var i = 0; i < 5; i++) h += '<span class="' + (i <= stageNo ? 'on' : '') + '">' + OUT_STAGES[i].label + '</span>';
      h += '</div><div class="out-progress-now">当前阶段：<b>' + stageName + '</b></div>';
    }
    h += '</div>';
    h += '<div class="drawer-section"><div class="ds-title">基本信息</div><form id="outDrawerForm" class="form-grid">';
    h += '<label class="full">产品名称 *<input name="name" required value="' + esc(o.name || '') + '"></label>';
    h += '<label>供应商<input name="supplier" value="' + esc(o.supplier || '') + '"></label>';
    h += '<label>产品类型<select name="ptype">' + outTypeOpts(o.ptype) + '</select></label>';
    h += '<label>状态<select name="status">' + statusOpts + '</select></label>';
    h += '<label>计划完成时间<input type="date" name="planAdopt" value="' + esc(o.planAdopt || '') + '"></label>';
    h += '<label>一轮测试完成时间<input type="date" name="confirm1Date" value="' + esc(o.confirm1Date || '') + '"></label>';
    h += '<label>二轮测试完成时间<input type="date" name="confirm2Date" value="' + esc(o.confirm2Date || '') + '"></label>';
    h += '<label>确认引进时间<input type="date" name="adoptDate" value="' + esc(o.adoptDate || '') + '"></label>';
    h += '<label>实际完成时间<input type="date" name="actualDate" value="' + esc(o.actualDate || '') + '"></label>';
    h += '<div class="form-actions"><button type="button" class="btn danger-solid out-del-btn" id="outDrawerDel">删除</button><button type="button" class="btn" data-act="close-drawer">关闭</button><button type="submit" class="btn primary">保存</button></div>';
    h += '</form></div>';
    openDrawer('OUTSOURCING DETAIL', h);
    $('#outDrawerDel').addEventListener('click', function () {
      if (!confirm('确定删除“' + o.name + '”吗？删除后不可恢复。')) return;
      APP.outsourceDeleted = APP.outsourceDeleted || [];
      if (APP.outsourceDeleted.indexOf(id) < 0) APP.outsourceDeleted.push(id);
      D.outsourcing = D.outsourcing.filter(function (x) { return x.id !== id; });
      APP.outsourceAdded = (APP.outsourceAdded || []).filter(function (x) { return x && x.id !== id; });
      delete APP.outsourcePatches[id];
      delete APP.outsourceMoves[id];
      Object.keys(APP.outOrder || {}).forEach(function (k) {
        APP.outOrder[k] = (APP.outOrder[k] || []).filter(function (x) { return x !== id; });
      });
      appSave();
      closeDrawer();
      render();
      toast('已删除该外协产品');
    });
    $('#outDrawerForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var el = this.elements;
      var name = el['name'].value.trim();
      if (!name) { toast('请输入产品名称'); el['name'].focus(); return; }
      var newStatus = el['status'].value;
      var oldProg = o.progress;
      var newProg = o.progress;
      if (newStatus === '待启动') newProg = '寻源中';
      else if (newStatus === '取消') newProg = '不引进';
      else if (outStageIndex(o.progress) === 5) newProg = '寻源中';
      var patch = {
        name: name,
        supplier: el['supplier'].value.trim(),
        ptype: el['ptype'].value,
        status: newStatus,
        statusManual: true,
        planAdopt: el['planAdopt'].value || null,
        confirm1Date: el['confirm1Date'].value || null,
        confirm2Date: el['confirm2Date'].value || null,
        adoptDate: el['adoptDate'].value || null,
        actualDate: el['actualDate'].value || '',
        progress: newProg,
        adopted: newProg === '完成引进'
      };
      Object.assign(o, patch);
      APP.outsourcePatches[id] = Object.assign({}, APP.outsourcePatches[id] || {}, patch);
      if (newProg !== oldProg) APP.outsourceMoves[id] = newProg;
      appSave();
      closeDrawer();
      render();
      openOut(id);
      toast('外协信息已更新');
    });
  }

  function colorTypeOpts(selected) {
    var arr = uniq(D.colors.map(function (c) { return c.ctype; }).filter(Boolean));
    if (!arr.length) arr = ['新品配色', '标准品新增色', '配方更新', '重新配色'];
    if (selected && arr.indexOf(selected) < 0) arr.push(selected);
    return arr.map(function (t) { return '<option value="' + esc(t) + '"' + (selected === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('');
  }
  function colorDeptOpts(selected) {
    var arr = uniq(D.colors.map(function (c) { return c.dept; }).filter(Boolean));
    if (!arr.length) arr = ['产品部', '内贸', '外贸'];
    if (selected && arr.indexOf(selected) < 0) arr.push(selected);
    return arr.map(function (t) { return '<option value="' + esc(t) + '"' + (selected === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('');
  }
  function colorStatusOpts(selected) {
    return COLOR_STATUSES.map(function (t) { return '<option value="' + esc(t) + '"' + (selected === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('');
  }
  function colorAddRowHtml() {
    return '<div class="batch-row color-batch-row">' +
      '<label>SPU *<input data-caf="spu" placeholder="如 PLA-Basic"></label>' +
      '<label>颜色名 *<input data-caf="color" placeholder="如 深灰"></label>' +
      '<label>颜色参考<input data-caf="ref" placeholder="如 PANTONE 186C / #C8102E"></label>' +
      '<label>项目类型<select data-caf="ctype">' + colorTypeOpts('') + '</select></label>' +
      '<label>需求部门<select data-caf="dept">' + colorDeptOpts('') + '</select></label>' +
      '<label>期望交付时间<input type="date" data-caf="due"></label>' +
      '<button type="button" class="btn out-row-del" data-crowdel title="移除">×</button>' +
      '</div>';
  }
  function openColorAdd() {
    var h = '<form id="colorAddForm">';
    h += '<div class="out-form-tip">可一次添加多个配色需求；保存后全部进入配色表格。</div>';
    h += '<div id="colorAddRows" class="batch-rows">' + colorAddRowHtml() + '</div>';
    h += '<div class="out-add-tools"><button type="button" id="colorAddLine" class="btn">+ 添加一行</button></div>';
    h += '<div class="form-actions"><button type="button" class="btn imp-open-btn" data-color-imp><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 3.5h4l1.4 1.6H14.5v8H1.5z"/></svg>批量导入</button><button type="button" class="btn" data-modal-close>取消</button><button type="submit" class="btn primary">保存</button></div>';
    h += '</form>';
    openModal('新增配色项目', h);
    var modal = document.querySelector('.modal'); if (modal) modal.classList.add('wide');
    var rows = $('#colorAddRows');
    $('#colorAddLine').addEventListener('click', function () {
      rows.insertAdjacentHTML('beforeend', colorAddRowHtml());
    });
    rows.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-crowdel]');
      if (!b) return;
      if (rows.children.length <= 1) { toast('至少保留一行'); return; }
      b.closest('.batch-row').remove();
    });
    var imp = $('[data-color-imp]');
    if (imp) imp.addEventListener('click', function () { openColorImportPicker(); });
    $('#colorAddForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var items = [], bad = null;
      $$('.batch-row', rows).forEach(function (row) {
        var spu = row.querySelector('[data-caf="spu"]').value.trim();
        var color = row.querySelector('[data-caf="color"]').value.trim();
        if ((!spu || !color) && !bad) bad = !spu ? row.querySelector('[data-caf="spu"]') : row.querySelector('[data-caf="color"]');
        items.push({
          spu: spu, color: color,
          ref: row.querySelector('[data-caf="ref"]').value.trim(),
          ctype: row.querySelector('[data-caf="ctype"]').value,
          dept: row.querySelector('[data-caf="dept"]').value,
          due: row.querySelector('[data-caf="due"]').value || null
        });
      });
      if (bad) { bad.focus(); toast('SPU 和颜色名为必填项'); return; }
      items.forEach(function (d) {
        var c = {
          id: uid('c'), request: TODAY, status: '未开展', done: '未完成',
          dept: d.dept, spu: d.spu, ctype: d.ctype, color: d.color, ref: d.ref,
          due: d.due, trial: '', finish: null, note: ''
        };
        D.colors.push(c);
        APP.colorAdded.push(cloneObj(c));
      });
      appSave();
      closeModal();
      render();
      toast('已新增 ' + items.length + ' 个配色项目');
    });
  }
  function openColorEdit(id) {
    var c = D.colors.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    var st = colorStatus(c);
    var h = '<form id="colorEditForm" class="form-grid">';
    h += '<label>SPU *<input name="spu" required value="' + esc(c.spu || '') + '"></label>';
    h += '<label>颜色名 *<input name="color" required value="' + esc(c.color || '') + '"></label>';
    h += '<label class="full">颜色参考（支持 PANTONE 色号 / HEX）<input name="ref" placeholder="如 PANTONE 186C 或 #C8102E" value="' + esc(c.ref || '') + '"></label>';
    h += '<label>项目类型<select name="ctype">' + colorTypeOpts(c.ctype) + '</select></label>';
    h += '<label>需求部门<select name="dept">' + colorDeptOpts(c.dept) + '</select></label>';
    h += '<label>状态<select name="status">' + colorStatusOpts(st) + '</select></label>';
    h += '<label>期望交付时间<input type="date" name="due" value="' + esc(c.due || '') + '"></label>';
    h += '<label>需求提交时间<input type="date" name="request" value="' + esc(c.request || '') + '"></label>';
    h += '<label>试色方式<input name="trial" value="' + esc(c.trial || '') + '"></label>';
    h += '<label>完成时间<input type="date" name="finish" value="' + esc(c.finish || '') + '"></label>';
    h += '<label class="full">备注<input name="note" value="' + esc(c.note || '') + '"></label>';
    h += '<div class="form-actions"><button type="button" class="btn" data-modal-close>取消</button><button type="submit" class="btn primary">保存</button></div>';
    h += '</form>';
    openModal('编辑配色需求', h);
    $('#colorEditForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var el = this.elements;
      var spu = el['spu'].value.trim();
      var color = el['color'].value.trim();
      if (!spu) { toast('请输入 SPU'); el['spu'].focus(); return; }
      if (!color) { toast('请输入颜色名'); el['color'].focus(); return; }
      var finishVal = el['finish'].value || null;
      var patch = {
        spu: spu, color: color, ref: el['ref'].value.trim(),
        ctype: el['ctype'].value, dept: el['dept'].value,
        status: el['status'].value, due: el['due'].value || null,
        request: el['request'].value || null, trial: el['trial'].value.trim(),
        finish: finishVal, done: finishVal ? '已完成' : (c.finish ? '未完成' : c.done),
        note: el['note'].value.trim()
      };
      Object.assign(c, patch);
      APP.colorPatches[id] = Object.assign({}, APP.colorPatches[id] || {}, patch);
      appSave();
      closeModal();
      render();
      openColor(id);
      toast('已保存配色需求');
    });
  }
  function deleteColor(id) {
    var c = D.colors.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    if (!confirm('确定将“' + c.spu + ' · ' + c.color + '”移入回收站？')) return;
    APP.recycle.push({ kind: 'color', color: cloneObj(c) });
    D.colors = D.colors.filter(function (x) { return x.id !== id; });
    appSave();
    render();
    toast('已移入回收站');
  }
  function openColorImportPicker() {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.csv,.txt,.xls,.xlsx,.xlsm';
    inp.style.display = 'none'; inp.id = 'colorImportFileInput';
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (f) handleImportFile(f, openColorImportPreview);
      setTimeout(function () { if (inp.parentNode) inp.parentNode.removeChild(inp); }, 2000);
    });
    inp.click();
  }
  function openColorImportPreview(rows) {
    var headerRow = -1;
    for (var hi = 0; hi < Math.min(rows.length, 8); hi++) {
      var joined = rows[hi].map(function (c) { return String(c || '').replace(/\s+/g, ''); });
      if (joined.some(function (c) { return /spu|颜色名|颜色参考/i.test(c); })) { headerRow = hi; break; }
    }
    var headers = headerRow >= 0 ? rows[headerRow].map(function (h) { return String(h).replace(/\s+/g, ''); }) : [];
    function findIdx(test) { for (var i = 0; i < headers.length; i++) { if (test(headers[i])) return i; } return -1; }
    var idx = {
      spu: findIdx(function (h) { return /spu/i.test(h); }),
      color: findIdx(function (h) { return h.indexOf('颜色名') >= 0 || h === '颜色'; }),
      ref: findIdx(function (h) { return h.indexOf('颜色参考') >= 0 || h === '参考'; }),
      ctype: findIdx(function (h) { return h.indexOf('项目类型') >= 0 || h === '类型'; }),
      dept: findIdx(function (h) { return h.indexOf('需求部门') >= 0 || h === '部门'; }),
      due: findIdx(function (h) { return h.indexOf('期望交付') >= 0 || h.indexOf('交付') >= 0; }),
      status: findIdx(function (h) { return h.indexOf('状态') >= 0; }),
      note: findIdx(function (h) { return h.indexOf('备注') >= 0; })
    };
    if (headerRow < 0) {
      idx = { spu: 0, color: 1, ref: 2, ctype: 3, dept: 4, due: 5, status: 6, note: 7 };
    }
    var dataRows = headerRow >= 0 ? rows.slice(headerRow + 1) : rows.slice();
    var items = dataRows.map(function (r) {
      var get = function (k) { var ix = idx[k]; return ix >= 0 ? String(r[ix] == null ? '' : r[ix]).trim() : ''; };
      var status = get('status');
      if (COLOR_STATUSES.indexOf(status) < 0) status = '未开展';
      return { spu: get('spu'), color: get('color'), ref: get('ref'), ctype: get('ctype'), dept: get('dept'), due: normImportDate(get('due')), status: status, note: get('note') };
    }).filter(function (x) { return x.spu || x.color; });
    if (!items.length) { toast('未识别到 SPU 或颜色名，请确认文件表头'); return; }
    var statusOpts = COLOR_STATUSES.map(function (o) { return '<option value="' + o + '">' + o + '</option>'; }).join('');
    var h = '<div class="imp-bar"><span>共识别 <b>' + items.length + '</b> 条配色需求，请确认后保存导入。</span><button type="button" class="btn" data-color-template>下载 CSV 模板</button></div>';
    h += '<div class="imp-wrap"><table class="tbl imp-tbl color-imp-tbl"><thead><tr><th>导入</th><th>SPU</th><th>颜色名</th><th>颜色参考</th><th>项目类型</th><th>需求部门</th><th>期望交付</th><th>状态</th><th>备注</th></tr></thead><tbody>';
    items.forEach(function (it) {
      h += '<tr>';
      h += '<td><input type="checkbox" class="color-imp-sel" checked></td>';
      h += '<td><input class="imp-inp" data-cfield="spu" value="' + esc(it.spu) + '"></td>';
      h += '<td><input class="imp-inp" data-cfield="color" value="' + esc(it.color) + '"></td>';
      h += '<td><input class="imp-inp" data-cfield="ref" value="' + esc(it.ref) + '"></td>';
      h += '<td><input class="imp-inp" data-cfield="ctype" value="' + esc(it.ctype) + '"></td>';
      h += '<td><input class="imp-inp" data-cfield="dept" value="' + esc(it.dept) + '"></td>';
      h += '<td><input class="imp-inp" type="date" data-cfield="due" value="' + esc(it.due) + '"></td>';
      h += '<td><select class="imp-inp" data-cfield="status">' + statusOpts.replace('value="' + it.status + '"', 'value="' + it.status + '" selected') + '</select></td>';
      h += '<td><input class="imp-inp" data-cfield="note" value="' + esc(it.note) + '"></td>';
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="form-actions" style="margin-top:12px"><button type="button" class="btn" data-modal-close>取消</button><button type="button" class="btn primary" data-color-imp-save>保存导入</button></div>';
    openModal('批量导入配色需求', h);
    var modal = document.querySelector('.modal'); if (modal) modal.classList.add('wide');
    $$('#modalBody [data-color-template]').forEach(function (b) { b.addEventListener('click', downloadColorTemplate); });
    $$('#modalBody [data-color-imp-save]').forEach(function (b) { b.addEventListener('click', saveColorImported); });
  }
  function downloadColorTemplate() {
    var csv = '\uFEFFSPU,颜色名,颜色参考,项目类型,需求部门,期望交付时间,状态,备注\nPLA-Basic,深灰,拓竹深灰实物样品,标准品新增色,产品部,2027-03-31,未开展,示例\n';
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = '批量导入配色模板.csv'; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  function saveColorImported() {
    var added = 0, skipped = 0;
    $$('#modalBody .color-imp-tbl tbody tr').forEach(function (tr) {
      var chk = tr.querySelector('.color-imp-sel');
      if (chk && !chk.checked) return;
      var fv = function (f) { var el = tr.querySelector('[data-cfield="' + f + '"]'); return el ? el.value.trim() : ''; };
      var spu = fv('spu'), color = fv('color');
      if (!spu || !color) { skipped++; return; }
      if (D.colors.some(function (x) { return x.spu === spu && x.color === color; })) { skipped++; return; }
      var status = fv('status');
      if (COLOR_STATUSES.indexOf(status) < 0) status = '未开展';
      var c = {
        id: uid('c'), request: TODAY, status: status, done: '未完成',
        dept: fv('dept') || '产品部', spu: spu, ctype: fv('ctype') || '标准品新增色',
        color: color, ref: fv('ref'), due: fv('due') || null, trial: '', finish: null, note: fv('note')
      };
      D.colors.push(c);
      APP.colorAdded.push(cloneObj(c));
      added++;
    });
    if (!added) { toast('没有可导入的配色需求' + (skipped ? '（' + skipped + ' 条重复或缺少 SPU/颜色名）' : '')); return; }
    appSave();
    closeModal();
    render();
    toast('已导入 ' + added + ' 条配色需求' + (skipped ? '，跳过 ' + skipped + ' 条' : ''));
  }
  function openColor(id) {
    var c = D.colors.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    var s = colorStatus(c);
    var h = '<h3><span class="swatch" style="width:22px;height:22px;vertical-align:-3px;' + colorStyle(c.color, c.ref) + '"></span> ' + esc(c.spu) + ' · ' + esc(c.color) + '</h3><div class="drawer-tags">' + colorStatusChip(s) + tag(c.ctype, 'plain') + tag(c.dept, 'gray') + '</div>';
    h += '<form id="colorDrawerForm" class="form-grid">';
    h += '<label>SPU *<input name="spu" required value="' + esc(c.spu || '') + '"></label>';
    h += '<label>颜色名 *<input name="color" required value="' + esc(c.color || '') + '"></label>';
    h += '<label class="full">颜色参考（支持 PANTONE 色号 / HEX）<input name="ref" placeholder="如 PANTONE 186C 或 #C8102E" value="' + esc(c.ref || '') + '"></label>';
    h += '<label>项目类型<select name="ctype">' + colorTypeOpts(c.ctype) + '</select></label>';
    h += '<label>需求部门<select name="dept">' + colorDeptOpts(c.dept) + '</select></label>';
    h += '<label>状态<select name="status">' + colorStatusOpts(s) + '</select></label>';
    h += '<label>期望交付<input type="date" name="due" value="' + esc(c.due || '') + '"></label>';
    h += '<label>需求提交<input type="date" name="request" value="' + esc(c.request || '') + '"></label>';
    h += '<label>试色方式<input name="trial" value="' + esc(c.trial || '') + '"></label>';
    h += '<label>完成时间<input type="date" name="finish" value="' + esc(c.finish || '') + '"></label>';
    h += '<label class="full">备注<input name="note" value="' + esc(c.note || '') + '"></label>';
    h += '<div class="form-actions"><button type="button" class="btn" data-act="close-drawer">关闭</button><button type="submit" class="btn primary">保存需求信息</button></div>';
    h += '</form>';
    openDrawer('COLOR REQUEST', h);
    $('#colorDrawerForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var el = this.elements;
      var spu = el['spu'].value.trim(), color = el['color'].value.trim();
      if (!spu) { toast('请输入 SPU'); el['spu'].focus(); return; }
      if (!color) { toast('请输入颜色名'); el['color'].focus(); return; }
      var finishVal = el['finish'].value || null;
      var patch = {
        spu: spu, color: color, ref: el['ref'].value.trim(),
        ctype: el['ctype'].value, dept: el['dept'].value,
        status: el['status'].value, due: el['due'].value || null,
        request: el['request'].value || null, trial: el['trial'].value.trim(),
        finish: finishVal, done: finishVal ? '已完成' : (c.finish ? '未完成' : c.done),
        note: el['note'].value.trim()
      };
      Object.assign(c, patch);
      APP.colorPatches[id] = Object.assign({}, APP.colorPatches[id] || {}, patch);
      appSave();
      closeDrawer();
      render();
      openColor(id);
      toast('需求信息已更新');
    });
  }

  function colorChartSeries() {
    var all = colorMonthStats();
    var cur = currentMonthKey();
    var curDate = parse(cur + '-01');
    var nextKey = curDate ? iso(addMonthsDate(curDate, 1)).slice(0, 7) : cur;
    var series = all.filter(function (d) {
      if (!d.planned) return false;
      return state.year ? true : d.key <= nextKey;
    });
    if (!series.length) series = all.filter(function (d) { return d.planned; });
    return series;
  }
  function colorLineChartSvg(series) {
    var W = 760, H = 300, L = 34, R = 16, T = 20, B = 34, cw = W - L - R, ch = H - T - B;
    var maxC = Math.max(1, series.reduce(function (a, d) { return Math.max(a, d.planned, d.done, d.onTime); }, 0));
    var step = cw / series.length;
    var bars = '', pts = '', ptsOn = '', dots = '', odots = '';
    for (var g = 0; g <= 2; g++) {
      var gy = T + ch - ch * g / 2;
      bars += '<line x1="' + L + '" y1="' + gy + '" x2="' + (W - R) + '" y2="' + gy + '" stroke="#EAE6DC"></line>';
    }
    series.forEach(function (d, i) {
      var x = L + i * step, bw = Math.max(3, step * 0.21);
      var px = x + step * 0.15;
      var ph = d.planned / maxC * ch, ah = d.done / maxC * ch, oh = d.onTime / maxC * ch;
      var pTip = d.label + ' 计划完成：' + d.planned + ' 项';
      var aTip = d.label + ' 实际完成：' + d.done + ' 项';
      var oTip = d.label + ' 按时完成：' + d.onTime + ' 项';
      var rTip = d.label + ' 完成率：' + d.rate + '%（' + d.done + '/' + d.planned + '）';
      var orTip = d.label + ' 按时完成率：' + d.onTimeRate + '%（' + d.onTime + '/' + d.planned + '）';
      var overlap = d.rate === d.onTimeRate;
      var cTip = d.label + ' 完成率：' + d.rate + '%（' + d.done + '/' + d.planned + '）\n按时完成率：' + d.onTimeRate + '%（' + d.onTime + '/' + d.planned + '）';
      bars += '<rect data-ovm="' + esc(pTip) + '" x="' + px + '" y="' + (T + ch - ph) + '" width="' + bw + '" height="' + ph + '" fill="#8FA3B8"><title>' + esc(pTip) + '</title></rect>';
      bars += '<rect data-ovm="' + esc(aTip) + '" x="' + (px + bw + 2) + '" y="' + (T + ch - ah) + '" width="' + bw + '" height="' + ah + '" fill="#107C10"><title>' + esc(aTip) + '</title></rect>';
      bars += '<rect data-ovm="' + esc(oTip) + '" x="' + (px + 2 * (bw + 2)) + '" y="' + (T + ch - oh) + '" width="' + bw + '" height="' + oh + '" fill="#0078D4"><title>' + esc(oTip) + '</title></rect>';
      var cx = x + step / 2;
      var cy = T + ch - d.rate / 100 * ch;
      var oy = T + ch - d.onTimeRate / 100 * ch;
      pts += (i ? ' ' : '') + cx + ',' + cy;
      ptsOn += (i ? ' ' : '') + cx + ',' + oy;
      dots += '<circle data-ovm="' + esc(overlap ? cTip : rTip) + '" cx="' + cx + '" cy="' + cy + '" r="2.6" fill="#CA5010"><title>' + esc(overlap ? cTip : rTip) + '</title></circle>';
      odots += '<circle data-ovm="' + esc(overlap ? cTip : orTip) + '" cx="' + cx + '" cy="' + oy + '" r="7" fill="transparent" pointer-events="all"><title>' + esc(overlap ? cTip : orTip) + '</title></circle>' +
        '<circle cx="' + cx + '" cy="' + oy + '" r="2.4" fill="#F2C811" pointer-events="none"></circle>';
      bars += '<text x="' + cx + '" y="' + (H - 8) + '" font-size="9.5" text-anchor="middle" fill="#4B4A47">' + esc(d.label.slice(2)) + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="配色月度完成情况">' + bars +
      '<polyline points="' + ptsOn + '" fill="none" stroke="#F2C811" stroke-width="1.8" stroke-dasharray="5 4"></polyline>' +
      '<polyline points="' + pts + '" fill="none" stroke="#CA5010" stroke-width="1.8"></polyline>' + dots + odots +
      '<text x="' + (L - 4) + '" y="' + (T + 4) + '" font-size="9.5" text-anchor="end" fill="#4B4A47">' + maxC + '</text>' +
      '<text x="' + (L - 4) + '" y="' + (T + ch) + '" font-size="9.5" text-anchor="end" fill="#4B4A47">0</text></svg>';
  }
  function bindChartTips() {
    var chart = document.querySelector('#modalBody .ovm-chart');
    var tip = chart && chart.querySelector('.ovm-tip');
    if (!chart || !tip) return;
    $$('[data-ovm]', chart).forEach(function (el) {
      var show = function (ev) {
        tip.textContent = el.getAttribute('data-ovm');
        tip.hidden = false;
        var r = chart.getBoundingClientRect();
        var x = ev.clientX - r.left + 10, y = ev.clientY - r.top - 28;
        if (x > r.width - 370) x = Math.max(0, r.width - 370);
        if (y < 0) y = 0;
        tip.style.left = x + 'px';
        tip.style.top = y + 'px';
      };
      el.addEventListener('mouseenter', show);
      el.addEventListener('mousemove', show);
      el.addEventListener('mouseleave', function () { tip.hidden = true; });
    });
  }
  function openColorOnTimeModal() {
    var series = colorChartSeries();
    var h = '<div class="legend" style="margin-bottom:6px"><span><i style="background:#8FA3B8"></i>计划完成</span><span><i style="background:#107C10"></i>实际完成</span><span><i style="background:#0078D4"></i>按时完成</span><span><i style="background:#CA5010"></i>完成率</span><span><i style="background:none;border-top:2px dashed #F2C811;height:0;border-radius:0"></i>按时完成率</span></div>';
    h += '<div class="ovm-chart" style="position:relative">' + (series.length ? colorLineChartSvg(series) : '<div class="empty">暂无配色数据</div>') + '<div class="ovm-tip" hidden></div></div>';
    openModal('配色月度完成情况', h);
    var modal = document.querySelector('.modal'); if (modal) modal.style.width = 'min(900px,96vw)';
    bindChartTips();
  }
  function openColorCycleTopModal() {
    var items = D.colors.filter(function (c) { return c.done === '已完成' && c.request && c.finish; })
      .map(function (c) { return { c: c, days: diffDays(c.request, c.finish) }; })
      .filter(function (x) { return x.days != null && x.days >= 0; });
    var long5 = items.slice().sort(function (a, b) { return b.days - a.days; }).slice(0, 5);
    var short5 = items.slice().sort(function (a, b) { return a.days - b.days; }).slice(0, 5);
    var row = function (x, i) {
      var c = x.c;
      return '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td class="name"><span class="swatch" style="' + colorStyle(c.color, c.ref) + '"></span> ' + esc(c.spu) + '</td>' +
        '<td><b style="font-weight:600">' + esc(c.color) + '</b>' + (c.ref ? '<small style="display:block;color:var(--faint);font-size:9.5px">' + esc(c.ref) + '</small>' : '') + '</td>' +
        '<td class="muted nowrap">' + esc(c.ctype) + '</td>' +
        '<td class="nowrap">' + esc(c.dept) + '</td>' +
        '<td class="num">' + fmt(c.due) + '</td>' +
        '<td class="num">' + fmt(c.finish) + '</td>' +
        '<td class="num"><b>' + x.days + ' 天</b></td></tr>';
    };
    var table = function (list) {
      if (!list.length) return '<tr><td colspan="8"><div class="empty">暂无已完成的配色项目</div></td></tr>';
      return list.map(row).join('');
    };
    var head = '<th>#</th><th>SPU</th><th>颜色</th><th>项目类型</th><th>需求部门</th><th>期望交付</th><th>完成时间</th><th>周期</th>';
    var h = '<div class="drawer-section"><div class="ds-title">周期最长 TOP5</div><table class="tbl"><thead><tr>' + head + '</tr></thead><tbody>' + table(long5) + '</tbody></table></div>';
    h += '<div class="drawer-section"><div class="ds-title">周期最短 TOP5</div><table class="tbl"><thead><tr>' + head + '</tr></thead><tbody>' + table(short5) + '</tbody></table></div>';
    openModal('配色完成周期 TOP5', h);
    var modal = document.querySelector('.modal'); if (modal) modal.style.width = 'min(1120px,97vw)';
  }

  /* ---------------- 搜索 ---------------- */
  var SEARCH_INDEX = [];
  D.pool.forEach(function (p) { SEARCH_INDEX.push({ kind: '项目池', name: p.name, sub: p.type + ' · ' + p.owner, act: 'open-pool', id: p.id }); });
  D.keyProjects.forEach(function (k) { SEARCH_INDEX.push({ kind: '重点项目', name: k.name, sub: k.owner + ' · ' + k.status, act: 'open-key', id: k.id }); });
  D.wbs.forEach(function (w) { SEARCH_INDEX.push({ kind: 'WBS', name: w.name, sub: w.phases.length + ' 个阶段', act: 'goto-wbs', id: w.name }); });
  D.outsourcing.forEach(function (o) { SEARCH_INDEX.push({ kind: '外协', name: o.name, sub: o.supplier + ' · ' + o.progress, act: 'open-out', id: o.id }); });
  D.colors.forEach(function (c) { SEARCH_INDEX.push({ kind: '配色', name: c.spu + ' · ' + c.color, sub: c.dept + ' · ' + c.ctype, act: 'open-color', id: c.id }); });

  function doSearch(q) {
    var box = $('#searchResults');
    q = q.trim().toLowerCase();
    if (!q) { box.hidden = true; return; }
    var hits = SEARCH_INDEX.filter(function (x) {
      return (x.name + ' ' + x.sub).toLowerCase().indexOf(q) >= 0;
    }).slice(0, 14);
    if (!hits.length) { box.innerHTML = '<div class="sr-empty">没有找到匹配项</div>'; box.hidden = false; return; }
    var html = '', lastKind = '';
    hits.forEach(function (x) {
      if (x.kind !== lastKind) { html += '<div class="sr-group">' + x.kind + '</div>'; lastKind = x.kind; }
      html += '<button class="sr-item" data-act="' + x.act + '" data-id="' + esc(x.id) + '"><b>' + esc(x.name) + '</b><span>' + esc(x.sub) + '</span></button>';
    });
    box.innerHTML = html;
    box.hidden = false;
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindView(id) {
    $$('[data-sortkey]').forEach(function (th) {
      th.addEventListener('click', function () {
        var scope = this.getAttribute('data-sortscope'), key = this.getAttribute('data-sortkey');
        var st = state[scope];
        if (!st) return;
        if (st.col === key) st.dir = -(st.dir || 1);
        else { st.col = key; st.dir = 1; }
        if (scope === 'pool') st.sort = '';
        var y = window.scrollY;
        var sc = this.closest('.table-scroll');
        var scrolls = $$('.table-scroll');
        var scIndex = sc ? scrolls.indexOf(sc) : -1;
        var scLeft = sc ? sc.scrollLeft : 0;
        render();
        if (scIndex >= 0) {
          var sc2 = $$('.table-scroll')[scIndex];
          if (sc2) sc2.scrollLeft = scLeft;
        }
        window.scrollTo(0, y);
      });
    });
    if (id === 'overview') {
      $$('[data-caldate]').forEach(function (cell) {
        cell.addEventListener('click', function () { openCalendarDayModal(this.getAttribute('data-caldate')); });
      });
      var ovTypeMonth = $('#ov-type-month');
      if (ovTypeMonth) ovTypeMonth.addEventListener('change', function () {
        var y = window.scrollY;
        state.overview.typeMonth = this.value;
        render();
        window.scrollTo(0, y);
      });
      var ovTypeTip = $('#ovTypeTip');
      $$('.ov-donut-seg').forEach(function (seg) {
        seg.addEventListener('mouseenter', function () {
          if (!ovTypeTip) return;
          ovTypeTip.textContent = seg.getAttribute('data-type') + ' · ' + seg.getAttribute('data-count') + ' 项 · ' + seg.getAttribute('data-pct') + '%';
          ovTypeTip.hidden = false;
        });
        seg.addEventListener('mouseleave', function () {
          if (ovTypeTip) ovTypeTip.hidden = true;
        });
      });
      var ovWbsMonth = $('#ov-wbs-month');
      if (ovWbsMonth) ovWbsMonth.addEventListener('change', function () {
        var y = window.scrollY;
        state.overview.wbsMonth = this.value;
        render();
        window.scrollTo(0, y);
      });
      $$('[data-calnav]').forEach(function (b) {
        b.addEventListener('click', function () {
          var act = this.getAttribute('data-calnav');
          var mk = state.overview.calMonth || currentMonthKey();
          if (act === 'today') state.overview.calMonth = currentMonthKey();
          else {
            var d = parse(mk + '-01');
            d = new Date(d.getFullYear(), d.getMonth() + (act === 'next' ? 1 : -1), 1);
            state.overview.calMonth = d.getFullYear() + '-' + pad(d.getMonth() + 1);
          }
          var y = window.scrollY;
          render();
          window.scrollTo(0, y);
        });
      });
      $$('.risk-tabs button').forEach(function (b) {
        b.addEventListener('click', function () {
          var dim = this.getAttribute('data-risk-dim');
          $$('.risk-tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
          $$('.risk-group').forEach(function (g) { g.hidden = g.getAttribute('data-risk-dim') !== dim; });
          var group = $('.risk-group[data-risk-dim="' + dim + '"]');
          var cnt = $('#riskCount');
          if (group && cnt) cnt.textContent = (group.getAttribute('data-count') || '0') + ' 项';
        });
      });
      var chart = $('.ovm-chart'), tip = chart && chart.querySelector('.ovm-tip');
      if (chart && tip) {
        $$('[data-ovm]', chart).forEach(function (el) {
          var show = function (ev) {
            tip.textContent = el.getAttribute('data-ovm');
            tip.hidden = false;
            var r = chart.getBoundingClientRect();
            var x = ev.clientX - r.left + 10, y = ev.clientY - r.top - 28;
            if (x > r.width - 370) x = Math.max(0, r.width - 370);
            if (y < 0) y = 0;
            tip.style.left = x + 'px';
            tip.style.top = y + 'px';
          };
          el.addEventListener('mouseenter', show);
          el.addEventListener('mousemove', show);
          el.addEventListener('mouseleave', function () { tip.hidden = true; });
        });
      }
    }
    if (id === 'map') {
      var mq = $('#map-q');
      bindTextSearch(mq, state.map, 'q', 'map-q');
      var mt = $('#map-type'); if (mt) mt.addEventListener('change', function () { state.map.type = this.value; render(); });
      var ms = $('#map-status'); if (ms) ms.addEventListener('change', function () { state.map.status = this.value; render(); });
      var mp = $('#map-pri'); if (mp) mp.addEventListener('change', function () { state.map.pri = this.value; render(); });
      var md = $('#map-done'); if (md) md.addEventListener('change', function () { state.map.done = this.value; render(); });
      $$('.map-chip').forEach(function (chip) {
        chip.addEventListener('pointerdown', function (ev) {
          if (chip.hasAttribute('data-delay-clone')) return;
          if (ev.target.closest && ev.target.closest('.map-chip-del')) return;
          if (ev.button != null && ev.button !== 0) return;
          mapDrag = { id: chip.getAttribute('data-id'), type: chip.getAttribute('data-maptype'), x: ev.clientX, y: ev.clientY, moved: false, chip: chip };
          try { chip.setPointerCapture(ev.pointerId); } catch (e) {}
        });
      });
    }
    if (id === 'pool') {
      var q = $('#pool-q');
      bindTextSearch(q, state.pool, 'q', 'pool-q');
      var t = $('#pool-type'); if (t) t.addEventListener('change', function () { state.pool.type = this.value; render(); });
      var s = $('#pool-status'); if (s) s.addEventListener('change', function () { state.pool.status = this.value; render(); });
      var dn = $('#pool-done'); if (dn) dn.addEventListener('change', function () { state.pool.done = this.value; render(); });
      var p = $('#pool-pri'); if (p) p.addEventListener('change', function () { state.pool.priority = this.value; render(); });
      var pk = $('#pool-key'); if (pk) pk.addEventListener('change', function () { state.pool.key = this.value; render(); });
      $$('[data-poolsort]').forEach(function (b) {
        b.addEventListener('click', function () { state.pool.sort = this.getAttribute('data-poolsort'); state.pool.col = ''; render(); });
      });
    }
    if (id === 'key') {
      var kq = $('#key-q');
      bindTextSearch(kq, state.key, 'q', 'key-q');
      var kt = $('#key-type'); if (kt) kt.addEventListener('change', function () { state.key.type = this.value; render(); });
      var ks = $('#key-status'); if (ks) ks.addEventListener('change', function () { state.key.only = this.value; render(); });
      var kp = $('#key-pri'); if (kp) kp.addEventListener('change', function () { state.key.pri = this.value; render(); });
      var kd = $('#key-done'); if (kd) kd.addEventListener('change', function () { state.key.done = this.value; render(); });
      var km = $('#key-month'); if (km) km.addEventListener('change', function () { state.key.month = this.value; render(); });
      $$('[data-keysort]').forEach(function (b) {
        b.addEventListener('click', function () { state.key.sort = this.getAttribute('data-keysort'); render(); });
      });
    }
    if (id === 'outsource') {
      var oq = $('#out-q');
      bindTextSearch(oq, state.out, 'q', 'out-q');
      var ot = $('#out-type'); if (ot) ot.addEventListener('change', function () { state.out.type = this.value; render(); });
      var outDragId = null, outDragAt = 0;
      $$('.out-ball').forEach(function (b) {
        b.addEventListener('dragstart', function (ev) {
          outDragId = this.getAttribute('data-outid');
          outDragAt = Date.now();
          this.classList.add('dragging');
          try { ev.dataTransfer.setData('text/plain', outDragId); ev.dataTransfer.effectAllowed = 'move'; } catch (e) {}
        });
        b.addEventListener('dragend', function () {
          this.classList.remove('dragging');
          outDragAt = Date.now();
        });
        b.addEventListener('click', function (ev) {
          if (Date.now() - outDragAt < 350) { ev.preventDefault(); ev.stopPropagation(); }
        });
      });
      $$('.out-container').forEach(function (zone) {
        zone.addEventListener('dragover', function (ev) {
          if (!outDragId) return;
          ev.preventDefault();
          try { ev.dataTransfer.dropEffect = 'move'; } catch (e) {}
          zone.classList.add('drop-hover');
        });
        zone.addEventListener('dragleave', function () { zone.classList.remove('drop-hover'); });
        zone.addEventListener('drop', function (ev) {
          ev.preventDefault();
          zone.classList.remove('drop-hover');
          var id = outDragId || (ev.dataTransfer && ev.dataTransfer.getData('text/plain'));
          var prog = zone.getAttribute('data-outstage');
          var o = D.outsourcing.filter(function (x) { return x.id === id; })[0];
          if (!o || !prog) return;
          var targetBall = ev.target.closest ? ev.target.closest('.out-ball') : null;
          if (targetBall && targetBall.getAttribute('data-outid') === id) return;
          var domBalls = $$('.out-ball', zone).filter(function (b) { return b.getAttribute('data-outid') !== id; });
          if (!targetBall && domBalls.length) {
            var best = null, bestD = Infinity;
            domBalls.forEach(function (b) {
              var br = b.getBoundingClientRect();
              var dx = ev.clientX - (br.left + br.width / 2), dy = ev.clientY - (br.top + br.height / 2);
              var d = dx * dx + dy * dy;
              if (d < bestD) { bestD = d; best = b; }
            });
            targetBall = best;
          }
          var insertAt = domBalls.length;
          if (targetBall && zone.contains(targetBall)) {
            var ti = domBalls.indexOf(targetBall);
            var tr = targetBall.getBoundingClientRect();
            var after = ev.clientY > tr.top + tr.height / 2 || (ev.clientY >= tr.top && ev.clientY <= tr.bottom && ev.clientX > tr.left + tr.width / 2);
            insertAt = (ti < 0 ? domBalls.length : ti) + (after ? 1 : 0);
          }
          var newOrder = domBalls.map(function (b) { return b.getAttribute('data-outid'); });
          newOrder.splice(insertAt, 0, id);
          APP.outOrder = APP.outOrder || {};
          Object.keys(APP.outOrder).forEach(function (k) {
            APP.outOrder[k] = (APP.outOrder[k] || []).filter(function (x) { return x !== id; });
          });
          APP.outOrder[prog] = newOrder;
          if (o.progress === prog) { appSave(); render(); return; }
          o.progress = prog;
          o.adopted = prog === '完成引进';
          if (prog === '完成引进' && !o.actualDate) o.actualDate = iso(new Date());
          if (prog === '完成引进') { o.status = '正常'; o.statusManual = true; }
          if (prog !== '不引进' && (o.status === '取消' || (o.status === '待启动' && prog !== '寻源中'))) { o.status = '正常'; o.statusManual = true; }
          APP.outsourceMoves = APP.outsourceMoves || {};
          APP.outsourceMoves[id] = prog;
          APP.outsourcePatches = APP.outsourcePatches || {};
          APP.outsourcePatches[id] = Object.assign({}, APP.outsourcePatches[id] || {}, { progress: prog, adopted: o.adopted, actualDate: o.actualDate || '', status: o.status, statusManual: !!o.statusManual });
          appSave();
          render();
          toast('已移动到「' + ((OUT_STAGES[outStageIndex(prog)] || {}).label || prog) + '」');
        });
      });
    }
    if (id === 'color') {
      var cq = $('#color-q');
      bindTextSearch(cq, state.color, 'q', 'color-q');
      var cs = $('#color-spu'); if (cs) cs.addEventListener('change', function () { state.color.spu = this.value; render(); });
      var cst = $('#color-status'); if (cst) cst.addEventListener('change', function () { state.color.status = this.value; render(); });
      var cd = $('#color-dept'); if (cd) cd.addEventListener('change', function () { state.color.dept = this.value; render(); });
    }
    if (id === 'wbs') {
      $$('[data-wbsedit]').forEach(function (b) {
        b.addEventListener('click', function (ev) {
          ev.stopPropagation();
          openWbsEditorFromBoard(this.getAttribute('data-wbsedit'));
        });
      });
      $$('[data-wbsproj]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.wbs.proj = this.getAttribute('data-wbsproj');
          state.wbs.closed = {};
          render();
        });
      });
      $$('[data-wbsmode]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.wbs.mode = this.getAttribute('data-wbsmode');
          if (state.wbs.mode === 'month' && !state.wbs.month) state.wbs.month = currentMonthKey();
          render();
        });
      });
      $$('[data-wbsdim]').forEach(function (b) {
        b.addEventListener('click', function () {
          var dim = this.getAttribute('data-wbsdim');
          state.wbs.mode = dim === 'month' ? 'month' : 'list';
          if (state.wbs.mode === 'month' && !state.wbs.month) state.wbs.month = currentMonthKey();
          render();
        });
      });
      $$('[data-wbsmonth]').forEach(function (b) {
        b.addEventListener('click', function () { state.wbs.month = this.getAttribute('data-wbsmonth'); render(); });
      });
      $$('[data-wbsdel]').forEach(function (b) {
        b.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var name = this.getAttribute('data-wbsdel');
          if (!confirm('确定删除“' + name + '”的 WBS 任务清单？')) return;
          var w = findWbsAny(name);
          var target = w ? w.name : name;
          APP.wbsDeleted = APP.wbsDeleted || [];
          if (APP.wbsDeleted.indexOf(target) < 0) APP.wbsDeleted.push(target);
          D.wbs = D.wbs.filter(function (x) { return x.name !== target; });
          delete WBS_BY_NORM[normalize(target)];
          delete APP.wbsOverride[target];
          delete APP.wbsHidden[target];
          appSave();
          if (!D.wbs.some(function (x) { return x.name === state.wbs.proj; })) state.wbs.proj = D.wbs[0] ? D.wbs[0].name : '';
          render();
          toast('已删除 WBS 任务清单');
        });
      });
      $$('[data-wbsonly]').forEach(function (b) {
        b.addEventListener('click', function () { state.wbs.only = this.getAttribute('data-wbsonly'); render(); });
      });
      $$('[data-wbsdone]').forEach(function (b) {
        b.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var key = this.getAttribute('data-wbsdone');
          var nowDone = this.classList.contains('on') ? '未完成' : '已完成';
          var patch = { done: nowDone, actual: nowDone === '已完成' ? TODAY : null };
          setOV('wbs', key, patch);
          syncWbsCompletionForTask(key, true);
          toast(nowDone === '已完成' ? '已标记完成（本地）' : '已恢复为未完成（本地）');
          var y = window.scrollY; render(); window.scrollTo(0, y);
        });
      });
      $$('[data-wbsstatus]').forEach(function (sel) {
        sel.addEventListener('click', function (ev) { ev.stopPropagation(); });
        sel.addEventListener('change', function (ev) {
          ev.stopPropagation();
          var key = this.getAttribute('data-wbsstatus');
          var want = this.value === 'notdo';
          var cur = null;
          D.wbs.forEach(function (w) {
            w.phases.forEach(function (ph) {
              ph.tasks.forEach(function (x) { if (x.taskKey === key) cur = taskEff(x); });
            });
          });
          if (cur && !!cur.notDo !== want) {
            toggleNotDo(key);
            syncWbsCompletionForTask(key, true);
            var y = window.scrollY; render(); window.scrollTo(0, y);
          } else { var y = window.scrollY; render(); window.scrollTo(0, y); }
        });
      });
      $$('[data-wbsactual]').forEach(function (inp) {
        inp.addEventListener('click', function (ev) { ev.stopPropagation(); });
        inp.addEventListener('change', function () {
          var key = this.getAttribute('data-wbsactual');
          var v = this.value.trim();
          if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('请输入 YYYY-MM-DD 格式的日期'); this.value = this.defaultValue; return; }
          setOV('wbs', key, { actual: v || null });
          if (v) setOV('wbs', key, { done: '已完成' });
          if (syncProjectStartFromWbsActual(key, v || null)) appSave();
          syncWbsCompletionForTask(key, true);
          toast(v ? '实际完成日期已更新' : '已清除实际完成日期');
          var y2 = window.scrollY; render(); window.scrollTo(0, y2);
        });
      });
    }
  }

  function bindGlobal() {
    var yearSel = $('#yearFilter');
    if (yearSel) yearSel.addEventListener('change', function () {
      state.year = this.value;
      var y = window.scrollY;
      render();
      window.scrollTo(0, y);
    });
    var yearReset = $('#yearReset');
    if (yearReset) yearReset.addEventListener('click', function () {
      state.year = '';
      var y = window.scrollY;
      render();
      window.scrollTo(0, y);
    });
    document.addEventListener('change', function (ev) {
      var box = ev.target;
      var det = box && box.closest ? box.closest('details[data-msid]') : null;
      if (!det) return;
      var fid = det.getAttribute('data-msid');
      var target = MS_FILTERS[fid];
      if (!target) return;
      var store = state[target[0]];
      if (!store) return;
      var vals = [];
      if (!box.hasAttribute('data-msall')) {
        Array.prototype.forEach.call(det.querySelectorAll('input[data-msval]'), function (cb) {
          if (cb.checked) vals.push(cb.getAttribute('data-msval'));
        });
      }
      store[target[1]] = vals;
      var y = window.scrollY;
      render();
      var next = document.querySelector('details[data-msid="' + fid + '"]');
      if (next) next.open = true;
      window.scrollTo(0, y);
    });
    document.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('.msel')) return;
      $$('details.msel-details[open]').forEach(function (d) { d.removeAttribute('open'); });
    });
    var pmSidebar = $('#sidebar'), pmApp = pmSidebar ? pmSidebar.parentNode : null;
    var pmSidebarCollapsed = !!(pmSidebar && pmSidebar.classList.contains('collapsed'));
    function setSidebarCollapsed(flag) {
      pmSidebarCollapsed = !!flag;
      if (pmSidebar) pmSidebar.classList.toggle('collapsed', pmSidebarCollapsed);
      if (pmApp) pmApp.classList.toggle('sidebar-collapsed', pmSidebarCollapsed);
      var tg = pmSidebar && pmSidebar.querySelector('[data-sidebar-toggle]');
      if (tg) tg.setAttribute('aria-expanded', pmSidebarCollapsed ? 'false' : 'true');
      refreshYearFilter();
    }
    $$('.nav-item').forEach(function (b) {
      var sp = b.querySelector('span');
      if (sp) {
        if (!b.getAttribute('data-label')) b.setAttribute('data-label', sp.textContent);
        if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', sp.textContent);
      }
      b.addEventListener('click', function () {
        location.hash = '#/' + this.getAttribute('data-nav');
      });
    });
    if (pmSidebar) {
      setSidebarCollapsed(pmSidebarCollapsed);
      var pmToggle = pmSidebar.querySelector('[data-sidebar-toggle]');
      if (pmToggle) pmToggle.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        setSidebarCollapsed(!pmSidebarCollapsed);
      });
      pmSidebar.addEventListener('click', function (ev) {
        var t = ev.target;
        if (!t || !t.closest) return;
        if (t.closest('[data-sidebar-toggle]')) return;
        if (t.closest('[data-nav], button, a, input, select, textarea, label, .snapshot, .nav-filter')) return;
        setSidebarCollapsed(!pmSidebarCollapsed);
      });
    }
    document.addEventListener('pointermove', function (ev) {
      if (!mapDrag) return;
      var dx = ev.clientX - mapDrag.x, dy = ev.clientY - mapDrag.y;
      if (!mapDrag.moved && Math.sqrt(dx * dx + dy * dy) < 5) return;
      mapDrag.moved = true;
      mapDrag.chip.classList.add('dragging');
      document.body.style.userSelect = 'none';
      var el = document.elementFromPoint(ev.clientX, ev.clientY);
      var cell = el && el.closest ? el.closest('.map-cell[data-month]') : null;
      $$('.map-cell.drop-hover').forEach(function (c) { c.classList.remove('drop-hover'); });
      if (cell && cell.getAttribute('data-maptype') === mapDrag.type) cell.classList.add('drop-hover');
    });
    document.addEventListener('pointerup', function (ev) {
      if (!mapDrag) return;
      var d = mapDrag; mapDrag = null;
      d.chip.classList.remove('dragging');
      document.body.style.userSelect = '';
      var el = document.elementFromPoint(ev.clientX, ev.clientY);
      var cell = el && el.closest ? el.closest('.map-cell[data-month]') : null;
      $$('.map-cell.drop-hover').forEach(function (c) { c.classList.remove('drop-hover'); });
      if (d.moved) {
        mapSuppressClick = true;
        setTimeout(function () { mapSuppressClick = false; }, 250);
        if (cell && cell.getAttribute('data-maptype') === d.type) moveMapChip(d.id, d.type, cell.getAttribute('data-month'));
      }
    });

    document.addEventListener('click', function (ev) {
      if (mapSuppressClick) { mapSuppressClick = false; ev.stopPropagation(); return; }
      var t = ev.target.closest('[data-act]');
      if (t) {
        var act = t.getAttribute('data-act');
        var id = t.getAttribute('data-id');
        if (act === 'open-pool') { openPool(id); }
        else if (act === 'open-key') { openKey(id); }
        else if (act === 'open-map') { openMap(t.getAttribute('data-type'), t.getAttribute('data-text')); }
        else if (act === 'open-out') { openOut(id); }
        else if (act === 'open-color') { openColor(id); }
        else if (act === 'color-quick') { state.color.quick = t.getAttribute('data-keydone') || ''; render(); }
        else if (act === 'color-ontime') { openColorOnTimeModal(); }
        else if (act === 'color-cycle-top') { openColorCycleTopModal(); }
        else if (act === 'open-product-cycle') { openProductCycleModal(); }
        else if (act === 'open-cycle-dim') { openCycleDimensionModal(t.getAttribute('data-dim')); }
        else if (act === 'out-add') { openOutAdd(); }
        else if (act === 'out-edit') { closeDrawer(); openOutEdit(id); }
        else if (act === 'color-add') { openColorAdd(); }
        else if (act === 'color-edit') { closeDrawer(); openColorEdit(id); }
        else if (act === 'color-del') { deleteColor(id); }
        else if (act === 'delay-clear') { clearDelayRecords(t.getAttribute('data-name')); }
        else if (act === 'delay-clear') {
          var dname = t.getAttribute('data-name');
          if (!confirm('确定删除“' + dname + '”的全部变更记录？')) return;
          delete APP.delayRecords[dname];
          D.pool.forEach(function (p) { if (p.name === dname) p.delayRecords = []; });
          D.keyProjects.forEach(function (k) { if (k.name === dname) k.delayRecords = []; });
          appSave(); closeDrawer(); render(); toast('已删除变更记录');
        }
        else if (act === 'goto-wbs') {
          state.wbs.proj = id; state.wbs.mode = 'list';
          closeDrawer();
          if (location.hash === '#/wbs') render(); else location.hash = '#/wbs';
        } else if (act === 'toggle-phase') {
          var ph = t.getAttribute('data-phase');
          var phaseKey = (state.wbs.proj || '') + '|' + ph;
          var el = t.closest('.phase');
          var curClosed = el ? el.classList.contains('closed') : !!state.wbs.closed[phaseKey];
          state.wbs.closed[phaseKey] = !curClosed;
          if (el) el.classList.toggle('closed', state.wbs.closed[phaseKey]);
        }         else if (act === 'close-drawer') { closeDrawer(); }
        else if (act === 'goto-pool') { location.hash = '#/pool'; }
        else if (act === 'reset-filters') {
          var sc = t.getAttribute('data-scope');
          if (sc === 'cycle') state.overview.cycleTypes = [];
          else if (sc === 'key') state.key = { q: '', type: '', pri: '', only: '', done: '', month: '', sort: 'risk' };
          else if (sc === 'map') state.map = { type: '', q: '', status: '', pri: '', done: '', month: '' };
          else if (sc === 'pool') state.pool = { q: '', type: '', status: '', priority: '', done: '', key: '', sort: 'risk', col: '', dir: 1 };
          else if (sc === 'color') state.color = { q: '', spu: '', status: '', dept: '', month: '', quick: '', col: 'due', dir: -1 };
          render();
        }
        else if (act === 'goto-key') {
          state.key.only = t.getAttribute('data-keyonly') || '';
          state.key.done = t.getAttribute('data-keydone') || '';
          var mv = t.getAttribute('data-keymonth') || '';
          state.key.month = mv === 'current' ? currentMonthKey() : mv;
          if (location.hash === '#/key') render(); else location.hash = '#/key';
        }
        else if (act === 'add-pool') { openPoolAdd(); }
        else if (act === 'import-pool') { openImportPicker(); }
        else if (act === 'edit-pool') { openProjectForm('pool-edit', id); }
        else if (act === 'del-pool') { deletePoolProject(id); }
        else if (act === 'open-recycle') { openRecycle(); }
        else if (act === 'edit-key') { openProjectForm('key-edit', id); }
        else if (act === 'del-key') { deleteKeyProject(id); }
        else if (act === 'save-now') { saveNow(); }
        else if (act === 'export-html') { exportSiteHtml(); }
        else if (act === 'print') { window.print(); }
        $('#searchResults').hidden = true;
        ev.stopPropagation();
        return;
      }
      if (ev.target.closest('[data-nav]')) {
        ev.preventDefault();
        location.hash = '#/' + ev.target.closest('[data-nav]').getAttribute('data-nav');
        return;
      }
      if (!ev.target.closest('#searchWrap')) $('#searchResults').hidden = true;
    });

    $('#drawerMask').addEventListener('click', closeDrawer);
    $('#modalMask').addEventListener('click', function (ev) {
      if (ev.target.id === 'modalMask' || ev.target.closest('[data-modal-close]')) closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeDrawer(); $('#searchResults').hidden = true; }
      if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault(); $('#globalSearch').focus();
      }
    });

    var gs = $('#globalSearch');
    gs.addEventListener('input', function () { doSearch(this.value); });
    gs.addEventListener('focus', function () { if (this.value.trim()) doSearch(this.value); });
    gs.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        var first = $('#searchResults .sr-item');
        if (first) first.click();
      }
    });
  }

  function buildSyncedHtml() {
    var out = JSON.parse(JSON.stringify(D));
    (out.wbs || []).forEach(function (w) {
      (w.phases || []).forEach(function (ph) {
        (ph.tasks || []).forEach(function (t) {
          var e = taskEff(t);
          t.done = e.done; t.actual = e.actual; t.start = e.start; t.end = e.end;
          t.days = e.days; t.notDo = !!e.notDo;
        });
      });
    });
    var doc = document.documentElement.cloneNode(true);
    var view = doc.querySelector('#view'); if (view) view.innerHTML = '';
    var db = doc.querySelector('#drawerBody'); if (db) db.innerHTML = '';
    var mb = doc.querySelector('#modalBody'); if (mb) mb.innerHTML = '';
    var dr = doc.querySelector('#drawer'); if (dr) dr.hidden = true;
    var dm = doc.querySelector('#drawerMask'); if (dm) dm.hidden = true;
    var mm = doc.querySelector('#modalMask'); if (mm) mm.hidden = true;
    var md = doc.querySelector('.modal'); if (md) md.classList.remove('wide');
    var toastEl = doc.querySelector('#toast'); if (toastEl) toastEl.hidden = true;
    var imp = doc.querySelector('#importFileInput'); if (imp && imp.parentNode) imp.parentNode.removeChild(imp);
    var html = '<!DOCTYPE html>\n' + doc.outerHTML;
    var json = JSON.stringify(out).replace(/<\/script/gi, '<\\/script');
    var start = html.indexOf('window.PM_DATA');
    var end = html.indexOf('</script>', start);
    if (start >= 0 && end >= 0) html = html.slice(0, start) + 'window.PM_DATA = ' + json + ';\n' + html.slice(end);
    return html;
  }

  function escapeInlineScript(s) {
    return String(s || '').replace(/<\/script/gi, '<\\/script');
  }

  function fetchTextSafe(url) {
    if (!url || typeof fetch !== 'function') return Promise.resolve(null);
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      return r && r.ok ? r.text() : null;
    }).catch(function () { return null; });
  }

  function buildExportData() {
    syncYearData();
    var src = (typeof D_ALL !== 'undefined' && D_ALL) ? D_ALL : D;
    var out = {
      meta: cloneObj(D.meta),
      map: cloneObj(D.map),
      pool: cloneObj(src.pool || D.pool),
      keyProjects: cloneObj(src.keyProjects || D.keyProjects),
      outsourcing: cloneObj(src.outsourcing || D.outsourcing),
      colors: cloneObj(src.colors || D.colors),
      wbs: cloneObj(src.wbs || D.wbs)
    };
    out.meta = out.meta || {};
    out.meta.months = cloneObj((D_ALL && D_ALL.months) || D.meta.months || []);
    (out.wbs || []).forEach(function (w) {
      (w.phases || []).forEach(function (ph) {
        (ph.tasks || []).forEach(function (t) {
          var e = taskEff(t);
          t.done = e.done; t.actual = e.actual;
          t.start = e.start; t.end = e.end; t.days = e.days; t.notDo = !!e.notDo;
          if (e.status != null) t.status = e.status;
        });
      });
    });
    return out;
  }

  function buildExportDocHtml() {
    var doc = document.documentElement.cloneNode(true);
    var view = doc.querySelector('#view'); if (view) view.innerHTML = '';
    var db = doc.querySelector('#drawerBody'); if (db) db.innerHTML = '';
    var mb = doc.querySelector('#modalBody'); if (mb) mb.innerHTML = '';
    var dr = doc.querySelector('#drawer'); if (dr) dr.hidden = true;
    var dm = doc.querySelector('#drawerMask'); if (dm) dm.hidden = true;
    var mm = doc.querySelector('#modalMask'); if (mm) mm.hidden = true;
    var md = doc.querySelector('.modal'); if (md) { md.classList.remove('wide'); md.style.width = ''; }
    var toastEl = doc.querySelector('#toast'); if (toastEl) toastEl.hidden = true;
    var sr = doc.querySelector('#searchResults'); if (sr) { sr.innerHTML = ''; sr.hidden = true; }
    var gs = doc.querySelector('#globalSearch'); if (gs) gs.value = '';
    var imp = doc.querySelector('#importFileInput'); if (imp && imp.parentNode) imp.parentNode.removeChild(imp);
    Array.prototype.slice.call(doc.querySelectorAll('.modal-mask:not(#modalMask), .delay-mask, #wbsEditorMask, #delayMask')).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    return '<!DOCTYPE html>\n' + doc.outerHTML;
  }

  function exportSiteHtml() {
    var appEl = document.querySelector('script[src*="assets/app.js"]');
    var cssEl = document.querySelector('link[href*="assets/styles.css"]');
    var appUrl = appEl ? (appEl.getAttribute('src') || 'assets/app.js') : 'assets/app.js';
    var cssUrl = cssEl ? (cssEl.getAttribute('href') || 'assets/styles.css') : 'assets/styles.css';
    var now = Date.now();
    Promise.all([
      fetchTextSafe(cssUrl),
      fetchTextSafe(appUrl),
      fetchTextSafe('assets/xlsx.full.min.js')
    ]).then(function (res) {
      var cssText = res[0], appText = res[1], xlsxText = res[2];
      var html = buildExportDocHtml();
      html = html.replace(/<script[^>]*>\s*window\.PM_ONLINE_MODE\s*=\s*true;?\s*<\/script>\s*/gi, '');
      html = html.replace(/\s*<script[^>]+src=["'][^"']*(?:local_overrides\.js|data\/data\.js|assets\/app\.js|assets\/xlsx\.full\.min\.js)[^"']*["'][^>]*>\s*<\/script>/gi, '');
      if (cssText) {
        html = html.replace(/<link[^>]+href=["'][^"']*assets\/styles\.css[^"']*["'][^>]*>/i, '<style>\n' + String(cssText).replace(/<\/style/gi, '<\\/style') + '\n</style>');
      }
      var dataJson = escapeInlineScript(JSON.stringify(buildExportData()));
      var appMini = {
        delayRecords: cloneObj(APP.delayRecords || {}),
        recycle: cloneObj(APP.recycle || []),
        wbsAutoDone: cloneObj(APP.wbsAutoDone || {})
      };
      var appJson = escapeInlineScript(JSON.stringify(appMini));
      var bundle = '<script>window.PM_DATA = ' + dataJson + ';</script>\n';
      bundle += '<script>(function(){var a=' + appJson + ';var o={};var t=' + now + ';window.PM_LOCAL_FILE={app:a,ov:o,ts:t};try{localStorage.setItem("pm_app_v1",JSON.stringify(a));localStorage.setItem("pm_overrides_v1","{}");localStorage.setItem("pm_last_save",String(t));}catch(e){}})();</script>\n';
      if (xlsxText) bundle += '<script>' + escapeInlineScript(xlsxText) + '</script>\n';
      bundle += appText ? '<script>' + escapeInlineScript(appText) + '</script>\n' : '<script src="' + appUrl + '"></script>\n';
      html = html.replace(/<\/body>/i, function () { return bundle + '</body>'; });
      var d = new Date();
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      var fname = '产品项目管理-最新数据-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.html';
      var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(a.href);
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 1000);
      toast('已导出最新数据网站（HTML）');
    }).catch(function () { toast('导出失败，请重试'); });
  }

  var autoSyncCapable = Array.prototype.slice.call(document.scripts).some(function (s) { return !s.src && s.textContent.indexOf('window.PM_DATA') >= 0; });
  var fileDirHandle = null, fileDirAsked = false, fileWriteTimer = null;
  function saveDirHandle(h) {
    idbOpen().then(function (db) { db.transaction('kv', 'readwrite').objectStore('kv').put(h, 'dir'); }).catch(function () {});
  }
  function loadDirHandle() {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve) {
        var rq = db.transaction('kv', 'readonly').objectStore('kv').get('dir');
        rq.onsuccess = function () { resolve(rq.result || null); };
        rq.onerror = function () { resolve(null); };
      });
    });
  }
  function writeLocalOverrides() {
    if (!fileDirHandle) return;
    var payload = { app: APP, ov: OV, ts: lastSaveTs };
    var js = 'window.PM_LOCAL_FILE = ' + JSON.stringify(payload).replace(/<\/script/gi, '<\\/script') + ';\n';
    fileDirHandle.getDirectoryHandle('data', { create: true }).then(function (d) {
      return d.getFileHandle('local_overrides.js', { create: true });
    }).then(function (fh) {
      return fh.createWritable();
    }).then(function (w) {
      return w.write(js).then(function () { return w.close(); });
    }).catch(function () {});
  }
  function scheduleFileSave() {
    if (location.protocol !== 'file:') return;
    if (fileWriteTimer) clearTimeout(fileWriteTimer);
    fileWriteTimer = setTimeout(function () { fileWriteTimer = null; if (fileDirHandle) writeLocalOverrides(); }, 300);
  }
  function askFileDirHandle() {
    if (location.protocol !== 'file:' || !window.showDirectoryPicker) return;
    fileDirAsked = true;
    try {
      window.showDirectoryPicker({ mode: 'readwrite' }).then(function (h) {
        fileDirHandle = h;
        saveDirHandle(h);
        toast('已开启自动保存，修改会写入网站目录');
        writeLocalOverrides();
      }).catch(function (err) {
        if (!err || err.name !== 'AbortError') fileDirAsked = false;
      });
    } catch (e) { fileDirAsked = false; }
  }
  function initFileSync() {
    if (location.protocol !== 'file:' || !window.showDirectoryPicker) return;
    loadDirHandle().then(function (h) {
      if (!h) return;
      fileDirHandle = h;
      h.queryPermission({ mode: 'readwrite' }).then(function (p) {
        if (p === 'granted') { writeLocalOverrides(); return; }
        document.addEventListener('pointerdown', function once() {
          h.requestPermission({ mode: 'readwrite' }).then(function (pp) {
            if (pp === 'granted') { fileDirHandle = h; writeLocalOverrides(); }
          });
        }, { once: true });
      }).catch(function () {});
    }).catch(function () {});
  }

  var autoSyncHandle = null, autoSyncAsked = false, autoSyncTimer = null, autoSyncBusy = false, autoSyncPending = false;
  function idbOpen() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('pm_autosync', 1);
      req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function saveHandleToIdb(h) {
    idbOpen().then(function (db) {
      var tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(h, 'handle');
    }).catch(function () {});
  }
  function loadHandleFromIdb() {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction('kv', 'readonly');
        var rq = tx.objectStore('kv').get('handle');
        rq.onsuccess = function () { resolve(rq.result || null); };
        rq.onerror = function () { resolve(null); };
      });
    });
  }
  function autoWrite() {
    if (!autoSyncHandle) return;
    if (autoSyncBusy) { autoSyncPending = true; return; }
    autoSyncBusy = true;
    var h = autoSyncHandle;
    h.queryPermission({ mode: 'readwrite' }).then(function (p) {
      if (p === 'granted') return p;
      return h.requestPermission({ mode: 'readwrite' });
    }).then(function (p) {
      if (p !== 'granted') { autoSyncBusy = false; return null; }
      return h.createWritable().then(function (w) {
        return w.write(buildSyncedHtml()).then(function () { return w.close(); });
      });
    }).then(function () {
      autoSyncBusy = false;
      if (autoSyncPending) { autoSyncPending = false; setTimeout(autoWrite, 200); }
    }).catch(function () { autoSyncBusy = false; });
  }
  function scheduleAutoSync() {
    if (autoSyncTimer) clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(function () { autoSyncTimer = null; autoWrite(); }, 500);
    if (!autoSyncHandle && !autoSyncAsked) askAutoSyncHandle();
  }
  function askAutoSyncHandle() {
    if (!autoSyncCapable || !window.showSaveFilePicker) return;
    autoSyncAsked = true;
    try {
      window.showSaveFilePicker({ suggestedName: '产品项目管理-同步版.html', types: [{ description: 'HTML', accept: { 'text/html': ['.html'] } }] }).then(function (h) {
        autoSyncHandle = h;
        saveHandleToIdb(h);
        toast('已开启自动同步，后续修改会自动写入该文件');
        autoWrite();
      }).catch(function (err) {
        if (!err || err.name !== 'AbortError') autoSyncAsked = false;
      });
    } catch (e) { autoSyncAsked = false; }
  }
  function initAutoSync() {
    if (!autoSyncCapable) return;
    window.addEventListener('pagehide', function () { if (autoSyncHandle) autoWrite(); });
    window.addEventListener('beforeunload', function () { if (autoSyncHandle) autoWrite(); });
    loadHandleFromIdb().then(function (h) {
      if (!h) {
        document.addEventListener('click', function once(ev) {
          if (autoSyncHandle || autoSyncAsked) return;
          var t = ev.target && ev.target.closest ? ev.target.closest('[data-act="add-pool"],[data-act="edit-pool"],[data-act="edit-key"],[data-act="del-pool"],[data-act="del-key"],[data-wbsdone],[data-wbsactual],[data-wbsstatus],[data-pooledit],[data-imp-save],#projForm button[type="submit"]') : null;
          if (t) askAutoSyncHandle();
        }, true);
        return;
      }
      autoSyncHandle = h;
      h.queryPermission({ mode: 'readwrite' }).then(function (p) {
        if (p !== 'granted') {
          document.addEventListener('pointerdown', function once() {
            h.requestPermission({ mode: 'readwrite' }).then(function (pp) { if (pp !== 'granted') autoSyncHandle = null; });
          }, { once: true });
        }
      }).catch(function () {});
    }).catch(function () {});
  }

  
  function updateNav() {
    refreshYearFilter();
    var all = D_ALL || D;
    var keyOpen = all.keyProjects.filter(function (k) { return k.done !== '已完成' && k.status !== '取消'; }).length;
    var poolOpen = all.pool.filter(function (p) { return p.done !== '已完成'; }).length;
    var wbsOpen = all.wbs.filter(function (w) {
      var st = wbsStats(w);
      var wm = all.keyProjects.filter(function (k) { return k.name === w.name; })[0] || all.pool.filter(function (p) { return p.name === w.name; })[0];
      var done = wm ? wm.done === '已完成' : (st.total > 0 && st.done === st.total);
      return !done;
    }).length;
    var outTesting = all.outsourcing.filter(function (o) { var idx = outStageIndex(o.progress); return idx === 1 || idx === 2; }).length;
    var colorOpen = all.colors.filter(function (c) { return c.done !== '已完成'; }).length;
    $('#navCountPool').textContent = poolOpen;
    $('#navCountMap').textContent = keyOpen;
    $('#navCountKey').textContent = keyOpen;
    var wbsCountEl = $('#navCountWbs'); if (wbsCountEl) wbsCountEl.textContent = wbsOpen;
    $('#navCountOut').textContent = outTesting;
    $('#navCountColor').textContent = colorOpen;
    $('#navCountOverview').textContent = '';
    $('#snapshotDate').textContent = fmt(D.meta.snapshot);
    $('#snapshotSource').textContent = D.meta.source;
    $('#footSource').textContent = D.meta.source;
    $('#todayText').textContent = fmt(TODAY);
  }

  /* ---------------- 启动 ---------------- */
  updateOvBadge();
  updateNav();
  bindGlobal();
  bootstrapOnline();
  initOnlineSync();
  if (onlineEnabled && !onlineReadOnly && localTs > Number((onlinePayload && onlinePayload.ts) || 0) && (localStorage.getItem(APP_KEY) || localStorage.getItem(OV_KEY))) scheduleOnlineSave();
  if (serverEnabled && serverPayload) { touchSave(); scheduleServerSave(); }

  window.addEventListener('pagehide', function () {
    if (!serverEnabled) return;
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(SERVER_API, new Blob([JSON.stringify({ app: APP, ov: OV, ts: lastSaveTs })], { type: 'application/json' }));
      }
    } catch (e) {}
  });
  if (!location.hash) location.hash = '#/overview';
  initHistoryUndo();
  restoreHistoryEntry();
  window.addEventListener('hashchange', render);
  render();
  showUndoToast();
  setInterval(function () { if (refreshToday()) render(); }, 60000);
})();


