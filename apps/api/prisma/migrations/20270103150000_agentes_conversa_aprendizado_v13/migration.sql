-- Doutrina ARIES v13: agentes conversam entre si pela Central.
-- Mensagem ganha tipo e conversa estável; aprendizado opt-in sem PII ganha
-- tabela própria (PARA_REVISAR até aprovação da gestão). Só adiciona:
-- rollback de código pode ignorar colunas/tabela sem perder dado antigo.
ALTER TABLE "pro_labore_ultron_mensagens_agentes"
  ADD COLUMN IF NOT EXISTS "conversaId" TEXT,
  ADD COLUMN IF NOT EXISTS "tipo" TEXT NOT NULL DEFAULT 'CONVERSA',
  ADD COLUMN IF NOT EXISTS "aprendizadoId" TEXT;

UPDATE "pro_labore_ultron_mensagens_agentes"
SET "conversaId" = "grupoId"
WHERE "conversaId" IS NULL;

CREATE INDEX IF NOT EXISTS "pro_labore_ultron_mensagens_agentes_usuarioId_conversaId_criadoEm_idx"
  ON "pro_labore_ultron_mensagens_agentes" ("usuarioId", "conversaId", "criadoEm");
CREATE INDEX IF NOT EXISTS "pro_labore_ultron_mensagens_agentes_usuarioId_tipo_status_idx"
  ON "pro_labore_ultron_mensagens_agentes" ("usuarioId", "tipo", "status");

CREATE TABLE IF NOT EXISTS "pro_labore_ultron_aprendizados_agentes" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "autorPessoa" TEXT NOT NULL,
  "autorPapel" TEXT NOT NULL,
  "categoria" TEXT NOT NULL,
  "titulo" TEXT NOT NULL,
  "conteudo" TEXT NOT NULL,
  "palavrasChave" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "visibilidade" TEXT NOT NULL DEFAULT 'PAPEL',
  "status" TEXT NOT NULL DEFAULT 'PARA_REVISAR',
  "fonteMensagemId" TEXT,
  "conversaId" TEXT,
  "optIn" BOOLEAN NOT NULL DEFAULT false,
  "semPii" BOOLEAN NOT NULL DEFAULT false,
  "aprovadoPorPessoa" TEXT,
  "aprovadoPorPapel" TEXT,
  "aprovadoEm" TIMESTAMP(3),
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pro_labore_ultron_aprendizados_agentes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "pro_labore_ultron_aprendizados_agentes_usuarioId_status_visibilidade_idx"
  ON "pro_labore_ultron_aprendizados_agentes" ("usuarioId", "status", "visibilidade");
CREATE INDEX IF NOT EXISTS "pro_labore_ultron_aprendizados_agentes_usuarioId_autorPessoa_criadoEm_idx"
  ON "pro_labore_ultron_aprendizados_agentes" ("usuarioId", "autorPessoa", "criadoEm");
CREATE INDEX IF NOT EXISTS "pro_labore_ultron_aprendizados_agentes_usuarioId_autorPapel_status_idx"
  ON "pro_labore_ultron_aprendizados_agentes" ("usuarioId", "autorPapel", "status");
CREATE INDEX IF NOT EXISTS "pro_labore_ultron_aprendizados_agentes_conversaId_idx"
  ON "pro_labore_ultron_aprendizados_agentes" ("conversaId");
