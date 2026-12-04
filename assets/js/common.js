(function (global) {
  'use strict';

  /* ================= BASE PATH & ENVIRONMENT DETECTION ================= */
  const APP_BASE_PATH = (function detectBasePath() {
    try {
      const cs = document.currentScript;
      if (cs && cs.src) {
        const p = new URL(cs.src, window.location.href).pathname;
        const m = p.match(/^(.*)\/assets\/js\/common\.js(?:$|\?)/i);
        if (m) return m[1] === '/' ? '' : m[1].replace(/\/+$/, '');
      }
    } catch (_e) { /* ignore */ }
    try {
      const p = window.location.pathname || '/';
      const sub = p.match(/^(.*?)\/(?:abs|ach|adm)\/[^/]*$/i);
      if (sub) return sub[1] === '/' ? '' : sub[1].replace(/\/+$/, '');
      const rootFile = p.match(/^(.*?)\/(?:index\.html|line\.html)?$/i);
      if (rootFile && rootFile[1] && rootFile[1] !== '/') return rootFile[1].replace(/\/+$/, '');
    } catch (_e) { /* ignore */ }
    return '';
  })();

  function appUrl(relPath) {
    const clean = String(relPath || '').replace(/^\/+/, '');
    if (!clean) return APP_BASE_PATH ? `${APP_BASE_PATH}/` : '/';
    return APP_BASE_PATH ? `${APP_BASE_PATH}/${clean}` : `/${clean}`;
  }

  function isStaticHosting() {
    try {
      const proto = String(window.location.protocol || '').toLowerCase();
      const host = String(window.location.hostname || '').toLowerCase();
      if (proto === 'file:' || proto === 'blob:') return true;
      if (/(\.github\.io|\.netlify\.app|\.vercel\.app|\.pages\.dev|\.gitlab\.io|\.bitbucket\.io)$/i.test(host)) {
        return true;
      }
    } catch (_e) { /* ignore */ }
    return false;
  }

  let _apiBackendAvailable = !isStaticHosting();

  function hasApiBackend() {
    return _apiBackendAvailable && !isStaticHosting();
  }

  function isEmbeddedChild() {
    try {
      return new URLSearchParams(window.location.search || '').get('embedded') === '1';
    } catch (_e) {
      return false;
    }
  }

  function isSameOriginParent() {
    try {
      return Boolean(window.parent && window.parent !== window && typeof window.parent.location.href === 'string');
    } catch (_e) {
      return false;
    }
  }

  /* ================= SESSION + SAME-DAY STORAGE (LOGIN-LIKE CACHE) ================= */
  const _memStorage = new Map();
  let _sessionStorageRef = null;
  let _sessionStorageChecked = false;
  const SESSION_DAY_KEY = '__mon_session_day__';
  const LEGACY_LS_CLEANED_FLAG = '__mon_ls_purged_v1__';

  function getTodaySessionStamp() {
    try {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    } catch (_e) {
      return '';
    }
  }

  function isMonitoringStorageKey(k) {
    return /^(?:master_mp_pool_global|line_mp_|attendance_|achievements_|target_proses_|gsheet_active_month_|mp_|cc_sel_|resume_|__mon_)/.test(String(k || ''));
  }

  function purgeLegacyLocalStorageOnce() {
    try {
      const ls = window.localStorage;
      if (!ls || typeof ls.length !== 'number') return;
      const ss = _sessionStorageRef;
      if (ss && ss.getItem(LEGACY_LS_CLEANED_FLAG) === '1') return;
      const toRemove = [];
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k && isMonitoringStorageKey(k)) toRemove.push(k);
      }
      toRemove.forEach(k => {
        try { ls.removeItem(k); } catch (_e) { /* ignore */ }
      });
      if (ss) {
        try { ss.setItem(LEGACY_LS_CLEANED_FLAG, '1'); } catch (_e) { /* ignore */ }
      }
    } catch (_e) { /* ignore partitioned/blocked localStorage */ }
  }

  function ensureSameDaySessionValid(ss) {
    const todayStamp = getTodaySessionStamp();
    if (!todayStamp) return;
    try {
      const prevDay = ss ? ss.getItem(SESSION_DAY_KEY) : _memStorage.get(SESSION_DAY_KEY);
      if (prevDay && prevDay !== todayStamp) {
        _memStorage.clear();
        if (ss) {
          const toRemove = [];
          for (let i = 0; i < ss.length; i++) {
            const k = ss.key(i);
            if (k && isMonitoringStorageKey(k)) toRemove.push(k);
          }
          toRemove.forEach(k => {
            try { ss.removeItem(k); } catch (_e) { /* ignore */ }
          });
        }
      }
      if (ss) ss.setItem(SESSION_DAY_KEY, todayStamp);
      _memStorage.set(SESSION_DAY_KEY, todayStamp);
    } catch (_e) { /* ignore */ }
  }

  function getSafeSessionStorage() {
    if (_sessionStorageChecked) {
      ensureSameDaySessionValid(_sessionStorageRef);
      return _sessionStorageRef;
    }
    _sessionStorageChecked = true;
    try {
      const ss = window.sessionStorage;
      if (ss && typeof ss.getItem === 'function' && typeof ss.setItem === 'function') {
        const probe = '__mon_ss_probe__';
        ss.setItem(probe, '1');
        ss.removeItem(probe);
        _sessionStorageRef = ss;
      }
    } catch (_e) {
      _sessionStorageRef = null;
    }
    ensureSameDaySessionValid(_sessionStorageRef);
    purgeLegacyLocalStorageOnce();
    return _sessionStorageRef;
  }

  function safeGetItem(key) {
    const k = String(key);
    try {
      const ss = getSafeSessionStorage();
      if (ss) {
        const v = ss.getItem(k);
        if (v !== null) {
          _memStorage.set(k, v);
          return v;
        }
      }
    } catch (_e) { /* ignore */ }
    return _memStorage.has(k) ? _memStorage.get(k) : null;
  }

  function safeSetItem(key, val) {
    const k = String(key);
    const s = String(val);
    _memStorage.set(k, s);
    try {
      const ss = getSafeSessionStorage();
      if (ss) ss.setItem(k, s);
    } catch (_e) { /* ignore */ }
  }

  function safeRemoveItem(key) {
    const k = String(key);
    _memStorage.delete(k);
    try {
      const ss = getSafeSessionStorage();
      if (ss) ss.removeItem(k);
    } catch (_e) { /* ignore */ }
  }

  function safeListKeys() {
    const keys = new Set(_memStorage.keys());
    try {
      const ss = getSafeSessionStorage();
      if (ss) {
        for (let i = 0; i < ss.length; i++) {
          const k = ss.key(i);
          if (k) keys.add(k);
        }
      }
    } catch (_e) { /* ignore */ }
    return Array.from(keys);
  }

  function safeAddStorageListener(handler) {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function' || typeof handler !== 'function') return;
    try {
      window.addEventListener('storage', (e) => {
        try {
          if (e && e.storageArea === window.sessionStorage && e.key && typeof e.newValue === 'string') {
            _memStorage.set(e.key, e.newValue);
            handler(e);
          }
        } catch (_err) { /* ignore */ }
      });
    } catch (_e) { /* ignore */ }
  }

  function fnv1aHash(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }


  const MONTH_LABELS = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  const MONTH_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
  ];

  const TENURE_BUCKETS = [
    { key: 'lt1m', label: '< 1 Bulan', defaultPct: 70 },
    { key: '1_3m', label: '1 - 3 Bulan', defaultPct: 80 },
    { key: '4_6m', label: '4 - 6 Bulan', defaultPct: 90 },
    { key: '6_12m', label: '6 - 12 Bulan', defaultPct: 95 },
    { key: 'gt1y', label: '> 1 Tahun', defaultPct: 100 }
  ];

  const ICONS = {
    search: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    calendar: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>',
    close: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    chevronLeft: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
    chevronRight: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    today: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>',
    excel: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><path d="m8 13 4 4"/><path d="m12 13-4 4"/></svg>',
    users: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    edit: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>',
    home: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
    refresh: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>',
    trash: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
    save: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>'
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toISODate(date) {
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function formatDisplayDate(isoOrDate) {
    if (!isoOrDate) return '-';
    const d = parseFlexibleDate(isoOrDate);
    if (!d) return String(isoOrDate);
    return `${pad2(d.getDate())} ${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
  }

  const MONTH_NAME_MAP = {
    jan: 0, januari: 0, january: 0,
    feb: 1, februari: 1, february: 1,
    mar: 2, maret: 2, march: 2,
    apr: 3, april: 3,
    may: 4, mei: 4,
    jun: 5, juni: 5, june: 5,
    jul: 6, juli: 6, july: 6,
    aug: 7, agu: 7, agt: 7, agustus: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, okt: 9, oktober: 9, october: 9,
    nov: 10, nop: 10, november: 10,
    dec: 11, des: 11, desember: 11, december: 11
  };

  function parseFlexibleDate(val) {
    if (!val) return null;
    if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
    const s = String(val).trim();
    if (!s) return null;

    // YYYY-MM-DD
    const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    }
    // DD/Mon/YYYY or DD-Mon-YYYY or DD Mon YYYY (e.g. "1/Jan/2026", "10/Mar/2022")
    const dMonYMatch = s.match(/^(\d{1,2})[\/\-\s]([A-Za-z]+)[\/\-\s](\d{2,4})$/);
    if (dMonYMatch) {
      const mIdx = MONTH_NAME_MAP[dMonYMatch[2].toLowerCase()];
      if (mIdx !== undefined) {
        let yr = Number(dMonYMatch[3]);
        if (yr < 100) yr += yr >= 70 ? 1900 : 2000;
        return new Date(yr, mIdx, Number(dMonYMatch[1]));
      }
    }
    // DD/MM/YYYY or DD-MM-YYYY
    const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (dmyMatch) {
      return new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
    }
    const parsed = new Date(s);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  function isLineMatch(itemLine, targetLine) {
    const a = (itemLine || '').toUpperCase().replace(/^LINE\s+/, '').trim();
    const b = (targetLine || '').toUpperCase().replace(/^LINE\s+/, '').trim();
    if (!a || !b) return false;
    if ((b === 'JOINT' || b === 'JOINTING') && (a === 'JOINT' || a === 'JOINTING')) return true;
    return a === b || a.includes(b) || b.includes(a);
  }

  function normalizeName(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function normalizeNikKey(nik) {
    const s = String(nik ?? '').trim();
    if (!s) return '';
    return s.replace(/^0+/, '') || '0';
  }

  function extractJoinDate(raw) {
    if (!raw || typeof raw !== 'object') return '';
    const candidates = [
      raw.joinDate, raw.join_date, raw.JoinDate, raw['Join Date'],
      raw['JOIN DATE'], raw.tglMasuk, raw.tanggalMasuk, raw.tgl_masuk,
      raw['Tanggal Masuk'], raw['Tgl Masuk'], raw.hireDate, raw.startDate
    ];
    for (const c of candidates) {
      if (c) {
        const d = parseFlexibleDate(c);
        if (d) return toISODate(d);
      }
    }
    return '';
  }

  function normalizeMpRecord(raw) {
    const nik = String(raw.nik || raw.NIK || '').trim();
    const name = String(raw.name || raw.nama || raw.NAMA || '').trim();
    const line = String(raw.line || raw.LINE || '').trim();
    const section = String(raw.section || raw.SECTION || raw.bagian || raw.prosesSection || '-').trim() || '-';
    let shift = String(raw.shift || raw.SHIFT || '').trim();
    if (!shift && raw.rawShift) {
      const rs = String(raw.rawShift).trim().toUpperCase();
      shift = (rs === 'A' || rs === 'B') ? `Shift ${rs}` : 'Non-shift';
    }
    if (!shift) shift = 'Shift A';
    const prosesRaw = raw.proses || raw.PROSES || raw.kategori || raw.KATEGORI || 'DIRECT';
    const proses = String(prosesRaw).trim().toUpperCase() || 'DIRECT';
    const joinDate = extractJoinDate(raw);
    const oldNik = String(raw.oldNik || raw.previousNik || raw.nikLama || raw['NIK Lama'] || '').trim();
    const nikChangeDate = extractDateField(raw, ['nikChangeDate', 'tglUbahNik', 'tanggalPerubahanNik', 'contractRenewDate', 'tglPerubahan']);
    return {
      ...raw,
      nik,
      name,
      line,
      section,
      shift,
      proses,
      kategori: proses,
      joinDate,
      oldNik,
      nikChangeDate
    };
  }

  function extractDateField(obj, keys) {
    for (const k of keys) {
      if (obj[k]) {
        const d = parseFlexibleDate(obj[k]);
        if (d) return toISODate(d);
      }
    }
    return '';
  }

  /* ================= TENURE / MASA KERJA ================= */
  function calculateTenure(joinDateStr, refDate) {
    const start = parseFlexibleDate(joinDateStr);
    if (!start) {
      return {
        valid: false,
        years: 0,
        months: 0,
        days: 0,
        totalMonths: 12,
        formatted: 'Belum ada Join Date',
        bucketKey: 'gt1y',
        bucketLabel: '> 1 Tahun (Default)'
      };
    }

    const now = refDate ? parseFlexibleDate(refDate) : new Date();
    const end = now || new Date();
    if (end < start) {
      return {
        valid: true,
        years: 0,
        months: 0,
        days: 0,
        totalMonths: 0,
        formatted: '0 Hari',
        bucketKey: 'lt1m',
        bucketLabel: '< 1 Bulan'
      };
    }

    let years = end.getFullYear() - start.getFullYear();
    let months = end.getMonth() - start.getMonth();
    let days = end.getDate() - start.getDate();

    if (days < 0) {
      const prevMonthDays = new Date(end.getFullYear(), end.getMonth(), 0).getDate();
      days += prevMonthDays;
      months--;
    }
    if (months < 0) {
      months += 12;
      years--;
    }

    const totalMonths = years * 12 + months + (days / 30);
    let bucketKey = 'gt1y';
    if (totalMonths < 1) bucketKey = 'lt1m';
    else if (totalMonths < 4) bucketKey = '1_3m';
    else if (totalMonths < 6) bucketKey = '4_6m';
    else if (totalMonths < 12) bucketKey = '6_12m';
    else bucketKey = 'gt1y';

    const bucketObj = TENURE_BUCKETS.find(b => b.key === bucketKey);
    const parts = [];
    if (years > 0) parts.push(`${years} Thn`);
    if (months > 0) parts.push(`${months} Bln`);
    if (days > 0 || parts.length === 0) parts.push(`${days} Hr`);

    return {
      valid: true,
      years,
      months,
      days,
      totalMonths,
      formatted: parts.join(' '),
      bucketKey,
      bucketLabel: bucketObj ? bucketObj.label : '> 1 Tahun'
    };
  }

  /* ================= NIK CHANGE & IDENTITY ENGINE ================= */
  const IDENTITY_KEY = 'mp_identity_registry_v2';
  let _identityCache = null;
  let _mpNiksCache = new Map();

  function invalidateIdentityCache() {
    _identityCache = null;
    _mpNiksCache.clear();
  }

  safeAddStorageListener((e) => {
    if (!e || !e.key || e.key === IDENTITY_KEY) {
      invalidateIdentityCache();
    }
  });

  function loadIdentityRegistry() {
    if (_identityCache) return _identityCache;
    try {
      const raw = safeGetItem(IDENTITY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.byMpId && parsed.nikToMpId) {
          _identityCache = parsed;
          return parsed;
        }
      }
    } catch (e) { /* ignore */ }
    _identityCache = { byMpId: {}, nikToMpId: {} };
    return _identityCache;
  }

  function saveIdentityRegistry(reg) {
    _identityCache = (reg && reg.byMpId && reg.nikToMpId) ? reg : null;
    _mpNiksCache.clear();
    try {
      safeSetItem(IDENTITY_KEY, JSON.stringify(reg));
    } catch (e) { /* ignore */ }
  }

  function syncIdentities(mpList) {
    const reg = loadIdentityRegistry();
    const incomingNiks = new Set();
    mpList.forEach(m => {
      if (m && m.nik) {
        incomingNiks.add(m.nik);
        const sn = normalizeNikKey(m.nik);
        if (sn) incomingNiks.add(sn);
      }
    });
    const todayStr = toISODate(new Date());

    const findExistingIdByNik = (rawNik) => {
      if (!rawNik) return null;
      if (reg.nikToMpId[rawNik]) return reg.nikToMpId[rawNik];
      const stripped = normalizeNikKey(rawNik);
      if (stripped && reg.nikToMpId[stripped]) return reg.nikToMpId[stripped];
      const keys = Object.keys(reg.nikToMpId);
      for (let i = 0; i < keys.length; i++) {
        if (normalizeNikKey(keys[i]) === stripped) {
          return reg.nikToMpId[keys[i]];
        }
      }
      return null;
    };

    mpList.forEach(mp => {
      if (!mp.nik) return;
      const normName = normalizeName(mp.name);

      // 1. Direct explicit oldNik field from GSheets
      if (mp.oldNik && normalizeNikKey(mp.oldNik) !== normalizeNikKey(mp.nik)) {
        let existingId = findExistingIdByNik(mp.oldNik) || findExistingIdByNik(mp.nik);
        if (!existingId) {
          existingId = `MP_${normName}_${mp.joinDate || 'NA'}`;
        }
        let rec = reg.byMpId[existingId];
        if (!rec) {
          rec = {
            mpId: existingId,
            canonicalName: mp.name,
            normName,
            joinDate: mp.joinDate || '',
            currentNik: mp.nik,
            allNiks: [mp.oldNik, mp.nik],
            history: []
          };
          reg.byMpId[existingId] = rec;
        }
        if (!rec.allNiks.includes(mp.oldNik)) rec.allNiks.push(mp.oldNik);
        if (!rec.allNiks.includes(mp.nik)) rec.allNiks.push(mp.nik);
        const dup = rec.history.some(h => h.oldNik === mp.oldNik && h.newNik === mp.nik);
        if (!dup) {
          rec.history.push({
            oldNik: mp.oldNik,
            newNik: mp.nik,
            changeDate: mp.nikChangeDate || todayStr,
            reason: 'Perubahan / Perpanjangan Kontrak'
          });
        }
        rec.currentNik = mp.nik;
        rec.canonicalName = mp.name || rec.canonicalName;
        if (mp.joinDate) rec.joinDate = mp.joinDate;
        reg.nikToMpId[mp.oldNik] = existingId;
        reg.nikToMpId[mp.nik] = existingId;
        mp.mpId = existingId;
        return;
      }

      // 2. Existing NIK already mapped (exact or leading-zero-normalized fallback)
      const mappedId = findExistingIdByNik(mp.nik);
      if (mappedId) {
        const rec = reg.byMpId[mappedId];
        if (rec) {
          rec.canonicalName = mp.name || rec.canonicalName;
          rec.normName = normName || rec.normName;
          if (mp.joinDate) rec.joinDate = mp.joinDate;
          rec.currentNik = mp.nik;
          if (!rec.allNiks.includes(mp.nik)) rec.allNiks.push(mp.nik);
        }
        reg.nikToMpId[mp.nik] = mappedId;
        mp.mpId = mappedId;
        return;
      }

      // 3. Automatic Detection: GSheets replaced old NIK with a new NIK for same person!
      let matchedRec = null;
      const allRecs = Object.values(reg.byMpId);
      for (const rec of allRecs) {
        if (rec.normName && normName && rec.normName === normName) {
          const sameJoin = !mp.joinDate || !rec.joinDate || mp.joinDate === rec.joinDate;
          const oldNikReplaced = !incomingNiks.has(rec.currentNik) && !incomingNiks.has(normalizeNikKey(rec.currentNik));
          if (sameJoin && oldNikReplaced) {
            matchedRec = rec;
            break;
          }
        }
      }

      if (matchedRec) {
        const prevNik = matchedRec.currentNik;
        if (prevNik && normalizeNikKey(prevNik) !== normalizeNikKey(mp.nik)) {
          const dup = matchedRec.history.some(h => h.oldNik === prevNik && h.newNik === mp.nik);
          if (!dup) {
            matchedRec.history.push({
              oldNik: prevNik,
              newNik: mp.nik,
              changeDate: mp.nikChangeDate || todayStr,
              reason: 'Terdeteksi otomatis dari penggantian NIK (Kontrak)'
            });
          }
        }
        matchedRec.currentNik = mp.nik;
        if (!matchedRec.allNiks.includes(mp.nik)) matchedRec.allNiks.push(mp.nik);
        if (mp.joinDate) matchedRec.joinDate = mp.joinDate;
        reg.nikToMpId[mp.nik] = matchedRec.mpId;
        mp.mpId = matchedRec.mpId;
      } else {
        // Brand new employee identity
        const newId = `MP_${normName || 'X'}_${mp.nik}`;
        reg.byMpId[newId] = {
          mpId: newId,
          canonicalName: mp.name,
          normName,
          joinDate: mp.joinDate || '',
          currentNik: mp.nik,
          allNiks: [mp.nik],
          history: []
        };
        reg.nikToMpId[mp.nik] = newId;
        mp.mpId = newId;
      }
    });

    saveIdentityRegistry(reg);
    return reg;
  }

  function getIdentityInfo(mp) {
    const reg = loadIdentityRegistry();
    let id = (mp && mp.mpId) || (mp && reg.nikToMpId[mp.nik]);
    if (!id && mp && mp.nik) {
      const stripped = normalizeNikKey(mp.nik);
      if (stripped) {
        id = reg.nikToMpId[stripped];
        if (!id) {
          const keys = Object.keys(reg.nikToMpId);
          for (let i = 0; i < keys.length; i++) {
            if (normalizeNikKey(keys[i]) === stripped) {
              id = reg.nikToMpId[keys[i]];
              break;
            }
          }
        }
      }
    }
    if (id && reg.byMpId[id]) return reg.byMpId[id];
    return {
      mpId: id || (mp ? mp.nik : ''),
      canonicalName: mp ? mp.name : '',
      joinDate: mp ? mp.joinDate : '',
      currentNik: mp ? mp.nik : '',
      allNiks: mp && mp.nik ? [mp.nik] : [],
      history: []
    };
  }

  function getAllNiksForMp(mp) {
    if (!mp) return [];
    const cacheKey = `${mp.mpId || ''}|${mp.nik || ''}|${mp.oldNik || ''}`;
    const cached = _mpNiksCache.get(cacheKey);
    if (cached) return cached;

    const info = getIdentityInfo(mp);
    const set = new Set(info.allNiks || []);
    if (mp.nik) set.add(mp.nik);
    if (mp.oldNik) set.add(mp.oldNik);
    const arr = Array.from(set);
    _mpNiksCache.set(cacheKey, arr);
    return arr;
  }

  const _strippedMapIndexCache = new WeakMap();

  function getStrippedRowFromMap(monthMap, nik) {
    if (!monthMap || !nik) return undefined;
    const stripped = normalizeNikKey(nik);
    if (!stripped) return undefined;
    if (monthMap[stripped] !== undefined) return monthMap[stripped];
    const keys = Object.keys(monthMap);
    let cached = _strippedMapIndexCache.get(monthMap);
    if (!cached || cached.count !== keys.length) {
      const idx = new Map();
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const sk = normalizeNikKey(k);
        if (sk && !idx.has(sk)) idx.set(sk, k);
      }
      cached = { count: keys.length, idx };
      _strippedMapIndexCache.set(monthMap, cached);
    }
    const matchedKey = cached.idx.get(stripped);
    return matchedKey ? monthMap[matchedKey] : undefined;
  }

  function resolveMpDayValue(monthMap, mp, day) {
    if (!monthMap || !mp) return undefined;
    const primaryNik = mp.nik;
    if (primaryNik) {
      const primaryRow = monthMap[primaryNik];
      if (primaryRow && primaryRow[day] !== undefined) {
        return primaryRow[day];
      }
    }
    const niks = getAllNiksForMp(mp);
    for (let i = niks.length - 1; i >= 0; i--) {
      const k = niks[i];
      if (k === primaryNik) continue;
      const row = monthMap[k];
      if (row && row[day] !== undefined) {
        return row[day];
      }
    }
    // Fallback: leading-zero-normalized NIK matching (e.g. 000608260026 <-> 608260026)
    if (primaryNik) {
      const strippedRow = getStrippedRowFromMap(monthMap, primaryNik);
      if (strippedRow && strippedRow[day] !== undefined) {
        return strippedRow[day];
      }
    }
    for (let i = niks.length - 1; i >= 0; i--) {
      const k = niks[i];
      if (k === primaryNik) continue;
      const strippedRow = getStrippedRowFromMap(monthMap, k);
      if (strippedRow && strippedRow[day] !== undefined) {
        return strippedRow[day];
      }
    }
    return undefined;
  }

  function registerManualNikChange(oldNik, newNik, changeDate, mpName) {
    if (!oldNik || !newNik || oldNik === newNik) return;
    const reg = loadIdentityRegistry();
    const id = reg.nikToMpId[oldNik] || reg.nikToMpId[newNik] || `MP_${normalizeName(mpName || newNik)}_${oldNik}`;
    let rec = reg.byMpId[id];
    if (!rec) {
      rec = {
        mpId: id,
        canonicalName: mpName || '',
        normName: normalizeName(mpName || ''),
        joinDate: '',
        currentNik: newNik,
        allNiks: [oldNik, newNik],
        history: []
      };
      reg.byMpId[id] = rec;
    }
    if (!rec.allNiks.includes(oldNik)) rec.allNiks.push(oldNik);
    if (!rec.allNiks.includes(newNik)) rec.allNiks.push(newNik);
    rec.currentNik = newNik;
    const dup = rec.history.some(h => h.oldNik === oldNik && h.newNik === newNik);
    if (!dup) {
      rec.history.push({
        oldNik,
        newNik,
        changeDate: changeDate || toISODate(new Date()),
        reason: 'Perubahan / Perpanjangan Kontrak'
      });
    }
    reg.nikToMpId[oldNik] = id;
    reg.nikToMpId[newNik] = id;
    saveIdentityRegistry(reg);
  }

  /* ================= MULTI-MONTH STORAGE HELPERS (STRICT MONTH ISOLATION) ================= */
  function monthKey(prefix, line, year, month) {
    const canon = (canonicalLineName(line) || line).replace(/\s+/g, '_');
    return `${prefix}_${canon}_${Number(year)}_${pad2(Number(month))}`;
  }

  function loadMonthStore(prefix, line, year, month, fallbackEmpty) {
    const y = Number(year);
    const m = Number(month);
    const rawCanon = canonicalLineName(line) || line;
    const canonVariants = [rawCanon, rawCanon.replace(/\s+/g, '_'), rawCanon.replace(/_/g, ' ')];
    
    for (const canon of canonVariants) {
      const key = monthKey(prefix, canon, y, m);
      try {
        const raw = safeGetItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && parsed.__meta && 'data' in parsed) {
            const meta = parsed.__meta;
            const sameMonth = Number(meta.year) === y && Number(meta.month) === m;
            const sameLine = !meta.line || (canonicalLineName(meta.line) || meta.line).replace(/\s+/g, '_') === canon.replace(/\s+/g, '_');
            const sameDay = !meta.sessionDay || meta.sessionDay === getTodaySessionStamp();
            if (sameMonth && sameLine && sameDay && parsed.data !== undefined) {
              return parsed.data;
            }
            safeRemoveItem(key);
          } else {
            return parsed;
          }
        }
      } catch (e) { /* ignore */ }
    }
    return typeof fallbackEmpty === 'function' ? fallbackEmpty() : fallbackEmpty;
  }

  function saveMonthStore(prefix, line, year, month, data) {
    const y = Number(year);
    const m = Number(month);
    const canon = canonicalLineName(line) || line;
    const key = monthKey(prefix, canon, y, m);
    try {
      const envelope = {
        __meta: {
          prefix,
          line: canon,
          year: y,
          month: m,
          sessionDay: getTodaySessionStamp(),
          savedAt: new Date().toISOString()
        },
        data
      };
      safeSetItem(key, JSON.stringify(envelope));
    } catch (e) { /* ignore */ }
  }

  function listStoredMonths(prefix, line) {
    const rawCanon = line ? (canonicalLineName(line) || line) : '';
    const variants = rawCanon ? [rawCanon, rawCanon.replace(/\s+/g, '_'), rawCanon.replace(/_/g, ' ')] : [''];
    const monthsMap = new Map();
    const allKeys = safeListKeys();

    variants.forEach(canon => {
      const matchPrefix = canon ? `${prefix}_${canon.replace(/\s+/g, '_')}_` : `${prefix}_`;
      for (let i = 0; i < allKeys.length; i++) {
        const k = allKeys[i];
        if (k && k.startsWith(matchPrefix)) {
          const rest = k.slice(matchPrefix.length);
          const m = rest.match(/^(\d{4})_(\d{2})$/);
          if (m) {
            const y = Number(m[1]);
            const mo = Number(m[2]);
            monthsMap.set(`${y}_${mo}`, { year: y, month: mo });
          }
        }
      }
    });

    const months = Array.from(monthsMap.values());
    months.sort((a, b) => (a.year - b.year) || (a.month - b.month));
    return months;
  }

  /* ================= FLOATING POPOVER MANAGER ================= */
  let popoverEl = null;

  function ensurePopover() {
    if (!popoverEl) {
      popoverEl = document.createElement('div');
      popoverEl.id = 'globalHoverPopover';
      popoverEl.className = 'hover-popover';
      document.body.appendChild(popoverEl);
    }
    return popoverEl;
  }

  function showHoverPopover(anchorEventOrEl, html) {
    const el = ensurePopover();
    el.innerHTML = html;
    el.classList.add('visible');

    let x = 0;
    let y = 0;
    if (anchorEventOrEl && typeof anchorEventOrEl.clientX === 'number') {
      x = anchorEventOrEl.clientX + 16;
      y = anchorEventOrEl.clientY + 14;
    } else if (anchorEventOrEl && anchorEventOrEl.getBoundingClientRect) {
      const rect = anchorEventOrEl.getBoundingClientRect();
      x = rect.right + 10;
      y = rect.top;
    }

    const pw = el.offsetWidth || 290;
    const ph = el.offsetHeight || 160;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (x + pw > vw - 12) x = Math.max(12, x - pw - 28);
    if (y + ph > vh - 12) y = Math.max(12, vh - ph - 12);

    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }

  function hideHoverPopover() {
    if (popoverEl) {
      popoverEl.classList.remove('visible');
    }
  }

  function buildNamePopoverHtml(mp, activeLine) {
    const tenure = calculateTenure(mp.joinDate);
    const idInfo = getIdentityInfo(mp);
    return `
      <div class="popover-header">
        <div class="popover-title">${escapeHtml(mp.name)}</div>
        <div class="popover-sub mono">NIK ${escapeHtml(mp.nik)}${idInfo.history.length > 0 ? ` · ${idInfo.history.length}x Riwayat NIK` : ''}</div>
      </div>
      <div class="popover-kv"><span class="popover-k">Line</span><span class="popover-v">${escapeHtml(mp.line || activeLine)}</span></div>
      <div class="popover-kv"><span class="popover-k">Section</span><span class="popover-v">${escapeHtml(mp.section || '-')}</span></div>
      <div class="popover-kv"><span class="popover-k">Shift</span><span class="popover-v">${escapeHtml(mp.shift || '-')}</span></div>
      <div class="popover-kv"><span class="popover-k">Join Date</span><span class="popover-v mono">${mp.joinDate ? formatDisplayDate(mp.joinDate) : 'Tidak tersedia'}</span></div>
      <div class="popover-kv"><span class="popover-k">Masa Kerja</span><span class="popover-v">${escapeHtml(tenure.formatted)}</span></div>
      <div class="popover-kv"><span class="popover-k">Kategori Masa Kerja</span><span class="popover-v">${escapeHtml(tenure.bucketLabel)}</span></div>
    `;
  }

  function buildNikPopoverHtml(mp) {
    const info = getIdentityInfo(mp);
    const historyHtml = info.history && info.history.length > 0
      ? info.history.map(h => `
          <div class="popover-history-item">
            <div class="mono" style="font-weight:700;font-size:11.5px;color:#0f172a;">
              ${escapeHtml(h.oldNik)} &rarr; ${escapeHtml(h.newNik)}
            </div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;">
              Tgl Perubahan: <strong class="mono">${formatDisplayDate(h.changeDate)}</strong>
            </div>
            <div style="font-size:10.5px;color:#64748b;margin-top:1px;">${escapeHtml(h.reason || 'Perpanjangan / Perubahan Kontrak')}</div>
          </div>
        `).join('')
      : `<div class="popover-history-item" style="color:#64748b;font-size:11.5px;">Belum ada riwayat perubahan NIK. Identitas MP tetap terhubung otomatis apabila NIK diganti di Google Sheets.</div>`;

    return `
      <div class="popover-header">
        <div class="popover-title">Detail Identitas &amp; Riwayat NIK</div>
        <div class="popover-sub">${escapeHtml(mp.name)}</div>
      </div>
      <div class="popover-kv"><span class="popover-k">NIK Aktif</span><span class="popover-v mono">${escapeHtml(mp.nik)}</span></div>
      <div class="popover-kv"><span class="popover-k">Total NIK Terhubung</span><span class="popover-v mono">${info.allNiks.length}</span></div>
      <div style="margin-top:8px;font-size:11px;font-weight:700;color:#475569;">Riwayat Perubahan Kontrak / NIK</div>
      ${historyHtml}
    `;
  }

  /* ================= TOAST ================= */
  let toastContainer = null;
  function showToast(message) {
    if (!toastContainer) {
      toastContainer = document.createElement('div');
      toastContainer.className = 'toast-container';
      document.body.appendChild(toastContainer);
    }
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = message;
    toastContainer.appendChild(t);
    setTimeout(() => {
      t.style.opacity = '0';
      t.style.transition = 'opacity 180ms ease';
      setTimeout(() => t.remove(), 200);
    }, 2800);
  }

  /* ================= EXCEL-LIKE KEYBOARD NAVIGATION ================= */
  function bindExcelNavigation(container) {
    if (!container || container.dataset.excelBound === '1') return;
    container.dataset.excelBound = '1';

    container.addEventListener('keydown', function (e) {
      const target = e.target;
      if (!target || !target.classList.contains('excel-nav')) return;

      const visibleInputs = Array.from(container.querySelectorAll('.excel-nav')).filter(el => {
        if (el.disabled) return false;
        const row = el.closest('tr');
        if (row && row.style.display === 'none') return false;
        return el.offsetParent !== null;
      });

      const idx = visibleInputs.indexOf(target);
      if (idx === -1) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        const nextIdx = e.shiftKey ? idx - 1 : idx + 1;
        if (nextIdx >= 0 && nextIdx < visibleInputs.length) {
          const nextEl = visibleInputs[nextIdx];
          nextEl.focus();
          if (typeof nextEl.select === 'function') nextEl.select();
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const col = target.dataset.col;
        if (!col) return;
        const sameCol = visibleInputs.filter(el => el.dataset.col === col);
        const cIdx = sameCol.indexOf(target);
        const targetIdx = e.key === 'ArrowDown' ? cIdx + 1 : cIdx - 1;
        if (targetIdx >= 0 && targetIdx < sameCol.length) {
          e.preventDefault();
          const nextEl = sameCol[targetIdx];
          nextEl.focus();
          if (typeof nextEl.select === 'function') nextEl.select();
        }
      }
    });
  }

  /* ================= FLOATING TODAY BUTTON MANAGER ================= */
  function updateTodayButtonVisibility(scrollEl, todayBtn, isCurrentMonth, todayDay) {
    if (!scrollEl || !todayBtn) return;
    if (!isCurrentMonth) {
      todayBtn.classList.remove('is-hidden');
      return;
    }
    const th = scrollEl.querySelector(`th[data-day="${todayDay}"]`);
    if (!th) {
      todayBtn.classList.add('is-hidden');
      return;
    }
    const stickyWidth = 500; // NO(44) + NIK(128) + NAME(204) + SECTION(124)
    const containerRect = scrollEl.getBoundingClientRect();
    const cellRect = th.getBoundingClientRect();
    const visibleLeft = containerRect.left + stickyWidth;
    const visibleRight = containerRect.right;

    const isInView = cellRect.left >= visibleLeft - 2 && cellRect.right <= visibleRight + 2;
    todayBtn.classList.toggle('is-hidden', isInView);
  }

  function scrollToTodayCenter(scrollEl, todayDay) {
    if (!scrollEl) return;
    const th = scrollEl.querySelector(`th[data-day="${todayDay}"]`);
    if (!th) return;
    const stickyWidth = 500;
    const usableWidth = Math.max(120, scrollEl.clientWidth - stickyWidth);
    const cellCenterFromTableLeft = th.offsetLeft + (th.offsetWidth / 2);
    const desiredScrollLeft = Math.max(0, cellCenterFromTableLeft - stickyWidth - (usableWidth / 2));
    scrollEl.scrollTo({ left: desiredScrollLeft, behavior: 'smooth' });
  }

  /* ================= EXCEL & CSV EXPORT ================= */
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  function exportHtmlTableToExcel(title, bodyHtml, filename) {
    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8"/>
        <style>
          body { font-family: Arial, sans-serif; font-size: 12px; }
          h2, h3 { margin: 4px 0 8px; }
          table { border-collapse: collapse; margin-top: 8px; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 8px; }
          th { background: #f1f5f9; font-weight: bold; }
        </style>
      </head>
      <body>
        <h3>${escapeHtml(title)}</h3>
        ${bodyHtml}
      </body>
      </html>
    `;
    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    downloadBlob(blob, filename);
  }

  /* ================= PURE VANILLA SVG CHART ENGINE ================= */
  let chartTooltipEl = null;

  function ensureChartTooltip() {
    if (!chartTooltipEl) {
      chartTooltipEl = document.createElement('div');
      chartTooltipEl.id = 'globalChartTooltip';
      chartTooltipEl.className = 'chart-tooltip';
      document.body.appendChild(chartTooltipEl);
    }
    return chartTooltipEl;
  }

  function showChartTip(e, html) {
    const el = ensureChartTooltip();
    el.innerHTML = html;
    el.style.display = 'block';
    const x = Math.min(window.innerWidth - el.offsetWidth - 12, e.clientX + 12);
    const y = Math.max(12, e.clientY - el.offsetHeight - 10);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }

  function hideChartTip() {
    if (chartTooltipEl) chartTooltipEl.style.display = 'none';
  }

  function renderLineChart(container, cfg) {
    if (!container) return;
    const labels = cfg.labels || [];
    const series = cfg.series || [];
    const w = Math.max(container.clientWidth || 560, 320);
    const h = Math.max(container.clientHeight || 250, 180);
    const pad = { top: 22, right: 18, bottom: 32, left: 46 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    if (labels.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-state-desc">Belum ada data untuk grafik.</div></div>';
      return;
    }

    let maxVal = cfg.yMax || 0;
    if (!maxVal) {
      series.forEach(s => s.data.forEach(v => { if (v > maxVal) maxVal = v; }));
      maxVal = maxVal > 0 ? Math.ceil(maxVal * 1.15) : 100;
    }
    const unit = cfg.yUnit || '';

    const xOf = i => pad.left + (labels.length === 1 ? cw / 2 : (i / (labels.length - 1)) * cw);
    const yOf = v => pad.top + ch - (Math.max(0, Math.min(maxVal, v)) / maxVal) * ch;

    let svg = `<svg width="100%" height="100%" viewBox="0 0 ${w} ${h}" style="overflow:visible;">`;

    // Grid lines
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const val = Math.round((maxVal / steps) * i);
      const y = yOf(val);
      svg += `<line x1="${pad.left}" y1="${y}" x2="${w - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/>`;
      svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#64748b" font-family="JetBrains Mono, monospace">${val.toLocaleString()}${unit}</text>`;
    }

    // Optional target reference line
    if (typeof cfg.targetLine === 'number' && cfg.targetLine > 0 && cfg.targetLine <= maxVal) {
      const ty = yOf(cfg.targetLine);
      svg += `<line x1="${pad.left}" y1="${ty}" x2="${w - pad.right}" y2="${ty}" stroke="#059669" stroke-width="1.2" stroke-dasharray="4 4"/>`;
      svg += `<text x="${w - pad.right}" y="${ty - 5}" text-anchor="end" font-size="10" fill="#059669" font-weight="600">Target ${cfg.targetLine}${unit}</text>`;
    }

    // X-axis labels (auto-skip so never crowded)
    const skip = Math.max(1, Math.ceil(labels.length / 12));
    labels.forEach((lbl, i) => {
      if (i % skip === 0 || i === labels.length - 1) {
        svg += `<text x="${xOf(i)}" y="${h - 8}" text-anchor="middle" font-size="10.5" fill="#64748b" font-family="JetBrains Mono, monospace">${escapeHtml(lbl)}</text>`;
      }
    });

    // Series areas & lines
    series.forEach((s, si) => {
      const pts = s.data.map((v, i) => `${xOf(i)},${yOf(v)}`).join(' ');
      if (s.fill) {
        const areaPts = `${xOf(0)},${pad.top + ch} ${pts} ${xOf(s.data.length - 1)},${pad.top + ch}`;
        svg += `<polygon points="${areaPts}" fill="${s.fill}" opacity="0.16"/>`;
      }
      svg += `<polyline fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${pts}"/>`;

      s.data.forEach((v, i) => {
        const cx = xOf(i);
        const cy = yOf(v);
        const tip = `<strong>${escapeHtml(labels[i])}</strong><br>${escapeHtml(s.label)}: ${Number(v).toLocaleString()}${unit}`;
        svg += `<circle cx="${cx}" cy="${cy}" r="3.6" fill="#ffffff" stroke="${s.color}" stroke-width="2" class="svg-tip-node" data-tip="${escapeHtml(tip)}" style="cursor:pointer;"/>`;
      });
    });

    svg += `</svg>`;
    container.innerHTML = svg;
    bindSvgTooltips(container);
  }

  function renderGroupedBarChart(container, cfg) {
    if (!container) return;
    const labels = cfg.labels || [];
    const series = cfg.series || [];
    const w = Math.max(container.clientWidth || 560, 320);
    const h = Math.max(container.clientHeight || 250, 180);
    const pad = { top: 26, right: 16, bottom: 34, left: 52 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    if (labels.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-state-desc">Belum ada data.</div></div>';
      return;
    }

    let maxVal = 0;
    series.forEach(s => s.data.forEach(v => { if (v > maxVal) maxVal = v; }));
    maxVal = maxVal > 0 ? Math.ceil(maxVal * 1.15) : 10;
    const unit = cfg.yUnit || '';

    const yOf = v => pad.top + ch - (Math.max(0, v) / maxVal) * ch;
    const groupW = cw / labels.length;
    const barGap = 2;
    const barW = Math.max(4, Math.min(24, (groupW * 0.76 - (series.length - 1) * barGap) / series.length));

    let svg = `<svg width="100%" height="100%" viewBox="0 0 ${w} ${h}">`;

    // Legend top right
    let lx = pad.left;
    series.forEach(s => {
      svg += `<rect x="${lx}" y="4" width="10" height="10" rx="2" fill="${s.color}"/>`;
      svg += `<text x="${lx + 14}" y="13" font-size="11" fill="#475569" font-weight="600">${escapeHtml(s.label)}</text>`;
      lx += s.label.length * 7 + 34;
    });

    for (let i = 0; i <= 4; i++) {
      const val = Math.round((maxVal / 4) * i);
      const y = yOf(val);
      svg += `<line x1="${pad.left}" y1="${y}" x2="${w - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/>`;
      svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#64748b" font-family="JetBrains Mono, monospace">${val.toLocaleString()}${unit}</text>`;
    }

    const skip = Math.max(1, Math.ceil(labels.length / 15));
    labels.forEach((lbl, gi) => {
      const gx = pad.left + gi * groupW + (groupW - (series.length * barW + (series.length - 1) * barGap)) / 2;
      series.forEach((s, si) => {
        const val = s.data[gi] || 0;
        const bh = (val / maxVal) * ch;
        const bx = gx + si * (barW + barGap);
        const by = pad.top + ch - bh;
        const tip = `<strong>${escapeHtml(lbl)}</strong><br>${escapeHtml(s.label)}: ${Number(val).toLocaleString()}${unit}`;
        svg += `<rect x="${bx}" y="${by}" width="${barW}" height="${Math.max(0, bh)}" rx="2.5" fill="${s.color}" class="svg-tip-node" data-tip="${escapeHtml(tip)}" style="cursor:pointer;"/>`;
      });

      if (gi % skip === 0 || gi === labels.length - 1) {
        const tx = pad.left + gi * groupW + groupW / 2;
        svg += `<text x="${tx}" y="${h - 10}" text-anchor="middle" font-size="10.5" fill="#64748b" font-family="JetBrains Mono, monospace">${escapeHtml(lbl)}</text>`;
      }
    });

    svg += `</svg>`;
    container.innerHTML = svg;
    bindSvgTooltips(container);
  }

  function renderHorizontalBarChart(container, cfg) {
    if (!container) return;
    const items = (cfg.items || []).slice(0, 10);
    if (items.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-state-desc">Belum ada data.</div></div>';
      return;
    }
    const maxVal = Math.max(...items.map(i => i.value), 1);
    const unit = cfg.unit || '';

    const html = items.map(item => {
      const pct = Math.max(0, Math.min(100, (item.value / maxVal) * 100));
      const color = item.color || cfg.color || '#2563eb';
      return `
        <div style="display:grid;grid-template-columns:150px 1fr 78px;align-items:center;gap:10px;margin-bottom:9px;font-size:12px;">
          <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;color:#1e293b;" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}</div>
          <div style="height:10px;background:#f1f5f9;border-radius:5px;overflow:hidden;">
            <div style="width:${pct.toFixed(1)}%;height:100%;background:${color};border-radius:5px;transition:width 240ms ease;"></div>
          </div>
          <div class="mono" style="text-align:right;font-weight:700;color:#0f172a;font-size:11.5px;">${Number(item.value).toLocaleString()}${escapeHtml(unit)}</div>
        </div>
      `;
    }).join('');
    container.innerHTML = `<div style="padding:4px 2px;">${html}</div>`;
  }

  function renderDonutChart(container, cfg) {
    if (!container) return;
    const items = (cfg.items || []).filter(i => i.value > 0);
    const total = items.reduce((acc, i) => acc + i.value, 0);
    if (total === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-state-desc">Belum ada data tercatat.</div></div>';
      return;
    }

    const size = 180;
    const cx = size / 2;
    const cy = size / 2;
    const r = 64;
    const strokeW = 24;
    const circ = 2 * Math.PI * r;
    let offset = 0;

    let circles = '';
    items.forEach(item => {
      const frac = item.value / total;
      const dash = frac * circ;
      const pct = Math.round(frac * 100);
      const tip = `<strong>${escapeHtml(item.label)}</strong>: ${item.value.toLocaleString()} (${pct}%)`;
      circles += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${item.color}" stroke-width="${strokeW}" stroke-dasharray="${dash} ${circ - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" class="svg-tip-node" data-tip="${escapeHtml(tip)}" style="cursor:pointer;"/>`;
      offset += dash;
    });

    const legend = items.map(item => {
      const pct = Math.round((item.value / total) * 100);
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;padding:3px 0;">
          <div style="display:flex;align-items:center;gap:7px;">
            <span style="width:10px;height:10px;border-radius:3px;background:${item.color};display:inline-block;"></span>
            <span style="color:#334155;font-weight:500;">${escapeHtml(item.label)}</span>
          </div>
          <span class="mono" style="font-weight:700;color:#0f172a;">${item.value.toLocaleString()} (${pct}%)</span>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-around;gap:16px;height:100%;flex-wrap:wrap;">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
          ${circles}
          <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="18" font-weight="800" fill="#0f172a" font-family="JetBrains Mono, monospace">${total.toLocaleString()}</text>
          <text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="10.5" fill="#64748b">Total</text>
        </svg>
        <div style="min-width:170px;flex:1;">${legend}</div>
      </div>
    `;
    bindSvgTooltips(container);
  }

  function bindSvgTooltips(container) {
    container.querySelectorAll('.svg-tip-node').forEach(node => {
      node.addEventListener('mousemove', (e) => showChartTip(e, node.getAttribute('data-tip')));
      node.addEventListener('mouseleave', hideChartTip);
    });
  }

  /* ================= UNIFIED CONSTANTS & LINE HELPERS ================= */
  const ALL_LINES = [
    'ACCESSORIES', 'CAT', 'CRIMPING', 'CUTTING',
    'JOINTING', 'MVVS', 'SMV', 'WIRE COLLECT'
  ];

  const LINE_CODE_MAP = {
    ACCESSORIES: 'acc',
    CAT: 'cat',
    CRIMPING: 'crimping',
    CUTTING: 'cutting',
    JOINTING: 'jointing',
    MVVS: 'mvvs',
    SMV: 'smv',
    'WIRE COLLECT': 'wc'
  };

  const MACRO_CFG = (global && global.MONITORING_CONFIG) ? global.MONITORING_CONFIG : {};
  const DEFAULT_GSHEET_ABS_URL = MACRO_CFG.absScriptUrl || 'https://script.google.com/macros/s/AKfycbxdIgLtZN8YZyozcQrZ481IbnfiwvW1XRXKzirxBdTYbbQpCnrukdRADEU8y0K3B3or9A/exec';
  const DEFAULT_GSHEET_ACH_URL = MACRO_CFG.achScriptUrl || 'https://script.google.com/macros/s/AKfycbxK0c7XqtHmevfEWCbshBWm_I_SE5wEBPCR0-Z2tpVAaRcuAWPGIpPbBbvQS9YNruWRig/exec';
  const DEFAULT_GSHEET_MASTER_URL = MACRO_CFG.masterScriptUrl || 'https://script.google.com/macros/s/AKfycby42u1NpyDI567WXu-NNkYbyIfMpcw7Qn0GUIdOnCHEvl65SsNepWacexuupBoYWyjz5g/exec';

  const MASTER_POOL_KEY = 'master_mp_pool_global';
  const TRANSFER_LOG_KEY = 'mp_transfer_log_v1';
  const SYNC_EVENT_KEY = 'mp_sync_broadcast_event';
  const SYNC_CHANNEL_NAME = 'production_mp_sync_channel';
  const UNASSIGNED_ALERTS_KEY = 'mp_unassigned_alerts_v1';
  const UNASSIGNED_LINE_TOKENS = new Set(['', '-', 'NONE', 'NULL', 'N/A', 'UNASSIGNED', 'BELUM ADA LINE', 'TIDAK ADA LINE', 'NO LINE']);

  function canonicalLineName(rawLine) {
    const clean = String(rawLine || '').toUpperCase().replace(/^LINE\s+/, '').trim();
    if (!clean || UNASSIGNED_LINE_TOKENS.has(clean)) return '';
    for (const l of ALL_LINES) {
      if (isLineMatch(clean, l)) return l;
    }
    return clean;
  }

  function isValidProductionLine(rawLine) {
    const canon = canonicalLineName(rawLine);
    return Boolean(canon && ALL_LINES.includes(canon));
  }

  function resolveMpCanonicalLine(mp) {
    if (!mp) return '';
    const rawLine = mp.line || '';
    if (UNASSIGNED_LINE_TOKENS.has(String(rawLine).toUpperCase().trim())) return '';
    if (mp.explicitLine) return canonicalLineName(rawLine);
    const sec = String(mp.section || '').toLowerCase();
    if (isLineMatch(rawLine, 'ACCESSORIES')) return 'ACCESSORIES';
    if (isLineMatch(rawLine, 'CRIMPING') && sec.includes('acc')) return 'ACCESSORIES';
    return canonicalLineName(rawLine);
  }

  function getLineCode(lineName) {
    const canon = canonicalLineName(lineName);
    return LINE_CODE_MAP[canon] || 'acc';
  }

  /* ================= GOOGLE SHEETS PROXY-FIRST FETCH HELPERS ================= */
  function createHtmlResponseError(customMsg) {
    const err = new Error(customMsg || 'Web App Google Apps Script mengembalikan halaman HTML. Periksa izin akses Web App ("Anyone") dan URL deployment di config.js.');
    err.htmlError = true;
    return err;
  }

  async function gsheetGet(target, params, fallbackUrl, options) {
    const mergedParams = { ...(params || {}) };
    if (!mergedParams._cb) {
      mergedParams._cb = String(Date.now());
    }
    const qs = new URLSearchParams();
    qs.set('target', target);
    Object.entries(mergedParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });

    // 1. Primary path when Express backend is present (skipped completely on static hosting like GitHub Pages)
    if (hasApiBackend()) {
      try {
        const resp = await fetch(appUrl(`api/gsheet-proxy?${qs.toString()}`), {
          method: 'GET',
          redirect: 'follow',
          cache: 'no-store'
        });
        if (resp.status === 404 || resp.status === 405) {
          _apiBackendAvailable = false;
        } else {
          const rawText = await resp.text();
          if (String(rawText || '').trimStart().startsWith('<')) {
            _apiBackendAvailable = false;
          } else {
            let parsedJson = null;
            try { parsedJson = JSON.parse(rawText); } catch (_p) { parsedJson = null; }
            if (resp.ok && parsedJson !== null) {
              if (parsedJson && parsedJson.htmlError) {
                throw createHtmlResponseError(parsedJson.error);
              }
              return parsedJson;
            }
            if (parsedJson && parsedJson.htmlError) {
              throw createHtmlResponseError(parsedJson.error);
            }
            if (!resp.ok && parsedJson && parsedJson.error) {
              throw new Error(parsedJson.error);
            }
          }
        }
      } catch (proxyErr) {
        if (proxyErr && proxyErr.htmlError) throw proxyErr;
        // Fallback to direct fetch below if proxy unreachable
      }
    }

    const directBase = fallbackUrl || (target === 'master' ? DEFAULT_GSHEET_MASTER_URL : (target === 'ach' ? DEFAULT_GSHEET_ACH_URL : DEFAULT_GSHEET_ABS_URL));
    if (!directBase) throw new Error('URL Google Sheets tidak tersedia');
    const directUrl = new URL(directBase);
    Object.entries(mergedParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') directUrl.searchParams.set(k, String(v));
    });
    const directResp = await fetch(directUrl.toString(), { method: 'GET', redirect: 'follow', cache: 'no-store' });
    const text = await directResp.text();
    if (String(text || '').trimStart().startsWith('<')) {
      throw createHtmlResponseError();
    }
    if (!directResp.ok) throw new Error(`HTTP ${directResp.status}`);
    try {
      return JSON.parse(text);
    } catch (_e) {
      throw new Error('Respons Google Sheets bukan JSON yang valid.');
    }
  }

  let _gsheetPostQueue = Promise.resolve();
  let _gsheetPostInFlightCount = 0;
  let _lastGsheetWriteFinishedAt = 0;

  async function gsheetPost(target, payload, fallbackUrl) {
    _gsheetPostInFlightCount++;
    return new Promise((resolve) => {
      _gsheetPostQueue = _gsheetPostQueue.then(async () => {
        try {
          const res = await _executeGsheetPost(target, payload, fallbackUrl);
          resolve(res);
        } catch (err) {
          resolve({ ok: false, error: err instanceof Error ? err.message : String(err) });
        } finally {
          _gsheetPostInFlightCount = Math.max(0, _gsheetPostInFlightCount - 1);
          _lastGsheetWriteFinishedAt = Date.now();
        }
      }).catch((err) => {
        _gsheetPostInFlightCount = Math.max(0, _gsheetPostInFlightCount - 1);
        _lastGsheetWriteFinishedAt = Date.now();
        resolve({ ok: false, error: err instanceof Error ? err.message : String(err) });
      });
    });
  }

  async function _executeGsheetPost(target, payload, fallbackUrl) {
    const cleanPayload = { ...(payload || {}) };
    delete cleanPayload.altAction;
    if (cleanPayload.year !== undefined) cleanPayload.year = Number(cleanPayload.year);
    if (cleanPayload.month !== undefined) cleanPayload.month = Number(cleanPayload.month);
    if (cleanPayload.day !== undefined) cleanPayload.day = Number(cleanPayload.day);

    // 1. Primary path when Express backend is present (skipped on static hosting)
    if (hasApiBackend()) {
      try {
        const resp = await fetch(appUrl(`api/gsheet-proxy?target=${encodeURIComponent(target)}`), {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cleanPayload)
        });
        if (resp.status === 404 || resp.status === 405) {
          _apiBackendAvailable = false;
        } else {
          const rawText = await resp.text();
          if (String(rawText || '').trimStart().startsWith('<')) {
            _apiBackendAvailable = false;
          } else {
            let parsedJson = null;
            try { parsedJson = JSON.parse(rawText); } catch (_p) { parsedJson = null; }
            if (parsedJson && parsedJson.htmlError) {
              return { ok: false, htmlError: true, error: parsedJson.error || createHtmlResponseError().message };
            }
            if (parsedJson && (parsedJson.ok === false || parsedJson.success === false || parsedJson.status === 'error')) {
              return {
                ok: false,
                error: parsedJson.error || parsedJson.message || (parsedJson.data && (parsedJson.data.message || parsedJson.data.error)) || 'Gagal menyimpan ke Google Sheets.',
                data: parsedJson.data || parsedJson
              };
            }
            if (resp.ok) {
              const inner = (parsedJson && parsedJson.data && typeof parsedJson.data === 'object') ? parsedJson.data : parsedJson;
              if (inner && (inner.success === false || inner.status === 'error')) {
                return {
                  ok: false,
                  error: inner.message || inner.error || 'Gagal menyimpan ke Google Sheets.',
                  data: inner
                };
              }
              return { ok: true, data: inner || {} };
            }
            if (parsedJson && parsedJson.error) {
              return { ok: false, error: parsedJson.error };
            }
          }
        }
      } catch (_proxyErr) {
        // Fallback to direct GAS POST below
      }
    }

    const directBase = fallbackUrl || (target === 'master' ? DEFAULT_GSHEET_MASTER_URL : (target === 'ach' ? DEFAULT_GSHEET_ACH_URL : DEFAULT_GSHEET_ABS_URL));
    if (!directBase) return { ok: false, error: 'URL Google Sheets tidak tersedia' };
    try {
      const r = await fetch(directBase, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(cleanPayload)
      });
      const text = await r.text();
      if (String(text || '').trimStart().startsWith('<')) {
        return {
          ok: false,
          htmlError: true,
          error: 'Web App Google Apps Script mengembalikan halaman HTML saat simpan. Periksa izin akses Web App ("Anyone").'
        };
      }
      if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
      let data = {};
      try { data = JSON.parse(text); } catch (_e) { data = { raw: text.slice(0, 300) }; }
      if (data && (data.success === false || data.status === 'error')) {
        return { ok: false, error: data.message || data.error || 'Gagal menyimpan ke Google Sheets.', data };
      }
      return { ok: true, data };
    } catch (_e1) {
      try {
        await fetch(directBase, {
          method: 'POST',
          mode: 'no-cors',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(cleanPayload)
        });
        return { ok: true, opaque: true };
      } catch (e2) {
        return { ok: false, error: e2.message };
      }
    }
  }

  const GSHEET_ACTIVE_MONTH_KEY = 'gsheet_active_month_v1';

  function isDemoNik(nik) {
    return /^EMP24\d{4}$/i.test(String(nik || '').trim());
  }

  function hasRealManpower(list) {
    return Array.isArray(list) && list.some(m => m && m.nik && !isDemoNik(m.nik));
  }

  function getActiveGsheetMonth(line) {
    try {
      const raw = safeGetItem(GSHEET_ACTIVE_MONTH_KEY);
      if (!raw) return null;
      const map = JSON.parse(raw);
      if (!map || typeof map !== 'object') return null;
      const canon = line ? (canonicalLineName(line) || line) : '__GLOBAL__';
      const hit = map[canon] || map.__GLOBAL__;
      if (hit && Number(hit.year) >= 2020 && Number(hit.month) >= 1 && Number(hit.month) <= 12) {
        return { year: Number(hit.year), month: Number(hit.month), updatedAt: hit.updatedAt || '' };
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  function setActiveGsheetMonth(line, year, month) {
    const y = Number(year);
    const m = Number(month);
    if (!y || y < 2020 || !m || m < 1 || m > 12) return;
    try {
      const raw = safeGetItem(GSHEET_ACTIVE_MONTH_KEY);
      const map = raw ? JSON.parse(raw) : {};
      const entry = { year: y, month: m, updatedAt: new Date().toISOString() };
      if (line) {
        map[canonicalLineName(line) || line] = entry;
      }
      map.__GLOBAL__ = entry;
      safeSetItem(GSHEET_ACTIVE_MONTH_KEY, JSON.stringify(map));
    } catch (_e) { /* ignore */ }
  }

  function extractYearMonthFromSheetName(sheetName) {
    const m = String(sheetName || '').match(/(\d{4})_(\d{1,2})$/);
    if (!m) return { year: null, month: null };
    const yr = Number(m[1]);
    const mo = Number(m[2]);
    if (yr >= 2020 && mo >= 1 && mo <= 12) return { year: yr, month: mo };
    return { year: null, month: null };
  }

  function isValidMasterManpowerList(list) {
    if (!Array.isArray(list) || list.length === 0) return false;
    const normalized = list.map(normalizeMpRecord).filter(m => m.nik);
    if (normalized.length === 0) return false;
    if (normalized.length >= 20) {
      const sameAsLineCount = normalized.filter(m =>
        m.line && String(m.nik).toUpperCase().trim() === String(m.line).toUpperCase().trim()
      ).length;
      if (sameAsLineCount > normalized.length * 0.5) return false;
      const uniqueNiks = new Set(normalized.map(m => normalizeNikKey(m.nik) || m.nik));
      if (uniqueNiks.size < Math.min(10, Math.floor(normalized.length * 0.25))) return false;
    }
    return true;
  }

  async function fetchMasterManpowerFromGsheets(options) {
    const fetchOpts = options && options.force ? { force: true } : undefined;
    let rawList = [];
    let firstHtmlErr = null;
    try {
      const res = await gsheetGet('master', { action: 'getManpower' }, DEFAULT_GSHEET_MASTER_URL, fetchOpts);
      const candidate = Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
      if (isValidMasterManpowerList(candidate)) {
        rawList = candidate;
      }
    } catch (e0) {
      if (e0 && e0.htmlError) firstHtmlErr = e0;
      rawList = [];
    }

    if (rawList.length === 0) {
      try {
        const res1 = await gsheetGet('abs', { action: 'getManpower' }, DEFAULT_GSHEET_ABS_URL, fetchOpts);
        const candidate1 = Array.isArray(res1) ? res1 : (Array.isArray(res1?.data) ? res1.data : []);
        if (isValidMasterManpowerList(candidate1)) {
          rawList = candidate1;
        }
      } catch (e1) {
        if (!firstHtmlErr && e1 && e1.htmlError) firstHtmlErr = e1;
        rawList = [];
      }
    }

    if (rawList.length === 0) {
      try {
        const res2 = await gsheetGet('ach', { action: 'getManpower' }, DEFAULT_GSHEET_ACH_URL, fetchOpts);
        const candidate2 = Array.isArray(res2) ? res2 : (Array.isArray(res2?.data) ? res2.data : []);
        if (isValidMasterManpowerList(candidate2)) {
          rawList = candidate2;
        }
      } catch (e2) {
        if (firstHtmlErr) throw firstHtmlErr;
        throw e2;
      }
    }

    const cleaned = rawList.map(normalizeMpRecord).filter(m => m.nik);
    if (cleaned.length > 0) {
      return saveMasterPool(cleaned);
    }
    if (firstHtmlErr) throw firstHtmlErr;
    throw new Error('Data Master MP dari Google Sheets kosong.');
  }

  function parseAttendanceResponse(res, expectedYear, expectedMonth) {
    let rawParsed = null;
    let keyYear = null;
    let keyMonth = null;
    const sheetYm = extractYearMonthFromSheetName(res && res.sheet);
    const targetY = expectedYear ? Number(expectedYear) : null;
    const targetM = expectedMonth ? Number(expectedMonth) : null;

    if (res && res.attendance && typeof res.attendance === 'object') {
      rawParsed = res.attendance;
    } else if (res && res.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
      rawParsed = {};
      Object.keys(res.data).forEach(k => {
        const fullMatch = k.match(/^(\d{4})_(\d{1,2})_MP_(.+)_(\d+)$/);
        const shortMatch = fullMatch ? null : k.match(/_MP_(.+)_(\d+)$/);
        if (fullMatch) {
          const ky = Number(fullMatch[1]);
          const km = Number(fullMatch[2]);
          if (targetY && targetM && (ky !== targetY || km !== targetM)) return;
          if (!keyYear) { keyYear = ky; keyMonth = km; }
          const nik = String(fullMatch[3]).trim();
          const d = parseInt(fullMatch[4], 10);
          if (!rawParsed[nik]) rawParsed[nik] = {};
          rawParsed[nik][d] = res.data[k];
        } else if (shortMatch) {
          const nik = String(shortMatch[1]).trim();
          const d = parseInt(shortMatch[2], 10);
          if (!rawParsed[nik]) rawParsed[nik] = {};
          rawParsed[nik][d] = res.data[k];
        }
      });
    }

    const parsed = {};
    const activeNiks = [];
    let totalEntries = 0;

    if (rawParsed) {
      Object.keys(rawParsed).forEach(rawNik => {
        const nik = String(rawNik).trim();
        const days = rawParsed[rawNik];
        if (!nik || !days || typeof days !== 'object') return;
        const cleanDays = {};
        let nikCount = 0;
        Object.keys(days).forEach(d => {
          const val = days[d];
          if (val !== '' && val !== null && val !== undefined) {
            cleanDays[d] = val;
            nikCount++;
            totalEntries++;
          }
        });
        if (nikCount > 0) {
          parsed[nik] = cleanDays;
          activeNiks.push(nik);
        }
      });
    }

    return {
      parsed,
      activeNiks,
      totalEntries,
      year: (res && res.year ? Number(res.year) : null) || sheetYm.year || keyYear || null,
      month: (res && res.month ? Number(res.month) : null) || sheetYm.month || keyMonth || null,
      sheet: (res && res.sheet) || null
    };
  }

  function parseAchievementResponse(res, _expectedYear, _expectedMonth) {
    let rawParsed = null;
    const sheetYm = extractYearMonthFromSheetName(res && res.sheet);

    if (res && res.achievements && typeof res.achievements === 'object') {
      rawParsed = {
        OUTPUT: res.achievements.OUTPUT || res.achievements.output || {},
        WOS: res.achievements.WOS || res.achievements.wos || {},
        DOWNTIME: res.achievements.DOWNTIME || res.achievements.downtime || res.achievements.dt || {}
      };
    } else if (res && res.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
      rawParsed = { OUTPUT: {}, WOS: {}, DOWNTIME: {} };
      Object.keys(res.data).forEach(k => {
        const match = k.match(/_MP_(.+)_(\d+)$/);
        if (match) {
          const nik = String(match[1]).trim();
          const d = parseInt(match[2], 10);
          if (!rawParsed.OUTPUT[nik]) rawParsed.OUTPUT[nik] = {};
          if (!rawParsed.WOS[nik]) rawParsed.WOS[nik] = {};
          if (!rawParsed.DOWNTIME[nik]) rawParsed.DOWNTIME[nik] = {};
          if (res.data[k].output !== undefined) rawParsed.OUTPUT[nik][d] = res.data[k].output;
          if (res.data[k].wos !== undefined) rawParsed.WOS[nik][d] = res.data[k].wos;
          if (res.data[k].downtime !== undefined) rawParsed.DOWNTIME[nik][d] = res.data[k].downtime;
        }
      });
    }

    const parsed = { OUTPUT: {}, WOS: {}, DOWNTIME: {} };
    const activeNikSet = new Set();
    let totalEntries = 0;

    if (rawParsed) {
      ['OUTPUT', 'WOS', 'DOWNTIME'].forEach(metric => {
        const mObj = rawParsed[metric] || {};
        Object.keys(mObj).forEach(rawNik => {
          const nik = String(rawNik).trim();
          const days = mObj[rawNik];
          if (!nik || !days || typeof days !== 'object') return;
          const cleanDays = {};
          let nikCount = 0;
          Object.keys(days).forEach(d => {
            const val = days[d];
            if (val !== '' && val !== null && val !== undefined) {
              cleanDays[d] = val;
              nikCount++;
              totalEntries++;
            }
          });
          if (nikCount > 0) {
            parsed[metric][nik] = cleanDays;
            activeNikSet.add(nik);
          }
        });
      });
    }

    return {
      parsed,
      activeNiks: Array.from(activeNikSet),
      totalEntries,
      year: (res && res.year ? Number(res.year) : null) || sheetYm.year || null,
      month: (res && res.month ? Number(res.month) : null) || sheetYm.month || null,
      sheet: (res && res.sheet) || null
    };
  }

  function hasNonEmptyMonthData(type, line, year, month) {
    const canon = canonicalLineName(line) || line;
    if (type === 'attendance') {
      const a = loadMonthStore('attendance', canon, year, month, () => ({}));
      return Object.values(a || {}).some(days =>
        days && typeof days === 'object' && Object.values(days).some(v => v !== '' && v !== null && v !== undefined)
      );
    }
    const c = loadMonthStore('achievements', canon, year, month, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));
    return ['OUTPUT', 'WOS', 'DOWNTIME'].some(metric =>
      Object.values((c && c[metric]) || {}).some(days =>
        days && typeof days === 'object' && Object.values(days).some(v => v !== '' && v !== null && v !== undefined)
      )
    );
  }

  function replaceAttendanceStoreFromGsheets(line, year, month, parsed) {
    const canon = canonicalLineName(line) || line;
    const next = {};
    Object.keys(parsed || {}).forEach(rawNik => {
      const nik = String(rawNik).trim();
      if (!nik || !parsed[rawNik]) return;
      next[nik] = { ...parsed[rawNik] };
    });
    saveMonthStore('attendance', canon, year, month, next);
    return next;
  }

  function replaceAchievementStoreFromGsheets(line, year, month, parsed) {
    const canon = canonicalLineName(line) || line;
    const prev = loadMonthStore('achievements', canon, year, month, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));
    const next = { OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: (prev && prev.STATUS) || {} };
    if (canon === 'WIRE COLLECT') {
      if (parsed && parsed.OUTPUT) {
        const roster = loadAchievementLineRoster(canon);
        const shiftByNik = new Map();
        roster.forEach(mp => {
          const u = String(mp.nik || '').toUpperCase().trim();
          shiftByNik.set(u, mp.shift || '');
          const su = normalizeNikKey(u).toUpperCase();
          if (su) shiftByNik.set(su, mp.shift || '');
        });
        Object.keys(parsed.OUTPUT).forEach(rawKey => {
          const upper = String(rawKey || '').toUpperCase().trim();
          let targetKey = null;
          if (upper === 'WC_SHIFT_A' || upper.includes('SHIFT A')) targetKey = 'WC_SHIFT_A';
          else if (upper === 'WC_SHIFT_B' || upper.includes('SHIFT B')) targetKey = 'WC_SHIFT_B';
          else {
            const mpShift = (shiftByNik.get(upper) || shiftByNik.get(normalizeNikKey(upper).toUpperCase()) || '').toUpperCase();
            if (mpShift.includes('SHIFT A')) targetKey = 'WC_SHIFT_A';
            else if (mpShift.includes('SHIFT B')) targetKey = 'WC_SHIFT_B';
          }
          if (!targetKey) return;
          if (!next.OUTPUT[targetKey]) next.OUTPUT[targetKey] = {};
          Object.keys(parsed.OUTPUT[rawKey]).forEach(day => {
            const val = Number(parsed.OUTPUT[rawKey][day]);
            if (Number.isFinite(val)) {
              if (upper === 'WC_SHIFT_A' || upper === 'WC_SHIFT_B' || upper.includes('SHIFT ')) {
                next.OUTPUT[targetKey][day] = val;
              } else {
                next.OUTPUT[targetKey][day] = (Number(next.OUTPUT[targetKey][day]) || 0) + val;
              }
            }
          });
        });
      }
      saveMonthStore('achievements', canon, year, month, next);
      return next;
    }
    ['OUTPUT', 'WOS', 'DOWNTIME'].forEach(metric => {
      if (!parsed || !parsed[metric]) return;
      Object.keys(parsed[metric]).forEach(rawNik => {
        const nik = String(rawNik).trim();
        if (!nik || !parsed[metric][rawNik]) return;
        next[metric][nik] = { ...parsed[metric][rawNik] };
      });
    });
    saveMonthStore('achievements', canon, year, month, next);
    return next;
  }

  function mergeAttendanceStoreIntoLocal(line, year, month, parsed) {
    if (!parsed || Object.keys(parsed).length === 0) return;
    const canon = canonicalLineName(line) || line;
    const existing = loadMonthStore('attendance', canon, year, month, () => ({}));
    Object.keys(parsed).forEach(rawNik => {
      const nik = String(rawNik).trim();
      if (!nik || !parsed[rawNik]) return;
      if (!existing[nik]) existing[nik] = {};
      Object.assign(existing[nik], parsed[rawNik]);
    });
    saveMonthStore('attendance', canon, year, month, existing);
  }

  function mergeAchievementStoreIntoLocal(line, year, month, parsed) {
    if (!parsed) return;
    const canon = canonicalLineName(line) || line;
    const cur = loadMonthStore('achievements', canon, year, month, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));
    ['OUTPUT', 'WOS', 'DOWNTIME'].forEach(metric => {
      if (!parsed[metric]) return;
      if (!cur[metric]) cur[metric] = {};
      Object.keys(parsed[metric]).forEach(rawNik => {
        const nik = String(rawNik).trim();
        if (!nik || !parsed[metric][rawNik]) return;
        if (!cur[metric][nik]) cur[metric][nik] = {};
        Object.assign(cur[metric][nik], parsed[metric][rawNik]);
      });
    });
    saveMonthStore('achievements', canon, year, month, cur);
  }

  function getMasterPool() {
    try {
      const raw = safeGetItem(MASTER_POOL_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          const norm = arr.map(normalizeMpRecord);
          // If real GSheets MPs exist, exclude lingering demo MPs
          if (hasRealManpower(norm)) {
            return norm.filter(m => !isDemoNik(m.nik));
          }
          return norm;
        }
      }
    } catch (e) { /* ignore */ }
    return [];
  }

  function saveMasterPool(list) {
    let normalized = (list || []).map(normalizeMpRecord);
    if (hasRealManpower(normalized)) {
      normalized = normalized.filter(m => !isDemoNik(m.nik));
    }
    syncIdentities(normalized);
    try {
      safeSetItem(MASTER_POOL_KEY, JSON.stringify(normalized));
    } catch (e) { /* ignore */ }
    return normalized;
  }

  function loadLineRoster(activeLine) {
    const canon = canonicalLineName(activeLine) || activeLine;
    const absKey = `line_mp_abs_${canon}`;
    const unifiedKey = `line_mp_unified_${canon}`;
    const candidates = [absKey, unifiedKey, `line_mp_${canon}`];
    const master = getMasterPool();
    const masterHasReal = hasRealManpower(master);
    const excludedAbs = getExcludedMpKeys(canon, 'abs');

    for (const k of candidates) {
      try {
        const raw = safeGetItem(k);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            let norm = parsed.map(normalizeMpRecord);
            if (masterHasReal) {
              norm = norm.filter(m => !isDemoNik(m.nik));
            }
            if (excludedAbs.size > 0) {
              norm = norm.filter(m => !isMpExcludedFromModule(excludedAbs, m));
            }
            syncIdentities(norm);
            if (k !== absKey) {
              safeSetItem(absKey, JSON.stringify(norm));
            }
            return norm;
          }
        }
      } catch (e) { /* ignore */ }
    }

    // Fallback: derive from Master Pool if available
    if (master.length > 0) {
      const matched = master
        .filter(m => resolveMpCanonicalLine(m) === canon && !isMpExcludedFromModule(excludedAbs, m))
        .sort((a, b) => a.shift.localeCompare(b.shift) || a.name.localeCompare(b.name));
      if (matched.length > 0) {
        saveLineRoster(canon, matched);
        return matched;
      }
    }
    return [];
  }

  function saveLineRoster(activeLine, list) {
    const canon = canonicalLineName(activeLine) || activeLine;
    const norm = (list || []).map(normalizeMpRecord);
    syncIdentities(norm);
    const json = JSON.stringify(norm);
    try {
      safeSetItem(`line_mp_unified_${canon}`, json);
      safeSetItem(`line_mp_abs_${canon}`, json);
    } catch (e) { /* ignore */ }
    return norm;
  }

  /* ================= INDEPENDENT PER-MODULE MP EXCLUSIONS ================= */
  function excludedModuleKey(line, mod) {
    const canon = canonicalLineName(line) || line;
    return `mp_excluded_${mod === 'ach' ? 'ach' : 'abs'}_${canon}`;
  }

  function getExcludedMpKeys(line, mod) {
    try {
      const raw = safeGetItem(excludedModuleKey(line, mod));
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr.map(x => String(x || '').trim()).filter(Boolean));
      }
    } catch (_e) { /* ignore */ }
    return new Set();
  }

  function saveExcludedMpKeys(line, mod, set) {
    try {
      safeSetItem(excludedModuleKey(line, mod), JSON.stringify(Array.from(set)));
    } catch (_e) { /* ignore */ }
  }

  function isMpExcludedFromModule(excludedSet, mp) {
    if (!excludedSet || excludedSet.size === 0 || !mp) return false;
    const info = getIdentityInfo(mp);
    if (info.mpId && excludedSet.has(info.mpId)) return true;
    const candidates = [mp.nik, ...(info.allNiks || [])].filter(Boolean);
    for (let i = 0; i < candidates.length; i++) {
      const k = String(candidates[i]).trim();
      if (excludedSet.has(k) || excludedSet.has(normalizeNikKey(k))) return true;
    }
    return false;
  }

  function excludeMpFromModule(line, scope, nikOrMp) {
    const canon = canonicalLineName(line) || line;
    const mods = scope === 'both' ? ['abs', 'ach'] : [scope === 'ach' ? 'ach' : 'abs'];
    const mpObj = (nikOrMp && typeof nikOrMp === 'object') ? nikOrMp : { nik: String(nikOrMp || '').trim() };
    const info = getIdentityInfo(mpObj);
    const keysToAdd = new Set([mpObj.nik, normalizeNikKey(mpObj.nik), info.mpId, ...(info.allNiks || [])].filter(Boolean));

    mods.forEach(mod => {
      const set = getExcludedMpKeys(canon, mod);
      keysToAdd.forEach(k => set.add(k));
      saveExcludedMpKeys(canon, mod, set);
    });
  }

  function unexcludeMpFromModule(line, scope, nikOrMp) {
    const canon = canonicalLineName(line) || line;
    const mods = scope === 'both' ? ['abs', 'ach'] : [scope === 'ach' ? 'ach' : 'abs'];
    const mpObj = (nikOrMp && typeof nikOrMp === 'object') ? nikOrMp : { nik: String(nikOrMp || '').trim() };
    const info = getIdentityInfo(mpObj);
    const keysToRemove = new Set([mpObj.nik, normalizeNikKey(mpObj.nik), info.mpId, ...(info.allNiks || [])].filter(Boolean));
    (info.allNiks || []).forEach(n => keysToRemove.add(normalizeNikKey(n)));

    mods.forEach(mod => {
      const set = getExcludedMpKeys(canon, mod);
      let changed = false;
      keysToRemove.forEach(k => { if (set.delete(k)) changed = true; });
      if (changed) saveExcludedMpKeys(canon, mod, set);
    });
  }

  function loadAchievementLineRoster(activeLine) {
    const canon = canonicalLineName(activeLine) || activeLine;
    const achKey = `line_mp_ach_${canon}`;
    const master = getMasterPool();
    const masterHasReal = hasRealManpower(master);
    const excludedAch = getExcludedMpKeys(canon, 'ach');
    try {
      const raw = safeGetItem(achKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          let norm = parsed.map(normalizeMpRecord);
          if (masterHasReal) norm = norm.filter(m => !isDemoNik(m.nik));
          if (excludedAch.size > 0) norm = norm.filter(m => !isMpExcludedFromModule(excludedAch, m));
          syncIdentities(norm);
          return norm;
        }
      }
    } catch (_e) { /* ignore */ }
    const full = loadLineRoster(canon);
    const direct = full.filter(m => (m.proses || 'DIRECT').toUpperCase().trim() === 'DIRECT');
    const base = (direct.length > 0 ? direct : full).filter(m => !isMpExcludedFromModule(excludedAch, m));
    return base;
  }

  function saveAchievementLineRoster(activeLine, list) {
    const canon = canonicalLineName(activeLine) || activeLine;
    const norm = (list || []).map(normalizeMpRecord);
    syncIdentities(norm);
    try {
      safeSetItem(`line_mp_ach_${canon}`, JSON.stringify(norm));
    } catch (_e) { /* ignore */ }
    return norm;
  }

  /**
   * Reconciles a line's roster authoritatively against the latest Master Pool + any live GSheets NIKs
   * that actually have Attendance/Achievement data in this line:
   * - Respects independent per-module exclusions (Absensi vs Achievements)
   * - Removes stale demo MPs when real GSheets Master Pool is present
   * - Includes ALL MPs from Master Pool belonging to this line (directOnly optional for Achievement)
   * - Includes any non-excluded MP whose NIK has real data in extraActiveNiks (with leading-zero normalization)
   */
  function reconcileLineRosterWithMaster(activeLine, masterPool, extraActiveNiks, options) {
    const canon = canonicalLineName(activeLine) || activeLine;
    const opts = options || {};
    const directOnly = Boolean(opts.directOnly);
    const mod = directOnly ? 'ach' : 'abs';
    const excludedSet = getExcludedMpKeys(canon, mod);

    const pool = Array.isArray(masterPool) && masterPool.length > 0 ? masterPool : getMasterPool();
    const realPool = hasRealManpower(pool);

    const activeNikSet = new Set();
    (extraActiveNiks || []).forEach(n => {
      const s = String(n || '').trim();
      if (!s) return;
      activeNikSet.add(s);
      const sn = normalizeNikKey(s);
      if (sn) activeNikSet.add(sn);
    });

    const byKey = new Map();
    const poolByNik = new Map();
    const poolById = new Map();

    pool.forEach(mp => {
      if (!mp || !mp.nik) return;
      if (realPool && isDemoNik(mp.nik)) return;
      const info = getIdentityInfo(mp);
      const id = info.mpId || mp.nik;
      poolById.set(id, mp);
      poolByNik.set(mp.nik, mp);
      const sn = normalizeNikKey(mp.nik);
      if (sn && !poolByNik.has(sn)) poolByNik.set(sn, mp);
      (info.allNiks || []).forEach(n => {
        poolByNik.set(n, mp);
        const asn = normalizeNikKey(n);
        if (asn && !poolByNik.has(asn)) poolByNik.set(asn, mp);
      });
    });

    const addEntry = (mp) => {
      if (!mp || !mp.nik) return;
      if (isMpExcludedFromModule(excludedSet, mp)) return;
      const info = getIdentityInfo(mp);
      const key = info.mpId || mp.nik;
      if (!byKey.has(key)) {
        byKey.set(key, { ...mp, mpId: key });
      }
    };

    // 1. Authoritative Master Pool members belonging to this line
    const lineMembers = pool.filter(mp => {
      if (!mp || !mp.nik) return false;
      if (realPool && isDemoNik(mp.nik)) return false;
      return resolveMpCanonicalLine(mp) === canon;
    });

    const directMembers = directOnly
      ? lineMembers.filter(m => (m.proses || 'DIRECT').toUpperCase().trim() === 'DIRECT')
      : lineMembers;

    const baseMembers = (directOnly && directMembers.length > 0) ? directMembers : lineMembers;
    baseMembers.forEach(addEntry);

    // 2. Include ANY Master MP whose NIK actually has live GSheets data in this line!
    activeNikSet.forEach(nik => {
      const found = poolByNik.get(nik) || poolByNik.get(normalizeNikKey(nik));
      if (found) {
        addEntry(found);
      } else {
        const histMatch = lineMembers.find(m =>
          getAllNiksForMp(m).some(an => an === nik || normalizeNikKey(an) === normalizeNikKey(nik))
        );
        if (histMatch) {
          addEntry(histMatch);
        }
      }
    });

    // 3. Preserve previously-added real MPs (unless excluded from this module)
    if (opts.previousList && Array.isArray(opts.previousList)) {
      opts.previousList.forEach(localMp => {
        if (!localMp || !localMp.nik) return;
        if (realPool && isDemoNik(localMp.nik)) return;
        if (isMpExcludedFromModule(excludedSet, localMp)) return;
        const info = getIdentityInfo(localMp);
        const found = poolByNik.get(localMp.nik) || poolByNik.get(normalizeNikKey(localMp.nik)) || poolById.get(info.mpId);
        if (found) {
          const foundLine = resolveMpCanonicalLine(found);
          const hasData = getAllNiksForMp(found).some(n => activeNikSet.has(n) || activeNikSet.has(normalizeNikKey(n)));
          const isDirect = (found.proses || 'DIRECT').toUpperCase().trim() === 'DIRECT';
          if (foundLine === canon && (!directOnly || isDirect || hasData)) {
            addEntry({ ...found, shift: found.shift || localMp.shift });
          } else if (hasData) {
            addEntry(found);
          }
        }
      });
    }

    const sorted = Array.from(byKey.values()).sort((a, b) =>
      (a.shift || '').localeCompare(b.shift || '') || (a.name || '').localeCompare(b.name || '')
    );

    if (directOnly) {
      if (lineMembers.length > 0 && !safeGetItem(`line_mp_abs_${canon}`)) {
        const excludedAbs = getExcludedMpKeys(canon, 'abs');
        const sortedFull = lineMembers
          .filter(m => !isMpExcludedFromModule(excludedAbs, m))
          .sort((a, b) => (a.shift || '').localeCompare(b.shift || '') || (a.name || '').localeCompare(b.name || ''));
        saveLineRoster(canon, sortedFull);
      }
      return saveAchievementLineRoster(canon, sorted);
    }

    return saveLineRoster(canon, sorted);
  }

  function reconcileAllLineRostersFromMaster(masterPool) {
    const pool = Array.isArray(masterPool) && masterPool.length > 0 ? masterPool : getMasterPool();
    const counts = {};
    ALL_LINES.forEach(line => {
      const full = reconcileLineRosterWithMaster(line, pool, [], { directOnly: false });
      reconcileLineRosterWithMaster(line, pool, [], { directOnly: true });
      counts[line] = full.length;
    });
    return counts;
  }

  /**
   * Full resync across Google Sheets Master DB AND all 8 production lines'
   * Attendance & Achievement sheets (fetched in safe 2-line batches to avoid GAS throttling).
   */
  async function syncAllLinesFromGsheets(onProgress) {
    const progress = typeof onProgress === 'function' ? onProgress : () => {};
    const totalSteps = ALL_LINES.length + 1;

    progress({ step: 0, total: totalSteps, phase: 'master', message: 'Menarik Master Database MP dari Google Sheets...' });
    const master = await fetchMasterManpowerFromGsheets();
    reconcileAllLineRostersFromMaster(master);

    progress({
      step: 1,
      total: totalSteps,
      phase: 'master_done',
      masterCount: master.length,
      message: `Master MP termuat (${master.length} MP). Menarik data Absensi & Achievement 8 Line...`
    });

    const lineReports = [];
    let completedLines = 0;

    async function syncSingleLine(line) {
      let absRes = null;
      try {
        absRes = await gsheetGet('abs', { action: 'getAttendance', line }, DEFAULT_GSHEET_ABS_URL);
      } catch (_e) { absRes = null; }
      const absParsed = parseAttendanceResponse(absRes);

      const discoveredY = absParsed.year || (getActiveGsheetMonth(line)?.year) || new Date().getFullYear();
      const discoveredM = absParsed.month || (getActiveGsheetMonth(line)?.month) || (new Date().getMonth() + 1);

      let achRes = null;
      try {
        achRes = await gsheetGet('ach', { action: 'getAchievements', year: discoveredY, month: discoveredM, line }, DEFAULT_GSHEET_ACH_URL);
      } catch (_e) { achRes = null; }
      let achParsed = parseAchievementResponse(achRes, discoveredY, discoveredM);

      if (achParsed.totalEntries === 0) {
        try {
          const achFbRes = await gsheetGet('ach', { action: 'getAchievements', line }, DEFAULT_GSHEET_ACH_URL);
          const achFbParsed = parseAchievementResponse(achFbRes);
          if (achFbParsed.totalEntries > 0) achParsed = achFbParsed;
        } catch (_e) { /* ignore */ }
      }

      const finalY = absParsed.year || achParsed.year || discoveredY;
      const finalM = absParsed.month || achParsed.month || discoveredM;

      if (absRes && (absParsed.totalEntries > 0 || absRes.status === 'success' || absRes.data || absRes.attendance)) {
        replaceAttendanceStoreFromGsheets(line, finalY, finalM, absParsed.parsed);
      }
      if (achRes && (achParsed.totalEntries > 0 || achRes.success || achRes.achievements)) {
        replaceAchievementStoreFromGsheets(line, finalY, finalM, achParsed.parsed);
      }
      if (absParsed.totalEntries > 0 || achParsed.totalEntries > 0) {
        setActiveGsheetMonth(line, finalY, finalM);
      }

      // Reconcile both Attendance & Achievement rosters including any active NIKs returned by GSheets
      const fullRoster = reconcileLineRosterWithMaster(line, master, absParsed.activeNiks, { directOnly: false });
      const achRoster = reconcileLineRosterWithMaster(line, master, achParsed.activeNiks, { directOnly: true });

      completedLines++;
      const report = {
        line,
        mpCount: fullRoster.length,
        achMpCount: achRoster.length,
        activeYear: finalY,
        activeMonth: finalM,
        absEntries: absParsed.totalEntries,
        absNiks: absParsed.activeNiks.length,
        achEntries: achParsed.totalEntries,
        achNiks: achParsed.activeNiks.length
      };
      progress({
        step: 1 + completedLines,
        total: totalSteps,
        phase: 'line',
        line,
        masterCount: master.length,
        report,
        message: `Sync ${completedLines}/${ALL_LINES.length}: Line ${line} (${absParsed.totalEntries} abs · ${achParsed.totalEntries} ach)`
      });
      return report;
    }

    // Fetch 2 lines concurrently so Google Apps Script responds reliably without throttling
    for (let i = 0; i < ALL_LINES.length; i += 2) {
      const batch = ALL_LINES.slice(i, i + 2);
      const results = await Promise.all(batch.map(syncSingleLine));
      results.forEach(r => lineReports.push(r));
    }

    const totalAbsEntries = lineReports.reduce((s, r) => s + r.absEntries, 0);
    const totalAchEntries = lineReports.reduce((s, r) => s + r.achEntries, 0);

    await broadcastSyncSignal({
      triggeredBy: 'Full Sync GSheets',
      totalMp: master.length,
      changes: { fullResync: true, totalAbsEntries, totalAchEntries }
    }).catch(() => {});

    return {
      masterCount: master.length,
      totalAbsEntries,
      totalAchEntries,
      lines: lineReports
    };
  }

  /**
   * Force Refresh cepat langsung dari Google Sheets untuk 1 Line pada bulan yang sedang difilter saja,
   * lalu menimpa (overwrite) cache di session login.
   */
  async function forceRefreshLineFromGsheets(lineName, targetYear, targetMonth, options) {
    const canon = canonicalLineName(lineName) || lineName;
    if (!canon) throw new Error('Nama line tidak valid.');

    const opts = options || {};
    const scope = (opts.module === 'abs' || opts.module === 'ach') ? opts.module : 'both';
    const now = new Date();
    const cachedActive = getActiveGsheetMonth(canon);
    const reqY = Number(targetYear) || (cachedActive && cachedActive.year) || now.getFullYear();
    const reqM = Number(targetMonth) || (cachedActive && cachedActive.month) || (now.getMonth() + 1);
    const forceOpts = { force: true };

    const existingMaster = getMasterPool();
    const needMaster = Boolean(opts.includeMaster) || !Array.isArray(existingMaster) || existingMaster.length === 0;

    const tasks = [];
    const masterIdx = needMaster ? tasks.push(
      fetchMasterManpowerFromGsheets(forceOpts).catch(err => {
        if (err && err.htmlError) throw err;
        return existingMaster;
      })
    ) - 1 : -1;

    const needAbs = scope === 'both' || scope === 'abs' || scope === 'ach';
    const needAch = scope === 'both' || scope === 'ach';

    const absIdx = needAbs ? tasks.push(
      gsheetGet('abs', { action: 'getAttendance', year: reqY, month: reqM, line: canon }, DEFAULT_GSHEET_ABS_URL, forceOpts)
    ) - 1 : -1;

    const achIdx = needAch ? tasks.push(
      gsheetGet('ach', { action: 'getAchievements', year: reqY, month: reqM, line: canon }, DEFAULT_GSHEET_ACH_URL, forceOpts)
    ) - 1 : -1;

    const targetTask = (global.FirebaseTargetSync && typeof global.FirebaseTargetSync.fetchLineTarget === 'function')
      ? global.FirebaseTargetSync.fetchLineTarget(canon, { forceServer: true }).catch(() => null)
      : Promise.resolve(null);

    const [results, cloudTarget] = await Promise.all([
      Promise.all(tasks),
      targetTask
    ]);
    const masterList = masterIdx >= 0 && Array.isArray(results[masterIdx]) ? results[masterIdx] : existingMaster;
    const absRes = absIdx >= 0 ? results[absIdx] : null;
    const achRes = achIdx >= 0 ? results[achIdx] : null;

    if (cloudTarget && cloudTarget.exists) {
      const normalizedTarget = {
        main: cloudTarget.main || {},
        matrix: cloudTarget.matrix || {}
      };
      safeSetItem(`target_proses_${canon}`, JSON.stringify(normalizedTarget));
    }

    const absParsed = absRes ? parseAttendanceResponse(absRes, reqY, reqM) : { parsed: {}, activeNiks: [], totalEntries: 0 };
    const achParsed = achRes ? parseAchievementResponse(achRes, reqY, reqM) : { parsed: { OUTPUT: {}, WOS: {}, DOWNTIME: {} }, activeNiks: [], totalEntries: 0 };

    const finalY = absParsed.year || achParsed.year || reqY;
    const finalM = absParsed.month || achParsed.month || reqM;

    const validAbs = Boolean(absRes && (absRes.status === 'success' || absRes.data || absRes.attendance || absParsed.totalEntries > 0));
    const validAch = Boolean(achRes && (achRes.success || achRes.achievements || achRes.data || achParsed.totalEntries > 0));

    let nextAttStore = loadMonthStore('attendance', canon, finalY, finalM, () => ({}));
    if (needAbs && validAbs) {
      safeRemoveItem(monthKey('attendance', canon, finalY, finalM));
      nextAttStore = replaceAttendanceStoreFromGsheets(canon, finalY, finalM, absParsed.parsed);
    }

    let nextAchStore = loadMonthStore('achievements', canon, finalY, finalM, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));
    if (needAch && validAch) {
      safeRemoveItem(monthKey('achievements', canon, finalY, finalM));
      nextAchStore = replaceAchievementStoreFromGsheets(canon, finalY, finalM, achParsed.parsed);
    }

    setActiveGsheetMonth(canon, finalY, finalM);

    const safeMaster = Array.isArray(masterList) ? masterList : [];
    const lineRoster = safeMaster.length > 0
      ? reconcileLineRosterWithMaster(canon, safeMaster, absParsed.activeNiks, { directOnly: false })
      : loadLineRoster(canon);
    const achRoster = safeMaster.length > 0
      ? reconcileLineRosterWithMaster(canon, safeMaster, achParsed.activeNiks, { directOnly: true })
      : loadAchievementLineRoster(canon);

    return {
      ok: true,
      line: canon,
      year: finalY,
      month: finalM,
      masterCount: safeMaster.length,
      masterPool: safeMaster,
      absEntries: absParsed.totalEntries,
      achEntries: achParsed.totalEntries,
      lineRoster,
      achRoster,
      attendanceStore: nextAttStore,
      achievementStore: nextAchStore,
      targetConfig: (cloudTarget && cloudTarget.exists) ? { main: cloudTarget.main || {}, matrix: cloudTarget.matrix || {} } : null
    };
  }

  const _syncedLineMonthsSession = new Set();

  /**
   * Ensures that Master Manpower and all requested (lines x year/month) Attendance + Achievement
   * tabs are fetched from Google Sheets and cached into sessionStorage.
   * Used by Resume Laporan, Dossier Terpadu, and multi-month views.
   */
  async function ensureLineMonthsFromGsheets(lines, yearMonths, options) {
    const opts = options || {};
    const force = Boolean(opts.force);
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    const targetLines = (Array.isArray(lines) && lines.length > 0 ? lines : ALL_LINES)
      .map(l => canonicalLineName(l) || l)
      .filter(Boolean);

    const ymList = [];
    const seenYm = new Set();
    (Array.isArray(yearMonths) ? yearMonths : []).forEach(item => {
      const y = Number(item && item.year);
      const m = Number(item && item.month);
      if (y >= 2020 && m >= 1 && m <= 12) {
        const k = `${y}_${pad2(m)}`;
        if (!seenYm.has(k)) {
          seenYm.add(k);
          ymList.push({ year: y, month: m, key: k });
        }
      }
    });

    if (ymList.length === 0) {
      const now = new Date();
      const active = getActiveGsheetMonth(targetLines[0]) || { year: now.getFullYear(), month: now.getMonth() + 1 };
      ymList.push({ year: active.year, month: active.month, key: `${active.year}_${pad2(active.month)}` });
    }

    let master = getMasterPool();
    if (force || !hasRealManpower(master)) {
      try {
        if (onProgress) onProgress({ phase: 'master', message: 'Menarik Master Database MP dari Google Sheets...' });
        const pulled = await fetchMasterManpowerFromGsheets({ force: true });
        if (Array.isArray(pulled) && pulled.length > 0) {
          master = pulled;
          reconcileAllLineRostersFromMaster(master);
        }
      } catch (_e) { /* keep existing master */ }
    }

    const jobs = [];
    targetLines.forEach(line => {
      ymList.forEach(ym => {
        const cacheKey = `${line}__${ym.year}_${pad2(ym.month)}`;
        const hasLocal = hasNonEmptyMonthData('attendance', line, ym.year, ym.month) ||
                         hasNonEmptyMonthData('achievements', line, ym.year, ym.month);
        if (force || (!_syncedLineMonthsSession.has(cacheKey) && !hasLocal)) {
          jobs.push({ line, year: ym.year, month: ym.month, cacheKey });
        }
      });
    });

    if (jobs.length === 0) {
      return { ok: true, fetchedJobs: 0, masterCount: master.length };
    }

    let completed = 0;
    let totalAbs = 0;
    let totalAch = 0;

    async function runJob(job) {
      const [absRes, achRes] = await Promise.all([
        gsheetGet('abs', { action: 'getAttendance', year: job.year, month: job.month, line: job.line }, DEFAULT_GSHEET_ABS_URL, { force })
          .catch(() => null),
        gsheetGet('ach', { action: 'getAchievements', year: job.year, month: job.month, line: job.line }, DEFAULT_GSHEET_ACH_URL, { force })
          .catch(() => null)
      ]);

      const absP = parseAttendanceResponse(absRes, job.year, job.month);
      const achP = parseAchievementResponse(achRes, job.year, job.month);

      if (absRes && (absP.totalEntries > 0 || absRes.status === 'success' || absRes.data || absRes.attendance)) {
        replaceAttendanceStoreFromGsheets(job.line, job.year, job.month, absP.parsed);
      }
      if (achRes && (achP.totalEntries > 0 || achRes.success || achRes.achievements || achRes.data)) {
        replaceAchievementStoreFromGsheets(job.line, job.year, job.month, achP.parsed);
      }

      if (absP.totalEntries > 0 || achP.totalEntries > 0) {
        setActiveGsheetMonth(job.line, job.year, job.month);
      }
      if (master.length > 0 && (absP.activeNiks.length > 0 || achP.activeNiks.length > 0)) {
        reconcileLineRosterWithMaster(job.line, master, absP.activeNiks, { directOnly: false });
        reconcileLineRosterWithMaster(job.line, master, achP.activeNiks, { directOnly: true });
      }

      _syncedLineMonthsSession.add(job.cacheKey);
      totalAbs += absP.totalEntries;
      totalAch += achP.totalEntries;
      completed++;
      if (onProgress) {
        onProgress({
          phase: 'month',
          completed,
          total: jobs.length,
          line: job.line,
          year: job.year,
          month: job.month,
          message: `Menarik GSheets (${completed}/${jobs.length}): ${job.line} · ${MONTH_SHORT[job.month - 1]} ${job.year}`
        });
      }
    }

    // Run 3 jobs concurrently to keep Google Apps Script fast and responsive
    for (let i = 0; i < jobs.length; i += 3) {
      const batch = jobs.slice(i, i + 3);
      await Promise.all(batch.map(runJob));
    }

    return {
      ok: true,
      fetchedJobs: jobs.length,
      masterCount: master.length,
      totalAbs,
      totalAch
    };
  }

  /* ================= TRANSFER LOG & NON-DESTRUCTIVE MIGRATION ================= */
  function loadTransferLog() {
    try {
      const raw = safeGetItem(TRANSFER_LOG_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (e) { /* ignore */ }
    return [];
  }

  function saveTransferLog(logs) {
    try {
      safeSetItem(TRANSFER_LOG_KEY, JSON.stringify((logs || []).slice(-300)));
    } catch (e) { /* ignore */ }
  }

  function recordTransfer(entry) {
    const logs = loadTransferLog();
    logs.push({
      id: `TRF_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...entry
    });
    saveTransferLog(logs);
  }

  const MIGRATION_AUDIT_KEY = 'mp_migration_audit_v1';

  function loadMigrationAuditLog() {
    try {
      const raw = safeGetItem(MIGRATION_AUDIT_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (_e) { /* ignore */ }
    return [];
  }

  function saveMigrationAuditLog(list) {
    try {
      safeSetItem(MIGRATION_AUDIT_KEY, JSON.stringify((list || []).slice(-400)));
    } catch (_e) { /* ignore */ }
  }

  function countMpRecordsInLine(mp, lineName) {
    const fromLine = canonicalLineName(lineName);
    if (!fromLine) return { attendanceDays: 0, achievementDays: 0 };
    const allNiks = getAllNiksForMp(mp);
    if (allNiks.length === 0) return { attendanceDays: 0, achievementDays: 0 };

    let attendanceDays = 0;
    let achievementDays = 0;

    listStoredMonths('attendance', fromLine).forEach(({ year, month }) => {
      const src = loadMonthStore('attendance', fromLine, year, month, () => ({}));
      allNiks.forEach(nik => {
        if (src[nik] && typeof src[nik] === 'object') {
          attendanceDays += Object.values(src[nik]).filter(v => v !== '' && v !== null && v !== undefined).length;
        }
      });
    });

    listStoredMonths('achievements', fromLine).forEach(({ year, month }) => {
      const src = loadMonthStore('achievements', fromLine, year, month, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));
      const outMap = src.OUTPUT || {};
      allNiks.forEach(nik => {
        if (outMap[nik] && typeof outMap[nik] === 'object') {
          achievementDays += Object.values(outMap[nik]).filter(v => v !== '' && v !== null && v !== undefined).length;
        }
      });
    });

    return { attendanceDays, achievementDays };
  }

  function queueSyncConflicts(prevList, nextList, sourceLabel) {
    const prevByKey = new Map();
    (prevList || []).forEach(mp => {
      const info = getIdentityInfo(mp);
      const key = info.mpId || mp.nik;
      prevByKey.set(key, {
        mp,
        line: resolveMpCanonicalLine(mp),
        section: mp.section || '-'
      });
    });

    // Also include stored line rosters in case previous master was already updated
    ALL_LINES.forEach(line => {
      readStoredLineRosterRaw(line).forEach(mp => {
        const info = getIdentityInfo(mp);
        const key = info.mpId || mp.nik;
        if (!prevByKey.has(key)) {
          prevByKey.set(key, { mp, line, section: mp.section || '-' });
        }
      });
    });

    const auditList = loadMigrationAuditLog();
    const addedConflicts = [];

    (nextList || []).forEach(mp => {
      const norm = normalizeMpRecord(mp);
      const info = getIdentityInfo(norm);
      const key = info.mpId || norm.nik;
      const prev = prevByKey.get(key);
      if (!prev) return;

      const toLine = resolveMpCanonicalLine(norm);
      const toSection = norm.section || '-';
      const lineChanged = Boolean(prev.line && toLine && prev.line !== toLine);
      const secChanged = prev.section !== toSection;

      if (!lineChanged && !secChanged) return;

      // Avoid duplicating an identical PENDING conflict
      const dupPending = auditList.some(a =>
        a.status === 'PENDING' &&
        (a.mpId === key || a.nik === norm.nik) &&
        a.fromLine === prev.line &&
        a.toLine === toLine &&
        a.fromSection === prev.section &&
        a.toSection === toSection
      );
      if (dupPending) return;

      const impact = countMpRecordsInLine(norm, prev.line);
      const entry = {
        id: `AUD_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
        mpId: key,
        nik: norm.nik,
        name: norm.name,
        shift: norm.shift,
        conflictType: lineChanged && secChanged ? 'LINE_AND_SECTION' : (lineChanged ? 'LINE_CHANGE' : 'SECTION_CHANGE'),
        fromLine: prev.line,
        toLine: toLine || prev.line,
        fromSection: prev.section,
        toSection,
        source: sourceLabel || 'Distribusi MP',
        estimatedAttDays: impact.attendanceDays,
        estimatedAchDays: impact.achievementDays,
        status: 'PENDING',
        reviewedAt: null,
        migratedAttDays: 0,
        migratedAchDays: 0
      };
      auditList.push(entry);
      addedConflicts.push(entry);
    });

    if (addedConflicts.length > 0) {
      saveMigrationAuditLog(auditList);
    }
    return addedConflicts;
  }

  function approveMigrationAuditItem(auditId) {
    const auditList = loadMigrationAuditLog();
    const item = auditList.find(a => a.id === auditId);
    if (!item || item.status !== 'PENDING') return null;

    const master = getMasterPool();
    let targetMp = master.find(m => m.nik === item.nik || getIdentityInfo(m).mpId === item.mpId);
    if (!targetMp) {
      targetMp = normalizeMpRecord({ nik: item.nik, name: item.name, line: item.toLine, section: item.toSection, shift: item.shift || 'Shift A' });
    }

    let moved = { movedAttendanceDays: 0, movedAchievementDays: 0 };
    if (item.fromLine && item.toLine && item.fromLine !== item.toLine) {
      moved = migrateMpRecordsAcrossLines(targetMp, item.fromLine, item.toLine);

      // Update old and new line rosters safely
      const oldRoster = readStoredLineRosterRaw(item.fromLine).filter(m => m.nik !== item.nik && getIdentityInfo(m).mpId !== item.mpId);
      saveLineRoster(item.fromLine, oldRoster);

      const newRoster = readStoredLineRosterRaw(item.toLine).filter(m => m.nik !== item.nik && getIdentityInfo(m).mpId !== item.mpId);
      newRoster.push({ ...targetMp, line: item.toLine, section: item.toSection, explicitLine: true });
      saveLineRoster(item.toLine, newRoster);

      recordTransfer({
        type: 'LINE_TRANSFER',
        mpId: item.mpId,
        nik: item.nik,
        name: item.name,
        fromLine: item.fromLine,
        toLine: item.toLine,
        fromSection: item.fromSection,
        toSection: item.toSection,
        movedAttendanceDays: moved.movedAttendanceDays,
        movedAchievementDays: moved.movedAchievementDays,
        approvedViaAudit: true
      });
    } else if (item.fromSection !== item.toSection) {
      const roster = readStoredLineRosterRaw(item.toLine).map(m =>
        (m.nik === item.nik || getIdentityInfo(m).mpId === item.mpId)
          ? { ...m, section: item.toSection }
          : m
      );
      if (roster.length > 0) saveLineRoster(item.toLine, roster);

      recordTransfer({
        type: 'SECTION_TRANSFER',
        mpId: item.mpId,
        nik: item.nik,
        name: item.name,
        line: item.toLine,
        fromSection: item.fromSection,
        toSection: item.toSection,
        approvedViaAudit: true
      });
    }

    // Ensure master pool reflects approved Line/Section
    const updatedMaster = master.map(m =>
      (m.nik === item.nik || getIdentityInfo(m).mpId === item.mpId)
        ? normalizeMpRecord({ ...m, line: item.toLine, section: item.toSection, explicitLine: true })
        : m
    );
    saveMasterPool(updatedMaster);

    item.status = 'APPROVED';
    item.reviewedAt = new Date().toISOString();
    item.migratedAttDays = moved.movedAttendanceDays;
    item.migratedAchDays = moved.movedAchievementDays;
    saveMigrationAuditLog(auditList);
    return item;
  }

  function rejectMigrationAuditItem(auditId) {
    const auditList = loadMigrationAuditLog();
    const item = auditList.find(a => a.id === auditId);
    if (!item || item.status !== 'PENDING') return null;

    item.status = 'REJECTED';
    item.reviewedAt = new Date().toISOString();
    saveMigrationAuditLog(auditList);
    return item;
  }

  function getMpTransfers(mp) {
    const info = getIdentityInfo(mp);
    const niks = new Set(getAllNiksForMp(mp));
    return loadTransferLog().filter(t =>
      (info.mpId && t.mpId === info.mpId) ||
      (t.nik && niks.has(t.nik))
    );
  }

  /**
   * Moves an MP's attendance & achievement records from oldLine to newLine
   * WITHOUT overwriting any existing data in newLine and WITHOUT touching other MPs.
   */
  function migrateMpRecordsAcrossLines(mp, oldLine, newLine) {
    const fromLine = canonicalLineName(oldLine);
    const toLine = canonicalLineName(newLine);
    if (!fromLine || !toLine || fromLine === toLine) return { movedAttendanceDays: 0, movedAchievementDays: 0 };

    const allNiks = getAllNiksForMp(mp);
    if (allNiks.length === 0) return { movedAttendanceDays: 0, movedAchievementDays: 0 };

    let movedAttendanceDays = 0;
    let movedAchievementDays = 0;

    // 1. Move Attendance month stores
    const attMonths = listStoredMonths('attendance', fromLine);
    attMonths.forEach(({ year, month }) => {
      const src = loadMonthStore('attendance', fromLine, year, month, () => ({}));
      const dst = loadMonthStore('attendance', toLine, year, month, () => ({}));
      let srcChanged = false;
      let dstChanged = false;

      allNiks.forEach(nik => {
        if (src[nik] && typeof src[nik] === 'object') {
          if (!dst[nik]) dst[nik] = {};
          Object.keys(src[nik]).forEach(dayKey => {
            if (dst[nik][dayKey] === undefined || dst[nik][dayKey] === '') {
              dst[nik][dayKey] = src[nik][dayKey];
              dstChanged = true;
              movedAttendanceDays++;
            }
          });
          delete src[nik];
          srcChanged = true;
        }
      });

      if (dstChanged) saveMonthStore('attendance', toLine, year, month, dst);
      if (srcChanged) saveMonthStore('attendance', fromLine, year, month, src);
    });

    // 2. Move Achievements month stores
    const achMonths = listStoredMonths('achievements', fromLine);
    const metrics = ['OUTPUT', 'WOS', 'DOWNTIME', 'STATUS'];
    achMonths.forEach(({ year, month }) => {
      const src = loadMonthStore('achievements', fromLine, year, month, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));
      const dst = loadMonthStore('achievements', toLine, year, month, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));
      let srcChanged = false;
      let dstChanged = false;

      metrics.forEach(metric => {
        if (!src[metric]) src[metric] = {};
        if (!dst[metric]) dst[metric] = {};
        allNiks.forEach(nik => {
          if (src[metric][nik] && typeof src[metric][nik] === 'object') {
            if (!dst[metric][nik]) dst[metric][nik] = {};
            Object.keys(src[metric][nik]).forEach(dayKey => {
              if (dst[metric][nik][dayKey] === undefined || dst[metric][nik][dayKey] === '') {
                dst[metric][nik][dayKey] = src[metric][nik][dayKey];
                dstChanged = true;
                if (metric === 'OUTPUT') movedAchievementDays++;
              }
            });
            delete src[metric][nik];
            srcChanged = true;
          }
        });
      });

      if (dstChanged) saveMonthStore('achievements', toLine, year, month, dst);
      if (srcChanged) saveMonthStore('achievements', fromLine, year, month, src);
    });

    return { movedAttendanceDays, movedAchievementDays };
  }

  function readStoredLineRosterRaw(line) {
    const canon = canonicalLineName(line) || line;
    const candidates = [`line_mp_unified_${canon}`, `line_mp_${canon}`, `line_mp_abs_${canon}`];
    for (const k of candidates) {
      try {
        const raw = safeGetItem(k);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed.map(normalizeMpRecord);
        }
      } catch (e) { /* ignore */ }
    }
    return [];
  }

  /**
   * Validates ALL 8 lines against the latest Master DB:
   * - Detects MP line transfers, moves roster membership & historical data without overwriting
   * - Detects MP section/shift/name/joinDate/proses updates in place without touching existing data
   * - Updates BOTH Absensi (line_mp_abs_*) AND Achievements (line_mp_ach_*) rosters for all 8 lines
   * - Detects NIK changes via identity registry without losing records
   */
  function validateAndMigrateAllLines(latestMasterList) {
    const summary = {
      movedLine: [],
      movedSection: [],
      added: [],
      removed: [],
      migratedDays: 0
    };

    // 1. Capture PREVIOUS locations from stored line rosters & previous master pool BEFORE overwriting Master Pool
    const prevLocationByMpId = {};

    const prevMaster = getMasterPool();
    prevMaster.forEach(mp => {
      const info = getIdentityInfo(mp);
      const key = info.mpId || mp.nik;
      const canon = resolveMpCanonicalLine(mp);
      if (canon && ALL_LINES.includes(canon)) {
        prevLocationByMpId[key] = { line: canon, section: mp.section, shift: mp.shift, proses: mp.proses || 'DIRECT', mp };
      }
    });

    ALL_LINES.forEach(line => {
      const roster = readStoredLineRosterRaw(line);
      roster.forEach(mp => {
        const info = getIdentityInfo(mp);
        const key = info.mpId || mp.nik;
        if (!prevLocationByMpId[key]) {
          prevLocationByMpId[key] = { line, section: mp.section, shift: mp.shift, proses: mp.proses || 'DIRECT', mp };
        }
      });
    });

    // 2. Now persist latest master pool & sync identities
    const master = saveMasterPool(latestMasterList);

    // Group master list by canonical line
    const newRosterByLine = {};
    ALL_LINES.forEach(line => { newRosterByLine[line] = []; });
    const activeMpIdsInMaster = new Set();

    master.forEach(mp => {
      const targetLine = resolveMpCanonicalLine(mp);
      const validTarget = Boolean(targetLine && ALL_LINES.includes(targetLine));
      const info = getIdentityInfo(mp);
      const key = info.mpId || mp.nik;
      activeMpIdsInMaster.add(key);

      const prev = prevLocationByMpId[key];
      const nextProses = String(mp.proses || mp.kategori || 'DIRECT').toUpperCase().trim() || 'DIRECT';

      if (prev) {
        if (validTarget && prev.line !== targetLine) {
          // MP moved to a different Line -> clear old exclusions on target line & move data cleanly
          unexcludeMpFromModule(targetLine, 'both', mp);
          const res = migrateMpRecordsAcrossLines(mp, prev.line, targetLine);
          summary.migratedDays += (res.movedAttendanceDays + res.movedAchievementDays);
          const item = {
            mpId: key,
            nik: mp.nik,
            name: mp.name,
            fromLine: prev.line,
            toLine: targetLine,
            fromSection: prev.section,
            toSection: mp.section,
            movedAttendanceDays: res.movedAttendanceDays,
            movedAchievementDays: res.movedAchievementDays
          };
          summary.movedLine.push(item);
          recordTransfer({ type: 'LINE_TRANSFER', ...item });
        } else if (validTarget && prev.section !== mp.section) {
          const item = {
            mpId: key,
            nik: mp.nik,
            name: mp.name,
            line: targetLine || prev.line,
            fromSection: prev.section,
            toSection: mp.section
          };
          summary.movedSection.push(item);
          recordTransfer({ type: 'SECTION_TRANSFER', ...item });
        }

        // If proses changed from INDIRECT -> DIRECT in Master DB / GSheets, unexclude from Achievements automatically
        if (validTarget && prev.proses && prev.proses !== nextProses) {
          if (nextProses === 'DIRECT') {
            unexcludeMpFromModule(targetLine, 'ach', mp);
          } else if (nextProses === 'INDIRECT') {
            excludeMpFromModule(targetLine, 'ach', mp);
          }
        }
      } else if (validTarget) {
        summary.added.push({ nik: mp.nik, name: mp.name, line: targetLine, section: mp.section });
      }

      if (validTarget && newRosterByLine[targetLine]) {
        newRosterByLine[targetLine].push({ ...mp, line: targetLine, proses: nextProses, kategori: nextProses, mpId: info.mpId });
      }
    });

    // Track removed MPs (still do NOT wipe their historical records)
    Object.keys(prevLocationByMpId).forEach(key => {
      if (!activeMpIdsInMaster.has(key)) {
        const prev = prevLocationByMpId[key];
        summary.removed.push({ nik: prev.mp.nik, name: prev.mp.name, line: prev.line });
      }
    });

    // Save updated Absensi AND Achievements rosters for all 8 lines
    ALL_LINES.forEach(line => {
      const excludedAbs = getExcludedMpKeys(line, 'abs');
      const excludedAch = getExcludedMpKeys(line, 'ach');

      const sortedAbs = newRosterByLine[line]
        .filter(m => !isMpExcludedFromModule(excludedAbs, m))
        .sort((a, b) => (a.shift || '').localeCompare(b.shift || '') || (a.name || '').localeCompare(b.name || ''));
      saveLineRoster(line, sortedAbs);

      const sortedAch = newRosterByLine[line]
        .filter(m => {
          const isDirect = String(m.proses || m.kategori || 'DIRECT').toUpperCase().trim() === 'DIRECT';
          return isDirect && !isMpExcludedFromModule(excludedAch, m);
        })
        .sort((a, b) => (a.shift || '').localeCompare(b.shift || '') || (a.name || '').localeCompare(b.name || ''));
      saveAchievementLineRoster(line, sortedAch);
    });

    return summary;
  }

  /* ================= UNASSIGNED MP ALERTS (KELUARKAN DARI LINE -> DISTRIBUSI MP) ================= */
  function getUnassignedAlertKey(nikOrMp) {
    const rawNik = (nikOrMp && typeof nikOrMp === 'object') ? nikOrMp.nik : nikOrMp;
    const cleaned = String(rawNik || '').trim();
    if (!cleaned) return '';
    return normalizeNikKey(cleaned) || cleaned;
  }

  function getUnassignedMpAlerts() {
    try {
      const raw = safeGetItem(UNASSIGNED_ALERTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (_e) { /* ignore */ }
    return {};
  }

  function saveUnassignedMpAlerts(alertsMap) {
    const safeObj = (alertsMap && typeof alertsMap === 'object' && !Array.isArray(alertsMap)) ? alertsMap : {};
    try {
      safeSetItem(UNASSIGNED_ALERTS_KEY, JSON.stringify(safeObj));
    } catch (_e) { /* ignore */ }
    return safeObj;
  }

  async function reportUnassignedMp(mp, fromLine, customNote) {
    if (!mp || !mp.nik) return null;
    const key = getUnassignedAlertKey(mp);
    if (!key) return null;
    const canonFrom = canonicalLineName(fromLine || mp.line || '') || String(fromLine || '');
    const entry = {
      nik: String(mp.nik).trim(),
      name: String(mp.name || mp.nik).trim(),
      fromLine: canonFrom,
      section: String(mp.section || '-').trim() || '-',
      shift: String(mp.shift || '').trim(),
      removedAt: new Date().toISOString(),
      note: customNote || `Dikeluarkan dari Line ${canonFrom} (Absensi & Achievements). MP ini tidak memiliki Line lain — harap segera perbarui penempatan Line di Distribusi MP.`
    };

    const current = getUnassignedMpAlerts();
    current[key] = entry;
    saveUnassignedMpAlerts(current);

    if (global.FirebaseTargetSync && typeof global.FirebaseTargetSync.upsertUnassignedAlert === 'function') {
      try {
        await global.FirebaseTargetSync.upsertUnassignedAlert(key, entry, {
          updatedBy: `Line ${canonFrom || 'Monitoring'}`
        });
      } catch (_e) { /* offline fallback already saved locally */ }
    }

    return entry;
  }

  async function clearUnassignedMpAlert(nikOrMp, meta) {
    const mpObj = (nikOrMp && typeof nikOrMp === 'object') ? nikOrMp : { nik: String(nikOrMp || '').trim() };
    const info = getIdentityInfo(mpObj);
    const keySet = new Set();
    [mpObj.nik, mpObj.oldNik, ...(info.allNiks || [])].filter(Boolean).forEach(n => {
      const s = String(n).trim();
      if (s) {
        keySet.add(s);
        const norm = normalizeNikKey(s);
        if (norm) keySet.add(norm);
      }
    });
    const keys = Array.from(keySet);
    if (keys.length === 0) return { ok: true, changed: false };

    const current = getUnassignedMpAlerts();
    let localChanged = false;
    keys.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(current, k)) {
        delete current[k];
        localChanged = true;
      }
    });
    if (localChanged) {
      saveUnassignedMpAlerts(current);
    }

    if (global.FirebaseTargetSync && typeof global.FirebaseTargetSync.removeUnassignedAlertsByKeys === 'function') {
      try {
        await global.FirebaseTargetSync.removeUnassignedAlertsByKeys(keys, meta || { updatedBy: 'Distribusi MP' });
      } catch (_e) { /* ignore offline */ }
    }

    return { ok: true, changed: localChanged, alerts: current };
  }

  function reconcileUnassignedAlertsWithMaster(masterList) {
    const list = Array.isArray(masterList) ? masterList : getMasterPool();
    const current = getUnassignedMpAlerts();
    const byNormNik = new Map();
    list.forEach(mp => {
      if (!mp || !mp.nik) return;
      const k = getUnassignedAlertKey(mp);
      if (k) byNormNik.set(k, mp);
      byNormNik.set(String(mp.nik).trim(), mp);
    });

    const keysToClear = [];
    Object.keys(current).forEach(k => {
      const alert = current[k];
      if (!alert) return;
      const mp = byNormNik.get(k) || byNormNik.get(getUnassignedAlertKey(alert.nik));
      if (!mp) {
        // MP was deleted from Master Database -> alert resolved
        keysToClear.push(k);
        return;
      }
      const assignedLine = resolveMpCanonicalLine(mp);
      if (assignedLine && ALL_LINES.includes(assignedLine) && assignedLine !== canonicalLineName(alert.fromLine)) {
        // MP was moved to a different valid line in GSheets/Master DB -> alert resolved
        keysToClear.push(k);
      }
    });

    if (keysToClear.length > 0) {
      keysToClear.forEach(k => { delete current[k]; });
      saveUnassignedMpAlerts(current);
      if (global.FirebaseTargetSync && typeof global.FirebaseTargetSync.removeUnassignedAlertsByKeys === 'function') {
        global.FirebaseTargetSync.removeUnassignedAlertsByKeys(keysToClear, { updatedBy: 'Auto-Reconcile Master' }).catch(() => {});
      }
    }
    return current;
  }

  async function syncUnassignedAlertsFromCloud() {
    if (!global.FirebaseTargetSync || typeof global.FirebaseTargetSync.fetchUnassignedAlerts !== 'function') {
      return getUnassignedMpAlerts();
    }
    try {
      const res = await global.FirebaseTargetSync.fetchUnassignedAlerts({ forceServer: true });
      if (res && res.alerts) {
        saveUnassignedMpAlerts(res.alerts);
        return res.alerts;
      }
    } catch (_e) { /* ignore offline */ }
    return getUnassignedMpAlerts();
  }

  function subscribeUnassignedAlertsCloud(onUpdate) {
    if (!global.FirebaseTargetSync || typeof global.FirebaseTargetSync.subscribeUnassignedAlerts !== 'function') {
      return () => {};
    }
    return global.FirebaseTargetSync.subscribeUnassignedAlerts((res) => {
      const alerts = (res && res.alerts) ? res.alerts : {};
      saveUnassignedMpAlerts(alerts);
      if (typeof onUpdate === 'function') {
        onUpdate(alerts, res);
      }
    });
  }

  async function pushMasterManpowerToGsheets(masterList, reasonLabel, scriptUrl) {
    const list = Array.isArray(masterList) ? masterList : getMasterPool();
    let reg = {};
    try {
      reg = JSON.parse(safeGetItem('mp_identity_registry_v2') || '{}');
    } catch (_e) { reg = {}; }

    const payload = {
      action: 'overwriteMaster',
      source: 'monitoring_app',
      reason: reasonLabel || 'Update Master MP',
      timestamp: new Date().toISOString(),
      data: list.map(m => {
        const prosesVal = String(m.proses || m.kategori || 'DIRECT').toUpperCase().trim() || 'DIRECT';
        return {
          nik: m.nik,
          name: m.name,
          line: m.line || '',
          section: m.section || '-',
          shift: m.shift || 'Shift A',
          proses: prosesVal,
          kategori: prosesVal,
          joinDate: m.joinDate || '',
          oldNik: m.oldNik || '',
          nikChangeDate: m.nikChangeDate || ''
        };
      }),
      nikHistory: reg.byMpId || {}
    };

    const res = await gsheetPost('master', payload, scriptUrl || DEFAULT_GSHEET_MASTER_URL);
    return res;
  }

  /* ================= CROSS-TAB SYNC BROADCAST & SMART CLOUD POLLING ================= */
  let syncBroadcastChannel = null;
  let _lastLocalPublishedCloudSignalId = '';

  function getSyncChannel() {
    if (!syncBroadcastChannel && typeof BroadcastChannel !== 'undefined') {
      try {
        syncBroadcastChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      } catch (e) { /* ignore */ }
    }
    return syncBroadcastChannel;
  }

  async function broadcastSyncSignal(payload) {
    const masterSnapshot = Array.isArray(payload?.masterPool) ? payload.masterPool : null;
    const eventObj = {
      id: `SYNC_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      triggeredBy: payload?.triggeredBy || 'Distribusi MP',
      totalMp: payload?.totalMp || (masterSnapshot ? masterSnapshot.length : 0),
      changes: payload?.changes || {},
      unassignedAlert: payload?.unassignedAlert || null,
      clearedAlertNik: payload?.clearedAlertNik || null
    };

    try {
      safeSetItem(SYNC_EVENT_KEY, JSON.stringify(eventObj));
    } catch (e) { /* ignore */ }

    const ch = getSyncChannel();
    if (ch) {
      try { ch.postMessage({ ...eventObj, masterPool: masterSnapshot }); } catch (e) { /* ignore */ }
    }

    // Also notify same-origin parent shell if running inside an iframe (never post internal payload to cross-origin parent)
    try {
      if (isSameOriginParent()) {
        const targetOrigin = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : '*';
        window.parent.postMessage({ type: 'mpSyncSignal', event: eventObj, masterPool: masterSnapshot }, targetOrigin);
      }
    } catch (_e) { /* ignore */ }

    // Publish cross-device realtime signal via Firestore app_sync/master_mp
    if (!payload?.skipCloudSignal && global.FirebaseTargetSync && typeof global.FirebaseTargetSync.publishMasterSyncSignal === 'function') {
      try {
        _lastLocalPublishedCloudSignalId = eventObj.id;
        await global.FirebaseTargetSync.publishMasterSyncSignal({
          signalId: eventObj.id,
          reason: eventObj.triggeredBy,
          updatedBy: eventObj.triggeredBy
        });
      } catch (_e) { /* ignore offline */ }
    }

    if (hasApiBackend()) {
      try {
        const r = await fetch(appUrl('api/sync-broadcast'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...eventObj, masterPool: masterSnapshot })
        });
        if (r && (r.status === 404 || r.status === 405)) {
          _apiBackendAvailable = false;
        }
      } catch (e) { /* ignore offline */ }
    }

    return eventObj;
  }

  let _smartCloudSyncCtrl = null;

  function startSmartCloudSync(options) {
    const opts = options || {};
    const onSyncUpdate = typeof opts.onUpdate === 'function' ? opts.onUpdate : () => {};

    if (_smartCloudSyncCtrl) {
      _smartCloudSyncCtrl.listeners.add(onSyncUpdate);
      if (opts.line) _smartCloudSyncCtrl.line = canonicalLineName(opts.line) || opts.line;
      if (opts.mode) _smartCloudSyncCtrl.mode = opts.mode;
      return _smartCloudSyncCtrl;
    }

    const ctrl = {
      mode: opts.mode || ((opts.line || (global.APP_CONFIG && global.APP_CONFIG.line)) ? 'line' : 'master'),
      line: canonicalLineName(opts.line || (global.APP_CONFIG && global.APP_CONFIG.line) || '') || '',
      listeners: new Set([onSyncUpdate]),
      timerId: null,
      running: false,
      stopped: false,
      cycleCount: 0,
      backoffMs: 0,
      lastProbeAt: 0,
      hashes: {
        master: fnv1aHash(JSON.stringify(getMasterPool())),
        absByYm: new Map(),
        achByYm: new Map()
      }
    };

    const baseIntervalMs = Number(opts.intervalMs) || (ctrl.mode === 'line' ? 10000 : 8000);

    function emitToListeners(detail) {
      ctrl.listeners.forEach(fn => {
        try { fn(detail); } catch (_e) { /* ignore */ }
      });
    }

    async function runPollCycle(force) {
      if (ctrl.stopped || ctrl.running) return;
      if (!force && (_gsheetPostInFlightCount > 0 || (Date.now() - _lastGsheetWriteFinishedAt < 10000))) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const nowMs = Date.now();
      if (!force && nowMs - ctrl.lastProbeAt < 3500) return;

      ctrl.running = true;
      ctrl.lastProbeAt = nowMs;
      ctrl.cycleCount++;

      try {
        if (ctrl.mode === 'line' && ctrl.line) {
          const canon = canonicalLineName(ctrl.line) || ctrl.line;
          const active = getActiveGsheetMonth(canon) || { year: new Date().getFullYear(), month: new Date().getMonth() + 1 };
          const y = active.year;
          const m = active.month;
          const ymKey = `${canon}_${y}_${pad2(m)}`;

          const masterBefore = fnv1aHash(JSON.stringify(getMasterPool()));
          ctrl.hashes.master = masterBefore;

          let absRes = null;
          let achRes = null;
          let pulledMaster = null;

          // Pull Master MP EVERY cycle alongside Attendance & Achievement for realtime Database MP updates without refresh
          const results = await Promise.allSettled([
            gsheetGet('abs', { action: 'getAttendance', year: y, month: m, line: canon }, DEFAULT_GSHEET_ABS_URL),
            gsheetGet('ach', { action: 'getAchievements', year: y, month: m, line: canon }, DEFAULT_GSHEET_ACH_URL),
            fetchMasterManpowerFromGsheets({ force: true })
          ]);
          if (results[0].status === 'fulfilled') absRes = results[0].value;
          if (results[1].status === 'fulfilled') achRes = results[1].value;
          if (results[2].status === 'fulfilled') pulledMaster = results[2].value;

          let masterChanged = false;
          let updatedMaster = null;
          if (Array.isArray(pulledMaster) && pulledMaster.length > 0) {
            const masterAfter = fnv1aHash(JSON.stringify(pulledMaster));
            if (masterAfter !== masterBefore) {
              ctrl.hashes.master = masterAfter;
              masterChanged = true;
              updatedMaster = pulledMaster;
              try {
                validateAndMigrateAllLines(pulledMaster);
                reconcileUnassignedAlertsWithMaster(pulledMaster);
              } catch (_e) { /* ignore */ }
            }
          }

          let absChanged = false;
          let parsedAbs = null;
          if (absRes && (absRes.status === 'success' || absRes.data || absRes.attendance)) {
            const pAbs = parseAttendanceResponse(absRes, y, m);
            const hAbs = fnv1aHash(JSON.stringify(pAbs.parsed));
            const prevLocalHash = ctrl.hashes.absByYm.get(ymKey) || fnv1aHash(JSON.stringify(loadMonthStore('attendance', canon, y, m, () => ({}))));
            if (pAbs.totalEntries > 0 && hAbs !== prevLocalHash) {
              ctrl.hashes.absByYm.set(ymKey, hAbs);
              replaceAttendanceStoreFromGsheets(canon, y, m, pAbs.parsed);
              setActiveGsheetMonth(canon, y, m);
              absChanged = true;
              parsedAbs = loadMonthStore('attendance', canon, y, m, () => ({}));
            }
          }

          let achChanged = false;
          let parsedAch = null;
          if (achRes && (achRes.success || achRes.achievements || achRes.data)) {
            const pAch = parseAchievementResponse(achRes, y, m);
            const hAch = fnv1aHash(JSON.stringify(pAch.parsed));
            const prevAchHash = ctrl.hashes.achByYm.get(ymKey) || fnv1aHash(JSON.stringify(loadMonthStore('achievements', canon, y, m, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }))));
            if (pAch.totalEntries > 0 && hAch !== prevAchHash) {
              ctrl.hashes.achByYm.set(ymKey, hAch);
              replaceAchievementStoreFromGsheets(canon, y, m, pAch.parsed);
              setActiveGsheetMonth(canon, y, m);
              achChanged = true;
              parsedAch = loadMonthStore('achievements', canon, y, m, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));
            }
          }

          if (masterChanged || absChanged || achChanged) {
            emitToListeners({
              id: `CLOUD_${Date.now()}`,
              source: 'smart-cloud-sync',
              line: canon,
              year: y,
              month: m,
              masterChanged,
              absChanged,
              achChanged,
              masterPool: updatedMaster,
              lineRoster: masterChanged ? loadLineRoster(canon) : null,
              achRoster: masterChanged ? loadAchievementLineRoster(canon) : null,
              attendanceStore: parsedAbs,
              achievementStore: parsedAch
            });
          }
          ctrl.backoffMs = 0;
        } else {
          // Master pool realtime probe (Distribusi MP, Portal, Dossier Terpadu)
          const prevHash = fnv1aHash(JSON.stringify(getMasterPool()));
          ctrl.hashes.master = prevHash;
          const pulled = await fetchMasterManpowerFromGsheets({ force: true });
          const nextHash = fnv1aHash(JSON.stringify(pulled));
          if (nextHash !== prevHash) {
            ctrl.hashes.master = nextHash;
            try {
              validateAndMigrateAllLines(pulled);
              reconcileUnassignedAlertsWithMaster(pulled);
            } catch (_e) { /* ignore */ }
            emitToListeners({
              id: `CLOUD_MASTER_${Date.now()}`,
              source: 'smart-cloud-sync',
              masterChanged: true,
              masterPool: pulled
            });
          }
          ctrl.backoffMs = 0;
        }
      } catch (_err) {
        ctrl.backoffMs = Math.min(40000, ctrl.backoffMs ? ctrl.backoffMs * 2 : baseIntervalMs);
      } finally {
        ctrl.running = false;
        scheduleNext();
      }
    }

    function scheduleNext() {
      if (ctrl.stopped) return;
      if (ctrl.timerId) clearTimeout(ctrl.timerId);
      const delay = Math.max(6000, ctrl.backoffMs || baseIntervalMs);
      ctrl.timerId = setTimeout(() => runPollCycle(false), delay);
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          runPollCycle(true);
        }
      });
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('focus', () => runPollCycle(false));
    }

    ctrl.triggerNow = () => runPollCycle(true);
    ctrl.stop = () => {
      ctrl.stopped = true;
      if (ctrl.timerId) clearTimeout(ctrl.timerId);
    };

    _smartCloudSyncCtrl = ctrl;
    scheduleNext();
    return ctrl;
  }

  function subscribeSyncSignal(onEvent, options) {
    const opts = options || {};
    let lastHandledId = '';
    try {
      const existing = safeGetItem(SYNC_EVENT_KEY);
      if (existing) lastHandledId = JSON.parse(existing).id || '';
    } catch (e) { /* ignore */ }

    function dispatch(ev) {
      if (!ev || !ev.id || ev.id === lastHandledId) return;
      lastHandledId = ev.id;
      onEvent(ev);
    }

    // 1. BroadcastChannel (same-origin tabs & iframes when permitted)
    const ch = getSyncChannel();
    if (ch) {
      try {
        ch.addEventListener('message', (e) => dispatch(e.data));
      } catch (_e) { /* ignore */ }
    }

    // 2. safe localStorage storage event (other tabs)
    safeAddStorageListener((e) => {
      if (e && e.key === SYNC_EVENT_KEY && e.newValue) {
        try { dispatch(JSON.parse(e.newValue)); } catch (err) { /* ignore */ }
      }
    });

    // 3. Realtime Firestore master_mp sync listener (cross-device instant push without refresh)
    if (!isEmbeddedChild() && global.FirebaseTargetSync && typeof global.FirebaseTargetSync.subscribeMasterSyncSignal === 'function') {
      let initializedFirestoreSignal = false;
      let lastCloudSignalId = '';
      global.FirebaseTargetSync.subscribeMasterSyncSignal((sig) => {
        if (!sig || !sig.signalId) return;
        if (!initializedFirestoreSignal) {
          initializedFirestoreSignal = true;
          lastCloudSignalId = sig.signalId;
          return;
        }
        if (sig.signalId === lastCloudSignalId || sig.signalId === _lastLocalPublishedCloudSignalId) return;
        lastCloudSignalId = sig.signalId;

        if (_smartCloudSyncCtrl && typeof _smartCloudSyncCtrl.triggerNow === 'function') {
          _smartCloudSyncCtrl.triggerNow();
        } else {
          fetchMasterManpowerFromGsheets({ force: true })
            .then((pulled) => {
              if (Array.isArray(pulled) && pulled.length > 0) {
                validateAndMigrateAllLines(pulled);
                reconcileUnassignedAlertsWithMaster(pulled);
                dispatch({
                  id: `FS_MASTER_${sig.signalId}`,
                  source: 'smart-cloud-sync',
                  triggeredBy: sig.updatedBy || sig.reason || 'Cloud Sync',
                  masterChanged: true,
                  masterPool: pulled
                });
              }
            })
            .catch(() => {});
        }
      });
    }

    // 4. Realtime Smart Cloud Polling directly to Google Apps Script Database MP (catches direct edits in Google Sheets!)
    const startCloudFallback = () => {
      if (opts.disableCloudPoll || isEmbeddedChild()) return;
      startSmartCloudSync({
        mode: opts.mode,
        line: opts.line,
        intervalMs: opts.intervalMs,
        onUpdate: (ev) => dispatch(ev)
      });
    };

    // Always run Smart Cloud Polling (on both static hosting AND Node.js) so direct edits in Google Sheets Database MP are applied live without refresh!
    startCloudFallback();

    if (hasApiBackend() && typeof EventSource !== 'undefined') {
      try {
        const es = new EventSource(appUrl('api/sync-events'));
        let sseErrors = 0;
        es.addEventListener('mp-sync', (e) => {
          sseErrors = 0;
          try { dispatch(JSON.parse(e.data)); } catch (err) { /* ignore */ }
        });
        es.addEventListener('open', () => { sseErrors = 0; });
        es.onerror = () => {
          sseErrors++;
          if (es.readyState === 2 || sseErrors >= 2) {
            try { es.close(); } catch (_err) { /* ignore */ }
            _apiBackendAvailable = false;
          }
        };
      } catch (_e) { /* ignore */ }
    }
  }

  function mountSyncBanner(activeLine, onRefreshCallback, options) {
    const opts = options || {};
    subscribeSyncSignal((ev) => {
      if (Array.isArray(ev.masterPool) && ev.masterPool.length > 0 && !ev.masterChanged) {
        try {
          validateAndMigrateAllLines(ev.masterPool);
          reconcileUnassignedAlertsWithMaster(ev.masterPool);
        } catch (_e) { /* ignore */ }
      }

      if (typeof onRefreshCallback === 'function') {
        onRefreshCallback(ev);
      } else {
        window.location.reload();
      }
    }, {
      line: activeLine || opts.line,
      mode: opts.mode || (activeLine ? 'line' : 'master'),
      disableCloudPoll: Boolean(opts.disableCloudPoll)
    });
  }

  /* ================= ATTENDANCE GATEKEEPER HELPERS ================= */
  function loadAttendanceMeta(line, year, month) {
    return loadMonthStore('attendance_meta', canonicalLineName(line) || line, year, month, () => ({}));
  }

  function saveAttendanceMeta(line, year, month, day, metaObj) {
    const canon = canonicalLineName(line) || line;
    const all = loadAttendanceMeta(canon, year, month);
    all[day] = { ...(all[day] || {}), ...metaObj, updatedAt: new Date().toISOString() };
    saveMonthStore('attendance_meta', canon, year, month, all);
  }

  function getWibMinutes(nowDate) {
    const d = nowDate instanceof Date ? nowDate : new Date();
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).formatToParts(d);
      const hh = Number(parts.find(p => p.type === 'hour')?.value);
      const mm = Number(parts.find(p => p.type === 'minute')?.value);
      if (Number.isFinite(hh) && Number.isFinite(mm)) {
        return (hh % 24) * 60 + mm;
      }
    } catch (_e) { /* fallback */ }
    const utcMins = d.getUTCHours() * 60 + d.getUTCMinutes();
    return (utcMins + 7 * 60) % (24 * 60);
  }

  function isNsShift(shiftValue) {
    const s = String(shiftValue || '').trim().toUpperCase();
    return s === 'NON-SHIFT' || s === 'NON SHIFT' || s === 'NS';
  }

  function getNsTimeWindow(nowDate) {
    const mins = getWibMinutes(nowDate);
    if (mins >= 7 * 60 && mins <= 17 * 60) return 'DAY_ALWAYS_SHOW'; // 07:00 - 17:00 WIB
    if (mins >= 21 * 60 || mins <= 6 * 60 + 30) return 'NIGHT_HIDE'; // 21:00 - 06:30 WIB
    return 'NORMAL';
  }

  function matchesShiftFilter(mpShift, selectedFilter, nowDate) {
    const sel = String(selectedFilter || 'ALL').trim();
    if (!sel) return false;
    const win = getNsTimeWindow(nowDate);
    if (isNsShift(mpShift)) {
      if (win === 'DAY_ALWAYS_SHOW') return true;
      if (win === 'NIGHT_HIDE' && sel !== 'ALL') return false;
    }
    if (sel === 'ALL') return true;
    return mpShift === sel;
  }

  function normalizeAttendanceCode(val) {
    const raw = String(val == null ? '' : val).trim().toUpperCase();
    if (!raw) return '';
    if (raw === '✓' || raw === 'HADIR' || raw === 'H') return 'H';
    if (raw === 'L' || raw === 'LIBUR') return 'LIBUR';
    return raw;
  }

  function getAttendanceStatusForMp(line, mp, year, month, day) {
    const canon = canonicalLineName(line) || line;
    const map = loadMonthStore('attendance', canon, year, month, () => ({}));
    return normalizeAttendanceCode(resolveMpDayValue(map, mp, day) || '');
  }

  function evaluateAttendanceGate(line, mpList, isoDate) {
    const d = parseFlexibleDate(isoDate);
    if (!d) return { hasAnyRecord: false, present: [], absent: [], unmarked: mpList || [] };
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const canon = canonicalLineName(line) || line;
    const map = loadMonthStore('attendance', canon, y, m, () => ({}));

    const present = [];
    const absent = [];
    const unmarked = [];

    (mpList || []).forEach(mp => {
      const st = normalizeAttendanceCode(resolveMpDayValue(map, mp, day) || '');
      if (st === 'H') present.push({ mp, status: 'H' });
      else if (st) absent.push({ mp, status: st });
      else unmarked.push({ mp, status: '' });
    });

    return {
      year: y,
      month: m,
      day,
      hasAnyRecord: present.length > 0 || absent.length > 0,
      present,
      absent,
      unmarked
    };
  }

  /* ================= TARGET CONFIG HELPER (SHARED + CLOUD FIRESTORE SYNC) ================= */
  function loadLineTargetConfig(line) {
    const canon = canonicalLineName(line) || line;
    const keys = [`target_proses_${canon}`, `target_proses_cfg_${canon}`];
    for (const k of keys) {
      try {
        const raw = safeGetItem(k);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.main || parsed.matrix)) {
            return { main: parsed.main || {}, matrix: parsed.matrix || {} };
          }
        }
      } catch (e) { /* ignore */ }
    }
    return { main: {}, matrix: {} };
  }

  async function saveLineTargetConfig(line, cfg, options) {
    const canon = canonicalLineName(line) || line;
    const normalized = {
      main: (cfg && cfg.main && typeof cfg.main === 'object') ? cfg.main : {},
      matrix: (cfg && cfg.matrix && typeof cfg.matrix === 'object') ? cfg.matrix : {}
    };
    safeSetItem(`target_proses_${canon}`, JSON.stringify(normalized));

    const pushToCloud = !options || options.pushToCloud !== false;
    if (!pushToCloud || !global.FirebaseTargetSync || typeof global.FirebaseTargetSync.saveLineTarget !== 'function') {
      return { ok: true, localOnly: true, line: canon, targetConfig: normalized };
    }
    const res = await global.FirebaseTargetSync.saveLineTarget(canon, normalized, {
      updatedBy: (options && options.updatedBy) || 'Monitoring Line'
    });
    return { ok: true, localOnly: false, line: canon, targetConfig: { main: res.main, matrix: res.matrix }, version: res.version };
  }

  async function fetchLineTargetFromCloud(line, options) {
    const canon = canonicalLineName(line) || line;
    if (!canon || !global.FirebaseTargetSync || typeof global.FirebaseTargetSync.fetchLineTarget !== 'function') {
      return null;
    }
    const res = await global.FirebaseTargetSync.fetchLineTarget(canon, options);
    if (res && res.exists) {
      const normalized = { main: res.main || {}, matrix: res.matrix || {} };
      safeSetItem(`target_proses_${canon}`, JSON.stringify(normalized));
      return { ...res, targetConfig: normalized };
    }
    return res;
  }

  function subscribeLineTargetCloud(line, onUpdate) {
    const canon = canonicalLineName(line) || line;
    if (!canon || !global.FirebaseTargetSync || typeof global.FirebaseTargetSync.subscribeLineTarget !== 'function') {
      return () => {};
    }
    let lastHash = fnv1aHash(JSON.stringify(loadLineTargetConfig(canon)));
    return global.FirebaseTargetSync.subscribeLineTarget(canon, (res) => {
      if (!res || !res.exists) return;
      const normalized = { main: res.main || {}, matrix: res.matrix || {} };
      const nextHash = fnv1aHash(JSON.stringify(normalized));
      safeSetItem(`target_proses_${canon}`, JSON.stringify(normalized));
      if (nextHash !== lastHash) {
        lastHash = nextHash;
        if (typeof onUpdate === 'function') {
          onUpdate({ ...res, line: canon, targetConfig: normalized });
        }
      }
    });
  }

  function syncAllLineTargetsFromCloud(onLineUpdate) {
    if (!global.FirebaseTargetSync || typeof global.FirebaseTargetSync.subscribeAllLineTargets !== 'function') {
      return () => {};
    }
    const lastHashByLine = new Map();
    ALL_LINES.forEach((l) => {
      lastHashByLine.set(l, fnv1aHash(JSON.stringify(loadLineTargetConfig(l))));
    });

    if (typeof global.FirebaseTargetSync.fetchAllLineTargets === 'function') {
      global.FirebaseTargetSync.fetchAllLineTargets().then((map) => {
        if (!map) return;
        let anyChanged = false;
        Object.keys(map).forEach((l) => {
          const item = map[l];
          if (!item || !item.exists) return;
          const normalized = { main: item.main || {}, matrix: item.matrix || {} };
          const h = fnv1aHash(JSON.stringify(normalized));
          safeSetItem(`target_proses_${l}`, JSON.stringify(normalized));
          if (h !== lastHashByLine.get(l)) {
            lastHashByLine.set(l, h);
            anyChanged = true;
          }
        });
        if (anyChanged && typeof onLineUpdate === 'function') {
          onLineUpdate({ bulkInit: true });
        }
      }).catch(() => {});
    }

    return global.FirebaseTargetSync.subscribeAllLineTargets((res) => {
      if (!res || !res.exists) return;
      const canon = canonicalLineName(res.line) || res.line;
      const normalized = { main: res.main || {}, matrix: res.matrix || {} };
      const nextHash = fnv1aHash(JSON.stringify(normalized));
      safeSetItem(`target_proses_${canon}`, JSON.stringify(normalized));
      if (nextHash !== lastHashByLine.get(canon)) {
        lastHashByLine.set(canon, nextHash);
        if (typeof onLineUpdate === 'function') {
          onLineUpdate({ ...res, line: canon, targetConfig: normalized });
        }
      }
    });
  }

  function computeEffectiveTargetForMp(line, mp, refDate) {
    const cfg = loadLineTargetConfig(line);
    const sec = mp.section || '-';
    const base = cfg.main[sec] || { output: 0, wos: 0 };
    const mat = cfg.matrix[sec] || {};
    const tenure = calculateTenure(mp.joinDate, refDate);
    const bucket = TENURE_BUCKETS.find(b => b.key === tenure.bucketKey);
    const pct = mat[tenure.bucketKey] !== undefined ? Number(mat[tenure.bucketKey]) : (bucket ? bucket.defaultPct : 100);
    return {
      baseOutput: Number(base.output || 0),
      baseWos: Number(base.wos || 0),
      ratioPct: pct,
      effOutput: Math.round(Number(base.output || 0) * (pct / 100)),
      effWos: Math.round(Number(base.wos || 0) * (pct / 100)),
      tenure
    };
  }

  /* ================= UNIFIED CHRONOLOGICAL MP DOSSIER BUILDER ================= */
  function resolveDayFast(monthMap, primaryNik, allNiks, day) {
    if (!monthMap) return undefined;
    if (primaryNik && monthMap[primaryNik] && monthMap[primaryNik][day] !== undefined) {
      return monthMap[primaryNik][day];
    }
    for (let i = allNiks.length - 1; i >= 0; i--) {
      const k = allNiks[i];
      if (monthMap[k] && monthMap[k][day] !== undefined) {
        return monthMap[k][day];
      }
    }
    if (primaryNik) {
      const strippedRow = getStrippedRowFromMap(monthMap, primaryNik);
      if (strippedRow && strippedRow[day] !== undefined) {
        return strippedRow[day];
      }
    }
    for (let i = allNiks.length - 1; i >= 0; i--) {
      const strippedRow = getStrippedRowFromMap(monthMap, allNiks[i]);
      if (strippedRow && strippedRow[day] !== undefined) {
        return strippedRow[day];
      }
    }
    return undefined;
  }

  function hasNonEmptyMetric(v) {
    return v !== undefined && v !== null && v !== '';
  }

  function buildUnifiedMpChronology(mp, lineName, startIso, endIso) {
    const canon = canonicalLineName(lineName || mp.line) || lineName;
    const start = parseFlexibleDate(startIso);
    const end = parseFlexibleDate(endIso);
    const rows = [];

    const summary = {
      totalDaysRange: 0,
      attRecordedDays: 0,
      hadir: 0, izin: 0, sakit: 0, cuti: 0, alpha: 0, off: 0, libur: 0,
      attPct: 0,
      totalOut: 0, totalWos: 0, totalDt: 0,
      achActiveDays: 0,
      avgOutPerHadir: 0, avgWosPerHadir: 0, avgDtPerHadir: 0,
      avgTargetPct: null,
      greenDays: 0, orangeDays: 0, redDays: 0,
      currentStreakHadir: 0, maxStreakHadir: 0,
      consistencyIdx: 0
    };

    if (!start || !end || start > end) return { rows, summary };

    // Preload identity NIKs and line target config ONCE per chronology call
    const primaryNik = mp && mp.nik ? String(mp.nik) : '';
    const allNiks = getAllNiksForMp(mp);
    const targetCfg = loadLineTargetConfig(canon);
    const secKey = mp.section || '-';
    const baseTgt = targetCfg.main[secKey] || { output: 0, wos: 0 };
    const matTgt = targetCfg.matrix[secKey] || {};
    const baseOut = Number(baseTgt.output || 0);
    const baseWos = Number(baseTgt.wos || 0);
    const joinStart = parseFlexibleDate(mp.joinDate);

    function getEffTargetForDate(refDateObj) {
      if (baseOut <= 0 && baseWos <= 0) {
        return { effOutput: 0, effWos: 0 };
      }
      let bucketKey = 'gt1y';
      if (joinStart) {
        if (refDateObj < joinStart) {
          bucketKey = 'lt1m';
        } else {
          let yrs = refDateObj.getFullYear() - joinStart.getFullYear();
          let mos = refDateObj.getMonth() - joinStart.getMonth();
          let dys = refDateObj.getDate() - joinStart.getDate();
          if (dys < 0) {
            dys += new Date(refDateObj.getFullYear(), refDateObj.getMonth(), 0).getDate();
            mos--;
          }
          if (mos < 0) { mos += 12; yrs--; }
          const totalMonths = yrs * 12 + mos + (dys / 30);
          if (totalMonths < 1) bucketKey = 'lt1m';
          else if (totalMonths < 4) bucketKey = '1_3m';
          else if (totalMonths < 6) bucketKey = '4_6m';
          else if (totalMonths < 12) bucketKey = '6_12m';
          else bucketKey = 'gt1y';
        }
      }
      const bucket = TENURE_BUCKETS.find(b => b.key === bucketKey);
      const pct = matTgt[bucketKey] !== undefined ? Number(matTgt[bucketKey]) : (bucket ? bucket.defaultPct : 100);
      return {
        effOutput: Math.round(baseOut * (pct / 100)),
        effWos: Math.round(baseWos * (pct / 100))
      };
    }

    const attCache = {};
    const achCache = {};
    const getAtt = (y, m) => {
      const k = `${y}_${pad2(m)}`;
      if (!attCache[k]) attCache[k] = loadMonthStore('attendance', canon, y, m, () => ({}));
      return attCache[k];
    };
    const getAch = (y, m) => {
      const k = `${y}_${pad2(m)}`;
      if (!achCache[k]) achCache[k] = loadMonthStore('achievements', canon, y, m, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));
      return achCache[k];
    };

    const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    let curStreak = 0;
    let pctSum = 0;
    let pctCnt = 0;

    const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    while (cur <= end) {
      summary.totalDaysRange++;
      const y = cur.getFullYear();
      const m = cur.getMonth() + 1;
      const d = cur.getDate();
      const iso = `${y}-${pad2(m)}-${pad2(d)}`;

      const attMap = getAtt(y, m);
      const achMap = getAch(y, m);

      const attStatus = resolveDayFast(attMap, primaryNik, allNiks, d) || '';
      const outRaw = resolveDayFast(achMap.OUTPUT, primaryNik, allNiks, d);
      const wosRaw = resolveDayFast(achMap.WOS, primaryNik, allNiks, d);
      const dtRaw = resolveDayFast(achMap.DOWNTIME, primaryNik, allNiks, d);
      const achStatus = resolveDayFast(achMap.STATUS, primaryNik, allNiks, d) || '';

      const hasAch = hasNonEmptyMetric(outRaw) || hasNonEmptyMetric(wosRaw) || hasNonEmptyMetric(dtRaw);
      const outVal = Number(outRaw || 0) || 0;
      const wosVal = Number(wosRaw || 0) || 0;
      const dtVal = Number(dtRaw || 0) || 0;

      if (attStatus) {
        summary.attRecordedDays++;
        if (attStatus === 'H') {
          summary.hadir++;
          curStreak++;
          if (curStreak > summary.maxStreakHadir) summary.maxStreakHadir = curStreak;
        } else {
          if (attStatus !== 'OFF' && attStatus !== 'LIBUR') curStreak = 0;
          if (attStatus === 'I') summary.izin++;
          else if (attStatus === 'S') summary.sakit++;
          else if (attStatus === 'C') summary.cuti++;
          else if (attStatus === 'A') summary.alpha++;
          else if (attStatus === 'OFF') summary.off++;
          else if (attStatus === 'LIBUR') summary.libur++;
        }
      }

      const tgt = (hasAch || attStatus || achStatus) ? getEffTargetForDate(cur) : { effOutput: 0, effWos: 0 };
      let outPct = null;
      let wosPct = null;
      let combinedPct = null;
      let tier = '';

      if (hasAch) {
        summary.achActiveDays++;
        summary.totalOut += outVal;
        summary.totalWos += wosVal;
        summary.totalDt += dtVal;

        if (tgt.effOutput > 0) outPct = Math.round((outVal / tgt.effOutput) * 100);
        if (tgt.effWos > 0) wosPct = Math.round((wosVal / tgt.effWos) * 100);

        if (outPct !== null && wosPct !== null) combinedPct = Math.round((outPct + wosPct) / 2);
        else if (outPct !== null) combinedPct = outPct;
        else if (wosPct !== null) combinedPct = wosPct;

        if (combinedPct !== null) {
          pctSum += combinedPct;
          pctCnt++;
          if (combinedPct >= 91) { tier = 'green'; summary.greenDays++; }
          else if (combinedPct >= 71) { tier = 'orange'; summary.orangeDays++; }
          else { tier = 'red'; summary.redDays++; }
        }
      }

      if (attStatus || hasAch || achStatus) {
        rows.push({
          iso,
          label: `${pad2(d)}/${pad2(m)}`,
          displayDate: `${pad2(d)} ${MONTH_SHORT[m - 1]} ${y}`,
          dayName: dayNames[cur.getDay()],
          attStatus: attStatus || (achStatus === 'LIBUR' ? 'LIBUR' : ''),
          hasAch,
          out: hasAch ? outVal : null,
          wos: hasAch ? wosVal : null,
          dt: hasAch ? dtVal : null,
          effOutput: tgt.effOutput,
          effWos: tgt.effWos,
          outPct,
          wosPct,
          combinedPct,
          tier
        });
      }

      cur.setDate(cur.getDate() + 1);
    }

    summary.currentStreakHadir = curStreak;
    const effWorkDays = summary.hadir + summary.izin + summary.sakit + summary.cuti + summary.alpha;
    summary.attPct = effWorkDays > 0 ? Math.round((summary.hadir / effWorkDays) * 1000) / 10 : 0;
    const denom = summary.achActiveDays || summary.hadir || 0;
    summary.avgOutPerHadir = denom > 0 ? Math.round(summary.totalOut / denom) : 0;
    summary.avgWosPerHadir = denom > 0 ? Math.round(summary.totalWos / denom) : 0;
    summary.avgDtPerHadir = denom > 0 ? Math.round(summary.totalDt / denom) : 0;
    summary.avgTargetPct = pctCnt > 0 ? Math.round(pctSum / pctCnt) : null;
    summary.consistencyIdx = summary.achActiveDays > 0
      ? Math.round((summary.greenDays / summary.achActiveDays) * 100)
      : 0;

    return { rows, summary };
  }

  /* ================= CORRELATION TIMELINE CHART (PURE SVG) ================= */
  function renderCorrelationChart(container, rows) {
    if (!container) return;
    if (!rows || rows.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-state-desc">Belum ada data kronologis pada rentang tanggal ini.</div></div>';
      return;
    }

    const w = Math.max(container.clientWidth || 640, 360);
    const h = Math.max(container.clientHeight || 260, 220);
    const pad = { top: 28, right: 20, bottom: 52, left: 48 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    const usePct = rows.some(r => r.combinedPct !== null);
    const vals = rows.map(r => usePct ? (r.combinedPct || 0) : (r.out || 0));
    let maxVal = usePct ? Math.max(120, ...vals) : Math.max(100, ...vals);
    if (!usePct) maxVal = Math.ceil(maxVal * 1.15);

    const statusColors = {
      H: '#059669',
      I: '#2563eb',
      S: '#d97706',
      C: '#7e22ce',
      A: '#dc2626',
      OFF: '#94a3b8',
      LIBUR: '#0f766e',
      '': '#e2e8f0'
    };

    const stepW = cw / Math.max(1, rows.length);
    const barW = Math.max(3, Math.min(26, stepW * 0.68));
    const xCenter = i => pad.left + i * stepW + stepW / 2;
    const yOf = v => pad.top + ch - (Math.max(0, Math.min(maxVal, v)) / maxVal) * ch;

    let svg = `<svg width="100%" height="100%" viewBox="0 0 ${w} ${h}" style="overflow:visible;">`;

    // Legend
    svg += `
      <rect x="${pad.left}" y="4" width="10" height="10" rx="2" fill="#2563eb"/>
      <text x="${pad.left + 14}" y="13" font-size="11" fill="#475569" font-weight="600">${usePct ? '% Pencapaian Target' : 'Output Harian'}</text>
      <rect x="${pad.left + 152}" y="4" width="10" height="10" rx="2" fill="#059669"/>
      <text x="${pad.left + 166}" y="13" font-size="11" fill="#475569" font-weight="600">Band Absensi (H/S/I/C/A/OFF)</text>
    `;

    // Horizontal grid lines
    for (let i = 0; i <= 4; i++) {
      const val = Math.round((maxVal / 4) * i);
      const y = yOf(val);
      svg += `<line x1="${pad.left}" y1="${y}" x2="${w - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/>`;
      svg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#64748b" font-family="JetBrains Mono, monospace">${val}${usePct ? '%' : ''}</text>`;
    }

    if (usePct && maxVal >= 91) {
      const ty = yOf(91);
      svg += `<line x1="${pad.left}" y1="${ty}" x2="${w - pad.right}" y2="${ty}" stroke="#059669" stroke-width="1.2" stroke-dasharray="4 4"/>`;
      svg += `<text x="${w - pad.right}" y="${ty - 5}" text-anchor="end" font-size="10" fill="#059669" font-weight="600">Target ≥91%</text>`;
    }

    // Bars + Attendance status ribbon at bottom
    const ribbonY = pad.top + ch + 8;
    const skip = Math.max(1, Math.ceil(rows.length / 14));
    const linePts = [];

    rows.forEach((r, i) => {
      const cx = xCenter(i);
      const val = usePct ? (r.combinedPct || 0) : (r.out || 0);
      const stColor = statusColors[r.attStatus] || '#cbd5e1';

      if (r.hasAch) {
        const bh = (val / maxVal) * ch;
        const by = pad.top + ch - bh;
        const barColor = r.tier === 'green' ? '#059669' : (r.tier === 'orange' ? '#d97706' : (r.tier === 'red' ? '#dc2626' : '#2563eb'));
        const tip = `<strong>${escapeHtml(r.displayDate)} (${r.dayName})</strong><br>Absensi: <strong>${escapeHtml(r.attStatus || '-')}</strong><br>Output: ${Number(r.out).toLocaleString()} · WOS: ${Number(r.wos).toLocaleString()} · DT: ${Number(r.dt)}m${r.combinedPct !== null ? `<br>Target: <strong>${r.combinedPct}%</strong>` : ''}`;
        svg += `<rect x="${cx - barW / 2}" y="${by}" width="${barW}" height="${Math.max(2, bh)}" rx="3" fill="${barColor}" opacity="0.86" class="svg-tip-node" data-tip="${escapeHtml(tip)}" style="cursor:pointer;"/>`;
        linePts.push(`${cx},${by}`);
      }

      // Attendance band chip on timeline
      const attTip = `<strong>${escapeHtml(r.displayDate)}</strong><br>Status Kehadiran: <strong>${escapeHtml(r.attStatus || 'Belum Absen')}</strong>${r.hasAch ? `<br>Output: ${Number(r.out).toLocaleString()} · WOS: ${Number(r.wos).toLocaleString()}` : '<br>Tidak ada Achievement'}`;
      svg += `<rect x="${cx - barW / 2}" y="${ribbonY}" width="${barW}" height="14" rx="3" fill="${stColor}" class="svg-tip-node" data-tip="${escapeHtml(attTip)}" style="cursor:pointer;"/>`;
      if (barW >= 14 && r.attStatus) {
        svg += `<text x="${cx}" y="${ribbonY + 10.5}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#ffffff" font-family="JetBrains Mono, monospace" pointer-events="none">${escapeHtml(r.attStatus.slice(0, 2))}</text>`;
      }

      if (i % skip === 0 || i === rows.length - 1) {
        svg += `<text x="${cx}" y="${ribbonY + 30}" text-anchor="middle" font-size="10" fill="#64748b" font-family="JetBrains Mono, monospace">${escapeHtml(r.label)}</text>`;
      }
    });

    if (linePts.length > 1) {
      svg += `<polyline fill="none" stroke="#0f172a" stroke-width="1.6" stroke-dasharray="3 2" opacity="0.5" points="${linePts.join(' ')}" pointer-events="none"/>`;
    }

    svg += `</svg>`;
    container.innerHTML = svg;
    bindSvgTooltips(container);
  }

  /* ================= DEMO DATA SEED (UNIFIED ABS + ACH + MASTER) ================= */
  function generateDemoManpower(activeLine) {
    const sectionsByLine = {
      ACCESSORIES: ['Acc Clip', 'Acc Tube', 'Acc Tape'],
      CAT: ['CAT 1', 'CAT 2', 'CAT QC'],
      CRIMPING: ['Crimp Semi-Auto', 'Crimp Manual', 'Crimp Terminal'],
      CUTTING: ['Cutting Komax', 'Cutting Schleuniger', 'Cutting Prep'],
      JOINTING: ['Joint Ultrasonic', 'Joint Twist', 'Joint Tape'],
      MVVS: ['MVVS Sub-A', 'MVVS Sub-B', 'MVVS Check'],
      SMV: ['SMV Assy 1', 'SMV Assy 2', 'SMV Inspect'],
      'WIRE COLLECT': ['WC Sorting', 'WC Kitting', 'WC Supply']
    };
    const secs = sectionsByLine[activeLine] || ['Section A', 'Section B', 'Section C'];
    const names = [
      'Ahmad Fauzi', 'Budi Santoso', 'Citra Lestari', 'Dewi Anggraini',
      'Eko Prasetyo', 'Fitri Handayani', 'Gilang Ramadhan', 'Hendra Wijaya',
      'Intan Permata', 'Joko Susilo', 'Kartika Sari', 'Lukman Hakim'
    ];
    const shifts = ['Shift A', 'Shift A', 'Shift A', 'Shift A', 'Shift B', 'Shift B', 'Shift B', 'Shift B', 'Non-shift', 'Shift A', 'Shift B', 'Non-shift'];
    const joinDates = [
      '2023-03-14', '2025-09-02', '2026-07-10', '2026-10-05',
      '2024-06-18', '2026-11-12', '2022-01-20', '2026-02-15',
      '2025-04-01', '2026-08-22', '2024-11-05', '2023-08-19'
    ];

    const lineIndex = Math.max(0, ALL_LINES.indexOf(canonicalLineName(activeLine)));
    const list = names.map((name, idx) => {
      const baseNum = 240100 + lineIndex * 100 + idx * 7;
      const nik = `EMP${baseNum}`;
      const rec = {
        nik,
        name: lineIndex === 0 ? name : `${name} (${getLineCode(activeLine).toUpperCase()})`,
        line: canonicalLineName(activeLine) || activeLine,
        section: secs[idx % secs.length],
        shift: shifts[idx],
        proses: 'DIRECT',
        joinDate: joinDates[idx]
      };
      if (idx === 0) {
        rec.oldNik = `EMP220${lineIndex}45`;
        rec.nikChangeDate = '2025-03-14';
      }
      if (idx === 4) {
        rec.oldNik = `EMP230${lineIndex}88`;
        rec.nikChangeDate = '2026-06-18';
      }
      return normalizeMpRecord(rec);
    });
    return list;
  }

  /**
   * Seeds realistic linked Attendance + Achievement + Target Proses data across the
   * past 60 days for the specified line (or default 3 lines for plant-wide views).
   */
  function seedUnifiedDemoData(targetLine) {
    const linesToSeed = targetLine ? [canonicalLineName(targetLine)] : ['ACCESSORIES', 'CUTTING', 'CRIMPING'];
    const today = new Date();
    const existingMaster = getMasterPool();
    const masterByNik = new Map(existingMaster.map(m => [m.nik, m]));

    linesToSeed.forEach(line => {
      const demoMps = generateDemoManpower(line);
      demoMps.forEach(m => masterByNik.set(m.nik, m));
      saveLineRoster(line, demoMps);

      // Default target config per section
      const secs = [...new Set(demoMps.map(m => m.section))];
      const cfg = loadLineTargetConfig(line);
      secs.forEach((sec, si) => {
        if (!cfg.main[sec]) {
          cfg.main[sec] = { output: 480 + si * 40, wos: 380 + si * 25 };
        }
        if (!cfg.matrix[sec]) {
          cfg.matrix[sec] = { lt1m: 70, '1_3m': 80, '4_6m': 90, '6_12m': 95, gt1y: 100 };
        }
      });
      safeSetItem(`target_proses_cfg_${line}`, JSON.stringify(cfg));

      // Seed past 45 days (linked Attendance -> Achievement strictly for 'H' days!)
      const attMonths = {};
      const achMonths = {};

      for (let offset = 45; offset >= 0; offset--) {
        const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
        const dow = dt.getDay();
        const y = dt.getFullYear();
        const m = dt.getMonth() + 1;
        const d = dt.getDate();
        const mk = `${y}_${pad2(m)}`;

        if (!attMonths[mk]) attMonths[mk] = loadMonthStore('attendance', line, y, m, () => ({}));
        if (!achMonths[mk]) achMonths[mk] = loadMonthStore('achievements', line, y, m, () => ({ OUTPUT: {}, WOS: {}, DOWNTIME: {}, STATUS: {} }));

        demoMps.forEach((mp, idx) => {
          const seed = (idx * 31 + offset * 17 + d * 13) % 100;
          let st = 'H';
          if (dow === 0) st = 'OFF';
          else if (dow === 6) st = seed < 25 ? 'H' : 'LIBUR';
          else if (seed < 4) st = 'S';
          else if (seed < 7) st = 'I';
          else if (seed < 9) st = 'C';
          else if (seed < 11) st = 'A';

          if (!attMonths[mk][mp.nik]) attMonths[mk][mp.nik] = {};
          attMonths[mk][mp.nik][d] = st;

          if (st === 'H') {
            const tgt = computeEffectiveTargetForMp(line, mp, toISODate(dt));
            const factor = 0.68 + ((seed % 42) / 100); // 68% - 109%
            const outVal = Math.max(100, Math.round((tgt.effOutput || 480) * factor));
            const wosVal = Math.max(80, Math.round((tgt.effWos || 380) * (factor + 0.03)));
            const dtVal = factor < 0.78 ? 25 + (seed % 30) : (seed % 15);

            if (!achMonths[mk].OUTPUT[mp.nik]) achMonths[mk].OUTPUT[mp.nik] = {};
            if (!achMonths[mk].WOS[mp.nik]) achMonths[mk].WOS[mp.nik] = {};
            if (!achMonths[mk].DOWNTIME[mp.nik]) achMonths[mk].DOWNTIME[mp.nik] = {};

            achMonths[mk].OUTPUT[mp.nik][d] = outVal;
            achMonths[mk].WOS[mp.nik][d] = wosVal;
            achMonths[mk].DOWNTIME[mp.nik][d] = dtVal;
          } else if (st === 'LIBUR') {
            if (!achMonths[mk].STATUS[mp.nik]) achMonths[mk].STATUS[mp.nik] = {};
            achMonths[mk].STATUS[mp.nik][d] = 'LIBUR';
          }
        });
      }

      Object.keys(attMonths).forEach(mk => {
        const [y, m] = mk.split('_').map(Number);
        saveMonthStore('attendance', line, y, m, attMonths[mk]);
      });
      Object.keys(achMonths).forEach(mk => {
        const [y, m] = mk.split('_').map(Number);
        saveMonthStore('achievements', line, y, m, achMonths[mk]);
      });
    });

    const combinedMaster = Array.from(masterByNik.values());
    saveMasterPool(combinedMaster);
    return combinedMaster;
  }

  /* ================= STANDALONE PORTAL BUTTON ================= */
  function isInIframe() {
    try {
      return window.self !== window.top;
    } catch (e) {
      return true;
    }
  }

  global.MonitoringCommon = {
    APP_BASE_PATH,
    appUrl,
    isStaticHosting,
    hasApiBackend,
    isEmbeddedChild,
    isSameOriginParent,
    safeGetItem,
    safeSetItem,
    safeRemoveItem,
    safeListKeys,
    safeAddStorageListener,
    fnv1aHash,
    startSmartCloudSync,
    MONTH_LABELS,
    MONTH_SHORT,
    TENURE_BUCKETS,
    ALL_LINES,
    LINE_CODE_MAP,
    DEFAULT_GSHEET_ABS_URL,
    DEFAULT_GSHEET_ACH_URL,
    DEFAULT_GSHEET_MASTER_URL,
    MONITORING_CONFIG: (global && global.MONITORING_CONFIG) || null,
    ICONS,
    escapeHtml,
    pad2,
    toISODate,
    formatDisplayDate,
    parseFlexibleDate,
    isLineMatch,
    canonicalLineName,
    isValidProductionLine,
    resolveMpCanonicalLine,
    getLineCode,
    gsheetGet,
    gsheetPost,
    isDemoNik,
    hasRealManpower,
    getActiveGsheetMonth,
    setActiveGsheetMonth,
    fetchMasterManpowerFromGsheets,
    pushMasterManpowerToGsheets,
    parseAttendanceResponse,
    parseAchievementResponse,
    hasNonEmptyMonthData,
    replaceAttendanceStoreFromGsheets,
    replaceAchievementStoreFromGsheets,
    mergeAttendanceStoreIntoLocal,
    mergeAchievementStoreIntoLocal,
    normalizeName,
    normalizeNikKey,
    stripLeadingZeros: normalizeNikKey,
    normalizeMpRecord,
    calculateTenure,
    syncIdentities,
    getIdentityInfo,
    getAllNiksForMp,
    resolveMpDayValue,
    resolveDayFast,
    registerManualNikChange,
    getMasterPool,
    saveMasterPool,
    loadLineRoster,
    saveLineRoster,
    loadAchievementLineRoster,
    saveAchievementLineRoster,
    getExcludedMpKeys,
    excludeMpFromModule,
    unexcludeMpFromModule,
    isMpExcludedFromModule,
    reconcileLineRosterWithMaster,
    reconcileAllLineRostersFromMaster,
    syncAllLinesFromGsheets,
    forceRefreshLineFromGsheets,
    ensureLineMonthsFromGsheets,
    loadTransferLog,
    recordTransfer,
    getMpTransfers,
    countMpRecordsInLine,
    loadMigrationAuditLog,
    saveMigrationAuditLog,
    queueSyncConflicts,
    approveMigrationAuditItem,
    rejectMigrationAuditItem,
    migrateMpRecordsAcrossLines,
    validateAndMigrateAllLines,
    getUnassignedAlertKey,
    getUnassignedMpAlerts,
    saveUnassignedMpAlerts,
    reportUnassignedMp,
    clearUnassignedMpAlert,
    reconcileUnassignedAlertsWithMaster,
    syncUnassignedAlertsFromCloud,
    subscribeUnassignedAlertsCloud,
    broadcastSyncSignal,
    subscribeSyncSignal,
    mountSyncBanner,
    loadAttendanceMeta,
    saveAttendanceMeta,
    getWibMinutes,
    isNsShift,
    getNsTimeWindow,
    matchesShiftFilter,
    normalizeAttendanceCode,
    getAttendanceStatusForMp,
    evaluateAttendanceGate,
    loadLineTargetConfig,
    saveLineTargetConfig,
    fetchLineTargetFromCloud,
    subscribeLineTargetCloud,
    syncAllLineTargetsFromCloud,
    computeEffectiveTargetForMp,
    buildUnifiedMpChronology,
    monthKey,
    loadMonthStore,
    saveMonthStore,
    listStoredMonths,
    showHoverPopover,
    hideHoverPopover,
    buildNamePopoverHtml,
    buildNikPopoverHtml,
    showToast,
    bindExcelNavigation,
    updateTodayButtonVisibility,
    scrollToTodayCenter,
    downloadBlob,
    exportHtmlTableToExcel,
    renderLineChart,
    renderGroupedBarChart,
    renderHorizontalBarChart,
    renderDonutChart,
    renderCorrelationChart,
    generateDemoManpower,
    seedUnifiedDemoData,
    isInIframe
  };
})(window);
