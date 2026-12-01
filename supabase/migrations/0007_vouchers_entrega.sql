-- AUmor de Patas: vouchers em lote e controle de entrega (o "repertório" do dono).
-- Aplicar DEPOIS de 0006_pagamentos.sql, antes de publicar o código novo na Netlify.
-- Não apaga nada: só acrescenta colunas em `vouchers`. Pode rodar mais de uma vez.
--
--  - delivered_to / delivered_at: para quem o dono entregou o código (só ele vê).
--    Voucher ativo, sem uso e sem entrega = "Para entregar" no painel.
--  - used_up e search_text: colunas calculadas pelo próprio banco, para o painel
--    filtrar ("esgotado?") e buscar (código, motivo ou quem recebeu) numa consulta só.

alter table vouchers add column if not exists delivered_to text
  check (delivered_to is null or length(delivered_to) <= 120);
alter table vouchers add column if not exists delivered_at timestamptz;

alter table vouchers add column if not exists used_up boolean
  generated always as (uses >= max_uses) stored;
alter table vouchers add column if not exists search_text text
  generated always as (lower(code || ' ' || coalesce(label, '') || ' ' || coalesce(delivered_to, ''))) stored;

create index if not exists vouchers_to_deliver on vouchers (created_at desc)
  where active and not used_up and delivered_at is null;
