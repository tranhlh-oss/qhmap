/* QH Map – lớp ảnh 4 góc (GroundOverlay LatLonBox/LatLonQuad) cho Leaflet.
 * Ảnh được đặt bằng CSS matrix3d (phép chiếu xạ ảnh từ hình chữ nhật ảnh sang tứ giác trên màn hình),
 * nên hỗ trợ cả ảnh xoay (rotation) và gx:LatLonQuad. */
(function () {
  'use strict';

  // Ma trận chiếu xạ ảnh 3x3 biến hình vuông đơn vị (0,0),(1,0),(1,1),(0,1) thành tứ giác p0..p3
  function squareToQuad(p) {
    const [x0, y0] = p[0], [x1, y1] = p[1], [x2, y2] = p[2], [x3, y3] = p[3];
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    let a, b, c, d, e, f, g, h;
    if (Math.abs(dx3) < 1e-10 && Math.abs(dy3) < 1e-10) {
      a = x1 - x0; b = x2 - x1; c = x0; d = y1 - y0; e = y2 - y1; f = y0; g = 0; h = 0;
    } else {
      const den = dx1 * dy2 - dx2 * dy1;
      g = (dx3 * dy2 - dx2 * dy3) / den;
      h = (dx1 * dy3 - dx3 * dy1) / den;
      a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0;
      d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0;
    }
    return [a, b, c, d, e, f, g, h];
  }

  function matrix3d(w, h, pts) {
    const [a, b, c, d, e, f, g, hh] = squareToQuad(pts);
    // thêm phép co (1/w, 1/h) để đi từ toạ độ pixel ảnh sang hình vuông đơn vị
    const m = [a / w, d / w, 0, g / w,
               b / h, e / h, 0, hh / h,
               0, 0, 1, 0,
               c, f, 0, 1];
    return 'matrix3d(' + m.map(v => +v.toFixed(10)).join(',') + ')';
  }

  /** corners: [LL, LR, UR, UL] dạng L.LatLng */
  L.QuadImage = L.Layer.extend({
    options: { pane: 'overlayPane', opacity: 1, zIndex: 0 },

    initialize: function (url, corners, options) {
      L.setOptions(this, options);
      this._url = url;
      this._corners = corners.map(c => L.latLng(c));
      this._bounds = L.latLngBounds(this._corners);
    },

    getBounds: function () { return this._bounds; },

    onAdd: function (map) {
      if (!this._wrap) {
        this._wrap = L.DomUtil.create('div', 'qh-quad leaflet-zoom-animated');
        this._wrap.style.zIndex = this.options.zIndex;
        const img = this._img = L.DomUtil.create('img', 'qh-quad-img', this._wrap);
        img.decoding = 'async';
        img.alt = '';
        img.draggable = false;
        img.onload = () => { this._loaded = true; this._reset(); this.fire('load'); };
        img.onerror = () => this.fire('error');
        if (typeof this._url === 'function') {
          Promise.resolve(this._url()).then(u => { if (u) img.src = u; }).catch(() => this.fire('error'));
        } else img.src = this._url;
      }
      this.getPane().appendChild(this._wrap);
      this._reset();
    },

    onRemove: function () { L.DomUtil.remove(this._wrap); },

    getEvents: function () {
      return { zoom: this._reset, viewreset: this._reset, zoomanim: this._animateZoom };
    },

    setOpacity: function (o) { this.options.opacity = o; if (this._wrap) this._wrap.style.opacity = o; return this; },

    _animateZoom: function (e) {
      const map = this._map;
      const scale = map.getZoomScale(e.zoom);
      const nw = map._latLngToNewLayerPoint(this._origin, e.zoom, e.center);
      L.DomUtil.setTransform(this._wrap, nw, scale);
    },

    _reset: function () {
      if (!this._map || !this._wrap) return;
      const map = this._map;
      const pts = this._corners.map(c => map.latLngToLayerPoint(c));
      const minX = Math.min(...pts.map(p => p.x)), minY = Math.min(...pts.map(p => p.y));
      this._origin = map.layerPointToLatLng(L.point(minX, minY));
      L.DomUtil.setPosition(this._wrap, L.point(minX, minY));
      this._wrap.style.opacity = this.options.opacity;
      if (!this._loaded) { this._img.style.visibility = 'hidden'; return; }
      const img = this._img;
      const w = img.naturalWidth || 256, h = img.naturalHeight || 256;
      img.style.width = w + 'px';
      img.style.height = h + 'px';
      // thứ tự ảnh: góc trên-trái, trên-phải, dưới-phải, dưới-trái  <=> UL, UR, LR, LL
      const q = [pts[3], pts[2], pts[1], pts[0]].map(p => [p.x - minX, p.y - minY]);
      img.style.transform = matrix3d(w, h, q);
      img.style.visibility = '';
    }
  });

  L.quadImage = (url, corners, opts) => new L.QuadImage(url, corners, opts);
})();
