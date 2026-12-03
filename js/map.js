class TacoBellMap {
    constructor() {
        this.map = null;
        this.markerLayer = null;
        this.collegeLayer = null;
        this.civicsLayer = null;
        this.roads = null;
        this.locations = [];
        this.colleges = [];
        this.stateData = {};      // state poverty by state FIPS (data/civics.csv)
        this.countyData = {};     // county poverty by county FIPS (data/county-poverty.csv)
        this.povertyRange = null;
        this.priceRange = null;
        this.legendEl = null;
        this.roadUpdateTimer = null;
        this.loaders = {};
        this.panelOpen = true;
        this.priceColorEnabled = true;
        this.collegesVisible = false;
        this.civicsVisible = false;
        this.roadsVisible = false;
    }

    async initialize() {
        this.initializeMap();
        await this.loadAndDisplayLocations();
        this.initializePanelToggle();
        this.initializePriceColorToggle();
        this.initializeCollegeToggle();
        this.initializeCivicsToggle();
        this.initializeRoadsToggle();
        this.initializeMenuManager();
    }

    // ---------------------------------------------------------------- helpers

    escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, ch => (
            { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
        ));
    }

    // Run an async loader only once, even if it is requested repeatedly
    once(key, loader) {
        if (!this.loaders[key]) this.loaders[key] = loader();
        return this.loaders[key];
    }

    showLoading(message) {
        const el = document.getElementById('loading');
        if (!el) return () => {};
        const previous = el.textContent;
        el.textContent = message;
        el.style.display = 'block';
        return () => {
            el.style.display = 'none';
            el.textContent = previous;
        };
    }

    // ------------------------------------------------------------------ panel

    initializePanelToggle() {
        const toggleBtn = document.getElementById('panelToggle');
        const panel = document.getElementById('leftPanel');

        // Start collapsed on mobile so the map is visible first
        if (window.innerWidth <= 560) {
            this.panelOpen = false;
            panel.classList.add('collapsed');
            toggleBtn.classList.remove('panel-open');
            document.body.classList.remove('panel-visible');
        } else {
            document.body.classList.add('panel-visible');
        }

        toggleBtn.addEventListener('click', () => {
            this.panelOpen = !this.panelOpen;
            panel.classList.toggle('collapsed');
            toggleBtn.classList.toggle('panel-open');
            document.body.classList.toggle('panel-visible');
        });
    }

    initializePriceColorToggle() {
        const toggle = document.getElementById('priceColorToggle');
        toggle.addEventListener('change', (e) => {
            this.priceColorEnabled = e.target.checked;
            this.updateMarkerColors();
        });
    }

    initializeCollegeToggle() {
        const toggle = document.getElementById('collegeToggle');
        toggle.addEventListener('change', async (e) => {
            this.collegesVisible = e.target.checked;
            await this.toggleCollegeMarkers();
        });
    }

    initializeCivicsToggle() {
        const toggle = document.getElementById('civicsToggle');
        toggle.addEventListener('change', async (e) => {
            this.civicsVisible = e.target.checked;
            await this.toggleCivicsOverlay();
        });
    }

    initializeRoadsToggle() {
        const toggle = document.getElementById('roadsToggle');
        toggle.addEventListener('change', async (e) => {
            this.roadsVisible = e.target.checked;
            await this.toggleRoadsOverlay();
        });
    }

    async toggleCollegeMarkers() {
        if (this.collegesVisible) {
            await this.ensureColleges();
            // The user may have switched it off again while it was loading
            if (this.collegesVisible && this.collegeLayer) this.map.addLayer(this.collegeLayer);
        } else if (this.collegeLayer) {
            this.map.removeLayer(this.collegeLayer);
        }
        this.updateLegend();
    }

    async toggleCivicsOverlay() {
        if (this.civicsVisible) {
            await this.ensureCivics();
            if (this.civicsVisible && this.civicsLayer) this.map.addLayer(this.civicsLayer);
        } else if (this.civicsLayer) {
            this.map.removeLayer(this.civicsLayer);
        }
        this.updateLegend();
    }

    async toggleRoadsOverlay() {
        if (this.roadsVisible) {
            await this.ensureRoads();
            if (this.roadsVisible && this.roads) {
                this.updateRoadColors();
                this.roads.show();
            }
        } else if (this.roads) {
            this.roads.hide();
        }
        this.updateLegend();
    }

    async initializeMenuManager() {
        menuManager = new MenuManager();
        await menuManager.initialize();

        // Listen for order updates to refresh marker colors and popups
        const originalUpdateUI = menuManager.updateUI.bind(menuManager);
        menuManager.updateUI = () => {
            originalUpdateUI();
            this.updateMarkerColors();
            this.updateOpenPopups();
        };
    }

    updateOpenPopups() {
        if (!this.markerLayer) return;

        // Update any open popups with new price information
        this.markerLayer.eachLayer(marker => {
            if (marker.isPopupOpen()) {
                const popup = marker.getPopup();
                popup.setContent(this.createPopupContent(marker.locationData));
            }
        });
    }

    // -------------------------------------------------------------------- map

    initializeMap() {
        this.map = L.map('map', MAP_CONFIG.mapOptions)
            .setView([MAP_CONFIG.initialView.lat, MAP_CONFIG.initialView.lng], MAP_CONFIG.initialView.zoom);

        // Custom panes for layer ordering (lower z-index = rendered below)
        this.map.createPane('statesPane');
        this.map.getPane('statesPane').style.zIndex = 200;   // county fills
        this.map.createPane('stateBordersPane');
        this.map.getPane('stateBordersPane').style.zIndex = 210; // state outlines
        this.map.getPane('stateBordersPane').style.pointerEvents = 'none';
        this.map.createPane('roadsPane');
        this.map.getPane('roadsPane').style.zIndex = 350;    // above civics, below markers

        // Zoom control (top right) with a reset-view button
        L.control.zoom({ position: 'topright' }).addTo(this.map);
        this.addResetViewControl();
        this.addLegendControl();

        try {
            L.maplibreGL({
                style: MAP_CONFIG.basemap.style,
                attribution: MAP_CONFIG.basemap.attribution
            }).addTo(this.map);
        } catch (err) {
            // Markers still work on the plain dark background if WebGL is unavailable
            console.error('Basemap failed to load:', err);
        }
    }

    addResetViewControl() {
        // Wait for zoom control to be added, then append reset button to it
        setTimeout(() => {
            const zoomControl = document.querySelector('.leaflet-control-zoom.leaflet-bar.leaflet-control');
            if (zoomControl) {
                const button = L.DomUtil.create('a', 'leaflet-control-reset-view', zoomControl);
                button.innerHTML = '⟲';
                button.href = '#';
                button.title = 'Reset View';
                button.setAttribute('role', 'button');
                button.setAttribute('aria-label', 'Reset map view');

                L.DomEvent.on(button, 'click', (e) => {
                    L.DomEvent.preventDefault(e);
                    L.DomEvent.stopPropagation(e);
                    this.resetView();
                });
            }
        }, 0);
    }

    resetView() {
        if (this.locations.length > 0) {
            const bounds = L.latLngBounds(this.locations.map(loc => [loc.lat, loc.lng]));
            this.map.fitBounds(bounds, { padding: [50, 50], animate: true });
        }
    }

    // ----------------------------------------------------------------- legend

    addLegendControl() {
        const legend = L.control({ position: 'bottomright' });
        legend.onAdd = () => {
            this.legendEl = L.DomUtil.create('div', 'map-legend');
            L.DomEvent.disableClickPropagation(this.legendEl);
            this.updateLegend();
            return this.legendEl;
        };
        legend.addTo(this.map);
    }

    updateLegend() {
        if (!this.legendEl) return;

        const bar = `<div class="legend-bar" style="background:${ColorScale.cssGradient()}"></div>`;
        const sections = [];

        if (this.priceColorEnabled && this.priceRange) {
            const where = this.roadsVisible ? 'Order price (stores &amp; interstates)' : 'Order price';
            sections.push(`
                <div class="legend-section">
                    <div class="legend-title">${where}</div>
                    ${bar}
                    <div class="legend-labels"><span>≤ $${this.priceRange.lo.toFixed(2)}</span><span>≥ $${this.priceRange.hi.toFixed(2)}</span></div>
                </div>`);
        }

        if (this.civicsVisible && this.povertyRange) {
            sections.push(`
                <div class="legend-section">
                    <div class="legend-title">Poverty rate (by county)</div>
                    <div class="legend-bar" style="background:${ColorScale.cssGradient(MAP_CONFIG.povertyScale)}"></div>
                    <div class="legend-labels"><span>≤ ${this.povertyRange.lo.toFixed(0)}%</span><span>≥ ${this.povertyRange.hi.toFixed(0)}%</span></div>
                </div>`);
        }

        if (this.collegesVisible) {
            sections.push(`
                <div class="legend-section legend-row">
                    <span class="legend-dot"></span>College <span class="legend-note">(size = enrollment)</span>
                </div>`);
        }

        this.legendEl.innerHTML = sections.join('');
        this.legendEl.style.display = sections.length ? 'block' : 'none';
    }

    // ----------------------------------------------------------------- stores

    createPopupContent(location) {
        // Get the price for this specific location
        const price = menuManager?.getLocationPriceForColoring(location.storeId);
        const estimated = menuManager?.getLocationEstimatedCount(location.storeId) || 0;
        let priceHTML = '';
        if (price !== null && price !== undefined) {
            priceHTML = `<div class="popup-price">Your Order: $${price.toFixed(2)}</div>`;
            if (estimated > 0) {
                priceHTML += `<div class="popup-id">Includes ${estimated} item${estimated === 1 ? '' : 's'} not sold here, estimated from local prices</div>`;
            }
        }

        return `
            <div class="popup-title">${this.escapeHtml(location.location)}</div>
            <div class="popup-id">Store ID: ${this.escapeHtml(location.storeId)}</div>
            ${priceHTML}
            <div class="popup-links">
                <a href="${this.escapeHtml(location.page)}" target="_blank" rel="noopener">Store Page</a>
                <a href="${this.escapeHtml(location.mapUrl)}" target="_blank" rel="noopener">Directions</a>
            </div>
        `;
    }

    createMarker(location) {
        const marker = L.circleMarker([location.lat, location.lng], MAP_CONFIG.markerStyle)
            .bindPopup(() => this.createPopupContent(location), {
                maxWidth: 300,
                autoPan: false
            });

        // Store location reference for later updates
        marker.locationData = location;
        return marker;
    }

    updateMarkerColors() {
        if (!this.markerLayer) return;

        const layers = this.markerLayer.getLayers();
        const prices = this.priceColorEnabled
            ? layers.map(marker => menuManager.getLocationPriceForColoring(marker.locationData.storeId))
            : [];
        const range = ColorScale.range(prices.filter(p => p !== null));
        this.priceRange = range;

        layers.forEach((marker, i) => {
            const price = range ? prices[i] : null;
            marker.setStyle(price === null || price === undefined
                ? MAP_CONFIG.markerStyle
                : { ...MAP_CONFIG.markerStyle, fillColor: ColorScale.color(ColorScale.normalize(price, range)) });
        });

        this.scheduleRoadUpdate();
        this.updateLegend();
    }

    async loadAndDisplayLocations() {
        this.locations = await CSVParser.loadLocations(MAP_CONFIG.dataPath);

        document.getElementById('loading').style.display = 'none';

        if (this.locations.length === 0) return;

        const markers = this.locations.map(loc => this.createMarker(loc));
        this.markerLayer = L.layerGroup(markers).addTo(this.map);

        const bounds = L.latLngBounds(this.locations.map(loc => [loc.lat, loc.lng]));
        this.map.fitBounds(bounds, { padding: [50, 50] });
    }

    // --------------------------------------------------------------- colleges

    createCollegeMarker(college) {
        // Bigger schools get bigger dots (about 3.5px up to 9px)
        const radius = Math.max(3.5, Math.min(9, 2.5 + Math.sqrt(college.students) / 35));
        const marker = L.circleMarker([college.lat, college.lng], { ...MAP_CONFIG.collegeMarkerStyle, radius })
            .bindPopup(() => this.createCollegePopupContent(college), {
                maxWidth: 300,
                autoPan: false
            });
        return marker;
    }

    createCollegePopupContent(college) {
        const kind = [college.level, college.control].filter(Boolean).join(' · ');
        const students = college.students > 0
            ? `<div class="popup-price">Students: ${college.students.toLocaleString()}</div>`
            : '';
        return `
            <div class="popup-title">${this.escapeHtml(college.name)}</div>
            <div class="popup-id">${this.escapeHtml(college.city)}, ${this.escapeHtml(college.state)}</div>
            ${kind ? `<div class="popup-id">${this.escapeHtml(kind)}</div>` : ''}
            ${students}
        `;
    }

    ensureColleges() {
        return this.once('colleges', async () => {
            const done = this.showLoading('Loading colleges...');
            try {
                this.colleges = await CSVParser.loadColleges(MAP_CONFIG.collegePath);
                // Largest first so small schools are drawn on top and stay clickable
                const sorted = [...this.colleges].sort((a, b) => b.students - a.students);
                this.collegeLayer = L.layerGroup(sorted.map(college => this.createCollegeMarker(college)));
            } finally {
                done();
            }
        });
    }

    // ----------------------------------------------------------------- civics

    // County poverty choropleth with state outlines on top
    ensureCivics() {
        return this.once('civics', async () => {
            const done = this.showLoading('Loading county data...');
            try {
                const [stateData, countyData, statesTopo, countiesTopo] = await Promise.all([
                    CSVParser.loadCivics(MAP_CONFIG.civicsPath),
                    CSVParser.loadCountyPoverty(MAP_CONFIG.countyPovertyPath),
                    fetch(MAP_CONFIG.statesTopoPath).then(r => r.json()),
                    fetch(MAP_CONFIG.countiesTopoPath).then(r => r.json())
                ]);
                this.stateData = stateData;
                this.countyData = countyData;
                this.povertyRange = ColorScale.range(Object.values(countyData).map(c => c.povertyRate), 0.03, 0.97);

                const counties = topojson.feature(countiesTopo, countiesTopo.objects.counties);
                const countyLayer = L.geoJSON(counties, {
                    pane: 'statesPane',
                    style: feature => this.getCountyStyle(feature),
                    onEachFeature: (feature, layer) => this.onEachCounty(feature, layer)
                });

                // Shared state borders, drawn once (no doubled lines between neighbors)
                const stateBorders = L.geoJSON(topojson.mesh(statesTopo, statesTopo.objects.states), {
                    pane: 'stateBordersPane',
                    interactive: false,
                    style: { color: '#ffffff', weight: 1.5, opacity: 0.8, fill: false, lineJoin: 'round' }
                });

                this.civicsLayer = L.layerGroup([countyLayer, stateBorders]);
                this.countyLayer = countyLayer;
            } finally {
                done();
            }
        });
    }

    getCountyStyle(feature) {
        const county = this.countyData[feature.id];
        if (!county) {
            return { fillColor: '#6b7280', fillOpacity: 0.12, color: '#ffffff', weight: 0.4, opacity: 0.12 };
        }
        const t = ColorScale.normalize(county.povertyRate, this.povertyRange);
        return {
            fillColor: ColorScale.color(t, MAP_CONFIG.povertyScale),
            fillOpacity: 0.5,
            color: '#ffffff',
            weight: 0.4,
            opacity: 0.12
        };
    }

    onEachCounty(feature, layer) {
        const county = this.countyData[feature.id];
        const name = county ? county.name : (feature.properties?.name || 'Unknown county');

        layer.bindPopup(() => {
            if (!county) {
                return `<div class="popup-title">${this.escapeHtml(name)}</div><div class="popup-id">No poverty data for this county</div>`;
            }
            const stateFips = String(feature.id).slice(0, 2);
            const state = this.stateData[stateFips];
            return `
                <div class="popup-title">${this.escapeHtml(county.name)}, ${this.escapeHtml(county.state)}</div>
                <div class="popup-price">Poverty Rate: ${county.povertyRate.toFixed(1)}%</div>
                ${state ? `<div class="popup-id">${this.escapeHtml(state.name)} overall: ${state.povertyRate}%</div>` : ''}
            `;
        }, { maxWidth: 300, autoPan: false });

        layer.on({
            mouseover: (e) => e.target.setStyle({ weight: 1.6, opacity: 0.9, fillOpacity: 0.65 }),
            mouseout: (e) => this.countyLayer.resetStyle(e.target)
        });
    }

    // ------------------------------------------------------------------ roads

    ensureRoads() {
        return this.once('roads', async () => {
            const done = this.showLoading('Loading interstates...');
            try {
                this.roads = new InterstateLayer(this.map, {
                    pane: 'roadsPane',
                    radiusKm: MAP_CONFIG.roadStoreRadiusKm
                });
                await this.roads.load(MAP_CONFIG.interstatesPath);
                this.roads.linkStores(this.locations);
            } finally {
                done();
            }
        });
    }

    // Recolor interstates for the current order (debounced; skipped while hidden)
    scheduleRoadUpdate() {
        if (!this.roads || !this.roadsVisible) return;
        clearTimeout(this.roadUpdateTimer);
        this.roadUpdateTimer = setTimeout(() => this.updateRoadColors(), 120);
    }

    updateRoadColors() {
        if (!this.roads) return;
        const range = this.priceColorEnabled ? this.priceRange : null;
        this.roads.update(storeId => menuManager?.getLocationPriceForColoring(storeId), range);
    }
}

let tacoBellMapInstance;

// Initialize map when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    tacoBellMapInstance = new TacoBellMap();
    tacoBellMapInstance.initialize();
});
