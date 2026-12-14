/* QH Map – toạ độ VN-2000, đo đạc, đọc DXF. */
(function () {
  'use strict';
  const QH = window.QH = window.QH || {};

  // Tham số chuyển đổi WGS84 <-> VN-2000 theo QĐ 05/2007/QĐ-BTNMT; KTT múi 3° theo TT 973/2001/TT-TCĐC (tỉnh cũ)
  const TOWGS84 = '-191.90441429,-39.30318279,-111.45032835,-0.00928836,0.01975479,-0.00427372,0.252906278';
  QH.KTT = [
    ['An Giang', 104.75], ['Bà Rịa - Vũng Tàu', 107.75], ['Bạc Liêu', 105], ['Bắc Giang', 107], ['Bắc Kạn', 106.5],
    ['Bắc Ninh', 105.5], ['Bến Tre', 105.75], ['Bình Dương', 105.75], ['Bình Định', 108.25], ['Bình Phước', 106.25],
    ['Bình Thuận', 108.5], ['Cà Mau', 104.5], ['Cao Bằng', 105.75], ['Cần Thơ', 105], ['Đà Nẵng', 107.75],
    ['Đắk Lắk', 108.5], ['Đắk Nông', 108.5], ['Điện Biên', 103], ['Đồng Nai', 107.75], ['Đồng Tháp', 105],
    ['Gia Lai', 108.5], ['Hà Giang', 105.5], ['Hà Nam', 105], ['Hà Nội', 105], ['Hà Tĩnh', 105.5], ['Hải Dương', 105.5],
    ['Hải Phòng', 105.75], ['Hậu Giang', 105], ['Hòa Bình', 106], ['Hưng Yên', 105.5], ['Khánh Hòa', 108.25],
    ['Kiên Giang', 104.5], ['Kon Tum', 107.5], ['Lai Châu', 103], ['Lạng Sơn', 107.25], ['Lào Cai', 104.75],
    ['Lâm Đồng', 107.75], ['Long An', 105.75], ['Nam Định', 105.5], ['Nghệ An', 104.75], ['Ninh Bình', 105],
    ['Ninh Thuận', 108.25], ['Phú Thọ', 104.75], ['Phú Yên', 108.5], ['Quảng Bình', 106], ['Quảng Nam', 107.75],
    ['Quảng Ngãi', 108], ['Quảng Ninh', 107.75], ['Quảng Trị', 106.25], ['Sóc Trăng', 105.5], ['Sơn La', 104],
    ['Tây Ninh', 105.5], ['Thái Bình', 105.5], ['Thái Nguyên', 106.5], ['Thanh Hóa', 105], ['Thừa Thiên Huế', 107],
    ['Tiền Giang', 105.75], ['TP Hồ Chí Minh', 105.75], ['Trà Vinh', 105.5], ['Tuyên Quang', 106], ['Vĩnh Long', 105.5],
    ['Vĩnh Phúc', 105], ['Yên Bái', 104.75]
  ];

  const defs = {};
  QH.vnDef = function (lon0, zone) {
    const key = lon0 + '_' + (zone || 3);
    if (!defs[key]) {
      const k = zone === 6 ? 0.9996 : 0.9999;
      defs[key] = `+proj=tmerc +lat_0=0 +lon_0=${lon0} +k=${k} +x_0=500000 +y_0=0 +ellps=WGS84 +towgs84=${TOWGS84} +units=m +no_defs`;
    }
    return defs[key];
  };
  /** WGS84 (lat, lon) -> VN-2000 {x: Bắc (N), y: Đông (E)} theo quy ước trắc địa VN */
  QH.toVN2000 = function (lat, lon, lon0, zone) {
    const [e, n] = proj4('WGS84', QH.vnDef(lon0, zone), [lon, lat]);
    return { x: n, y: e };
  };
  /** VN-2000 (x: Bắc, y: Đông) -> [lat, lon] */
  QH.fromVN2000 = function (x, y, lon0, zone) {
    const [lon, lat] = proj4(QH.vnDef(lon0, zone), 'WGS84', [y, x]);
    return [lat, lon];
  };

  QH.dms = function (v, pos, neg) {
    const s = v < 0 ? neg : pos; v = Math.abs(v);
    const d = Math.floor(v), mf = (v - d) * 60, m = Math.floor(mf), sec = (mf - m) * 60;
    return `${d}°${String(m).padStart(2, '0')}'${sec.toFixed(2).padStart(5, '0')}"${s}`;
  };

  QH.fmtLen = m => m >= 1000 ? (m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) + ' km' : m.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' m';
  QH.fmtArea = a => {
    const m2 = a.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' m²';
    return a >= 10000 ? m2 + ' (' + (a / 10000).toLocaleString('vi-VN', { maximumFractionDigits: 4 }) + ' ha)' : m2;
  };

  /** đo trên mặt phẳng chiếu VN-2000 (múi 3°) – cùng cách tính diện tích của bản đồ địa chính */
  QH.measure = function (latlngs, closed, lon0) {
    const p = latlngs.map(ll => QH.toVN2000(ll.lat, ll.lng, lon0));
    let len = 0;
    for (let i = 1; i < p.length; i++) len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
    let area = 0, perim = len;
    if (closed && p.length >= 3) {
      perim += Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y);
      for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; area += a.y * b.x - b.y * a.x; }
      area = Math.abs(area) / 2;
    }
    return { len, perim, area };
  };

  /* ---------------- DXF ---------------- */
  const ACI = { 1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff', 5: '#0000ff', 6: '#ff00ff', 7: '#ffffff', 8: '#808080', 9: '#c0c0c0' };
  function aciColor(i) {
    i = Math.abs(i | 0);
    if (ACI[i]) return ACI[i];
    if (i >= 10 && i <= 249) {
      const hue = ((i - 10) / 10 | 0) * 15, sub = (i - 10) % 10;
      const l = [50, 65, 40, 55, 30, 45, 22, 35, 15, 25][sub];
      return `hsl(${hue},${sub % 2 ? 50 : 100}%,${l}%)`;
    }
    if (i >= 250) return ['#333', '#505050', '#696969', '#828282', '#bebebe', '#fff'][i - 250];
    return '#ffffff';
  }

  QH.decodeDxf = function (buf) {
    const head = new TextDecoder('latin1').decode(buf.slice(0, 60000));
    const m = head.match(/\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*(\S+)/);
    const ver = (head.match(/\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*AC(\d+)/) || [])[1];
    let enc = 'utf-8';
    if (ver && +ver < 1021 && m) {
      const cp = m[1].replace(/ANSI_/i, '');
      enc = /^\d+$/.test(cp) ? 'windows-' + cp : 'windows-1258';
    }
    try { return new TextDecoder(enc).decode(buf); } catch (e) { return new TextDecoder('utf-8').decode(buf); }
  };

  QH.parseDxf = function (text) {
    const lines = text.split(/\r?\n/);
    const pairs = [];
    for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([parseInt(lines[i], 10), lines[i + 1]]);
    // tìm section ENTITIES
    let i = 0;
    for (; i < pairs.length - 1; i++) if (pairs[i][0] === 2 && pairs[i][1].trim() === 'ENTITIES' && pairs[i - 1] && pairs[i - 1][1].trim() === 'SECTION') break;
    const ents = [];
    let cur = null, poly = null;
    const flush = () => { if (cur) ents.push(cur); cur = null; };
    for (i++; i < pairs.length; i++) {
      const [c, vRaw] = pairs[i]; const v = vRaw.trim();
      if (c === 0) {
        if (v === 'ENDSEC') { flush(); break; }
        if (v === 'VERTEX' && poly) { flush(); cur = { type: 'VERTEX', _poly: poly }; continue; }
        if (v === 'SEQEND' && poly) { flush(); ents.push(poly); poly = null; continue; }
        flush();
        cur = { type: v, pts: [], layer: '0', color: 256, text: '' };
        if (v === 'POLYLINE') { poly = cur; cur = null; }
        continue;
      }
      const tgt = cur || poly; if (!tgt) continue;
      switch (c) {
        case 8: tgt.layer = v; break;
        case 62: tgt.color = +v; break;
        case 70: tgt.flags = +v; break;
        case 10: if (tgt.type === 'VERTEX') { tgt._poly.pts.push([+v, 0]); } else tgt.pts.push([+v, 0]); break;
        case 20: { const arr = tgt.type === 'VERTEX' ? tgt._poly.pts : tgt.pts; if (arr.length) arr[arr.length - 1][1] = +v; break; }
        case 11: tgt.p2 = [+v, 0]; break;
        case 21: if (tgt.p2) tgt.p2[1] = +v; break;
        case 40: tgt.r = +v; break;
        case 50: tgt.a0 = +v; break;
        case 51: tgt.a1 = +v; break;
        case 1: tgt.text = vRaw; break;
        case 3: tgt.text = (tgt.text || '') + vRaw; break;
      }
    }
    flush();
    if (poly) ents.push(poly);
    return ents.filter(e => e.type !== 'VERTEX');
  };

  /** Chuyển entity DXF sang danh sách đối tượng QH (lat/lon). toLL([x,y]) -> [lat,lon] */
  QH.dxfToFeatures = function (ents, toLL, layerColors) {
    const out = [];
    const circle = (cx, cy, r, a0 = 0, a1 = 360) => {
      if (a1 < a0) a1 += 360;
      const n = Math.max(8, Math.ceil((a1 - a0) / 7.5)), pts = [];
      for (let k = 0; k <= n; k++) { const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
      return pts;
    };
    for (const e of ents) {
      const col = aciColor(e.color === 256 || e.color == null ? (layerColors[e.layer] || 7) : e.color);
      const base = { name: e.layer, props: { 'Lớp CAD': e.layer, 'Đối tượng': e.type }, style: { line: { color: col, opacity: 1, width: 1.5 } }, visible: true, geoms: [] };
      let g = null;
      switch (e.type) {
        case 'LINE': if (e.pts[0] && e.p2) g = { t: 'line', c: [e.pts[0], e.p2] }; break;
        case 'LWPOLYLINE': case 'POLYLINE': {
          const pts = e.pts.slice(); if ((e.flags & 1) && pts.length > 2) pts.push(pts[0]);
          if (pts.length >= 2) g = { t: 'line', c: pts }; break;
        }
        case 'CIRCLE': if (e.pts[0] && e.r) g = { t: 'line', c: circle(e.pts[0][0], e.pts[0][1], e.r) }; break;
        case 'ARC': if (e.pts[0] && e.r) g = { t: 'line', c: circle(e.pts[0][0], e.pts[0][1], e.r, e.a0 || 0, e.a1 || 360) }; break;
        case 'POINT': if (e.pts[0]) g = { t: 'point', c: e.pts[0] }; break;
        case 'TEXT': case 'MTEXT': {
          if (!e.pts[0] || !e.text) break;
          const t = e.text.replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;]*;/g, '').replace(/[{}]/g, '').trim();
          if (!t) break;
          out.push({ name: t, description: 'Text_' + e.layer, style: { label: { color: col, scale: 1 }, icon: { scale: 0 } }, props: base.props, visible: true, geoms: [{ t: 'point', c: toLL(e.pts[0]) }] });
          break;
        }
      }
      if (!g) continue;
      g.c = g.t === 'point' ? toLL(g.c) : g.c.map(toLL);
      base.geoms.push(g);
      out.push(base);
    }
    return out;
  };

  /** đọc bảng LAYER để lấy màu theo lớp */
  QH.dxfLayerColors = function (text) {
    const res = {};
    const re = /\n\s*0\r?\n\s*LAYER\r?\n([\s\S]*?)(?=\n\s*0\r?\n)/g;
    let m;
    while ((m = re.exec(text))) {
      const name = (m[1].match(/(?:^|\n)\s*2\r?\n([^\r\n]*)/) || [])[1];
      const col = (m[1].match(/(?:^|\n)\s*62\r?\n\s*(-?\d+)/) || [])[1];
      if (name) res[name.trim()] = col ? Math.abs(+col) : 7;
    }
    return res;
  };
})();
