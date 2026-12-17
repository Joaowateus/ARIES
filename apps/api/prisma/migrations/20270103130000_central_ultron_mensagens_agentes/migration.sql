-- Central Ultron (aditiva): canal de mensagens agente <-> agente mediado
-- pela Central, auditado e por papel. Destinatário lê/confirma; o dono vê a
-- auditoria completa. Não envia WhatsApp para pessoas.
CREATE TABLE "pro_labore_ultron_mensagens_agentes" (
    "id" TEXT NOT NULL,
    "grupoId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "remetentePessoa" TEXT NOT NULL,
    "remetentePapel" TEXT NOT NULL,
    "destinatarioPessoa" TEXT NOT NULL,
    "alvoTipo" TEXT NOT NULL,
    "assunto" TEXT NOT NULL,
    "mensagem" TEXT NOT NULL,
    "prioridade" TEXT NOT NULL DEFAULT 'NORMAL',
    "emRespostaAId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "recebidaEm" TIMESTAMP(3),
    "concluidaEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_ultron_mensagens_agentes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pro_labore_ultron_mensagens_agentes_usuarioId_destinatarioPessoa_status_idx" ON "pro_labore_ultron_mensagens_agentes"("usuarioId", "destinatarioPessoa", "status");
CREATE INDEX "pro_labore_ultron_mensagens_agentes_usuarioId_remetentePessoa_criadoEm_idx" ON "pro_labore_ultron_mensagens_agentes"("usuarioId", "remetentePessoa", "criadoEm");
CREATE INDEX "pro_labore_ultron_mensagens_agentes_grupoId_idx" ON "pro_labore_ultron_mensagens_agentes"("grupoId");
