/* QH Map – đọc KML/KMZ và hiển thị trên Leaflet.
 * Hỗ trợ: Document/Folder lồng nhau, Region + Lod (super-overlay), GroundOverlay (LatLonBox, rotation,
 * gx:LatLonQuad), NetworkLink (tile trong cùng KMZ/thư mục), ScreenOverlay (chú dẫn), Placemark
 * (Point, LineString, LinearRing, Polygon, MultiGeometry) với Style/StyleMap, ExtendedData. */
(function () {
  'use strict';
  const QH = window.QH = window.QH || {};

  /* ---------- nguồn dữ liệu: KMZ (zip trong bộ nhớ) hoặc thư mục URL ---------- */
  function normPath(base, href) {
    href = (href || '').trim().replace(/\\/g, '/');
    if (/^[a-z]+:/i.test(href)) return href;               // URL tuyệt đối
    const parts = (base ? base.split('/').slice(0, -1) : []).concat(href.split('/'));
    const out = [];
    for (const p of parts) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); }
    return out.join('/');
  }

  class ZipSource {
    constructor(zip) {
      this.zip = zip; this.urls = new Map();
      this.lower = new Map();
      zip.forEach((p, f) => { if (!f.dir) this.lower.set(p.toLowerCase(), p); });
    }
    _find(path) {
      let p = decodeURIComponent(path);
      if (this.zip.file(p)) return p;
      return this.lower.get(p.toLowerCase()) || null;
    }
    mainKml() {
      if (this.zip.file('doc.kml')) return 'doc.kml';
      const k = [...this.lower.values()].filter(p => /\.kml$/i.test(p)).sort((a, b) => a.split('/').length - b.split('/').length);
      return k[0];
    }
    async text(path) { const p = this._find(path); if (!p) throw new Error('Không thấy ' + path); return this.zip.file(p).async('string'); }
    async url(path) {
      if (/^(https?|data|blob):/i.test(path)) return path;
      const p = this._find(path); if (!p) return null;
      if (this.urls.has(p)) return this.urls.get(p);
      const ext = p.split('.').pop().toLowerCase();
      const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }[ext] || '';
      const blob = new Blob([await this.zip.file(p).async('uint8array')], { type });
      const u = URL.createObjectURL(blob);
      this.urls.set(p, u);
      return u;
    }
    release(path) {
      const p = this._find(path);
      if (p && this.urls.has(p)) { URL.revokeObjectURL(this.urls.get(p)); this.urls.delete(p); }
    }
    dispose() { for (const u of this.urls.values()) URL.revokeObjectURL(u); this.urls.clear(); }
  }

  class UrlSource {
    constructor(baseUrl) { this.base = baseUrl; }
    mainKml() { return ''; }
    async text(path) {
      const u = path ? new URL(path, this.base).href : this.base;
      const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u);
      return r.text();
    }
    async url(path) { return new URL(path, this.base).href; }
    release() {}
    dispose() {}
  }

  /* ---------- tiện ích XML ---------- */
  const kids = (el, name) => el ? [...el.children].filter(c => c.localName === name) : [];
  const kid = (el, name) => el ? [...el.children].find(c => c.localName === name) : null;
  const txt = (el, name) => { const k = kid(el, name); return k ? k.textContent.trim() : null; };
  const num = (el, name, d) => { const v = txt(el, name); return v === null || v === '' || isNaN(+v) ? d : +v; };
  const desc = (el, name) => el.getElementsByTagNameNS('*', name);

  function parseCoords(s) {
    const out = [];
    if (!s) return out;
    for (const t of s.trim().split(/\s+/)) {
      const a = t.split(',');
      if (a.length >= 2) { const lon = +a[0], lat = +a[1]; if (isFinite(lon) && isFinite(lat)) out.push([lat, lon]); }
    }
    return out;
  }

  function kmlColor(s, defColor, defOpacity) {
    if (!s) return { color: defColor, opacity: defOpacity };
    s = s.trim().replace('#', '');
    if (s.length === 6) s = 'ff' + s;
    if (s.length !== 8) return { color: defColor, opacity: defOpacity };
    const a = parseInt(s.slice(0, 2), 16) / 255, b = s.slice(2, 4), g = s.slice(4, 6), r = s.slice(6, 8);
    return { color: '#' + r + g + b, opacity: a };
  }

  function parseStyle(st) {
    const o = {};
    const ls = kid(st, 'LineStyle'), ps = kid(st, 'PolyStyle'), is = kid(st, 'IconStyle'), lb = kid(st, 'LabelStyle');
    if (ls) { const c = kmlColor(txt(ls, 'color'), '#ffffff', 1); o.line = { color: c.color, opacity: c.opacity, width: num(ls, 'width', 1) }; }
    if (ps) {
      const c = kmlColor(txt(ps, 'color'), '#ffffff', 1);
      o.poly = { color: c.color, opacity: c.opacity, fill: txt(ps, 'fill') !== '0', outline: txt(ps, 'outline') !== '0' };
    }
    if (is) {
      const c = kmlColor(txt(is, 'color'), '#ffffff', 1);
      const ic = kid(is, 'Icon');
      o.icon = { color: c.color, scale: num(is, 'scale', 1), href: ic ? txt(ic, 'href') : null };
    }
    if (lb) { const c = kmlColor(txt(lb, 'color'), '#ffffff', 1); o.label = { color: c.color, scale: num(lb, 'scale', 1) }; }
    return o;
  }

  function mergeStyle(a, b) { return Object.assign({}, a || {}, b || {}); }

  function parseRegion(el) {
    const r = kid(el, 'Region'); if (!r) return null;
    const box = kid(r, 'LatLonAltBox'); if (!box) return null;
    const lod = kid(r, 'Lod');
    return {
      n: num(box, 'north', 90), s: num(box, 'south', -90), e: num(box, 'east', 180), w: num(box, 'west', -180),
      min: lod ? num(lod, 'minLodPixels', 0) : 0, max: lod ? num(lod, 'maxLodPixels', -1) : -1
    };
  }

  function overlayCorners(go) {
    const quad = desc(go, 'LatLonQuad')[0];
    if (quad) {
      const c = parseCoords(kid(quad, 'coordinates') && kid(quad, 'coordinates').textContent);
      if (c.length >= 4) return c.slice(0, 4);           // LL, LR, UR, UL
    }
    const box = kid(go, 'LatLonBox'); if (!box) return null;
    const n = num(box, 'north'), s = num(box, 'south'), e = num(box, 'east'), w = num(box, 'west');
    const rot = num(box, 'rotation', 0);
    let c = [[s, w], [s, e], [n, e], [n, w]];
    if (rot) {
      const cy = (n + s) / 2, cx = (e + w) / 2, k = Math.cos(cy * Math.PI / 180);
      const a = rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      c = c.map(([lat, lon]) => {
        const x = (lon - cx) * k, y = lat - cy;
        return [cy + x * sa + y * ca, cx + (x * ca - y * sa) / k];
      });
    }
    return c;
  }

  /* ---------- làm sạch HTML mô tả (chống chèn mã) ---------- */
  function sanitize(html) {
    const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
    doc.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button').forEach(n => n.remove());
    doc.querySelectorAll('*').forEach(n => {
      for (const at of [...n.attributes]) {
        const v = at.value.trim().toLowerCase();
        if (at.name.startsWith('on') || ((at.name === 'href' || at.name === 'src') && /^(javascript|vbscript|data:text)/.test(v))) n.removeAttribute(at.name);
      }
      if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); }
    });
    return doc.body.firstChild.innerHTML;
  }
  QH.sanitize = sanitize;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  QH.esc = esc;

  /* ---------- phân tích tài liệu KML thành cây ---------- */
  function parseKml(text, kmlPath) {
    const xml = new DOMParser().parseFromString(text.replace(/^﻿/, ''), 'application/xml');
    if (xml.getElementsByTagName('parsererror').length) throw new Error('File KML không hợp lệ');
    const styles = {}, maps = {};
    for (const st of desc(xml, 'Style')) if (st.getAttribute('id')) styles[st.getAttribute('id')] = parseStyle(st);
    for (const sm of desc(xml, 'StyleMap')) {
      const id = sm.getAttribute('id'); if (!id) continue;
      for (const p of kids(sm, 'Pair')) if (txt(p, 'key') === 'normal') {
        const su = txt(p, 'styleUrl'); const inl = kid(p, 'Style');
        maps[id] = inl ? parseStyle(inl) : su;
      }
    }
    const resolveStyle = url => {
      if (!url) return {};
      const id = url.split('#').pop();
      if (styles[id]) return styles[id];
      const m = maps[id];
      if (typeof m === 'string') return styles[m.split('#').pop()] || {};
      return m || {};
    };
    const root = xml.documentElement;
    const top = kid(root, 'Document') || kid(root, 'Folder') || root;
    const out = { features: [], legends: [], name: txt(top, 'name') || '', tree: null, lookAt: null };
    const la = kid(top, 'LookAt');
    if (la) out.lookAt = { lat: num(la, 'latitude'), lon: num(la, 'longitude'), range: num(la, 'range', 5000) };

    function placemark(pm, region) {
      const style = mergeStyle(resolveStyle(txt(pm, 'styleUrl')), kid(pm, 'Style') ? parseStyle(kid(pm, 'Style')) : null);
      const props = {};
      const ed = kid(pm, 'ExtendedData');
      if (ed) {
        for (const d of desc(ed, 'Data')) props[d.getAttribute('name')] = txt(d, 'value');
        for (const d of desc(ed, 'SimpleData')) props[d.getAttribute('name')] = d.textContent.trim();
      }
      const f = { name: txt(pm, 'name'), description: txt(pm, 'description'), style, props, geoms: [], visible: txt(pm, 'visibility') !== '0' };
      const walk = g => {
        switch (g.localName) {
          case 'Point': f.geoms.push({ t: 'point', c: parseCoords(txt(g, 'coordinates'))[0] }); break;
          case 'LineString': f.geoms.push({ t: 'line', c: parseCoords(txt(g, 'coordinates')) }); break;
          case 'LinearRing': f.geoms.push({ t: 'line', c: parseCoords(txt(g, 'coordinates')) }); break;
          case 'Polygon': {
            const ob = kid(g, 'outerBoundaryIs'), rings = [];
            if (ob) rings.push(parseCoords(txt(kid(ob, 'LinearRing'), 'coordinates')));
            for (const ib of kids(g, 'innerBoundaryIs')) rings.push(parseCoords(txt(kid(ib, 'LinearRing'), 'coordinates')));
            f.geoms.push({ t: 'poly', c: rings }); break;
          }
          case 'MultiGeometry': for (const c of g.children) walk(c); break;
          case 'Track': {
            const cs = desc(g, 'coord'); const c = [];
            for (const e of cs) { const a = e.textContent.trim().split(/\s+/); c.push([+a[1], +a[0]]); }
            f.geoms.push({ t: 'line', c }); break;
          }
        }
      };
      for (const c of pm.children) walk(c);
      f.geoms = f.geoms.filter(g => g.c && (g.t !== 'point' || g.c));
      if (f.geoms.length) out.features.push(f);
    }

    function container(el, inheritedRegion) {
      const node = { type: 'folder', name: txt(el, 'name'), region: parseRegion(el), children: [] };
      const region = node.region || inheritedRegion;
      for (const c of el.children) {
        switch (c.localName) {
          case 'Document': case 'Folder': node.children.push(container(c, region)); break;
          case 'Placemark': placemark(c, region); break;
          case 'GroundOverlay': {
            const icon = kid(c, 'Icon'); const href = icon ? txt(icon, 'href') : null;
            const corners = overlayCorners(c);
            if (href && corners) node.children.push({
              type: 'ground', name: txt(c, 'name'), region: parseRegion(c), drawOrder: num(c, 'drawOrder', 0),
              href: normPath(kmlPath, href), corners, color: kmlColor(txt(c, 'color'), '#fff', 1).opacity,
              visible: txt(c, 'visibility') !== '0'
            });
            break;
          }
          case 'NetworkLink': {
            const l = kid(c, 'Link') || kid(c, 'Url'); const href = l ? txt(l, 'href') : null;
            if (href) node.children.push({ type: 'link', name: txt(c, 'name'), region: parseRegion(c), href: normPath(kmlPath, href), loaded: false });
            break;
          }
          case 'ScreenOverlay': {
            const icon = kid(c, 'Icon'); const href = icon ? txt(icon, 'href') : null;
            if (href) out.legends.push({ name: txt(c, 'name') || 'Chú dẫn', href: normPath(kmlPath, href) });
            break;
          }
        }
      }
      return node;
    }
    out.tree = container(root, null);
    return out;
  }
  QH.parseKml = parseKml;

  /* ---------- lớp bản đồ KML ---------- */
  let paneSeq = 0;
  const MAX_ACTIVE_IMAGES = 400;

  QH.KmlLayer = L.Layer.extend({
    initialize: function (source, opts) {
      this.source = source;
      this.opts = Object.assign({ opacity: 1, name: '' }, opts);
      this._paneName = 'qhp' + (++paneSeq);
      this._active = new Map();         // node -> QuadImage
      this._grounds = [];               // mọi node ground đã biết
      this.legends = [];
      this.features = [];
      this.bounds = null;
    },

    load: async function () {
      const path = this.source.mainKml();
      const text = await this.source.text(path);
      const doc = parseKml(text, path);
      this.doc = doc;
      this.features = doc.features;
      this.legends = doc.legends;
      this.name = this.opts.name || doc.name;
      this._indexTree(doc.tree);
      this._computeBounds();
      return this;
    },

    _indexTree: function (node) {
      if (node.type === 'ground') this._grounds.push(node);
      if (node.children) node.children.forEach(c => this._indexTree(c));
    },

    _computeBounds: function () {
      let b = null;
      const ext = (lat, lon) => { if (!b) b = L.latLngBounds([lat, lon], [lat, lon]); else b.extend([lat, lon]); };
      const visit = n => {
        if (n.region && n.region.n < 90) { ext(n.region.n, n.region.e); ext(n.region.s, n.region.w); return; }
        if (n.type === 'ground') n.corners.forEach(c => ext(c[0], c[1]));
        (n.children || []).forEach(visit);
      };
      visit(this.doc.tree);
      for (const f of this.features) for (const g of f.geoms) {
        if (g.t === 'point') ext(g.c[0], g.c[1]);
        else (g.t === 'poly' ? g.c.flat() : g.c).forEach(c => ext(c[0], c[1]));
      }
      this.bounds = b;
    },

    getBounds: function () { return this.bounds; },
    hasVectors: function () { return this.features.length > 0; },

    onAdd: function (map) {
      if (!map.getPane(this._paneName)) {
        this._pane = map.createPane(this._paneName);
        this._pane.classList.add('qh-layer-pane');
      } else this._pane = map.getPane(this._paneName);
      this._pane.style.display = '';
      this.setOpacity(this.opts.opacity);
      this.setZIndex(this.opts.zIndex || 400);
      if (this.features.length && !this._vector) this._buildVectors();
      if (this._vector) this._vector.addTo(map);
      this._update();
    },

    onRemove: function (map) {
      for (const [node, img] of this._active) { map.removeLayer(img); this.source.release(node.href); }
      this._active.clear();
      if (this._vector) map.removeLayer(this._vector);
      if (this._labels) { this._labels.forEach(m => map.removeLayer(m)); this._labelsShown = false; }
      if (this._pane) this._pane.style.display = 'none';
    },

    getEvents: function () { return { moveend: this._update, zoomend: this._update }; },

    setOpacity: function (o) { this.opts.opacity = o; if (this._pane) this._pane.style.opacity = o; return this; },
    setZIndex: function (z) { this.opts.zIndex = z; if (this._pane) this._pane.style.zIndex = z; return this; },

    dispose: function () { if (this._map) this._map.removeLayer(this); this.source.dispose(); },

    /* ----- vector ----- */
    _buildVectors: function () {
      const pane = this._paneName;
      const renderer = L.canvas({ pane, padding: 0.3, tolerance: 6 });
      const group = this._vector = L.featureGroup();
      this._labelItems = [];
      for (const f of this.features) {
        if (!f.visible) continue;
        const st = f.style || {};
        const line = st.line || { color: '#ffffff', opacity: 1, width: 1 };
        const poly = st.poly || { color: line.color, opacity: 0.25, fill: true, outline: true };
        for (const g of f.geoms) {
          let lyr = null;
          if (g.t === 'point') {
            const labelOnly = (st.icon && st.icon.scale === 0) || /^Text_/i.test(f.description || '') || (!st.icon && f.name && !st.line);
            if (labelOnly) {
              if (!f.name) continue;
              const col = (st.label && st.label.color) || (st.icon && st.icon.color) || '#222';
              this._labelItems.push({ ll: L.latLng(g.c), text: f.name, color: col, size: Math.max(11, Math.round(13 * ((st.label && st.label.scale) || 1))) });
              continue;
            }
            const col = (st.icon && st.icon.color && st.icon.color !== '#ffffff') ? st.icon.color : '#e11d48';
            lyr = L.circleMarker(g.c, { renderer, pane, radius: 5, color: '#fff', weight: 1.5, fillColor: col, fillOpacity: 0.95 });
            if (f.name) lyr.bindTooltip(esc(f.name), { direction: 'top', offset: [0, -4] });
          } else if (g.t === 'line') {
            if (g.c.length < 2) continue;
            lyr = L.polyline(g.c, { renderer, pane, color: line.color, opacity: line.opacity, weight: Math.max(1, line.width) });
          } else if (g.t === 'poly') {
            if (!g.c[0] || g.c[0].length < 3) continue;
            lyr = L.polygon(g.c, {
              renderer, pane, color: line.color, opacity: poly.outline ? line.opacity : 0, weight: Math.max(1, line.width),
              fill: poly.fill, fillColor: poly.color, fillOpacity: poly.fill ? poly.opacity : 0
            });
          }
          if (!lyr) continue;
          lyr.feature = f;
          lyr.on('click', e => { L.DomEvent.stopPropagation(e); QH.onFeatureClick && QH.onFeatureClick(f, e, this); });
          group.addLayer(lyr);
        }
      }
    },

    _updateLabels: function () {
      const map = this._map;
      if (!this._labelItems || !this._labelItems.length) return;
      this._labels = this._labels || [];
      this._labels.forEach(m => map.removeLayer(m));
      this._labels = [];
      if (map.getZoom() < (this.opts.labelMinZoom || 13)) return;
      const b = map.getBounds().pad(0.1);
      let n = 0;
      for (const it of this._labelItems) {
        if (!b.contains(it.ll)) continue;
        if (++n > 500) break;
        const icon = L.divIcon({ className: 'qh-label', html: `<span style="color:${it.color};font-size:${it.size}px">${esc(it.text)}</span>`, iconSize: null });
        this._labels.push(L.marker(it.ll, { icon, pane: this._paneName, interactive: false, keyboard: false }).addTo(map));
      }
    },

    /* ----- raster / super-overlay ----- */
    _regionState: function (r, view) {
      if (!r) return { inView: true, ok: true };
      if (r.e < view.w || r.w > view.e || r.n < view.s || r.s > view.n) return { inView: false, ok: false };
      const map = this._map;
      const p1 = map.latLngToContainerPoint([r.n, r.w]), p2 = map.latLngToContainerPoint([r.s, r.e]);
      const px = Math.sqrt(Math.abs(p2.x - p1.x) * Math.abs(p2.y - p1.y));
      return { inView: true, ok: px >= r.min && (r.max < 0 || px <= r.max) };
    },

    _update: function () {
      const map = this._map; if (!map || !this.doc) return;
      this._updateLabels();
      if (!this._grounds.length && !this._hasLinks(this.doc.tree)) return;
      const vb = map.getBounds().pad(0.15);
      const view = { n: vb.getNorth(), s: vb.getSouth(), e: vb.getEast(), w: vb.getWest() };
      const want = [];
      // Region của Folder áp dụng cho nội dung bên trong; Folder con có Region riêng được xét độc lập
      const visit = (node, inh) => {
        const reg = node.region || inh;
        const st = this._regionState(reg, view);
        if (!st.inView) return;
        if (node.type === 'ground') {
          if (st.ok && node.visible !== false) {
            const lats = node.corners.map(c => c[0]), lons = node.corners.map(c => c[1]);
            if (Math.max(...lats) >= view.s && Math.min(...lats) <= view.n && Math.max(...lons) >= view.w && Math.min(...lons) <= view.e)
              want.push(node);
          }
          return;
        }
        if (node.type === 'link') {
          if (!st.ok) return;
          if (!node.loaded) { this._loadLink(node); return; }
        }
        (node.children || []).forEach(c => visit(c, reg));
      };
      visit(this.doc.tree, null);
      want.sort((a, b) => a.drawOrder - b.drawOrder);
      const keep = new Set(want.slice(-MAX_ACTIVE_IMAGES));
      for (const [node, img] of this._active) if (!keep.has(node)) {
        map.removeLayer(img); this._active.delete(node);
        if (this.source instanceof ZipSource) this.source.release(node.href);
      }
      for (const node of keep) if (!this._active.has(node)) {
        const img = L.quadImage(() => this.source.url(node.href), node.corners, { pane: this._paneName, zIndex: node.drawOrder });
        this._active.set(node, img);
        img.addTo(map);
      }
    },

    _hasLinks: function (n) { return n.type === 'link' || (n.children || []).some(c => this._hasLinks(c)); },

    _loadLink: function (node) {
      if (node.loading) return;
      node.loading = true;
      this.source.text(node.href).then(t => {
        const d = parseKml(t, node.href);
        node.children = [d.tree];
        this._indexTree(d.tree);
        node.loaded = true;
        this._update();
      }).catch(e => { console.warn('NetworkLink lỗi', node.href, e); node.loaded = true; node.children = []; });
    },

    /* ----- bắt điểm: danh sách đỉnh/đoạn ----- */
    eachSegment: function (cb) {
      for (const f of this.features) for (const g of f.geoms) {
        if (g.t === 'point') cb(g.c, null);
        else for (const ring of (g.t === 'poly' ? g.c : [g.c])) for (let i = 0; i < ring.length; i++) cb(ring[i], ring[i + 1] || null);
      }
    }
  });

  /* ---------- mở file / URL ---------- */
  QH.openKmzBlob = async function (blob, opts) {
    const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    let src;
    if (head[0] === 0x50 && head[1] === 0x4b) src = new ZipSource(await JSZip.loadAsync(blob));
    else {
      const text = await blob.text();
      const zip = new JSZip(); zip.file('doc.kml', text);
      src = new ZipSource(zip);
    }
    return new QH.KmlLayer(src, opts).load();
  };

  QH.openUrl = async function (url, type, opts) {
    if (type === 'kmz') {
      const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
      return QH.openKmzBlob(await r.blob(), opts);
    }
    return new QH.KmlLayer(new UrlSource(new URL(url, location.href).href), opts).load();
  };

  /* ---------- xuất KML từ danh sách đối tượng ---------- */
  QH.toKml = function (name, items) {
    const col = (hex, a) => { hex = (hex || '#ff0000').replace('#', ''); return (a == null ? 'ff' : Math.round(a * 255).toString(16).padStart(2, '0')) + hex.slice(4, 6) + hex.slice(2, 4) + hex.slice(0, 2); };
    const cs = arr => arr.map(p => `${(+p[1]).toFixed(8)},${(+p[0]).toFixed(8)},0`).join(' ');
    let s = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>\n`;
    for (const it of items) {
      s += `<Placemark><name>${esc(it.name || '')}</name>${it.description ? `<description>${esc(it.description)}</description>` : ''}`;
      s += `<Style><LineStyle><color>${col(it.color)}</color><width>${it.width || 2}</width></LineStyle><PolyStyle><color>${col(it.color, 0.25)}</color></PolyStyle><IconStyle><color>${col(it.color)}</color></IconStyle></Style>`;
      if (it.t === 'point') s += `<Point><coordinates>${cs([it.c])}</coordinates></Point>`;
      else if (it.t === 'line') s += `<LineString><tessellate>1</tessellate><coordinates>${cs(it.c)}</coordinates></LineString>`;
      else if (it.t === 'poly') s += `<Polygon><outerBoundaryIs><LinearRing><coordinates>${cs(it.c.concat([it.c[0]]))}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
      s += `</Placemark>\n`;
    }
    return s + '</Document></kml>\n';
  };

  QH.ZipSource = ZipSource;
  QH.UrlSource = UrlSource;
})();
