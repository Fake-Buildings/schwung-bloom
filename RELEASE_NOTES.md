## POLLEN v1.0.0

First release of **POLLEN**, a heavily customized fork of [Bloom](https://github.com/bondobd/schwung-bloom) by Ben Dalton (`bondobd`), distributed under the original MIT License. Uses its own module ID (`pollen`) and config folder so it can be installed alongside the original Bloom.

### What's new in POLLEN

- **8-lane Euclidean engine (`Sample` layer):**
  - Expanded both `EUCL RHYTHM` and `EUCL METER` from 4 lanes to 8 lanes (Lanes 5–8 start at 0 events).
  - With **Sample** (green) engaged, odd step buttons `1, 3, 5, 7, 9, 11, 13, 15` select Lanes 1–8 (even buttons stay off): white = empty (0 events), red = active (>0 events), flashing = selected lane.
  - All 8 knobs edit the selected lane live: **Steps, Events, Rotate, Timing, Direction, Note Mode** (21 modes including `VOICE ±1 OCT`, `ROOT`, `LOWEST`, `HIGHEST`, `ROUND ±1 OCT`, `WINDOW 2/3`, `PING PONG`, `LEAP`, `CALL/RESP`, `FULL CHORD`, `SHELL`, `DYAD`, `OCT PAIR`, `RANDOM`, `WALK`, `DRIFT`), **Probability**, and **Swing**.
  - Unmapped the 4 conflicting global knobs (**Direction**, **Swing**, **Strum Movement**, **Probability**) only in Euclidean modes; they stay active everywhere else.
- **Hands-free shift layers & low-light LEDs:**
  - All 8 control buttons (`Shift`, `Copy`, `Mute`, `Sample`, `Capture`, `Loop`, `Delete`, `Undo`) glow white when idle and switch to **ROYGBIV + Pink** when active, with matching knob LEDs underneath (unassigned knobs off).
  - `Shift`, `Copy`, `Mute`, `Sample`, `Capture`, and `Loop` act as mutually exclusive toggle layers.
  - `Mute`'s knobs are freed (`Mute + Track` still mutes Move tracks); `Capture` and `Loop` are unassigned shift layers ready for future mappings.
- **Per-mode presets & full step snapshots:**
  - Each play mode remembers its own knob settings independently.
  - `Shift + Step` captures the full playback snapshot (mode, speed, voicing, Euclidean lanes, etc.).
  - Holding a saved step gives access to every knob layer for just that chord's snapshot, with live OLED and LED feedback.
- **Transport, wheel & arp updates:**
  - `Play` toggles Move's session transport directly so you can audition chords over your tracks.
  - Spinning the main wheel with nothing held only changes inversion (holding a step still cycles variations).
  - Added `1/32` and `1/32T` rates and removed redundant `STRUM 2OCT` mode.

### Install

Open Schwung Manager at `http://move.local:7700` → **Modules → Custom Install → From GitHub URL** and paste `https://github.com/Fake-Buildings/schwung-pollen`, or upload `pollen-module.tar.gz` via **Install from File**.
