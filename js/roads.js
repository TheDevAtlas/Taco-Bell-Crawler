// Interstate highways drawn from real road geometry (US DOT National Highway
// System, see data/interstates.json) and colored by the average order price at
// Taco Bells near each stretch of road.
//
// File format: { scale: 1000, routes: [{ r: "I95", s: [[x0, y0, dx1, dy1, ...], ...] }] }
// Each segment is delta-encoded integers: coordinate = value / scale (x = lng, y = lat).
class InterstateLayer {
    constructor(map, options = {}) {
        this.map = map;
        this.pane = options.pane || 'overlayPane';
        this.radiusKm = options.radiusKm || 12;
        this.bucketCount = 24;

        this.routes = [];      // [{ id, name, segs: [segment indexes] }]
        this.segs = [];        // [{ route, ll: [[lat, lng], ...], mlat, mlng }]
        this.neighbors = null; // per segment: Int32Array of nearby store indexes
        this.segAvg = null;    // per segment: average order price nearby (NaN = no stores)
        this.routeAvg = [];
        this.routeRank = [];
        this.locations = [];
        this.range = null;
        this.visible = false;
        this.layers = [];
        this.grid = null;
    }

    async load(path) {
        const response = await fetch(path);
        const data = await response.json();
        const scale = data.scale || 1000;

        data.routes.forEach((route, routeIndex) => {
            const entry = { id: route.r, name: InterstateLayer.formatName(route.r), segs: [] };
            this.routes.push(entry);
            for (const flat of route.s) {
                const ll = [];
                let x = flat[0];
                let y = flat[1];
                ll.push([y / scale, x / scale]);
                for (let i = 2; i < flat.length; i += 2) {
                    x += flat[i];
                    y += flat[i + 1];
                    ll.push([y / scale, x / scale]);
                }
                const mid = ll[Math.floor(ll.length / 2)];
                entry.segs.push(this.segs.length);
                this.segs.push({ route: routeIndex, ll, mlat: mid[0], mlng: mid[1] });
            }
        });

        // Alaska's interstates are signed A-1, A-2, A-3 (the federal data lists them as I1-I3)
        this.routes.forEach(route => {
            const first = this.segs[route.segs[0]];
            if (first && /^I[1-3]$/.test(route.id) && first.mlat > 50 && first.mlng < -130) {
                route.name = `Interstate A-${route.id.slice(1)}`;
            }
        });

        this.buildSegmentGrid();
        this.createLayers();
    }

    static formatName(id) {
        // "I95" -> "Interstate 95", "IH1" -> "Interstate H-1" (Hawaii)
        const lettered = /^I([A-Z])(\d+)$/.exec(id);
        if (lettered) return `Interstate ${lettered[1]}-${lettered[2]}`;
        const match = /^I(\d+)(.*)$/.exec(id);
        return match ? `Interstate ${match[1]}${match[2]}` : id;
    }

    cellKey(lat, lng) {
        return Math.floor(lat * 4) * 100000 + Math.floor((lng + 200) * 4);
    }

    buildSegmentGrid() {
        this.grid = new Map();
        this.segs.forEach((seg, i) => {
            const key = this.cellKey(seg.mlat, seg.mlng);
            if (!this.grid.has(key)) this.grid.set(key, []);
            this.grid.get(key).push(i);
        });
    }

    createLayers() {
        // One multi-polyline per color bucket: far cheaper than one layer per segment.
        // Index bucketCount = plain amber (no price data), bucketCount + 1 = no stores nearby.
        for (let i = 0; i < this.bucketCount + 2; i++) {
            const layer = L.polyline([], {
                pane: this.pane,
                color: '#FFA500',
                weight: 3,
                opacity: 0.95,
                lineCap: 'round',
                lineJoin: 'round',
                smoothFactor: 1.2,
                bubblingMouseEvents: false
            });
            layer.on('click', e => this.showPopup(e.latlng));
            this.layers.push(layer);
        }
        this.layers[this.bucketCount + 1].setStyle({ color: '#6b7280', opacity: 0.7 });
        this.recolor();
    }

