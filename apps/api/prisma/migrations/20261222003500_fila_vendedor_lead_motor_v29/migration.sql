-- Fase 0 (22/12/2026, aprovado pelo João; correções do Crítico aplicadas
-- antes do push): fila única do vendedor p/ o lead único do motor Baileys.
-- A flag LEAD_CRM_MOTOR (desligada por padrão) controla só a ENTRADA, com
-- allowlist LEAD_CRM_MOTOR_PESSOAS; leitura/assumir/resolver seguem no
-- rollback para drenar a fila pendente.
-- Migration aditiva: uma tabela nova, nenhuma tabela atual muda, nenhum
-- dado atual muda. RLS ligado na criação (lição do erro de 20/12: tabela
-- nova nunca nasce sem RLS) — sem policy, anon/authenticated não leem;
-- o servidor (Prisma/service role) segue acessando.
-- Telefone inteiro nunca mora aqui: só mascarado + hash do contato
-- (chaveContato); última mensagem é mascarada de novo no servidor.
-- leadId é anulável só p/ já-comprou/pós-venda sem vínculo no CRM: esse
-- contato entra na fila p/ o vendedor decidir, sem criar lead de venda.
-- Índice parcial único de lead aberto NÃO entra agora: exige conferir
-- duplicados existentes antes (desenho 21/12); a corrida de dois motores
-- é serializada por advisory lock transacional no serviço.
-- Rollback: flag desligada barra entrada nova sem deploy e a fila
-- pendente continua legível/assumível/resolvível até drenar; a tabela
-- pode ficar (aditiva) ou ser dropada sem perda do CRM.

CREATE TABLE IF NOT EXISTS "pro_labore_fila_vendedor" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "leadId" TEXT,
  "vendedorId" TEXT NOT NULL,
  "pessoaMotorId" TEXT,
  "motivo" TEXT NOT NULL,
  "origem" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'AGUARDANDO',
  "ultimaMensagemMascarada" TEXT,
  "tipoMidia" TEXT,
  "mensagemExternaId" TEXT,
  "telefoneMascarado" TEXT,
  "chaveContato" TEXT NOT NULL,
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
CREATE INDEX IF NOT EXISTS "pro_labore_fila_vendedor_usuarioId_chaveContato_status_idx"
  ON "pro_labore_fila_vendedor" ("usuarioId", "chaveContato", "status");
-- Um item ABERTO por contato, no banco (não só no código): reabertura
-- soma ocorrência e sobe o motivo no item existente, nunca duplica —
-- qualquer motivo, qualquer dia, qualquer motor. Tabela nova e vazia,
-- sem duplicado prévio para conferir.
CREATE UNIQUE INDEX IF NOT EXISTS "pro_labore_fila_vendedor_um_aberto_por_contato"
  ON "pro_labore_fila_vendedor" ("usuarioId", "chaveContato")
  WHERE "status" IN ('AGUARDANDO', 'ASSUMIDO');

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
