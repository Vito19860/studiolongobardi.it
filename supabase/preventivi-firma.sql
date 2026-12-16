-- Studio Longobardi · firma dei preventivi con codice OTP (pagina /firma)
-- Da eseguire una volta nel SQL Editor di Supabase, DOPO preventivi.sql. Si può rieseguire senza danni.

alter table public.preventivi add column if not exists token          text unique;
alter table public.preventivi add column if not exists inviato_il     timestamptz;
alter table public.preventivi add column if not exists accettato_il   timestamptz;
alter table public.preventivi add column if not exists firma          jsonb;
alter table public.preventivi add column if not exists otp_hash       text;
alter table public.preventivi add column if not exists otp_scade      timestamptz;
alter table public.preventivi add column if not exists otp_tentativi  int not null default 0;
alter table public.preventivi add column if not exists otp_inviati    int not null default 0;
alter table public.preventivi add column if not exists otp_ultimo     timestamptz;

-- un preventivo firmato non si può più modificare dall'area staff (si può solo duplicare)
drop policy if exists "staff modifica preventivi" on public.preventivi;
create policy "staff modifica preventivi" on public.preventivi for update to authenticated
  using (public.mio_ruolo() is not null and firma is null)
  with check (public.mio_ruolo() is not null and firma is null);
