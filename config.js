// ===== CẤU HÌNH =====
// Để trống supabaseUrl / supabaseAnonKey thì web chạy chế độ offline
// (chỉ chơi đơn, dữ liệu lưu trên trình duyệt).
// Điền 2 giá trị này (xem README.md) để bật ghép trận, phòng chơi, tài khoản, chat và bảng xếp hạng.
window.APP_CONFIG = {
  appName: 'Tieu Cuu',           // tên web
  supabaseUrl: '',               // ví dụ: 'https://abcdxyz.supabase.co'
  supabaseAnonKey: '',           // khóa "anon public" hoặc "publishable"
  maxPlayersPerRoom: 4,          // số người tối đa mỗi phòng
  soloSeconds: 30,               // thời gian mỗi lượt khi chơi đơn
  turnSecondsOptions: [10, 15, 20, 30],
  defaultTurnSeconds: 20,        // thời gian mỗi lượt khi chơi online
  quickMatchWaitSeconds: 8,      // ghép nhanh: chờ tối đa bao lâu để gom đủ 4 người
  hintsPerGame: 3,
};
