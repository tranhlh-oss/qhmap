# QH Map – Xem bản đồ quy hoạch trên điện thoại và máy tính

Ứng dụng web tĩnh (không cần cài đặt, không cần máy chủ CSDL) để xem bản đồ quy hoạch dạng **KMZ/KML** chồng lên ảnh vệ tinh,
định vị GPS tại thực địa, đo đạc theo **VN-2000** và đọc bản vẽ **DXF** (AutoCAD/MicroStation).

## Tính năng

| Nhóm | Chức năng |
|---|---|
| Mở bản đồ | KMZ/KML (GroundOverlay, `gx:LatLonQuad`, ảnh xoay, Region/Lod **super-overlay**, NetworkLink, ScreenOverlay chú dẫn), Placemark điểm/đường/vùng theo Style/StyleMap, DXF, GeoJSON. Kéo thả file vào bản đồ. |
| File rất nặng | Super-overlay chỉ giải mã/tải các tile đang nhìn thấy theo mức zoom, nên mở được KMZ hàng chục–hàng trăm MB trên điện thoại cấu hình thấp. |
| Dự án | File đã mở được lưu trong bộ nhớ trình duyệt (IndexedDB) trên máy đó; lần sau mở web là có lại, không cần chọn file. |
| Lớp | Bật/tắt, độ trong suốt, thứ tự trên/dưới, phóng tới lớp, xem chú dẫn. Bản đồ nền: OSM, ảnh vệ tinh Esri, vệ tinh + tên đường, nền sáng, hoặc URL XYZ tuỳ chọn. |
| Định vị | GPS, vòng sai số, hướng la bàn, chế độ bám theo. |
| Thông tin điểm | Chạm bản đồ: toạ độ WGS84 (độ thập phân, độ-phút-giây) và VN-2000 (X, Y theo KTT tỉnh); Đánh dấu, Chỉ đường, Xem phố (Google Maps), Chia sẻ vị trí, Sao chép. |
| Đối tượng | Chạm đối tượng: tên, mô tả, thuộc tính, diện tích/chu vi/chiều dài tính trên mặt phẳng VN-2000. |
| Đo đạc | Đo khoảng cách, diện tích; **bắt điểm** vào đỉnh, trung điểm, cạnh (như Osnap AutoCAD); dấu + ở tâm màn hình để chấm chính xác trên điện thoại; hiện chiều dài từng cạnh; lưu kết quả thành KML. |
| Hành trình | Ghi đường đi, tạm dừng, lưu, xem lại, xuất GPX/KML. |
| Tìm kiếm | Tên đối tượng trong các lớp đã mở, điểm đánh dấu, toạ độ WGS84 hoặc VN-2000 (`1145250 592850`), địa danh (OpenStreetMap). |
| CAD | DXF hệ VN-2000 (múi 3°/6°, chọn KTT) hoặc WGS84 → hiển thị và xuất KML để mở trên Google Earth. DWG/DGN cần lưu sang DXF trước. |
| Khác | Toàn màn hình, cài lên màn hình chính (PWA), chạy ngoại tuyến phần đã xem. |

Tham số chuyển đổi WGS84 ↔ VN-2000 theo QĐ 05/2007/QĐ-BTNMT; KTT múi 3° các tỉnh theo TT 973/2001/TT-TCĐC (danh mục tỉnh **trước** sắp xếp
năm 2025, vì bản đồ lập trước đó vẫn dùng KTT tỉnh cũ – luôn kiểm tra KTT ghi trên bản đồ).

## Chạy trên máy tính

1. Tải mã nguồn (Code → Download ZIP) hoặc `git clone`, giải nén.
2. Bấm đúp **`MoBanDo.bat`** (cần Python/Anaconda). Trình duyệt mở `http://localhost:8000`.
   - Cũng có thể mở trực tiếp `index.html`, nhưng khi đó chỉ mở được file KMZ chọn từ máy; các lớp có sẵn trong `data/` cần chạy qua `MoBanDo.bat`.

## Đưa lên điện thoại

Định vị GPS trên trình duyệt chỉ chạy qua **https**. Repo này để private nên GitHub Pages bản miễn phí không dùng được; các cách:

- Nâng cấp GitHub Pro rồi bật Pages (Settings → Pages → Branch `main`). Lưu ý: trang Pages vẫn xem được công khai qua đường link.
- Hoặc kết nối repo private với Cloudflare Pages / Netlify (miễn phí, có https, trang cũng xem được qua đường link).
- Hoặc chỉ đẩy phần mã nguồn (không có thư mục `data/`) lên một repo public riêng; người dùng tự mở file KMZ trên điện thoại, file được lưu vào Dự án.

Trên điện thoại: mở bằng Chrome/Safari (không mở trong Zalo), cho phép Vị trí, rồi ⋮ → *Thêm vào màn hình chính*.

## Thêm/cập nhật lớp bản đồ có sẵn

Sửa `tools/data_src.example.json` (đường dẫn file KMZ nguồn, tên, nhóm, chế độ) rồi chạy:

```bash
pip install pillow
python tools/prepare_data.py tools/data_src.example.json
```

- `unpack`: KMZ super-overlay (nhiều tile) → giải nén vào `data/<id>/` để chỉ tải tile đang xem.
- `tile`: KMZ một ảnh lớn → cắt thành kim tự tháp tile 512 px (super-overlay).
- `copy`: KMZ vector → giữ nguyên.

Kết quả ghi vào `data/` và `data/catalog.js`. Giới hạn GitHub: mỗi file < 100 MB (nên < 50 MB), repo nên < 1 GB.

## Cấu trúc

```
index.html            giao diện
css/app.css
js/kml.js             đọc KML/KMZ, super-overlay, vector
js/quadimage.js       lớp ảnh 4 góc (CSS matrix3d) cho Leaflet
js/geo.js             VN-2000, đo đạc, đọc DXF
js/store.js           lưu Dự án (IndexedDB)
js/app.js             công cụ, GPS, đo, đánh dấu, hành trình, tìm kiếm
sw.js, manifest.webmanifest   PWA
data/                 lớp bản đồ có sẵn
tools/prepare_data.py chuẩn bị dữ liệu
vendor/               Leaflet 1.9.4 (BSD-2), JSZip 3.10 (MIT), proj4js 2.12 (MIT)
```

Bản đồ nền: © OpenStreetMap, ảnh vệ tinh © Esri/Maxar, nền sáng © CARTO – tuân thủ điều khoản sử dụng của từng nhà cung cấp.
