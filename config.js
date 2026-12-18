// ===== CẤU HÌNH =====
// Để trống supabaseUrl / supabaseAnonKey thì web chạy chế độ offline
// (chỉ chơi đơn, dữ liệu lưu trên trình duyệt).
// Điền 2 giá trị này (xem README.md) để bật ghép trận, phòng chơi, tài khoản, chat và bảng xếp hạng.
window.APP_CONFIG = {
  appName: 'Tieu Cuu',           // tên web
  supabaseUrl: 'https://mquuvadbkxdnkkuiapvf.supabase.co',
  supabaseAnonKey: 'sb_publishable_xhpygK32Hiz4coSr7mAssQ_G08xOpBp',
  maxPlayersPerRoom: 7,          // số người tối đa mỗi phòng
  soloSeconds: 30,               // thời gian mỗi lượt khi chơi đơn
  turnSecondsOptions: [10, 15, 20, 30],
  defaultTurnSeconds: 20,        // thời gian mỗi lượt khi chơi online
  quickMatchWaitSeconds: 8,      // ghép nhanh: chờ tối đa bao lâu để gom đủ 4 người
  hintsPerGame: 3,
  quizQuestions: 25,             // số câu mỗi ván đố vui
  quizSeconds: 10,
  backToRoomSeconds: 8,          // hết ván trong phòng bạn bè, sau bấy nhiêu giây cả phòng tự về phòng chờ
  xqMoveSeconds: 60,             // cờ tướng online: thời gian mặc định mỗi nước
  xqMoveOptions: [30, 60, 120],  // các lựa chọn thời gian mỗi nước
  ludoSeconds: 20,               // cờ cá ngựa online: thời gian mỗi lượt (hết giờ máy đi giúp)
  ludoSecondOptions: [15, 20, 30],
  tpSeconds: 30,                 // cờ tỷ phú online: thời gian mỗi lượt (hết giờ máy làm giúp)
  tpSecondOptions: [20, 30, 45],
  gwSeconds: 45,                  // Đoán Ai: thời gian mỗi lượt (giây)
  gwSecondOptions: [30, 45, 60],
  caroSeconds: 30,                // Caro online: thời gian mỗi nước (giây), hết giờ là thua
  caroSecondOptions: [20, 30, 45],
  g2048Seconds: 180,              // 2048 online: thời gian đua (giây)
  g2048SecondOptions: [120, 180, 300],
  // Voice chat: máy chủ STUN/TURN. Để trống là dùng STUN miễn phí của Google/Cloudflare.
  // Nếu một số người dùng 4G không nghe được nhau, thêm máy chủ TURN (vd. gói miễn phí của Metered/Cloudflare):
  // iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'turn:...', username: '...', credential: '...' }],
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.relay.metered.ca:80'] },
    { urls: 'turn:global.relay.metered.ca:80', username: 'b765ab8dfca38e334bef33d0', credential: 'E9wt5jGBZ8jcZWS4' },
    { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username: 'b765ab8dfca38e334bef33d0', credential: 'E9wt5jGBZ8jcZWS4' },
    { urls: 'turn:global.relay.metered.ca:443', username: 'b765ab8dfca38e334bef33d0', credential: 'E9wt5jGBZ8jcZWS4' },
    { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: 'b765ab8dfca38e334bef33d0', credential: 'E9wt5jGBZ8jcZWS4' },
  ],
  // Hoặc dán link lấy mã TURN của Metered (dashboard.metered.ca → TURN Server), dạng:
  // turnApi: 'https://TEN-APP.metered.live/api/v1/turn/credentials?apiKey=API_KEY',
  onetSeconds: 360,               // Nối Thú: thời gian mỗi màn (giây), màn nào cũng như nhau
  web3formsKey: 'c6dbc94d-a24a-4046-bea0-8f23fd5218ed',              // khóa Web3Forms (web3forms.com) để góp ý gửi về email. Có khóa này thì không dùng FormSubmit nữa
  feedbackEmail: 'nam26404@gmail.com',             // email nhận góp ý (qua formsubmit.co). Lần đầu có người gửi, FormSubmit gửi thư xác nhận, bấm Activate là xong
};
