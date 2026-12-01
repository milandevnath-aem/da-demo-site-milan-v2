// ==========================================
// DataLayer Management System
// Ported from migration-parent-repo/scripts/datalayer.js.
// window.dataLayer holds page state; Launch reads it through custom events
// fired by scripts/custom-events.js.
// ==========================================
// window._dataLayer* / _demosystem4 names are a contract with Launch and blocks.
/* eslint-disable no-underscore-dangle */

window._dataLayerQueue = window._dataLayerQueue || [];
window._dataLayerReady = false;
window._dataLayerUpdating = false;

let _dataLayer = null;

const STORAGE_KEY = 'project_dataLayer';
const STORAGE_TIMESTAMP_KEY = 'project_dataLayer_timestamp';
const STORAGE_TTL = 30 * 24 * 60 * 60 * 1000;
const ECID_SESSION_KEY = 'com.adobe.reactor.dataElements.ECID';

let placeholdersPromise;

/**
 * Reads the site's placeholders sheet (/placeholders.json, Key/Text columns).
 * aem.js in this repo no longer ships fetchPlaceholders, so this is a minimal stand-in.
 * @returns {Promise<Object>} map of Key to Text
 */
export function fetchPlaceholders() {
  if (!placeholdersPromise) {
    placeholdersPromise = fetch(`${window.hlx?.codeBasePath || ''}/placeholders.json`)
      .then((resp) => (resp.ok ? resp.json() : { data: [] }))
      .then((json) => Object.fromEntries((json.data || [])
        .filter((row) => row.Key)
        .map((row) => [row.Key.trim(), row.Text])))
      .catch(() => ({}));
  }
  return placeholdersPromise;
}

function normalizePageTitle(title) {
  if (!title) return title;
  const pipeIndex = title.indexOf('|');
  return pipeIndex !== -1 ? title.slice(pipeIndex + 1).trim() : title;
}

function isObject(item) {
  return item && typeof item === 'object' && !Array.isArray(item);
}

function deepMerge(target, source) {
  if (!target) {
    return isObject(source) ? { ...source } : source;
  }
  const output = { ...target };
  if (isObject(target) && isObject(source)) {
    Object.keys(source).forEach((key) => {
      if (isObject(source[key])) {
        if (!target[key] || !isObject(target[key])) {
          output[key] = { ...source[key] };
        } else {
          output[key] = deepMerge(target[key], source[key]);
        }
      } else {
        output[key] = source[key];
      }
    });
  }
  return output;
}

function getEcidFromSession() {
  try {
    const ecid = sessionStorage.getItem(ECID_SESSION_KEY);
    return (ecid && String(ecid).trim()) || '';
  } catch (e) {
    return '';
  }
}

/** Copies the ECID Launch stored in sessionStorage into the tenant identity block, if present. */
function applyEcidToDataLayer() {
  if (!_dataLayer || !_dataLayer._demosystem4) return;
  const ds = _dataLayer._demosystem4;
  if (!ds.identification) ds.identification = {};
  if (!ds.identification.core) {
    ds.identification.core = {
      ecid: '', email: null, loyaltyId: '', isMember: 'n',
    };
  }
  ds.identification.core.ecid = getEcidFromSession() || ds.identification.core.ecid || '';
}

function normalizeDemosystem4Email() {
  const core = _dataLayer?._demosystem4?.identification?.core;
  if (core && core.email === '') core.email = null;
}

function syncWindowDataLayer() {
  window.dataLayer = _dataLayer;
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(_dataLayer));
    localStorage.setItem(STORAGE_TIMESTAMP_KEY, Date.now().toString());
  } catch (storageError) {
    // eslint-disable-next-line no-console
    console.warn('[datalayer] Could not persist dataLayer:', storageError.message);
  }
}

function getPageNameFromPathname(pathname) {
  const normalized = (pathname || '').replace(/\/+$/, '');
  const segments = normalized.split('/').filter(Boolean);
  if (!segments.length) return 'home';
  const lastSegment = segments[segments.length - 1].toLowerCase();
  return /^[a-z]{2}(?:-[a-z]{2})?$/.test(lastSegment) ? 'home' : lastSegment;
}

function setPageContext() {
  if (!_dataLayer.page) _dataLayer.page = {};
  const title = normalizePageTitle(document.title);
  _dataLayer.page.title = title || _dataLayer.page.title;
  _dataLayer.page.name = (title || '').toLowerCase()
    || getPageNameFromPathname(window.location.pathname);
}

function dispatchDataLayerEvent(eventType = 'initialized') {
  document.dispatchEvent(new CustomEvent('dataLayerUpdated', {
    bubbles: true,
    detail: {
      dataLayer: JSON.parse(JSON.stringify(_dataLayer)),
      type: eventType,
    },
  }));
}

