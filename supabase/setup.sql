-- 나만의 교사 도구함: 담벼락에 필요한 표와 규칙
-- Supabase의 SQL Editor에 통째로 붙여 넣고 한 번 실행한다.

-- 1. 표 두 개 -------------------------------------------------

create table public.walls (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  code       text not null unique,
  title      text not null check (char_length(title) between 1 and 60),
  question   text not null default '' check (char_length(question) <= 200),
  is_open    boolean not null default true,   -- 학생이 글을 올릴 수 있는가
  approve    boolean not null default false,  -- 교사가 확인한 뒤 보여 줄 것인가
  version    bigint not null default 1,       -- 바뀔 때마다 1씩 커진다
  created_at timestamptz not null default now()
);

create table public.posts (
  id         uuid primary key default gen_random_uuid(),
  wall_id    uuid not null references public.walls (id) on delete cascade,
  nickname   text not null check (char_length(nickname) between 1 and 12),
  body       text not null default '' check (char_length(body) <= 500),
  photo      uuid unique,                     -- 사진 파일 이름
  hidden     boolean not null default false,
  created_at timestamptz not null default now(),
  check (body <> '' or photo is not null)
);

create index posts_wall_idx on public.posts (wall_id, created_at);

-- 담벼락 주소는 데이터베이스가 짓는다. 헷갈리는 글자(0, o, 1, l, i)는 뺐다.
create function public.make_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('23456789abcdefghjkmnpqrstuvwxyz', 1 + (get_byte(b, n) % 31), 1), '')
  from (select extensions.gen_random_bytes(10) as b) r, generate_series(0, 9) as n;
$$;
alter table public.walls alter column code set default public.make_code();

-- 글이나 설정이 바뀌면 version을 올린다. 학생 화면은 이 숫자만 보고 새로 받을지 정한다.
create function public.bump_wall() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.walls set version = version + 1
  where id = coalesce(new.wall_id, old.wall_id);
  return null;
end $$;
create trigger posts_changed after insert or update or delete on public.posts
  for each row execute function public.bump_wall();

create function public.bump_self() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.title, new.question, new.is_open, new.approve)
     is distinct from (old.title, old.question, old.is_open, old.approve) then
    new.version := old.version + 1;
  end if;
  return new;
end $$;
create trigger wall_changed before update on public.walls
  for each row execute function public.bump_self();

-- 2. 교사: 로그인한 사람은 자기 것만 ---------------------------

alter table public.walls enable row level security;
alter table public.posts enable row level security;

revoke all on public.walls, public.posts from anon, authenticated;
grant select, delete on public.walls, public.posts to authenticated;
grant insert (title, question, approve) on public.walls to authenticated;
grant update (title, question, is_open, approve) on public.walls to authenticated;
grant update (hidden) on public.posts to authenticated;

create policy "내 담벼락만" on public.walls for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

create policy "내 담벼락의 글만" on public.posts for all to authenticated
  using (wall_id in (select id from public.walls where owner = (select auth.uid())))
  with check (wall_id in (select id from public.walls where owner = (select auth.uid())));

-- 3. 학생: 표는 못 보고, 아래 함수만 부른다 ----------------------

-- 담벼락 읽기. 내가 본 번호와 같으면 글을 보내지 않아 전송량을 아낀다.
create function public.read_wall(p_code text, p_seen bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w public.walls;
begin
  select * into w from public.walls where code = p_code;
  if not found then return null; end if;
  if w.version = p_seen then return jsonb_build_object('version', w.version); end if;
  return jsonb_build_object(
    'version', w.version, 'title', w.title, 'question', w.question,
    'is_open', w.is_open, 'approve', w.approve,
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nickname', p.nickname, 'body', p.body, 'photo', p.photo) order by p.created_at)
      from public.posts p where p.wall_id = w.id and not p.hidden), '[]'::jsonb));
end $$;

-- 글 올리기. 숨김 여부는 학생이 아니라 담벼락 설정이 정한다.
create function public.add_post(p_code text, p_nickname text, p_body text, p_photo uuid default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare w public.walls;
begin
  select * into w from public.walls where code = p_code for update;
  if not found then raise exception 'WALL_NOT_FOUND'; end if;
  if not w.is_open then raise exception 'WALL_CLOSED'; end if;
  if (select count(*) from public.posts where wall_id = w.id) >= 300 then
    raise exception 'WALL_FULL'; end if;
  if (select count(*) from public.posts
      where wall_id = w.id and created_at > now() - interval '1 minute') >= 90 then
    raise exception 'TOO_FAST'; end if;
  if p_photo is not null and (select count(*) from storage.objects
      where bucket_id = 'wall' and name in (p_code || '/' || p_photo || '.jpg',
                                            p_code || '/' || p_photo || '_s.jpg')) <> 2 then
    raise exception 'PHOTO_MISSING'; end if;
  insert into public.posts (wall_id, nickname, body, photo, hidden)
  values (w.id, btrim(p_nickname), btrim(p_body), p_photo, w.approve);
  return case when w.approve then 'waiting' else 'shown' end;
end $$;

-- 4. 사진: 열려 있는 담벼락의 폴더에만 올린다 --------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wall', 'wall', true, 716800, array['image/jpeg']);

create function public.can_upload(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name ~ '^[2-9a-z]{10}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(_s)?\.jpg$'
     and exists (select 1 from public.walls where code = split_part(p_name, '/', 1) and is_open)
     and (select count(*) from storage.objects
          where bucket_id = 'wall' and name like split_part(p_name, '/', 1) || '/%') < 600;
$$;

create function public.is_my_wall(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.walls where code = p_code and owner = auth.uid());
$$;

create policy "열린 담벼락에 사진 올리기" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'wall' and public.can_upload(name));
create policy "내 담벼락 사진 보기" on storage.objects for select to authenticated
  using (bucket_id = 'wall' and public.is_my_wall(split_part(name, '/', 1)));
create policy "내 담벼락 사진 지우기" on storage.objects for delete to authenticated
  using (bucket_id = 'wall' and public.is_my_wall(split_part(name, '/', 1)));

-- 5. 함수는 필요한 것만 연다 ------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.read_wall(text, bigint), public.add_post(text, text, text, uuid),
  public.can_upload(text) to anon, authenticated;
grant execute on function public.is_my_wall(text), public.make_code() to authenticated;
