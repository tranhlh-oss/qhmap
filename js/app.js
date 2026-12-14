/* QH Map – giao diện và các công cụ. */
(function () {
  'use strict';
  const QH = window.QH;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = QH.esc;

  /* ================= cài đặt ================= */
  const LS = 'qhmap.settings';
  const settings = Object.assign({ ktt: 105.75, coord: 'vn', labelZoom: 13, base: 'esri_hybrid', customBases: [], view: null },
    JSON.parse(localStorage.getItem(LS) || '{}'));
  const saveSettings = () => localStorage.setItem(LS, JSON.stringify(settings));

  /* ================= bản đồ ================= */
  const map = QH.map = L.map('map', { zoomControl: false, maxZoom: 22, worldCopyJump: true, tap: true, preferCanvas: false });
  L.control.zoom({ position: 'bottomleft' }).addTo(map);
  L.control.scale({ position: 'bottomleft', imperial: false, maxWidth: 120 }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  const v = settings.view;
  if (v) map.setView([v[0], v[1]], v[2]); else map.setView([10.36, 106.4], 10);

  const esriAttr = 'Ảnh: Esri, Maxar, Earthstar Geographics';
  const BASES = {
    osm: { name: 'Bản đồ đường phố (OpenStreetMap)', layers: [['https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, attribution: '© OpenStreetMap' }]] },
    esri_img: { name: 'Ảnh vệ tinh (Esri)', layers: [['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, attribution: esriAttr }]] },
    esri_hybrid: {
      name: 'Ảnh vệ tinh + tên đường (Esri)', layers: [
        ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, attribution: esriAttr }],
        ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, opacity: .8 }],
        ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19 }]]
    },
    light: { name: 'Nền sáng (CARTO)', layers: [['https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { maxNativeZoom: 20, subdomains: 'abcd', attribution: '© OpenStreetMap © CARTO' }]] },
    none: { name: 'Không dùng bản đồ nền', layers: [] }
  };
  settings.customBases.forEach((u, i) => { BASES['custom' + i] = { name: 'Tuỳ chọn ' + (i + 1) + ': ' + u.replace(/^https?:\/\//, '').slice(0, 40), layers: [[u, { maxNativeZoom: 20 }]] }; });
  let baseGroup = L.layerGroup().addTo(map);
  function setBase(id) {
    if (!BASES[id]) id = 'esri_hybrid';
    settings.base = id; saveSettings();
    baseGroup.clearLayers();
    for (const [url, o] of BASES[id].layers) baseGroup.addLayer(L.tileLayer(url, Object.assign({ maxZoom: 22, crossOrigin: true }, o)));
    renderBases();
  }
  function renderBases() {
    $('#baseList').innerHTML = Object.entries(BASES).map(([id, b]) =>
      `<label><input type="radio" name="base" value="${id}" ${id === settings.base ? 'checked' : ''}> ${esc(b.name)}</label>`).join('');
  }
  $('#baseList').addEventListener('change', e => setBase(e.target.value));
  setBase(settings.base);

  // Chủ quyền biển đảo
  map.createPane('sov').style.zIndex = 650;
  [[16.45, 111.95, 'Quần đảo Hoàng Sa (Việt Nam)'], [9.9, 114.35, 'Quần đảo Trường Sa (Việt Nam)']].forEach(([a, b, t]) =>
    L.marker([a, b], { pane: 'sov', interactive: false, keyboard: false, icon: L.divIcon({ className: 'qh-sov', html: `<span>${t}</span>`, iconSize: null }) }).addTo(map));

  map.on('moveend', () => { const c = map.getCenter(); settings.view = [+c.lat.toFixed(6), +c.lng.toFixed(6), map.getZoom()]; saveSettings(); });

  /* ================= tiện ích ================= */
  let toastT;
  function toast(msg, ms = 2600) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
  }
  QH.toast = toast;
  const fmtVN = (lat, lng) => { const p = QH.toVN2000(lat, lng, settings.ktt); return { x: p.x.toFixed(3), y: p.y.toFixed(3) }; };
  function coordText(lat, lng, mode) {
    mode = mode || settings.coord;
    if (mode === 'vn') { const p = fmtVN(lat, lng); return `X: ${p.x}  Y: ${p.y}`; }
    if (mode === 'dms') return QH.dms(lat, 'N', 'S') + ' ' + QH.dms(lng, 'E', 'W');
    return lat.toFixed(6) + ', ' + lng.toFixed(6);
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/octet-stream' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const fmtDate = t => new Date(t).toLocaleString('vi-VN', { hour12: false });
  const norm = s => (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

  /* ================= thanh toạ độ ================= */
  const coordBar = $('#coordBar');
  let lastMouse = null;
  function updateCoordBar() {
    const ll = lastMouse || map.getCenter();
    const lab = settings.coord === 'vn' ? `VN-2000 KTT ${settings.ktt}° ` : 'WGS84 ';
    coordBar.textContent = lab + coordText(ll.lat, ll.lng) + `  z${map.getZoom()}`;
  }
  map.on('mousemove', e => { lastMouse = e.latlng; updateCoordBar(); });
  map.on('move', () => { if (!lastMouse || L.Browser.mobile) { lastMouse = null; updateCoordBar(); } });
  map.on('mouseout', () => { lastMouse = null; updateCoordBar(); });
  coordBar.onclick = () => {
    const order = ['vn', 'dd', 'dms']; settings.coord = order[(order.indexOf(settings.coord) + 1) % 3];
    $('#selCoord').value = settings.coord; saveSettings(); updateCoordBar();
  };

  /* ================= bảng điều khiển ================= */
  function openPanel(tab) {
    $('#panel').classList.add('open'); $('#panel').setAttribute('aria-hidden', 'false'); $('#scrim').hidden = false;
    if (tab) selectTab(tab);
  }
  function closePanel() { $('#panel').classList.remove('open'); $('#panel').setAttribute('aria-hidden', 'true'); $('#scrim').hidden = true; }
  function selectTab(t) {
    $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $$('.tab').forEach(d => d.hidden = d.id !== 'tab-' + t);
    if (t === 'settings') showStorage();
  }
  $('#btnMenu').onclick = () => openPanel();
  $('#btnLayers').onclick = () => openPanel('layers');
  $('#btnClosePanel').onclick = closePanel;
  $('#scrim').onclick = closePanel;
  $$('.tabs button').forEach(b => b.onclick = () => selectTab(b.dataset.tab));

  /* ================= quản lý lớp ================= */
  const entries = [];          // thứ tự: phần tử đầu nằm trên cùng
  const ICON = {
    zoom: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 8v6M8 11h6"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
    legend: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
    del: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    kmz: '<svg viewBox="0 0 24 24"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 19h16"/></svg>'
  };

  function renderLayers() {
    const groups = {};
    entries.forEach(e => (groups[e.group] = groups[e.group] || []).push(e));
    const box = $('#layerList');
    box.innerHTML = Object.entries(groups).map(([g, list]) => `<div class="group-title">${esc(g)}</div>` + list.map(e => `
      <div class="layer ${e.loading ? 'loading' : ''}" data-id="${e.id}">
        <div class="top">
          <input type="checkbox" ${e.visible ? 'checked' : ''} aria-label="Bật/tắt ${esc(e.name)}">
          <div class="name">${esc(e.name)}<small>${e.loading ? 'Đang mở…' : esc(e.info || '')}</small></div>
          <div class="acts">
            ${e.layer && e.layer.legends.length ? `<button data-a="legend" title="Chú dẫn">${ICON.legend}</button>` : ''}
            <button data-a="zoom" title="Phóng tới lớp">${ICON.zoom}</button>
            <button data-a="up" title="Đưa lên trên">${ICON.up}</button>
            <button data-a="down" title="Đưa xuống dưới">${ICON.down}</button>
            ${e.kind === 'user' && e.dxf ? `<button data-a="kmz" title="Xuất KML">${ICON.kmz}</button>` : ''}
            ${e.kind === 'user' ? `<button data-a="del" title="Xoá khỏi Dự án">${ICON.del}</button>` : ''}
          </div>
        </div>
        <div class="op">Độ trong <input type="range" min="0" max="1" step="0.05" value="${e.opacity}"></div>
      </div>`).join('')).join('') || '<p class="hint">Chưa có lớp nào. Bấm “Mở file bản đồ…”.</p>';
  }

  $('#layerList').addEventListener('change', e => {
    const el = e.target.closest('.layer'); if (!el) return;
    const en = entries.find(x => x.id === el.dataset.id);
    if (e.target.type === 'checkbox') setVisible(en, e.target.checked, true);
  });
  $('#layerList').addEventListener('input', e => {
    if (e.target.type !== 'range') return;
    const en = entries.find(x => x.id === e.target.closest('.layer').dataset.id);
    en.opacity = +e.target.value; if (en.layer) en.layer.setOpacity(en.opacity); persistEntry(en);
  });
  $('#layerList').addEventListener('click', async e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const en = entries.find(x => x.id === b.closest('.layer').dataset.id);
    const i = entries.indexOf(en);
    switch (b.dataset.a) {
      case 'zoom':
        if (!en.layer) await setVisible(en, true, true);
        if (en.layer && en.layer.getBounds()) { map.fitBounds(en.layer.getBounds(), { maxZoom: 18 }); closePanelIfMobile(); }
        break;
      case 'up': if (i > 0) { entries.splice(i, 1); entries.splice(i - 1, 0, en); reorder(); } break;
      case 'down': if (i < entries.length - 1) { entries.splice(i, 1); entries.splice(i + 1, 0, en); reorder(); } break;
      case 'legend': showLegend(en); closePanelIfMobile(); break;
      case 'kmz': download(en.name.replace(/\.\w+$/, '') + '.kml', featuresToKml(en), 'application/vnd.google-earth.kml+xml'); break;
      case 'del':
        if (!confirm('Xoá “' + en.name + '” khỏi Dự án trên máy này?')) return;
        if (en.layer) en.layer.dispose();
        entries.splice(i, 1); await QH.store.del('files', en.fileId); renderLayers(); refreshLegendBtn(); break;
    }
  });
  const closePanelIfMobile = () => { if (innerWidth < 900) closePanel(); };

  function reorder() {
    const n = entries.length;
    entries.forEach((e, i) => { e.order = i; if (e.layer) e.layer.setZIndex(401 + (n - i)); });
    entries.filter(e => e.kind === 'user').forEach(persistEntry);
    QH.store.setKV('order', entries.map(e => e.id)).catch(() => {});
    renderLayers();
  }

  async function ensureLoaded(en) {
    if (en.layer) return en.layer;
    if (en._p) return en._p;
    en.loading = true; renderLayers();
    en._p = (async () => {
      try {
        let lyr;
        const opts = { name: en.name, opacity: en.opacity, labelMinZoom: settings.labelZoom };
        if (en.kind === 'catalog') {
          if (location.protocol === 'file:') throw new Error('Lớp có sẵn chỉ mở được khi chạy qua máy chủ web (xem hướng dẫn MoBanDo.bat)');
          lyr = await QH.openUrl(en.url, en.type, opts);
        } else {
          const rec = await QH.store.get('files', en.fileId);
          lyr = await openBlob(rec.blob, rec.name, rec.dxf, opts);
        }
        en.layer = lyr;
        const nf = lyr.features.length, ng = lyr._grounds.length;
        en.info = en.info || [ng ? ng + ' ảnh' : '', nf ? nf.toLocaleString('vi-VN') + ' đối tượng' : ''].filter(Boolean).join(', ');
        return lyr;
      } catch (err) {
        console.error(err); toast('Không mở được “' + en.name + '”: ' + err.message, 5000);
        en.visible = false; throw err;
      } finally { en.loading = false; en._p = null; reorder(); refreshLegendBtn(); }
    })();
    return en._p;
  }

  async function setVisible(en, on, user) {
    en.visible = on;
    if (on) {
      try { await ensureLoaded(en); } catch (e) { renderLayers(); return; }
      if (en.visible && !map.hasLayer(en.layer)) {
        en.layer.addTo(map);
        if (user && en.layer.getBounds() && !map.getBounds().intersects(en.layer.getBounds())) map.fitBounds(en.layer.getBounds(), { maxZoom: 17 });
      }
    } else if (en.layer && map.hasLayer(en.layer)) map.removeLayer(en.layer);
    persistEntry(en); refreshLegendBtn(); snap.dirty = true;
    renderLayers();
  }

  function persistEntry(en) {
    if (en.kind === 'user') QH.store.get('files', en.fileId).then(r => { if (r) { r.visible = en.visible; r.opacity = en.opacity; r.order = en.order; QH.store.put('files', r); } });
    else { const st = JSON.parse(localStorage.getItem('qhmap.catalog') || '{}'); st[en.id] = { v: en.visible, o: en.opacity }; localStorage.setItem('qhmap.catalog', JSON.stringify(st)); }
  }

  /* ----- mở file ----- */
  function featureLayer(features, name) {
    const lyr = new QH.KmlLayer(new QH.ZipSource(new JSZip()), { name, labelMinZoom: settings.labelZoom });
    lyr.doc = { tree: { type: 'folder', children: [] }, features, legends: [], name };
    lyr.features = features; lyr.legends = []; lyr.name = name;
    lyr._computeBounds();
    return lyr;
  }

  function geojsonToFeatures(gj) {
    const out = [];
    const feats = gj.type === 'FeatureCollection' ? gj.features : gj.type === 'Feature' ? [gj] : [{ type: 'Feature', geometry: gj, properties: {} }];
    const ll = c => [c[1], c[0]];
    for (const f of feats) {
      const p = f.properties || {}, geoms = [];
      const walk = g => {
        if (!g) return;
        switch (g.type) {
          case 'Point': geoms.push({ t: 'point', c: ll(g.coordinates) }); break;
          case 'MultiPoint': g.coordinates.forEach(c => geoms.push({ t: 'point', c: ll(c) })); break;
          case 'LineString': geoms.push({ t: 'line', c: g.coordinates.map(ll) }); break;
          case 'MultiLineString': g.coordinates.forEach(l => geoms.push({ t: 'line', c: l.map(ll) })); break;
          case 'Polygon': geoms.push({ t: 'poly', c: g.coordinates.map(r => r.map(ll)) }); break;
          case 'MultiPolygon': g.coordinates.forEach(pg => geoms.push({ t: 'poly', c: pg.map(r => r.map(ll)) })); break;
          case 'GeometryCollection': g.geometries.forEach(walk); break;
        }
      };
      walk(f.geometry);
      if (!geoms.length) continue;
      const stroke = p.stroke || '#ff6d00', fill = p.fill || stroke;
      out.push({
        name: p.name || p.ten || p.Name || p.TEN || '', description: p.description || '', props: p, geoms, visible: true,
        style: { line: { color: stroke, opacity: p['stroke-opacity'] != null ? +p['stroke-opacity'] : 1, width: p['stroke-width'] || 2 }, poly: { color: fill, opacity: p['fill-opacity'] != null ? +p['fill-opacity'] : .2, fill: true, outline: true } }
      });
    }
    return out;
  }

  async function openBlob(blob, name, dxfOpt, opts) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (ext === 'dxf') {
      const buf = await blob.arrayBuffer();
      const text = QH.decodeDxf(buf);
      const ents = QH.parseDxf(text);
      const o = dxfOpt || { crs: 'vn3', ktt: settings.ktt };
      const toLL = o.crs === 'wgs' ? (p => [p[1], p[0]]) : (p => QH.fromVN2000(p[1], p[0], o.ktt, o.crs === 'vn6' ? 6 : 3));
      const feats = QH.dxfToFeatures(ents, toLL, QH.dxfLayerColors(text));
      if (!feats.length) throw new Error('Không đọc được đối tượng nào trong DXF (chỉ hỗ trợ LINE, POLYLINE, LWPOLYLINE, CIRCLE, ARC, POINT, TEXT, MTEXT)');
      return featureLayer(feats, name);
    }
    if (ext === 'geojson' || ext === 'json') return featureLayer(geojsonToFeatures(JSON.parse(await blob.text())), name);
    if (ext === 'dwg' || ext === 'dgn') throw new Error('Chưa đọc trực tiếp được ' + ext.toUpperCase() + '. Hãy lưu thành DXF trong AutoCAD/MicroStation (Save As/Export DXF) rồi mở lại.');
    const lyr = await QH.openKmzBlob(blob, opts);
    return lyr;
  }

  function askDxf(name, blob) {
    return new Promise(async res => {
      const dlg = $('#dxfDlg');
      const head = new TextDecoder('latin1').decode(await blob.slice(0, 400000).arrayBuffer());
      const m = head.match(/\$EXTMIN[\s\S]*?\n\s*10\r?\n\s*([-\d.eE+]+)[\s\S]*?\n\s*20\r?\n\s*([-\d.eE+]+)/);
      let info = 'File: ' + name + '.';
      if (m) {
        const x = +m[1], y = +m[2];
        info += ` Góc dưới trái bản vẽ: X(Đông)=${x.toFixed(2)}, Y(Bắc)=${y.toFixed(2)}.`;
        $('#dxfCrs').value = Math.abs(x) <= 180 && Math.abs(y) <= 90 ? 'wgs' : 'vn3';
      }
      $('#dxfInfo').textContent = info + ' Bản vẽ VN-2000 cần chọn đúng kinh tuyến trục của tỉnh lập bản đồ.';
      $('#dxfKtt').value = String(settings.ktt);
      dlg.onclose = () => res(dlg.returnValue === 'ok' ? { crs: $('#dxfCrs').value, ktt: +$('#dxfKtt').value } : null);
      dlg.showModal();
    });
  }

  async function addFiles(files) {
    let first = true;
    for (const file of files) {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      if (!['kmz', 'kml', 'dxf', 'geojson', 'json', 'dwg', 'dgn'].includes(ext)) { toast('Không hỗ trợ định dạng .' + ext); continue; }
      if (ext === 'dwg' || ext === 'dgn') { toast('File ' + ext.toUpperCase() + ': hãy xuất sang DXF trong AutoCAD/MicroStation rồi mở lại.', 6000); continue; }
      let dxf = null;
      if (ext === 'dxf') { dxf = await askDxf(file.name, file); if (!dxf) continue; }
      const rec = { id: QH.uid(), name: file.name, size: file.size, added: Date.now(), blob: file, dxf, visible: true, opacity: 1, order: -1 };
      try { await QH.store.put('files', rec); QH.store.persist(); }
      catch (e) { toast('Không lưu được vào Dự án (bộ nhớ đầy?) – vẫn mở tạm thời.', 5000); rec._temp = true; }
      const en = { id: 'u_' + rec.id, fileId: rec.id, kind: 'user', name: file.name, group: 'Dự án của tôi (lưu trên máy)', visible: false, opacity: 1, dxf: !!dxf, info: (file.size / 1048576).toFixed(1) + ' MB' };
      if (rec._temp) { en.kind = 'temp'; en._blob = file; }
      entries.unshift(en);
      reorder();
      if (rec._temp) {
        en.layer = await openBlob(file, file.name, dxf, { name: file.name, opacity: 1 }); en.visible = true; en.layer.addTo(map);
      } else await setVisible(en, true, false);
      if (first && en.layer && en.layer.getBounds()) { map.fitBounds(en.layer.getBounds(), { maxZoom: 17 }); first = false; }
    }
    closePanelIfMobile();
  }
  $('#fileInput').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };

  // kéo thả
  ['dragenter', 'dragover'].forEach(t => document.addEventListener(t, e => { e.preventDefault(); document.body.classList.add('dragging'); }));
  ['dragleave', 'drop'].forEach(t => document.addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || e.target === document.documentElement || !e.relatedTarget) document.body.classList.remove('dragging'); }));
  document.addEventListener('drop', e => { if (e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]); });

  function featuresToKml(en) {
    const items = [];
    for (const f of en.layer.features) for (const g of f.geoms) {
      const col = (f.style.line && f.style.line.color) || (f.style.label && f.style.label.color) || '#ff0000';
      items.push({ t: g.t === 'poly' ? 'line' : g.t, c: g.t === 'poly' ? g.c[0] : g.c, name: f.name, color: /^#[0-9a-f]{6}$/i.test(col) ? col : '#ff0000', width: 1.5 });
    }
    return QH.toKml(en.name, items);
  }

  /* ----- khởi tạo danh sách lớp ----- */
  async function initLayers() {
    const st = JSON.parse(localStorage.getItem('qhmap.catalog') || '{}');
    (window.QH_CATALOG || []).forEach(c => entries.push({
      id: 'c_' + c.id, kind: 'catalog', name: c.name, group: c.group || 'Bản đồ có sẵn', url: c.url, type: c.type,
      visible: st['c_' + c.id] ? st['c_' + c.id].v : !!c.visible, opacity: st['c_' + c.id] ? st['c_' + c.id].o : (c.opacity == null ? 1 : c.opacity), info: c.description || ''
    }));
    try {
      const files = await QH.store.all('files');
      files.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).reverse().forEach(r => entries.unshift({
        id: 'u_' + r.id, fileId: r.id, kind: 'user', name: r.name, group: 'Dự án của tôi (lưu trên máy)', visible: !!r.visible, opacity: r.opacity ?? 1,
        dxf: !!r.dxf, info: (r.size / 1048576).toFixed(1) + ' MB'
      }));
      const order = await QH.store.getKV('order');
      if (order) entries.sort((a, b) => { const ia = order.indexOf(a.id), ib = order.indexOf(b.id); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib); });
    } catch (e) { console.warn(e); }
    reorder();
    for (const en of entries) if (en.visible) setVisible(en, true, false);
  }

  /* ================= chú dẫn ================= */
  function legendEntries() { return entries.filter(e => e.visible && e.layer && e.layer.legends.length); }
  function refreshLegendBtn() { $('#btnLegend').hidden = !legendEntries().length; if ($('#legendBox').hidden === false && !legendEntries().length) $('#legendBox').hidden = true; }
  async function showLegend(en) {
    const list = [];
    for (const e of legendEntries().concat(en && !legendEntries().includes(en) ? [en] : [])) e.layer.legends.forEach((lg, i) => list.push({ e, lg, key: e.id + ':' + i }));
    if (!list.length) return;
    const sel = $('#legendSel');
    sel.innerHTML = list.map(x => `<option value="${x.key}">${esc(x.e.name)}${x.e.layer.legends.length > 1 ? ' – ' + esc(x.lg.name) : ''}</option>`).join('');
    const pick = async key => { const x = list.find(y => y.key === key); $('#legendImg').src = await x.e.layer.source.url(x.lg.href); };
    sel.onchange = () => pick(sel.value);
    const start = en ? list.find(x => x.e === en) : list[0];
    sel.value = start.key; await pick(start.key);
    $('#legendBox').hidden = false;
  }
  $('#btnLegend').onclick = () => { if ($('#legendBox').hidden) showLegend(); else $('#legendBox').hidden = true; };
  $('#legendClose').onclick = () => $('#legendBox').hidden = true;

  /* ================= popup điểm / đối tượng ================= */
  const popup = L.popup({ maxWidth: 360, autoPanPaddingTopLeft: [10, 70] });
  let tempPin = null;

  function coordRows(lat, lng) {
    const p = fmtVN(lat, lng);
    return `<tr><td>WGS84</td><td class="mono">${lat.toFixed(7)}, ${lng.toFixed(7)}<br>${QH.dms(lat, 'N', 'S')} ${QH.dms(lng, 'E', 'W')}</td></tr>
      <tr><td>VN-2000<br><small>KTT ${settings.ktt}°</small></td><td class="mono">X = ${p.x}<br>Y = ${p.y}</td></tr>`;
  }
  function actionBtns(lat, lng) {
    return `<div class="acts" data-lat="${lat}" data-lng="${lng}">
      <button data-a="mark" class="primary">Đánh dấu</button>
      <a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}" target="_blank" rel="noopener">Chỉ đường</a>
      <a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}" target="_blank" rel="noopener">Xem phố</a>
      <button data-a="share">Chia sẻ</button>
      <button data-a="copy">Sao chép</button>
      <button data-a="measure">Đo từ đây</button>
    </div>`;
  }

  function showPointPopup(ll) {
    popup.setLatLng(ll).setContent(`<div class="pp"><h3>Vị trí đã chọn</h3><table>${coordRows(ll.lat, ll.lng)}</table>${actionBtns(ll.lat, ll.lng)}</div>`).openOn(map);
  }

  function geomMeasureRows(f) {
    let rows = '';
    let area = 0, len = 0, perim = 0, hasPoly = false, hasLine = false;
    for (const g of f.geoms) {
      if (g.t === 'poly') {
        hasPoly = true;
        g.c.forEach((r, i) => { const m = QH.measure(r.map(c => L.latLng(c)), true, settings.ktt); area += i ? -m.area : m.area; if (!i) perim += m.perim; });
      } else if (g.t === 'line') {
        hasLine = true;
        const ring = g.c, closed = ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
        const m = QH.measure(ring.map(c => L.latLng(c)), false, settings.ktt); len += m.len;
        if (closed) area += QH.measure(ring.slice(0, -1).map(c => L.latLng(c)), true, settings.ktt).area;
      }
    }
    if (hasPoly || area > 0) rows += `<tr><td>Diện tích</td><td>${QH.fmtArea(area)}</td></tr>`;
    if (hasPoly) rows += `<tr><td>Chu vi</td><td>${QH.fmtLen(perim)}</td></tr>`;
    else if (hasLine) rows += `<tr><td>Chiều dài</td><td>${QH.fmtLen(len)}</td></tr>`;
    return rows;
  }

  QH.onFeatureClick = (f, e, layer) => {
    if (measure.on) { measure.add(e.latlng); return; }
    const props = Object.entries(f.props || {}).filter(([k, v]) => v != null && v !== '').map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('');
    const d = f.description && !/^(Text|PLine|Polyline|Polygon)_\d+$/i.test(f.description) ? `<div class="desc">${QH.sanitize(f.description)}</div>` : '';
    const ll = e.latlng;
    popup.setLatLng(ll).setContent(`<div class="pp"><h3>${esc(f.name || 'Đối tượng')}</h3><div class="hint">${esc(layer.name || '')}</div>${d}
      <table>${props}${geomMeasureRows(f)}${coordRows(ll.lat, ll.lng)}</table>${actionBtns(ll.lat, ll.lng)}</div>`).openOn(map);
  };

  map.on('click', e => {
    if (measure.on) { measure.add(e.latlng); return; }
    showPointPopup(e.latlng);
  });
  map.on('contextmenu', e => { if (!measure.on) showPointPopup(e.latlng); });

  document.addEventListener('click', async e => {
    const b = e.target.closest('.pp .acts button'); if (!b) return;
    const box = b.closest('.acts'); const lat = +box.dataset.lat, lng = +box.dataset.lng;
    if (b.dataset.a === 'mark') addMark(lat, lng);
    if (b.dataset.a === 'copy') copyText(`${lat.toFixed(7)}, ${lng.toFixed(7)} | VN-2000 KTT ${settings.ktt}: X=${fmtVN(lat, lng).x} Y=${fmtVN(lat, lng).y}`);
    if (b.dataset.a === 'share') shareLocation(lat, lng);
    if (b.dataset.a === 'measure') { map.closePopup(); measure.start(); measure.add(L.latLng(lat, lng)); }
  });

  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); toast('Đã sao chép'); }
    catch (e) { prompt('Sao chép nội dung:', t); }
  }
  function appLink(lat, lng, z) {
    if (!/^https?:/.test(location.protocol) || /^(localhost|127\.)/.test(location.hostname)) return null;
    return location.origin + location.pathname + `?p=${lat.toFixed(7)},${lng.toFixed(7)}&z=${z || 18}`;
  }
  async function shareLocation(lat, lng, title) {
    const g = `https://maps.google.com/?q=${lat.toFixed(7)},${lng.toFixed(7)}`;
    const app = appLink(lat, lng);
    const text = `${title || 'Vị trí'}: ${lat.toFixed(7)}, ${lng.toFixed(7)}\nVN-2000 (KTT ${settings.ktt}°): X=${fmtVN(lat, lng).x}, Y=${fmtVN(lat, lng).y}\nGoogle Maps: ${g}` + (app ? `\nQH Map: ${app}` : '');
    if (navigator.share) { try { await navigator.share({ title: title || 'Vị trí', text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    copyText(text);
  }

  /* ================= GPS ================= */
  const gps = { state: 0, watch: null, marker: null, circle: null, last: null, heading: null, listeners: [] };
  function gpsIcon() {
    return L.divIcon({ className: '', html: '<div class="gps-wrap"><div class="gps-cone"></div><div class="gps-dot"></div></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
  }
  function setGpsState(s) {
    gps.state = s;
    const b = $('#btnGps'); b.classList.toggle('on', s === 1); b.classList.toggle('follow', s === 2);
    b.title = ['Vị trí của tôi', 'Đang định vị – bấm để bám theo', 'Đang bám theo – bấm để tắt'][s];
  }
  function startGps(onFix) {
    if (!('geolocation' in navigator)) { toast('Thiết bị không hỗ trợ định vị'); return false; }
    if (!window.isSecureContext) toast('Định vị cần mở qua https hoặc localhost', 5000);
    if (gps.watch == null) {
      gps.watch = navigator.geolocation.watchPosition(onPos, err => {
        toast(err.code === 1 ? 'Bạn chưa cho phép truy cập vị trí. Mở bằng Chrome/Safari và cho phép Vị trí.' : 'Chưa lấy được vị trí: ' + err.message, 5000);
        if (err.code === 1) stopGps();
      }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
      enableCompass();
    }
    if (onFix) gps.listeners.push(onFix);
    return true;
  }
  function stopGps() {
    if (track.rec) { toast('Đang ghi hành trình – dừng ghi trước khi tắt định vị'); setGpsState(1); return; }
    if (gps.watch != null) navigator.geolocation.clearWatch(gps.watch);
    gps.watch = null;
    if (gps.marker) { map.removeLayer(gps.marker); map.removeLayer(gps.circle); gps.marker = gps.circle = null; }
    setGpsState(0);
  }
  function onPos(pos) {
    const c = pos.coords, ll = L.latLng(c.latitude, c.longitude);
    gps.last = { ll, acc: c.accuracy, t: pos.timestamp, speed: c.speed, heading: c.heading };
    if (!gps.marker) {
      gps.circle = L.circle(ll, { radius: c.accuracy, color: '#1e88e5', weight: 1, fillOpacity: .12, interactive: false }).addTo(map);
      gps.marker = L.marker(ll, { icon: gpsIcon(), zIndexOffset: 1000 }).addTo(map);
      gps.marker.on('click', () => {
        const l = gps.last.ll;
        popup.setLatLng(l).setContent(`<div class="pp"><h3>Vị trí của tôi</h3><div class="hint">Sai số ±${Math.round(gps.last.acc)} m</div><table>${coordRows(l.lat, l.lng)}</table>${actionBtns(l.lat, l.lng)}</div>`).openOn(map);
      });
      map.setView(ll, Math.max(map.getZoom(), 17));
    } else { gps.marker.setLatLng(ll); gps.circle.setLatLng(ll).setRadius(c.accuracy); }
    if (c.heading != null && !isNaN(c.heading) && c.speed > 1) setHeading(c.heading);
    if (gps.state === 2) map.panTo(ll, { animate: true });
    gps.listeners.forEach(f => f(gps.last));
  }
  function setHeading(h) {
    gps.heading = h;
    const el = gps.marker && gps.marker.getElement(); if (!el) return;
    const w = el.querySelector('.gps-wrap'); w.classList.add('heading');
    w.querySelector('.gps-cone').style.transform = `rotate(${h}deg)`;
  }
  function enableCompass() {
    const handler = e => {
      let h = e.webkitCompassHeading != null ? e.webkitCompassHeading : (e.absolute && e.alpha != null ? 360 - e.alpha : null);
      if (h != null) { const so = (screen.orientation && screen.orientation.angle) || 0; setHeading((h + so) % 360); }
    };
    const add = () => { window.addEventListener('deviceorientationabsolute', handler); window.addEventListener('deviceorientation', handler); };
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function')
      DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') add(); }).catch(() => {});
    else add();
  }
  $('#btnGps').onclick = () => {
    if (gps.state === 0) { if (startGps()) { setGpsState(1); if (gps.last) map.setView(gps.last.ll, Math.max(map.getZoom(), 17)); } }
    else if (gps.state === 1) { setGpsState(2); if (gps.last) map.panTo(gps.last.ll); }
    else stopGps();
  };
  map.on('dragstart', () => { if (gps.state === 2) setGpsState(1); });

  /* ================= bắt điểm ================= */
  const snap = {
    dirty: true, grid: null, cell: 0.004,
    build() {
      const grid = new Map(), cs = this.cell;
      const put = (i, j, s) => { const k = i + ',' + j; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(s); };
      const addSeg = (a, b) => {
        if (!b) { put(Math.floor(a[1] / cs), Math.floor(a[0] / cs), [a, null]); return; }
        const i0 = Math.floor(Math.min(a[1], b[1]) / cs), i1 = Math.floor(Math.max(a[1], b[1]) / cs);
        const j0 = Math.floor(Math.min(a[0], b[0]) / cs), j1 = Math.floor(Math.max(a[0], b[0]) / cs);
        if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) return;
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) put(i, j, [a, b]);
      };
      for (const en of entries) if (en.visible && en.layer && map.hasLayer(en.layer)) en.layer.eachSegment(addSeg);
      marks.forEach(m => addSeg([m.lat, m.lng], null));
      this.grid = grid; this.dirty = false;
    },
    find(ll, tolPx = 16) {
      if (this.dirty || !this.grid) this.build();
      const cs = this.cell, p = map.latLngToContainerPoint(ll);
      const d = map.containerPointToLatLng([p.x + tolPx, p.y + tolPx]);
      const dl = Math.abs(d.lng - ll.lng), dp = Math.abs(d.lat - ll.lat);
      const seen = new Set();
      let best = null;
      const consider = (c, kind, rank) => {
        const q = map.latLngToContainerPoint(c), dist = q.distanceTo(p);
        if (dist <= tolPx && (!best || rank < best.rank || (rank === best.rank && dist < best.dist))) best = { ll: L.latLng(c[0], c[1]), kind, rank, dist };
      };
      const extra = measure.pts.map(x => [[x.lat, x.lng], null]);
      const cand = [];
      for (let i = Math.floor((ll.lng - dl) / cs); i <= Math.floor((ll.lng + dl) / cs); i++)
        for (let j = Math.floor((ll.lat - dp) / cs); j <= Math.floor((ll.lat + dp) / cs); j++) {
          const a = this.grid.get(i + ',' + j); if (a) cand.push(...a);
        }
      for (const s of cand.concat(extra)) {
        if (seen.has(s)) continue; seen.add(s);
        const [a, b] = s;
        consider(a, 'end', 0); if (!b) continue;
        consider(b, 'end', 0);
        consider([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 'mid', 1);
        const pa = map.latLngToContainerPoint(a), pb = map.latLngToContainerPoint(b);
        const vx = pb.x - pa.x, vy = pb.y - pa.y, L2 = vx * vx + vy * vy;
        if (L2 > 0) {
          const t = Math.max(0, Math.min(1, ((p.x - pa.x) * vx + (p.y - pa.y) * vy) / L2));
          const q = map.containerPointToLatLng([pa.x + vx * t, pa.y + vy * t]);
          // nội suy chính xác theo toạ độ địa lý
          consider([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], 'near', 2);
          void q;
        }
      }
      return best;
    }
  };

  /* ================= đo đạc ================= */
  const measure = {
    on: false, mode: 'line', pts: [], group: L.layerGroup(), shape: null, preview: null, ind: null,
    start() {
      if (this.on) return;
      this.on = true; this.group.addTo(map);
      $('#measureBar').hidden = false; $('#btnMeasure').classList.add('on');
      $('#crosshair').hidden = !L.Browser.mobile;
      map.closePopup(); snap.dirty = true; this.render();
    },
    stop() {
      this.on = false; this.clear(); map.removeLayer(this.group);
      $('#measureBar').hidden = true; $('#btnMeasure').classList.remove('on'); $('#crosshair').hidden = true;
    },
    snapLL(ll) {
      if (!$('#chkSnap').checked) return ll;
      const s = snap.find(ll); return s ? s.ll : ll;
    },
    add(ll) { this.pts.push(this.snapLL(ll)); this.render(); },
    undo() { this.pts.pop(); this.render(); },
    clear() { this.pts = []; this.group.clearLayers(); this.shape = null; this.render(); },
    render() {
      this.group.clearLayers();
      const pts = this.pts, area = this.mode === 'area';
      if (pts.length >= 2) {
        this.shape = (area && pts.length >= 3 ? L.polygon(pts, { color: '#e53935', weight: 3, fillOpacity: .15, interactive: false })
          : L.polyline(pts, { color: '#e53935', weight: 3, interactive: false })).addTo(this.group);
      }
      const segs = pts.length < 60;
      pts.forEach((p, i) => {
        const m = L.marker(p, { draggable: true, icon: L.divIcon({ className: '', html: '<div class="m-vertex"></div>', iconSize: [12, 12], iconAnchor: [6, 6] }) });
        m.on('drag', e => { pts[i] = e.latlng; if (this.shape) this.shape.setLatLngs(pts); });
        m.on('dragend', e => { pts[i] = this.snapLL(e.target.getLatLng()); this.render(); });
        m.on('click', e => { L.DomEvent.stopPropagation(e); if (area && i === 0 && pts.length >= 3) toast('Đã khép vùng'); else this.add(p); });
        m.addTo(this.group);
        if (segs && i > 0) this.segLabel(pts[i - 1], p);
      });
      if (area && segs && pts.length >= 3) this.segLabel(pts[pts.length - 1], pts[0]);
      const out = $('#measureOut');
      if (!pts.length) { out.textContent = L.Browser.mobile ? 'Chạm lên bản đồ hoặc đưa dấu + vào điểm rồi bấm “+ Tâm”' : 'Bấm lên bản đồ để thêm điểm (có bắt điểm vào đỉnh, trung điểm, cạnh)'; return; }
      const m = QH.measure(pts, area, settings.ktt);
      out.textContent = area ? (pts.length >= 3 ? `Diện tích: ${QH.fmtArea(m.area)} · Chu vi: ${QH.fmtLen(m.perim)}` : 'Cần ít nhất 3 điểm')
        : `Chiều dài: ${QH.fmtLen(m.len)} · ${pts.length} điểm`;
    },
    segLabel(a, b) {
      const d = QH.measure([a, b], false, settings.ktt).len; if (d < 0.01) return;
      L.marker([(a.lat + b.lat) / 2, (a.lng + b.lng) / 2], { interactive: false, icon: L.divIcon({ className: '', html: `<span class="m-tip">${d.toFixed(2)} m</span>`, iconSize: null, iconAnchor: [20, 8] }) }).addTo(this.group);
    }
  };
  measure.group = L.layerGroup();
  $('#btnMeasure').onclick = () => measure.on ? measure.stop() : measure.start();
  $('#mClose').onclick = () => measure.stop();
  $('#mUndo').onclick = () => measure.undo();
  $('#mClear').onclick = () => measure.clear();
  $('#mCenter').onclick = () => measure.add(map.getCenter());
  $$('#measureBar .seg button').forEach(b => b.onclick = () => {
    $$('#measureBar .seg button').forEach(x => x.classList.toggle('on', x === b)); measure.mode = b.dataset.mode; measure.render();
  });
  $('#mSave').onclick = () => {
    const pts = measure.pts; if (pts.length < 2) return toast('Chưa có số đo để lưu');
    const area = measure.mode === 'area' && pts.length >= 3, m = QH.measure(pts, area, settings.ktt);
    const name = prompt('Tên đối tượng đo:', area ? 'Vùng ' + QH.fmtArea(m.area) : 'Đoạn ' + QH.fmtLen(m.len)); if (name == null) return;
    const kml = QH.toKml(name, [{ t: area ? 'poly' : 'line', c: pts.map(p => [p.lat, p.lng]), name, color: '#e53935', width: 3,
      description: area ? `Diện tích ${QH.fmtArea(m.area)}, chu vi ${QH.fmtLen(m.perim)} (VN-2000 KTT ${settings.ktt}°)` : `Chiều dài ${QH.fmtLen(m.len)} (VN-2000 KTT ${settings.ktt}°)` }]);
    const file = new File([kml], name.replace(/[\\/:*?"<>|]/g, '_') + '.kml', { type: 'application/vnd.google-earth.kml+xml' });
    addFiles([file]).then(() => toast('Đã lưu vào Dự án (có thể xuất từ trình duyệt)'));
    if (confirm('Tải file KML về máy?')) download(file.name, kml, file.type);
  };
  // điểm bắt khi rê chuột (máy tính)
  let snapInd = null;
  map.on('mousemove', e => {
    if (!measure.on || !$('#chkSnap').checked) { if (snapInd) { map.removeLayer(snapInd); snapInd = null; } return; }
    const s = snap.find(e.latlng);
    if (!s) { if (snapInd) { map.removeLayer(snapInd); snapInd = null; } return; }
    const icon = L.divIcon({ className: '', html: `<div class="snap-ind ${s.kind}"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
    if (!snapInd) snapInd = L.marker(s.ll, { icon, interactive: false }).addTo(map); else { snapInd.setLatLng(s.ll); snapInd.setIcon(icon); }
  });

  /* ================= đánh dấu ================= */
  let marks = [];
  const markLayer = L.layerGroup().addTo(map);
  const pinIcon = L.divIcon({ className: '', html: '<div class="mark-pin"></div>', iconSize: [26, 26], iconAnchor: [13, 26], popupAnchor: [0, -24] });
  function drawMarks() {
    markLayer.clearLayers();
    marks.forEach(m => {
      L.marker([m.lat, m.lng], { icon: pinIcon, title: m.name }).addTo(markLayer).on('click', e => {
        L.DomEvent.stopPropagation(e);
        if (measure.on) return measure.add(L.latLng(m.lat, m.lng));
        popup.setLatLng([m.lat, m.lng]).setContent(`<div class="pp"><h3>${esc(m.name)}</h3><div class="hint">${fmtDate(m.time)}${m.note ? ' · ' + esc(m.note) : ''}</div><table>${coordRows(m.lat, m.lng)}</table>${actionBtns(m.lat, m.lng)}</div>`).openOn(map);
      });
    });
    $('#markList').innerHTML = marks.length ? marks.slice().sort((a, b) => b.time - a.time).map(m => `
      <div class="item" data-id="${m.id}"><div class="name">${esc(m.name)}<small>${coordText(m.lat, m.lng)} · ${fmtDate(m.time)}</small></div>
      <button data-a="go">Xem</button><button data-a="share">Chia sẻ</button><button data-a="ren">Sửa</button><button data-a="del">Xoá</button></div>`).join('')
      : '<p class="hint">Chưa có điểm đánh dấu.</p>';
    snap.dirty = true;
  }
  async function addMark(lat, lng) {
    const name = prompt('Tên điểm đánh dấu:', 'Điểm ' + (marks.length + 1)); if (name == null) return;
    const m = { id: QH.uid(), lat, lng, name: name || 'Điểm', note: '', time: Date.now() };
    marks.push(m); await QH.store.put('marks', m).catch(() => toast('Không lưu được điểm')); drawMarks(); map.closePopup(); toast('Đã đánh dấu “' + m.name + '”');
  }
  $('#markList').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const m = marks.find(x => x.id === b.closest('.item').dataset.id);
    if (b.dataset.a === 'go') { map.setView([m.lat, m.lng], Math.max(17, map.getZoom())); closePanelIfMobile(); }
    if (b.dataset.a === 'share') shareLocation(m.lat, m.lng, m.name);
    if (b.dataset.a === 'ren') { const n = prompt('Tên mới:', m.name); if (n) { m.name = n; m.note = prompt('Ghi chú:', m.note || '') || ''; await QH.store.put('marks', m); drawMarks(); } }
    if (b.dataset.a === 'del' && confirm('Xoá điểm “' + m.name + '”?')) { marks = marks.filter(x => x !== m); await QH.store.del('marks', m.id); drawMarks(); }
  });
  $('#marksExport').onclick = () => {
    if (!marks.length) return toast('Chưa có điểm đánh dấu');
    download('Diem_danh_dau.kml', QH.toKml('Điểm đánh dấu QH Map', marks.map(m => ({ t: 'point', c: [m.lat, m.lng], name: m.name, description: m.note, color: '#0f5c55' }))), 'application/vnd.google-earth.kml+xml');
  };

  /* ================= hành trình ================= */
  const track = { rec: null, paused: false, line: null, shown: new Map(), wake: null, timer: null };
  const trackLen = pts => { let d = 0; for (let i = 1; i < pts.length; i++) d += map.distance(pts[i - 1], pts[i]); return d; };
  async function startTrack() {
    if (track.rec) return;
    if (!startGps(onTrackFix)) return;
    if (gps.state === 0) setGpsState(1);
    track.rec = { id: 'rec_' + QH.uid(), name: 'Hành trình ' + new Date().toLocaleString('vi-VN', { hour12: false }), start: Date.now(), pts: [] };
    track.paused = false; $('#tPause').textContent = 'Tạm dừng';
    track.line = L.polyline([], { color: '#ff6d00', weight: 4, interactive: false }).addTo(map);
    $('#trackBar').hidden = false; $('#btnTrack').classList.add('on'); closePanel();
    try { if ('wakeLock' in navigator) track.wake = await navigator.wakeLock.request('screen'); } catch (e) {}
    track.timer = setInterval(updateTrackBar, 1000); updateTrackBar();
  }
  function onTrackFix(fix) {
    const r = track.rec; if (!r || track.paused || fix.acc > 50) return;
    const last = r.pts[r.pts.length - 1];
    if (last && map.distance([last[0], last[1]], fix.ll) < Math.max(3, fix.acc / 3) && fix.t - last[2] < 30000) return;
    r.pts.push([+fix.ll.lat.toFixed(7), +fix.ll.lng.toFixed(7), fix.t, Math.round(fix.acc)]);
    track.line.addLatLng(fix.ll);
    if (r.pts.length % 10 === 0) QH.store.put('tracks', Object.assign({ draft: true }, r)).catch(() => {});
  }
  function updateTrackBar() {
    const r = track.rec; if (!r) return;
    const s = Math.round((Date.now() - r.start) / 1000);
    $('#trackOut').textContent = `${track.paused ? 'Tạm dừng' : 'Đang ghi'} · ${QH.fmtLen(trackLen(r.pts))} · ${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')} · ${r.pts.length} điểm`;
  }
  async function stopTrack() {
    const r = track.rec; if (!r) return;
    clearInterval(track.timer); gps.listeners = gps.listeners.filter(f => f !== onTrackFix);
    if (track.wake) { track.wake.release().catch(() => {}); track.wake = null; }
    map.removeLayer(track.line); track.rec = null;
    $('#trackBar').hidden = true; $('#btnTrack').classList.remove('on');
    if (r.pts.length < 2) { await QH.store.del('tracks', r.id).catch(() => {}); return toast('Hành trình quá ngắn, không lưu'); }
    r.name = prompt('Tên hành trình:', r.name) || r.name; r.end = Date.now(); delete r.draft;
    await QH.store.put('tracks', r); toast('Đã lưu hành trình'); loadTracks();
  }
  $('#tStart').onclick = startTrack;
  $('#btnTrack').onclick = () => track.rec ? ($('#trackBar').hidden = !$('#trackBar').hidden) : openPanel('tracks');
  $('#tStop').onclick = stopTrack;
  $('#tPause').onclick = () => { track.paused = !track.paused; $('#tPause').textContent = track.paused ? 'Tiếp tục' : 'Tạm dừng'; updateTrackBar(); };

  function gpx(r) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="QH Map" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(r.name)}</name><trkseg>\n` +
      r.pts.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}"><time>${new Date(p[2]).toISOString()}</time></trkpt>`).join('\n') + '\n</trkseg></trk></gpx>\n';
  }
  async function loadTracks() {
    const list = (await QH.store.all('tracks').catch(() => [])).sort((a, b) => b.start - a.start);
    $('#trackList').innerHTML = list.length ? list.map(r => `<div class="item" data-id="${r.id}"><div class="name">${esc(r.name)}${r.draft ? ' (chưa dừng)' : ''}
      <small>${QH.fmtLen(trackLen(r.pts))} · ${r.pts.length} điểm · ${fmtDate(r.start)}</small></div>
      <button data-a="show">${track.shown.has(r.id) ? 'Ẩn' : 'Xem'}</button><button data-a="gpx">GPX</button><button data-a="kml">KML</button><button data-a="del">Xoá</button></div>`).join('')
      : '<p class="hint">Chưa có hành trình nào.</p>';
    $('#trackList').onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      const r = list.find(x => x.id === b.closest('.item').dataset.id);
      const fn = r.name.replace(/[\\/:*?"<>|,]/g, '_');
      if (b.dataset.a === 'show') {
        if (track.shown.has(r.id)) { map.removeLayer(track.shown.get(r.id)); track.shown.delete(r.id); }
        else { const l = L.polyline(r.pts.map(p => [p[0], p[1]]), { color: '#8e24aa', weight: 4 }).addTo(map); track.shown.set(r.id, l); map.fitBounds(l.getBounds(), { maxZoom: 18 }); closePanelIfMobile(); }
        loadTracks();
      }
      if (b.dataset.a === 'gpx') download(fn + '.gpx', gpx(r), 'application/gpx+xml');
      if (b.dataset.a === 'kml') download(fn + '.kml', QH.toKml(r.name, [{ t: 'line', c: r.pts, name: r.name, color: '#8e24aa', width: 4 }]), 'application/vnd.google-earth.kml+xml');
      if (b.dataset.a === 'del' && confirm('Xoá “' + r.name + '”?')) { if (track.shown.has(r.id)) { map.removeLayer(track.shown.get(r.id)); track.shown.delete(r.id); } await QH.store.del('tracks', r.id); loadTracks(); }
    };
  }

  /* ================= tìm kiếm ================= */
  const sr = $('#searchResults');
  function showResults(items) {
    sr.innerHTML = items.length ? items.map((it, i) => `<li data-i="${i}">${esc(it.title)}<small>${esc(it.sub || '')}</small></li>`).join('') : '<li>Không tìm thấy kết quả</li>';
    sr.hidden = false;
    sr.onclick = e => {
      const li = e.target.closest('li[data-i]'); if (!li) return;
      const it = items[+li.dataset.i]; sr.hidden = true;
      if (it.bounds) map.fitBounds(it.bounds, { maxZoom: 18 }); else map.setView(it.ll, it.zoom || 17);
      if (it.ll && !it.bounds) dropPin(it.ll);
    };
  }
  function dropPin(ll) {
    if (tempPin) map.removeLayer(tempPin);
    tempPin = L.marker(ll).addTo(map).on('click', () => showPointPopup(ll));
    showPointPopup(L.latLng(ll));
  }
  function parseCoordInput(q) {
    const nums = (q.match(/-?\d+(?:[.,]\d+)?/g) || []).map(s => +s.replace(',', '.'));
    if (/[°'"]/.test(q)) {
      // độ phút giây: 10°22'30"N 106°30'15"E
      const parts = q.split(/[NnSsEeWw,;]\s*/).filter(Boolean).map(p => (p.match(/\d+(?:\.\d+)?/g) || []).map(Number));
      if (parts.length >= 2) {
        const dd = a => a[0] + (a[1] || 0) / 60 + (a[2] || 0) / 3600;
        return { ll: [dd(parts[0]), dd(parts[1])], sub: 'Toạ độ WGS84' };
      }
    }
    if (nums.length !== 2 || q.replace(/[\d\s.,;:\-XxYy=]/g, '').length > 0) return null;
    let [a, b] = nums;
    if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return { ll: [a, b], sub: 'Toạ độ WGS84 (vĩ độ, kinh độ)' };
    if (Math.abs(b) <= 90 && Math.abs(a) <= 180) return { ll: [b, a], sub: 'Toạ độ WGS84 (kinh độ, vĩ độ)' };
    if (a > 100000 && b > 100000) {
      const x = Math.max(a, b), y = Math.min(a, b);   // X (Bắc) ~ 1.000.000+, Y (Đông) ~ 500.000
      return { ll: QH.fromVN2000(x, y, settings.ktt), sub: `VN-2000 KTT ${settings.ktt}°: X=${x}, Y=${y}` };
    }
    return null;
  }
  $('#searchForm').onsubmit = async e => {
    e.preventDefault();
    const q = $('#searchInput').value.trim(); if (!q) return;
    $('#searchInput').blur();
    const c = parseCoordInput(q);
    if (c) { map.setView(c.ll, 18); dropPin(L.latLng(c.ll)); sr.hidden = true; return; }
    const nq = norm(q), items = [];
    for (const en of entries) if (en.layer) {
      for (const f of en.layer.features) {
        if (items.length >= 15) break;
        const hay = norm(f.name) + ' ' + norm(Object.values(f.props || {}).join(' '));
        if (hay.includes(nq)) {
          const g = f.geoms[0];
          const b = g.t === 'point' ? null : L.latLngBounds(g.t === 'poly' ? g.c[0] : g.c);
          items.push({ title: f.name || '(không tên)', sub: en.name, ll: g.t === 'point' ? g.c : b.getCenter(), bounds: b });
        }
      }
    }
    for (const m of marks) if (norm(m.name).includes(nq)) items.push({ title: m.name, sub: 'Điểm đánh dấu', ll: [m.lat, m.lng] });
    showResults(items.concat([{ title: 'Đang tìm trên OpenStreetMap…', sub: '' }]));
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=vn&accept-language=vi&q=' + encodeURIComponent(q));
      const js = await r.json();
      js.forEach(x => items.push({ title: x.name || x.display_name.split(',')[0], sub: x.display_name, ll: [+x.lat, +x.lon], zoom: 16 }));
    } catch (err) { /* ngoại tuyến */ }
    showResults(items);
  };
  $('#searchInput').addEventListener('input', () => { if (!$('#searchInput').value) sr.hidden = true; });
  map.on('click', () => { sr.hidden = true; });

  /* ================= toàn màn hình, cài đặt ================= */
  $('#btnFull').onclick = () => {
    const d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else {
      const el = d.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen;
      if (f) f.call(el); else toast('Trên iPhone: bấm Chia sẻ → “Thêm vào MH chính” để mở toàn màn hình');
    }
  };
  {
    const byK = new Map();
    QH.KTT.forEach(([n, k]) => byK.set(k, (byK.get(k) || []).concat(n)));
    $('#selKtt').innerHTML = $('#dxfKtt').innerHTML = [...byK.entries()].sort((a, b) => a[0] - b[0])
      .map(([k, ns]) => `<option value="${k}">${k}° – ${ns.join(', ')}</option>`).join('');
  }
  $('#selKtt').value = String(settings.ktt);
  $('#selKtt').onchange = e => { settings.ktt = +e.target.value; saveSettings(); updateCoordBar(); measure.render(); toast('Đã đổi KTT ' + settings.ktt + '°'); };
  $('#selCoord').value = settings.coord;
  $('#selCoord').onchange = e => { settings.coord = e.target.value; saveSettings(); updateCoordBar(); drawMarks(); };
  $('#inLabelZoom').value = settings.labelZoom;
  $('#inLabelZoom').onchange = e => { settings.labelZoom = +e.target.value || 13; saveSettings(); entries.forEach(en => { if (en.layer) { en.layer.opts.labelMinZoom = settings.labelZoom; en.layer._update(); } }); };
  $('#btnSaveBase').onclick = () => {
    const u = $('#inCustomBase').value.trim();
    if (!/^https:\/\/.+\{z\}.+\{x\}.+\{y\}|^https:\/\/.+\{z\}.+\{y\}.+\{x\}/.test(u)) return toast('URL cần có dạng https://…/{z}/{x}/{y}…');
    settings.customBases.push(u); saveSettings();
    const id = 'custom' + (settings.customBases.length - 1);
    BASES[id] = { name: 'Tuỳ chọn ' + settings.customBases.length + ': ' + u.replace(/^https?:\/\//, '').slice(0, 40), layers: [[u, { maxNativeZoom: 20 }]] };
    setBase(id); $('#inCustomBase').value = ''; toast('Đã thêm bản đồ nền');
  };
  async function showStorage() {
    const u = await QH.store.usage();
    const files = await QH.store.all('files').catch(() => []);
    $('#storageInfo').textContent = `${files.length} file trong Dự án` + (u ? ` · đã dùng ${(u.usage / 1048576).toFixed(1)} MB / khả dụng ~${(u.quota / 1073741824).toFixed(1)} GB` : '');
  }
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#btnInstall').hidden = false; });
  $('#btnInstall').onclick = async () => { if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#btnInstall').hidden = true; } };

  /* ================= khởi động ================= */
  (async function boot() {
    updateCoordBar();
    try { marks = await QH.store.all('marks'); } catch (e) { marks = []; }
    drawMarks();
    loadTracks();
    await initLayers();
    const qs = new URLSearchParams(location.search);
    if (qs.get('p')) {
      const [a, b] = qs.get('p').split(',').map(Number);
      if (isFinite(a) && isFinite(b)) { map.setView([a, b], +qs.get('z') || 18); dropPin(L.latLng(a, b)); }
    }
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (/Zalo|FBAN|FBAV/i.test(navigator.userAgent)) toast('Nên mở bằng Chrome/Safari (bấm ⋮ → Mở bằng trình duyệt) để định vị ổn định hơn', 7000);
  })();
})();
