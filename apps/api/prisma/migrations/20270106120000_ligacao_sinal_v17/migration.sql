-- Doutrina ARIES v17: ligação-sinal (chamada perdida/alerta) gratuita de
-- teste, SÓ EQUIPE e só pela chave do dono/Ultron na ponte Muse pessoal.
-- Provedor padrão MOCK (simula e registra, zero ligação real, zero custo);
-- adaptador Twilio só ativa com TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN +
-- TWILIO_FROM_NUMBER completos (trial: até 5 números verificados da equipe).
-- Migration aditiva: duas tabelas novas, nenhuma tabela atual muda.
-- Rollback de código ignora as tabelas; kill-switch por env
-- (LIGACAO_SINAL_DESLIGADA=1) bloqueia tudo sem deploy.

CREATE TABLE IF NOT EXISTS "pro_labore_ligacoes_sinal" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "pessoaDestino" TEXT NOT NULL,
  "nomeDestino" TEXT NOT NULL,
  "telefoneMascarado" TEXT NOT NULL,
  "telefoneHash" TEXT,
  "motivo" TEXT NOT NULL,
  "provedor" TEXT NOT NULL,
  "estado" TEXT NOT NULL,
  "idempotenciaChave" TEXT NOT NULL,
  "custoEstimadoCentavos" INTEGER NOT NULL DEFAULT 0,
  "provedorRefId" TEXT,
  "criadoPorPessoa" TEXT NOT NULL DEFAULT 'EQUIPE',
  "criadoPorPapel" TEXT NOT NULL DEFAULT 'DONO',
  "detalhe" JSONB,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pro_labore_ligacoes_sinal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pro_labore_ligacoes_sinal_usuarioId_idempotenciaChave_key"
  ON "pro_labore_ligacoes_sinal" ("usuarioId", "idempotenciaChave");
CREATE INDEX IF NOT EXISTS "pro_labore_ligacoes_sinal_usuarioId_criadoEm_idx"
  ON "pro_labore_ligacoes_sinal" ("usuarioId", "criadoEm");
CREATE INDEX IF NOT EXISTS "pro_labore_ligacoes_sinal_usuarioId_pessoaDestino_criadoEm_idx"
  ON "pro_labore_ligacoes_sinal" ("usuarioId", "pessoaDestino", "criadoEm");
CREATE INDEX IF NOT EXISTS "pro_labore_ligacoes_sinal_usuarioId_provedor_estado_idx"
  ON "pro_labore_ligacoes_sinal" ("usuarioId", "provedor", "estado");
CREATE INDEX IF NOT EXISTS "pro_labore_ligacoes_sinal_provedorRefId_idx"
  ON "pro_labore_ligacoes_sinal" ("provedorRefId");

CREATE TABLE IF NOT EXISTS "pro_labore_ligacao_sinal_config" (
  "usuarioId" TEXT NOT NULL,
  "desligada" BOOLEAN NOT NULL DEFAULT false,
  "atualizadoPor" TEXT,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pro_labore_ligacao_sinal_config_pkey" PRIMARY KEY ("usuarioId")
);
