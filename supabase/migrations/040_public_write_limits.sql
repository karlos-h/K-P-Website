-- 040: limits on everything the public can write.
-- Anyone holding the (public) anon key can call these inserts directly, so the
-- browser's own validation and honeypots are not a boundary.

begin;

-- The counting functions are VOLATILE on purpose: a STABLE function uses the
-- calling statement's snapshot, so one bulk insert of 10,000 rows would count
-- zero for every row and walk past the cap.
alter function private.crowd_submission_count(text, uuid) volatile;
alter function private.crowd_photo_report_count(uuid) volatile;

-- ── Crowd POV uploads: real event, at most 100 files waiting, 5 MB each ──
create or replace function private.crowd_upload_allowed(p_name text)
returns boolean language sql volatile security definer set search_path = '' as $$
  select exists (select 1 from public.events e where e.id::text = split_part(p_name, '/', 1))
     and (select count(*) from storage.objects where bucket_id = 'crowd-pov-pending') < 100;
$$;
revoke all on function private.crowd_upload_allowed(text) from public;
grant execute on function private.crowd_upload_allowed(text) to anon, authenticated;

drop policy if exists "Public upload crowd pov pending" on storage.objects;
create policy "Public upload crowd pov pending" on storage.objects
  for insert to anon, authenticated with check (
    bucket_id = 'crowd-pov-pending'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and private.crowd_upload_allowed(name));
update storage.buckets set file_size_limit = 5242880 where id = 'crowd-pov-pending';

-- ── Length and email-format checks ──
-- NOT VALID: applies to new rows only, so an old odd row can't fail the migration.
alter table public.enquiries add constraint enquiries_limits check (
  length(name) between 1 and 120 and length(coalesce(company, '')) <= 160
  and length(coalesce(event_type, '')) <= 160 and length(message) between 1 and 5000
  and length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') not valid;
alter table public.mailing_list add constraint mailing_list_limits check (
  length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  and length(coalesce(first_name, '')) <= 120 and length(coalesce(last_name, '')) <= 120) not valid;
alter table public.media_downloads add constraint media_downloads_limits check (
  length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  and length(coalesce(event_name, '')) <= 200) not valid;
alter table public.crowd_submissions add constraint crowd_submissions_limits check (
  length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(storage_path) <= 100) not valid;
alter table public.crowd_photo_reports add constraint crowd_photo_reports_limits
  check (length(coalesce(details, '')) <= 1000) not valid;

-- ── Enquiries: 20 an hour across the site, admin columns locked ──
-- created_at must be the server's now(): a caller-supplied future date would
-- otherwise count towards the hourly cap forever and lock the form.
create or replace function private.enquiries_last_hour()
returns integer language sql volatile security definer set search_path = '' as $$
  select count(*)::integer from public.enquiries where created_at > now() - interval '1 hour';
$$;
revoke all on function private.enquiries_last_hour() from public;
grant execute on function private.enquiries_last_hour() to anon, authenticated;

drop policy if exists "Public can submit enquiries" on public.enquiries;
create policy "Public can submit enquiries" on public.enquiries
  for insert to anon, authenticated
  with check (status = 'new' and created_at = now() and private.enquiries_last_hour() < 20);

-- ── Mailing list: visitors supply an email and nothing else ──
drop policy if exists "Public can join mailing list from media hub" on public.mailing_list;
drop policy if exists "Public can join mailing list from crowd pov" on public.mailing_list;
create policy "Public can join mailing list" on public.mailing_list
  for insert to anon, authenticated
  with check (source in ('media_hub', 'crowd_pov') and subscribed
    and first_name is null and last_name is null and event_title is null
    and notes is null and order_id is null and order_created_at is null);

-- A repeat signup succeeds silently, so nobody can probe who is on the list.
-- It only skips rows the policy above would accept; otherwise a deliberately bad
-- row would succeed for members and fail for everyone else.
create or replace function private.skip_duplicate_signup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() = 'anon' then
    new.id := gen_random_uuid();
    new.created_at := now();
    if new.source in ('media_hub', 'crowd_pov') and new.subscribed
       and new.first_name is null and new.last_name is null and new.event_title is null
       and new.notes is null and new.order_id is null and new.order_created_at is null
       and exists (select 1 from public.mailing_list where lower(email) = lower(new.email)) then
      return null;
    end if;
  end if;
  return new;
end $$;
revoke all on function private.skip_duplicate_signup() from public;
drop trigger if exists trg_skip_duplicate_signup on public.mailing_list;
create trigger trg_skip_duplicate_signup before insert on public.mailing_list
  for each row execute function private.skip_duplicate_signup();

-- ── The press kit form is gone: stop public writes, keep the table ──
drop policy if exists "Public can log epk downloads" on public.epk_downloads;

-- ── Grants the API roles never use (RLS does not cover TRUNCATE) ──
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
revoke all on public.admins from anon, authenticated;

commit;
