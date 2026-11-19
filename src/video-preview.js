/* global createFFmpegCore */
'use strict';

importScripts('vendor/ffmpeg-core.js');

var coreReady = new Promise(function (resolve, reject) {
  var request = new XMLHttpRequest();
  request.open('GET', 'vendor/ffmpeg-core.wasm');
  request.responseType = 'arraybuffer';
  request.onload = function () {
    createFFmpegCore({
      wasmBinary: new Uint8Array(request.response),
      noExitRuntime: true,
      print: function () {},
      printErr: function () {}
    }).then(resolve, reject);
  };
  request.onerror = reject;
  request.send();
});
coreReady.then(function (core) {
  core.setLogger(function (message) {
    if (message.type === 'stderr' && message.message !== 'Aborted()') self.postMessage({type:'diagnostic', reason:message.message});
  });
  self.postMessage({type: 'ready'});
}, function (error) {
  self.postMessage({type: 'failed', reason: String(error)});
});

function mountVideo(fs, source) {
  var signal = new Int32Array(source.buffer, 0, 3);
  var bytes = new Uint8Array(source.buffer, 12);
  var start = 0;
  var available = 0;
  var node = fs.create('/video', 0o444);
  // Pin to the public MEMFS fields in @ffmpeg/core 0.12.0.
  node.usedBytes = source.size;
  node.stream_ops = Object.assign({}, node.stream_ops, {
    read: function (stream, target, offset, length, position) {
      if (position >= source.size || Atomics.load(signal, 2)) return 0;
      if (position < start || position >= start + available) {
        start = Math.floor(position / bytes.length) * bytes.length;
        Atomics.store(signal, 0, 0);
        self.postMessage({type: 'read', offset: start, length: Math.min(bytes.length, source.size - start)});
        if (Atomics.wait(signal, 0, 0, 8000) === 'timed-out') {
          Atomics.store(signal, 2, 1);
          return 0;
        }
        available = Atomics.load(signal, 1);
        if (available <= 0) return 0;
      }
      var index = position - start;
      var count = Math.min(length, available - index);
      target.set(bytes.subarray(index, index + count), offset);
      return count;
    }
  });
}

function snapshot(core, second, keyframes) {
  var args = ['-nostdin', '-v', 'error', '-ss', String(second)];
  if (keyframes) args.push('-noaccurate_seek', '-probesize', '1048576', '-analyzeduration', '1000000', '-skip_frame', 'nokey');
  args.push('-i', '/video', '-map', '0:V:0', '-an', '-sn', '-vsync', '0', '-frames:v', '1',
    '-vf', 'scale=384:-2', '-c:v', 'mjpeg', '-huffman', 'default', '-q:v', '5', '/frame.jpg');
  try { core.exec.apply(core, args); }
  finally { core.reset(); }
  var frame;
  try { frame = core.FS.readFile('/frame.jpg'); }
  catch (error) { return null; }
  core.FS.unlink('/frame.jpg');
  return frame.length > 0 ? frame : null;
}

function isDark(frame) {
  if (!self.createImageBitmap || !self.OffscreenCanvas) return Promise.resolve(false);
  return createImageBitmap(new Blob([frame], {type: 'image/jpeg'})).then(function (image) {
    var context = new OffscreenCanvas(32, 18).getContext('2d');
    context.drawImage(image, 0, 0, 32, 18);
    image.close();
    var pixels = context.getImageData(0, 0, 32, 18).data;
    var visible = 0;
    for (var i = 0; i < pixels.length; i += 4) {
      if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 66) visible++;
    }
    return visible < 48;
  }, function () { return true; });
}

async function pickFrame(core, signal) {
  var samples = [[12, true], [28, true], [45, true], [3, true], [0.7, false], [0.15, false]];
  for (var i = 0; i < samples.length; i++) {
    if (Atomics.load(signal, 2)) return null;
    var frame = snapshot(core, samples[i][0], samples[i][1]);
    if (frame && !(await isDark(frame))) return frame;
  }
  return null;
}

self.onmessage = async function (event) {
  try {
    var core = await coreReady;
    mountVideo(core.FS, event.data);
    var frame;
    try { frame = await pickFrame(core, new Int32Array(event.data.buffer, 0, 3)); }
    finally { core.FS.unlink('/video'); }
    self.postMessage({type: 'result', frame: frame}, frame ? [frame.buffer] : []);
  } catch (error) {
    self.postMessage({type: 'failed', reason: String(error)});
  }
};