function applyUpdate(updates, merge) {
  _dataLayer = merge ? deepMerge(_dataLayer, updates) : { ..._dataLayer, ...updates };
}

function processDataLayerQueue() {
  if (!window._dataLayerQueue?.length) return;
  window._dataLayerQueue.forEach(({ updates, merge }) => applyUpdate(updates, merge));
  window._dataLayerQueue = [];
  normalizeDemosystem4Email();
  syncWindowDataLayer();
  persist();
  dispatchDataLayerEvent('updated');
}

/**
 * Initial dataLayer shape comes from the "datalayer" placeholder (a JSON string).
 * @returns {Promise<Object>}
 */
async function getInitialDataLayer() {
  try {
    const { datalayer } = await fetchPlaceholders();
    if (!datalayer) {
      // eslint-disable-next-line no-console
      console.warn('[datalayer] Placeholder "datalayer" missing. Initializing with empty dataLayer object.');
      return {};
    }
    return typeof datalayer === 'string' ? JSON.parse(datalayer) : datalayer;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[datalayer] Could not read "datalayer" placeholder:', error);
    return {};
  }
}

export async function buildCustomDataLayer() {
  let restored = false;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const savedAt = parseInt(localStorage.getItem(STORAGE_TIMESTAMP_KEY), 10);
    if (saved && Date.now() - savedAt <= STORAGE_TTL) {
      _dataLayer = JSON.parse(saved);
      restored = true;
    } else {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(STORAGE_TIMESTAMP_KEY);
    }
  } catch (e) {
    // storage blocked or corrupt: fall through to placeholder seed
  }
  if (!_dataLayer) _dataLayer = await getInitialDataLayer();

  applyEcidToDataLayer();
  setPageContext();
  syncWindowDataLayer();
  persist();

  window._dataLayerReady = true;
  processDataLayerQueue();
  setTimeout(() => dispatchDataLayerEvent(restored ? 'restored' : 'initialized'), 0);
}

/**
 * Merge (default) or shallow-replace top-level keys in the dataLayer.
 * Calls made before the dataLayer is ready are queued and replayed.
 */
window.updateDataLayer = (updates, merge = true) => {
  if (!updates || typeof updates !== 'object') {
    // eslint-disable-next-line no-console
    console.error('Invalid updates provided to updateDataLayer');
    return;
  }
  if (!window._dataLayerReady || !_dataLayer) {
    window._dataLayerQueue.push({ updates, merge });
    return;
  }
  window._dataLayerUpdating = true;
  applyUpdate(updates, merge);
  normalizeDemosystem4Email();
  syncWindowDataLayer();
  persist();
  window._dataLayerUpdating = false;
  dispatchDataLayerEvent('updated');
};

window.resetDataLayerToInitial = async (options = {}) => {
  window._dataLayerUpdating = true;
  _dataLayer = JSON.parse(JSON.stringify(await getInitialDataLayer()));
  if (options.preserveEcid !== false) applyEcidToDataLayer();
  if (options.updatePageContext !== false) setPageContext();
  normalizeDemosystem4Email();
  syncWindowDataLayer();
  persist();
  window._dataLayerUpdating = false;
  dispatchDataLayerEvent('replaced');
};

window.getDataLayerProperty = (path) => {
  if (!_dataLayer) return undefined;
  let value = _dataLayer;
  if (path) {
    const found = path.split('.').every((key) => {
      if (value && typeof value === 'object' && key in value) {
        value = value[key];
        return true;
      }
      return false;
    });
    if (!found) return undefined;
  }
  return typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value;
};

window.clearDataLayer = () => {
  window._dataLayerQueue = [];
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_TIMESTAMP_KEY);
};

window.getDataLayerQueueStatus = () => ({
  ready: window._dataLayerReady,
  dataLayerQueueLength: window._dataLayerQueue ? window._dataLayerQueue.length : 0,
  dataLayerQueue: window._dataLayerQueue || [],
});

// XDM consent fields want 'y' / 'n'
window.getDataLayerYesNo = (val) => {
  const v = String(val ?? '').toLowerCase();
  return val === true || val === 1 || v === 'y' || v === 'yes' ? 'y' : 'n';
};

// XDM date-time without milliseconds, e.g. "2026-03-10T18:30:00Z"
window.getDataLayerDate = (val) => {
  const s = String(val ?? '').trim();
  if (!s) return '';
  const stripMs = (iso) => iso.replace(/\.\d{3}Z$/i, 'Z');
  if (s.includes('T')) return stripMs(s);
  const match = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}T00:00:00Z`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : stripMs(d.toISOString());
};

buildCustomDataLayer();
