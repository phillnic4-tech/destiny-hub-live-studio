# DestinyHub Live Studio 0.5 — Technical Audit and 0.5.1 Safe-Fix Release

Source audited: `DestinyHub_Live_Studio_0.5_Independent_Engine.zip` (package.json 0.5.0).
This ZIP (0.5.1) contains the audited code plus the small fixes listed in section 6.
No installer was built. No physical camera, microphone, screen, projector or live-stream test was run.

## 1. Framework and architecture
- Electron ^35 (Chromium + Node), electron-builder for packaging. No runtime npm dependencies.
- main.js (windows, IPC, file dialogs, recording file writer, screen-picker), preload.js (narrow contextBridge API), renderer.js (the whole engine), output.html/output.js (live output window), scripts/ (KJV download, project check).
- Engine design: browser-native. Sources are HTMLVideo/Image/text; a 1280x720 canvas composites each scene; audio is a Web Audio graph; recording is MediaRecorder; streaming is WebRTC (WHIP).
- Security settings kept from 0.4: contextIsolation, sandbox, no nodeIntegration. 0.5 dropped the 0.4 `will-navigate` guard on the main window (minor regression).

## 2. OBS dependency check
**None found.** package.json has no dependencies; main/preload/renderer contain no OBS code, WebSocket client, executable or library. The only "OBS" strings are in README text, a UI sentence saying OBS is not required, and check-project.js, which fails the build if OBS integration reappears.
Independence from OBS is met. Independence from a *real* broadcast pipeline is not (see sections 3 and 4).

## 3. Feature-by-feature status
Legend: Verified = exercised in headless Chromium with stubbed IPC. Code-read = from source only. Not tested = needs Windows hardware.

| Area | Feature | Status |
|---|---|---|
| Streaming | RTMP / RTMPS | **Missing.** WHIP (WebRTC) only; README says so honestly |
| | YouTube / Facebook / custom RTMP presets, stream URL + key | **Missing** (one WHIP URL + bearer token field) |
| | H.264 + AAC | **Not met.** WebRTC carries Opus audio; AAC is not possible on this path |
| | Reconnect, health monitoring | **Missing.** No connection-state listener, so the UI keeps saying "connected" if the peer drops (code-read) |
| | Bitrate / resolution / FPS settings | **Missing** (hard-coded 1280x720, 30 fps) |
| | WHIP start/stop | Implemented; **not tested** against any server |
| Projector | Separate program window | Opens (stub only); windowed 1280x720 |
| | Full-screen on second monitor | **Missing.** No display chooser, no fullscreen |
| | Smooth full frame rate | **Fails.** Verified ~6 fps: each frame is a JPEG data-URL sent through IPC every 140 ms |
| | Local images/videos on output | **Broken.** Verified: adding a local image makes the canvas "tainted"; `toDataURL` throws SecurityError. The error is swallowed, so the output window silently stops updating. Likely also affects recording/WHIP capture (not tested) |
| | Scene switching, Cut/Fade | Works (verified no errors); fade is a proper crossfade (code-read) |
| | Separate preview/program | Works |
| Studio | Multiple scenes | Works. **No rename, delete or reorder** |
| | Sources: camera, screen, image, video, text | Add works with fake devices (verified); **no device chooser**; screen picker is a message box with one button per window (breaks with many windows) |
| | Browser source, presentation (PowerPoint) source | **Missing** |
| | Position / crop / resize / layering | **Missing.** Everything is fit-to-canvas; text is a fixed bottom caption |
| | Studio mode, transitions | Cut/Fade only. Apply button was dead (fixed) |
| | Audio mixer | Volume + mute only. **No meters, filters, monitoring, desktop audio** |
| | Video-file audio | **Silent.** Video elements are muted and not routed into the mixer (verified), so videos with sound are silent in recording/stream |
| | Recording | Works at the MediaRecorder level (verified chunks written). **WebM only (VP9/VP8)**; MP4/MKV not offered. WebM from MediaRecorder lacks seek index. No crash recovery |
| | Record + stream together | Each builds its own capture stream, so the video is encoded twice (CPU cost) |
| Church | KJV reader/search | Implemented; **kjv.json not in ZIP**, so untested here. Search scans all verses on each keystroke, no debounce |
| | Scripture / lyrics / announcements / slides | All are the same small bottom-caption text box (white 44 px Arial on translucent black). Not full-screen projector layouts; no lyrics slide splitting; no styling, no lower-third design |
| | Countdown | Works; one reused source (verified). Rendered as a small caption, not a full-screen countdown |
| | Persistence | Scene names only. **All sources, including text overlays, are lost on restart** |
| Performance | 4 GB RAM design | Partial: 720p30, one decode per source. But videos keep playing/decoding in scenes that are not live (verified), and two full-size canvases redraw at 30 fps always |
| | Hardware acceleration | Whatever Chromium picks; no control |
| | Preview quality setting, CPU/RAM/GPU/dropped-frame monitor, auto-recovery | **Missing** |
| | Background throttling | **Risk.** No `backgroundThrottling:false`: Chromium can pause rendering when the main window is minimised or covered, freezing output/recording. Fixed in 0.5.1; needs a Windows test to confirm |
| Branding | Logo | **Still cropped.** `assets/destinyhub-logo.png` shows a circular crop of the mark with the wordmark cut off. Official artwork is needed |
| | Fonts | CSS names DM Sans/Space Grotesk but no font files are bundled, so the app falls back to Arial |
| | Status indicator | "ENGINE READY" dot is red and never changes (decorative) |
| | Bible-Studio-Preview.html/png/svg | Mock-ups only, not part of the app |

