(function () {
  'use strict';

  var browser = document.getElementById('browser');
  var folder = document.getElementById('folder');
  var status = document.getElementById('status');
  var entries = document.getElementById('entries');
  var viewer = document.getElementById('viewer');
  var photo = document.getElementById('photo');
  var playerSurface = document.getElementById('player');
  var mediaName = document.getElementById('media-name');
  var mediaStatus = document.getElementById('media-status');
  var toggle = document.getElementById('toggle');
  var close = document.getElementById('close');
  var timeline = document.getElementById('timeline');
  var seek = document.getElementById('seek');
  var elapsed = document.getElementById('elapsed');
  var duration = document.getElementById('duration');
  var previous = document.getElementById('previous');
  var next = document.getElementById('next');
  var rewind = document.getElementById('rewind');
  var forward = document.getElementById('forward');
  var audioTrack = document.getElementById('audio-track');
  var subtitles = document.getElementById('subtitles');
  var subtitleText = document.getElementById('subtitle-text');
  var storage = null;
  var trail = [];
  var listingRequest = 0;
  var loadingFolderTile;
  var mediaRequest = 0;
  var scanTimer;
  var player;
  var returnFocus;
  var currentMedia;
  var mediaFiles = [];
  var length = 0;
  var position = 0;
  var seeking = false;
  var audioTracks = [];
  var subtitleTracks = [];
  var subtitleIndex = -1;
  var subtitleTimer;
  var remoteKeys = {};
  var stockLaunch;
  var storageChanged = false;
  var moveSelection;
  var moving = false;
  var systemFolders = /^(system volume information|\$recycle\.bin|recycler|lost\+found|__macosx|\.spotlight-v100|\.fseventsd|\.temporaryitems|\.trash(?:es|-\d+)?|\.documentrevisions-v100)$/;
  var videoMime = {
    '3gp': 'video/3gpp', asf: 'video/x-ms-asf', avi: 'video/x-msvideo',
    flv: 'video/x-flv', mkv: 'video/x-matroska', mov: 'video/quicktime',
    mp4: 'video/mp4', mpeg: 'video/mpeg', mpg: 'video/mpeg',
    m2ts: 'video/mp2t', mts: 'video/mp2t', ts: 'video/mp2t',
    webm: 'video/webm', wmv: 'video/x-ms-wmv'
  };

  function setStatus(message) {
    status.textContent = message;
  }

  function setLoadingFolderTile(tile) {
    if (loadingFolderTile) loadingFolderTile.removeAttribute('aria-busy');
    loadingFolderTile = tile;
    if (tile) tile.setAttribute('aria-busy', 'true');
  }

  function scan(delay) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(openDrive, delay);
  }

  function closeMedia() {
    mediaRequest++;
    seeking = false;
    clearTimeout(subtitleTimer);
    subtitleText.hidden = true;
    if (player) {
      try { player.close(); } catch (error) {}
      player = null;
    }
    photo.onload = null;
    photo.onerror = null;
    photo.removeAttribute('src');
    viewer.hidden = true;
    browser.hidden = false;
    usbPreviews.pause(document.hidden);
    if (returnFocus && document.body.contains(returnFocus)) returnFocus.focus();
  }

  function openDrive() {
    moveSelection = null;
    fileMenu.hidden = true;
    var request = ++listingRequest;
    setLoadingFolderTile(null);
    setStatus('Checking USB storage…');
    try {
      tizen.filesystem.listStorages(function (storages) {
        if (request !== listingRequest) return;
        var drive = storages.filter(function (item) {
          return item.type === 'EXTERNAL' && item.state === 'MOUNTED'
            && item.label.indexOf('removable_') === 0;
        })[0];
        closeMedia();
        usbPreviews.reset(storageChanged || storage !== (drive && drive.label));
        storageChanged = false;
        storage = drive ? drive.label : null;
        trail = [];
        folder.textContent = '';
        entries.textContent = '';
        if (!drive) {
          setStatus('No USB drive detected');
          return;
        }
        tizen.filesystem.resolve(drive.label, function (root) {
          if (request === listingRequest) showFolder([root]);
        }, function () {
          if (request === listingRequest) setStatus('USB drive could not be opened');
        }, 'r');
      }, function () {
        if (request === listingRequest) setStatus('USB storage unavailable');
      });
    } catch (error) {
      setStatus('USB storage unavailable');
    }
  }

  function kindOf(file) {
    var name = file.name.toLowerCase();
    if (file.isDirectory) return systemFolders.test(name.trim()) ? null : 'Folder';
    if (/\.(bmp|jpe?g|png|mpo)$/.test(name)) return 'Photo';
    if (/\.(aac|aiff?|ape|flac|m4a|mid|midi|mp3|mpa|ogg|wav|wma)$/.test(name)) return 'Audio';
    if (/\.(3gp|asf|avi|flv|m2ts|mkv|mov|mp4|mpeg|mpg|mts|rmvb|svi|tp|trp|ts|vob|vro|webm|wmv)$/.test(name)) return 'Video';
    return null;
  }

  function addTile(kind, label, action, file) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'entry ' + kind.toLowerCase();
    if (file && !file.isDirectory) button.usbFile = file;
    var visual = document.createElement('span');
    visual.className = 'tile-visual';
    var icon = document.createElement('span');
    icon.className = 'tile-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = { Parent: '↑', Audio: '♫', Video: '▶', Photo: '▧' }[kind] || '';
    visual.appendChild(icon);
    var name = document.createElement('span');
    name.className = 'entry-name';
    name.textContent = label;
    button.appendChild(visual);
    button.appendChild(name);
    button.addEventListener('click', action);
    entries.appendChild(button);
    if (kind === 'Photo' || kind === 'Video') {
      try { usbPreviews.watch(visual, file, kind); } catch (error) {}
    }
    return button;
  }

  function showFolder(nextTrail, focusName, tile) {
    var request = ++listingRequest;
    var directory = nextTrail[nextTrail.length - 1];
    setLoadingFolderTile(tile);
    function failed() {
      if (request !== listingRequest) return;
      setLoadingFolderTile(null);
      setStatus('Folder could not be opened');
    }
    try {
      directory.listFiles(function (files) {
        if (request !== listingRequest) return;
        setLoadingFolderTile(null);
        trail = nextTrail;
        folder.textContent = ['USB'].concat(trail.slice(1).map(function (item) {
          return item.name;
        })).join(' / ');
        usbPreviews.reset(false);
        entries.textContent = '';
        mediaFiles = [];
        if (moveSelection) {
          var destination = addTile('Move', 'Move here', moveHere);
          destination.disabled = moving || directory.fullPath === moveSelection.origin[moveSelection.origin.length - 1].fullPath;
        }
        if (trail.length > 1) addTile('Parent', 'Parent folder', function (event) {
          parentFolder(event.currentTarget);
        });
        files.sort(function (a, b) {
          if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
          return a.name.localeCompare(b.name);
        });
        var selected;
        var count = 0;
        files.forEach(function (file) {
          var kind = kindOf(file);
          if (!kind) return;
          if (moveSelection && !file.isDirectory) return;
          count++;
          var item = {file: file, kind: kind};
          var row = addTile(kind, file.name, function (event) {
            if (file.isDirectory) showFolder(trail.concat([file]), null, event.currentTarget);
            else selectMedia(item);
          }, file);
          item.tile = row;
          if (!file.isDirectory) mediaFiles.push(item);
          if (file.name === focusName) selected = row;
        });
        setStatus(moveSelection ? 'Move: ' + moveSelection.file.name : (count ? '' : 'No supported media'));
        entries.scrollTop = 0;
        var initialFocus = selected || entries.querySelector('button:not(:disabled)');
        if (initialFocus) initialFocus.focus();
      }, failed);
    } catch (error) {
      failed();
    }
  }

  var fileMenu = document.createElement('div');
  fileMenu.id = 'file-menu';
  fileMenu.hidden = true;
  fileMenu.setAttribute('role', 'dialog');
  fileMenu.setAttribute('aria-modal', 'true');
  document.body.appendChild(fileMenu);
  var heldTile;
  var holdTimer;
  var longPress = false;
  var menuTile;
  var deleting = false;

  function cancelMove() {
    if (moving || !moveSelection) return;
    var selection = moveSelection;
    moveSelection = null;
    showFolder(selection.origin, selection.file.name);
  }

  function moveHere() {
    if (!moveSelection || moving) return;
    var selection = moveSelection;
    var destinationTrail = trail.slice();
    var directory = destinationTrail[destinationTrail.length - 1];
    if (destinationTrail.slice(1).some(function (item) { return kindOf(item) !== 'Folder'; })) {
      setStatus('Destination unavailable');
      return;
    }
    if (directory.fullPath === selection.origin[selection.origin.length - 1].fullPath) return;
    moving = true;
    setStatus('Moving…');
    function failed(error) {
      moving = false;
      if (moveSelection !== selection) return;
      setStatus(error && error.name === 'IOError' ? 'File could not be moved. Destination may already contain this file.' : 'File could not be moved');
    }
    try {
      tizen.filesystem.moveFile(selection.file.fullPath, directory.fullPath + '/', false, function () {
        moving = false;
        if (moveSelection !== selection) return;
        moveSelection = null;
        if (!document.hidden) showFolder(destinationTrail, selection.file.name);
      }, failed);
    } catch (error) { failed(error); }
  }

  function closeFileMenu() {
    if (deleting) return;
    fileMenu.hidden = true;
    usbPreviews.pause(document.hidden);
    if (menuTile && document.body.contains(menuTile)) menuTile.focus();
  }

  function showFileMenu(tile, confirm) {
    menuTile = tile;
    usbPreviews.pause(true);
    fileMenu.textContent = '';
    fileMenu.className = confirm ? 'confirmation' : 'file-action';
    var panel = document.createElement('div');
    var title = document.createElement('p');
    title.textContent = confirm ? 'Delete this file?' : tile.usbFile.name;
    if (confirm) {
      panel.appendChild(title);
      var name = document.createElement('p');
      name.textContent = tile.usbFile.name;
      panel.appendChild(name);
    }
    var cancel = document.createElement('button');
    cancel.textContent = 'No';
    cancel.onclick = closeFileMenu;
    var remove = document.createElement('button');
    remove.textContent = confirm ? 'Yes' : 'Delete';
    remove.onclick = function () {
      if (!confirm) { showFileMenu(tile, true); return; }
      if (deleting) return;
      deleting = true;
      cancel.disabled = remove.disabled = true;
      title.textContent = 'Deleting…';
      var currentTrail = trail.slice();
      function failed() {
        deleting = false;
        title.textContent = 'File could not be deleted';
        cancel.disabled = remove.disabled = false;
        cancel.focus();
      }
      try {
        tizen.filesystem.deleteFile(tile.usbFile.fullPath, function () {
          deleting = false;
          closeFileMenu();
          if (!document.hidden && trail[trail.length - 1] === currentTrail[currentTrail.length - 1]) {
            showFolder(currentTrail);
          }
        }, failed);
      } catch (error) { failed(); }
    };
    var move;
    if (!confirm) {
      move = document.createElement('button');
      move.textContent = 'Move';
      move.onclick = function () {
        moveSelection = {file: tile.usbFile, origin: trail.slice()};
        closeFileMenu();
        showFolder(trail.slice());
      };
      panel.appendChild(move);
    }
    panel.appendChild(remove);
    if (confirm) panel.appendChild(cancel);
    fileMenu.appendChild(panel);
    fileMenu.hidden = false;
    if (!confirm) {
      var bounds = tile.getBoundingClientRect();
      panel.style.left = Math.max(12, Math.min(bounds.left + bounds.width / 2 - panel.offsetWidth / 2,
        window.innerWidth - panel.offsetWidth - 12)) + 'px';
      panel.style.top = Math.max(12, Math.min(bounds.bottom - panel.offsetHeight - 16,
        window.innerHeight - panel.offsetHeight - 12)) + 'px';
    }
    (confirm ? cancel : move).focus();
  }

  document.addEventListener('click', function (event) {
    if (longPress || heldTile) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('keydown', function (event) {
    if (moving) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!fileMenu.hidden) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (deleting || heldTile || event.repeat) return;
      if (event.keyCode === 13) document.activeElement.click();
      else if ([8, 27, 10009].indexOf(event.keyCode) >= 0) closeFileMenu();
      else if (event.keyCode >= 37 && event.keyCode <= 40) {
        var buttons = fileMenu.querySelectorAll('button');
        (buttons.length > 1 && document.activeElement === buttons[0] ? buttons[1] : buttons[0]).focus();
      }
      return;
    }
    if (event.keyCode !== 13 || !viewer.hidden || !document.activeElement.usbFile) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (heldTile || event.repeat) return;
    heldTile = document.activeElement;
    longPress = false;
    holdTimer = setTimeout(function () {
      longPress = true;
      showFileMenu(heldTile, false);
    }, 700);
  }, true);
  document.addEventListener('keyup', function (event) {
    if (event.keyCode !== 13 || !heldTile) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    clearTimeout(holdTimer);
    var tile = heldTile;
    heldTile = null;
    if (!longPress) tile.click();
    setTimeout(function () { longPress = false; }, 0);
  }, true);
  window.addEventListener('blur', function () {
    clearTimeout(holdTimer);
    heldTile = null;
    longPress = false;
  });

  function parentFolder(tile) {
    if (trail.length > 1) {
      showFolder(trail.slice(0, -1), trail[trail.length - 1].name, tile);
      return;
    }
    if (moveSelection) cancelMove();
    else tizen.application.getCurrentApplication().exit();
  }

  function adjacent(step) {
    var index = mediaFiles.indexOf(currentMedia);
    if (index < 0) return null;
    for (index += step; index >= 0 && index < mediaFiles.length; index += step) {
      if (mediaFiles[index].kind === currentMedia.kind) return mediaFiles[index];
    }
    return null;
  }

  function selectMedia(item) {
    if (item.kind !== 'Video') { openMedia(item); return; }
    if (stockLaunch) return;
    var launch = {};
    stockLaunch = launch;
    usbPreviews.pause(true);
    function fallback() {
      if (stockLaunch !== launch || document.hidden) return;
      stockLaunch = null;
      clearTimeout(launch.timer);
      openMedia(item);
    }
    launch.timer = setTimeout(fallback, 2000);
    try {
      var extension = item.file.name.split('.').pop().toLowerCase();
      var control = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view',
        item.file.toURI(), videoMime[extension] || 'video/*');
      tizen.application.launchAppControl(control, 'org.tizen.mycontent-video-player-tv',
        function () {}, fallback);
    } catch (error) { fallback(); }
  }

  function openMedia(item) {
    closeMedia();
    usbPreviews.pause(true);
    var request = mediaRequest;
    currentMedia = item;
    var file = item.file;
    var kind = item.kind;
    returnFocus = item.tile;
    browser.hidden = true;
    viewer.hidden = false;
    viewer.className = kind.toLowerCase();
    mediaName.textContent = file.name;
    mediaStatus.textContent = 'Opening…';
    timeline.hidden = toggle.hidden = rewind.hidden = forward.hidden = true;
    audioTrack.hidden = subtitles.hidden = true;
    previous.disabled = !adjacent(-1);
    next.disabled = !adjacent(1);
    audioTracks = [];
    subtitleTracks = [];
    subtitleIndex = -1;
    length = position = 0;
    playerSurface.hidden = kind !== 'Video';
    photo.hidden = kind !== 'Photo';
    close.focus();

    function failed() {
      if (request !== mediaRequest) return;
      mediaStatus.textContent = 'File could not be opened';
      timeline.hidden = toggle.hidden = rewind.hidden = forward.hidden = true;
      audioTrack.hidden = subtitles.hidden = true;
      close.focus();
    }

    try {
      var uri = file.toURI();
      if (kind === 'Photo') {
        photo.onload = function () { mediaStatus.textContent = ''; };
        photo.onerror = failed;
        photo.src = uri;
        return;
      }
      player = webapis.avplay;
      player.open(uri.indexOf('file:///') === 0 ? decodeURIComponent(uri.slice(7)) : uri);
      if (kind === 'Video') {
        player.setDisplayRect(0, 0, 1920, 1080);
        player.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
      }
      player.setListener({
        onerror: failed,
        oncurrentplaytime: function (time) {
          if (request === mediaRequest && !seeking) updateTime(time);
        },
        onsubtitlechange: function (time, text) {
          if (request !== mediaRequest || subtitleIndex < 0) return;
          clearTimeout(subtitleTimer);
          subtitleText.textContent = text;
          subtitleText.hidden = false;
          subtitleTimer = setTimeout(function () { subtitleText.hidden = true; }, time);
        },
        onstreamcompleted: function () {
          if (request === mediaRequest) closeMedia();
        }
      });
      player.prepareAsync(function () {
        if (request !== mediaRequest) return;
        try {
          player.play();
          mediaStatus.textContent = '';
          toggle.hidden = rewind.hidden = forward.hidden = false;
          toggle.textContent = 'Pause';
          length = player.getDuration();
          timeline.hidden = !(length > 0);
          seek.max = length || 1;
          duration.textContent = formatTime(length);
          updateTime(0);
          configureTracks();
          toggle.focus();
        } catch (error) { failed(); }
      }, failed);
    } catch (error) {
      failed();
    }
  }

  function formatTime(ms) {
    var total = Math.floor(Math.max(0, ms || 0) / 1000);
    var seconds = total % 60;
    var minutes = Math.floor(total / 60);
    var hours = Math.floor(minutes / 60);
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    return (hours ? hours + ':' + pad(minutes % 60) : minutes) + ':' + pad(seconds);
  }

  function updateTime(time) {
    position = time;
    seek.value = time;
    elapsed.textContent = formatTime(time);
  }

  function jumpTo(time) {
    if (!player || seeking || length <= 0) return;
    var target = Math.max(0, Math.min(length, time));
    var request = mediaRequest;
    seeking = true;
    function failed() {
      if (request !== mediaRequest) return;
      seeking = false;
      updateTime(position);
    }
    try {
      player.seekTo(target, function () {
        if (request !== mediaRequest) return;
        seeking = false;
        updateTime(target);
      }, failed);
    } catch (error) { failed(); }
  }

  function configureTracks() {
    try {
      var tracks = player.getTotalTrackInfo();
      audioTracks = tracks.filter(function (track) { return track.type === 'AUDIO'; });
      subtitleTracks = tracks.filter(function (track) { return track.type === 'TEXT'; });
      audioTrack.hidden = audioTracks.length < 2;
      subtitles.hidden = subtitleTracks.length === 0;
      audioTrack.textContent = 'Audio';
      subtitles.textContent = 'Subtitles: Off';
      if (subtitleTracks.length) player.setSilentSubtitle(true);
    } catch (error) {}
  }

  function togglePlayback() {
    if (!player) return;
    try {
      if (player.getState() === 'PLAYING') {
        player.pause();
        toggle.textContent = 'Play';
      } else if (player.getState() === 'PAUSED') {
        player.play();
        toggle.textContent = 'Pause';
      }
    } catch (error) {
      mediaStatus.textContent = 'Playback unavailable';
    }
  }
  toggle.addEventListener('click', togglePlayback);
  seek.addEventListener('change', function () { jumpTo(Number(seek.value)); });
  rewind.addEventListener('click', function () { jumpTo(position - 10000); });
  forward.addEventListener('click', function () { jumpTo(position + 10000); });
  function goToMedia(step) {
    var item = adjacent(step);
    if (item) openMedia(item);
  }
  previous.addEventListener('click', function () { goToMedia(-1); });
  next.addEventListener('click', function () { goToMedia(1); });
  audioTrack.addEventListener('click', function () {
    if (!player || audioTracks.length < 2) return;
    try {
      var current = player.getCurrentStreamInfo().filter(function (track) { return track.type === 'AUDIO'; })[0];
      var index = audioTracks.findIndex(function (track) { return current && track.index === current.index; });
      var selection = (index + 1) % audioTracks.length;
      player.setSelectTrack('AUDIO', audioTracks[selection].index);
      audioTrack.textContent = 'Audio ' + (selection + 1);
    } catch (error) { mediaStatus.textContent = 'Audio track unavailable'; }
  });
  subtitles.addEventListener('click', function () {
    if (!player || !subtitleTracks.length) return;
    try {
      var selection = subtitleIndex + 1 === subtitleTracks.length ? -1 : subtitleIndex + 1;
      if (selection >= 0) player.setSelectTrack('TEXT', subtitleTracks[selection].index);
      player.setSilentSubtitle(selection < 0);
      subtitleIndex = selection;
      subtitleText.hidden = true;
      subtitles.textContent = selection < 0 ? 'Subtitles: Off' : 'Subtitles ' + (selection + 1);
    } catch (error) { mediaStatus.textContent = 'Subtitles unavailable'; }
  });
  close.addEventListener('click', closeMedia);

  document.addEventListener('keydown', function (event) {
    var code = event.keyCode;
    if (code === 10009 || code === 27 || code === 8) {
      event.preventDefault();
      if (!viewer.hidden) closeMedia();
      else if (moveSelection) cancelMove();
      else parentFolder(entries.querySelector('.parent'));
      return;
    }
    if (!viewer.hidden && remoteKeys[code]) {
      event.preventDefault();
      remoteKeys[code]();
      return;
    }
    if (code < 37 || code > 40) return;
    event.preventDefault();
    var buttons;
    var step;
    if (viewer.hidden) {
      buttons = Array.prototype.slice.call(entries.querySelectorAll('button'));
      step = {37:-1,38:-4,39:1,40:4}[code];
    } else {
      if (code === 38 || code === 40) {
        if (code === 38 && !timeline.hidden) seek.focus();
        else (toggle.hidden ? close : toggle).focus();
        return;
      }
      step = code === 37 ? -1 : 1;
      if (document.activeElement === seek) { jumpTo(position + step * 10000); return; }
      buttons = Array.prototype.filter.call(document.querySelectorAll('#transport button'), function (button) {
        return !button.hidden && !button.disabled;
      });
    }
    if (!buttons.length) return;
    var current = buttons.indexOf(document.activeElement);
    var next = current < 0 ? 0 : Math.max(0, Math.min(current + step, buttons.length - 1));
    if (buttons[next].disabled) {
      var direction = step < 0 ? -1 : 1;
      while (next >= 0 && next < buttons.length && buttons[next].disabled) next += direction;
      if (next < 0 || next >= buttons.length) return;
    }
    buttons[next].focus();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      clearTimeout(scanTimer);
      listingRequest++;
      setLoadingFolderTile(null);
      if (stockLaunch) {
        clearTimeout(stockLaunch.timer);
        usbPreviews.pause(true);
        return;
      }
      closeMedia();
    } else if (stockLaunch) {
      stockLaunch = null;
      if (storageChanged) scan(100);
      else usbPreviews.pause(false);
    } else scan(100);
  });
  var mediaKeys = {
    MediaPlayPause: togglePlayback,
    MediaPlay: function () { if (player && player.getState() === 'PAUSED') togglePlayback(); },
    MediaPause: function () { if (player && player.getState() === 'PLAYING') togglePlayback(); },
    MediaStop: closeMedia,
    MediaRewind: function () { jumpTo(position - 10000); },
    MediaFastForward: function () { jumpTo(position + 10000); },
    MediaTrackPrevious: function () { goToMedia(-1); },
    MediaTrackNext: function () { goToMedia(1); }
  };
  Object.keys(mediaKeys).forEach(function (name) {
    try {
      tizen.tvinputdevice.registerKey(name);
      remoteKeys[tizen.tvinputdevice.getKey(name).code] = mediaKeys[name];
    } catch (error) {}
  });
  window.addEventListener('appcontrol', function () { if (!stockLaunch) scan(100); });
  try {
    tizen.filesystem.addStorageStateChangeListener(function (drive) {
      if (drive.label.indexOf('removable_') === 0 &&
          (!storage || drive.label === storage)) {
        storageChanged = true;
        if (!document.hidden) scan(150);
      }
    });
  } catch (error) {}

  scan(100);
})();
