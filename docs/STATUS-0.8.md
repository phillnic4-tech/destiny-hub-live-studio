# DestinyHub Live Studio 0.8

NEW (on top of 0.7):
- Studio layout: big PREVIEW and PROGRAM monitors on top with TRANSITION / CUT / FADE / PREVIOUS / EMERGENCY BLACK between them; docks below (Scenes, Sources, Audio Mixer, Scene Transitions, Controls); tabs for Church Presentation, Stream & Recording, Performance, Log; status bar (LIVE time, REC time, CPU, fps).
- Edit directly on the Preview monitor: click an item to select it, drag to move, drag handles to resize (corners keep proportions for camera/image/video/logo; Shift = free). Snaps to edges/centre. Locked items cannot be moved. A red "ON AIR" warning shows if the scene being edited is live.
- Sources list with eye (show/hide) and lock icons; "+ ADD" picker; remove only removes from the scene (file is never deleted).
- Vertical audio mixer strips with faders, dB readout, meters, mute, monitor, filters, master meter.
- RIGHT-CLICK the PROGRAM monitor: choose the TV/projector display and Program goes full-screen on it (HDMI/USB-C "Extend" mode). Also: open in a window, stop projecting, identify screens (shows numbers), refresh, emergency black. Your laptop screen is protected (cannot be covered). Plugging/unplugging a screen shows a notification; unplugging closes the projector and does not affect stream/recording. Esc on the TV closes it.

TESTED in headless Chromium (stand-in for Electron): layout, selection/move/resize, mixer, tabs, context menu logic, all 0.7 features, no page errors.
NOT TESTED: real Electron/Windows, a real TV over HDMI (main.js display code was syntax-checked only), real cameras/streams.
NOT BUILT: timeline/animated graphics editor, virtual camera, NDI/SRT, YouTube login, multi-user, QR codes.

## 0.9 additions
- Audio delay (0–2000 ms) per input for lip-sync (mixer ⚙ button).
- Announcements tab: one per line "Heading | Message | seconds"; send to Preview or auto-rotate on the LIVE scene's slide.
- Open recording folder button; low-storage warnings while recording (<5 GB, <1 GB).
- Fixed: projector window replacement race and missing electron `shell` import.

## 1.0 additions (from your reference pictures)
- GRAPHICS EDITOR tab: layers list (add text / shape / image / logo, show-hide, lock, duplicate, delete, reorder), canvas with select / move / resize / rotate handles and snapping, properties panel (font, size, colours, border, radius, opacity, position, alignment), undo/redo, zoom, templates (lower third, scripture banner, announcement card, logo bug, speaker name), save/open library, import/export JSON, export transparent PNG, SEND TO PREVIEW. Graphics are normal sources: edit later via Sources > PROPERTIES.
- ANIMATION TIMELINE: per-layer in-animation (fade, slide, zoom, wipe) with start/duration; drag bars to retime; PLAY preview. Animations play when the scene goes live.
- Transition area: T-bar slider (hand-blend Preview into Program) and "+ QUICK TRANSITION" buttons (right-click to remove).
- Audio strips: Mono / Stereo / Surround* (*mixed down to stereo) selector.
NOT built: group/ungroup layers, out-animations (take-down), per-word text styling, video layers inside graphics.

## 1.0.2
- Right-click PREVIEW monitor too: send Preview full-screen to a TV (operator use; clearly labelled). Right-click PROGRAM sends what viewers see. Switching between them is one click; stream/recording are never affected.

## 1.0.3 — FIX: Preview content leaking to Program
Cause: Preview and Program started on the SAME scene, and church content (scripture, lyrics, slides, lower thirds, countdown) was written straight into that scene, so it appeared live immediately.
Fix: (1) fresh projects start with Preview and Program on different scenes; (2) when the scene in Preview is also live, "send to Preview", NEXT/PREV lyric slide and CLEAR are now STAGED: visible in Preview only, applied to Program when you press TRANSITION / CUT / FADE (fade works for same-scene changes too).
Still live-immediately (by design, red ON AIR warning shows): moving/resizing sources and Properties edits on a scene that is on air.
Test: tests/preview-program.test.js (19 checks, all passing in headless Chromium).

## 1.1.0 — Audacity-style audio
- Mixer ⚙ button now opens an Effects Rack per input: trim gain, pan, polarity invert, delay, high-pass, low-pass, 5-band EQ, noise gate, compressor (threshold/ratio/attack/release), limiter, presets (Speech/Pastor, Worship vocal, Choir, Noisy room). Settings are saved with the project.
- Master limiter (on by default) protects stream/recording from clipping.
- New AUDIO STUDIO tab: open mp3/wav/m4a or record the mic; waveform with zoom (Ctrl+wheel), selection, loop playback, undo/redo, cut/copy/paste/delete/trim, amplify, normalize, fades, reverse, invert, silence, compressor, limiter, bass/treble, high/low-pass, echo, noise reduction (learn noise profile, then spectral subtraction), export WAV.
- Not yet: multi-track mixing, MP3 export, spectrogram, VST plugins. Untested on real hardware/Electron.