## 4. Remaining defects and gaps (not fixed in 0.5.1)
1. Local media taints the canvas (see above). Fix: serve local files through a registered Electron protocol with CORS headers and `crossOrigin="anonymous"`. This needs testing inside Electron on Windows, so it was not attempted blind.
2. Output window is ~6 fps and windowed. Replace JPEG-over-IPC with a local WebRTC loopback or a shared compositor.
3. No RTMP/RTMPS and no H.264+AAC. This needs a bundled encoder/relay (see plan).
4. Video audio, desktop audio, meters, filters, monitoring.
5. Source transforms, device choosers, source/scene persistence.
6. Church presentation designs (full-screen scripture, lyrics slides, lower thirds).
7. KJV data not bundled; Bible search needs debounce/index.
8. Logo, fonts, status indicator.

## 5. Prioritised plan
1. **Output path (Priority 2):** fix canvas taint; real fullscreen output on a chosen display; replace the 6 fps JPEG transport.
2. **Church presentation (Priority 4):** full-screen scripture, lyric slides, designed lower thirds, countdown; persist sources and scenes.
3. **Studio basics (Priority 3):** source transforms and layers, device choosers, scene rename/delete, video-file audio into the mixer, meters.
4. **Native broadcast layer (Priority 1):** bundled encoder + RTMP/RTMPS publisher with H.264/AAC, MP4/MKV recording, health and reconnect, stream presets. Decision still open: an FFmpeg build with hardware encoders (NVENC/QSV/AMF) and OpenH264 avoids GPL issues that x264 builds bring.
5. **Performance (Priority 5):** pause non-live video, single shared encode for record + stream, resource monitor, preview-quality setting.

## 6. Changes in 0.5.1 (verified in Chromium unless noted)
| File | Change |
|---|---|
| renderer.js | Recording/stream now use clones of the audio track. Before: stopping the first recording ended the shared audio track and every later recording/stream was silent (verified: track `ended`, now `live` after two recordings) |
| renderer.js | Mixer keeps level and mute state per input; slider no longer resets to 100 when the list redraws (verified 50 stays 50) and mute no longer conflicts with the slider |
| renderer.js | Apply button now works and stores transition type/duration used by TAKE LIVE (verified handler present) |
| renderer.js | Announcement / lyrics / slide / scripture update the existing overlay instead of stacking a new one each click (verified 3 clicks -> 1 source) |
| renderer.js, main.js, preload.js | Frames are only encoded and sent when the output window is open (verified 0 frames while closed). The open/closed signal is wired through IPC; **not run inside Electron** |
| main.js | `backgroundThrottling:false` on main and output windows (**not tested on Windows**) |
| package.json | Version 0.5.1 |
| AUDIT-0.5.md | This file |

## 7. Test results
| Check | Result |
|---|---|
| node --check on all JS | Pass |
| scripts/check-project.js (46 IDs, no OBS) | Pass. Note it only verifies IDs exist, so it missed the dead Apply button |
| Headless Chromium, stubbed IPC, fake camera/mic, file:// load | No page errors. Findings above marked Verified |
| Electron launch, Windows, real devices, output window, projector, WHIP server, KJV download, installer | **Not done.** Electron cannot be installed here and the sandbox has no Windows or hardware |
