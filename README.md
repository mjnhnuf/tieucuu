# Tieu Cuu – Web nhiều game, bắt đầu với Nối từ

Web game giao diện hồng, chạy tốt trên máy tính và điện thoại. Hiện có 3 game:

- **Nối từ Tiếng Việt**: dùng từ ghép 2 tiếng. Ví dụ học sinh → sinh viên.
- **Đố vui**: trắc nghiệm 4 đáp án, 10 câu mỗi ván. Trả lời đúng và nhanh thì được nhiều điểm. Có 10 chủ đề (xem mục Đố vui bên dưới).
- **Nối từ Tiếng Anh**: dùng từ có nghĩa, kèm **phiên âm và nghĩa tiếng Việt**, có loa để nghe đọc. Các từ vô nghĩa (ya, po, pu…) không được chấp nhận.

Mỗi game có 3 chế độ:

| Chế độ | Mô tả |
|---|---|
| **Chơi đơn** | Nối liên tục với máy, mỗi lượt 30 giây, có 3 lần gợi ý, lưu kỷ lục |
| **Ghép nhanh** | Tự ghép 2–4 người đang tìm trận cùng game |
| **Chơi với bạn bè** | Tạo phòng tối đa 4 người bằng mã 5 số hoặc link mời. Có danh sách phòng đang chờ và chat trong phòng |

Ngoài ra web còn có:
- Tài khoản khách (chơi ngay) hoặc đăng nhập bằng email/Google. Tài khoản khách có thể gắn email/Google sau để giữ tiến trình.
- 12 ảnh đại diện con vật.
- Bảng xếp hạng có bục 1-2-3, xếp theo số trận thắng, kỷ lục chuỗi Việt và kỷ lục chuỗi Anh.
- Kênh chat chung, xem được ai đang online.
- Cài đặt giao diện sáng/tối, âm thanh, tự đọc từ.
- Khu "Chơi thêm" có sẵn chỗ cho các game sắp ra mắt.

Toàn bộ là web tĩnh, không cần server riêng. Phần online dùng **Supabase** (gói miễn phí).

---

## 1. Chạy thử trên máy

Mở Terminal trong thư mục này rồi chạy:
```
python -m http.server 8000
```
Sau đó vào http://localhost:8000. Nếu dùng Node.js thì chạy `npx serve .`, còn VS Code thì dùng extension *Live Server*.

> Không mở thẳng file `index.html` bằng cách nhấp đúp, vì khi đó web không tải được từ điển.

Khi chưa cấu hình Supabase, web chạy **Offline**: chơi đơn được, còn ghép nhanh, phòng, chat và bảng xếp hạng sẽ báo cần kết nối.

---

## 2. Bật online (khoảng 15 phút, miễn phí)

1. **Tạo project**: vào https://supabase.com → New project → **Region: Singapore**.
2. **Tạo dữ liệu**: vào SQL Editor → New query → dán toàn bộ `schema.sql` → **Run**.
3. **Bật đăng nhập**: vào Authentication → Sign In / Providers:
   - Bật **Allow anonymous sign-ins** để có chế độ chơi khách.
   - Bật **Allow manual linking** để khách gắn được tài khoản Google.
   - Tắt **Confirm email** nếu muốn người chơi đăng ký xong là chơi được ngay.
   - (Tùy chọn) Bật **Google** theo hướng dẫn ngay trong trang đó.
4. **Cấu hình URL**: vào Authentication → URL Configuration, điền **Site URL** là địa chỉ web của bạn, và thêm địa chỉ đó cùng `http://localhost:8000` vào **Redirect URLs**.
5. **Điền khóa**: vào Project Settings → API, copy **Project URL** và khóa **anon public / publishable** vào `config.js`:
   ```js
   supabaseUrl: 'https://xxxx.supabase.co',
   supabaseAnonKey: 'eyJ...',
   ```
   > Tuyệt đối không dùng khóa *service_role / secret*.

## 3. Đưa lên mạng (miễn phí)

- **Nhanh nhất**: kéo thả cả thư mục vào https://app.netlify.com/drop.
- Hoặc dùng **Cloudflare Pages**, **Vercel**, **GitHub Pages**. Không cần lệnh build.

Sau khi có địa chỉ web, nhớ cập nhật Site URL và Redirect URLs trong Supabase.

---

## 4. Tùy chỉnh

