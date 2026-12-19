-- Doutrina ARIES v14: WhatsApp comercial em tempo real para o agente pessoal.
-- Só adiciona: colunas de tipo/recibo/transcrição, tabela outbox de eventos
-- com sequência e triggers que alimentam o outbox. Rollback de código pode
-- ignorar tudo sem perder dado antigo; os triggers seguem gravando eventos
-- (inofensivo) até a migration ser revertida manualmente se um dia quiserem.

ALTER TABLE "pro_labore_assistente_mensagens"
  ADD COLUMN IF NOT EXISTS "tipoMidia" TEXT,
  ADD COLUMN IF NOT EXISTS "reciboStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "reciboEm" TIMESTAMP(3);

ALTER TABLE "pro_labore_assistente_midias"
  ADD COLUMN IF NOT EXISTS "nomeArquivo" TEXT,
  ADD COLUMN IF NOT EXISTS "transcricaoStatus" TEXT NOT NULL DEFAULT 'NAO_APLICAVEL',
  ADD COLUMN IF NOT EXISTS "transcricaoTexto" TEXT,
  ADD COLUMN IF NOT EXISTS "transcricaoErro" TEXT,
  ADD COLUMN IF NOT EXISTS "transcricaoEm" TIMESTAMP(3);

-- Áudio antigo sem transcrição: estado honesto (sem provedor no sistema).
UPDATE "pro_labore_assistente_midias"
SET "transcricaoStatus" = 'INDISPONIVEL'
WHERE "tipo" = 'AUDIO' AND "transcricaoStatus" = 'NAO_APLICAVEL';

CREATE TABLE IF NOT EXISTS "pro_labore_ponte_eventos" (
  "sequencia" BIGSERIAL NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "pessoaAlvo" TEXT,
  "conversaId" TEXT,
  "mensagemId" TEXT,
  "midiaId" TEXT,
  "diretivaId" TEXT,
  "mensagemAgenteId" TEXT,
  "dados" JSONB,
  "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pro_labore_ponte_eventos_pkey" PRIMARY KEY ("sequencia")
);
CREATE INDEX IF NOT EXISTS "pro_labore_ponte_eventos_usuarioId_sequencia_idx"
  ON "pro_labore_ponte_eventos" ("usuarioId", "sequencia");
CREATE INDEX IF NOT EXISTS "pro_labore_ponte_eventos_usuarioId_pessoaAlvo_sequencia_idx"
  ON "pro_labore_ponte_eventos" ("usuarioId", "pessoaAlvo", "sequencia");
CREATE INDEX IF NOT EXISTS "pro_labore_assistente_mensagens_conversaId_criadoEm_id_idx"
  ON "pro_labore_assistente_mensagens" ("conversaId", "criadoEm", "id");

-- Dono da carteira de uma conversa: loja (usuarioId) + vendedor.
CREATE OR REPLACE FUNCTION "ponte_dono_conversa"(conversa TEXT)
RETURNS TABLE ("usuarioId" TEXT, "vendedorId" TEXT) AS $$
  SELECT v."usuarioId", a."vendedorId"
  FROM "pro_labore_assistente_conversas" c
  JOIN "pro_labore_assistente_comercial" a ON a."id" = c."assistenteId"
  JOIN "pro_labore_vendedores" v ON v."id" = a."vendedorId"
  WHERE c."id" = conversa;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION "ponte_evento_mensagem"() RETURNS trigger AS $$
DECLARE dono RECORD;
BEGIN
  BEGIN
    SELECT * INTO dono FROM "ponte_dono_conversa"(NEW."conversaId");
    IF dono."usuarioId" IS NOT NULL THEN
      INSERT INTO "pro_labore_ponte_eventos"
        ("usuarioId","tipo","pessoaAlvo","conversaId","mensagemId","dados")
      VALUES (dono."usuarioId",'WHATSAPP_MENSAGEM_NOVA',dono."vendedorId",NEW."conversaId",NEW."id",
        jsonb_build_object('remetente',NEW."remetente",'tipoMidia',NEW."tipoMidia",'origem',NEW."origem"));
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ponte_eventos mensagem: %', SQLERRM;
  END;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION "ponte_evento_recibo"() RETURNS trigger AS $$
