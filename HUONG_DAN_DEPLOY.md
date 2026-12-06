# HƯỚNG DẪN ĐƯA HỆ THỐNG QUẢN LÝ CƯ TRÚ LÊN MẠNG CÔNG KHAI (DEPLOY CLOUD)

**Đơn vị:** CÔNG AN TỈNH THÁI NGUYÊN — CÔNG AN PHƯỜNG QUYẾT THẮNG  
**Kiến trúc:** Frontend (React + Vite) • Backend (Node.js + Express) • Cơ sở dữ liệu (SQLite nội bộ / PostgreSQL trên Cloud)

Hệ thống hỗ trợ nhiều cán bộ truy cập và nhập liệu đồng thời qua trình duyệt **Google Chrome** trên cả máy tính và điện thoại từ bất kỳ đâu.

---

## PHẦN 1: Chạy thử trên máy tính nội bộ (SQLite)

1. Mở Terminal tại thư mục gốc `quan-ly-cu-tru`.
2. Cài đặt thư viện (chỉ cần chạy lần đầu):
   ```bash
   npm run install:all
   ```
3. Khởi tạo cơ sở dữ liệu SQLite và dữ liệu mẫu (5 địa bàn, 20 Công dân Việt Nam, 10 Người nước ngoài, tài khoản Admin & Thành viên):
   ```bash
   npm run db:init
   ```
4. Chạy đồng thời Backend (cổng `4000`) và Frontend (cổng `5173`):
   ```bash
   npm run dev
   ```
5. Mở **Google Chrome** và truy cập `http://localhost:5173/`.

---

## PHẦN 2: Đưa lên mạng công khai (Supabase/Neon + Render + Vercel)

Để nhiều cán bộ ở các máy khác nhau truy cập cùng lúc qua Internet, nên triển khai theo mô hình miễn phí/ổn định:
- **Cơ sở dữ liệu PostgreSQL:** Supabase hoặc Neon
- **Backend API (Express):** Render
- **Frontend (React + Vite):** Vercel (hoặc Netlify)

### Bước 1: Tạo Cơ sở dữ liệu PostgreSQL (Supabase hoặc Neon)
1. Đăng nhập [Neon.tech](https://neon.tech) hoặc [Supabase.com](https://supabase.com) và tạo một Project mới (chọn khu vực Singapore để tốc độ truy cập tại Việt Nam nhanh nhất).
2. Sao chép chuỗi kết nối **PostgreSQL Connection String** (`DATABASE_URL`), có dạng:
   ```text
   postgresql://user:password@host.neon.tech:5432/neondb?sslmode=require
   ```
> **Lưu ý:** Khi Backend khởi động lần đầu với `DATABASE_URL` này, hệ thống sẽ **tự động tạo toàn bộ bảng** và **nạp sẵn tài khoản Admin + dữ liệu mẫu** nếu cơ sở dữ liệu còn trống.

### Bước 2: Đưa mã nguồn lên GitHub
1. Tạo một repository mới trên GitHub (nên đặt chế độ **Private** để bảo mật mã nguồn đơn vị).
2. Đẩy toàn bộ thư mục `quan-ly-cu-tru` lên repository GitHub đó.

### Bước 3: Triển khai Backend lên Render
1. Truy cập [Render.com](https://render.com) → chọn **New +** → **Web Service** → kết nối repository GitHub vừa tạo.
2. Cấu hình thông số:
   - **Root Directory:** `server`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
3. Tại mục **Environment Variables**, thêm các biến sau:
   - `DB_CLIENT` = `postgres`
   - `DATABASE_URL` = *(dán chuỗi kết nối PostgreSQL ở Bước 1)*
   - `DB_SSL` = `true`
   - `JWT_SECRET` = *(tạo một chuỗi ký tự ngẫu nhiên dài ít nhất 32 ký tự)*
   - `JWT_EXPIRES_IN` = `12h`
   - `CLIENT_ORIGIN` = `https://ten-mien-frontend-cua-ban.vercel.app` *(sẽ cập nhật lại sau Bước 4)*
   - `GEMINI_API_KEY` = *(tùy chọn — khóa API từ Google AI Studio để bật tính năng chụp/tải ảnh giấy tờ tự động điền thông tin Người nước ngoài; mặc định dùng `gemini-3.8-flash` và tự động dự phòng/dò tìm model `flash` khả dụng)*
4. Bấm **Create Web Service** và chờ Render build xong. Ghi lại URL Backend, ví dụ:
   `https://quan-ly-cu-tru-api.onrender.com`
5. Kiểm tra nhanh bằng cách mở `https://quan-ly-cu-tru-api.onrender.com/api/health` trên Chrome, thấy `"status": "ok"` là thành công.

### Bước 4: Triển khai Frontend lên Vercel
1. Truy cập [Vercel.com](https://vercel.com) → chọn **Add New...** → **Project** → chọn repository GitHub.
2. Cấu hình thông số:
   - **Root Directory:** `client`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Tại mục **Environment Variables**, thêm:
   - `VITE_API_URL` = `https://quan-ly-cu-tru-api.onrender.com/api` *(URL Backend Render kèm `/api` ở cuối, không có dấu `/` dư)*
4. Bấm **Deploy**. Sau khi hoàn tất, Vercel sẽ cấp URL trang web công khai (ví dụ `https://cu-tru-quyet-thang.vercel.app`).
5. Quay lại **Render → Environment Variables**, cập nhật `CLIENT_ORIGIN` thành đúng URL Vercel vừa nhận để CORS cho phép truy cập bảo mật.

---

## PHẦN 3: Lưu ý vận hành & Bảo mật sau khi công khai

1. **Đổi mật khẩu Admin mặc định ngay sau lần đăng nhập đầu tiên** (`admin` / `Admin@123`).
2. **Khóa hoặc xóa các tài khoản mẫu** (`canbo_diaban1`, `canbo_nnn`, `canbo_baocao`, `nguyenvan_cho`) trong mục **Quản trị & Địa bàn → Tài khoản** nếu đưa vào sử dụng số liệu thật.
3. **Cơ chế phân quyền & an toàn dữ liệu:**
   - Cán bộ mới tự đăng ký luôn nằm ở trạng thái **Chờ Admin duyệt**, không thể đọc/ghi dữ liệu nếu chưa được Admin phê duyệt và cấp vai trò/địa bàn.
   - Mọi thao tác Thêm, Sửa, Gia hạn, Xóa, Xuất CSV đều được lưu vết chi tiết trong **Nhật ký thao tác (Audit Log)**.
4. **Hỗ trợ đồng bộ đa người dùng:** Nhiều cán bộ có thể đăng nhập đồng thời trên Chrome từ máy tính hoặc điện thoại; mọi cập nhật được lưu trực tiếp vào PostgreSQL và tự động đồng bộ trên giao diện.
5. **Cấu hình đọc ảnh giấy tờ tự động (Gemini Vision API):**
   - Tạo khóa API tại [Google AI Studio](https://aistudio.google.com/apikey), sau đó điền vào biến môi trường `GEMINI_API_KEY` trên **Render** (mục *Environment Variables*) hoặc trong file `server/.env` khi chạy nội bộ.
   - Nếu chưa cấu hình `GEMINI_API_KEY`, mọi chức năng nhập liệu và quản lý khác vẫn hoạt động bình thường (hệ thống sẽ thông báo rõ khi bấm quét ảnh để cán bộ nhập tay).
