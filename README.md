# Starfall Raid

A turn-based squad tactics game for a phone. The raid is one moonbase: break in and slag the flashing core. The garrison does not have to die for you to win. If every raider falls, the raid is over. No server. It installs as an offline app.

## Play

Open the game, choose **Solo Raid** or **Pass and Play**, then pick a garrison from 1 to 8. 8 is the full base. **Extra Missions** keeps three shorter raids (Docking Scar, Conduit Yard, Spire Well).

### On the moonbase

Tap one of yours to select them. Tap a tile to see the route and its action cost, then tap that tile again to walk. Your people start with empty hands: open **PACK** and press **USE** on a weapon. A beam rifle loads from a charge pack. **PICK** takes an object on your tile.

Tap an enemy or a door, then **SNAP** or **AIM**. **OPP** watches that tile and fires if someone steps on it. Only a torch cuts the yellow security doors and the airlocks. Garden grass slows the droids. Craters are for people, not droids.

Hold a finger on a tile for the readout. Drag to pan. Pinch to zoom. **END** asks **SURE?** so a stray tap does not skip the turn. **NEXT** cycles the squad. **FOCUS** centres the selected unit. **SKIP** finishes the garrison's turn. **SOUND** mutes the beeps.

Clearing the garrison is not a win. The flashing core has to go. Destroying the three lasers on the south wall brings the rest of the squad in.

Pass and Play hides the map behind a handoff. Hand the phone over, then tap **READY**.

The moonbase saves on this device. **CONTINUE** resumes it. An extra mission has its own save, and the moonbase is resumed first when both exist.

## Install on an iPhone

The public site is [https://kpow22.github.io/Starfall-raid/](https://kpow22.github.io/Starfall-raid/). Open that in Safari, tap Share, then **Add to Home Screen**. It is built for the `/Starfall-raid/` path, runs fullscreen from the home screen, and keeps working offline after the first load.

GitHub Actions (`.github/workflows/pages.yml`) publishes the `dist/` build. The `gh-pages` branch is the same files plus `.nojekyll`, if Pages is set to that branch instead.

To serve it yourself, use http or https. Opening the files directly from the Files app will not work.

1. Build it (see below) and serve the `dist` folder, or run the preview.
2. On the iPhone, open that address in Safari. Same Wi-Fi is enough for a computer on your network. A public https host also works.
3. Tap Share, then **Add to Home Screen**.
4. Open **Starfall** from the home screen. It runs fullscreen, and after the first load it keeps working with no connection.

## Build

```bash
npm install
npm test
npm run build
npm run preview
```

`npm run build` typechecks, writes the site into `dist/`, and generates the service worker. The worker's cache name includes a hash of the built files, so a new build is what phones pick up. `npm run dev` starts a live reload server on port 5173. The preview serves the built site on port 4173. With that preview running, `node tests/phone-play.mjs` plays the moonbase in a 390×844 touch viewport (Chrome required).

A `?seed=` query on the address picks the random stream, which is only there for checking a mission the same way twice.
