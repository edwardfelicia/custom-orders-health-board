/* Review flags are browser-local and apply only to the currently saved ClickUp snapshot.
 * Nothing in this module changes ClickUp tasks or the Firestore snapshot.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NFReviewState = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const STORAGE_KEY = 'nf-operations-reviewed-v1';
  const LIMIT = 500;

  const SCOPES=['custom','mold','roadmap','adhoc','improvements'];
  function scope_(workspace) { return SCOPES.includes(workspace)?workspace:'custom'; }
  function key(workspace, taskId) {
    const scope = scope_(workspace);
    return scope + ':' + String(taskId);
  }

  function validEntry(entry) {
    return entry && typeof entry === 'object' &&
      typeof entry.hiddenSync === 'string' && typeof entry.returnedSync === 'string';
  }

  function load(storage) {
    try {
      const value = JSON.parse(storage.getItem(STORAGE_KEY) || '{}');
      if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
      const entries = Object.entries(value).filter(([k, v]) =>
        /^(custom|mold|roadmap|adhoc|improvements):[A-Za-z0-9_-]{1,70}$/.test(k) && validEntry(v));
      return Object.fromEntries(entries.slice(-LIMIT));
    } catch (_) { return {}; }
  }

  function save(storage, records) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(records));
      return true;
    } catch (_) { return false; }
  }

  function isHidden(records, workspace, taskId, sync) {
    const entry = records[key(workspace, taskId)];
    return Boolean(sync && entry && entry.hiddenSync === sync);
  }

  function isReturned(records, workspace, taskId, sync) {
    const entry = records[key(workspace, taskId)];
    return Boolean(sync && entry && !entry.hiddenSync && entry.returnedSync === sync);
  }

  function mark(records, workspace, taskId, sync) {
    if (!sync) return records;
    return Object.assign({}, records, {
      [key(workspace, taskId)]: {hiddenSync:sync, returnedSync:''}
    });
  }

  function restore(records, workspace, sync) {
    const prefix = (scope_(workspace)+':');
    return Object.fromEntries(Object.entries(records).filter(([k, v]) =>
      !(k.startsWith(prefix) && v.hiddenSync === sync)));
  }

  function countHidden(records, workspace, sync) {
    const prefix = (scope_(workspace)+':');
    return Object.entries(records).filter(([k, v]) =>
      k.startsWith(prefix) && v.hiddenSync === sync).length;
  }

  // Only a newer *successful* snapshot expires a Reviewed checkbox.
  // A still-flagged item gets a "returned" indicator for one snapshot,
  // while resolved or missing items are forgotten.
  function reconcile(records, sync, flaggedKeys) {
    if (!sync) return {};
    const keys = new Set(flaggedKeys);
    const current = Date.parse(sync);
    const result = {};
    for (const [k, entry] of Object.entries(records)) {
      if (!keys.has(k) || !validEntry(entry)) continue;
      if (entry.hiddenSync === sync || entry.returnedSync === sync) {
        result[k] = entry;
      } else if (entry.returnedSync) {
        // The "still needs attention" badge was already shown for one sync.
        continue;
      } else if (entry.hiddenSync && Date.parse(entry.hiddenSync) < current) {
        result[k] = {hiddenSync:'', returnedSync:sync};
      } else if (entry.hiddenSync && Date.parse(entry.hiddenSync) > current) {
        // Do not lose a review if an older cached board was loaded.
        result[k] = entry;
      }
    }
    return result;
  }

  return {STORAGE_KEY, key, load, save, isHidden, isReturned,
    mark, restore, countHidden, reconcile};
}));