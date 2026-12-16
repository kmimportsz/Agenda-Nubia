begin;
create or replace function agenda_nubia.daily_backup()
returns void language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(18420517);
  insert into agenda_nubia.backups values ((clock_timestamp() at time zone 'America/Sao_Paulo')::date,
    jsonb_build_object(
      'rows',coalesce((select jsonb_agg(to_jsonb(r)) from agenda_nubia.rows r),'[]'),
      'rules',coalesce((select jsonb_agg(to_jsonb(r)) from agenda_nubia.rules r),'[]'),
      'history',coalesce((select jsonb_agg(to_jsonb(h)) from agenda_nubia.history h),'[]'),
      'members',coalesce((select jsonb_agg(to_jsonb(m)) from agenda_nubia.members m),'[]')))
  on conflict (day) do nothing;
end $$;
create extension if not exists pg_cron;
select agenda_nubia.daily_backup();
select cron.schedule('agenda-nubia-daily-backup', '15 6 * * *', 'select agenda_nubia.daily_backup()');
commit;
