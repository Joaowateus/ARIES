-- Doutrina ARIES v28 (19/12/2026): registro do claim do motor Baileys
-- reserva (ator MOTOR). O motor responde fora do ARIES quando a Evolution
-- está morta; sem registro, a resposta ficava sem claim/aviso/histórico.
-- Migration aditiva: colunas novas nuláveis no claim existente, conversa/
-- gatilho do ARIES viram opcionais (motor pode não ter os ids), unicidade
-- da mensagem externa por pessoa (idempotência do registro). Nenhum dado
-- atual muda; destino/texto crus nunca são gravados (mascarado/hash).
-- Rollback de código ignora as colunas.

ALTER TABLE "pro_labore_resposta_automatica_claims"
  ALTER COLUMN "conversaId" DROP NOT NULL,
  ALTER COLUMN "mensagemGatilhoId" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "mensagemExternaId" TEXT,
  ADD COLUMN IF NOT EXISTS "destinoMascarado" TEXT,
  ADD COLUMN IF NOT EXISTS "destinoHash" TEXT,
  ADD COLUMN IF NOT EXISTS "tipoMensagem" TEXT,
  ADD COLUMN IF NOT EXISTS "respostaExternaId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ra_claims_usuario_pessoa_msg_externa_key"
  ON "pro_labore_resposta_automatica_claims" ("usuarioId", "pessoa", "mensagemExternaId");
