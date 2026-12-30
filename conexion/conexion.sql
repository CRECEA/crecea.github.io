-- Conexiones con asistentes (Claude, Codex, Antigravity…). Se ejecuta una vez en Supabase → SQL Editor, después de supabase.sql.
-- Cada conexión tiene su llave: aquí solo queda su huella, abre un solo negocio y se borra desde Ajustes.
create table public.conexiones (
  id uuid primary key default gen_random_uuid(),
  usuario uuid not null default auth.uid() references auth.users on delete cascade,
  negocio text not null check (length(negocio) between 3 and 100),
  nombre text not null check (length(nombre) between 1 and 40),
  huella text not null unique check (huella ~ '^[0-9a-f]{64}$'),
  creada timestamptz not null default now(),
  usada timestamptz
);
alter table public.conexiones enable row level security;
create policy "ver mis conexiones" on public.conexiones for select to authenticated using ((select auth.uid()) = usuario);
create policy "crear mis conexiones" on public.conexiones for insert to authenticated with check ((select auth.uid()) = usuario);
create policy "quitar mis conexiones" on public.conexiones for delete to authenticated using ((select auth.uid()) = usuario);
revoke all on public.conexiones from anon, authenticated;
grant select (id, usuario, negocio, nombre, creada, usada), insert (negocio, nombre, huella), delete on public.conexiones to authenticated;

-- Lo que el asistente propone y espera un «sí». Confirmar dos veces devuelve el mismo resultado, sin repetir la venta.
create table public.propuestas (
  conexion uuid not null references public.conexiones on delete cascade,
  codigo text not null check (length(codigo) between 6 and 40),
  d jsonb not null check (length(d::text) < 60000),
  creada timestamptz not null default now(),
  hecho text,
  primary key (conexion, codigo)
);
alter table public.propuestas enable row level security;
revoke all on public.propuestas from anon, authenticated;

-- La llave sola no basta: solo el servidor de conexion/ conoce el pase (secreto PASE; aquí está su huella). Así nadie puede
-- saltárselo para leer costos o escribir registros a su manera.
create function public.conexion_de(llave text, pase text) returns public.conexiones
language sql stable security definer set search_path = '' as $$
  select c from public.conexiones c where c.huella = encode(sha256(convert_to(llave, 'UTF8')), 'hex')
    and encode(sha256(convert_to(pase, 'UTF8')), 'hex') = 'b8922cfdc7b1faac5c32ce72b8ecd486b94b86ac2ed1e096c51e64d24549d06b'
$$;
revoke all on function public.conexion_de(text, text) from public, anon, authenticated;

