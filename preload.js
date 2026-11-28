const { contextBridge, ipcRenderer } = require('electron');
const inv = (c, ...a) => ipcRenderer.invoke(c, ...a);
const on = (c, cb) => ipcRenderer.on(c, (_e, ...a) => cb(...a));
contextBridge.exposeInMainWorld('studio', {
  mediaUrl: p => 'dhmedia://local/' + encodeURIComponent(p),
  chooseMedia: (kind, multi) => inv('choose-media', kind, multi),
  allowMedia: paths => inv('allow-media', paths),
  loadBible: () => inv('load-bible'),
  secretSet: (n, v) => inv('secret-set', n, v), secretGet: n => inv('secret-get', n),
  listDisplays: () => inv('list-displays'),
  listCaptureSources: () => inv('list-capture-sources'), selectCapture: (id, audio) => inv('select-capture', id, audio),
  openLiveOutput: id => inv('open-live-output', id), closeLiveOutput: () => inv('close-live-output'),
  sendOutputFrame: f => ipcRenderer.send('live-output-frame', f),
  sendOutputSignal: m => ipcRenderer.send('output-signal-to-output', m),
  beginRecording: m => inv('begin-recording', m), finishRecording: id => inv('finish-recording', id),
  writeRecordingChunk: (id, d) => ipcRenderer.send('recording-chunk', id, d),
  audioCapabilities: () => inv('audio-capabilities'),
  streamStart: cfg => inv('stream-start', cfg), streamStop: () => inv('stream-stop'),
  streamVideoConfig: b => ipcRenderer.send('stream-video-config', b), streamAudioConfig: b => ipcRenderer.send('stream-audio-config', b),
  streamVideo: (ts, key, b) => ipcRenderer.send('stream-video', ts, key, b), streamAudio: (ts, b) => ipcRenderer.send('stream-audio', ts, b),
  streamPcm: (b, origin) => ipcRenderer.send('stream-pcm', b, origin),
  diskFree: () => inv('disk-free'), showRecordingFolder: () => inv('show-recording-folder'), outputInfo: () => inv('output-info'), identifyDisplays: () => inv('identify-displays'), onOutputDisplay: cb => on('live-output-display', cb), onDisplaysChanged: cb => on('displays-changed', cb),
  onOutputState: cb => on('live-output-state', cb), onOutputSignal: cb => on('output-signal', cb),
  onStreamState: cb => on('stream-state', cb), onStreamStats: cb => on('stream-stats', cb), onNeedKeyframe: cb => on('stream-need-keyframe', cb),
  onSysStats: cb => on('sys-stats', cb)
});
