# Unscroll live updates

The Unscroll app downloads `config.json` and `unscroll.js` from this repo.

To push a change: edit the file(s), raise `configVersion` in `config.json` by 1, commit and push. Phones pick it up within 30 minutes, or right away with ⋯ → Check for updates.

Other settings in `config.json`:
- `quotes`: shown on Home, once a day, in reminders and in the Reels dialog. Add or remove freely (`by` can be empty).
- `nudgeEveryMinutes`: reminder after this many minutes in one sitting (0 = off).
- `reelsUnlockMinutes`, `reelsUnlockDelaySeconds`, `reelsUnlocksPerDay` (0 = no limit).
