-- Studio Longobardi · preventivi: anche la segreteria (Rita) può eliminare le bozze mai inviate.
-- La direzione continua a poter eliminare qualsiasi preventivo. Si può rieseguire senza danni.
drop policy if exists "direzione elimina preventivi" on public.preventivi;
drop policy if exists "elimina preventivi" on public.preventivi;
create policy "elimina preventivi" on public.preventivi for delete to authenticated using (
  public.mio_ruolo() = 'direzione'
  or (public.mio_ruolo() = 'segreteria' and stato = 'bozza' and token is null and firma is null)
);
