-- Run once in the Supabase SQL editor.
create table jobs (
  id uuid primary key default gen_random_uuid(),
  url text unique,
  company text not null,
  title text not null,
  aliases text[] not null default '{}',
  location text,
  salary text,
  closes_on date,
  description text,
  notes text not null default '',
  status text not null default 'applied'
    check (status in ('applied','assessment','interview','offer','rejected','withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table emails (
  gmail_id text primary key,
  job_id uuid references jobs on delete cascade,
  thread_id text,
  from_addr text,
  subject text,
  received_at timestamptz not null,
  kind text not null,
  summary text,
  needs_review boolean not null default false,
  result jsonb,
  created_at timestamptz not null default now()
);

create table assessments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs on delete cascade,
  email_id text references emails on delete set null,
  title text not null,
  url text,
  due_at timestamptz,
  due_text text,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

create table events (
  id bigint generated always as identity primary key,
  job_id uuid not null references jobs on delete cascade,
  email_id text references emails on delete set null,
  at timestamptz not null default now(),
  detail text not null
);

create table sync_state (
  id boolean primary key default true check (id),
  last_sync_at timestamptz
);
insert into sync_state values (true, null);

create table login_failures (
  ip text not null,
  at timestamptz not null default now()
);

create index on emails (job_id);
create index on assessments (job_id);
create index on events (job_id, at);
create index on login_failures (ip, at);

-- RLS with no policies: the public Supabase API can read and write nothing.
-- The website connects directly as the table owner.
alter table jobs enable row level security;
alter table emails enable row level security;
alter table assessments enable row level security;
alter table events enable row level security;
alter table sync_state enable row level security;
alter table login_failures enable row level security;
