-- Fase 0 (22/12/2026, aprovado pelo João): fila única do vendedor p/ o lead
-- único do motor Baileys, atrás da flag LEAD_CRM_MOTOR (desligada por
-- padrão; sem a flag, nada escreve aqui e o motor mantém a fila local).
-- Migration aditiva: uma tabela nova, nenhuma tabela atual muda, nenhum
-- dado atual muda. RLS ligado na criação (lição do erro de 20/12: tabela
-- nova nunca nasce sem RLS) — sem policy, anon/authenticated não leem;
-- o servidor (Prisma/service role) segue acessando.
-- Telefone inteiro nunca mora aqui: só mascarado; última mensagem já
-- chega mascarada do motor.
-- Índice parcial único de lead aberto NÃO entra agora: exige conferir
-- duplicados existentes antes (desenho 21/12); a corrida de dois motores
-- é serializada por advisory lock transacional no serviço.
-- Rollback: flag desligada volta ao comportamento de hoje sem deploy;
-- a tabela pode ficar (aditiva) ou ser dropada sem perda do CRM.

CREATE TABLE IF NOT EXISTS "pro_labore_fila_vendedor" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "leadId" TEXT NOT NULL,
  "vendedorId" TEXT NOT NULL,
  "pessoaMotorId" TEXT,
  "motivo" TEXT NOT NULL,
  "origem" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'AGUARDANDO',
  "ultimaMensagemMascarada" TEXT,
  "tipoMidia" TEXT,
  "mensagemExternaId" TEXT,
  "telefoneMascarado" TEXT,
  "ocorrencias" INTEGER NOT NULL DEFAULT 1,
  "slaVenceEm" TIMESTAMP(3) NOT NULL,
  "assumidoPorId" TEXT,
  "assumidoEm" TIMESTAMP(3),
  "resolvidoEm" TIMESTAMP(3),
  "desfecho" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pro_labore_fila_vendedor_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pro_labore_fila_vendedor_idempotencyKey_key"
  ON "pro_labore_fila_vendedor" ("idempotencyKey");
CREATE INDEX IF NOT EXISTS "pro_labore_fila_vendedor_usuarioId_status_slaVenceEm_idx"
  ON "pro_labore_fila_vendedor" ("usuarioId", "status", "slaVenceEm");
CREATE INDEX IF NOT EXISTS "pro_labore_fila_vendedor_vendedorId_status_idx"
  ON "pro_labore_fila_vendedor" ("vendedorId", "status");
CREATE INDEX IF NOT EXISTS "pro_labore_fila_vendedor_leadId_idx"
  ON "pro_labore_fila_vendedor" ("leadId");

DO $$ BEGIN
  ALTER TABLE "pro_labore_fila_vendedor"
    ADD CONSTRAINT "pro_labore_fila_vendedor_usuarioId_fkey"
    FOREIGN KEY ("usuarioId") REFERENCES "pro_labore_usuarios"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "pro_labore_fila_vendedor"
    ADD CONSTRAINT "pro_labore_fila_vendedor_leadId_fkey"
    FOREIGN KEY ("leadId") REFERENCES "pro_labore_leads"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "pro_labore_fila_vendedor"
    ADD CONSTRAINT "pro_labore_fila_vendedor_vendedorId_fkey"
    FOREIGN KEY ("vendedorId") REFERENCES "pro_labore_vendedores"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "pro_labore_fila_vendedor" ENABLE ROW LEVEL SECURITY;
