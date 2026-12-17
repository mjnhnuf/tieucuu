-- =========================================================
-- Tieu Cuu — cơ sở dữ liệu Supabase
-- Mở Supabase > SQL Editor > New query, dán toàn bộ file này và bấm Run.
-- Chạy lại nhiều lần cũng không sao.
-- =========================================================

-- ---------- Hồ sơ người chơi ----------
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null default 'Người chơi' check (char_length(display_name) between 1 and 20),
  avatar        text not null default '🐱' check (char_length(avatar) <= 8),
  games         int  not null default 0,   -- số trận online
  wins          int  not null default 0,   -- số trận online thắng
  words         int  not null default 0,   -- tổng số từ đã nối
  best_chain_vi int  not null default 0,   -- kỷ lục chơi đơn tiếng Việt
  best_chain_en int  not null default 0,   -- kỷ lục chơi đơn tiếng Anh
  best_quiz     int  not null default 0,   -- số bàn thắng đố vui cao nhất (mỗi ván 25 câu)
  created_at    timestamptz not null default now()
);
alter table public.profiles add column if not exists avatar text not null default '🐱';
alter table public.profiles add column if not exists best_quiz int not null default 0;
-- Cừu 🐑 và cửa hàng
alter table public.profiles add column if not exists sheep       int    not null default 0;     -- số cừu đang có
alter table public.profiles add column if not exists sheep_total int    not null default 0;     -- tổng cừu đã kiếm được
alter table public.profiles add column if not exists sheep_day   date;
alter table public.profiles add column if not exists sheep_today int    not null default 0;
alter table public.profiles add column if not exists items       text[] not null default '{}'; -- đồ đã mua
alter table public.profiles add column if not exists frame       text   not null default '';   -- khung ảnh đang dùng
-- Đố vui đổi từ "điểm" sang "bàn thắng": xoá kỷ lục kiểu cũ (chạy lại nhiều lần cũng không sao)
update public.profiles set best_quiz = 0 where best_quiz > 100;

alter table public.profiles enable row level security;
drop policy if exists "Ai cũng xem được hồ sơ" on public.profiles;
create policy "Ai cũng xem được hồ sơ" on public.profiles for select using (true);
drop policy if exists "Tự sửa hồ sơ của mình" on public.profiles;
create policy "Tự sửa hồ sơ của mình" on public.profiles
  for update using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Người chơi chỉ tự sửa được tên và ảnh đại diện; điểm số chỉ cập nhật qua hàm record_game
revoke update on public.profiles from anon, authenticated;
grant update (display_name, avatar) on public.profiles to authenticated;