-- Foto coherente del negocio en una sola consulta. `base` es la última versión guardada en la cuenta.
create function public.asistente_leer(llave text, pase text, desde bigint default null, hasta bigint default null, num int default null, codigo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.conexiones := public.conexion_de(llave, pase); r jsonb;
begin
  if c.id is null then return null; end if;
  update public.conexiones set usada = now() where id = c.id and (usada is null or usada < now() - interval '1 minute');
  with x as materialized (select a, d, s from public.registros where usuario = c.usuario and a <> 'fotos'),
  v as (select d from x where a = 'ventas' and d->>'negocio_id' = c.negocio),
  m as (select d, d ? 'ed' or coalesce(d->>'origen' = any (array(select v.d->>'id' from v where v.d ? 'ediciones')), false) as suelto from x where a = 'movimientos' and d->>'negocio_id' = c.negocio)
  select jsonb_build_object(
    'base', (select coalesce(max(s), 0) from public.registros where usuario = c.usuario),
    'negocio', (select d - 'logo' - 'clave' - 'fiscal' from x where a = 'negocios' and d->>'id' = c.negocio and not d ? 'baja'),
    'productos', (select coalesce(jsonb_agg(d), '[]') from x where a = 'productos' and d->>'negocio_id' = c.negocio and not d ? 'baja'),
    'clientes', (select coalesce(jsonb_agg(d), '[]') from x where a = 'clientes' and d->>'negocio_id' = c.negocio),
    'movimientos', (select coalesce(jsonb_agg(y), '[]') from (
      select jsonb_build_object('producto_id', d->>'producto_id', 'cant', sum((d->>'cant')::int)) y from m where not suelto group by d->>'producto_id'
      union all select jsonb_build_object('producto_id', d->>'producto_id', 'cant', (d->>'cant')::int, 'origen', d->>'origen', 'ed', d->>'ed') from m where suelto) t),
    'corregidas', (select coalesce(jsonb_agg(jsonb_build_object('id', d->'id', 'estado', d->'estado', 'ediciones', d->'ediciones')), '[]') from v where d ? 'ediciones'),
    'numero', (select coalesce(max((d->>'numero')::int), 0) from v),
    'ventas', (select coalesce(jsonb_agg(d), '[]') from v where not d ? 'baja' and ((d->>'numero')::int = num or (d->>'fecha')::bigint >= desde and (d->>'fecha')::bigint < hasta)),
    'propuesta', (select jsonb_build_object('d', p.d, 'hecho', p.hecho, 'vencida', p.creada < now() - interval '30 minutes') from public.propuestas p where p.conexion = c.id and p.codigo = asistente_leer.codigo)
  ) into r;
  return r;
end $$;

create function public.asistente_proponer(llave text, pase text, codigo text, d jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare c public.conexiones := public.conexion_de(llave, pase);
begin
  if c.id is null then return false; end if;
  delete from public.propuestas p where p.conexion = c.id and p.creada < now() - interval '30 days';
  insert into public.propuestas (conexion, codigo, d) values (c.id, asistente_proponer.codigo, asistente_proponer.d);
  return true;
end $$;

-- Guarda todo o nada, y solo si la cuenta no cambió desde que se leyó (`base`): así dos ventas a la vez no se llevan la
-- misma unidad ni el mismo número. `subir()` usa el mismo turno por persona.
create function public.asistente_guardar(llave text, pase text, codigo text, base bigint, regs jsonb, hecho text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.conexiones := public.conexion_de(llave, pase); p public.propuestas; r jsonb;
begin
  if c.id is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(c.usuario::text, 0));
  select * into p from public.propuestas t where t.conexion = c.id and t.codigo = asistente_guardar.codigo;
  if p.codigo is null or p.hecho is null and p.creada < now() - interval '30 minutes' then return jsonb_build_object('error', 'vencida'); end if;
  if p.hecho is not null then return jsonb_build_object('hecho', p.hecho); end if;
  if (select coalesce(max(s), 0) from public.registros where usuario = c.usuario) is distinct from base then return jsonb_build_object('error', 'cambio'); end if;
  if jsonb_typeof(regs) <> 'array' or jsonb_array_length(regs) not between 1 and 200 then raise exception 'lote no válido'; end if;
  for r in select * from jsonb_array_elements(regs) loop
    if (r->>'a') not in ('ventas', 'movimientos', 'clientes') or (r->'d'->>'negocio_id') is distinct from c.negocio or (r->'d'->>'id') is null then raise exception 'registro no válido'; end if;
    insert into public.registros (usuario, k, a, d, s) values (c.usuario, (r->>'a') || '_' || (r->'d'->>'id'), r->>'a', r->'d', nextval('public.registros_s'))
      on conflict (usuario, k) do update set d = excluded.d, s = excluded.s where registros.d->>'negocio_id' = c.negocio;
    if not found then raise exception 'registro de otro negocio'; end if;
  end loop;
  update public.propuestas t set hecho = asistente_guardar.hecho where t.conexion = c.id and t.codigo = asistente_guardar.codigo;
  return jsonb_build_object('hecho', hecho);
end $$;
revoke all on function public.asistente_leer(text, text, bigint, bigint, int, text), public.asistente_proponer(text, text, text, jsonb), public.asistente_guardar(text, text, text, bigint, jsonb, text) from public, authenticated;
grant execute on function public.asistente_leer(text, text, bigint, bigint, int, text), public.asistente_proponer(text, text, text, jsonb), public.asistente_guardar(text, text, text, bigint, jsonb, text) to anon;

-- La foto de un solo producto, para enseñar en la web de la tienda los recién llegados. (29-dic-2026)
create or replace function public.asistente_foto(llave text, pase text, producto text) returns text
language sql stable security definer set search_path = '' as $$
  select r.d->>'datos' from public.conexion_de(llave, pase) c join public.registros r on r.usuario = c.usuario
    where r.k = 'fotos_' || producto and r.a = 'fotos' and r.d->>'negocio_id' = c.negocio
$$;
revoke all on function public.asistente_foto(text, text, text) from public, authenticated;
grant execute on function public.asistente_foto(text, text, text) to anon;
