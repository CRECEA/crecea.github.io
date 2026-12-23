-- Crecea: todo lo que se guarda en la nube. Se ejecuta una vez en Supabase → SQL Editor.
create table public.registros (
  usuario uuid not null default auth.uid() references auth.users on delete cascade,
  k text not null check (length(k) between 3 and 200),
  a text not null check (a in ('negocios', 'productos', 'clientes', 'ventas', 'movimientos', 'fotos')),
  d jsonb not null check (jsonb_typeof(d) = 'object' and length(d::text) < 700000),
  s bigint not null,
  primary key (usuario, k)
);
create unique index registros_orden on public.registros (usuario, s);
create sequence public.registros_s;

-- Cada persona solo ve y toca lo suyo; sin sesión no se ve nada.
alter table public.registros enable row level security;
create policy "ver lo mío" on public.registros for select to authenticated using ((select auth.uid()) = usuario);
revoke all on public.registros from anon, authenticated;
revoke all on sequence public.registros_s from anon, authenticated;
grant select on public.registros to authenticated;

-- Única forma de escribir. Cada registro trae la versión `s` que se leyó (0 si no existía): si otro dispositivo
-- se adelantó, no se guarda y se devuelve su clave para volver a combinar.
create function public.subir(cuenta uuid, regs jsonb) returns text[]
language plpgsql security definer set search_path = '' as $$
declare yo uuid := auth.uid(); r record; hay bigint; choque text[] := '{}';
begin
  if yo is null or yo is distinct from cuenta then raise exception 'sin sesión' using errcode = '42501'; end if;
  if jsonb_typeof(regs) <> 'array' or jsonb_array_length(regs) > 200 then raise exception 'lote no válido'; end if;
  -- Un lote por persona a la vez: así `s` siempre crece en el orden en que se guarda.
  perform pg_advisory_xact_lock(hashtextextended(yo::text, 0));
  for r in select x->>'k' as k, x->>'a' as a, x->'d' as d, coalesce((x->>'s')::bigint, 0) as s from jsonb_array_elements(regs) x loop
    select t.s into hay from public.registros t where t.usuario = yo and t.k = r.k;
    if coalesce(hay, 0) <> r.s then choque := choque || r.k; continue; end if;
    insert into public.registros (usuario, k, a, d, s) values (yo, r.k, r.a, r.d, nextval('public.registros_s'))
      on conflict (usuario, k) do update set d = excluded.d, s = excluded.s;
  end loop;
  return choque;
end $$;
revoke all on function public.subir(uuid, jsonb) from public, anon;
grant execute on function public.subir(uuid, jsonb) to authenticated;

-- Avisa a los demás dispositivos de la misma persona.
alter publication supabase_realtime add table public.registros;

-- Lector con IA: cuántas páginas ha leído hoy cada persona. Devuelve false al llegar al máximo.
create table public.lecturas (
  usuario uuid not null references auth.users on delete cascade,
  dia date not null,
  n int not null,
  primary key (usuario, dia)
);
alter table public.lecturas enable row level security;
revoke all on public.lecturas from anon, authenticated;
create function public.usar_lector() returns boolean
language plpgsql security definer set search_path = '' as $$
declare yo uuid := auth.uid(); van int;
begin
  if yo is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  insert into public.lecturas as l (usuario, dia, n) values (yo, current_date, 1)
    on conflict (usuario, dia) do update set n = l.n + 1 where l.n < 30 returning n into van;
  return van is not null;
end $$;
revoke all on function public.usar_lector() from public, anon;
grant execute on function public.usar_lector() to authenticated;