| Muốn đổi | Sửa ở đâu |
|---|---|
| Tên web | `config.js` → `appName` |
| Số người mỗi phòng, thời gian lượt, số gợi ý | `config.js` |
| Màu hồng / màu từng game / giao diện tối | `style.css`, phần `:root` ở đầu file |
| Danh sách game, icon, thêm game mới | `games.js` |
| Luật nối từ, máy chơi | `engine.js` |
| Thêm/bớt từ tiếng Việt | `vi.txt` (mỗi dòng một từ) |
| Thêm/bớt từ tiếng Anh + nghĩa | `en.json` (`"từ": ["/phiên âm/", "nghĩa", "n/v/a"]`) |

## 5. Từ điển & cách lọc "từ có nghĩa"

- **Tiếng Anh**: khoảng 20.600 từ, mỗi từ có phiên âm và nghĩa tiếng Việt.
  - Đã loại từ viết tắt, tiền tố, hậu tố và từ dưới 3 chữ cái.
  - Chấp nhận dạng số nhiều và dạng chia của động từ (cats, cities, played, running), nhưng chỉ khi từ gốc có trong từ điển. Nghĩa hiển thị khi đó là nghĩa của từ gốc.
  - Khi chơi đơn, máy chỉ dùng khoảng 8.500 từ thông dụng.
- **Tiếng Việt**: khoảng 31.800 từ ghép 2 tiếng. Một từ chỉ được giữ lại khi có trong ít nhất 2 bộ từ điển, hoặc nằm trong danh sách từ thông dụng. Hai cách viết "hòa/hoà", "thủy/thuỷ" được coi là một.

**Nguồn dữ liệu & giấy phép:**
- Anh–Việt: gói [`en_vi_dic`](https://github.com/mduccc/en_vn_dic), giấy phép MIT. Gói này không nói rõ nguồn gốc dữ liệu, nên nếu định kinh doanh, bạn nên tự kiểm tra lại.
- Tiếng Việt: [Hồ Ngọc Đức](https://github.com/duyet/vietnamese-wordlist) (GPL) và [undertheseanlp/dictionary](https://github.com/undertheseanlp/dictionary) (GPL-3.0).
- Danh sách từ thông dụng cho máy được lọc bằng thư viện [wordfreq](https://github.com/rspeer/wordfreq).

## 6. Đố vui

- **Câu hỏi soạn sẵn** (`quiz.json`): khoảng 230 câu, chia theo chủ đề Việt Nam, Khoa học, Thế giới, Thiên nhiên, Ca dao – thành ngữ, Đố mẹo, Thể thao – giải trí. Chỉ dùng những kiến thức ổn định, đã được kiểm chứng. Các câu có đáp án dễ gây tranh cãi hoặc dễ thay đổi theo thời gian (chẳng hạn số tỉnh thành sau sáp nhập) đều không đưa vào.
- **Câu hỏi tự sinh**:
  - *Từ vựng Anh*: lấy từ từ điển Anh–Việt của game nối từ, nên có rất nhiều câu không lặp lại.
  - *Toán nhanh*: gồm cộng, trừ, nhân, chia, phần trăm, bình phương.
- **Thêm câu hỏi**: mở `quiz.json` rồi thêm một dòng theo mẫu
  `["vn","Câu hỏi?","Đáp án đúng","Sai 1","Sai 2","Sai 3","Giải thích (không bắt buộc)"]`.
  Mã chủ đề: `vn`, `sci`, `world`, `nature`, `idiom`, `riddle`, `fun`.
- **Chơi online**: cả phòng cùng trả lời một câu. Trả lời đúng được 100 điểm, cộng thêm tối đa 100 điểm tùy tốc độ. Sau 10 câu, ai nhiều điểm nhất thì thắng. Chủ phòng chọn chủ đề và thời gian cho mỗi câu.
- **Cập nhật cơ sở dữ liệu**: nếu đã chạy `schema.sql` trước đây, bạn cần chạy lại để có cột điểm đố vui và tab bảng xếp hạng Đố vui.

## 7. Lưu ý

- **Gói miễn phí Supabase**: cho tối đa 200 người online cùng lúc. Project để không khoảng 1 tuần sẽ tạm dừng, khi đó bấm *Restore* để chạy lại.
- **Kiểm tra từ khi chơi online**: máy của chủ phòng là máy kiểm tra từ. Chơi với bạn bè thì không sao. Nếu làm game công khai có thưởng, nên chuyển phần kiểm tra lên server (Supabase Edge Functions).
- **Chat chung**: chưa có bộ lọc từ ngữ xấu. Hệ thống chỉ giữ lại 500 tin gần nhất.
- **Chưa làm**: cửa hàng, ngọc, khung avatar, nhạc nền. Các tính năng này có thể thêm sau.
