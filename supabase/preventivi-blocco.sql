-- Studio Longobardi · preventivi: blocco dopo l'invio, sblocco solo da Vito, scadenza dell'offerta (15 giorni)
-- Da eseguire una volta nel SQL Editor di Supabase, DOPO preventivi.sql e preventivi-firma.sql.
-- Si può rieseguire senza danni. Non cancella e non cambia i preventivi esistenti (aggiunge solo la scadenza a quelli già inviati).

alter table public.preventivi add column if not exists scade_il      timestamptz;
alter table public.preventivi add column if not exists sbloccato_il  timestamptz;
alter table public.preventivi add column if not exists sbloccato_da  text;

-- preventivi già inviati e non firmati: valgono 15 giorni dall'invio
update public.preventivi
   set scade_il = inviato_il + interval '15 days'
 where token is not null and firma is null and scade_il is null and inviato_il is not null;

-- Regole sulle modifiche fatte dall'area staff (utente collegato).
-- Il server del sito (invio e firma) lavora con la chiave di servizio e non passa da qui.
create or replace function public.preventivi_blocco() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;

  if old.firma is not null then
    raise exception 'Preventivo firmato: non si può modificare (usa Duplica)';
  end if;

  if old.token is not null then
    -- sblocco: lo può fare solo Vito; il link inviato al cliente smette di funzionare
    if new.token is null then
      if lower(coalesce(auth.jwt() ->> 'email', '')) <> 'vito@studiolongobardi.it' then
        raise exception 'Solo Vito Longobardi può sbloccare un preventivo inviato';
      end if;
      new.stato        := 'bozza';
      new.scade_il     := null;
      new.otp_hash     := null;
      new.otp_scade    := null;
      new.sbloccato_il := now();
      new.sbloccato_da := (select nome from public.staff where user_id = auth.uid());
      return new;
    end if;
    -- preventivo inviato: si può cambiare solo lo stato, non il contenuto
    if new.cliente    is distinct from old.cliente
    or new.voci       is distinct from old.voci
    or new.condizioni is distinct from old.condizioni
    or new.relazione  is distinct from old.relazione
    or new.totali     is distinct from old.totali
    or new.token      is distinct from old.token
    or new.scade_il   is distinct from old.scade_il then
      raise exception 'Preventivo inviato: per modificarlo serve lo sblocco di Vito Longobardi';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists preventivi_blocco on public.preventivi;
create trigger preventivi_blocco before update on public.preventivi
  for each row execute function public.preventivi_blocco();
