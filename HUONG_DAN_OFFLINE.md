# HƯỚNG DẪN SỬ DỤNG OFFLINE & SAO LƯU DỮ LIỆU RA USB

**Đơn vị:** CÔNG AN TỈNH THÁI NGUYÊN — CÔNG AN PHƯỜNG QUYẾT THẮNG  
**Cơ sở dữ liệu cục bộ:** `server/data/residence.db` (SQLite)

Phần mềm hoạt động **100% ngoại tuyến (Offline)** trên Windows, dữ liệu lưu trực tiếp trên máy tính chủ, **tự động khởi tạo bảng nếu chưa có và giữ nguyên toàn bộ dữ liệu cũ** mỗi lần mở lại.

---

## 1. Khởi động phần mềm chỉ với 1 nhấp đúp (1-click)

1. Mở thư mục gốc dự án `quan-ly-cu-tru`.
2. Nhấp đúp chuột vào tệp **`CHAY_PHAN_MEM_OFFLINE.bat`**.
3. Hệ thống sẽ:
   - Tự động bật máy chủ ở cổng `4000`.
   - Hiển thị địa chỉ mạng nội bộ LAN (ví dụ `http://192.168.1.50:4000`).
   - Chờ 2 giây rồi tự động mở **Google Chrome** vào `http://localhost:4000`.
4. **Lưu ý:** Giữ nguyên cửa sổ dòng lệnh (màu đen) mở trong suốt thời gian sử dụng. Khi kết thúc ca làm việc, đóng cửa sổ này để tắt máy chủ an toàn.

---

## 2. Dùng chung nhiều máy trong phòng qua mạng nội bộ (LAN / Wi-Fi)

Các máy tính hoặc điện thoại khác trong cùng mạng Wi-Fi / dây LAN nội bộ (không cần Internet) có thể nhập liệu chung vào cùng 1 cơ sở dữ liệu:

1. Trên máy chủ (máy đang chạy `CHAY_PHAN_MEM_OFFLINE.bat`), xem dòng địa chỉ LAN in trên màn hình, ví dụ:
   `http://192.168.1.50:4000`
2. Trên các máy trạm khác cùng phòng, mở Google Chrome và gõ đúng địa chỉ đó vào thanh địa chỉ.
3. **Nếu máy khác không kết nối được:** Mở **Windows Defender Firewall** trên máy chủ → cho phép kết nối vào (Inbound Rule) đối với cổng **TCP 4000** hoặc chọn mạng là **Private Network**.

---

## 3. Lưu ý khi Quét giấy tờ Người nước ngoài ở chế độ Offline

- Khi không có Internet, tính năng quét ảnh AI sẽ hiển thị thông báo nhẹ nhàng **"Đang ở chế độ ngoại tuyến, vui lòng nhập thông tin thủ công"** và không làm treo hay lỗi phần mềm.
- Cán bộ vẫn có thể bấm nút **"Đọc mã MRZ (Offline)"** trong biểu mẫu thêm mới người nước ngoài để dán 2 dòng mã MRZ ở đáy hộ chiếu và tự động điền thông tin hoàn toàn không cần mạng.

---

## 4. Hướng dẫn sao lưu (Backup) cơ sở dữ liệu `.db` định kỳ sang USB

Nên thực hiện sao lưu **cuối mỗi ngày hoặc mỗi tuần** để phòng trường hợp hỏng ổ cứng hoặc mất máy tính.

### Cách sao lưu đúng và an toàn nhất:
1. **Đóng phần mềm trước khi sao lưu:** Đóng cửa sổ `CHAY_PHAN_MEM_OFFLINE.bat` (hoặc nhấn `Ctrl + C`) để SQLite ghi toàn bộ dữ liệu từ bộ nhớ đệm xuống tệp `.db`.
2. Cắm **USB** vào máy tính.
3. Mở thư mục dữ liệu:
   `quan-ly-cu-tru\server\data\`
4. Sao chép (Copy) tệp **`residence.db`** *(và nếu thấy có thêm `residence.db-wal`, `residence.db-shm` thì copy kèm luôn)* dán vào thư mục sao lưu trên USB, nên đặt tên thư mục theo ngày, ví dụ:
   `USB:\SaoLuu_CuTru\2026-12-08\`
5. Mở lại `CHAY_PHAN_MEM_OFFLINE.bat` khi tiếp tục làm việc.

### Cách khôi phục dữ liệu từ USB khi đổi máy hoặc hỏng máy:
1. Đóng phần mềm nếu đang mở.
2. Copy tệp `residence.db` (từ bản sao lưu gần nhất trong USB) dán đè vào thư mục `quan-ly-cu-tru\server\data\` (xóa các tệp `-wal`, `-shm` cũ nếu có).
3. Chạy lại `CHAY_PHAN_MEM_OFFLINE.bat` — toàn bộ hồ sơ, hộ gia đình, tài khoản và nhật ký sẽ được khôi phục nguyên vẹn.
