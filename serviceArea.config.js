/*
 * GO KUCHINDA - service area settings (the ONLY place to change them).
 *
 *  radiusKm      -> delivery radius in kilometres. Change this one number and the map circle,
 *                   dimmed area, pulse, radar sweep, guide rings, labels, address check,
 *                   "outside area" message and every "X km" in the page text all follow.
 *  market        -> PLACEHOLDER: this is the town centre of Kuchinda, NOT the exact market.
 *                   Open the site with ?edit=1 (for example index.html?edit=1), drag the pin to the
 *                   old bus stand / main market, press "Copy coordinates", and paste lat and lng here.
 *  extraZones    -> optional extra rings, e.g. [{ "radiusKm": 5, "label": "Extra fee zone" }]

 *  tileUrl       -> optional. The map uses free OpenStreetMap tiles by default (no key). For heavy traffic you can
 *                   paste a keyed tile URL here (for example a free CARTO or MapTiler key restricted to your domain)
 *                   and set tileAttribution to the provider's required credit text.
 *  demoDrops     -> sample drop points for the rider demo. bearingDeg = compass direction from the
 *                   market, fraction = how far (as a share of radiusKm). They move with the radius.
 *
 * Keep this file valid JSON inside the braces (double quotes, no comments inside, no trailing commas).
 */
window.SERVICE_AREA = {
  "market": { "name": "Kuchinda main market (old bus stand)", "lat": 21.73, "lng": 84.35 },
  "radiusKm": 3,
  "extraZones": [],
  "hours": { "open": "08:00", "close": "21:00", "timezone": "Asia/Kolkata" },
  "speedKmh": 20,
  "prepMinutes": 10,
  "geocodeLimitKm": 15,
  "tileUrl": "",
  "tileAttribution": "",
  "routingTimeoutMs": 4000,
  "demoDrops": [
    { "label": "Sample drop 1", "bearingDeg": 35, "fraction": 0.7 },
    { "label": "Sample drop 2", "bearingDeg": 140, "fraction": 0.55 },
    { "label": "Sample drop 3", "bearingDeg": 235, "fraction": 0.8 },
    { "label": "Sample drop 4", "bearingDeg": 320, "fraction": 0.6 }
  ]
};
