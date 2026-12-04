import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const auth = getAuth(app);

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId || null,
      providerInfo: (auth.currentUser?.providerData || []).map((provider) => ({
        providerId: provider.providerId,
        email: provider.email
      }))
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

const CANONICAL_LINES = [
  'ACCESSORIES',
  'CAT',
  'CRIMPING',
  'CUTTING',
  'JOINTING',
  'MVVS',
  'SMV',
  'WIRE COLLECT'
];

const LINE_ALIAS_MAP = {
  ACC: 'ACCESSORIES',
  ACCESSORIES: 'ACCESSORIES',
  CAT: 'CAT',
  CRIMP: 'CRIMPING',
  CRIMPING: 'CRIMPING',
  CUT: 'CUTTING',
  CUTTING: 'CUTTING',
  JOINT: 'JOINTING',
  JOINTING: 'JOINTING',
  MVVS: 'MVVS',
  SMV: 'SMV',
  WC: 'WIRE COLLECT',
  'WIRE COLLECT': 'WIRE COLLECT',
  WIRE_COLLECT: 'WIRE COLLECT',
  WIRECOLLECT: 'WIRE COLLECT'
};

function canonicalLineName(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  return LINE_ALIAS_MAP[s] || s;
}

function toLineDocId(line) {
  const canon = canonicalLineName(line);
  if (!CANONICAL_LINES.includes(canon)) return null;
  return canon === 'WIRE COLLECT' ? 'WIRE_COLLECT' : canon;
}

const TENURE_KEYS = ['lt1m', '1_3m', '4_6m', '6_12m', 'gt1y'];
const cachedVersionByLine = new Map();

function sanitizeMainMap(rawMain) {
  const out = {};
  if (!rawMain || typeof rawMain !== 'object' || Array.isArray(rawMain)) return out;
  const keys = Object.keys(rawMain).slice(0, 100);
  for (const k of keys) {
    const sec = String(k || '').trim().slice(0, 64);
    if (!sec || sec === '-') continue;
    const item = rawMain[k];
    if (!item || typeof item !== 'object') continue;
    const output = Number(item.output);
    const wos = Number(item.wos);
    out[sec] = {
      output: Number.isFinite(output) && output >= 0 ? output : 0,
      wos: Number.isFinite(wos) && wos >= 0 ? wos : 0
    };
  }
  return out;
}

function sanitizeMatrixMap(rawMatrix) {
  const out = {};
  if (!rawMatrix || typeof rawMatrix !== 'object' || Array.isArray(rawMatrix)) return out;
  const keys = Object.keys(rawMatrix).slice(0, 100);
  for (const k of keys) {
    const sec = String(k || '').trim().slice(0, 64);
    if (!sec || sec === '-') continue;
    const item = rawMatrix[k];
    if (!item || typeof item !== 'object') continue;
    const row = {};
    for (const bk of TENURE_KEYS) {
      if (item[bk] !== undefined && item[bk] !== '') {
        const val = Number(item[bk]);
        if (Number.isFinite(val)) {
          row[bk] = Math.max(0, Math.min(200, val));
        }
      }
    }
    if (Object.keys(row).length > 0) {
      out[sec] = row;
    }
  }
  return out;
}

function parseSnapshotData(canonLine, snap) {
  if (!snap || !snap.exists()) {
    return {
      exists: false,
      line: canonLine,
      main: {},
      matrix: {},
      version: 0,
      updatedAtIso: null,
      updatedBy: null
    };
  }
  const data = snap.data() || {};
  const main = sanitizeMainMap(data.main);
  const matrix = sanitizeMatrixMap(data.matrix);
  const version = Number.isFinite(Number(data.version)) && Number(data.version) >= 1 ? Number(data.version) : 1;
  cachedVersionByLine.set(canonLine, version);
  let updatedAtIso = null;
  if (data.updatedAt && typeof data.updatedAt.toDate === 'function') {
    updatedAtIso = data.updatedAt.toDate().toISOString();
  } else if (typeof data.updatedAt === 'string') {
    updatedAtIso = data.updatedAt;
  }
  return {
    exists: true,
    line: canonLine,
    main,
    matrix,
    version,
    updatedAtIso,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : null
  };
}

