-- Doutrina ARIES v15: transcrição de áudio gratuita e local.
-- Fila no Postgres (AssistenteMidia.transcricaoStatus) + worker externo
-- (infra/transcricao-worker, faster-whisper small int8 em português) no
-- servidor da Evolution/Oracle, autenticado por TRANSCRICAO_WORKER_TOKEN.
-- Só adiciona colunas/índices: rollback de código ignora tudo e a fila fica
-- PENDENTE, sem perder dado nem inventar texto. O evento
-- WHATSAPP_TRANSCRICAO já existe desde a v14 (trigger ponte_evento_midia);
-- aqui o payload ganha tentativa/modelo.

ALTER TABLE "pro_labore_assistente_midias"
  ADD COLUMN IF NOT EXISTS "transcricaoTentativas" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "transcricaoLeaseAte" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "transcricaoWorkerId" TEXT,
  ADD COLUMN IF NOT EXISTS "transcricaoModelo" TEXT,
  ADD COLUMN IF NOT EXISTS "transcricaoIdioma" TEXT,
  ADD COLUMN IF NOT EXISTS "transcricaoDuracaoSeg" DOUBLE PRECISION;

CREATE INDEX IF NOT EXISTS "pro_labore_assistente_midias_transcricaoStatus_status_criadoEm_idx"
  ON "pro_labore_assistente_midias" ("transcricaoStatus", "status", "criadoEm");
CREATE INDEX IF NOT EXISTS "pro_labore_assistente_midias_transcricaoStatus_transcricaoLeaseAte_idx"
  ON "pro_labore_assistente_midias" ("transcricaoStatus", "transcricaoLeaseAte");

-- Backlog: áudio antigo marcado INDISPONIVEL só porque não havia provedor
-- (v14) entra na fila local, desde que o arquivo exista ou ainda possa
-- chegar. Sem arquivo (status INDISPONIVEL), continua INDISPONIVEL.
-- Trigger desligado durante o backfill para não inundar o outbox com um
-- evento por áudio antigo; a conclusão de cada um emite WHATSAPP_TRANSCRICAO.
ALTER TABLE "pro_labore_assistente_midias" DISABLE TRIGGER "ponte_evento_midia_trg";
UPDATE "pro_labore_assistente_midias"
SET "transcricaoStatus" = 'PENDENTE', "transcricaoLeaseAte" = NULL
WHERE "tipo" = 'AUDIO'
  AND "status" <> 'INDISPONIVEL'
  AND "transcricaoStatus" IN ('INDISPONIVEL', 'NAO_APLICAVEL');
ALTER TABLE "pro_labore_assistente_midias" ENABLE TRIGGER "ponte_evento_midia_trg";

-- Mesmo trigger da v14, com payload de transcrição enriquecido
-- (tentativa e modelo) para o agente saber o andamento sem reler tudo.
CREATE OR REPLACE FUNCTION "ponte_evento_midia"() RETURNS trigger AS $$
DECLARE dono RECORD; conv TEXT;
BEGIN
  BEGIN
    SELECT m."conversaId" INTO conv FROM "pro_labore_assistente_mensagens" m WHERE m."id" = NEW."mensagemId";
    SELECT * INTO dono FROM "ponte_dono_conversa"(conv);
    IF dono."usuarioId" IS NOT NULL THEN
      IF TG_OP = 'INSERT' OR NEW."status" IS DISTINCT FROM OLD."status" THEN
        INSERT INTO "pro_labore_ponte_eventos"
          ("usuarioId","tipo","pessoaAlvo","conversaId","mensagemId","midiaId","dados")
        VALUES (dono."usuarioId",'WHATSAPP_MIDIA',dono."vendedorId",conv,NEW."mensagemId",NEW."id",
          jsonb_build_object('tipoMidia',NEW."tipo",'status',NEW."status",'mime',NEW."mime",'duracaoSeg',NEW."duracaoSeg",'tamanho',NEW."tamanho",'transcricaoStatus',NEW."transcricaoStatus"));
      END IF;
      IF TG_OP = 'UPDATE' AND NEW."transcricaoStatus" IS DISTINCT FROM OLD."transcricaoStatus" THEN
        INSERT INTO "pro_labore_ponte_eventos"
          ("usuarioId","tipo","pessoaAlvo","conversaId","mensagemId","midiaId","dados")
        VALUES (dono."usuarioId",'WHATSAPP_TRANSCRICAO',dono."vendedorId",conv,NEW."mensagemId",NEW."id",
          jsonb_build_object('transcricaoStatus',NEW."transcricaoStatus",'transcricaoTentativas',NEW."transcricaoTentativas",'transcricaoModelo',NEW."transcricaoModelo"));
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ponte_eventos midia: %', SQLERRM;
  END;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
