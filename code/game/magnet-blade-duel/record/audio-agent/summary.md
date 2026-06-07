# Audio and Music Summary

- Date: 2026-06-01
- Goal: add browser-compatible cues for the new shield and heavy impact feedback while preserving existing music behavior.

## Files Touched

- `code/game/magnet-blade-duel/audio.js`
- `code/game/magnet-blade-duel/combat.js`
- `code/game/magnet-blade-duel/record/audio-agent/summary.md`

## SFX Cues

- `block`: bright shield-cancel cue when a guard blade consumes an incoming hostile hit.
- `heavy`: lower impact cue for heavy blade hits, with pitch lowered further when multiple heavy blades trigger together.
- Existing cues retained: capture, wall, collide, hit, seek, rupture, shatter, end.

## BGM

Background music remains `../../../assets/bgm.mp3`, looped from `createGameAudio()` at low volume. The audio module still tolerates autoplay restrictions and resumes from pointer/key initialization paths.

## Integration Hooks

- `combat.js` calls `audio.playSfx("block")` for guard blocks.
- `combat.js` calls `audio.playSfx("heavy")` for heavy blade impacts.
- Rupture and end cues remain unchanged.

## Known Limitations

Music capture depends on the browser allowing local audio playback. If autoplay is blocked, gameplay and recording markers still proceed without crashing.
