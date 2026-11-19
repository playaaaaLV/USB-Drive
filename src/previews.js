(function () {
  'use strict';

  var jobs = [];
  var observer;
  var worker;
  var ready = false;
  var startupTimer;
  var active;
  var paused = false;
  var background = document.hidden;
  var failures = Object.create(null);
  var diagnostics = [];

  function record(event, detail) {
    diagnostics.push({time: Date.now(), event: event, detail: detail});
    if (diagnostics.length > 80) diagnostics.shift();
  }
  var cached = Object.create(null);
  var cachePrefix = 'usb-preview-2/';
  var readBlockSize = 2 * 1024 * 1024;
  var readBlockCount = 8;

  function showImage(tile, uri) {
    if (!document.body.contains(tile)) return;
    var image = new Image();
    image.alt = '';
    image.onload = function () {
      if (document.body.contains(tile)) tile.appendChild(image);
    };
    image.src = uri;
  }

  function getPreview(key) {
    try { return cached[key] || localStorage.getItem(key); }
    catch (error) { return cached[key]; }
  }

  function stopWorker() {
    if (worker) worker.terminate();
    worker = null;
    ready = false;
    clearTimeout(startupTimer);
  }

  function finish(uri) {
    var job = active;
    if (!job) return;
    record(uri ? 'complete' : 'incomplete', job.uri);
    active = null;
    clearTimeout(job.timer);
    if (job.source) job.source.abort();
    job.source = job.blocks = null;
    try { job.handle.close(); } catch (error) {}
    if (uri && !job.cancelled) {
      if (Object.keys(cached).length >= 1500) cached = Object.create(null);
      cached[job.key] = uri;
      usbPreviewCache.put('frames', job.key, uri);
      try {
        var keys = Object.keys(localStorage).filter(function (key) { return key.indexOf(cachePrefix) === 0; });
        if (keys.length >= 48) localStorage.removeItem(keys[0]);
        localStorage.setItem(job.key, uri);
      } catch (error) {}
      showImage(job.tile, uri);
    }
    setTimeout(next, 0);
  }

  async function readRange(job, offset, length) {
    if (job.streamUnavailable) return null;
    var start = Math.floor(offset / readBlockSize) * readBlockSize;
    var size = Math.min(readBlockSize, job.size - start);
    if (!job.blocks) job.blocks = [];
    var block = job.blocks.filter(function (item) { return item.start === start; })[0];
    if (!block) {
      job.source = new AbortController();
      try {
        var response = await fetch(job.uri, {
          headers: {Range: 'bytes=' + start + '-' + (start + size - 1)},
          signal: job.source.signal
        });
        if (!response.ok || !response.body) throw new Error('File range unavailable');
        var reader = response.body.getReader();
        var bytes = new Uint8Array(size);
        var used = 0;
        while (true) {
          var part = await reader.read();
          if (part.done) break;
          if (used + part.value.length > size) throw new Error('File ranges unsupported');
          bytes.set(part.value, used);
          used += part.value.length;
        }
        if (used !== size) throw new Error('Incomplete file range');
        block = {start: start, bytes: bytes};
        job.blocks.push(block);
        if (job.blocks.length > readBlockCount) job.blocks.shift();
      } finally {
        if (job.source) job.source.abort();
        job.source = null;
      }
    }
    return block.bytes.subarray(offset - start, offset - start + length);
  }

  async function serveRead(job, message) {
    var bytes;
    if (!job.cancelled) {
      try { bytes = await readRange(job, message.offset, message.length); }
      catch (error) {
        job.streamUnavailable = true;
        if (job.source) job.source.abort();
      }
    }
    if (active !== job) return;
    try {
      if (!bytes && !job.cancelled) {
        job.handle.seek(message.offset, 'BEGIN');
        bytes = job.handle.readData(message.length);
      }
      if (bytes) job.bytes.set(bytes);
    } catch (error) { bytes = null; }
    Atomics.store(job.signal, 1, bytes ? bytes.length : -1);
    Atomics.store(job.signal, 0, 1);
    Atomics.notify(job.signal, 0);
  }

  function handleWorkerMessage(event) {
    var message = event.data;
    if (message.type === 'diagnostic') { record('decoder', message.reason); return; }
    if (message.type === 'ready') {
      ready = true;
      clearTimeout(startupTimer);
      next();
      return;
    }
    if (message.type === 'failed') {
      console.warn('Preview decoder:', message.reason);
      stopWorker();
      if (active) finish(null);
      else retryStartup();
      return;
    }
    var job = active;
    if (!job) return;
    if (message.type === 'read') {
      serveRead(job, message);
      return;
    }
    if (!message.frame || job.cancelled) { finish(null); return; }
    var reader = new FileReader();
    reader.onload = function () { if (active === job) finish(reader.result); };
    reader.onerror = function () { if (active === job) finish(null); };
    reader.readAsDataURL(new Blob([message.frame], {type: 'image/jpeg'}));
  }

  function next() {
    if (active || paused || background) return;
    while (jobs.length && !document.body.contains(jobs[0].tile)) jobs.shift();
    if (!jobs.length) return;
    var job = jobs[0];
    var preview = getPreview(job.key);
    if (preview) {
      jobs.shift();
      showImage(job.tile, preview);
      setTimeout(next, 0);
      return;
    }
    try {
      if (!worker) {
        worker = new Worker('video-preview.js');
        worker.onmessage = handleWorkerMessage;
        worker.onerror = function (event) {
          record('worker-error', event.message);
          console.warn('Preview worker:', event.message);
          stopWorker();
          if (active) finish(null);
          else retryStartup();
        };
        startupTimer = setTimeout(function () { stopWorker(); retryStartup(); }, 90000);
      }
      if (!ready) return;
      jobs.shift();
      job.cancelled = false;
      job.streamUnavailable = false;
      var buffer = new SharedArrayBuffer(12 + 256 * 1024);
      job.signal = new Int32Array(buffer, 0, 3);
      job.bytes = new Uint8Array(buffer, 12);
      job.handle = tizen.filesystem.openFile(job.uri, 'r');
      active = job;
      record('start', job.uri);
      job.timer = setTimeout(function () {
        stopWorker();
        finish(null);
      }, 65000);
      worker.postMessage({buffer: buffer, size: job.size});
    } catch (error) {
      stopWorker();
      if (active) finish(null);
      else {
        if (jobs[0] === job) jobs.shift();
        setTimeout(next, 0);
      }
    }
  }

  function retryStartup() {
    if (background || paused) return;
    var job = jobs[0];
    if (!job) return;
    failures[job.key] = (failures[job.key] || 0) + 1;
    if (failures[job.key] >= 2) jobs.shift();
    setTimeout(next, 250);
  }

  function suspendActive() {
    if (!active) return;
    var job = active;
    job.cancelled = true;
    if (document.body.contains(job.tile)) jobs.unshift(job);
    stopWorker();
    finish(null);
  }

  document.addEventListener('visibilitychange', function () {
    background = document.hidden;
    record('visibility', background ? 'hidden' : 'visible');
    if (background) {
      suspendActive();
      if (!ready) stopWorker();
    } else next();
  });

  function cancel() {
    if (!active) return;
    active.cancelled = true;
    if (active.source) active.source.abort();
    Atomics.store(active.signal, 2, 1);
  }

  window.usbPreviews = {
    diagnostics: function () { return {background:background, paused:paused, ready:ready, active:active && active.uri, queued:jobs.length, events:diagnostics.slice()}; },
    watch: async function (tile, file, kind) {
      var uri = file.toURI();
      if (kind === 'Photo') { showImage(tile, uri); return; }
      var size = file.fileSize;
      var updated = file.modified ? file.modified.getTime() : 0;
      var key = cachePrefix + size + '/' + updated + '/' + uri;
      var preview = getPreview(key);
      if (preview) { usbPreviewCache.put('frames', key, preview); showImage(tile, preview); return; }
      var stored = await usbPreviewCache.get('frames', key);
      if (!document.body.contains(tile)) return;
      if (stored && stored.uri) { cached[key] = stored.uri; showImage(tile, stored.uri); return; }
      tile.usbPreview = {tile: tile, uri: uri, size: size, key: key};
      if (window.IntersectionObserver) {
        if (!observer) {
          observer = new IntersectionObserver(function (changes) {
            changes.forEach(function (change) {
              if (!change.isIntersecting) return;
              observer.unobserve(change.target);
              jobs.push(change.target.usbPreview);
            });
            next();
          }, {root: document.getElementById('entries')});
        }
        observer.observe(tile);
      } else {
        jobs.push(tile.usbPreview);
        next();
      }
    },
    reset: function (driveChanged) {
      jobs = [];
      if (observer) observer.disconnect();
      cancel();
      if (driveChanged) cached = Object.create(null);
    },
    pause: function (value) {
      paused = value;
      if (paused && active && !active.cancelled) {
        suspendActive();
      }
      if (!paused) next();
    }
  };
})();
