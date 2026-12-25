// Map look: loosely after old USGS topo sheets. Contour brown, woodland green, brick-red highways.
const B = ['UBW Bold'], M = ['UBW Semibold'], z = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s], is = (k, ...v) => ['in', ['get', k], ['literal', v]];
const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export function style(contours) {
  const src = 'map', road = (id, f, color, w, o = {}) => ({ id, type: 'line', source: src, 'source-layer': 'roads', filter: ['all', ...f], layout: { 'line-cap': o.cap || 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': w, ...(o.dash ? { 'line-dasharray': o.dash } : {}), ...(o.op ? { 'line-opacity': o.op } : {}) }, ...(o.min ? { minzoom: o.min } : {}) });
  const surf = ['!', ['has', 't']], main = ['!', ['has', 'l']], poly = ['==', ['geometry-type'], 'Polygon'];
  const W = { mw: z(5, 0.8, 9, 2.2, 13, 6, 16, 18, 19, 60), pr: z(8, 0.5, 11, 1.8, 14, 7, 16, 16, 19, 58), se: z(9, 0.4, 12, 1.8, 14, 5.5, 16, 14, 19, 52), mi: z(12, 0.6, 14, 3, 16, 10, 19, 44), lk: z(10, 0.6, 13, 2.6, 16, 9, 19, 34) };
  const plus = (e, n) => ['interpolate', ['exponential', 1.5], ['zoom'], ...e.slice(3).map((v, i) => (i % 2 ? v + (v > 1.5 ? n : n * 0.4) : v))];
  const HW = is('k', 'motorway', 'trunk'), PR = is('k', 'primary'), SE = is('k', 'secondary', 'tertiary'), MI = is('k', 'residential', 'unclassified', 'living_street');
  const label = (id, layer, f, size, color, o = {}) => ({ id, type: 'symbol', source: src, 'source-layer': layer, filter: f, ...(o.min ? { minzoom: o.min } : {}), ...(o.max ? { maxzoom: o.max } : {}), layout: { 'text-field': o.field || ['get', 'n'], 'text-font': o.font || M, 'text-size': size, 'text-max-width': o.mw || 8, 'symbol-placement': o.line ? 'line' : 'point', 'text-padding': o.pad ?? 4, ...(o.layout || {}) }, paint: { 'text-color': color, 'text-halo-color': o.halo || '#fffdf6', 'text-halo-width': o.hw ?? 1.6, ...(o.paint || {}) } });
  const abbr = ['get', 'n'];
  return {
    version: 8, sources: {
      map: { type: 'vector', url: `pmtiles://${new URL('../data/map.pmtiles', import.meta.url)}`, attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>, <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps Foundation</a>' },
      dem: { type: 'raster-dem', tiles: [DEM], encoding: 'terrarium', tileSize: 256, maxzoom: 14, attribution: 'Elevation: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a>, USGS' },
      dem3d: { type: 'raster-dem', tiles: [DEM], encoding: 'terrarium', tileSize: 256, maxzoom: 14 },
      ...(contours ? { contours: { type: 'vector', tiles: [contours], maxzoom: 15 } } : {}),
    },
    sky: { 'sky-color': '#a9cbd6', 'horizon-color': '#f5f1e4', 'fog-color': '#f5f1e4', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.7 },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#f5f1e4' } },
      { id: 'wood', type: 'fill', source: src, 'source-layer': 'land', filter: ['all', poly, is('k', 'wood')], paint: { 'fill-color': '#d3e0bb', 'fill-opacity': 0.85 } },
      { id: 'land2', type: 'fill', source: src, 'source-layer': 'land', filter: ['all', poly, ['!', is('k', 'wood')]], paint: { 'fill-color': ['match', ['get', 'k'], 'glacier', '#eef5f6', ['beach', 'sand'], '#f0e2b6', 'wetland', '#d3e2d2', '#dfe6c6'] } },
      { id: 'lu', type: 'fill', source: src, 'source-layer': 'landuse', filter: poly, paint: { 'fill-color': ['match', ['get', 'k'], ['park', 'pitch'], '#c5daa0', 'golf', '#b9d596', 'forest', '#cbdcb0', 'cem', '#d5dfc2', 'school', '#efe3c4', 'hosp', '#f3dcd3', 'air', '#e4e1d8', 'mil', '#e6e0cc', 'retail', '#f1e8d6', '#efe9d8'], 'fill-opacity': ['match', ['get', 'k'], ['forest', 'mil'], 0.5, 0.9] } },
      { id: 'hill', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 7, 0.3, 12, 0.42, 16, 0.3], 'hillshade-shadow-color': '#5f5638', 'hillshade-highlight-color': '#fffef5', 'hillshade-accent-color': '#8a7c50' } },
      { id: 'water', type: 'fill', source: src, 'source-layer': 'water', filter: poly, paint: { 'fill-color': '#a8d0d8' } },
      { id: 'stream', type: 'line', source: src, 'source-layer': 'water', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#8abfcb', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 15, ['match', ['get', 'k'], 'river', 4, 1.6]] } },
      ...(contours ? [{ id: 'contour', type: 'line', source: 'contours', 'source-layer': 'contours', paint: { 'line-color': '#a9713f', 'line-opacity': ['match', ['get', 'level'], 1, 0.8, 0.5], 'line-width': ['match', ['get', 'level'], 1, 1.5, 0.8] } }] : []),
      road('ferry', [is('k', 'ferry')], '#4f8fa3', z(8, 1, 14, 2), { dash: [3, 3], cap: 'butt' }),
      road('track', [is('k', 'track', 'cycleway', 'path', 'pedestrian')], '#a98f5e', z(13, 0.7, 16, 1.6), { dash: [2, 2], cap: 'butt', min: 13 }),
      road('svc', [is('k', 'service')], '#fffdf6', z(13, 0.8, 16, 5), { min: 13.5 }),
      road('tun', [['has', 't'], ['any', HW, PR, SE]], '#cdbfa3', W.se, { dash: [2, 1.4], cap: 'butt' }),
      road('mi0', [surf, MI], '#c3bba2', plus(W.mi, 1.6), { min: 12.5 }), road('se0', [surf, SE], '#b8ae90', plus(W.se, 1.6), { min: 11 }), road('lk0', [surf, ['has', 'l']], ['match', ['get', 'l'], 2, '#a8573d', '#b8ae90'], plus(W.lk, 1.6), { min: 11 }), road('pr0', [surf, main, PR], '#b0805a', plus(W.pr, 1.8)), road('hw0', [surf, main, HW], '#93331f', plus(W.mw, 2)),
      road('mi', [surf, MI], '#fffefa', W.mi), road('se', [surf, main, SE], '#fffefa', W.se), road('lk', [surf, ['has', 'l']], ['match', ['get', 'l'], 2, '#e6a58e', '#fffefa'], W.lk), road('pr', [surf, main, PR], '#f6dfb6', W.pr), road('hw', [surf, main, HW], '#d9674a', W.mw),
      { id: 'reach', type: 'line', source: 'reach', paint: { 'line-color': '#93331f', 'line-width': 2, 'line-dasharray': [4, 3], 'line-opacity': 0.6 } },
      ...(contours ? [{ id: 'contourl', type: 'symbol', source: 'contours', 'source-layer': 'contours', filter: ['==', ['get', 'level'], 1], minzoom: 11.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 260, 'text-max-angle': 40, 'text-field': ['concat', ['number-format', ['get', 'ele'], {}], ' ft'], 'text-font': M, 'text-size': 12, 'text-padding': 3 }, paint: { 'text-color': '#7d4c22', 'text-halo-color': '#f5f1e4', 'text-halo-width': 1.4 } }] : []),
      label('streamn', 'water', ['==', ['geometry-type'], 'LineString'], 12, '#2d6e80', { line: true, min: 12, hw: 1.2 }),
      label('watern', 'water', poly, ['interpolate', ['linear'], ['zoom'], 8, 12, 13, 15], '#2d6e80', { hw: 1, halo: '#c9e3e8' }),
      label('roadn2', 'roads', ['all', ['has', 'n'], MI], 12.5, '#4b5148', { line: true, min: 14.2, field: abbr }),
      label('roadn', 'roads', ['all', ['has', 'n'], main, ['any', PR, SE]], ['interpolate', ['linear'], ['zoom'], 12, 11.5, 16, 14.5], '#3c4239', { line: true, min: 12, field: abbr }),
      { id: 'shield', type: 'symbol', source: src, 'source-layer': 'roads', filter: ['all', ['has', 'ref'], main, is('net', 'I', 'US', 'WA')], minzoom: 8, layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': ['get', 'ref'], 'text-font': B, 'text-size': 12, 'icon-image': ['match', ['get', 'net'], 'I', 'sh-I', 'US', 'sh-US', 'sh-WA'], 'icon-text-fit': 'both', 'icon-text-fit-padding': [4, 6, 2, 6], 'text-rotation-alignment': 'viewport', 'icon-rotation-alignment': 'viewport' }, paint: { 'text-color': ['match', ['get', 'net'], 'I', '#ffffff', '#1d2a22'] } },
      label('parkn', 'landuse', ['all', ['has', 'n'], is('k', 'park', 'golf', 'cem', 'forest')], 12.5, '#476b2b', { min: 13 }),
      label('peak', 'land', is('k', 'peak'), 12.5, '#7d4c22', { min: 9, field: ['case', ['has', 'e'], ['concat', '▲ ', ['get', 'n'], '\n', ['number-format', ['get', 'e'], {}], ' ft'], ['concat', '▲ ', ['get', 'n']]] }),
      label('poi', 'poi', ['any', ['>=', ['zoom'], 15.6], ['all', ['>=', ['zoom'], 13.5], is('k', 'med', 'school', 'civic', 'air', 'ferry', 'fun', 'shop')]], 12.5, ['match', ['get', 'k'], 'med', '#a8301a', 'food', '#8f4d14', ['shop', 'gas'], '#5a4a7d', ['school', 'civic', 'fun'], '#6a5226', 'hotel', '#7c3b62', 'park', '#476b2b', '#2d6e80'], { min: 13.5, layout: { 'text-variable-anchor': ['left', 'right', 'top'], 'text-radial-offset': 0.7, 'icon-image': 'dot', 'icon-size': 0.5, 'symbol-sort-key': ['get', 'r'] }, paint: { 'icon-color': '#8f4d14' } }),
      label('hood', 'place', is('k', 'neighborhood', 'macrohood', 'microhood'), ['interpolate', ['linear'], ['zoom'], 11, 12, 15, 15], '#5c5a45', { min: 11.3, max: 16 }),
      label('city', 'place', is('k', 'locality'), ['interpolate', ['linear'], ['zoom'], 6, ['interpolate', ['linear'], ['get', 'p'], 0, 11, 700000, 17], 12, ['interpolate', ['linear'], ['get', 'p'], 0, 14, 100000, 21, 700000, 26]], '#1d2a22', { font: B, max: 15, hw: 2, layout: { 'symbol-sort-key': ['-', 0, ['get', 'p']] } }),
    ],
  };
}
export function addImages(map) { // highway shields and the place dot, drawn here
  const draw = (w, h, f) => { const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const g = c.getContext('2d'); g.scale(2, 2); f(g); return g.getImageData(0, 0, w * 2, h * 2); };
  const box = (fill, line, r) => draw(24, 20, (g) => { g.beginPath(); g.roundRect(1, 1, 22, 18, r); g.fillStyle = fill; g.fill(); g.lineWidth = 1.6; g.strokeStyle = line; g.stroke(); });
  const o = { pixelRatio: 2, stretchX: [[16, 32]], stretchY: [[14, 26]], content: [6, 4, 42, 36] };
  map.addImage('sh-I', box('#2f5673', '#ffffff', 6), o); map.addImage('sh-US', box('#ffffff', '#1d2a22', 4), o); map.addImage('sh-WA', box('#fffdf6', '#24503c', 9), o);
  map.addImage('dot', draw(16, 16, (g) => { g.beginPath(); g.arc(8, 8, 6, 0, 7); g.fillStyle = '#7a5b2c'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fffdf6'; g.stroke(); }), { pixelRatio: 2 });
}
// colour for a grade in percent: warm = climbing, cool = dropping, gray = flat
export const gradeColor = (g) => (g > 7 ? '#a8301a' : g > 3.4 ? '#c4441c' : g > 1.1 ? '#e79a63' : g < -7 ? '#12506b' : g < -3.4 ? '#1d6a86' : g < -1.1 ? '#7fb4c4' : '#8b8f86');
