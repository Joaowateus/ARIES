-- Item 6 auditoria 19/12/2026: modelo vendido e cidade da venda.
-- Aditivo e idempotente; nulo = não registrado (pendência visível).
ALTER TABLE "pro_labore_vendas" ADD COLUMN IF NOT EXISTS "modelo" TEXT;
ALTER TABLE "pro_labore_vendas" ADD COLUMN IF NOT EXISTS "cidade" TEXT;