-- Tự tạo hồ sơ khi có tài khoản mới (khách, email hoặc Google)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, avatar)
  values (
    new.id,
    left(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Người chơi'), 20),
    left(coalesce(nullif(new.raw_user_meta_data ->> 'avatar', ''), '🐱'), 8)
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Ghi kết quả ----------
drop function if exists public.record_game(boolean, int, text, int, boolean);
create function public.record_game(
  p_won boolean, p_words int, p_lang text, p_chain int, p_online boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  p_words := greatest(0, least(coalesce(p_words, 0), 300));
  -- với đố vui, p_chain là số điểm của ván (tối đa 200 điểm/câu)
  p_chain := greatest(0, least(coalesce(p_chain, 0), case when p_lang = 'quiz' then 100 else 600 end));
  update public.profiles set
    games = games + case when p_online then 1 else 0 end,
    wins  = wins  + case when p_online and p_won then 1 else 0 end,
    words = words + p_words,
    best_chain_vi = case when not p_online and p_lang = 'vi' then greatest(best_chain_vi, p_chain) else best_chain_vi end,
    best_chain_en = case when not p_online and p_lang = 'en' then greatest(best_chain_en, p_chain) else best_chain_en end,
    best_quiz     = case when p_lang = 'quiz' then greatest(best_quiz, p_chain) else best_quiz end
  where id = uid;
end $$;
revoke execute on function public.record_game(boolean, int, text, int, boolean) from public, anon;
grant execute on function public.record_game(boolean, int, text, int, boolean) to authenticated;

-- ---------- Cừu 🐑 & cửa hàng ----------
-- Giá vật phẩm (phải giống danh sách trong js/shop.js). Thêm món mới: thêm 1 dòng ở đây và trong shop.js.
create or replace function public.item_price(p_item text)
returns int language sql immutable set search_path = '' as $$
  select case p_item
    when 't_heart' then 0 when 't_banana' then 100 when 't_tomato' then 100 when 't_rose' then 120 when 't_egg' then 120
    when 't_kiss' then 150 when 't_slipper' then 150 when 't_water' then 150 when 't_ghost' then 180 when 't_hammer' then 200
    when 't_cake' then 200 when 't_firework' then 250
    when 's_hi' then 0 when 's_haha' then 0 when 's_ga' then 100 when 's_ez' then 100 when 's_fire' then 100 when 's_cry' then 100
    when 's_clown' then 120 when 's_pray' then 120 when 's_shock' then 120 when 's_wait' then 120
    when 's_via' then 150 when 's_quiet' then 150 when 's_salute' then 150 when 's_sheep' then 200
    when 'f_candy' then 150 when 'f_mint' then 150 when 'f_sakura' then 200 when 'f_ice' then 250 when 'f_neon' then 300
    when 'f_fire' then 300 when 'f_rainbow' then 350 when 'f_wool' then 400 when 'f_angel' then 450 when 'f_crown' then 500
    else null end;
$$;

-- Cộng cừu (mỗi câu đúng 2 cừu). Giới hạn 100 cừu mỗi lần gửi và 3000 cừu mỗi ngày để chống gian lận.
create or replace function public.earn_sheep(p_n int)
returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); add int; bal int;
begin
  if uid is null then return 0; end if;
  p_n := greatest(0, least(coalesce(p_n, 0), 100));
  update public.profiles set sheep_today = 0, sheep_day = current_date
    where id = uid and (sheep_day is distinct from current_date);
  select least(p_n, greatest(0, 3000 - sheep_today)) into add from public.profiles where id = uid;
  update public.profiles set sheep = sheep + coalesce(add, 0), sheep_total = sheep_total + coalesce(add, 0), sheep_today = sheep_today + coalesce(add, 0)
    where id = uid returning sheep into bal;
  return coalesce(bal, 0);
end $$;

-- Mua vật phẩm: trừ cừu trên máy chủ, trả về số cừu còn lại
create or replace function public.buy_item(p_item text)
returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); price int := public.item_price(p_item); bal int;
begin
  if uid is null then raise exception 'Chưa đăng nhập'; end if;
  if price is null then raise exception 'Vật phẩm không tồn tại'; end if;
  update public.profiles set sheep = sheep - price, items = array_append(items, p_item)
    where id = uid and sheep >= price and not (p_item = any(items))
    returning sheep into bal;
  if bal is null then raise exception 'Không đủ cừu hoặc đã có món này'; end if;
  return bal;
end $$;

-- Đeo khung ảnh đại diện ('' = gỡ khung)
create or replace function public.equip_frame(p_item text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  if coalesce(p_item, '') = '' then update public.profiles set frame = '' where id = uid; return; end if;
  if left(p_item, 2) <> 'f_' or public.item_price(p_item) is null then raise exception 'Khung không tồn tại'; end if;
  update public.profiles set frame = p_item where id = uid and (p_item = any(items) or public.item_price(p_item) = 0);
end $$;

revoke execute on function public.earn_sheep(int) from public, anon;
revoke execute on function public.buy_item(text) from public, anon;
revoke execute on function public.equip_frame(text) from public, anon;
grant execute on function public.earn_sheep(int) to authenticated;
grant execute on function public.buy_item(text) to authenticated;
grant execute on function public.equip_frame(text) to authenticated;

-- ---------- Bảng xếp hạng (không tính tài khoản khách) ----------
-- p_kind: 'wins' (trận thắng online) | 'vi' | 'en' (kỷ lục chuỗi chơi đơn) | 'quiz' (bàn thắng đố vui) | 'sheep' (tổng cừu kiếm được)
drop function if exists public.get_leaderboard();
drop function if exists public.get_leaderboard(text);
create function public.get_leaderboard(p_kind text default 'wins')
returns table (display_name text, avatar text, wins int, games int, best_chain_vi int, best_chain_en int, best_quiz int, frame text, sheep_total int)
language sql stable security definer set search_path = '' as $$
  select p.display_name, p.avatar, p.wins, p.games, p.best_chain_vi, p.best_chain_en, p.best_quiz, p.frame, p.sheep_total
  from public.profiles p
  join auth.users u on u.id = p.id
  where coalesce(u.is_anonymous, false) = false
    and case p_kind when 'vi' then p.best_chain_vi > 0 when 'en' then p.best_chain_en > 0 when 'quiz' then p.best_quiz > 0 when 'sheep' then p.sheep_total > 0 else p.wins > 0 end
  order by case p_kind when 'vi' then p.best_chain_vi when 'en' then p.best_chain_en when 'quiz' then p.best_quiz when 'sheep' then p.sheep_total else p.wins end desc,
           p.games asc
  limit 20;
$$;
grant execute on function public.get_leaderboard(text) to anon, authenticated;

-- ---------- Kênh chat chung (lưu 40 tin gần nhất để người mới vào xem lại) ----------
create table if not exists public.chat_messages (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name       text not null check (char_length(name) between 1 and 20),
  avatar     text not null default '🐱' check (char_length(avatar) <= 8),
  text       text not null check (char_length(text) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_created_idx on public.chat_messages (created_at desc);
alter table public.chat_messages enable row level security;
drop policy if exists "Ai cũng đọc được chat" on public.chat_messages;
create policy "Ai cũng đọc được chat" on public.chat_messages for select using (true);
drop policy if exists "Gửi tin của chính mình" on public.chat_messages;
create policy "Gửi tin của chính mình" on public.chat_messages
  for insert to authenticated with check ((select auth.uid()) = user_id);

-- Tự xóa tin cũ, chỉ giữ 500 tin gần nhất cho nhẹ
create or replace function public.trim_chat()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.chat_messages
  where id < (select id from public.chat_messages order by id desc offset 500 limit 1);
  return null;
end $$;
drop trigger if exists chat_trim on public.chat_messages;
create trigger chat_trim after insert on public.chat_messages
  for each statement execute function public.trim_chat();

-- ---------- Báo từ thiếu (người chơi gửi từ bị báo sai để chủ web xem xét) ----------
-- Xem trong Supabase: Table Editor > word_reports. Từ đúng thì thêm vào vi.txt hoặc en-extra.txt.
create table if not exists public.word_reports (
  id         bigint generated always as identity primary key,
  word       text not null check (char_length(word) between 1 and 40),
  lang       text not null check (lang in ('vi', 'en')),
  name       text,
  user_id    uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.word_reports enable row level security;
drop policy if exists "Người chơi gửi báo cáo từ" on public.word_reports;
create policy "Người chơi gửi báo cáo từ" on public.word_reports
  for insert to authenticated with check ((select auth.uid()) = user_id);

-- ---------- Góp ý của người chơi ----------
-- Xem trong Supabase: Table Editor > feedback. (Nếu điền feedbackEmail trong config.js thì góp ý còn được gửi về email.)
create table if not exists public.feedback (
  id         bigint generated always as identity primary key,
  kind       text check (char_length(kind) <= 40),
  name       text check (char_length(name) <= 40),
  contact    text check (char_length(contact) <= 80),
  message    text not null check (char_length(message) between 1 and 2000),
  game       text check (char_length(game) <= 60),
  device     text check (char_length(device) <= 200),
  user_id    uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
drop policy if exists "Ai cũng gửi được góp ý" on public.feedback;
create policy "Ai cũng gửi được góp ý" on public.feedback for insert to anon, authenticated with check (true);

-- =========================================================
-- Ảnh đại diện đặc biệt (máy chủ kiểm tra, sửa code trên trình duyệt cũng không lách được):
--  • chibi c:1 … c:9 : chỉ tài khoản đã đăng nhập (Google / email), khách thì bị đổi về 🐱
--  • VIP v:1         : chỉ đúng 1 tài khoản Google kieule.257078@gmail.com
-- =========================================================
create or replace function public.guard_chibi_avatar()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  anon boolean; mail text; prov jsonb;
begin
  if new.avatar like 'c:%' or new.avatar like 'v:%' then
    select u.is_anonymous, lower(u.email), u.raw_app_meta_data -> 'providers'
      into anon, mail, prov
      from auth.users u where u.id = auth.uid();
    if new.avatar like 'c:%' and (new.avatar !~ '^c:[1-9]$' or coalesce(anon, true)) then
      new.avatar := '🐱';
    end if;
    if new.avatar like 'v:%' and not (new.avatar = 'v:1' and coalesce(anon, true) = false
        and mail = 'kieule.257078@gmail.com' and coalesce(prov ? 'google', false)) then
      new.avatar := '🐱';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_chibi_guard on public.profiles;
create trigger profiles_chibi_guard before insert or update of avatar on public.profiles
  for each row execute function public.guard_chibi_avatar();

drop trigger if exists chat_chibi_guard on public.chat_messages;
create trigger chat_chibi_guard before insert on public.chat_messages
  for each row execute function public.guard_chibi_avatar();
