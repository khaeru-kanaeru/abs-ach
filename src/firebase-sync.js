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
    testConnection
  };
}
