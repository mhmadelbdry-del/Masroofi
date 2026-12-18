-- Guessing a household's join code was free: every wrong code cost nothing.
-- Each attempt is now recorded, and ten in an hour is the cap.

create table if not exists join_code_attempts (
  user_id text not null,
  at timestamptz not null default now()
);

create index if not exists join_code_attempts_idx on join_code_attempts (user_id, at);
