-- AUmor de Patas: pagamento pelo site (Mercado Pago, Checkout Pro).
-- Aplicar DEPOIS de 0005_vouchers.sql. Não apaga dados e pode rodar mais de uma vez.
--
-- O pedido passa a guardar o último pagamento conhecido (conferido no Mercado
-- Pago pelo servidor, nunca pelo navegador). apply_order_payment grava o
-- pagamento e, quando é a hora, confirma o pedido ("new" → "confirmed") na mesma
-- transação: o aviso do Mercado Pago e a volta do cliente podem chegar ao mesmo
-- tempo, e só um dos dois confirma (a linha do pedido fica travada).

alter table orders add column if not exists payment_provider text;
alter table orders add column if not exists payment_id text;
alter table orders add column if not exists payment_status text;
alter table orders add column if not exists payment_status_detail text;
alter table orders add column if not exists payment_method text;
alter table orders add column if not exists payment_installments integer;
alter table orders add column if not exists paid_cents integer;
alter table orders add column if not exists paid_at timestamptz;

do $$ begin
  alter table orders add constraint orders_payment_status_check check (payment_status is null or payment_status in
    ('pending', 'in_process', 'approved', 'rejected', 'cancelled', 'refunded', 'charged_back'));
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table orders add constraint orders_paid_cents_check check (paid_cents is null or paid_cents >= 0);
exception when duplicate_object then null;
end $$;

create index if not exists orders_payment_id on orders (payment_id) where payment_id is not null;

create or replace function apply_order_payment(p_order_id uuid, p_payment jsonb, p_confirm_note text, p_event jsonb)
returns boolean
language plpgsql as $$
declare
  v_status    order_status;
  v_confirmed boolean := false;
begin
  select status into v_status from orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;

  v_confirmed := p_confirm_note is not null and v_status = 'new';

  update orders set
    payment_provider      = p_payment->>'provider',
    payment_id            = p_payment->>'id',
    payment_status        = p_payment->>'status',
    payment_status_detail = nullif(p_payment->>'status_detail', ''),
    payment_method        = nullif(p_payment->>'method', ''),
    payment_installments  = nullif(p_payment->>'installments', '')::integer,
    paid_cents            = coalesce(nullif(p_payment->>'paid_cents', '')::integer, 0),
    paid_at               = nullif(p_payment->>'paid_at', '')::timestamptz,
    status                = case when v_confirmed then 'confirmed'::order_status else status end
  where id = p_order_id;

  if v_confirmed then
    insert into order_events (order_id, status, note, at)
    values (p_order_id, 'confirmed', nullif(p_confirm_note, ''), clock_timestamp());
  end if;
  if jsonb_typeof(p_event) = 'object' then
    insert into order_events (order_id, status, note, at)
    values (p_order_id, (p_event->>'status')::order_status, nullif(p_event->>'note', ''), clock_timestamp());
  end if;
  return v_confirmed;
end $$;

-- Como as outras RPCs: só a Function (chave de serviço) chama.
revoke execute on function apply_order_payment(uuid, jsonb, text, jsonb) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function apply_order_payment(uuid, jsonb, text, jsonb) to service_role;
  end if;
end $$;
