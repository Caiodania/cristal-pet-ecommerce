-- AUmor de Patas: o voucher vira desconto (10% nas esculturas), sem a escultura Mini.
-- Aplicar DEPOIS de 0007_vouchers_entrega.sql e ANTES de publicar o código novo na
-- Netlify (o código novo manda voucher_discount_cents e não manda mais o item Mini;
-- a create_order antiga recusaria todo pedido com voucher).
-- Não apaga dados: acrescenta uma coluna em orders e troca create_order (mesma
-- assinatura). Pedidos antigos com a Mini continuam como estão. Pode rodar mais
-- de uma vez.

alter table orders add column if not exists voucher_discount_cents integer not null default 0
  check (voucher_discount_cents >= 0);

-- Mesma assinatura das versões anteriores. O que mudou desde a 0005:
--  - grava o desconto do voucher (p_order.voucher_discount_cents; 0 sem voucher);
--  - a escultura Mini (tamanho 'mini') não existe mais: item nesse tamanho é recusado.
-- A linha do voucher continua travada (for update) até o fim: dois pedidos ao
-- mesmo tempo não passam do número de usos, e a mesma conta não usa duas vezes.
create or replace function create_order(p_order jsonb, p_items jsonb) returns uuid
language plpgsql as $$
declare
  v_id      uuid;
  v_user    uuid := nullif(p_order->>'user_id', '')::uuid;
  v_voucher vouchers%rowtype;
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

  if exists (
    select 1 from jsonb_array_elements(p_items) as i
    where coalesce(i->>'product_type', 'escultura') = 'escultura' and i->>'size_id' = 'mini'
  ) then
    raise exception 'voucher_item_mismatch';
  end if;

  insert into orders (code, view_token, user_id, customer_name, customer_phone, city,
                      delivery_method, shipping_address, notes,
                      estimate_cents, discount_cents, voucher_id, voucher_code,
                      voucher_discount_cents, consent_at)
  values (p_order->>'code', p_order->>'view_token', v_user,
          p_order->>'customer_name', p_order->>'customer_phone', p_order->>'city',
          nullif(p_order->>'delivery_method', ''),
          case when jsonb_typeof(p_order->'shipping_address') = 'object'
               then p_order->'shipping_address' end,
          p_order->>'notes', nullif(p_order->>'estimate_cents', '')::integer,
          coalesce(nullif(p_order->>'discount_cents', '')::integer, 0),
          v_voucher.id, v_voucher.code,
          -- sem voucher, sem desconto de voucher (qualquer que seja o valor recebido)
          case when v_voucher.id is null then 0
               else coalesce(nullif(p_order->>'voucher_discount_cents', '')::integer, 0) end,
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
         nullif(i->>'unit_cents', '')::integer,
         i->>'catalog_version'
  from jsonb_array_elements(p_items) as i;

  insert into order_events (order_id, status) values (v_id, 'new');

  if v_voucher.id is not null then
    insert into voucher_redemptions (voucher_id, order_id, user_id) values (v_voucher.id, v_id, v_user);
    update vouchers set uses = uses + 1, updated_at = now() where id = v_voucher.id;
  end if;
  return v_id;
end $$;
