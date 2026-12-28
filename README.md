<p align="center"><img src="docs/images/hero.png" alt="POLLEN running on Ableton Move" width="100%"></p>

# POLLEN

**An Orchid-style chord instrument and 8-lane Euclidean sequencer for Ableton Move, built on [Schwung](https://github.com/charlesvestal/schwung).**

> **Fork attribution.** POLLEN is a fork of [**Bloom**](https://github.com/bondobd/schwung-bloom) by Ben Dalton (`bondobd`), distributed under the original [MIT License](LICENSE). POLLEN uses its own module ID (`pollen`) and config folder so it can be installed alongside the original Bloom without overwriting it.

## What changed in this fork

- **8-lane Euclidean engine (`Sample` layer):** Both Euclidean modes (`EUCL RHYTHM`, `EUCL METER`) support 8 lanes with per-lane editing via the **Sample** button (green). Odd step buttons `1, 3, 5, 7, 9, 11, 13, 15` select Lanes 1–8 (white = 0 events, red = active, flashing = selected; Lanes 5–8 start empty). All 8 knobs edit the selected lane (**Steps, Events, Rotate, Timing, Direction, Note Mode** with 21 modes, **Probability**, **Swing**).
- **Conflicting global knobs unmapped in Euclidean modes:** Unshifted Knob 3 (**Direction**) and Shift Knobs 2/6/7 (**Swing**, **Strum Movement**, **Probability**) turn off in Euclidean modes and remain active in all other modes.
- **White default backlights & ROYGBIV + Pink toggle layers:** All 8 control buttons (`Shift`, `Copy`, `Mute`, `Sample`, `Capture`, `Loop`, `Delete`, `Undo`) glow white when idle and switch to Red, Orange, Yellow, Green, Blue, Indigo, Violet, and Pink when active, with matching knob LEDs underneath.
- **Hands-free shift layers & freed buttons:** `Shift`, `Copy`, `Mute`, `Sample`, `Capture`, and `Loop` are mutually exclusive toggle layers. `Mute`'s knobs are freed (`Mute + Track` still mutes Move tracks); `Capture` and `Loop` are unassigned shift layers ready for future mappings.
- **Per-mode presets & full step snapshots:** Each play mode remembers its own knob settings, and `Shift + Step` saves the complete playback snapshot (mode, speed, voicing, Euclidean lanes, etc.). Holding a step gives live access to every knob layer for just that step.
- **Transport & wheel:** `Play` directly starts/stops Move's session transport so you can trial chords over your tracks. Spinning the wheel with nothing held only changes chord inversion (holding a step still cycles variations).
- **Faster arp & mode cleanup:** Added `1/32` and `1/32T` note rates and removed redundant `STRUM 2OCT` mode.

## Install

**From Schwung Manager (easiest):** once a release is published on GitHub, open `http://move.local:7700`, go to **Modules → Custom Install → From GitHub URL**, and paste `https://github.com/Fake-Buildings/schwung-pollen`.

**From a release file:** download `pollen-module.tar.gz` from the [latest release](https://github.com/Fake-Buildings/schwung-pollen/releases/latest) and either upload it in Schwung Manager (**Modules → Install from File**) or unpack it into `/data/UserData/schwung/modules/overtake/` on your Move.

**From a clone (development):**

```sh
MOVE_HOST=move.local ./scripts/deploy.sh
```

Then open **POLLEN** from Schwung's overtake menu.

**Requirements:** Ableton Move with Schwung 1.7.3 or newer, and an instrument on the tracks POLLEN plays (Track 3 for chords and Track 2 for bass by default, since Track 1 is drums in a new Set).

## Controls at a glance

- **Pads:** Row 1 major chords, Row 2 minor chords, Row 3 chord colours (`Sus2 Sus4 6 Maj7 7 Dim Aug -1`), Row 4 extensions (`Add9 Add11 Add13 #11 b9 #9 b13 +1`).
- **Control layers (white idle, ROYGBIV + Pink active):**
  - **Main (white):** Play mode, Speed (up to `1/32T`), Direction (`*`), Octaves, Voicing, Curve, Ramp, Feel.
  - **Shift (red):** Harmony, Swing (`*`), Seed, Step length, Gate, Strum movement (`*`), Probability (`*`), Free.
  - **Copy (orange):** Loop chord, Sub mode (pad I), Slash bass (pad K), 4–8 Free.
  - **Mute (yellow):** 1–8 Free (`Mute + Track` still mutes Move tracks).
  - **Sample (green):** 8-lane Euclidean editor (odd steps select Lanes 1–8; knobs edit Steps, Events, Rotate, Timing, Direction, Note Mode, Probability, Swing).
  - **Capture (blue) / Loop (indigo):** 1–8 Free.
  - **Delete (violet) / Undo (pink):** Clear/undo steps (`Shift + Delete` = all notes off; `Shift + Undo` = Move's Undo).
  - `(*)` = unmapped in Euclidean modes.
- **Progressions & transport:** `Shift + Step` saves a full snapshot; hold a step to edit all its knob layers; `Play` toggles Move's session transport; `Record` captures a live take; `Shift + Record` records saved steps to Move tracks; `Shift + Back` exits POLLEN.
- **Settings:** Tap **Menu** for Key, Scale, Chord/Bass tracks, MIDI out (Move / USB), Pad colours, Play style, Volume, Sound, Chord rows, Vel → speed, Loop chord, Sub mode, Slash bass. Hold **Menu** anytime to inspect the active knob layer.

## Development

```sh
npm test                    # chord theory, Euclidean, snapshot, and UI tests
./scripts/build.sh          # dist/pollen-module.tar.gz
./scripts/deploy.sh         # build and copy to Move (MOVE_HOST=...)
```

Releases are cut by tagging `vX.Y.Z` (the version in `package.json`, `src/module.json`, and `release.json` must match); GitHub Actions tests, builds, and attaches `pollen-module.tar.gz`.

## Credits

POLLEN is forked from [**Bloom**](https://github.com/bondobd/schwung-bloom) by Ben Dalton (`bondobd`). Inspired by the [Orchid](https://telepathicinstruments.com) by Telepathic Instruments. Built on [Schwung](https://github.com/charlesvestal/schwung) by Charles Vestal. Not affiliated with Ableton or Telepathic Instruments.

## License

[MIT](LICENSE) — original copyright (c) 2026 Ben Dalton.
