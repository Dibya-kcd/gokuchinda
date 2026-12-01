/* GO KUCHINDA service-area map. Vanilla JS + Leaflet (self-hosted). All settings come from serviceArea.config.js. */
(function () {
  'use strict';
  var CFG = window.SERVICE_AREA, root = document.getElementById('ksm');
  if (!CFG || !root || !CFG.market) { return; }
  var BASE = ((document.currentScript && document.currentScript.src) || '').replace(/[^\/]*$/, '');
  var VENDOR = BASE + 'assets/vendor/leaflet/';
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var EDIT = /[?&]edit=1(&|$)/.test(location.search);
  var NET_TIMEOUT = 6000, ROUTE_TIMEOUT = CFG.routingTimeoutMs;
  var L, map, center, mapEl, sheet, msgEl, layerGroup, pulse, sweep, tileLayer;
  var tileFails = 0, tileOk = false, tileTimer, userPin, inView = true, userPaused = RM, token = 0;
  var rideLayer, riderMarker, trail, routeCache = {}, destroyed = false, fitTimer;

  /* ---------- helpers (no distances are hard-coded: everything derives from CFG) ---------- */
  var R_EARTH = 6371.0088;
  function rad(d) { return d * Math.PI / 180; }
  function deg(r) { return r * 180 / Math.PI; }
  function haversine(a, b) {
    var dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R_EARTH * Math.asin(Math.sqrt(h));
  }
  function dest(p, bearing, km) {
    var d = km / R_EARTH, b = rad(bearing), la = rad(p.lat), lo = rad(p.lng);
    var la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    var lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    return { lat: deg(la2), lng: deg(lo2) };
  }
  function bearing(a, b) {
    var y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
    var x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
    return (deg(Math.atan2(y, x)) + 360) % 360;
  }
  function fmtKm(n) { return String(Math.round(n * 10) / 10); }
  function fmtTime(hhmm) {
    var p = String(hhmm).split(':'), h = +p[0], m = +p[1] || 0, ap = h >= 12 ? 'pm' : 'am';
    h = h % 12; if (h === 0) { h = 12; }
    return h + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
  }
  function mins(hhmm) { var p = String(hhmm).split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function frame() { return new Promise(function (r) { requestAnimationFrame(r); }); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (html) { e.innerHTML = html; } return e; }
  function fetchJSON(url, ms) {
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) { ctl.abort(); } }, ms);
    var race = new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, ms + 200); });
    var req = fetch(url, { signal: ctl ? ctl.signal : undefined, headers: { 'Accept': 'application/json' } }).then(function (r) {
      if (!r.ok) { throw new Error('http ' + r.status); } return r.json();
    });
    return Promise.race([req, race]).then(function (v) { clearTimeout(t); return v; }, function (e) { clearTimeout(t); throw e; });
  }
  function maxRadius() {
    var m = +CFG.radiusKm;
    (CFG.extraZones || []).forEach(function (z) { if (+z.radiusKm > m) { m = +z.radiusKm; } });
    return m;
  }
  function zones() {
    var z = [{ radiusKm: +CFG.radiusKm, label: 'Delivery area', main: true }];
    (CFG.extraZones || []).forEach(function (e) { z.push({ radiusKm: +e.radiusKm, label: e.label || 'Extra zone', main: false }); });
    return z.sort(function (a, b) { return a.radiusKm - b.radiusKm; });
  }
  function zoneFor(d) { var zs = zones(); for (var i = 0; i < zs.length; i++) { if (d <= zs[i].radiusKm) { return zs[i]; } } return null; }

  /* ---------- text driven by config (works on every page via script.js too) ---------- */
  function applyText() {
    var n = document.querySelectorAll('[data-sa-radius]');
    for (var i = 0; i < n.length; i++) { n[i].textContent = fmtKm(CFG.radiusKm); }
  }

  /* ---------- open / closed ---------- */
  function nowMinutes() {
    try {
      var parts = new Intl.DateTimeFormat('en-GB', { timeZone: CFG.hours.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      var h = 0, m = 0;
      parts.forEach(function (p) { if (p.type === 'hour') { h = +p.value % 24; } if (p.type === 'minute') { m = +p.value; } });
      return h * 60 + m;
    } catch (e) { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  }
  function isOpen() {
    var o = mins(CFG.hours.open), c = mins(CFG.hours.close), n = nowMinutes();
    return o <= c ? (n >= o && n < c) : (n >= o || n < c);
  }
  function updateBadge() {
    var b = document.getElementById('ksm-badge'); if (!b) { return; }
    var open = isOpen();
    b.className = 'ksm-badge' + (open ? '' : ' closed');
    b.textContent = open ? 'Open now - until ' + fmtTime(CFG.hours.close) : 'Closed - orders open at ' + fmtTime(CFG.hours.open);
  }
  function closedNote() { return isOpen() ? '' : "We are closed right now. Orders open at " + fmtTime(CFG.hours.open) + '.'; }

  /* ---------- loading Leaflet (lazy) ---------- */
  function loadAssets(cb, fail) {
    if (window.L && window.L.map) { cb(); return; }
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = VENDOR + 'leaflet.css'; document.head.appendChild(css);
    var s = document.createElement('script'); s.src = VENDOR + 'leaflet.js'; s.onload = cb; s.onerror = fail; document.head.appendChild(s);
  }

  /* ---------- UI ---------- */
  function buildUI() {
    var view = root.querySelector('.ksm-view');
    mapEl = el('div', 'ksm-map'); mapEl.id = 'ksm-map';
    view.insertBefore(mapEl, view.firstChild);
    msgEl = root.querySelector('.ksm-msg');
    sheet = el('div', 'ksm-sheet');
    sheet.innerHTML =
      '<div class="ksm-head"><span class="ksm-badge" id="ksm-badge" role="status"></span>' +
      '<button type="button" class="ksm-toggle" id="ksm-toggle" aria-expanded="false" aria-controls="ksm-body">Check your address</button></div>' +
      '<div class="ksm-body" id="ksm-body">' +
      '<form class="ksm-form" id="ksm-form" novalidate><label class="ksm-label" for="ksm-q">Address or landmark</label>' +
      '<div class="ksm-row"><input id="ksm-q" type="text" autocomplete="off" placeholder="A landmark, school or street name"><button class="ksm-btn" type="submit">Check</button></div></form>' +
      '<button type="button" class="ksm-btn ghost" id="ksm-loc">Use my current location</button>' +
      '<div class="ksm-result" id="ksm-result" role="status" aria-live="polite">Tap the map or type an address to check delivery.</div>' +
      '<ol class="ksm-steps" id="ksm-steps" aria-label="Delivery demo progress"><li>Order placed</li><li>Rider on the way</li><li>Delivered</li></ol>' +
      '<div class="ksm-tools"><button type="button" class="ksm-btn ghost" id="ksm-pause" aria-pressed="false">Pause demo</button>' +
      (EDIT ? '<button type="button" class="ksm-btn ghost" id="ksm-copy">Copy coordinates</button>' : '') + '</div></div>';
    root.querySelector('.ksm-stage').appendChild(sheet);
    document.getElementById('ksm-toggle').addEventListener('click', function () {
      var o = root.classList.toggle('ksm-open'); this.setAttribute('aria-expanded', o ? 'true' : 'false');
    });
    document.getElementById('ksm-form').addEventListener('submit', function (e) { e.preventDefault(); onAddress(document.getElementById('ksm-q').value); });
    document.getElementById('ksm-loc').addEventListener('click', onLocate);
    document.getElementById('ksm-pause').addEventListener('click', function () { userPaused = !userPaused; syncPauseBtn(); });
    var cp = document.getElementById('ksm-copy'); if (cp) { cp.addEventListener('click', onCopy); }
    syncPauseBtn(); updateBadge(); setInterval(updateBadge, 60000);
  }
  function syncPauseBtn() {
    var b = document.getElementById('ksm-pause'); if (!b) { return; }
    b.textContent = userPaused ? 'Play demo' : 'Pause demo'; b.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
  }
  function say(html, cls) { var r = document.getElementById('ksm-result'); r.className = 'ksm-result' + (cls ? ' ' + cls : ''); r.innerHTML = html; }
  function esc(t) { var d = document.createElement('div'); d.textContent = t; return d.innerHTML; }
  function showMsg(t) { msgEl.textContent = t; msgEl.hidden = false; }
  function hideMsg() { msgEl.hidden = true; }

  /* ---------- tiles with automatic fallback ---------- */
  var OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  function providers() {
    var p = [];
    // optional: a keyed tile URL (for example a free CARTO or MapTiler key) from the config comes first
    if (CFG.tileUrl) { p.push({ url: CFG.tileUrl, opts: { maxZoom: 19, attribution: CFG.tileAttribution || OSM_ATTR } }); }
    p.push({ url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', opts: { maxZoom: 19, attribution: OSM_ATTR } });
    p.push({ url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', opts: { maxZoom: 16, attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors' } });
    return p;
  }
  var tileIdx = 0;
  function attachTiles(i) {
    var list = providers();
    tileIdx = i; tileFails = 0; tileOk = false;
    if (tileLayer) { map.removeLayer(tileLayer); }
    tileLayer = L.tileLayer(list[i].url, list[i].opts);
    tileLayer.on('tileerror', function () { tileFails++; if (tileFails >= 4 && !tileOk) { tilesFailed(); } });
    tileLayer.on('tileload', function () { tileOk = true; clearTimeout(tileTimer); root.classList.remove('ksm-down'); hideMsg(); });
    tileLayer.addTo(map);
    clearTimeout(tileTimer);
    tileTimer = setTimeout(function () { if (!tileOk) { tilesFailed(); } }, 9000);
  }
  function tilesFailed() {
    clearTimeout(tileTimer);
    if (tileIdx < providers().length - 1) { attachTiles(tileIdx + 1); return; }
    root.classList.add('ksm-down');
    showMsg('The street map could not load right now, so we are showing our illustrated map. You can still check an address below.');
  }

  /* ---------- drawing the zones ---------- */
  function ring(p, km, n) { var a = []; for (var i = 0; i < n; i++) { a.push(dest(p, i * 360 / n, km)); } return a; }
  function ll(o) { return [o.lat, o.lng]; }
  function drawZones() {
    if (layerGroup) { layerGroup.clearLayers(); } else { layerGroup = L.layerGroup().addTo(map); }
    var outer = maxRadius();
    // dimmed area outside the outermost zone (polygon with a circular hole)
    var world = [[-85, -180], [-85, 180], [85, 180], [85, -180]];
    L.polygon([world, ring(center, outer, 120).map(ll)], { stroke: false, fillColor: '#0b1b44', fillOpacity: 0.2, interactive: false }).addTo(layerGroup);
    zones().forEach(function (z) {
      if (z.main) {
        L.circle(ll(center), { radius: z.radiusKm * 1000, color: '#0048a8', weight: 3, fillColor: '#30b0f8', fillOpacity: 0.1, className: 'ksm-ring', interactive: false }).addTo(layerGroup);
      } else {
        L.circle(ll(center), { radius: z.radiusKm * 1000, color: '#d97706', weight: 2.5, fill: false, className: 'ksm-ring', interactive: false }).addTo(layerGroup);
        L.marker(ll(dest(center, 0, z.radiusKm)), { icon: L.divIcon({ className: '', html: '<span class="ksm-pill zone">' + esc(z.label) + ' - ' + fmtKm(z.radiusKm) + ' km</span>', iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(layerGroup);
      }
    });
    // guide rings at thirds of the main radius
    [1, 2].forEach(function (i) {
      var r = CFG.radiusKm * i / 3;
      L.circle(ll(center), { radius: r * 1000, color: '#0048a8', weight: 1, opacity: 0.35, dashArray: '2 6', fill: false, interactive: false }).addTo(layerGroup);
      L.marker(ll(dest(center, 90, r)), { icon: L.divIcon({ className: '', html: '<span class="ksm-pill sm">' + fmtKm(r) + ' km</span>', iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(layerGroup);
    });
    // main radius label on the north edge
    L.marker(ll(dest(center, 0, CFG.radiusKm)), { icon: L.divIcon({ className: '', html: '<span class="ksm-pill">' + fmtKm(CFG.radiusKm) + ' km delivery radius</span>', iconSize: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: 400 }).addTo(layerGroup);
    placeSweep();
  }
  function placeSweep() {
    if (!sweep || !map) { return; }
    var c = map.latLngToLayerPoint(ll(center)), e = map.latLngToLayerPoint(ll(dest(center, 90, CFG.radiusKm)));
    var r = Math.abs(e.x - c.x); sweep.style.width = sweep.style.height = (2 * r) + 'px';
    sweep.style.left = (c.x - r) + 'px'; sweep.style.top = (c.y - r) + 'px'; sweep.style.display = '';
  }
  function fit() {
    if (!map) { return; }
    var o = maxRadius(), sw = dest(dest(center, 270, o), 180, o), ne = dest(dest(center, 90, o), 0, o);
    var mobile = window.innerWidth < 640, padB = mobile && sheet ? Math.min(sheet.offsetHeight + 50, 190) : 14;
    map.invalidateSize(false);
    map.fitBounds([ll(sw), ll(ne)], { paddingTopLeft: [14, 14], paddingBottomRight: [14, padB], animate: false });
    placeSweep();
  }
  function scheduleFit() { clearTimeout(fitTimer); fitTimer = setTimeout(fit, 150); }

  /* pulse animation at true scale */
  function startPulse() {
    if (RM) { return; }
    pulse = L.circle(ll(center), { radius: 1, stroke: false, fillColor: '#30b0f8', fillOpacity: 0, interactive: false }).addTo(map);
    var t0 = performance.now(), D = 3600;
    (function loop(now) {
      if (destroyed) { return; }
      if (inView && !document.hidden) {
        var t = ((now - t0) % D) / D, e = 1 - Math.pow(1 - t, 2);
        pulse.setRadius(Math.max(1, CFG.radiusKm * 1000 * e)); pulse.setStyle({ fillOpacity: 0.28 * (1 - t) });
      }
      requestAnimationFrame(loop);
    })(t0);
  }

  /* ---------- markers ---------- */
  function pinIcon(cls) { return L.divIcon({ className: '', html: '<div class="ksm-pin ' + (cls || '') + '"></div>', iconSize: [34, 34], iconAnchor: [17, 34] }); }
  function drawMarket() {
    var m = L.marker(ll(center), { icon: pinIcon(''), draggable: EDIT, keyboard: true, title: CFG.market.name, zIndexOffset: 500, alt: CFG.market.name }).addTo(map);
    m.bindTooltip(esc(CFG.market.name), { direction: 'top', offset: [0, -34] });
    if (EDIT) {
      m.on('drag', function () { var p = m.getLatLng(); center = { lat: p.lat, lng: p.lng }; drawZones(); if (pulse) { pulse.setLatLng(p); } });
      m.on('dragend', function () { say('<strong>Pin moved</strong><small>' + center.lat.toFixed(6) + ', ' + center.lng.toFixed(6) + '. Press Copy coordinates and paste into serviceArea.config.js.</small>', 'ok'); });
    }
  }
  function onCopy() {
    var txt = center.lat.toFixed(6) + ', ' + center.lng.toFixed(6), done = function () { say('<strong>Copied</strong><small>' + txt + '. In serviceArea.config.js set "lat" and "lng" to these values.</small>', 'ok'); };
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt).then(done, function () { say('Copy failed. Coordinates: ' + txt); }); }
    else { var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { say('Copy failed. Coordinates: ' + txt); } document.body.removeChild(ta); }
  }

  /* ---------- delivery check ---------- */
  function roundEta(km) {
    var m = (+CFG.prepMinutes) + km / CFG.speedKmh * 60;
    return Math.max(5, Math.round(m / 5) * 5);
  }
  function routeInfo(a, b, full) {
    var url = 'https://router.project-osrm.org/route/v1/driving/' + a.lng + ',' + a.lat + ';' + b.lng + ',' + b.lat + '?overview=' + (full ? 'full' : 'false') + '&geometries=geojson';
    return fetchJSON(url, ROUTE_TIMEOUT).then(function (j) {
      if (!j || !j.routes || !j.routes[0]) { throw new Error('no route'); }
      var r = j.routes[0];
      return { km: r.distance / 1000, coords: full ? r.geometry.coordinates.map(function (c) { return { lat: c[1], lng: c[0] }; }) : null };
    });
  }
  function dropUserPin(p) {
    if (userPin) { map.removeLayer(userPin); }
    userPin = L.marker(ll(p), { icon: pinIcon('you'), title: 'Your location', alt: 'Your location', zIndexOffset: 450 }).addTo(map);
    userPin.bindTooltip('Your location', { direction: 'top', offset: [0, -34] });
  }
  function checkPoint(p, label) {
    dropUserPin(p);
    var d = haversine(center, p), z = zoneFor(d), cn = closedNote();
    if (!z) {
      say('<strong>Outside our area (' + fmtKm(Math.ceil(d * 10) / 10) + ' km away)</strong><small>We deliver within ' + fmtKm(maxRadius()) + ' km of ' + esc(CFG.market.name) + '.</small>' + (cn ? '<small>' + esc(cn) + '</small>' : ''), 'no');
      return Promise.resolve();
    }
    say('<strong>We deliver to you' + (z.main ? '' : ' (' + esc(z.label) + ')') + '</strong><small>Checking road distance...</small>', 'ok');
    return routeInfo(center, p, false).then(function (r) {
      return { km: r.km, road: true };
    }, function () { return { km: d, road: false }; }).then(function (o) {
      var eta = roundEta(o.km);
      say('<strong>We deliver to you' + (z.main ? '' : ' (' + esc(z.label) + ')') + '</strong><small>' + (label ? esc(label) + '. ' : '') + (o.road ? 'Road distance about ' : 'Straight-line distance about ') + fmtKm(o.km) + ' km. Estimated delivery about ' + eta + ' minutes.' + (o.road ? '' : ' (Road route unavailable right now.)') + '</small>' + (cn ? '<small>' + esc(cn) + '</small>' : ''), 'ok');
    });
  }
  function onAddress(q) {
    q = (q || '').trim();
    if (!q) { say('Please type an address or landmark first.'); document.getElementById('ksm-q').focus(); return; }
    say('Searching...');
    var lim = CFG.geocodeLimitKm, a = dest(dest(center, 270, lim), 180, lim), b = dest(dest(center, 90, lim), 0, lim);
    var vb = [a.lng, b.lat, b.lng, a.lat].join(',');
    function search(text) {
      return fetchJSON('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&bounded=1&viewbox=' + vb + '&q=' + encodeURIComponent(text), NET_TIMEOUT);
    }
    search(q).then(function (r) { return (r && r.length) ? r : (/kuchinda/i.test(q) ? r : search(q + ', Kuchinda')); }).then(function (r) {
      if (!r || !r.length) { say('<strong>We could not find that place</strong><small>Try a nearby landmark, or tap the map to check a spot.</small>'); return; }
      var p = { lat: +r[0].lat, lng: +r[0].lon };
      if (haversine(center, p) > lim) { say('<strong>That place is too far away</strong><small>Try a landmark near Kuchinda.</small>'); return; }
      map.setView(ll(p), Math.max(map.getZoom(), 14), { animate: !RM });
      return checkPoint(p, r[0].display_name ? r[0].display_name.split(',').slice(0, 2).join(',') : '');
    }).catch(function () {
      say('<strong>Address search is not available right now</strong><small>Please tap the map to check your location instead.</small>');
    });
  }
  function onLocate() {
    if (!navigator.geolocation) { say('<strong>Location is not supported on this device</strong><small>Type an address or tap the map instead.</small>'); return; }
    say('Finding your location...');
    navigator.geolocation.getCurrentPosition(function (pos) {
      var p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (haversine(center, p) <= CFG.geocodeLimitKm) { map.setView(ll(p), Math.max(map.getZoom(), 14), { animate: !RM }); }
      checkPoint(p, 'Your current location').catch(function () { say('Something went wrong. Please try again.'); });
    }, function (err) {
      say(err && err.code === 1 ? '<strong>Location permission was denied</strong><small>You can type your address or tap the map instead.</small>' : '<strong>We could not get your location</strong><small>Type an address or tap the map instead.</small>');
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
  }

  /* ---------- rider demo ---------- */
  function setStep(i) {
    var li = document.querySelectorAll('#ksm-steps li');
    for (var k = 0; k < li.length; k++) { li[k].className = k < i ? 'done' : (k === i ? 'on' : ''); if (k === i) { li[k].setAttribute('aria-current', 'step'); } else { li[k].removeAttribute('aria-current'); } }
  }
  function curve(a, b) {
    var pts = [], n = 60, mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 }, br = bearing(a, b) + 90, off = haversine(a, b) * 0.18, c = dest(mid, br, off);
    for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t; pts.push({ lat: u * u * a.lat + 2 * u * t * c.lat + t * t * b.lat, lng: u * u * a.lng + 2 * u * t * c.lng + t * t * b.lng }); }
    return pts;
  }
  function getRoute(i, a, b) {
    if (routeCache[i]) { return Promise.resolve(routeCache[i]); }
    return routeInfo(a, b, true).then(function (r) { routeCache[i] = r.coords; return r.coords; }, function () { routeCache[i] = curve(a, b); return routeCache[i]; });
  }
  function arrowSvg() { return '<svg class="ksm-arrow" viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="14" fill="#fff"/><path d="M15 4l8 20-8-5-8 5z" fill="#15a05a"/></svg>'; }
  function running() { return !userPaused && inView && !document.hidden; }
  async function animateRide(path, dur, my) {
    var cum = [0], i; for (i = 1; i < path.length; i++) { cum.push(cum[i - 1] + haversine(path[i - 1], path[i])); }
    var total = cum[cum.length - 1] || 1, t = 0, last = performance.now();
    while (t < dur) {
      await frame(); if (my !== token || destroyed) { return false; }
      var now = performance.now(), dt = now - last; last = now;
      if (!running()) { continue; }
      t += Math.min(dt, 50);
      var f = Math.min(t / dur, 1), want = f * total, k = 1; while (k < cum.length - 1 && cum[k] < want) { k++; }
      var segLen = (cum[k] - cum[k - 1]) || 1, u = Math.max(0, Math.min(1, (want - cum[k - 1]) / segLen));
      var a = path[k - 1], b = path[k], pos = { lat: a.lat + (b.lat - a.lat) * u, lng: a.lng + (b.lng - a.lng) * u };
      riderMarker.setLatLng(ll(pos));
      var ar = riderMarker.getElement(); if (ar && ar.firstChild) { ar.firstChild.style.transform = 'rotate(' + bearing(a, b) + 'deg)'; }
      trail.setLatLngs(path.slice(0, k).map(ll).concat([ll(pos)]));
    }
    return true;
  }
  async function rideLoop() {
    var my = ++token, idx = 0, dropsCfg = CFG.demoDrops || [];
    if (!dropsCfg.length) { return; }
    while (my === token && !destroyed) {
      var d = dropsCfg[idx % dropsCfg.length], p = dest(center, d.bearingDeg, d.fraction * CFG.radiusKm);
      rideLayer.clearLayers(); setStep(0);
      var route = await getRoute(idx % dropsCfg.length, center, p); if (my !== token) { return; }
      var end = route[route.length - 1];
      L.marker(ll(end), { icon: L.divIcon({ className: '', html: '<div class="ksm-dot"></div>', iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(rideLayer);
      trail = L.polyline([], { color: '#15a05a', weight: 5, opacity: 0.9, lineCap: 'round', interactive: false }).addTo(rideLayer);
      riderMarker = L.marker(ll(center), { icon: L.divIcon({ className: '', html: arrowSvg(), iconSize: [30, 30], iconAnchor: [15, 15] }), interactive: false, keyboard: false, zIndexOffset: 800 }).addTo(rideLayer);
      for (var w = 0; w < 14 && my === token; w++) { await sleep(60); while (!running() && my === token) { await sleep(200); } }
      setStep(1);
      var ok = await animateRide(route, 7500, my); if (!ok) { return; }
      setStep(2);
      L.marker(ll(end), { icon: L.divIcon({ className: '', html: '<div class="ksm-done">Delivered</div>', iconSize: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: 900 }).addTo(rideLayer);
      for (var q = 0; q < 28 && my === token; q++) { await sleep(60); while (!running() && my === token) { await sleep(200); } }
      idx++;
    }
  }

  /* ---------- start / stop ---------- */
  function init() {
    L = window.L; center = { lat: +CFG.market.lat, lng: +CFG.market.lng };
    buildUI();
    map = L.map(mapEl, { zoomControl: true, attributionControl: true, scrollWheelZoom: false, zoomSnap: 0.25, minZoom: 5, maxZoom: 18, center: ll(center), zoom: 12 });
    sweep = L.DomUtil.create('div', 'ksm-sweep'); var op = map.getPane('overlayPane'); op.insertBefore(sweep, op.firstChild);
    map.on('zoomstart', function () { sweep.style.display = 'none'; }).on('zoomend viewreset', placeSweep);
    attachTiles(0);
    drawMarket(); drawZones(); fit(); startPulse();
    rideLayer = L.layerGroup().addTo(map);
    map.on('click', function (e) { checkPoint({ lat: e.latlng.lat, lng: e.latlng.lng }, '').catch(function () { say('Something went wrong. Please try again.'); }); });
    root.classList.add('ksm-ready'); if (RM) { root.classList.add('ksm-still'); }
    // keep the full circle visible on resize / rotation, and pause when off-screen
    if ('ResizeObserver' in window) { new ResizeObserver(scheduleFit).observe(mapEl); }
    window.addEventListener('resize', scheduleFit); window.addEventListener('orientationchange', scheduleFit);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { inView = es[0].isIntersecting; root.classList.toggle('ksm-off', !inView); }).observe(root);
    }
    window.addEventListener('pagehide', destroy);
    root.__ksm = { map: map, check: checkPoint, config: CFG, fit: fit, center: function () { return center; }, zoneFor: zoneFor };
    setStep(0); rideLoop();
  }
  function destroy() { destroyed = true; token++; try { if (map) { map.remove(); } } catch (e) {} }
  function failToFallback() { root.classList.add('ksm-down'); showMsg('The interactive map could not start, so we are showing our illustrated map.'); }

  function start() {
    if (root.__started) { return; } root.__started = true;
    loadAssets(function () { try { init(); } catch (e) { if (window.console) { console.warn('Service map failed', e); } failToFallback(); } }, function () { msgEl = root.querySelector('.ksm-msg'); failToFallback(); });
  }
  applyText();
  msgEl = root.querySelector('.ksm-msg');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); start(); } }, { rootMargin: '400px 0px' });
    io.observe(root);
  } else { start(); }
})();
