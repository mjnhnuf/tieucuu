# Tieu Cuu – Web nhiều game, bắt đầu với Nối từ

Web game giao diện hồng, chạy tốt trên máy tính và điện thoại. Hiện có 7 game:

- **Nối từ Tiếng Việt**: dùng từ ghép 2 tiếng. Ví dụ học sinh → sinh viên.
- **Cờ tướng · Cờ úp**: chơi với máy ở 3 mức Bình thường, Khó, Cao thủ, hoặc 2 người một phòng online.
- **Cờ tỷ phú**: 2–4 người, bàn 32 ô địa danh Việt Nam, 16 thẻ Cơ hội + 16 thẻ Khí vận. Thắng khi độc quyền 1 dãy, sở hữu đủ 4 khu du lịch, hoặc các đối thủ phá sản (hết 30 vòng thì người giàu nhất thắng).
- **Đoán Ai** (kiểu Guess Who): 1–2 người. Kho 1500 nhân vật chibi tự tạo, sinh bằng code trong `js/guesswho.js` (không cần file ảnh). Mỗi ván bốc 20/24/30 người, hỏi Có/Không về ngoại hình, lật thẻ loại trừ, chốt đoán đúng thì thắng, sai thì thua. Chơi với máy (Dễ/Khó) hoặc phòng online 2 người.
- **Cờ cá ngựa**: 2–4 người, chơi với máy hoặc online. Luật Việt Nam: đi ngược chiều kim đồng hồ, đổ 1 hoặc 6 mới xuất ngựa, đá ngựa, không nhảy qua ngựa khác. Thể thức Nhanh (về 2 ngựa) hoặc Truyền thống (về 4 ngựa). Chọn chơi 1 hoặc 2 xúc xắc (2 xúc xắc: mỗi viên đi 1 nước, ra đôi được đổ thêm).
- **Đố vui** (đá phạt đền): trắc nghiệm 4 đáp án, 25 câu mỗi ván, 10 giây mỗi câu. Ai trả lời đúng nhanh nhất thì sút vào lưới (+1 bàn). Ai trả lời sớm nhất mà sai thì bị thủ môn bắt bóng và bị loại. Có 10 chủ đề (xem mục Đố vui bên dưới).
- **Nối từ Tiếng Anh**: dùng từ có nghĩa, kèm **phiên âm và nghĩa tiếng Việt**, có loa để nghe đọc. Các từ vô nghĩa (ya, po, pu…) không được chấp nhận.

Mỗi game có 3 chế độ:

| Chế độ | Mô tả |
|---|---|
| **Chơi đơn** | Nối liên tục với máy, mỗi lượt 30 giây, có 3 lần gợi ý, lưu kỷ lục |
| **Ghép nhanh** | Tự ghép 2–7 người đang tìm trận cùng game |
| **Chơi với bạn bè** | Tạo phòng tối đa 7 người (Cờ tướng: 2 người) bằng mã 5 số hoặc link mời. Có danh sách phòng đang chờ và chat trong phòng. Hết ván mọi người vẫn ở trong phòng: sau 8 giây cả phòng tự về phòng chờ, chủ phòng có thể bấm **Chơi ván mới** để đá tiếp ngay (đổi số giây ở `backToRoomSeconds` trong `config.js`) |

Ngoài ra web còn có:
- Tài khoản khách (chơi ngay) hoặc đăng nhập bằng email/Google. Tài khoản khách có thể gắn email/Google sau để giữ tiến trình.
- 12 ảnh đại diện con vật, có thể đeo **khung** mua ở cửa hàng.
- **Cừu 🐑 và Cửa hàng** (xem mục 7b).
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

