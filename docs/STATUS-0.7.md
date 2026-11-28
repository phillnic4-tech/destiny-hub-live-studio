# DestinyHub Live Studio 0.7 — what was added and tested

Added on top of 0.6 (renderer code in engine/studio-pro.js, render.js, sources.js, core.js):
- 14 default church scenes (Starting Soon … Emergency Screen); Alt+1…9 select scenes.
- Scenes: duplicate, lock (blocks rename/delete), custom shortcut, export/import as file.
- Sources: duplicate, lock, rotate, rename (Properties); new Church Logo and Clock/Date sources.
- Transitions: Cut, Fade, Crossfade, Fade-through-black, CUT/FADE buttons, progress bar, Return to previous scene.
- Emergency black screen (blanks Program video AND mutes all program/recording/stream audio).
- Configurable keyboard shortcuts (stream/record start/stop, cut, fade, scenes, mute mics, Bible, black, projector); never fire while typing.
- Confirmation before stopping a live stream.
- Projects: save/duplicate/load/delete, export/import files, 5-minute auto-backup + restore. Stream keys are never in files.
- Bible: favourites, history, copy verse.
- Notifications with cause/action/live-impact for device, stream, recording and internet problems.
- Dark/light theme, church name, custom logo file, autosave toggle.

Tested in headless Chromium with a stand-in for the Electron bridge: all of the above, plus pixel checks (logo/clock render, black screen is fully black), reload persistence, no page errors.
NOT tested: Electron, Windows, real devices, real streaming (see STATUS-0.6.md).

NOT built (needs native components or accounts): virtual camera, NDI/SRT, YouTube account login (use stream key), multi-user roles/remote control, comment moderation, QR codes, replay buffer, chroma key, scene folders, per-source audio filters beyond HPF/compressor, GPU-temperature monitoring.
