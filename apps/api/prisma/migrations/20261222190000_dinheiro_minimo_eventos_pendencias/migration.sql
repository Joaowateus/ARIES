-- Dinheiro mínimo (22/12/2026, departamento Dinheiro 6+2): eventos
-- agregáveis MQL/venda/perda/custo + pendências visíveis, atrás de
-- DINHEIRO_MINIMO (desligada por padrão = dry-run, nada grava).
-- Migration aditiva: duas tabelas novas, nenhuma tabela atual muda,
-- nenhum dado atual muda. RLS ligado na criação (lição de 20/12: tabela
-- nova nunca nasce sem RLS) — sem policy, anon/authenticated não leem;
-- o servidor (Prisma/service role) segue acessando.
-- Sem nome/telefone/CPF/placa/observação: só ids, valores, origem, motivo.
-- Rollback: DINHEIRO_MINIMO=0 para escrita nova sem deploy; tabelas podem
-- ficar (aditivas) ou ser dropadas sem perda do CRM/vendas.

CREATE TABLE IF NOT EXISTS "pro_labore_eventos_dinheiro" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "chave" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ATIVO',
  "ocorridoEm" TIMESTAMP(3) NOT NULL,
  "origem" TEXT NOT NULL,
  "campanhaId" TEXT,
  "leadId" TEXT,
  "vendaId" TEXT,
  "vendedorId" TEXT,
  "produto" TEXT,
  "motivoPerda" TEXT,
  "motivoOriginal" TEXT,
  "etapaPerda" TEXT,
  "receitaCentavos" INTEGER,
  "margemCentavos" INTEGER,
  "comissaoCentavos" INTEGER,
  "custoCentavos" INTEGER,
  "fonteCusto" TEXT,
  "fonte" TEXT NOT NULL,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pro_labore_eventos_dinheiro_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pro_labore_eventos_dinheiro_usuarioId_chave_key"
  ON "pro_labore_eventos_dinheiro" ("usuarioId", "chave");
CREATE INDEX IF NOT EXISTS "pro_labore_eventos_dinheiro_usuarioId_status_ocorridoEm_idx"
  ON "pro_labore_eventos_dinheiro" ("usuarioId", "status", "ocorridoEm");
CREATE INDEX IF NOT EXISTS "pro_labore_eventos_dinheiro_usuarioId_tipo_ocorridoEm_idx"
  ON "pro_labore_eventos_dinheiro" ("usuarioId", "tipo", "ocorridoEm");
CREATE INDEX IF NOT EXISTS "pro_labore_eventos_dinheiro_leadId_idx"
  ON "pro_labore_eventos_dinheiro" ("leadId");

CREATE TABLE IF NOT EXISTS "pro_labore_pendencias_dinheiro" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "leadId" TEXT NOT NULL,
  "vendedorId" TEXT,
  "tipo" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ABERTA',
  "detalhe" TEXT NOT NULL,
  "resolucao" TEXT,
  "resolvidaEm" TIMESTAMP(3),
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pro_labore_pendencias_dinheiro_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pro_labore_pendencias_dinheiro_usuarioId_leadId_tipo_key"
  ON "pro_labore_pendencias_dinheiro" ("usuarioId", "leadId", "tipo");
CREATE INDEX IF NOT EXISTS "pro_labore_pendencias_dinheiro_usuarioId_status_criadoEm_idx"
  ON "pro_labore_pendencias_dinheiro" ("usuarioId", "status", "criadoEm");
CREATE INDEX IF NOT EXISTS "pro_labore_pendencias_dinheiro_vendedorId_status_idx"
  ON "pro_labore_pendencias_dinheiro" ("vendedorId", "status");

DO $$ BEGIN
  ALTER TABLE "pro_labore_eventos_dinheiro"
    ADD CONSTRAINT "pro_labore_eventos_dinheiro_usuarioId_fkey"
    FOREIGN KEY ("usuarioId") REFERENCES "pro_labore_usuarios"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "pro_labore_eventos_dinheiro"
    ADD CONSTRAINT "pro_labore_eventos_dinheiro_leadId_fkey"
    FOREIGN KEY ("leadId") REFERENCES "pro_labore_leads"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "pro_labore_pendencias_dinheiro"
    ADD CONSTRAINT "pro_labore_pendencias_dinheiro_usuarioId_fkey"
    FOREIGN KEY ("usuarioId") REFERENCES "pro_labore_usuarios"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "pro_labore_pendencias_dinheiro"
    ADD CONSTRAINT "pro_labore_pendencias_dinheiro_leadId_fkey"
    FOREIGN KEY ("leadId") REFERENCES "pro_labore_leads"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "pro_labore_eventos_dinheiro" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pro_labore_pendencias_dinheiro" ENABLE ROW LEVEL SECURITY;
