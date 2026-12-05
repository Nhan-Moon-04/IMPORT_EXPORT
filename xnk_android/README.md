# IMEX N — Ứng Dụng Android (Flutter)

Ứng dụng di động **IMEX N** kết nối trực tiếp hệ thống Backend `.NET 8 + PostgreSQL` hiện có, đầy đủ 100% phân hệ nghiệp vụ xuất nhập khẩu sợi & chứng từ ngoại thương.

## 1. Chạy thử Local trên điện thoại thật (Khuyên dùng)

Backend đang chạy tại `http://localhost:5000`. Nếu điện thoại đã kết nối USB hoặc Wireless ADB:

```powershell
# Mở cầu nối cổng 5000 từ điện thoại về localhost:5000 trên máy tính
adb reverse tcp:5000 tcp:5000

# Chạy app trực tiếp lên điện thoại
cd D:\CODE\XNK\xnk_android
flutter run
```

> Trong app, địa chỉ mặc định đã trỏ sẵn về `http://127.0.0.1:5000` (**Local — ADB Reverse**).

### Chạy trên Android Emulator
1. Bấm nút **Local / Đổi máy chủ** ở màn hình Đăng nhập (hoặc trong **Thêm → Máy chủ API**).
2. Chọn preset **Android Emulator** (`http://10.0.2.2:5000`) → bấm **Kiểm tra** → **Lưu cấu hình**.

### Chạy qua Wi-Fi LAN (không cần ADB)
1. Khởi chạy Backend lắng nghe LAN: `dotnet run --project backend/XNK.API --urls http://0.0.0.0:5000` (mở port `5000` trong Windows Firewall).
2. Chọn preset **Mạng LAN Wi-Fi** và nhập IP máy tính (VD: `http://192.168.1.25:5000`).

## 2. Khi triển khai lên VPS Production

Không cần sửa code hay build lại app nếu chỉ đổi máy chủ:
1. Mở app → **Thêm → Máy chủ API (Local / VPS)** (hoặc bấm nút **VPS / Đổi máy chủ** tại màn hình Đăng nhập).
2. Nhập domain HTTPS của VPS (VD: `https://api.tenmien.com`) → **Kiểm tra** → **Lưu cấu hình**.
3. Xuất file cài đặt Release APK:
   ```powershell
   flutter build apk --release
   ```
   File APK nằm tại `build\app\outputs\flutter-apk\app-release.apk`.