- **Tiếng Việt** (`vi.txt`): khoảng 50.000 từ ghép 2 tiếng, gộp từ nhiều bộ từ điển, kể cả từ mới như *cổ trang, trà sữa, từ khóa*. Mỗi tiếng phải là âm tiết tiếng Việt hợp lệ, nên các từ nửa Việt nửa Anh (tụt mood, game thủ, chill phết) đều bị chặn. Hai cách viết "hòa/hoà", "thủy/thuỷ" được coi là một.
- **Tiếng Anh**: khoảng 78.000 từ có thật.
  - `en.json`: khoảng 28.000 từ có phiên âm hoặc nghĩa tiếng Việt.
  - `en-extra.txt`: khoảng 50.000 từ có thật nhưng chưa có nghĩa tiếng Việt. Những từ này vẫn được nhận, và game ghi "chưa có nghĩa tiếng Việt".
  - Chấp nhận từ lóng và từ tục có thật: fuck, pussy, gonna, okay, wifi…
  - Chặn từ vô nghĩa, từ viết tắt và từ 2 chữ cái không có nghĩa (ya, po, pu, lol, tv…). Từ 2 chữ cái có nghĩa như go, do, up vẫn được nhận.
  - Chấp nhận dạng số nhiều và dạng chia của động từ (games, played, went, children). Nghĩa hiển thị khi đó là nghĩa của từ gốc.
- **Báo từ thiếu**: khi một từ bị báo "không có trong từ điển", dưới thông báo sẽ có nút *"Từ này có thật? Báo để thêm vào từ điển"*.
  - Các từ được báo nằm trong Supabase, mục **Table Editor → word_reports**.
  - Từ nào đúng thì bạn thêm vào `vi.txt` (tiếng Việt) hoặc `en-extra.txt` (tiếng Anh), mỗi dòng một từ.
- Máy chỉ dùng các từ thông dụng (`vi-bot.txt`, `en-bot.txt`), không dùng từ tục.

**Nguồn dữ liệu & giấy phép:**
- Từ tiếng Việt:
  - Hồ Ngọc Đức (GPL)
  - undertheseanlp/dictionary (GPL-3.0)
  - Wiktionary qua gói which-dialect-vi (CC BY-SA 4.0)
- Từ tiếng Anh:
  - Gói en_vi_dic (MIT)
  - Từ điển Anh–Việt Hồ Ngọc Đức qua gói tratu
  - Danh sách từ an-array-of-english-words (MIT)
- Độ phổ biến của từ: wordfreq (CC BY-SA 4.0).
- Nếu định kinh doanh, bạn nên kiểm tra lại giấy phép của từng nguồn.

## 6. Đố vui

- **Câu hỏi soạn sẵn** (`quiz.json`): 343 câu, chia theo chủ đề Việt Nam, Khoa học, Thế giới, Thiên nhiên, Ca dao – thành ngữ, Đố mẹo, Thể thao – giải trí. Chỉ dùng những kiến thức ổn định, đã được kiểm chứng. Các câu có đáp án dễ gây tranh cãi hoặc dễ thay đổi theo thời gian (chẳng hạn số tỉnh thành sau sáp nhập) đều không đưa vào.
- **Câu hỏi tự sinh**:
  - *Từ vựng Anh*: lấy từ từ điển Anh–Việt của game nối từ, nên có rất nhiều câu không lặp lại.
  - *Toán tư duy*: bài toán có lời văn như vận tốc, phần trăm tăng giảm, tuổi, dãy số, làm chung công việc, điểm trung bình, hình học và lãi kép.
- **Thêm câu hỏi**: mở `quiz.json` rồi thêm một dòng theo mẫu
  `["vn","Câu hỏi?","Đáp án đúng","Sai 1","Sai 2","Sai 3","Giải thích (không bắt buộc)"]`.
  Mã chủ đề: `vn`, `sci`, `world`, `nature`, `idiom`, `riddle`, `fun`.
- **Chơi online** (2–7 người): cả phòng cùng trả lời một câu.
  - Ai trả lời **đúng nhanh nhất** thì sút tung lưới, thủ môn bay ngược hướng, được +1 bàn.
  - Ai trả lời **sớm nhất mà sai** thì thủ môn bắt bóng, người đó bị loại (vẫn được xem tiếp).
  - Hết 25 câu, người còn trụ lại có nhiều bàn nhất là nhà vô địch. Nếu chỉ còn một người chưa bị loại thì người đó thắng luôn.
  - Chủ phòng chọn chủ đề và thời gian mỗi câu (10, 15 hoặc 20 giây).
