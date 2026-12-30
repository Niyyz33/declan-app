// Draws an iPhone from its name and colour, for the laptop layout. Original drawings (no Apple images or logo):
// flat shapes, the right camera layout for the model, and cracks where the faults say there are some.
(function (root) {
  'use strict';
  var HEX = {
    'black': '#2c2d30', 'white': '#f1f2ed', 'red': '#b4182d', 'yellow': '#f4e07f', 'gold': '#efd5b2', 'silver': '#dfe1dd',
    'midnight green': '#4e5851', 'space gray': '#53565a', 'space black': '#3b3a3c', 'graphite': '#52514d', 'pacific blue': '#2d5666',
    'midnight': '#232a31', 'starlight': '#eee5d8', 'alpine green': '#576856', 'sierra blue': '#9bb5ce', 'deep purple': '#594f63',
    'black titanium': '#3f4042', 'blue titanium': '#3a4452', 'natural titanium': '#b3ada2', 'white titanium': '#e6e5e1', 'desert titanium': '#bfa185',
    'teal': '#9fccca', 'ultramarine': '#8e9fe8', 'lavender': '#d9c6ea', 'mist blue': '#b6c9e2', 'sage': '#bccaa6', 'cosmic orange': '#e0722f',
    'deep blue': '#36486b', 'cloud white': '#f2f3f4', 'light gold': '#eee2c4', 'sky blue': '#cfe2ee', 'burgundy': '#6e2a3a', 'glacier': '#c6dbe4',
    'soft pink': '#f1cfd2'
  };
  // the plain colour names change shade between series
  var BY_SERIES = {
    'blue': { '12': '#23486a', '13': '#27688a', '14': '#9db4c9', '15': '#cddde5' },
    'green': { '11': '#aee1cd', '12': '#d3e8cf', '13': '#3a4d38', '15': '#c6d6c4' },
    'purple': { '11': '#cdc7da', '12': '#b9b0d8', '14': '#ded3e6' },
    'pink': { '13': '#f7d9d6', '15': '#e2c3c6', '16': '#efa9d0' }
  };
  var USUAL = { '11': 'black', '12': 'blue', '13': 'midnight', '14': 'midnight', '15': 'black', '16': 'ultramarine', '17': 'sage' };
  var USUAL_PRO = { '11': 'midnight green', '12': 'pacific blue', '13': 'sierra blue', '14': 'deep purple', '15': 'natural titanium', '16': 'desert titanium', '17': 'cosmic orange', '18': 'burgundy' };

  function parse(model) {
    var t = String(model || ''), m = /iphone\s*(air|se|xr|xs|x|\d{1,2})(e)?\b/i.exec(t);
    if (!/iphone/i.test(t)) return null;
    var num = m ? m[1].toLowerCase() : '';
    return { series: num, e: !!(m && m[2]), pro: /\bpro\b/i.test(t), max: /max|plus/i.test(t), mini: /mini/i.test(t) };
  }
  function camera(p) {
    if (p.series === 'air') return 'air';
    if (p.pro) return +p.series >= 17 ? 'plateau' : 'pro';
    if (p.e || p.series === 'se' || p.series === 'xr' || +p.series < 11) return 'single';
    if (p.series === '11' || p.series === '12') return 'dualv';
    if (+p.series >= 16) return 'pill';
    return 'duald';
  }
  function colourOf(p, colour) {
    var c = String(colour || '').toLowerCase().replace(/grey/g, 'gray').trim();
    var usual = (p.pro ? USUAL_PRO : USUAL)[p.series] || 'graphite';
    [c, usual].some(function (n) { if ((BY_SERIES[n] && BY_SERIES[n][p.series]) || HEX[n]) { c = n; return true; } return false; });
    if (c === 'natural') c = 'natural titanium';
    return (BY_SERIES[c] && BY_SERIES[c][p.series]) || HEX[c] || HEX.graphite;
  }
  // lighten (amount > 0) or darken a #rrggbb colour
  function shade(hex, amount) {
    var n = parseInt(hex.slice(1), 16), to = amount > 0 ? 255 : 0, a = Math.abs(amount);
    var mix = function (v) { return Math.round(v + (to - v) * a); };
    return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(function (v) { return ('0' + mix(v).toString(16)).slice(-2); }).join('');
  }
  function flags(issues) {
    var t = (Array.isArray(issues) ? issues.join(', ') : String(issues || '')).toLowerCase();
    return {
      back: /(crack|broken|smash|damag)\w*\s*back|back\s*(glass)?\s*(crack|broken|smash)|crackedback/.test(t),
      screen: /(crack|broken|smash|damag)\w*\s*(screen|front)|screen\s*(crack|broken|smash)|lcd|crackedscreen/.test(t),
      lens: /lens/.test(t),
      frame: /frame|bent|chipped/.test(t),
      dead: /turn on|wontturnon/.test(t)
    };
  }
  var rect = function (x, y, w, h, r, fill, extra) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + fill + '"' + (extra || '') + '/>'; };
  var dot = function (x, y, r, fill) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '"/>'; };
  var lens = function (x, y, r) { return dot(x, y, r, '#8b8f96') + dot(x, y, r - 1.6, '#17191d') + dot(x, y, r - 4, '#05070a') + dot(x - r * 0.26, y - r * 0.26, r * 0.14, '#7fa6d9'); };
  function cracks(x, y, rays, colour) {
    var d = rays.map(function (r) { return 'M' + x + ' ' + y + r.map(function (p) { return ' L' + (x + p[0]) + ' ' + (y + p[1]); }).join(''); }).join(' ');
    return '<path d="' + d + '" fill="none" stroke="' + colour + '" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"/>';
  }
  var BIG = [[[-14, -12], [-19, -27], [-34, -40]], [[10, -16], [24, -22], [30, -38]], [[18, 6], [30, 2], [44, 12]], [[8, 18], [20, 30], [20, 50]], [[-12, 14], [-28, 20], [-36, 38]], [[-18, -1], [-30, 4]], [[2, -14], [-4, -30]]];
  var SMALL = [[[-5, -7], [-10, -9]], [[6, -5], [10, -9]], [[7, 4], [11, 8]], [[-3, 8], [-6, 11]]];

  function back(p, hex, f) {
    var cam = camera(p), edge = shade(hex, -0.28), bump = shade(hex, -0.1), ring = shade(hex, 0.22), s = '';
    s += rect(1.5, 44, 4, 12, 1.5, edge) + rect(1.5, 62, 4, 20, 1.5, edge) + rect(94.5, 60, 4, 30, 1.5, edge);
    s += rect(4, 2, 92, 200, 18, edge) + rect(6, 4, 88, 196, 16, hex);
    var pad = function (x, y, w, h, r) { return rect(x, y, w, h, r, bump, ' stroke="' + ring + '" stroke-width="1"'); };
    var lenses = [];
    if (cam === 'single') { lenses = [[24, 24, 10]]; s += dot(44, 24, 3, '#f5f0d8'); }
    else if (cam === 'air') { s += pad(9, 9, 82, 30, 15); lenses = [[25, 24, 10]]; s += dot(79, 24, 3, '#f5f0d8'); }
    else if (cam === 'dualv') { s += pad(10, 9, 44, 46, 13); lenses = [[25, 22, 9], [25, 42, 9]]; s += dot(43, 22, 3, '#f5f0d8'); }
    else if (cam === 'duald') { s += pad(10, 9, 46, 46, 13); lenses = [[24, 23, 9.5], [42, 41, 9.5]]; s += dot(43, 21, 3, '#f5f0d8'); }
    else if (cam === 'pill') { s += pad(12, 9, 27, 54, 13.5); lenses = [[25.5, 23, 9.5], [25.5, 49, 9.5]]; s += dot(48, 25, 3, '#f5f0d8'); }
    else if (cam === 'pro') { s += pad(9, 8, 54, 56, 15); lenses = [[23, 23, 10.5], [23, 49, 10.5], [47, 36, 10.5]]; s += dot(50, 18, 3.2, '#f5f0d8'); }
    else { s += pad(9, 8, 82, 57, 17); lenses = [[24, 23, 10.5], [24, 50, 10.5], [48, 36.5, 10.5]]; s += dot(76, 23, 3.5, '#f5f0d8') + dot(76, 50, 2.5, '#20232a'); }
    s += lenses.map(function (l) { return lens(l[0], l[1], l[2]); }).join('');
    if (f.lens) s += cracks(lenses[0][0], lenses[0][1], SMALL, '#eef4ff');
    if (f.back) s += cracks(62, 138, BIG, shade(hex, parseInt(hex.slice(1, 3), 16) > 150 ? -0.5 : 0.6));
    if (f.frame) s += '<path d="M96 120 l-5 4 l3 5 l-4 5 l6 3 z" fill="#0b0f18"/>';
    return s;
  }
  function front(p, hex, f) {
    var edge = shade(hex, -0.2), s = '';
    s += rect(4, 2, 92, 200, 18, edge) + rect(6.5, 4.5, 87, 195, 16, '#05070a') + rect(9, 7, 82, 190, 13.5, f.dead ? '#0b0e14' : '#14274a');
    if (p.pro || +p.series >= 15 || p.series === 'air') s += rect(36, 12, 28, 9, 4.5, '#000');
    else if (p.series !== 'se') s += '<path d="M31 7 h38 v4 q0 6 -6 6 h-26 q-6 0 -6 -6 z" fill="#05070a"/>';
    if (!f.dead) s += rect(28, 40, 44, 14, 3, '#2b4677') + rect(20, 60, 60, 6, 3, '#223a66') + rect(17, 150, 66, 30, 9, '#1d3460') + rect(34, 190, 32, 2.5, 1.25, '#7d93bd');
    if (f.screen) s += cracks(56, 96, BIG, '#cfe0ff') + cracks(56, 96, SMALL, '#ffffff');
    return s;
  }

  // phone(model, colour, faults, opts) -> an <svg> string; opts.front also shows the screen side
  function phone(model, colour, issues, opts) {
    var p = parse(model), f = flags(issues), o = opts || {};
    if (!p) return '<svg class="pa other" viewBox="0 0 100 204" aria-hidden="true">' + rect(10, 62, 80, 80, 14, '#24335a') + '<path d="M30 92h40M30 106h40M30 120h24" stroke="#8fa3c9" stroke-width="5" stroke-linecap="round"/></svg>';
    var hex = colourOf(p, colour), size = p.mini ? 0.9 : p.max ? 1 : 0.95;
    var wrap = function (inner, x) { return '<g transform="translate(' + (x + 50 * (1 - size)) + ' ' + (102 * (1 - size)) + ') scale(' + size + ')">' + inner + '</g>'; };
    if (!o.front) return '<svg class="pa" viewBox="0 0 100 204" aria-hidden="true">' + wrap(back(p, hex, f), 0) + '</svg>';
    return '<svg class="pa two" viewBox="0 0 182 204" aria-hidden="true">' + wrap(front(p, hex, f), 82) + wrap(back(p, hex, f), 0) + '</svg>';
  }

  var api = { phone: phone, parse: parse, camera: camera, colourOf: colourOf, flags: flags };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PhoneArt = api;
})(typeof window !== 'undefined' ? window : this);
