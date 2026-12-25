# Uphill Both Ways

Directions the way Dad gives them: by the hills. It works like the maps app you already know (search, routes, driving mode), but it tells you to "take a left at the bottom of the hill" instead of naming the street. It knows the curves too: "The road'll curve to the left and it'll dip, and then straighten out."

- **Directions.** Search for a place, pick the fastest, flattest or hilliest route, then **Start** to drive with GPS, **Hear it** to have it read out, or **Preview drive** to watch it. He starts with which way to pull out ("Just go out to the left", or "you'll be facing east") and says which road each turn is, which exit to take and about how far to go. He only describes the hills and curves when a turn is coming up, so a long stretch of freeway is just "Go about twenty miles." Pick **Just the hills** to take away the names, exits and distances.
- **Decode Dad.** You get the hill directions for a mystery route and have to work out where it starts and ends.
- **Covers** 75 miles around Sammamish High School in Bellevue, Washington.

## Run it on your computer

```
node tools/serve.mjs
```

Then open http://localhost:8080. There is nothing to install or build.

## Put it online

The whole site is the `docs` folder: plain files, no server code and no API keys. Any static web host will do, as long as it uses **https** (phones only share their location with https pages).

For GitHub Pages: in the repository's Settings, open Pages, choose "Deploy from a branch", then this branch and the `/docs` folder. On a free GitHub plan the repository has to be public first, which also makes the voice recordings public.

After changing anything in `docs/data`, `docs/vendor` or `docs/voice`, raise the number in `ubw-30` at the top of `docs/sw.js`, so phones that already saved the site fetch the new files.

## Checks

```
node test/run.mjs 300                                          # random routes: legal driving, honest descriptions
node test/pace.mjs                                             # preview says each line where a real drive would
node test/search.mjs                                           # everyday names find the right place
node test/narrate.mjs "sammamish high school>crossroads mall"  # print one route's directions
```

## The voice

`docs/voice/road/` holds the road names, for the roads that come up most (listed in `docs/voice/roads.json`). A road without a recording is read by the phone. `docs/voice/should/` has some of the same names as "It should be 140th", and `docs/voice/exit/` has the freeway exit numbers. `docs/voice/place/` has the names he says when you arrive ("that's it. Best Wok."), likeliest places first, listed in `docs/voice/places.json`. A place without a recording just ends at "that's it." The last line is how much higher or lower he ended up than where the trip started, or how high above sea level when that's within 40 ft (`ending()` in `docs/js/narrator.js`). `docs/js/place.js` tidies a place's name before he says it, and `tools/voice/placelist.mjs`, `lexplaces.py` and `places.py` pick, spell out and record them. `docs/voice/phrases.json` holds every other line Dad can say (made by `tools/make_phrases.py`), and `docs/voice/<id>.mp3` holds the recordings. Ten are cut straight from the original recording. The rest were made to sound like it with [ZipVoice](https://github.com/k2-fsa/ZipVoice), running offline, using `tools/voice`. If a line has no recording, the phone's own voice reads it.

This is a real person's voice, so think twice before putting it somewhere public. The model was trained on speech licensed for non-commercial use, so keep this a gift and not a product.

## Where the map comes from

- Roads, addresses, places, traffic lights and stop signs: [Overture Maps](https://overturemaps.org) release 2026-12-16.0, which includes © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- Elevation: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS (USGS 3DEP and others). The hill shading, contour lines and 3D view load from there while you use the site; everything else is in this repository.
- Libraries and their licenses: `docs/vendor/LICENSES.txt`.

To rebuild the map data, make a work folder with `ov`, `dem`, `tiles` and `build` inside it. From that folder run `ov.py`, `dem.py`, `graph.py`, `exits.py`, `index.py` and `tiles.py` from `tools/data` in that order, then copy the results from `build` to `docs/data`. They need Python with duckdb, pyarrow, shapely, scipy, Pillow and requests, plus [tippecanoe](https://github.com/felt/tippecanoe).

It doesn't know about traffic, closures or construction. Trust the road and the signs over Dad.
