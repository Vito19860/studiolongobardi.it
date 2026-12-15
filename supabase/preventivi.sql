-- Studio Longobardi · preventivatore dell'area staff (/preventivi)
-- Da eseguire una volta nel SQL Editor di Supabase. Si può rieseguire senza danni.
-- Chi li usa: tutto lo staff attivo crea e modifica i preventivi; solo la direzione li elimina.

create table if not exists public.preventivi (
  id              uuid primary key default gen_random_uuid(),
  anno            int  not null default extract(year from now())::int,
  progressivo     int,
  numero          text unique,
  stato           text not null default 'bozza' check (stato in ('bozza','inviato','accettato','rifiutato')),
  cliente         jsonb not null default '{}'::jsonb,   -- ragione sociale, referente, P.IVA/CF, indirizzo, email, telefono
  voci            jsonb not null default '[]'::jsonb,   -- righe del preventivo
  condizioni      jsonb not null default '{}'::jsonb,   -- date, acconto, rate, cassa, IVA, ritenuta, omaggi
  relazione       text,
  totali          jsonb not null default '{}'::jsonb,
  creato_da       uuid default auth.uid(),
  creato_da_nome  text,
  modificato_da   text,
  creato_il       timestamptz not null default now(),
  aggiornato_il   timestamptz not null default now()
);

-- numero progressivo per anno (es. 12/2027) e nome di chi crea / modifica
create or replace function public.preventivi_numero() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.progressivo is null then
      perform pg_advisory_xact_lock(hashtext('preventivi_' || new.anno));
      select coalesce(max(progressivo), 0) + 1 into new.progressivo from public.preventivi where anno = new.anno;
    end if;
    new.numero := new.progressivo || '/' || new.anno;
    new.creato_da_nome := (select nome from public.staff where user_id = auth.uid());
  end if;
  new.modificato_da := (select nome from public.staff where user_id = auth.uid());
  new.aggiornato_il := now();
  return new;
end $$;
drop trigger if exists preventivi_numero on public.preventivi;
create trigger preventivi_numero before insert or update on public.preventivi
  for each row execute function public.preventivi_numero();

alter table public.preventivi enable row level security;
drop policy if exists "staff legge preventivi" on public.preventivi;
create policy "staff legge preventivi" on public.preventivi for select to authenticated using (public.mio_ruolo() is not null);
drop policy if exists "staff crea preventivi" on public.preventivi;
create policy "staff crea preventivi" on public.preventivi for insert to authenticated with check (public.mio_ruolo() is not null);
drop policy if exists "staff modifica preventivi" on public.preventivi;
create policy "staff modifica preventivi" on public.preventivi for update to authenticated using (public.mio_ruolo() is not null) with check (public.mio_ruolo() is not null);
drop policy if exists "direzione elimina preventivi" on public.preventivi;
create policy "direzione elimina preventivi" on public.preventivi for delete to authenticated using (public.mio_ruolo() = 'direzione');

grant select, insert, update, delete on public.preventivi to authenticated;
