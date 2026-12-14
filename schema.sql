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

-- ---------- Bảng xếp hạng (không tính tài khoản khách) ----------
-- p_kind: 'wins' (trận thắng online) | 'vi' | 'en' (kỷ lục chuỗi chơi đơn) | 'quiz' (điểm đố vui cao nhất)
drop function if exists public.get_leaderboard();
drop function if exists public.get_leaderboard(text);
create function public.get_leaderboard(p_kind text default 'wins')
returns table (display_name text, avatar text, wins int, games int, best_chain_vi int, best_chain_en int, best_quiz int)
language sql stable security definer set search_path = '' as $$
  select p.display_name, p.avatar, p.wins, p.games, p.best_chain_vi, p.best_chain_en, p.best_quiz
  from public.profiles p
  join auth.users u on u.id = p.id
  where coalesce(u.is_anonymous, false) = false
    and case p_kind when 'vi' then p.best_chain_vi > 0 when 'en' then p.best_chain_en > 0 when 'quiz' then p.best_quiz > 0 else p.wins > 0 end
  order by case p_kind when 'vi' then p.best_chain_vi when 'en' then p.best_chain_en when 'quiz' then p.best_quiz else p.wins end desc,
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
