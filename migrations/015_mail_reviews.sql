alter table online_mail add column if not exists privacy_text text not null default '';
alter table online_mail add column if not exists review_url text not null default '';
alter table online_mail add column if not exists review_subject text not null default '';
alter table online_mail add column if not exists review_body text not null default '';

alter table reservations add column if not exists review_email_sent_at timestamptz;
