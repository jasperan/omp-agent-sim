# Development

[All docs](README.md)

```sh
git clone https://github.com/jasperan/omp-agent-sim.git
cd omp-agent-sim
npm start          # then open http://127.0.0.1:4317/?demo
npm test
```

No build step and no npm dependencies. The server reads its files at the start, so restart it after changing anything in `web/`.

## Where things are

```text
server.mjs        Starts the office
server/           The watcher, the OMP extension and the local endpoints
  extension.mjs     What OMP loads
  index.mjs         The HTTP server and its event stream
  watcher.mjs       Follows session logs and turns them into workers
web/              The page, served as it is
  office.js         Ties everything together
  demo.js           The scripted evening
  scene/            The room, the city, light and camera
  crew/             Who the workers are and how they move
  panels/           Toolbar, inspector, whiteboard, shift report
  building/         The tower and the nine rooms of the east wing
  styles/
plugins/          Optional Oracle parts, with their installers
test/             Node checks; test/integration/ needs a browser or a database
site/             The public front page
deploy/           An example proxy for a private viewer
```

Data goes one way: a session log, `watcher.mjs`, a snapshot over `/events`, `crew/world.js` for who stands where, and `scene/studio.js` for the picture. The canvas is drawn by hand, without image files.

## A scene you can repeat

Open `http://127.0.0.1:4317/?demo&at=0&motion=off&scene=crowd&light=day`. `at` is seconds into the demo. Try `scene=sleep`, `incident` or `server`, or omit `scene` for the regular shift. Add `room=museum`, or any of `tower`, `workshop`, `library`, `laboratory`, `academy`, `arcade`, `treasury` and `utilities`, to open a room of the east wing. To follow 50 workers across the bridge and back, open `?demo&scene=changeover&at=0` with motion on. At 45 seconds everyone is on break. Demo tool counts are illustrative, never measured usage.

## Checks

| Command | What it checks |
| --- | --- |
| `npm test` | Everything that runs in Node alone |
| `npm run test:visual` | Ten demo views against saved pixel samples |
| `npm run test:wing` | Every room of the east wing, at desktop and phone size |

The last two use a temporary Chrome profile. Set `CHROME` to the browser executable, or `SHOTS` to a directory to get full pictures. Use `npm run test:visual -- --accept` only after looking at an intended change. GitHub runs all three on every pull request, on Node.js 22 and 24.

`test:wing` runs first in the demo and then on made-up session logs. It checks that live work never shows in the demo, that a later edit marks tests as out of date, and that a public cartridge names nobody.

These are run by hand with a local Oracle AI Database, for example `node --test test/integration/oracle.mjs`: `oracle`, `save-trails`, `vector-agent`, `activity-reports`, `reports` and `vault`. Each file says at the top what it needs.

## Pictures and films

`npm run record` films the demo again for the README and these pages, using Chrome and `ffmpeg`. Every take starts afresh with the same crew at the same hour. Add names to record only some, such as `npm run record -- hero.webp building.mp4`. Pictures go to `assets/`. Films go to `media/`, which Git ignores, and are published on the [media release](https://github.com/jasperan/omp-agent-sim/releases/tag/media).

## The public site

`npm run site` builds the front page and the hosted demo into `_site/`. GitHub publishes it from `main`. The hosted demo is the same page with `data-hosted` on its root element, which keeps it in the demo and never looks for a server.
