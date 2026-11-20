-- AUmor de Patas: vouchers (presente do dono: uma escultura Mini de 10 cm, de graça).
-- Aplicar DEPOIS de 0004_quadros.sql, antes de publicar o código novo na Netlify.
-- Não apaga dados: cria as tabelas de voucher, duas colunas em orders e troca
-- create_order (mesma assinatura) para usar o voucher na mesma transação do pedido.
--
-- Pode rodar mais de uma vez. Quem rodou a primeira versão deste arquivo (a do
-- "N esculturas grátis", de 20/11/2026) roda esta de novo: ela tira as colunas
-- que deixaram de existir (vouchers.free_items e orders.voucher_cents).

create table if not exists vouchers (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Z0-9-]{4,24}$'),
  label       text check (label is null or length(label) <= 120),
  max_uses    integer not null default 1 check (max_uses between 1 and 1000),
  uses        integer not null default 0 check (uses >= 0),
  expires_at  timestamptz,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table vouchers drop column if exists free_items;
create index if not exists vouchers_created on vouchers (created_at desc);

-- Quem usou cada voucher. Uma conta usa o mesmo voucher uma vez só.
create table if not exists voucher_redemptions (
  voucher_id  uuid not null references vouchers (id) on delete restrict,
  order_id    uuid not null references orders (id) on delete cascade,
  user_id     uuid references profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (voucher_id, order_id)
);
create unique index if not exists voucher_redemptions_one_per_user
  on voucher_redemptions (voucher_id, user_id) where user_id is not null;
create index if not exists voucher_redemptions_order on voucher_redemptions (order_id);

-- Como as demais tabelas: RLS ligado e nenhuma política. Só a chave de serviço
-- (a Function) lê e escreve; o navegador nunca fala com o banco.
alter table vouchers enable row level security;
alter table voucher_redemptions enable row level security;

alter table orders add column if not exists voucher_id uuid references vouchers (id) on delete set null;
alter table orders add column if not exists voucher_code text;
alter table orders drop column if exists voucher_cents;

-- Mesma assinatura das versões anteriores. Novidade: o voucher (p_order.voucher_id).
-- A linha do voucher fica travada (for update) até o fim: dois pedidos ao mesmo
-- tempo não passam do número de usos, e a mesma conta não usa duas vezes.
-- A escultura de presente é o item no tamanho 'mini' (content/estatua.ts,
-- voucherSize): pedido com voucher tem exatamente uma; pedido sem voucher, nenhuma.
create or replace function create_order(p_order jsonb, p_items jsonb) returns uuid
language plpgsql as $$
declare
  v_id      uuid;
  v_user    uuid := nullif(p_order->>'user_id', '')::uuid;
  v_voucher vouchers%rowtype;
  v_gifts   integer;
begin
  if nullif(p_order->>'voucher_id', '') is not null then
    select * into v_voucher from vouchers where id = (p_order->>'voucher_id')::uuid for update;
    if not found or not v_voucher.active then raise exception 'voucher_invalid'; end if;
    if v_voucher.expires_at is not null and v_voucher.expires_at < now() then
      raise exception 'voucher_expired';
    end if;
    if v_voucher.uses >= v_voucher.max_uses then raise exception 'voucher_used_up'; end if;
    if v_user is not null and exists (
      select 1 from voucher_redemptions where voucher_id = v_voucher.id and user_id = v_user
    ) then
      raise exception 'voucher_already_used';
    end if;
  end if;

  select count(*) into v_gifts from jsonb_array_elements(p_items) as i
  where coalesce(i->>'product_type', 'escultura') = 'escultura' and i->>'size_id' = 'mini';
  if v_gifts <> (case when v_voucher.id is null then 0 else 1 end) then
    raise exception 'voucher_item_mismatch';
  end if;

  insert into orders (code, view_token, user_id, customer_name, customer_phone, city,
                      delivery_method, shipping_address, notes,
                      estimate_cents, discount_cents, voucher_id, voucher_code,
                      consent_at)
  values (p_order->>'code', p_order->>'view_token', v_user,
          p_order->>'customer_name', p_order->>'customer_phone', p_order->>'city',
          nullif(p_order->>'delivery_method', ''),
          case when jsonb_typeof(p_order->'shipping_address') = 'object'
               then p_order->'shipping_address' end,
          p_order->>'notes', nullif(p_order->>'estimate_cents', '')::integer,
          coalesce(nullif(p_order->>'discount_cents', '')::integer, 0),
          v_voucher.id, v_voucher.code,
          (p_order->>'consent_at')::timestamptz)
  returning id into v_id;

  insert into order_items (order_id, preview_id, size_id, pose_id, color_id, pet_name,
                           product_type, options, unit_cents, catalog_version)
  select v_id, (i->>'preview_id')::uuid, i->>'size_id', i->>'pose_id', i->>'color_id',
         i->>'pet_name', coalesce(i->>'product_type', 'escultura'),
         case when jsonb_typeof(i->'options') = 'object' then i->'options'
              else jsonb_strip_nulls(jsonb_build_object('productType', 'escultura',
                   'sizeId', i->>'size_id', 'poseId', i->>'pose_id',
                   'colorId', i->>'color_id', 'petName', i->>'pet_name')) end,
         -- a escultura de presente sai sempre a 0, qualquer que seja o valor recebido
         case when coalesce(i->>'product_type', 'escultura') = 'escultura' and i->>'size_id' = 'mini' then 0
              else nullif(i->>'unit_cents', '')::integer end,
         i->>'catalog_version'
  from jsonb_array_elements(p_items) as i;

  insert into order_events (order_id, status) values (v_id, 'new');

  if v_voucher.id is not null then
    insert into voucher_redemptions (voucher_id, order_id, user_id) values (v_voucher.id, v_id, v_user);
    update vouchers set uses = uses + 1, updated_at = now() where id = v_voucher.id;
  end if;
  return v_id;
end $$;
