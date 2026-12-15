# Starfall Raid

A turn-based squad tactics game for a phone. Eight raiders of the Kepler Lance hit a moonbase held by the Halcyon Watch. It is an original game with its own units, maps, and pixel art, drawn in a chunky 8-bit palette. No server. It installs as an offline app.

## Play

Open the game, choose **Solo Raid** or **Pass and Play**, then pick a mission.

- **Docking Scar** is the short one. A thin west bulkhead stands between you and the core.
- **Conduit Yard** adds two gates and sentries watching the open lane.
- **Spire Well** is two shells of wall and a harder defence.

You win by destroying the violet core or wiping out the Watch. The Watch wins if your lance falls, or if relief arrives before the core dies. The briefing names the watch limit.

### On the map

Tap one of yours to select them. Tap a tile to see the route and its action-point cost, then tap that tile again to walk. Tap a visible enemy to read the hit chance, then **SNAP**, **AIM**, or **BURST**.

Rockets and grenades strike the tile you mark. They are sure hits on that tile and they break bulkheads, doors, and the core. Shooting a person can miss. Ammo is limited.

**USE** opens or shuts a door beside you, picks up nearby gear, or applies a patch kit. **PACK** readies or drops what you carry. Moving, shooting, doors, and gear all spend AP.

Craters, conduits, and redweed cost extra AP and give cover. Rock and shut doors block shots. You only see enemies your squad can currently see. Ground you have seen stays dim when nobody is looking at it.

**CROSSFIRE**, when on, lets a gun snap at anyone who walks through its line. Turn it off from the title screen or from **INFO** if you want a quieter raid.

**END** asks **SURE?** so a stray tap does not skip your turn. **NEXT** cycles your squad. **FOCUS** centres the selected fighter. Drag to pan. Pinch, or use the mouse wheel, to zoom. **SKIP** finishes the watch animation. **SOUND** mutes the beeps.

Pass and Play hides the map behind a handoff so the other side does not see your view. Hand the phone over, then tap **READY**.

The current battle saves on this device. **CONTINUE** on the title screen resumes it, including after you close the tab.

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

`npm run build` typechecks, writes the site into `dist/`, and generates the service worker. `npm run dev` starts a live reload server on port 5173. The preview serves the built site on port 4173. With that preview running, `node tests/phone-play.mjs` plays Docking Scar in a 390×844 touch viewport (Chrome required).

A `?seed=` query on the address picks the random stream, which is only there for checking a mission the same way twice.
