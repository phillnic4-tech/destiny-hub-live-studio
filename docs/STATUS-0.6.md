# DestinyHub Live Studio 0.6 — status, tests and limits

Built from the 0.5 source. Tested in headless Chromium on Linux with a stand-in for the desktop shell, plus a real RTMP server (FFmpeg) and a real TLS server. **Not run in Electron, not run on Windows, no physical camera/microphone/projector/YouTube/Facebook test.**

## The 23 defects reported on 0.5.1
| # | Defect | Result |
|---|---|---|
| 1 | Local media froze the output (tainted canvas) | **Fixed.** Local files are served through a CORS-enabled `dhmedia://` protocol. Verified in Chromium with a CORS server standing in for it (canvas stays readable, pixels correct). The Electron protocol handler itself is untested. |
| 2 | No RTMP/RTMPS | **Done.** Own publisher (`rtmp.js`). Verified: RTMP to an FFmpeg server and RTMPS over real TLS (certificate checking on; an untrusted certificate is refused). Not tested against YouTube or Facebook. |
| 3 | No H.264 + AAC | **Done with one caveat.** H.264 via the browser encoder (verified: 1280×720, ~30 fps, arrives intact). AAC from the browser encoder where it exists, otherwise a bundled LGPL FFmpeg used only for audio (verified on Linux with a local FFmpeg; downloaded by the Windows build workflow, which has not been run). |
| 4 | No reconnect / health | **Done.** Auto-reconnect with back-off, waits for a keyframe, health line in the UI. Verified: server killed mid-stream, stream resumed on the new connection. Congestion/back-pressure dropping is implemented but not stress-tested. |
| 5 | Projector 6 fps, windowed | **Fixed.** Full-rate link to the output window, locked to full resolution (verified 1280×720 at ~26 fps in headless software rendering). Full-screen on a chosen display uses Electron's display API: **untested**. |
| 6 | Video silent | **Fixed.** Video audio enters the mixer and is heard only while its scene is on Program (verified). |
| 7 | Mixer: no meters/filters/monitoring/desktop audio | **Done.** Meters verified moving with live audio; high-pass, compressor, monitor, master meter. Desktop-audio capture (Windows loopback) is **untested**. |
| 8 | No position/crop/resize/layers | **Done.** Properties dialog and layer order (verified: picture-in-picture pixel check). |
| 9 | No device choosers / bad screen picker | **Done.** Device chooser and thumbnail screen picker (picker untested; needs Electron). |
| 10 | No browser / PowerPoint sources | **Not done.** Browser source needs an offscreen web renderer that is too heavy for a 4 GB laptop. PowerPoint: export slides as images and use **Image Deck**. |
| 11 | No scene rename/delete/reorder | **Done** (verified). |
| 12 | Sources lost on restart | **Done.** Everything is saved and restored; cameras/mics re-attach by name if the device ID changed (verified). Screen captures must be re-chosen (reconnect button). |
| 13 | WebM only, no MP4/MKV | **Done.** MP4 and MKV with H.264 (verified with ffprobe; the browser here wrote Opus audio — AAC-in-MP4 depends on the Windows encoder). Data is written every second, so a crash leaves a playable file; no seek-index repair. |
| 14 | Double encode when recording + streaming | **Not fixed.** Both use the same composited frames and mixed audio, but still two encoders. |
| 15 | Off-air videos kept decoding | **Fixed** (verified: paused when not in Program or Preview). |
| 16 | Church layouts were tiny captions | **Done.** Full-screen scripture, lyrics slides, lower third, countdown, slide. Verified visually. |
| 17 | KJV not bundled; search heavy | **Partly.** Search is debounced with reference jump (verified with test data). The real KJV could not be downloaded here (network blocked); run `npm run download-bible` once. |
| 18 | No CPU/RAM/GPU/dropped-frame monitor | **Done.** Render/late/encoder-drop counters verified; CPU/RAM/GPU come from Electron (untested). |
| 19 | Logo cropped | **Not fixed.** The official artwork is needed; the file in the project is a circular crop. |
| 20 | Fonts not bundled | **Fixed.** Uses Segoe UI/Arial; no web fonts. |
| 21 | Status dot always red | **Fixed.** Reflects engine and stream state. |
| 22 | Navigation guard missing | **Restored.** |
| 23 | Mock-ups in app root | **Moved** to `docs/mockups`. |

## Test results
- Project self-check: 16 files parse, 91 element IDs resolve, 39 buttons have handlers, no OBS dependency.
- Engine in Chromium: boot, scenes, local image/video, mixer gating, camera + mic (fake devices), transforms, Bible reference/word search, scripture/lyrics/lower third/countdown (no duplicates), preview quality, reload persistence, recording MP4/MKV/WebM, full stream to an RTMP server, projector link. No page errors.
- Publisher: AAC passthrough, bundled-audio fallback, reconnect, RTMPS over TLS all arrived intact at the server (H.264 + AAC).

## Known limits
Not tested: Electron launch, Windows, hardware encoders, real devices, second monitor, YouTube/Facebook ingest, a 4 GB machine, long-run stability, network congestion. No installer was built.
