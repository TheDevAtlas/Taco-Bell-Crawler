// Shared green (cheap / low) -> red (expensive / high) scale.
// Used by store markers, county poverty fills and interstate coloring so the
// same color always means the same thing across the whole map.
const ColorScale = {
    rgb(t, stops = MAP_CONFIG.colorScale) {
        const x = Math.max(0, Math.min(1, t));
        for (let i = 1; i < stops.length; i++) {
            if (x <= stops[i][0]) {
                const [t0, c0] = stops[i - 1];
                const [t1, c1] = stops[i];
                const f = (x - t0) / (t1 - t0 || 1);
                return [
                    Math.round(c0[0] + (c1[0] - c0[0]) * f),
                    Math.round(c0[1] + (c1[1] - c0[1]) * f),
                    Math.round(c0[2] + (c1[2] - c0[2]) * f)
                ];
            }
        }
        return stops[stops.length - 1][1].slice();
    },

    color(t, stops) {
        const [r, g, b] = this.rgb(t, stops);
        return `rgb(${r}, ${g}, ${b})`;
    },

    cssGradient(stops = MAP_CONFIG.colorScale) {
        const parts = stops.map(([t, [r, g, b]]) => `rgb(${r},${g},${b}) ${Math.round(t * 100)}%`);
        return `linear-gradient(90deg, ${parts.join(', ')})`;
    },

    // Robust range: ignores the most extreme values so a single outlier store
    // (e.g. a $26 order next to a $13 median) can't wash out the whole map.
    range(values, lowPct = 0.02, highPct = 0.98) {
        const sorted = values.filter(v => Number.isFinite(v)).sort((a, b) => a - b);
        if (sorted.length === 0) return null;
        const at = p => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))];
        let lo = at(lowPct);
        let hi = at(highPct);
        if (hi - lo < 0.01) {
            lo = sorted[0];
            hi = sorted[sorted.length - 1];
        }
        return { lo, hi };
    },

    normalize(value, range) {
        if (!range || range.hi === range.lo) return 0.5;
        return Math.max(0, Math.min(1, (value - range.lo) / (range.hi - range.lo)));
    }
};
