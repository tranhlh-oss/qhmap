/* QH Map – lưu trữ "Dự án" trên thiết bị (IndexedDB): file bản đồ, điểm đánh dấu, hành trình, cài đặt. */
(function () {
  'use strict';
  const QH = window.QH = window.QH || {};
  const DB = 'qhmap', VER = 1;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      if (!('indexedDB' in window)) return rej(new Error('Trình duyệt không hỗ trợ IndexedDB'));
      const r = indexedDB.open(DB, VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        for (const s of ['files', 'marks', 'tracks']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }

  function tx(store, mode, fn) {
    return open().then(d => new Promise((res, rej) => {
      const t = d.transaction(store, mode), s = t.objectStore(store);
      const out = fn(s);
      t.oncomplete = () => res(out && 'result' in out ? out.result : out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Giao dịch bị huỷ (có thể hết dung lượng)'));
    }));
  }

  QH.store = {
    all: s => tx(s, 'readonly', st => st.getAll()),
    get: (s, id) => tx(s, 'readonly', st => st.get(id)),
    put: (s, obj) => tx(s, 'readwrite', st => st.put(obj)),
    del: (s, id) => tx(s, 'readwrite', st => st.delete(id)),
    getKV: k => tx('kv', 'readonly', st => st.get(k)),
    setKV: (k, v) => tx('kv', 'readwrite', st => st.put(v, k)),
    async usage() {
      if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate();
      return null;
    },
    async persist() {
      if (navigator.storage && navigator.storage.persist) return navigator.storage.persist();
      return false;
    }
  };
  QH.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
})();
