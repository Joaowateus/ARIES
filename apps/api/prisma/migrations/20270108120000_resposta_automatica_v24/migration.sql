-- Doutrina ARIES v24: resposta comercial automática do agente pessoal com
-- política opt-in por pessoa registrada no servidor, claim único por
-- mensagem-gatilho (agente pessoal x robô interno: um responde só),
-- horário/tetos/kill-switch e aviso ao agente pessoal/Central.
-- Migration aditiva: duas tabelas novas, nenhuma tabela atual muda e
-- nenhuma política nasce ativa (ativo=false por padrão; ativar exige
-- opt-in da dona + sessão comercial saudável, no serviço).
-- Rollback de código ignora as tabelas; kill-switch por env
-- (RESPOSTA_AUTOMATICA_DESLIGADA=1) bloqueia tudo sem deploy.

CREATE TABLE IF NOT EXISTS "pro_labore_resposta_automatica_politicas" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "pessoa" TEXT NOT NULL,
  "ativo" BOOLEAN NOT NULL DEFAULT false,
  "pendenteAtivacao" BOOLEAN NOT NULL DEFAULT false,
  "killSwitch" BOOLEAN NOT NULL DEFAULT false,
  "horarioInicioMin" INTEGER NOT NULL DEFAULT 480,
  "horarioFimMin" INTEGER NOT NULL DEFAULT 1080,
  "diasSemana" INTEGER[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6],
  "fusoHorario" TEXT NOT NULL DEFAULT 'America/Belem',
  "tetoHora" INTEGER NOT NULL DEFAULT 20,
  "tetoDia" INTEGER NOT NULL DEFAULT 60,
  "tetoConversaDia" INTEGER NOT NULL DEFAULT 6,
  "autorizadoEm" TIMESTAMP(3),
  "autorizadoPor" TEXT,
  "canalAutorizacao" TEXT,
  "evidenciaRef" TEXT,
  "revogadoEm" TIMESTAMP(3),
  "versao" INTEGER NOT NULL DEFAULT 1,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pro_labore_resposta_automatica_politicas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pro_labore_resposta_automatica_politicas_usuarioId_pessoa_key"
  ON "pro_labore_resposta_automatica_politicas" ("usuarioId", "pessoa");
CREATE INDEX IF NOT EXISTS "pro_labore_resposta_automatica_politicas_usuarioId_ativo_idx"
  ON "pro_labore_resposta_automatica_politicas" ("usuarioId", "ativo");

CREATE TABLE IF NOT EXISTS "pro_labore_resposta_automatica_claims" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "pessoa" TEXT NOT NULL,
  "politicaId" TEXT,
  "politicaVersao" INTEGER,
  "conversaId" TEXT NOT NULL,
  "mensagemGatilhoId" TEXT NOT NULL,
  "ator" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'REIVINDICADA',
  "motivo" TEXT,
  "hashConteudo" TEXT,
  "idempotenciaChave" TEXT,
  "respostaMensagemId" TEXT,
  "expiraEm" TIMESTAMP(3),
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pro_labore_resposta_automatica_claims_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pro_labore_resposta_automatica_claims_mensagemGatilhoId_key"
  ON "pro_labore_resposta_automatica_claims" ("mensagemGatilhoId");
CREATE UNIQUE INDEX IF NOT EXISTS "pro_labore_resposta_automatica_claims_usuarioId_pessoa_idempotenciaChave_key"
  ON "pro_labore_resposta_automatica_claims" ("usuarioId", "pessoa", "idempotenciaChave");
CREATE INDEX IF NOT EXISTS "pro_labore_resposta_automatica_claims_usuarioId_pessoa_status_criadoEm_idx"
  ON "pro_labore_resposta_automatica_claims" ("usuarioId", "pessoa", "status", "criadoEm");
CREATE INDEX IF NOT EXISTS "pro_labore_resposta_automatica_claims_conversaId_criadoEm_idx"
  ON "pro_labore_resposta_automatica_claims" ("conversaId", "criadoEm");

DO $$ BEGIN
  ALTER TABLE "pro_labore_resposta_automatica_claims"
    ADD CONSTRAINT "pro_labore_resposta_automatica_claims_politicaId_fkey"
    FOREIGN KEY ("politicaId") REFERENCES "pro_labore_resposta_automatica_politicas"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
