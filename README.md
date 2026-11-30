# GO KUCHINDA website

Static site (plain HTML, CSS and JavaScript). Open `index.html` or upload the folder to your host.

## How to change the delivery radius

All service-area settings live in ONE file: `serviceArea.config.js`.

1. Open `serviceArea.config.js` in any text editor.
2. Find this line and change the number:

   ```
   "radiusKm": 3,
   ```

   For example `"radiusKm": 5,` or `"radiusKm": 8,`.
3. Save and upload the file. Reload the website (Ctrl+F5).

That is all. The map circle, the dimmed area outside it, the pulse and radar sweep, the guide rings, the
"X km delivery radius" label, the address check, the "outside our area" message, the starting zoom level and
every "X km" sentence on every page (home, services, FAQ, policy pages) follow that one number.

(If you also rebuild the pages with `build.py`, the same file is read, so the saved HTML matches too.)

### Optional: a second ring (extra fee zone)

```
"extraZones": [ { "radiusKm": 5, "label": "Extra fee zone" } ],
```

The area between the main radius and the extra zone shows as "We deliver to you (Extra fee zone)".
Leave it as `[]` for no extra ring.

### Set the exact market pin (do this once)

The pin currently uses the town-centre coordinates of Kuchinda as a PLACEHOLDER.

1. Open `index.html?edit=1` (add `?edit=1` to the page address).
2. Scroll to "Service area and hours", drag the blue pin onto the old bus stand / main market.
3. Press **Copy coordinates**.
4. In `serviceArea.config.js` replace `"lat"` and `"lng"` under `"market"` with the copied numbers.

Customers never see the draggable pin or the copy button; they only appear with `?edit=1`.

### About the map tiles

The map uses free OpenStreetMap tiles by default, with Esri tiles as an automatic backup. No key is needed.
(CARTO tiles were removed because CARTO now requires an API key.) For heavy traffic, paste a keyed tile URL
and its credit text into `tileUrl` and `tileAttribution` in `serviceArea.config.js`; the map then uses it first.
OpenStreetMap tiles only load from a real website address (https), not when you double-click the HTML file.

### Other settings in the same file

- `hours` (open, close, timezone) drives the "Open now / Closed" badge on the map.
- `speedKmh` and `prepMinutes` drive the estimated delivery time.
- `geocodeLimitKm` limits address search to this distance around the market.
- `demoDrops` are the sample drop points for the rider demo (direction and a fraction of the radius).

## Files added for the map

- `serviceArea.config.js` - the settings
- `service-map.js`, `service-map.css` - the map component (all CSS starts with `.ksm`)
- `assets/vendor/leaflet/` - Leaflet 1.9.4 (BSD-2 licence), self-hosted, loaded only when the map is near the screen
- the old illustration `assets/area-map.svg` stays as the fallback image