DECLARE dono RECORD;
BEGIN
  IF NEW."reciboStatus" IS DISTINCT FROM OLD."reciboStatus" AND NEW."reciboStatus" IS NOT NULL THEN
    BEGIN
      SELECT * INTO dono FROM "ponte_dono_conversa"(NEW."conversaId");
      IF dono."usuarioId" IS NOT NULL THEN
        INSERT INTO "pro_labore_ponte_eventos"
          ("usuarioId","tipo","pessoaAlvo","conversaId","mensagemId","dados")
        VALUES (dono."usuarioId",'WHATSAPP_RECIBO',dono."vendedorId",NEW."conversaId",NEW."id",
          jsonb_build_object('reciboStatus',NEW."reciboStatus",'reciboEm',NEW."reciboEm"));
      END IF;
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ponte_eventos recibo: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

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
          jsonb_build_object('transcricaoStatus',NEW."transcricaoStatus"));
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ponte_eventos midia: %', SQLERRM;
  END;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION "ponte_evento_diretiva"() RETURNS trigger AS $$
BEGIN
  BEGIN
    INSERT INTO "pro_labore_ponte_eventos"
      ("usuarioId","tipo","pessoaAlvo","diretivaId","dados")
    VALUES (NEW."usuarioId",'DIRETIVA_NOVA',NEW."pessoa",NEW."diretivaId",
      jsonb_build_object('status',NEW."status"));
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ponte_eventos diretiva: %', SQLERRM;
  END;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION "ponte_evento_mensagem_agente"() RETURNS trigger AS $$
BEGIN
  BEGIN
    INSERT INTO "pro_labore_ponte_eventos"
      ("usuarioId","tipo","pessoaAlvo","mensagemAgenteId","dados")
    VALUES (NEW."usuarioId",'MENSAGEM_AGENTE_NOVA',NEW."destinatarioPessoa",NEW."id",
      jsonb_build_object('tipoMensagem',NEW."tipo",'prioridade',NEW."prioridade",'conversaAgentesId',NEW."conversaId"));
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'ponte_eventos mensagem agente: %', SQLERRM;
  END;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "ponte_evento_mensagem_trg" ON "pro_labore_assistente_mensagens";
CREATE TRIGGER "ponte_evento_mensagem_trg" AFTER INSERT ON "pro_labore_assistente_mensagens"
  FOR EACH ROW EXECUTE FUNCTION "ponte_evento_mensagem"();
DROP TRIGGER IF EXISTS "ponte_evento_recibo_trg" ON "pro_labore_assistente_mensagens";
CREATE TRIGGER "ponte_evento_recibo_trg" AFTER UPDATE OF "reciboStatus" ON "pro_labore_assistente_mensagens"
  FOR EACH ROW EXECUTE FUNCTION "ponte_evento_recibo"();
DROP TRIGGER IF EXISTS "ponte_evento_midia_trg" ON "pro_labore_assistente_midias";
CREATE TRIGGER "ponte_evento_midia_trg" AFTER INSERT OR UPDATE OF "status","transcricaoStatus" ON "pro_labore_assistente_midias"
  FOR EACH ROW EXECUTE FUNCTION "ponte_evento_midia"();
DROP TRIGGER IF EXISTS "ponte_evento_diretiva_trg" ON "pro_labore_ultron_diretiva_destinatarios";
CREATE TRIGGER "ponte_evento_diretiva_trg" AFTER INSERT ON "pro_labore_ultron_diretiva_destinatarios"
  FOR EACH ROW EXECUTE FUNCTION "ponte_evento_diretiva"();
DROP TRIGGER IF EXISTS "ponte_evento_mensagem_agente_trg" ON "pro_labore_ultron_mensagens_agentes";
CREATE TRIGGER "ponte_evento_mensagem_agente_trg" AFTER INSERT ON "pro_labore_ultron_mensagens_agentes"
  FOR EACH ROW EXECUTE FUNCTION "ponte_evento_mensagem_agente"();