    // Link each road stretch to the stores within radiusKm (done once, lazily).
    linkStores(locations) {
        if (this.neighbors && this.locations === locations) return;
        this.locations = locations;

        const storeGrid = new Map();
        locations.forEach((loc, i) => {
            const key = this.cellKey(loc.lat, loc.lng);
            if (!storeGrid.has(key)) storeGrid.set(key, []);
            storeGrid.get(key).push(i);
        });

        const r2 = this.radiusKm * this.radiusKm;
        this.neighbors = this.segs.map(seg => {
            const cosLat = Math.cos(seg.mlat * Math.PI / 180);
            const found = [];
            const baseLat = Math.floor(seg.mlat * 4);
            const baseLng = Math.floor((seg.mlng + 200) * 4);
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const cell = storeGrid.get((baseLat + dy) * 100000 + baseLng + dx);
                    if (!cell) continue;
                    for (const idx of cell) {
                        const loc = locations[idx];
                        const ky = (loc.lat - seg.mlat) * 110.57;
                        const kx = (loc.lng - seg.mlng) * 111.32 * cosLat;
                        if (kx * kx + ky * ky <= r2) found.push(idx);
                    }
                }
            }
            return Int32Array.from(found);
        });
    }

    // priceOf(storeId) -> order price or null. range = { lo, hi } or null (no order).
    update(priceOf, range) {
        this.range = range;
        if (!range || !this.neighbors) {
            this.segAvg = null;
            this.routeAvg = [];
            this.routeRank = [];
            this.recolor();
            return;
        }

        const storePrice = this.locations.map(loc => {
            const p = priceOf(loc.storeId);
            return p === null || p === undefined ? NaN : p;
        });

        this.segAvg = new Float32Array(this.segs.length);
        for (let i = 0; i < this.segs.length; i++) {
            let sum = 0;
            let n = 0;
            for (const idx of this.neighbors[i]) {
                const p = storePrice[idx];
                if (p === p) { sum += p; n++; }
            }
            this.segAvg[i] = n ? sum / n : NaN;
        }

        // Route-wide averages and a ranking, so roads can be compared with each other
        this.routeAvg = this.routes.map(route => {
            let sum = 0;
            let n = 0;
            for (const i of route.segs) {
                const v = this.segAvg[i];
                if (v === v) { sum += v; n++; }
            }
            return n ? sum / n : NaN;
        });
        const ranked = this.routeAvg
            .map((avg, i) => ({ avg, i }))
            .filter(r => r.avg === r.avg && this.routes[r.i].segs.length >= 8)
            .sort((a, b) => b.avg - a.avg);
        this.routeRank = [];
        ranked.forEach((r, rank) => { this.routeRank[r.i] = { rank: rank + 1, of: ranked.length }; });

        this.recolor();
    }

    recolor() {
        const nb = this.bucketCount;
        const buckets = Array.from({ length: nb + 2 }, () => []);

        for (let i = 0; i < this.segs.length; i++) {
            let bucket;
            if (!this.segAvg) {
                bucket = nb;
            } else if (this.segAvg[i] !== this.segAvg[i]) {
                bucket = nb + 1;
            } else {
                bucket = Math.min(nb - 1, Math.floor(ColorScale.normalize(this.segAvg[i], this.range) * nb));
            }
            buckets[bucket].push(this.segs[i].ll);
        }

        buckets.forEach((lines, b) => {
            const layer = this.layers[b];
            if (b < nb) layer.setStyle({ color: ColorScale.color((b + 0.5) / nb) });
            layer.setLatLngs(lines);
        });
    }

    show() {
        this.visible = true;
        this.layers.forEach(layer => this.map.addLayer(layer));
    }

    hide() {
        this.visible = false;
        this.map.closePopup();
        this.layers.forEach(layer => this.map.removeLayer(layer));
    }

    // Find the road stretch closest to a clicked point
    nearestSegment(latlng) {
        const cosLat = Math.cos(latlng.lat * Math.PI / 180);
        const baseLat = Math.floor(latlng.lat * 4);
        const baseLng = Math.floor((latlng.lng + 200) * 4);
        let best = -1;
        let bestDist = Infinity;

        for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
                const cell = this.grid.get((baseLat + dy) * 100000 + baseLng + dx);
                if (!cell) continue;
                for (const i of cell) {
                    const ll = this.segs[i].ll;
                    for (let k = 1; k < ll.length; k++) {
                        const d = InterstateLayer.distToSegment(latlng, ll[k - 1], ll[k], cosLat);
                        if (d < bestDist) { bestDist = d; best = i; }
                    }
                }
            }
        }
        return best;
    }

    static distToSegment(p, a, b, cosLat) {
        const ax = a[1] * cosLat, ay = a[0];
        const bx = b[1] * cosLat, by = b[0];
        const px = p.lng * cosLat, py = p.lat;
        const dx = bx - ax, dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
        const cx = ax + t * dx, cy = ay + t * dy;
        return (px - cx) * (px - cx) + (py - cy) * (py - cy);
    }

    showPopup(latlng) {
        const i = this.nearestSegment(latlng);
        if (i < 0) return;

        const seg = this.segs[i];
        const route = this.routes[seg.route];
        let html = `<div class="popup-title">${route.name}</div>`;

        if (this.segAvg) {
            const here = this.segAvg[i];
            const nearby = this.neighbors[i].length;
            const routeAvg = this.routeAvg[seg.route];
            if (here === here) {
                html += `<div class="popup-price">Near here: $${here.toFixed(2)}</div>`;
                html += `<div class="popup-id">avg of ${nearby} store${nearby === 1 ? '' : 's'} within ${this.radiusKm} km</div>`;
            } else {
                html += `<div class="popup-id">No Taco Bells within ${this.radiusKm} km of this stretch</div>`;
            }
            if (routeAvg === routeAvg) {
                html += `<div class="popup-price">Whole route: $${routeAvg.toFixed(2)}</div>`;
                const rank = this.routeRank[seg.route];
                if (rank) html += `<div class="popup-id">#${rank.rank} most expensive of ${rank.of} interstates</div>`;
            }
        } else {
            html += `<div class="popup-id">Add items to your order to see prices along this road</div>`;
        }

        L.popup({ maxWidth: 260, autoPan: false }).setLatLng(latlng).setContent(html).openOn(this.map);
    }
}
