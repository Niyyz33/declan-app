-- one line per buzz attempt, so a buzz that never reaches the phone can be seen (and the scraper can fall back to Pushover)
create table if not exists push_log (id bigserial primary key, at timestamptz default now(), source text, ref text, subs int, sent int, codes text);
alter table push_log enable row level security;
