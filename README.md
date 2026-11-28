# DestinyHub Live Studio 0.6

Independent church production studio for Windows (Electron). **No OBS** — DestinyHub owns its compositor, mixer, recorder, projector output and RTMP/RTMPS publisher.

## What it does
- Scenes, Preview/Program (studio mode), Cut/Fade, scene rename/delete/reorder, everything saved automatically.
- Sources: camera and microphone (device chooser, auto-reconnect), screen/window capture with thumbnails, desktop audio, images, video (audio included), image decks (export PowerPoint slides as images), text, colour.
- Position, crop, scale and layer order for every source; picture-in-picture presets.
- Audio mixer: volume, mute, live meters, high-pass and compressor filters, per-input speaker monitoring, master meter.
- Church presentation: offline KJV (reference jump and word search), full-screen or lower-third scripture, lyrics library with slide stepping (arrow keys), designed lower thirds, full-screen countdown, title slides. Black / orange / white.
- Projector: Program output full-screen on a chosen display at full frame rate (Esc closes it).
- Recording: MP4 or MKV (H.264) or WebM, written to disk every second.
- Streaming: native RTMP and RTMPS with H.264 + AAC, YouTube/Facebook/custom presets, encrypted stream-key storage, automatic reconnect, live health (bitrate, buffer, dropped frames).
- Performance panel: render fps, late and dropped frames, CPU, RAM, GPU; preview quality setting; videos pause when not on air.

## Run
```
npm install
npm run download-bible     # once, needs internet; adds the offline KJV
npm start
```
`npm run check` runs the project self-check. Windows builds (GitHub workflow) also fetch the bundled LGPL FFmpeg used **only** as an AAC audio encoder when the computer has no built-in one.

See `docs/STATUS-0.6.md` for exactly what was tested and what was not.
