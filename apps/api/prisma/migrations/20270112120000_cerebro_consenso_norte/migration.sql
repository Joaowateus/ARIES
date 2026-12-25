-- Etapa 2: o consenso registra a carta (o norte) que a melhoria serve. Só colunas novas, opcionais; nenhum dado muda.
ALTER TABLE "pro_labore_cerebro_consensos" ADD COLUMN "norte" TEXT;
ALTER TABLE "pro_labore_cerebro_consensos" ADD COLUMN "comoServe" TEXT;
