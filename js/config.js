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
    },
    // Colleges are purple so they stand apart from the blue/green/red store markers.
    // Radius is set per college from enrollment (see TacoBellMap.createCollegeMarker).
    collegeMarkerStyle: {
        radius: 5,
        fillColor: "#a855f7",
        color: "#ffffff",
        weight: 1.5,
        opacity: 1,
        fillOpacity: 0.9,
        bubblingMouseEvents: true
    },
    // Shared green -> red scale used by store markers, county fills and interstates
    colorScale: [
        [0.00, [46, 204, 113]],
        [0.35, [241, 217, 74]],
        [0.70, [244, 140, 54]],
        [1.00, [226, 45, 56]]
    ],
    // Poverty uses its own single-hue ramp (slate -> red) so county fills never
    // get confused with the green -> red price colors on the store markers
    povertyScale: [
        [0.00, [58, 66, 84]],
        [0.50, [160, 72, 78]],
        [1.00, [235, 58, 58]]
    ],
    dataPath: 'data/locations.csv',
    collegePath: 'data/colleges.csv',
    civicsPath: 'data/civics.csv',
    countyPovertyPath: 'data/county-poverty.csv',
    statesTopoPath: 'data/us-states-10m.topo.json',
    countiesTopoPath: 'data/us-counties-10m.topo.json',
    interstatesPath: 'data/interstates.json',
    roadStoreRadiusKm: 12   // stores within this distance of a road stretch set its price color
};
