/* Shared persistent cache. All failures fall back to normal decoding. */
(function (root) {
  'use strict';
  var database;
  function open() {
    if (database) return database;
    database = new Promise(function (resolve) {
      if (!root.indexedDB) { resolve(null); return; }
      var request;
      try { request = indexedDB.open('usb-drive-preview-cache', 2); }
      catch (error) { resolve(null); return; }
      request.onupgradeneeded = function () {
        var db = request.result;
        if (db.objectStoreNames.contains('modules')) db.deleteObjectStore('modules');
        if (!db.objectStoreNames.contains('frames')) {
          var frames = db.createObjectStore('frames', {keyPath: 'key'});
          frames.createIndex('used', 'used');
        }
      };
      request.onsuccess = function () {
        var db = request.result;
        db.onversionchange = function () { db.close(); database = null; };
        resolve(db);
      };
      request.onerror = request.onblocked = function () { resolve(null); };
    });
    return database;
  }
  function get(store, key) {
    return open().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var request = db.transaction(store).objectStore(store).get(key);
          request.onsuccess = function () { resolve(request.result || null); };
          request.onerror = function () { resolve(null); };
        } catch (error) { resolve(null); }
      });
    });
  }
  function put(store, key, value) {
    return open().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(store, 'readwrite');
          var items = tx.objectStore(store);
          if (store === 'frames') {
            items.put({key: key, uri: value, used: Date.now()});
            var count = items.count();
            count.onsuccess = function () {
              var excess = count.result - 1500;
              if (excess <= 0) return;
              items.index('used').openCursor().onsuccess = function (event) {
                var cursor = event.target.result;
                if (!cursor || excess-- <= 0) return;
                cursor.delete(); cursor.continue();
              };
            };
          } else items.put(value, key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = tx.onabort = function () { resolve(false); };
        } catch (error) { resolve(false); }
      });
    });
  }
  root.usbPreviewCache = {get: get, put: put};
})(typeof self !== 'undefined' ? self : window);