- **Chơi đơn**: đá luân lưu một mình, đúng thì vào lưới, sai thì thủ môn bắt, hết giờ thì bóng ra ngoài. Không bị loại, kỷ lục tính bằng số bàn thắng.
- Đổi số câu, số giây mặc định trong `config.js` (`quizQuestions`, `quizSeconds`).
- **Sân bóng 3D** (`pitch3d.js` + `three.min.js`): cầu thủ chạy đà, sút, thủ môn bay người, tên người trả lời nhanh nhất in trên lưng áo. Máy nào không hỗ trợ 3D (WebGL) sẽ tự dùng sân 2D đơn giản.
- **Cập nhật cơ sở dữ liệu**: nếu đã chạy `schema.sql` trước đây, bạn cần chạy lại để có cột kỷ lục đố vui, tab bảng xếp hạng Đố vui và xoá các kỷ lục tính bằng điểm kiểu cũ.

## 7. Cờ tướng & Cờ úp

- **Luật:** đầy đủ luật cờ tướng: chiếu, cản chân Mã, cản mắt Tượng, Pháo ăn qua ngòi, hai Tướng không được nhìn mặt nhau, hết nước đi là thua.
  - Lặp thế cờ 3 lần thì hòa, riêng bên chiếu dai liên tục bị xử thua.
  - 60 nước không ăn quân thì hòa. Hai bên hết quân tấn công cũng hòa.
- **Cờ úp:**
  - Mọi quân trừ Tướng được úp và xếp ngẫu nhiên.
  - Quân úp đi nước đầu theo quân vốn đứng ở ô đó, đi xong thì lật lên.
  - Sĩ và Tượng sau khi lật được đi khắp bàn.
  - Quân úp bị ăn sẽ lộ ra cho cả hai bên.
- **Máy chơi** (`xiangqi.js`, tính toán chạy nền trong `xq-ai.js` nên giao diện không bị đứng):
  - *Bình thường*: nhìn trước 2 nước, có cố ý đi nước "chưa tối ưu".
  - *Khó*: nhìn trước 4 nước.
  - *Cao thủ*: tính tới khoảng 3 giây mỗi nước, sâu nhất có thể.
  - Ở cờ úp, máy **không nhìn trộm** quân úp. Nó đoán nhiều khả năng rồi chọn nước tốt nhất chung.
- **Online:** mỗi phòng 2 người, có giới hạn thời gian mỗi nước (đổi trong `config.js` → `xqMoveSeconds`, `xqMoveOptions`), xin hòa và đầu hàng.
  - Chủ phòng giữ bí mật quân úp, người chơi kia không xem được.
  - Nếu chủ phòng thoát giữa ván, người còn lại thắng.
- **Biên bản nước đi** dùng ký hiệu Việt Nam: P2-5, M8.7, X1/2. Quân úp có dấu "?".

## 7b. Cừu 🐑 và Cửa hàng

- **Kiếm cừu:** mỗi câu Đố vui trả lời đúng, hoặc mỗi từ Nối từ hợp lệ (chơi đơn lẫn online) được **+2 🐑**. Cờ tướng và Cờ cá ngựa chỉ chơi cho vui, không tính cừu.
- **Cửa hàng** (nút 🐑 trên thanh trên cùng), giá 100–500 🐑:
  - *Đồ ném* (vỏ chuối, cà chua, trứng, dép tổ ong, bóng nước, bánh kem, búa hơi, hù ma, pháo hoa…): trong phòng online, bấm vào ảnh đại diện của bạn bè để ném. Mua 1 lần, ném thoải mái. Thả tim miễn phí.
  - *Sticker*: bấm nút 😀 cạnh ô chat trong phòng. Sticker bay lên từ ảnh của bạn và hiện trong khung chat.
  - *Khung ảnh đại diện*: hiện trong phòng chơi, bảng xếp hạng, hồ sơ, chat.
- Cừu và đồ đã mua lưu trên Supabase (hàm `earn_sheep`, `buy_item`, `equip_frame` trong `schema.sql`). Người chơi không tự sửa số cừu được. Mỗi ngày kiếm tối đa 3000 🐑.
- Thêm món mới: thêm vào danh sách `CATALOG` trong `shop.js` **và** hàm `item_price` trong `schema.sql` (giá phải giống nhau), rồi chạy lại `schema.sql`.
- Bảng xếp hạng có thêm tab **🐑 Cừu** (tổng cừu đã kiếm).

## 7c. Góp ý 💌

