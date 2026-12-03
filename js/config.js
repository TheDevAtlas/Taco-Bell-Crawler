const MAP_CONFIG = {
    initialView: {
        lat: 39.8283,
        lng: -98.5795,
        zoom: 4
    },
    mapOptions: {
        preferCanvas: true,
        renderer: L.canvas({ tolerance: 5 }),
        zoomControl: false,
        minZoom: 2,
        maxZoom: 18,
        zoomSnap: 0.5,
        wheelPxPerZoomLevel: 120
    },
    // Basemap: OpenFreeMap vector tiles (free, no API key, no usage limits)
    // rendered with a local dark style (data/map-style-dark.json).
    basemap: {
        style: 'data/map-style-dark.json',
        attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    },    markerStyle: {
        radius: 6,
        fillColor: "#1176d5",
        color: "#ffffff",
        weight: 2,
        opacity: 1,
        fillOpacity: 1,
        bubblingMouseEvents: true
    },    collegeMarkerStyle: {
        radius: 8,
        fillColor: "#1E90FF",
        color: "#ffffff",
        weight: 2,
        opacity: 1,
        fillOpacity: 0.7,
        bubblingMouseEvents: true
    },
    civicsMarkerStyle: {
        radius: 7,
        fillColor: "#FFD700",
        color: "#ffffff",
        weight: 2,
        opacity: 1,
        fillOpacity: 0.8,
        bubblingMouseEvents: true
    },    dataPath: 'data/locations.csv',
    collegePath: 'data/colleges.csv',
    civicsPath: 'data/civics.csv',
    statesGeoJsonPath: 'data/us-states.json'
};
