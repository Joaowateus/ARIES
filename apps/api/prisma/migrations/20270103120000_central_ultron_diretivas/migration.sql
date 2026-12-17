-- Central Ultron (aditiva): diretivas do Ultron/dono/supervisor para pessoa,
-- equipe ou todos, com status por destinatário (pendente/recebida/concluída/
-- cancelada; vencida é derivada do prazo, nunca gravada). Nenhuma tabela
-- existente é alterada. Rollback do código não precisa desfazer: as tabelas
-- podem ficar sem uso.
CREATE TABLE "pro_labore_ultron_diretivas" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "instrucao" TEXT NOT NULL,
    "prioridade" TEXT NOT NULL DEFAULT 'NORMAL',
    "prazoEm" TIMESTAMP(3),
    "alvoTipo" TEXT NOT NULL,
    "criadoPorPessoa" TEXT NOT NULL,
    "criadoPorPapel" TEXT NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'CENTRAL',
    "canceladaEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_ultron_diretivas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pro_labore_ultron_diretivas_usuarioId_criadoEm_idx" ON "pro_labore_ultron_diretivas"("usuarioId", "criadoEm");
CREATE INDEX "pro_labore_ultron_diretivas_usuarioId_canceladaEm_idx" ON "pro_labore_ultron_diretivas"("usuarioId", "canceladaEm");
CREATE TABLE "pro_labore_ultron_diretiva_destinatarios" (
    "id" TEXT NOT NULL,
    "diretivaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "pessoa" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "recebidaEm" TIMESTAMP(3),
    "concluidaEm" TIMESTAMP(3),
    "canceladaEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pro_labore_ultron_diretiva_destinatarios_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pro_labore_ultron_diretiva_destinatarios_diretivaId_pessoa_key" ON "pro_labore_ultron_diretiva_destinatarios"("diretivaId", "pessoa");
CREATE INDEX "pro_labore_ultron_diretiva_destinatarios_usuarioId_pessoa_status_idx" ON "pro_labore_ultron_diretiva_destinatarios"("usuarioId", "pessoa", "status");
ALTER TABLE "pro_labore_ultron_diretiva_destinatarios" ADD CONSTRAINT "pro_labore_ultron_diretiva_destinatarios_diretivaId_fkey" FOREIGN KEY ("diretivaId") REFERENCES "pro_labore_ultron_diretivas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
