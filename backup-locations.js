/* 目录句柄只保存在本机 IndexedDB，不进入系统备份；选择器始终由点击触发。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.TianDaoBackupLocations = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var KEYS = ['export-folder', 'import-folder', 'update-folder', 'export-file', 'import-file', 'update-file'];
  function create(getIndexedDB, onChange) {
    var handles = Object.create(null), selected = new Set();
    var addresses = Object.create(null), displayed = Object.create(null), edited = new Set();
    function valid(handle) { return handle && ['directory', 'file'].includes(handle.kind) && typeof handle.name === 'string'; }
    function matchAddress(key) {
      var current = handles[key], saved = addresses[key];
      delete displayed[key];
      if (!current || !saved || current.name !== saved.handle.name) { return; }
      if (current === saved.handle) { displayed[key] = saved.path; return; }
      if (!current.isSameEntry) { return; }
      // 同名目录可能位于不同磁盘。核对在后台进行，不能阻塞读取备份。
      Promise.resolve().then(function () { return current.isSameEntry(saved.handle); }).then(function (same) {
        if (same && handles[key] === current && addresses[key] === saved) {
          displayed[key] = saved.path;
          if (onChange) { onChange(); }
        }
      }).catch(function () { /* 无法核对时只显示目录名称。 */ });
    }
    var database = new Promise(function (resolve) {
      try {
        var abandoned = false;
        var request = getIndexedDB().open((typeof window !== 'undefined' && window.PracticeLink ? window.PracticeLink.storagePrefix : '') + 'tiandao.backup-locations', 1);
        request.onupgradeneeded = function () { request.result.createObjectStore('handles'); };
        request.onerror = request.onblocked = function () { abandoned = true; resolve(null); };
        request.onsuccess = function () {
          var db = request.result;
          if (abandoned) { db.close(); return; }
          db.onversionchange = function () { db.close(); };
          resolve(db);
        };
      } catch (error) { resolve(null); }
    });
    var ready = database.then(function (db) {
      if (!db) { return; }
      return new Promise(function (resolve) {
        try {
          var transaction = db.transaction('handles', 'readonly');
          var store = transaction.objectStore('handles');
          KEYS.forEach(function (key) {
            var request = store.get(key);
            request.onsuccess = function () {
              // 页面刚打开时的新选择不能被尚未读完的旧位置覆盖。
              if (!selected.has(key) && valid(request.result)) { handles[key] = request.result; }
            };
            if (key === 'update-folder' || key === 'import-folder') {
              var address = store.get(key + '.address');
              address.onsuccess = function () {
                var item = address.result;
                if (!edited.has(key) && item && valid(item.handle) && typeof item.path === 'string') { addresses[key] = item; }
              };
            }
          });
          transaction.oncomplete = transaction.onabort = transaction.onerror = function () { resolve(); };
        } catch (error) { resolve(); }
      });
    }).then(function () {
      Object.keys(addresses).forEach(matchAddress);
      if (onChange) { onChange(); }
    });
    function write(key, value) {
      return database.then(function (db) {
        if (!db) { return false; }
        return new Promise(function (resolve) {
          try {
            var transaction = db.transaction('handles', 'readwrite');
            var store = transaction.objectStore('handles');
            if (value === null) { store.delete(key); } else { store.put(value, key); }
            transaction.oncomplete = function () { resolve(true); };
            transaction.onabort = transaction.onerror = function () { resolve(false); };
          } catch (error) { resolve(false); }
        });
      });
    }
    function remember(key, handle) {
      if (!KEYS.includes(key) || !valid(handle)) { return Promise.resolve(false); }
      selected.add(key);
      handles[key] = handle;
      matchAddress(key);
      if (onChange) { onChange(); }
      return write(key, handle);
    }
    function rememberAddress(key, handle, path) {
      if (handles[key] !== handle || !valid(handle) || handle.kind !== 'directory') { return Promise.resolve(false); }
      edited.add(key);
      addresses[key] = path ? { handle: handle, path: path } : null;
      matchAddress(key);
      if (onChange) { onChange(); }
      return write(key + '.address', addresses[key]);
    }
    function get(key) { return handles[key] || null; }
    function options(key, values) {
      var handle = get(key);
      if (!handle && key === 'import-folder') { handle = get('update-folder'); }
      if (!handle && key === 'update-folder') { handle = get('import-folder'); }
      var result = Object.assign({}, values, { id: 'tiandao-' + key });
      if (handle) { result.startIn = handle; }
      return result;
    }
    return { ready: ready, remember: remember, get: get, options: options,
      address: function (key) { return displayed[key] || ''; }, rememberAddress: rememberAddress };
  }
  return { create: create };
});