async function fetchLineTarget(line, options) {
  const canon = canonicalLineName(line);
  const docId = toLineDocId(canon);
  if (!docId) return null;
  const path = `line_targets/${docId}`;
  const docRef = doc(db, 'line_targets', docId);
  try {
    const snap = options && options.forceServer ? await getDocFromServer(docRef) : await getDoc(docRef);
    return parseSnapshotData(canon, snap);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function fetchAllLineTargets(options) {
  const results = await Promise.all(
    CANONICAL_LINES.map((line) => fetchLineTarget(line, options).catch(() => null))
  );
  const map = {};
  results.forEach((res) => {
    if (res && res.exists) {
      map[res.line] = res;
    }
  });
  return map;
}

async function saveLineTarget(line, cfg, meta) {
  const canon = canonicalLineName(line);
  const docId = toLineDocId(canon);
  if (!docId) {
    throw new Error(`Line tidak valid untuk target server: ${line}`);
  }
  const path = `line_targets/${docId}`;
  const docRef = doc(db, 'line_targets', docId);

  let prevVersion = cachedVersionByLine.get(canon) || 0;
  if (!prevVersion) {
    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        const d = existingSnap.data() || {};
        prevVersion = Number.isFinite(Number(d.version)) ? Number(d.version) : 1;
      }
    } catch (_e) {
      prevVersion = 0;
    }
  }

  const nextVersion = prevVersion + 1;
  const updatedByRaw = (meta && meta.updatedBy) ? String(meta.updatedBy) : 'Monitoring Line';
  const updatedBy = updatedByRaw.trim().slice(0, 80) || 'Monitoring Line';

  const payload = {
    line: canon,
    main: sanitizeMainMap(cfg && cfg.main),
    matrix: sanitizeMatrixMap(cfg && cfg.matrix),
    updatedAt: serverTimestamp(),
    updatedBy,
    version: nextVersion
  };

  try {
    await setDoc(docRef, payload);
    cachedVersionByLine.set(canon, nextVersion);
    return {
      ok: true,
      line: canon,
      main: payload.main,
      matrix: payload.matrix,
      version: nextVersion,
      updatedBy
    };
  } catch (error) {
    handleFirestoreError(error, prevVersion > 0 ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

function subscribeLineTarget(line, onUpdate, onError) {
  const canon = canonicalLineName(line);
  const docId = toLineDocId(canon);
  if (!docId) return () => {};
  const path = `line_targets/${docId}`;
  const docRef = doc(db, 'line_targets', docId);

  return onSnapshot(
    docRef,
    (snap) => {
      const parsed = parseSnapshotData(canon, snap);
      if (typeof onUpdate === 'function') {
        onUpdate({
          ...parsed,
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites
        });
      }
    },
    (error) => {
      if (typeof onError === 'function') {
        onError(error);
      }
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (_ignored) {
        // Error already logged cleanly as FirestoreErrorInfo JSON
      }
    }
  );
}

function subscribeAllLineTargets(onLineUpdate, onError) {
  const unsubs = CANONICAL_LINES.map((line) =>
    subscribeLineTarget(line, onLineUpdate, onError)
  );
  return () => {
    unsubs.forEach((fn) => {
      try {
        if (typeof fn === 'function') fn();
      } catch (_e) { /* ignore */ }
    });
  };
}

let cachedMasterSyncVersion = 0;
let cachedUnassignedAlertsVersion = 0;

function sanitizeUnassignedAlertEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const nik = String(raw.nik || '').trim().slice(0, 48);
  if (!nik) return null;
  return {
    nik,
    name: String(raw.name || nik).trim().slice(0, 100),
    fromLine: String(raw.fromLine || '').trim().slice(0, 32),
    section: String(raw.section || '-').trim().slice(0, 64),
    shift: String(raw.shift || '').trim().slice(0, 24),
    removedAt: String(raw.removedAt || new Date().toISOString()).trim().slice(0, 40),
    note: String(raw.note || 'Dikeluarkan dari Line (Absensi & Achievements) dan tidak memiliki Line lain.').trim().slice(0, 200)
  };
}

function sanitizeUnassignedAlertsMap(rawMap) {
  const out = {};
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return out;
  const keys = Object.keys(rawMap).slice(0, 200);
  for (const k of keys) {
    const cleanKey = String(k || '').trim().slice(0, 64);
    if (!cleanKey) continue;
    const item = sanitizeUnassignedAlertEntry(rawMap[k]);
    if (item) out[cleanKey] = item;
  }
  return out;
}

async function publishMasterSyncSignal(meta) {
  const path = 'app_sync/master_mp';
  const docRef = doc(db, 'app_sync', 'master_mp');
  let prevVersion = cachedMasterSyncVersion || 0;
  if (!prevVersion) {
    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const d = snap.data() || {};
        prevVersion = Number.isFinite(Number(d.version)) ? Number(d.version) : 1;
      }
    } catch (_e) {
      prevVersion = 0;
    }
  }
  const nextVersion = prevVersion + 1;
  const signalId = String((meta && meta.signalId) || `MSYNC_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`).trim().slice(0, 80);
  const reason = String((meta && meta.reason) || 'Master MP diperbarui').trim().slice(0, 160) || 'Master MP diperbarui';
  const updatedBy = String((meta && meta.updatedBy) || 'Monitoring App').trim().slice(0, 80) || 'Monitoring App';

  const payload = {
    signalId,
    reason,
    updatedBy,
    version: nextVersion,
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(docRef, payload);
    cachedMasterSyncVersion = nextVersion;
    return { ok: true, signalId, reason, updatedBy, version: nextVersion };
  } catch (error) {
    handleFirestoreError(error, prevVersion > 0 ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

function subscribeMasterSyncSignal(onUpdate, onError) {
  const path = 'app_sync/master_mp';
  const docRef = doc(db, 'app_sync', 'master_mp');
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap || !snap.exists()) return;
      const d = snap.data() || {};
      const version = Number.isFinite(Number(d.version)) ? Number(d.version) : 1;
      cachedMasterSyncVersion = Math.max(cachedMasterSyncVersion, version);
      let updatedAtIso = null;
      if (d.updatedAt && typeof d.updatedAt.toDate === 'function') {
        updatedAtIso = d.updatedAt.toDate().toISOString();
      }
      if (typeof onUpdate === 'function') {
        onUpdate({
          signalId: String(d.signalId || ''),
          reason: String(d.reason || ''),
          updatedBy: String(d.updatedBy || ''),
          version,
          updatedAtIso,
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites
        });
      }
    },
    (error) => {
      if (typeof onError === 'function') onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (_ignored) { /* logged */ }
    }
  );
}