- Nút **💌 Góp ý** ở góc dưới bên trái. Người chơi chọn loại (báo lỗi, góp ý, ý tưởng game), viết nội dung, để lại liên hệ nếu muốn.
- Góp ý được lưu vào bảng `feedback` trên Supabase (Table Editor > feedback).
- Muốn nhận qua email: điền email vào `feedbackEmail` trong `config.js`. Góp ý được gửi qua dịch vụ miễn phí formsubmit.co. Lần đầu có người gửi, FormSubmit gửi 1 thư xác nhận vào email đó, bấm **Activate Form** là từ đó về sau góp ý tự về hộp thư.

## 7d. Hình quân cờ

Hình nằm trong thư mục `img/` (bản đưa lên GitHub thì nằm chung thư mục gốc). Để ít file, hình cùng loại được ghép chung một tấm: `xq.webp` (16 quân cờ tướng: 8 cột tướng–sĩ–tượng–xe–mã–pháo–tốt–mặt úp, hàng trên đỏ, hàng dưới đen), `tp-cards.webp` (32 lá Cơ hội rồi Khí vận, 4 cột), `home.webp` (7 sticker Hội Tieu Cuu, mỗi ô vuông). Ngoài ra còn cá ngựa (`ld-*.webp`), vân đá, gỗ (`marble.webp`, `jade.webp`, `wood.webp`) và ảnh cờ tỷ phú (`tp-city.webp`, `tp-back-*.webp`). Bản đưa lên GitHub còn gộp các file code vào một file `app.js`.

## 8. Cài như app trên điện thoại (PWA)

Web đã có sẵn mọi thứ để cài như một app:
- **Android (Chrome):** mở web, bấm nút vàng **Cài app** ở góc trên (hoặc ⋮ → *Cài đặt ứng dụng*).
- **iPhone (Safari):** bấm **Chia sẻ** ⬆︎ → **Thêm vào MH chính**. Bấm nút **Cài app** trong game cũng hiện hướng dẫn này.

Sau khi cài, app có biểu tượng trái tim hồng ngoài màn hình chính và mở lên chạy toàn màn hình. Chế độ **chơi đơn vẫn chơi được khi mất mạng**. Mỗi lần bạn cập nhật file trên GitHub, app tự lấy bản mới vào lần mở kế tiếp khi có mạng.

Các file liên quan:
- `manifest.webmanifest`: tên app và màu sắc.
- `sw.js`: phần chạy offline. Nếu đổi tên file, nhớ sửa danh sách `CORE` trong file này cho khớp.
- `icon-*.png`, `apple-touch-icon.png`: biểu tượng app. Muốn đổi biểu tượng thì thay các file này, giữ nguyên tên và kích thước.

## 9. Lưu ý

- **Gói miễn phí Supabase**: cho tối đa 200 người online cùng lúc. Project để không khoảng 1 tuần sẽ tạm dừng, khi đó bấm *Restore* để chạy lại.
- **Kiểm tra từ khi chơi online**: máy của chủ phòng là máy kiểm tra từ. Chơi với bạn bè thì không sao. Nếu làm game công khai có thưởng, nên chuyển phần kiểm tra lên server (Supabase Edge Functions).
- **Chat chung**: chưa có bộ lọc từ ngữ xấu. Hệ thống chỉ giữ lại 500 tin gần nhất.
- **Chưa làm**: cửa hàng, ngọc, khung avatar, nhạc nền. Các tính năng này có thể thêm sau.

### Ảnh đại diện
- **18 thú chibi** (miễn phí, ai cũng dùng): tấm `img/animals.webp`, 18 ô theo thứ tự chuột, trâu, hổ, mèo, rồng, rắn, ngựa, dê, khỉ, gà, chó, heo, thỏ, gấu trúc, chim cánh cụt, gấu, ếch, cáo. Giá trị lưu `a:1` … `a:18`. Người cũ đang dùng emoji (🐱, 🐰…) tự hiện thành thú tương ứng.
- **9 chibi** (`c:1` … `c:9`; trong `img/chibi.webp` là ô 1–8 và ô 10): chỉ tài khoản đã đăng nhập Google hoặc email.
- **Ảnh VIP** (`v:1`, ô thứ 9 của `img/chibi.webp`): chỉ đúng 1 tài khoản Google. Trên web chỉ lưu mã băm SHA-256 của email (`VIP_HASH` trong `js/app.js`), không ghi email thật.
- Máy chủ kiểm tra lại cả hai loại trên: cuối `schema.sql` có trigger `guard_chibi_avatar`, ai không đủ quyền thì bị đổi về 🐱.
