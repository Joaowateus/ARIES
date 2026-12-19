# Item 6 auditoria 19/12/2026 — vendas/CRM

Sem inventar dado e sem alterar o funil da Naiza (ordem do João). Nenhuma
mensagem enviada a equipe/clientes.

## Medido (produção, 19/12/2026)
- Vendas 2026: 104 confirmadas; 47 sem lead, 102 sem moto, modelo nulo 93
  (API: moto ?? interesse do lead), sem coluna cidade, origem nula no banco
  (API usa origemTipo do lead: 46/57 DESCONHECIDA), 9 sem vendedor.
- Match inequívoco venda↔lead: **0** (sem lead em VENDA livre do mesmo
  vendedor; sem match vendedor+data+valor). Placa→moto do estoque: **0**.
  Vincular seria chute — não vinculado.
- CRM 2.876: LEVANTAMENTO/ABORDADO (146), VENDA/FECHADO (56),
  AGENDAMENTO/PROPOSTA e SQL/NEGOCIACAO são o mapa legado etapa→estágio,
  não divergência. Divergência real: 109 PERDIDO com etapa preservada
  (desenho da Reativação), dos quais 82 sem perdidoEm/estagioPerda.
- Follows vencidos 284; leads abertos parados 30+d 439; propostas/visitas
  1/1 registrados; dezembro 248 leads criados, 1 em VENDA, 1 venda.

## Feito
- Banco (transação, backup de IDs em `item6-backup-2026-12-19.json`):
  colunas `modelo`/`cidade` em `pro_labore_vendas`; modelo preenchido só
  do que já estava registrado — 2 da moto do estoque + 19 da observação
  da própria venda (texto curto, ex. "FAN 160"); restam 83 sem modelo e
  104 sem cidade como pendência, não chute. Leads PERDIDO fora da carteira
  da Naiza: 76 com perdidoEm=fechadoEm e estagioPerda=etapa (valores já
  registrados); restam 6 incompletos, todos da Naiza, intocados.
- Código: `lib/vendasCrmQualidade.ts` (etapaEfetiva, divergência real,
  pendências completas da venda, modelo com fonte honesta, fila do
  mutirão) + testes; qualidade passa a abrir correção pendente visível
  VENDA_SEM_LEAD/MODELO/CIDADE/VENDEDOR e ETAPA_ESTAGIO_DIVERGENTE;
  venda nova/conversão/edição aceitam modelo+cidade normalizados;
  `GET /qualidade/vendas-crm` (resumo com etapa efetiva) e
  `GET /qualidade/mutirao-follows` (fila priorizada, teto/dia, encerrar
  separado; só leitura).

## Mutirão de follows (preparado, não executado)
Vencidos por responsável (encerrar = lead perdido/vendido, decisão humana):
NAIZA 137 (2 encerrar), BRENDA 72 (10), ELLEN 49 (2), RAFAELA 12,
JOÃO 8, RAFAELA RODRIGUES 6. A 20/dia por pessoa: Naiza ~7 dias,
Brenda ~4, Ellen ~3, demais 1. Parados 30+d: ELLEN 177, RAFAELA 127,
BRENDA 65, NAIZA 30, RAFAELA RODRIGUES 23, JOÃO 17 — atacar depois dos
follows vencidos, pela mesma fila priorizada por etapa/atraso.

## Bloqueio real (decisão/dado humano)
- 47 vendas sem lead: criar lead histórico numérico em massa (existe a
  ação na ponte, a pedido da dona) ou manter pendência visível. Vendedores
  antigos/sem vendedor concentram (WANDERSON 25, sem vendedor 9).
- 83 sem modelo / 104 sem cidade / 102 sem moto: só quem vendeu sabe;
  campo e pendência já existem para preencher sem inventar.
- 1 venda com lead fora de VENDA (carteira cruzada): não forçado.
- MQL 0/VISITA 0 e propostas/visitas 1/1: processo da equipe, não código.