async function fetchUnassignedAlerts(options) {
  const path = 'app_sync/unassigned_alerts';
  const docRef = doc(db, 'app_sync', 'unassigned_alerts');
  try {
    const snap = options && options.forceServer ? await getDocFromServer(docRef) : await getDoc(docRef);
    if (!snap.exists()) {
      return { exists: false, alerts: {}, version: 0, updatedAtIso: null, updatedBy: null };
    }
    const d = snap.data() || {};
    const alerts = sanitizeUnassignedAlertsMap(d.alerts);
    const version = Number.isFinite(Number(d.version)) && Number(d.version) >= 1 ? Number(d.version) : 1;
    cachedUnassignedAlertsVersion = Math.max(cachedUnassignedAlertsVersion, version);
    let updatedAtIso = null;
    if (d.updatedAt && typeof d.updatedAt.toDate === 'function') {
      updatedAtIso = d.updatedAt.toDate().toISOString();
    }
    return {
      exists: true,
      alerts,
      version,
      updatedAtIso,
      updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : null
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function saveUnassignedAlerts(alertsMap, meta) {
  const path = 'app_sync/unassigned_alerts';
  const docRef = doc(db, 'app_sync', 'unassigned_alerts');
  let prevVersion = cachedUnassignedAlertsVersion || 0;
  if (!prevVersion) {
    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const d = snap.data() || {};
        prevVersion = Number.isFinite(Number(d.version)) ? Number(d.version) : 1;
      }
    } catch (_e) {
      prevVersion = 0;
    }
  }
  const nextVersion = prevVersion + 1;
  const updatedBy = String((meta && meta.updatedBy) || 'Monitoring Line').trim().slice(0, 80) || 'Monitoring Line';
  const cleanAlerts = sanitizeUnassignedAlertsMap(alertsMap);

  const payload = {
    alerts: cleanAlerts,
    updatedBy,
    version: nextVersion,
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(docRef, payload);
    cachedUnassignedAlertsVersion = nextVersion;
    return { ok: true, alerts: cleanAlerts, version: nextVersion, updatedBy };
  } catch (error) {
    handleFirestoreError(error, prevVersion > 0 ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

async function upsertUnassignedAlert(key, alertEntry, meta) {
  const current = await fetchUnassignedAlerts({ forceServer: true }).catch(() => ({ alerts: {} }));
  const next = { ...(current && current.alerts ? current.alerts : {}) };
  const cleanKey = String(key || (alertEntry && alertEntry.nik) || '').trim().slice(0, 64);
  const cleanItem = sanitizeUnassignedAlertEntry(alertEntry);
  if (!cleanKey || !cleanItem) return { ok: false };
  next[cleanKey] = cleanItem;
  return saveUnassignedAlerts(next, meta);
}

async function removeUnassignedAlertsByKeys(keysToRemove, meta) {
  const keys = Array.isArray(keysToRemove) ? keysToRemove.map(k => String(k || '').trim()).filter(Boolean) : [];
  if (keys.length === 0) return { ok: true, changed: false };
  const current = await fetchUnassignedAlerts({ forceServer: true }).catch(() => ({ alerts: {} }));
  const next = { ...(current && current.alerts ? current.alerts : {}) };
  let changed = false;
  keys.forEach(k => {
    if (Object.prototype.hasOwnProperty.call(next, k)) {
      delete next[k];
      changed = true;
    }
  });
  if (!changed) return { ok: true, changed: false, alerts: next };
  const res = await saveUnassignedAlerts(next, meta);
  return { ...res, changed: true };
}

function subscribeUnassignedAlerts(onUpdate, onError) {
  const path = 'app_sync/unassigned_alerts';
  const docRef = doc(db, 'app_sync', 'unassigned_alerts');
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap || !snap.exists()) {
        if (typeof onUpdate === 'function') {
          onUpdate({ exists: false, alerts: {}, version: 0, fromCache: snap ? snap.metadata.fromCache : false });
        }
        return;
      }
      const d = snap.data() || {};
      const alerts = sanitizeUnassignedAlertsMap(d.alerts);
      const version = Number.isFinite(Number(d.version)) ? Number(d.version) : 1;
      cachedUnassignedAlertsVersion = Math.max(cachedUnassignedAlertsVersion, version);
      if (typeof onUpdate === 'function') {
        onUpdate({
          exists: true,
          alerts,
          version,
          updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : null,
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites
        });
      }
    },
    (error) => {
      if (typeof onError === 'function') onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (_ignored) { /* logged */ }
    }
  );
}

if (typeof window !== 'undefined') {
  window.FirebaseTargetSync = {
    CANONICAL_LINES,
    toLineDocId,
    canonicalLineName,
    fetchLineTarget,
    fetchAllLineTargets,
    saveLineTarget,
    subscribeLineTarget,
    subscribeAllLineTargets,
    publishMasterSyncSignal,
    subscribeMasterSyncSignal,
    fetchUnassignedAlerts,
    saveUnassignedAlerts,
    upsertUnassignedAlert,
    removeUnassignedAlertsByKeys,
    subscribeUnassignedAlerts,
    testConnection
  };
}
