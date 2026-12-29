// PDF 02 · 4.2 Dicionário de métricas. Cada métrica tem uma ficha única
// (nome, definição, fórmula, fonte, janela, comparação, faixas, responsável,
// quem vê, versão) e um cálculo único aqui; telas, relatórios e respostas do
// ARIES leem deste módulo.
//
// Regras gerais da ficha:
// - todo tempo é medido pela mediana;
// - cliente à vista fica fora de MQL e SQL; venda sem visita, fora das métricas de visita;
// - comparação padrão: o mesmo intervalo do período anterior (1 a 6 de
//   novembro contra 1 a 6 de outubro), com projeção de fechamento no
//   período em andamento — o mês corrente nunca é comparado com o mês
//   anterior inteiro;
// - faixas pelo padrão da loja (mediana dos últimos 90 dias, em janelas
//   semanais): bom = no padrão ou melhor; atenção = até 20% pior; crítico =
//   mais de 20% pior;
// - os dias são de Brasília (UTC−3).
import { diasUteisRestantes, ritmoEmVendas } from './formato'
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { ETAPAS, type Etapa } from './etapasJornada'
import { conversaoPorEtapa } from './jornadaMetricas'
import { gastoPorDia } from './gastoAnuncios'
import { limitesEmMs } from './jornadaPremissas'

export type Unidade = 'QTD' | 'PCT' | 'BRL' | 'MIN' | 'DIAS' | 'X'
export type Melhor = 'MAIOR' | 'MENOR' | 'NEUTRO'
export type Papel = 'DONO' | 'SUPERVISOR' | 'SDR' | 'VENDEDOR' | 'SOCIAL_MEDIA' | 'TRAFEGO' | 'FINANCEIRO'
export interface Ficha {
  chave: string
  lote: 1 | 2 | 3 | 4 | 5 | 6 | 7
  // PDF 04: ponto de extensão (a fonte ainda não existe no sistema); a tela mostra o aviso.
  naoDefinido?: string
  nome: string
  definicao: string
  formula: string
  fonte: string
  janela: string
  comparacao: string
  unidade: Unidade
  melhor: Melhor
  // Somável no tempo (contagem ou soma): projeta o fechamento e ajusta o padrão à duração do período.
  aditiva: boolean
  // Retrato de agora (não depende do período): sem comparação; faixa pelo histórico de retratos diários.
  retrato?: boolean
  responsavel: string
  quemVe: Papel[]
  // Faixas manuais aprovadas pelo dono (sem isso: pelo padrão da loja).
  faixas?: { bom: number; critico: number } | null
  // PDF 07 · fonte única (P2): as palavras que levam a esta ficha vivem aqui, não no código do Pergunte.
  sinonimos?: string[]
}

const TODOS: Papel[] = ['DONO', 'SUPERVISOR', 'SDR', 'VENDEDOR']
const GESTAO: Papel[] = ['DONO', 'SUPERVISOR']
const SO_DONO: Papel[] = ['DONO']
// PDF 04 · exceção do P7 aprovada pelo dono em 09/11/2026: o gestor de tráfego vê o gasto com anúncio,
// o custo por lead e o ROAS; o financeiro vê as comissões a pagar. Ninguém mais.
const DONO_TRAFEGO: Papel[] = ['DONO', 'TRAFEGO']
const DONO_FINANCEIRO: Papel[] = ['DONO', 'FINANCEIRO']
const DONO_SM: Papel[] = ['DONO', 'SOCIAL_MEDIA']
const COMP = 'Mesmo intervalo do período anterior, com projeção de fechamento'
const JAN = 'Dia, semana, mês ou período escolhido'
// O PDF não define o responsável de cada métrica: valores iniciais, ajustáveis pelo dono (nova versão da ficha).
const RESP_COM = 'Supervisor comercial', RESP_DONO = 'Dono', RESP_SDR = 'SDR', RESP_VEND = 'Vendedor'

const f = (chave: string, lote: 1 | 2 | 3 | 4 | 5 | 6 | 7, nome: string, definicao: string, formula: string, fonte: string, unidade: Unidade, melhor: Melhor, aditiva: boolean, responsavel: string, quemVe: Papel[], extra: Partial<Ficha> = {}): Ficha =>
  ({ chave, lote, nome, definicao, formula, fonte, janela: JAN, comparacao: COMP, unidade, melhor, aditiva, responsavel, quemVe, ...extra })

export const FICHAS_PADRAO: Ficha[] = [
  // Primeiro lote — métricas comerciais
  f('leads_novos', 1, 'Leads novos', 'Oportunidades criadas no período', 'Contagem de oportunidades com data de criação no período', 'CRM', 'QTD', 'MAIOR', true, RESP_COM, TODOS),
  f('tempo_primeira_resposta', 1, 'Tempo de primeira resposta', 'Quanto a loja demora para responder o cliente pela primeira vez', 'Mediana do tempo entre a 1ª mensagem do cliente e a 1ª resposta de uma pessoa da loja (respostas no período)', 'WhatsApp', 'MIN', 'MENOR', false, RESP_SDR, TODOS),
  f('taxa_abordagem', 1, 'Taxa de abordagem', 'Quantos leads novos foram abordados', 'Leads abordados ÷ leads novos (leads criados no período que chegaram a Abordado ou além)', 'CRM', 'PCT', 'MAIOR', false, RESP_SDR, TODOS),
  f('conversao_por_etapa', 1, 'Conversão por etapa', 'Quantos leads passam de cada etapa para a seguinte', 'Leads que chegaram à etapa seguinte ÷ leads que chegaram à etapa, contados pela data em que chegaram (10 etapas); à vista fora de MQL e SQL, venda sem visita fora de Agendamento e Visita', 'CRM', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  f('conversao_lead_venda', 1, 'Conversão lead → venda', 'Quantas vendas saem dos leads novos', 'Vendas ÷ leads novos do período', 'CRM e Vendas', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  f('vendas', 1, 'Vendas', 'Vendas confirmadas pelo dono', 'Contagem das vendas confirmadas com data no período', 'Vendas', 'QTD', 'MAIOR', true, RESP_COM, TODOS),
  f('faturamento', 1, 'Faturamento', 'Valor vendido', 'Soma do valor das vendas confirmadas no período', 'Vendas', 'BRL', 'MAIOR', true, RESP_DONO, TODOS),
  f('ticket_medio', 1, 'Ticket médio', 'Valor médio de cada venda', 'Faturamento ÷ vendas', 'Vendas', 'BRL', 'MAIOR', false, RESP_DONO, TODOS),
  f('leads_parados', 1, 'Leads parados', 'Oportunidades paradas além do tempo máximo da etapa', 'Oportunidades abertas há mais tempo que o tempo máximo da sua etapa (retrato de agora)', 'CRM e Atividades', 'QTD', 'MENOR', false, RESP_COM, TODOS, { retrato: true, janela: 'Agora' }),
  f('atividades_atrasadas', 1, 'Atividades atrasadas', 'Atividades vencidas e não feitas', 'ATVs vencidas e não executadas (retrato de agora)', 'Atividades', 'QTD', 'MENOR', false, RESP_COM, TODOS, { retrato: true, janela: 'Agora' }),
  f('aprovacao_credito', 1, 'Aprovação de crédito', 'Quantas fichas os bancos aprovam', 'Fichas aprovadas ÷ fichas com resposta dos bancos no período (ficha aprovada = ao menos um banco aprovou)', 'Crédito', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  f('custo_por_lead', 1, 'Custo por lead', 'Quanto custa cada lead de tráfego pago', 'Gasto com anúncios ÷ leads novos de tráfego pago (gasto real do Tráfego quando conectado; senão o digitado, proporcional aos dias)', 'Meta e CRM', 'BRL', 'MENOR', false, RESP_DONO, DONO_TRAFEGO),
  f('roas', 1, 'ROAS', 'Retorno do gasto com anúncios', 'Faturamento ÷ gasto com anúncios', 'Vendas e Meta', 'X', 'MAIOR', false, RESP_DONO, DONO_TRAFEGO),
  f('pro_labore', 1, 'Pró-labore', 'O que o dono sacou das vendas', 'Soma do pró-labore sacado em cada venda confirmada no período', 'Vendas', 'BRL', 'MAIOR', true, RESP_DONO, SO_DONO),
  f('previsao_fechamento', 1, 'Previsão de fechamento do mês', 'Quanto o mês deve faturar', 'Realizado até hoje + projeção: média entre o ritmo do mês (realizado ÷ dias passados × dias restantes) e o funil aberto (oportunidades de Negociação a Visita × conversão delas em venda nos últimos 90 dias × ticket médio)', 'Calculada', 'BRL', 'MAIOR', false, RESP_DONO, GESTAO, { janela: 'Mês corrente' }),
  // Segundo lote — métricas da jornada
  f('tempo_na_etapa', 2, 'Tempo na etapa', 'Quanto tempo o lead fica em cada etapa', 'Mediana do tempo entre a entrada e a saída de cada etapa (saídas no período)', 'CRM', 'DIAS', 'MENOR', false, RESP_COM, TODOS),
  f('taxa_resposta', 2, 'Taxa de resposta', 'Quantos abordados respondem', 'Abordados que responderam ÷ abordados (abordados no período; respondeu = mensagem do cliente depois da abordagem)', 'CRM e WhatsApp', 'PCT', 'MAIOR', false, RESP_SDR, TODOS),
  f('tentativas_ate_resposta', 2, 'Tentativas até a resposta', 'Quantas tentativas até o cliente responder', 'Mediana das tentativas (mensagens da loja, follows e ligações feitas) antes da primeira resposta do cliente', 'Atividades', 'QTD', 'MENOR', false, RESP_SDR, TODOS),
  f('levantamentos_completos', 2, 'Levantamentos completos', 'Quantos levantamentos terminam', 'Leads que chegaram a MQL ou à Negociação (à vista) ÷ leads que entraram no Levantamento', 'CRM', 'PCT', 'MAIOR', false, RESP_SDR, TODOS),
  f('perfil_pagamento', 2, 'Perfil de pagamento', 'Como os clientes pretendem pagar', 'Proporção de à vista e financiados, e proporção sem CNH, entre os levantamentos completos', 'CRM', 'PCT', 'NEUTRO', false, RESP_COM, TODOS),
  f('simulacao_vira_ficha', 2, 'Simulação que vira ficha', 'Quantos MQL mandam a ficha de crédito', 'Fichas enviadas ÷ leads em MQL', 'Crédito', 'PCT', 'MAIOR', false, RESP_SDR, TODOS),
  f('tempo_resposta_banco', 2, 'Tempo de resposta por banco', 'Quanto cada banco demora para responder', 'Mediana do tempo entre o envio da ficha e a resposta, por banco', 'Crédito', 'MIN', 'MENOR', false, RESP_COM, TODOS),
  f('tempo_ate_vendedor', 2, 'Tempo até o vendedor', 'Quanto o vendedor demora para falar com o lead aprovado', 'Mediana do tempo entre a aprovação (SQL) e o primeiro contato do vendedor (passagem ao vendedor)', 'Atividades', 'MIN', 'MENOR', false, RESP_VEND, TODOS),
  f('taxa_devolucao', 2, 'Taxa de devolução', 'Quantos leads o vendedor devolve ao SDR', 'Leads devolvidos pelo vendedor ÷ leads passados pelo SDR', 'CRM', 'PCT', 'MENOR', false, RESP_COM, TODOS),
  f('objecoes_frequentes', 2, 'Objeções mais frequentes', 'O que mais trava a compra', 'Contagem de cada tipo de objeção detectada nas conversas (base de conhecimento do Assistente)', 'WhatsApp', 'QTD', 'NEUTRO', false, RESP_COM, TODOS, { retrato: true, janela: 'Acumulado' }),
  f('negociacoes_com_troca', 2, 'Negociações com troca', 'Quantas negociações têm moto na troca', 'Negociações com moto de troca ÷ negociações (chegaram à Negociação no período)', 'CRM', 'PCT', 'NEUTRO', false, RESP_VEND, TODOS),
  f('propostas_enviadas', 2, 'Propostas enviadas', 'Propostas registradas', 'Propostas registradas no período', 'CRM', 'QTD', 'MAIOR', true, RESP_VEND, TODOS),
  f('valor_medio_propostas', 2, 'Valor médio das propostas', 'Valor médio de cada proposta', 'Soma do valor das propostas ÷ propostas (segue a permissão de quem vê valores)', 'CRM', 'BRL', 'NEUTRO', false, RESP_VEND, GESTAO),
  f('tempo_resposta_proposta', 2, 'Tempo de resposta à proposta', 'Quanto o cliente demora para responder a proposta', 'Mediana do tempo entre o envio da proposta e a resposta do cliente', 'WhatsApp', 'MIN', 'MENOR', false, RESP_VEND, TODOS),
  f('visitas_agendadas', 2, 'Visitas agendadas', 'Visitas marcadas', 'Visitas com data marcada no período', 'Atividades', 'QTD', 'MAIOR', true, RESP_VEND, TODOS),
  f('taxa_comparecimento', 2, 'Taxa de comparecimento', 'Quantos clientes vêm à visita', 'Visitas com check-in ÷ visitas com data já passada', 'Atividades', 'PCT', 'MAIOR', false, RESP_VEND, TODOS),
  f('faltas_remarcacoes', 2, 'Faltas e remarcações', 'Visitas que não aconteceram como marcado', 'Visitas sem check-in e visitas remarcadas no período', 'Atividades', 'QTD', 'MENOR', true, RESP_VEND, TODOS),
  f('conversao_visita', 2, 'Conversão de visita', 'Quantas visitas viram venda', 'Vendas ÷ visitas confirmadas (com check-in) no período; venda sem visita fica fora', 'CRM e Vendas', 'PCT', 'MAIOR', false, RESP_VEND, TODOS),
  f('tempo_total_jornada', 2, 'Tempo total da jornada', 'Do primeiro contato à venda', 'Mediana do tempo entre a criação do lead e a venda confirmada', 'CRM e Vendas', 'DIAS', 'MENOR', false, RESP_COM, TODOS),
  f('faturamento_por_origem', 2, 'Faturamento por origem', 'De onde vem o faturamento', 'Faturamento separado em novos clientes, recuperados pela Central (reativados) e retorno espontâneo', 'Vendas', 'BRL', 'NEUTRO', true, RESP_DONO, SO_DONO),
  // Terceiro lote — os números das telas Hoje (PDF 04)
  f('vendas_por_dia_necessarias', 3, 'Vendas por dia necessárias', 'Quantas vendas por dia faltam para bater a meta do mês', '(Meta do mês ÷ ticket médio dos últimos 90 dias − vendas confirmadas no mês) ÷ dias que faltam no mês, contando hoje', 'Vendas e Metas', 'QTD', 'MENOR', false, RESP_COM, TODOS, { retrato: true, janela: 'Mês corrente' }),
  f('clientes_esperando', 3, 'Clientes esperando resposta', 'Clientes que mandaram mensagem e ainda esperam uma pessoa da loja', 'Conversas de lead esperando o vendedor ou com a última mensagem do cliente, agora (o detalhe traz a maior espera)', 'WhatsApp', 'QTD', 'MENOR', false, RESP_COM, TODOS, { retrato: true, janela: 'Agora' }),
  f('leads_sem_primeira_resposta', 3, 'Leads esperando a primeira resposta', 'Leads novos que ainda não receberam resposta de uma pessoa da loja', 'Leads dos últimos 30 dias com mensagem do cliente e sem a primeira resposta humana, agora', 'WhatsApp e CRM', 'QTD', 'MENOR', false, RESP_SDR, TODOS, { retrato: true, janela: 'Agora' }),
  f('leads_passados', 3, 'Leads passados ao vendedor', 'Leads aprovados que o SDR passou ao vendedor', 'Passagens ao vendedor registradas no período (a meta do dia vem das premissas)', 'CRM', 'QTD', 'MAIOR', true, RESP_SDR, TODOS),
  f('fichas_aguardando_banco', 3, 'Fichas aguardando os bancos', 'Fichas enviadas que ainda não tiveram resposta', 'Envios de ficha a um banco sem resposta, agora (o detalhe traz quantas passaram do normal do banco)', 'Crédito', 'QTD', 'MENOR', false, RESP_SDR, TODOS, { retrato: true, janela: 'Agora' }),
  f('itens_escalonados', 3, 'Itens escalonados', 'Atividades que a régua de cobrança subiu ao supervisor e ainda não foram feitas', 'Atividades pendentes com escalonamento da régua registrado', 'Atividades', 'QTD', 'MENOR', false, RESP_COM, GESTAO, { retrato: true, janela: 'Agora' }),
  f('decisoes_aguardando', 3, 'Decisões aguardando o dono', 'O que só o dono decide e está parado', 'Vendas a confirmar + pagamentos de comissão a aprovar + sugestões de ajuste pendentes, agora', 'Vendas e Metas', 'QTD', 'MENOR', false, RESP_DONO, SO_DONO, { retrato: true, janela: 'Agora' }),
  f('gasto_anuncio', 3, 'Gasto com anúncios', 'Quanto foi gasto em anúncios', 'Soma do gasto real do Tráfego quando conectado; senão o digitado, proporcional aos dias (o detalhe traz o orçamento planejado do mês)', 'Meta', 'BRL', 'NEUTRO', true, RESP_DONO, DONO_TRAFEGO),
  f('comissoes_a_pagar', 3, 'Comissões a pagar', 'Comissões de vendas confirmadas ainda não pagas', 'Soma da comissão das vendas confirmadas sem pagamento de comissão, agora', 'Vendas', 'BRL', 'NEUTRO', false, RESP_DONO, DONO_FINANCEIRO, { retrato: true, janela: 'Agora' }),
  f('pagamentos_semana', 3, 'Pagamentos que vencem na semana', 'Pagamentos com vencimento nos próximos 7 dias', 'Soma dos pagamentos com vencimento nos próximos 7 dias', 'Financeiro', 'BRL', 'NEUTRO', false, RESP_DONO, DONO_FINANCEIRO, { retrato: true, janela: 'Próximos 7 dias', naoDefinido: 'O Financeiro ainda não registra vencimentos (só pagamentos feitos). Quando registrar, este número aparece.' }),
  f('divergencias_vendas_financeiro', 3, 'Divergências entre Vendas e Financeiro', 'Pagamentos de comissão que não batem com as vendas ligadas a eles', 'Pagamentos de comissão não cancelados cujo valor difere da soma da comissão das vendas ligadas (diferença maior que R$ 1)', 'Vendas e Financeiro', 'QTD', 'MENOR', false, RESP_DONO, DONO_FINANCEIRO, { retrato: true, janela: 'Agora' }),
  f('saidas_financeiro', 3, 'Saídas do caixa', 'O que saiu do caixa fora das vendas', 'Soma dos lançamentos do Financeiro (ajudas de custo, investimentos, custos e outros gastos) pagos no período, sem os cancelados', 'Financeiro', 'BRL', 'MENOR', true, RESP_DONO, DONO_FINANCEIRO),
  f('posts_publicados', 3, 'Posts publicados', 'Posts que foram ao ar', 'Pautas publicadas no período (o detalhe traz as planejadas para o mesmo período)', 'Social Media', 'QTD', 'MAIOR', true, 'Social media', DONO_SM),
  f('leads_dos_posts', 3, 'Leads gerados pelos posts', 'Leads que chegaram por um post', 'Leads criados no período com o post de origem registrado', 'CRM e Social Media', 'QTD', 'MAIOR', true, 'Social media', DONO_SM),
  f('vendas_por_post', 3, 'Vendas por post', 'Quantas vendas cada post publicado trouxe', 'Vendas confirmadas com o post de origem registrado ÷ posts publicados no período', 'Vendas e Social Media', 'X', 'MAIOR', false, 'Social media', DONO_SM),
  // Quarto lote — evidência dos detectores da onda 4 (PDF 05): formaliza números que o sistema já mostra.
  f('taxa_recuperacao', 4, 'Taxa de recuperação da Reativação', 'Quantos perdidos da Reativação voltaram à jornada', 'Perdidos reativados no período ÷ perdidos que estavam na Reativação no período (sem encerrados, descartados e clientes bloqueados)', 'CRM e Reativação', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  f('frequencia_anuncio', 4, 'Frequência dos anúncios', 'Quantas vezes, em média, a mesma pessoa viu o anúncio', 'Impressões ÷ alcance no período (por anúncio no detalhe)', 'Meta', 'X', 'MENOR', false, RESP_DONO, DONO_TRAFEGO),
  f('ctr_anuncio', 4, 'Taxa de cliques dos anúncios', 'Quantos que viram o anúncio clicaram', 'Cliques ÷ impressões no período (por anúncio no detalhe)', 'Meta', 'PCT', 'MAIOR', false, RESP_DONO, DONO_TRAFEGO),
  f('avanco_por_campanha', 4, 'Avanço dos leads por campanha', 'Quantos leads de cada campanha avançam no funil', 'Leads criados no período com campanha de origem que chegaram a MQL ou além ÷ leads com campanha de origem (por campanha no detalhe)', 'CRM e Meta', 'PCT', 'MAIOR', false, RESP_DONO, ['DONO', 'TRAFEGO', 'SUPERVISOR']),
  f('aderencia_agenda', 4, 'Aderência à rotina', 'Quanto da rotina combinada a pessoa cumpriu no dia', 'Tarefas da Agenda feitas no próprio dia ÷ tarefas da Agenda dos dias do período (até ontem)', 'Agenda', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  f('atividades_feitas', 4, 'Atividades feitas', 'Atividades executadas', 'Atividades (ATV) executadas no período', 'Atividades', 'QTD', 'MAIOR', true, RESP_COM, TODOS),
  // Quinto lote — Ajuste 1 (Hoje do dono: Daily e Painel).
  f('aprovacoes_vencendo', 5, 'Aprovações que vencem em até 2 dias', 'Clientes aprovados no crédito cuja aprovação perde a validade nos próximos 2 dias', 'Leads em andamento com análise aprovada e validade entre agora e daqui a 2 dias', 'Crédito', 'QTD', 'MENOR', false, RESP_SDR, ['DONO', 'SUPERVISOR', 'SDR'], { retrato: true, janela: 'Agora' }),
  f('visitas_do_dia', 5, 'Visitas do dia', 'Visitas marcadas para o dia', 'Visitas com data marcada no dia (sem as remarcadas para outro dia)', 'CRM', 'QTD', 'NEUTRO', true, RESP_VEND, TODOS),
  f('propostas_sem_follow', 5, 'Propostas sem follow', 'Propostas enviadas sem próximo passo marcado', 'Leads em andamento na etapa Proposta sem nenhuma atividade pendente', 'CRM e Atividades', 'QTD', 'MENOR', false, RESP_VEND, TODOS, { retrato: true, janela: 'Agora' }),
  f('sql_sem_contato', 5, 'SQL sem contato do vendedor', 'Aprovados passados ao vendedor que ainda não receberam o primeiro contato', 'Leads passados ao vendedor (não devolvidos) com a atividade Primeiro contato ainda pendente', 'CRM e Atividades', 'QTD', 'MENOR', false, RESP_VEND, TODOS, { retrato: true, janela: 'Agora' }),
  f('prioridade_sem_atividade', 5, 'Prioridade alta sem atividade', 'Clientes perdidos de prioridade alta sem abordagem programada', 'Perdidos na Reativação que chegaram a SQL ou estavam quentes, sem atividade pendente (sem bloqueados)', 'Reativação e Atividades', 'QTD', 'MENOR', false, RESP_COM, GESTAO, { retrato: true, janela: 'Agora' }),
  f('taxa_resposta_reativacao', 5, 'Taxa de resposta das campanhas de Reativação', 'Quantos clientes da Reativação responderam às mensagens do resgate', 'Conversas com mensagem do resgate enviada no período que tiveram resposta do cliente depois dela ÷ conversas com mensagem do resgate (por campanha no detalhe)', 'Conversas e Reativação', 'PCT', 'MAIOR', false, RESP_COM, GESTAO),
  f('custo_por_venda', 5, 'Custo por venda', 'Quanto do gasto com anúncios cada venda de tráfego pago custou', 'Gasto com anúncios ÷ vendas confirmadas no período de leads de tráfego pago', 'Meta e Vendas', 'BRL', 'MENOR', false, RESP_DONO, DONO_TRAFEGO),
  f('custo_por_etapa', 5, 'Custo por etapa', 'Quanto do gasto com anúncios cada lead de tráfego pago custou ao chegar a cada etapa', 'Gasto com anúncios ÷ leads de tráfego pago que chegaram à etapa no período (custo por lead, por MQL, por SQL, por visita e por venda no detalhe)', 'Meta e CRM', 'BRL', 'MENOR', false, RESP_DONO, DONO_TRAFEGO),
  f('perda_por_etapa', 5, 'Perda por etapa', 'Quantos leads se perdem em cada etapa e por quê', 'Leads perdidos no período em cada etapa ÷ leads que chegaram à etapa no período (os 3 motivos mais frequentes no detalhe)', 'CRM', 'PCT', 'MENOR', false, RESP_COM, GESTAO),
  f('valores_por_etapa', 5, 'Valores por etapa', 'Oportunidade, pró-labore e comissão em jogo em cada etapa', 'Oportunidade = soma do valor dos leads que chegaram à etapa no período; previstos = leads abertos na etapa × conversão da etapa até a venda (180 dias) × média por venda (pró-labore ou comissão); comissão perdida = perdidos na etapa no período × a mesma conversão × comissão média', 'CRM e Vendas', 'BRL', 'NEUTRO', false, RESP_DONO, SO_DONO),
  f('comissoes_pagas', 5, 'Comissões pagas', 'Quanto foi pago aos vendedores em comissão', 'Soma dos pagamentos de comissão feitos no período, sem os cancelados', 'Vendas', 'BRL', 'NEUTRO', true, RESP_DONO, SO_DONO),
  // Sexto lote — PDF 07 (Central de Conhecimento), aprovado pelo dono em 19/11/2026 (decisão D3).
  f('dias_em_estoque', 6, 'Dias em estoque', 'Há quanto tempo as motos à venda estão na loja', 'Mediana dos dias desde a entrada das motos disponíveis ou reservadas, agora (o detalhe traz as 10 mais antigas)', 'Estoque', 'DIAS', 'MENOR', false, RESP_DONO, TODOS, { retrato: true, janela: 'Agora' }),
  f('giro_estoque', 6, 'Giro do estoque', 'Quantas vezes o estoque foi vendido no período', 'Motos do estoque vendidas no período ÷ média de motos em estoque no início e no fim do período', 'Estoque e Vendas', 'X', 'MAIOR', false, RESP_DONO, GESTAO),
  f('motos_paradas', 6, 'Motos paradas', 'Motos à venda há mais de 60 dias', 'Motos disponíveis ou reservadas com entrada há mais de 60 dias, agora (o limite pode mudar numa nova versão da ficha)', 'Estoque', 'QTD', 'MENOR', false, RESP_DONO, TODOS, { retrato: true, janela: 'Agora' }),
  f('leads_por_campanha', 6, 'Leads por campanha', 'Quantos leads cada campanha de anúncio trouxe', 'Leads criados no período com campanha de origem registrada (por campanha no detalhe; o custo por lead fica na ficha Custo por lead)', 'Meta e CRM', 'QTD', 'MAIOR', true, RESP_DONO, ['DONO', 'TRAFEGO', 'SUPERVISOR']),
  f('engajamento_posts', 6, 'Engajamento dos posts', 'Quanto o público interage com os posts', '(Curtidas + comentários + salvamentos + compartilhamentos) ÷ alcance dos posts publicados no período (o detalhe traz o alcance somado)', 'Instagram', 'PCT', 'MAIOR', false, 'Social media', DONO_SM),
  f('conversas_sem_resposta_dia', 6, 'Conversas sem resposta no dia', 'Clientes que escreveram e ficaram sem resposta de uma pessoa da loja até o fim do dia', 'Conversas de lead com mensagem do cliente no dia e nenhuma resposta de pessoa da loja depois dela no mesmo dia (dias do período; só metadados das conversas)', 'WhatsApp', 'QTD', 'MENOR', true, RESP_COM, TODOS),
  f('ocorrencias_abertas', 6, 'Ocorrências abertas', 'Ocorrências da equipe ainda não resolvidas', 'Ocorrências fora de Resolvida e Encerrada, agora (o detalhe traz a mediana de dias até resolver nos últimos 90 dias)', 'Ocorrências', 'QTD', 'MENOR', false, RESP_COM, GESTAO, { retrato: true, janela: 'Agora' }),
  f('decisoes_daily_pendentes', 6, 'Decisões do Daily vencidas', 'Decisões do Daily com prazo vencido e atividades ainda não feitas', 'Decisões com prazo já passado e alguma atividade ligada pendente (ou nenhuma atividade criada), agora', 'Daily', 'QTD', 'MENOR', false, RESP_COM, GESTAO, { retrato: true, janela: 'Agora' }),
  f('perguntas_sem_resposta', 6, 'Perguntas sem resposta', 'Perguntas ao ARIES que a Central não soube responder', 'Perguntas do Pergunte ao ARIES (tela e WhatsApp) respondidas com "não sei" no período', 'Central de Conhecimento', 'QTD', 'MENOR', true, RESP_DONO, GESTAO),
  // Sétimo lote — estrutura dos 12 departamentos (28/12/2026): o indicador do 02 Pesquisa e Desenvolvimento.
  f('experimentos_com_resultado', 7, 'Experimentos com resultado', 'Melhorias testadas que terminaram com resultado medido', 'Experimentos dos núcleos concluídos no período (decisão de distribuir ou reverter) + melhorias aplicadas com o efeito medido aos 30 dias no período', 'Cérebro (experimentos e consensos)', 'QTD', 'MAIOR', true, RESP_DONO, GESTAO),
  // Indicador do 03 Produtos, Serviços e Ofertas (motor 04 da USE: aceite por oferta).
  f('aceite_propostas', 7, 'Aceite das propostas', 'Quantas propostas (oferta com preço e condição) o cliente aceitou', 'Propostas registradas no período com resultado Aceita ÷ propostas registradas no período', 'CRM (propostas)', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  // Indicadores do 04 Marketing e Aquisição (motor 05 da USE: custo por lead qualificado; entrega: leads com origem).
  f('custo_por_lead_qualificado', 7, 'Custo por lead qualificado', 'Quanto custa cada lead de tráfego pago que passou da qualificação', 'Gasto com anúncios ÷ leads novos de tráfego pago do período que chegaram a MQL ou além (mesmo gasto do custo por lead)', 'Meta e CRM', 'BRL', 'MENOR', false, RESP_DONO, DONO_TRAFEGO),
  f('leads_com_origem', 7, 'Leads com origem', 'Quantos leads novos entraram com a origem registrada', 'Leads novos do período com o tipo de origem registrado (não vazio e não Desconhecida) ÷ leads novos do período', 'CRM', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  // Indicador da entrega do motor 06 (05 Comercial e Vendas): toda perda com motivo.
  f('perdas_com_motivo', 7, 'Perdas com motivo', 'Quantas perdas do período têm o motivo registrado', 'Leads perdidos no período com motivo registrado (sem contar "sem motivo") ÷ leads perdidos no período', 'CRM', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  // Indicadores do 06 Experiência, Atendimento e Retenção (motor 08 da USE: o cliente volta ou indica?).
  f('vendas_indicacao_recompra', 7, 'Vendas por indicação e recompra', 'Quantas vendas vieram de indicação ou de cliente que já tinha comprado', 'Vendas confirmadas do período cujo lead veio por indicação ou cujo cliente já tinha outra venda confirmada antes ÷ vendas confirmadas do período', 'CRM e Vendas', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  f('pos_venda_em_dia', 7, 'Pós-venda em dia', 'Quantos contatos do pós-venda foram feitos no prazo', 'Contatos do pós-venda (entrega, documentação e revisão) com prazo no período feitos até 1 dia depois do prazo ÷ contatos do pós-venda com prazo no período (sem os cancelados)', 'CRM e Atividades', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  // Indicador do 07 Operações e Processos (motor 07 da USE: cumprimos o que prometemos?).
  f('entregas_no_prazo_sem_pendencia', 7, 'Entregas no prazo sem pendência', 'Quantas entregas devidas no período foram feitas no prazo e com o registro da venda completo', 'Vendas com a entrega devida no período (contato de entrega do pós-venda) feita até 1 dia depois do prazo e com placa, modelo e cidade registrados ÷ vendas com a entrega devida no período (sem as canceladas)', 'CRM e Vendas', 'PCT', 'MAIOR', false, RESP_COM, TODOS),
  // Controle do 08 Financeiro e Controladoria: a comissão de cada venda é definida antes de pagar.
  f('vendas_com_comissao_definida', 7, 'Vendas com comissão definida', 'Quantas vendas confirmadas do período têm vendedor e comissão definidos', 'Vendas confirmadas do período com vendedor e valor de comissão registrados ÷ vendas confirmadas do período', 'Vendas', 'PCT', 'MAIOR', false, RESP_DONO, TODOS),
  // Indicador do 09 Pessoas: quem está no ritmo da própria meta (a meta oficial da pessoa, metaDoMes).
  f('vendedores_no_ritmo_da_meta', 7, 'Vendedores no ritmo da meta', 'Quantos vendedores estão no ritmo da própria meta do mês', 'Vendedores ativos com meta do mês cujo faturamento confirmado no mês já chega à meta × dias passados ÷ dias do mês ÷ vendedores ativos com meta (retrato do mês atual)', 'Vendas e Equipe', 'PCT', 'MAIOR', false, RESP_DONO, TODOS, { retrato: true, janela: 'Mês atual' }),
  // Indicador do 10 Tecnologia: falhas das automações que executam o processo (disparo, robô, fila do pensamento).
  f('falhas_automacao', 7, 'Falhas de automação', 'Quantas vezes as automações falharam no período', 'Envios do disparo que falharam + respostas automáticas do robô que falharam + pedidos da fila do pensamento que expiraram sem resposta, no período', 'Disparo, Robô e Fila', 'QTD', 'MENOR', false, RESP_DONO, TODOS),
  // Segundo indicador do 11 Dados: o erro da previsão do mês, contra as previsões gravadas todo dia (PREVISAO_DIA).
  f('erro_previsao', 7, 'Erro da previsão do mês', 'Quanto a previsão de fechamento errou no último mês fechado', 'Média, nos dias do último mês fechado em que a previsão foi gravada, de |previsão do dia − faturamento real do mês| ÷ faturamento real (precisa de 7 dias gravados)', 'Previsão gravada e Vendas', 'PCT', 'MENOR', false, RESP_DONO, TODOS, { retrato: true, janela: 'Último mês fechado' }),
  // Indicador do 12 Governança: travas violadas (tabela sem RLS + envio depois do opt-out + ação fora da faixa de autonomia).
  f('travas_violadas', 7, 'Travas violadas', 'Quantas travas de segurança e autonomia foram violadas', 'Tabelas do banco sem RLS (agora, a plataforma toda) + mensagens do disparo aceitas depois do opt-out do contato (BLOQUEADO vale para tudo; REVOGADO para marketing) + consensos aplicados sem a concordância dos dois agentes ou fora do catálogo de consenso + reversões de agente sem cálculo, no período', 'Banco, Disparo e Autonomia', 'QTD', 'MENOR', false, RESP_DONO, TODOS),
]

// Palavras que levam a cada ficha no Pergunte (além do nome). Vieram do código do Pergunte (PDF 04)
// e agora fazem parte da ficha: mudar um sinônimo é uma nova versão aprovada, como o resto.
const SINONIMOS_PADRAO: Record<string, string[]> = {
  leads_novos: ['leads novos', 'quantos leads', 'leads chegaram', 'leads entraram', 'entrada de leads', 'novos leads'],
  tempo_primeira_resposta: ['tempo de resposta', 'primeira resposta', 'demora para responder', 'demorando para responder', 'tempo para responder'],
  taxa_abordagem: ['abordagem', 'abordados'],
  conversao_por_etapa: ['conversao por etapa', 'em qual etapa', 'qual etapa', 'funil'],
  conversao_lead_venda: ['conversao', 'converte', 'convertendo'],
  vendas: ['quantas vendas', 'vendas', 'vendi', 'vendemos', 'vendeu'],
  faturamento: ['faturamento', 'faturou', 'faturei', 'faturamos'],
  ticket_medio: ['ticket'],
  leads_parados: ['parados', 'parado'],
  atividades_atrasadas: ['atrasadas', 'atrasada', 'atividades atrasadas', 'tarefas atrasadas'],
  aprovacao_credito: ['aprovacao', 'aprovando', 'aprova', 'credito aprovado'],
  custo_por_lead: ['custo por lead', 'cpl', 'custo do lead'],
  roas: ['roas', 'retorno do anuncio', 'retorno dos anuncios'],
  pro_labore: ['pro-labore', 'pro labore', 'prolabore', 'saquei', 'sacado', 'sacou', 'retirada do dono'],
  previsao_fechamento: ['previsao', 'vai fechar', 'fechar o mes', 'bater a meta', 'meta do mes'],
  tempo_na_etapa: ['tempo na etapa', 'quanto tempo fica'],
  taxa_resposta: ['taxa de resposta', 'respondem'],
  levantamentos_completos: ['levantamento', 'levantamentos'],
  simulacao_vira_ficha: ['simulacao vira ficha', 'simulacoes viram'],
  tempo_resposta_banco: ['resposta do banco', 'banco demora', 'bancos demoram', 'tempo do banco'],
  tempo_ate_vendedor: ['tempo ate o vendedor', 'ate o vendedor'],
  taxa_devolucao: ['devolucao', 'devolvidos', 'devolvem'],
  objecoes_frequentes: ['objecao', 'objecoes'],
  propostas_enviadas: ['propostas', 'proposta'],
  visitas_agendadas: ['visitas agendadas', 'visitas marcadas', 'agendamentos'],
  taxa_comparecimento: ['comparecimento', 'compareceram', 'vieram a loja'],
  faltas_remarcacoes: ['faltas', 'remarcacoes', 'faltaram'],
  conversao_visita: ['visita vira venda', 'conversao de visita'],
  tempo_total_jornada: ['jornada', 'tempo total'],
  faturamento_por_origem: ['por origem', 'de onde vem', 'origem das vendas'],
  vendas_por_dia_necessarias: ['vendas por dia', 'quantas vendas por dia'],
  clientes_esperando: ['esperando resposta', 'clientes esperando', 'quem esta esperando'],
  leads_sem_primeira_resposta: ['sem resposta', 'sem primeira resposta'],
  leads_passados: ['passados ao vendedor', 'passei ao vendedor', 'passagens'],
  fichas_aguardando_banco: ['fichas aguardando', 'fichas paradas', 'fichas sem resposta'],
  gasto_anuncio: ['gasto com anuncio', 'gastei em anuncio', 'gasto em anuncios', 'verba'],
  comissoes_a_pagar: ['comissoes a pagar', 'comissao a pagar'],
  saidas_financeiro: ['saidas', 'saiu do caixa', 'gastos do financeiro'],
  posts_publicados: ['posts publicados', 'posts', 'publicacoes'],
  leads_dos_posts: ['leads dos posts', 'leads do instagram'],
  vendas_por_post: ['vendas por post'],
  dias_em_estoque: ['dias em estoque', 'tempo de estoque', 'tempo no estoque', 'idade do estoque'],
  giro_estoque: ['giro', 'giro do estoque', 'girando'],
  motos_paradas: ['motos paradas', 'moto parada', 'encalhada', 'encalhadas', 'estoque parado'],
  leads_por_campanha: ['leads por campanha', 'qual campanha', 'campanha trouxe', 'campanhas'],
  engajamento_posts: ['engajamento', 'interacao', 'alcance dos posts'],
  conversas_sem_resposta_dia: ['ficaram sem resposta', 'sem resposta no dia', 'conversas sem resposta'],
  ocorrencias_abertas: ['ocorrencias', 'ocorrencia aberta', 'ocorrencias abertas'],
  decisoes_daily_pendentes: ['decisoes do daily', 'decisoes pendentes', 'decisoes vencidas', 'daily'],
  perguntas_sem_resposta: ['perguntas sem resposta', 'nao soube responder'],
  custo_por_lead_qualificado: ['custo por lead qualificado', 'cpl qualificado', 'custo do lead qualificado'],
  travas_violadas: ['trava violada', 'rls', 'opt-out desrespeitado', 'fora da faixa de autonomia', 'segurança dos dados'],
  erro_previsao: ['erro da previsão', 'previsão errou', 'acerto da previsão', 'previsão confiável'],
  falhas_automacao: ['falha de automação', 'robô falhou', 'disparo falhou', 'fila expirada', 'automação quebrada'],
  vendedores_no_ritmo_da_meta: ['vendedores na meta', 'ritmo da meta', 'quem está abaixo da meta', 'meta individual'],
  vendas_com_comissao_definida: ['comissão definida', 'venda sem comissão', 'comissão em branco'],
  entregas_no_prazo_sem_pendencia: ['entregas no prazo', 'entrega sem pendência', 'entrega atrasada', 'pendência da venda'],
  vendas_indicacao_recompra: ['vendas por indicação', 'recompra', 'indicação e recompra', 'cliente que volta'],
  pos_venda_em_dia: ['pós-venda em dia', 'pos venda', 'pós-venda atrasado'],
  perdas_com_motivo: ['perdas com motivo', 'motivo de perda', 'perda sem motivo'],
  leads_com_origem: ['leads com origem', 'origem registrada', 'leads sem origem'],
  aceite_propostas: ['aceite das propostas', 'aceite por oferta', 'propostas aceitas', 'taxa de aceite'],
  experimentos_com_resultado: ['experimentos com resultado', 'experimentos concluidos', 'testes concluidos', 'laboratorio'],
}
for (const x of FICHAS_PADRAO) if (!x.sinonimos) x.sinonimos = SINONIMOS_PADRAO[x.chave] ?? []
export const CHAVES = FICHAS_PADRAO.map(x => x.chave)

// --- Fichas com versão (a versão 1 é a do PDF 02; cada mudança é aprovada pelo dono) ---

export async function fichas(usuarioId: string): Promise<Array<Ficha & { versao: number; aprovadoPor: string | null; aprovadoEm: Date | null }>> {
  const versoes = await prisma.metricaVersao.findMany({ where: { usuarioId, situacao: 'APROVADA' }, orderBy: { versao: 'desc' } })
  return FICHAS_PADRAO.map(p => {
    const v = versoes.find(x => x.chave === p.chave)
    return v ? { ...p, ...(v.ficha as Partial<Ficha>), chave: p.chave, versao: v.versao, aprovadoPor: v.aprovadoPor, aprovadoEm: v.aprovadoEm } : { ...p, versao: 1, aprovadoPor: 'PDF 02 (aprovado)', aprovadoEm: null }
  })
}
export async function historicoDaFicha(usuarioId: string, chave: string) {
  return prisma.metricaVersao.findMany({ where: { usuarioId, chave }, orderBy: { versao: 'desc' } })
}
/** Nova versão da ficha (só o dono; vale na hora porque o dono é quem aprova). */
export async function novaVersao(usuarioId: string, chave: string, mudanca: Partial<Pick<Ficha, 'nome' | 'definicao' | 'responsavel' | 'quemVe' | 'faixas'>>, justificativa: string, autorId: string) {
  const atual = (await fichas(usuarioId)).find(x => x.chave === chave)
  if (!atual) throw new Error('Métrica não encontrada')
  const { versao, aprovadoPor: _a, aprovadoEm: _b, ...base } = atual
  return prisma.metricaVersao.create({
    data: { usuarioId, chave, versao: versao + 1, ficha: { ...base, ...mudanca } as unknown as Prisma.InputJsonValue, justificativa, autorId, aprovadoPor: autorId, aprovadoEm: new Date() },
  })
}

// --- Períodos (dias de Brasília) ---

export interface Periodo { inicio: string; fim: string } // AAAA-MM-DD, inclusive
const DIA_MS = 86_400_000
const dataDia = (s: string) => new Date(`${s}T00:00:00.000Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)
const maisDias = (s: string, n: number) => iso(new Date(dataDia(s).getTime() + n * DIA_MS))
export const hojeBrt = (agora = new Date()) => iso(new Date(agora.getTime() - 3 * 3_600_000))
/** Instantes (UTC) do começo do primeiro dia e do fim do último dia em Brasília. */
const instantes = (p: Periodo) => ({ ini: new Date(`${p.inicio}T03:00:00.000Z`), fim: new Date(`${maisDias(p.fim, 1)}T03:00:00.000Z`) })
const diasDe = (p: Periodo) => Math.round((dataDia(p.fim).getTime() - dataDia(p.inicio).getTime()) / DIA_MS) + 1
const ultimoDiaDoMes = (a: number, m: number) => new Date(Date.UTC(a, m + 1, 0)).getUTCDate()

/** Mesmo intervalo do período anterior: começando no dia 1, o mesmo trecho do mês anterior; senão, a mesma duração logo antes. */
export function periodoAnterior(p: Periodo): Periodo {
  const i = dataDia(p.inicio), fm = dataDia(p.fim)
  if (i.getUTCDate() === 1 && diasDe(p) <= ultimoDiaDoMes(i.getUTCFullYear(), i.getUTCMonth())) {
    const a = i.getUTCMonth() === 0 ? i.getUTCFullYear() - 1 : i.getUTCFullYear(), m = (i.getUTCMonth() + 11) % 12
    const mesmoMes = fm.getUTCMonth() === i.getUTCMonth()
    const diaFim = mesmoMes ? Math.min(fm.getUTCDate(), ultimoDiaDoMes(a, m)) : ultimoDiaDoMes(a, m)
    return { inicio: iso(new Date(Date.UTC(a, m, 1))), fim: iso(new Date(Date.UTC(a, m, diaFim))) }
  }
  const n = diasDe(p)
  return { inicio: maisDias(p.inicio, -n), fim: maisDias(p.inicio, -1) }
}
export const mesCorrente = (agora = new Date()): Periodo => { const h = hojeBrt(agora); return { inicio: `${h.slice(0, 8)}01`, fim: h } }

// --- Cálculo ---

export interface Escopo {
  usuarioId: string; vendedorId?: string | null; papel: Papel
  // PDF 03 · P4: detectores pedem a métrica sem os registros suspeitos (não servem de evidência).
  semSuspeitos?: boolean
  // Ajuste 1 · Painel: filtros por SDR, origem e forma de pagamento (sobre o lead da oportunidade ou da venda).
  filtros?: FiltrosEscopo
}
export interface FiltrosEscopo { sdrId?: string | null; origem?: string | null; formaPagamento?: string | null }
const temFiltro = (e: Escopo) => !!(e.filtros?.sdrId || e.filtros?.origem || e.filtros?.formaPagamento)
const condFiltro = (e: Escopo) => {
  const x = e.filtros ?? {}
  return Prisma.sql`${x.sdrId ? Prisma.sql` AND fl."responsavelQualificacaoId" = ${x.sdrId}` : Prisma.empty}${x.origem ? Prisma.sql` AND coalesce(fl."origemTipo", 'DESCONHECIDA') = ${x.origem}` : Prisma.empty}${x.formaPagamento ? Prisma.sql` AND fl."formaPagamento" = ${x.formaPagamento}` : Prisma.empty}`
}
/** Filtro do lead no formato do Prisma (consultas que não usam SQL direto). */
export const whereFiltros = (e: Escopo) => ({
  ...(e.filtros?.sdrId ? { responsavelQualificacaoId: e.filtros.sdrId } : {}),
  ...(e.filtros?.origem ? (e.filtros.origem === 'DESCONHECIDA' ? { OR: [{ origemTipo: null }, { origemTipo: 'DESCONHECIDA' }] } : { origemTipo: e.filtros.origem }) : {}),
  ...(e.filtros?.formaPagamento ? { formaPagamento: e.filtros.formaPagamento } : {}),
})
export interface Valor { valor: number | null; amostra?: number; detalhe?: unknown }

const mediana = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b), k = Math.floor(s.length / 2)
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2
}
const r2 = (n: number) => Math.round(n * 100) / 100
const pct = (a: number, b: number) => (b > 0 ? r2((a / b) * 100) : null)
const vend = (e: Escopo, col = Prisma.sql`l."vendedorId"`) => (e.vendedorId ? Prisma.sql` AND ${col} = ${e.vendedorId}` : Prisma.empty)
const q = <T>(s: Prisma.Sql) => prisma.$queryRaw<T[]>(s)
/** Filtro dos suspeitos (camada de qualidade): o registro `col` da `tabela` não pode estar classificado como suspeito. */
// Nos leads, o mesmo filtro tira também o cliente bloqueado (nunca entra em detector).
const sus = (e: Escopo, col: Prisma.Sql, tabela: 'pro_labore_leads' | 'pro_labore_vendas') => Prisma.sql`${susBase(e, col, tabela)}${filtroDe(e, col, tabela)}`
const filtroDe = (e: Escopo, col: Prisma.Sql, tabela: 'pro_labore_leads' | 'pro_labore_vendas') => (!temFiltro(e) ? Prisma.empty
  : tabela === 'pro_labore_leads' ? Prisma.sql` AND EXISTS (SELECT 1 FROM pro_labore_leads fl WHERE fl.id = ${col}${condFiltro(e)})`
    : Prisma.sql` AND EXISTS (SELECT 1 FROM pro_labore_leads fl WHERE fl."vendaId" = ${col}${condFiltro(e)})`)
const susBase = (e: Escopo, col: Prisma.Sql, tabela: 'pro_labore_leads' | 'pro_labore_vendas') =>
  e.semSuspeitos ? Prisma.sql` AND NOT EXISTS (SELECT 1 FROM pro_labore_confiabilidade cf WHERE cf."registroTabela" = ${tabela} AND cf."registroId" = ${col} AND cf.classificacao = 'SUSPEITO')${tabela === 'pro_labore_leads' ? Prisma.sql` AND NOT EXISTS (SELECT 1 FROM pro_labore_leads lb JOIN pro_labore_clientes cb ON cb.id = lb."clienteId" WHERE lb.id = ${col} AND cb.bloqueado)` : Prisma.empty}` : Prisma.empty
const idsSuspeitos = async (e: Escopo) => {
  if (!e.semSuspeitos) return []
  const [sus, bloq] = await Promise.all([
    prisma.confiabilidade.findMany({ where: { usuarioId: e.usuarioId, registroTabela: 'pro_labore_leads', classificacao: 'SUSPEITO' }, select: { registroId: true } }),
    prisma.lead.findMany({ where: { usuarioId: e.usuarioId, cliente: { is: { bloqueado: true } } }, select: { id: true } }),
  ])
  return [...sus.map(r => r.registroId), ...bloq.map(l => l.id)]
}
const num = (x: unknown) => (x == null ? 0 : Number(x))

async function gastoDoIntervalo(usuarioId: string, p: Periodo): Promise<number> {
  const conta = await prisma.trafegoConta.findUnique({ where: { usuarioId }, select: { id: true } })
  const porDia = conta ? await gastoPorDia(conta.id, dataDia(p.inicio), dataDia(p.fim)) : []
  const comDados = new Set(porDia.filter(d => d.gasto > 0).map(d => d.data.slice(0, 7)))
  let total = porDia.reduce((s, d) => s + d.gasto, 0)
  // Meses sem Tráfego: o valor digitado em Indicadores, proporcional aos dias do mês dentro do período.
  const manuais = await prisma.gastoAnuncioMensal.findMany({ where: { usuarioId, mesReferencia: { gte: dataDia(`${p.inicio.slice(0, 8)}01`), lte: dataDia(p.fim) } } })
  for (const g of manuais) {
    const mes = iso(g.mesReferencia).slice(0, 7)
    if (comDados.has(mes)) continue
    const a = g.mesReferencia.getUTCFullYear(), m = g.mesReferencia.getUTCMonth(), dm = ultimoDiaDoMes(a, m)
    const ini = p.inicio > `${mes}-01` ? p.inicio : `${mes}-01`, fim = p.fim < `${mes}-${dm}` ? p.fim : `${mes}-${String(dm).padStart(2, '0')}`
    const dias = Math.max(0, diasDe({ inicio: ini, fim }))
    total += (g.valor * dias) / dm
  }
  return r2(total)
}

async function temGastoNoIntervalo(usuarioId: string, p: Periodo): Promise<boolean> {
  const conta = await prisma.trafegoConta.findUnique({ where: { usuarioId }, select: { id: true } })
  if (conta && (await gastoPorDia(conta.id, dataDia(p.inicio), dataDia(p.fim))).some(d => d.gasto > 0)) return true
  return (await prisma.gastoAnuncioMensal.count({ where: { usuarioId, mesReferencia: { gte: dataDia(`${p.inicio.slice(0, 8)}01`), lte: dataDia(p.fim) } } })) > 0
}

const CALC: Record<string, (e: Escopo, p: Periodo, agora: Date) => Promise<Valor>> = {
  async leads_novos(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint }>(Prisma.sql`SELECT count(*) n FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l."criadoEm" >= ${ini} AND l."criadoEm" < ${fim}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}`)
    return { valor: num(r.n) }
  },
  async tempo_primeira_resposta(e, p) {
    const { ini, fim } = instantes(p)
    const rs = await q<{ min: number }>(Prisma.sql`
      SELECT EXTRACT(EPOCH FROM (r."enviadaEm" - (SELECT min(c."enviadaEm") FROM pro_labore_assistente_mensagens c WHERE c."conversaId" = r."conversaId" AND c.remetente = 'CONTATO' AND c."criadoEm" <= r."criadoEm"))) / 60 AS min
      FROM pro_labore_assistente_mensagens r
      JOIN pro_labore_assistente_conversas cv ON cv.id = r."conversaId"
      JOIN pro_labore_assistente_comercial a ON a.id = cv."assistenteId"
      JOIN pro_labore_vendedores v ON v.id = a."vendedorId"
      WHERE r."primeiraRespostaHumana" AND r."enviadaEm" >= ${ini} AND r."enviadaEm" < ${fim} AND v."usuarioId" = ${e.usuarioId}${vend(e, Prisma.sql`a."vendedorId"`)}${sus(e, Prisma.sql`cv."leadId"`, 'pro_labore_leads')}`)
    // Sem mensagem do cliente antes: fica de fora. Diferença de relógio (resposta "antes" do cliente): conta como 0.
    const xs = rs.filter(x => x.min != null).map(x => Math.max(0, Number(x.min))).filter(x => Number.isFinite(x))
    const m = mediana(xs)
    return { valor: m == null ? null : r2(m), amostra: xs.length }
  },
  async taxa_abordagem(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; a: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM pro_labore_lead_estagio_historico h WHERE h."leadId" = l.id AND h."estagioNovo" IN ('ABORDADO','LEVANTAMENTO','MQL','SQL','NEGOCIACAO','PROPOSTA','AGENDAMENTO','VISITA','VENDA'))
        OR l.etapa IN ('ABORDADO','LEVANTAMENTO','MQL','SQL','NEGOCIACAO','PROPOSTA','AGENDAMENTO','VISITA','VENDA')) a
      FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l."criadoEm" >= ${ini} AND l."criadoEm" < ${fim}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}`)
    return { valor: pct(num(r.a), num(r.n)), amostra: num(r.n), detalhe: { abordados: num(r.a), leads: num(r.n) } }
  },
  async conversao_por_etapa(e, p) {
    const { ini, fim } = instantes(p)
    const fora = await idsSuspeitos(e)
    const etapas = await conversaoPorEtapa({ usuarioId: e.usuarioId, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}), ...whereFiltros(e), ...(fora.length ? { id: { notIn: fora } } : {}) }, ini, fim)
    const chegaram = etapas.reduce((s, x) => s + x.chegaram, 0), seguiram = etapas.reduce((s, x) => s + x.seguiram, 0)
    return { valor: pct(seguiram, chegaram), amostra: chegaram, detalhe: etapas.map(({ ids: _ids, ...x }) => x) }
  },
  async conversao_lead_venda(e, p, agora) {
    const [l, v] = await Promise.all([CALC.leads_novos(e, p, agora), CALC.vendas(e, p, agora)])
    return { valor: pct(v.valor ?? 0, l.valor ?? 0), amostra: l.valor ?? 0, detalhe: { vendas: v.valor, leads: l.valor } }
  },
  async vendas(e, p) {
    const [r] = await q<{ n: bigint }>(Prisma.sql`SELECT count(*) n FROM pro_labore_vendas l WHERE l."usuarioId" = ${e.usuarioId} AND l.situacao = 'CONFIRMADA' AND l.data >= ${dataDia(p.inicio)} AND l.data < ${dataDia(maisDias(p.fim, 1))}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_vendas')}`)
    return { valor: num(r.n) }
  },
  async faturamento(e, p) {
    const [r] = await q<{ s: number | null; n: bigint }>(Prisma.sql`SELECT sum(l."valorVenda") s, count(*) n FROM pro_labore_vendas l WHERE l."usuarioId" = ${e.usuarioId} AND l.situacao = 'CONFIRMADA' AND l.data >= ${dataDia(p.inicio)} AND l.data < ${dataDia(maisDias(p.fim, 1))}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_vendas')}`)
    return { valor: r2(num(r.s)), amostra: num(r.n) }
  },
  async ticket_medio(e, p, agora) {
    const fat = await CALC.faturamento(e, p, agora)
    return { valor: fat.amostra ? r2((fat.valor ?? 0) / fat.amostra) : null, amostra: fat.amostra }
  },
  async leads_parados(e, _p, agora) {
    const limites = await limitesEmMs(e.usuarioId)
    const abertos = await prisma.lead.findMany({
      where: { usuarioId: e.usuarioId, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}), perdidoEm: null, vendaId: null, etapa: { not: null }, entrouNaEtapaEm: { not: null }, ...(e.semSuspeitos ? { id: { notIn: await idsSuspeitos(e) } } : {}) },
      select: { id: true, etapa: true, entrouNaEtapaEm: true },
    })
    const parados = abertos.filter(l => { const lim = limites[l.etapa as Etapa]; return lim != null && agora.getTime() - l.entrouNaEtapaEm!.getTime() > lim })
    const porEtapa = Object.fromEntries(ETAPAS.map(x => [x, parados.filter(l => l.etapa === x).length]))
    // `ids` (PDF 04): a fila do Hoje sugere os parados com mais chance para o tempo livre.
    return { valor: parados.length, amostra: abertos.length, detalhe: { ...porEtapa, ids: parados.map(l => l.id) } }
  },
  async atividades_atrasadas(e, _p, agora) {
    const n = await prisma.atividade.count({ where: { usuarioId: e.usuarioId, status: 'PENDENTE', prazo: { lt: agora }, ...(e.vendedorId ? { responsavelId: e.vendedorId } : {}) } })
    return { valor: n }
  },
  async aprovacao_credito(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; a: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE x.aprovada) a FROM (
        SELECT fc.id, bool_or(an.status = 'APROVADA') aprovada
        FROM pro_labore_assistente_fichas_credito fc
        JOIN pro_labore_assistente_analises_credito an ON an."fichaId" = fc.id AND an.status IN ('APROVADA','RECUSADA')
        LEFT JOIN pro_labore_leads l ON l.id = fc."leadId"
        WHERE fc."usuarioId" = ${e.usuarioId}${vend(e)}${sus(e, Prisma.sql`fc."leadId"`, 'pro_labore_leads')}
        GROUP BY fc.id HAVING min(an."respondidoEm") >= ${ini} AND min(an."respondidoEm") < ${fim}
      ) x`)
    return { valor: pct(num(r.a), num(r.n)), amostra: num(r.n) }
  },
  async custo_por_lead(e, p) {
    const { ini, fim } = instantes(p)
    const [gasto, [r]] = await Promise.all([
      gastoDoIntervalo(e.usuarioId, p),
      q<{ n: bigint }>(Prisma.sql`SELECT count(*) n FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l."criadoEm" >= ${ini} AND l."criadoEm" < ${fim} AND (l."origemTipo" = 'ANUNCIO' OR l."tipoLead" = 'TRAFEGO')${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}`),
    ])
    const n = num(r.n)
    return { valor: gasto > 0 && n > 0 ? r2(gasto / n) : null, amostra: n, detalhe: { gasto, leadsTrafego: n } }
  },
  async roas(e, p, agora) {
    const [gasto, fat] = await Promise.all([gastoDoIntervalo(e.usuarioId, p), CALC.faturamento({ ...e, vendedorId: null }, p, agora)])
    return { valor: gasto > 0 ? r2((fat.valor ?? 0) / gasto) : null, detalhe: { gasto, faturamento: fat.valor } }
  },
  async pro_labore(e, p) {
    const [r] = await q<{ s: number | null; n: bigint }>(Prisma.sql`SELECT sum(l."valorProLabore") s, count(*) n FROM pro_labore_vendas l WHERE l."usuarioId" = ${e.usuarioId} AND l.situacao = 'CONFIRMADA' AND l.data >= ${dataDia(p.inicio)} AND l.data < ${dataDia(maisDias(p.fim, 1))}${vend(e)}${filtroDe(e, Prisma.sql`l.id`, 'pro_labore_vendas')}`)
    return { valor: r2(num(r.s)), amostra: num(r.n) }
  },
  async previsao_fechamento(e, _p, agora) {
    const mes = mesCorrente(agora)
    const fat = await CALC.faturamento(e, mes, agora)
    const realizado = fat.valor ?? 0
    const passados = diasDe(mes), dm = ultimoDiaDoMes(Number(mes.inicio.slice(0, 4)), Number(mes.inicio.slice(5, 7)) - 1), restantes = dm - passados
    const ritmo = passados > 0 ? (realizado / passados) * restantes : 0
    // Funil aberto: oportunidades de Negociação a Visita × quanto cada etapa virou venda nos últimos 90 dias × ticket médio.
    const h90: Periodo = { inicio: maisDias(mes.fim, -89), fim: mes.fim }
    const { ini, fim } = instantes(h90)
    const conv = await q<{ etapa: string; chegaram: bigint; venderam: bigint }>(Prisma.sql`
      SELECT h."estagioNovo" etapa, count(DISTINCT h."leadId") chegaram, count(DISTINCT h."leadId") FILTER (WHERE l."vendaId" IS NOT NULL) venderam
      FROM pro_labore_lead_estagio_historico h JOIN pro_labore_leads l ON l.id = h."leadId"
      WHERE l."usuarioId" = ${e.usuarioId} AND h."criadoEm" >= ${ini} AND h."criadoEm" < ${fim} AND h."estagioNovo" IN ('NEGOCIACAO','PROPOSTA','AGENDAMENTO','VISITA')${vend(e)}
      GROUP BY 1`)
    const abertos = await q<{ etapa: string; n: bigint }>(Prisma.sql`SELECT l.etapa, count(*) n FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l."perdidoEm" IS NULL AND l."vendaId" IS NULL AND l.etapa IN ('NEGOCIACAO','PROPOSTA','AGENDAMENTO','VISITA')${vend(e)} GROUP BY 1`)
    const ticket = await CALC.ticket_medio(e, h90, agora)
    const funil = abertos.reduce((s, a) => {
      const c = conv.find(x => x.etapa === a.etapa)
      const taxa = c && num(c.chegaram) > 0 ? num(c.venderam) / num(c.chegaram) : 0
      return s + num(a.n) * taxa * (ticket.valor ?? 0)
    }, 0)
    const projecao = restantes > 0 ? (ritmo + funil) / 2 : 0
    return { valor: r2(realizado + projecao), detalhe: { realizado, ritmo: r2(ritmo), funilAberto: r2(funil), diasRestantes: restantes } }
  },

  // --- Segundo lote ---
  async tempo_na_etapa(e, p) {
    const { ini, fim } = instantes(p)
    const rs = await q<{ etapa: string; dias: number }>(Prisma.sql`
      SELECT h."estagioNovo" etapa, EXTRACT(EPOCH FROM (h."saiuEm" - h."criadoEm")) / 86400 dias
      FROM pro_labore_lead_estagio_historico h JOIN pro_labore_leads l ON l.id = h."leadId"
      WHERE l."usuarioId" = ${e.usuarioId} AND h."saiuEm" >= ${ini} AND h."saiuEm" < ${fim} AND h."estagioNovo" = ANY(${[...ETAPAS] as string[]})${vend(e)}`)
    const porEtapa = Object.fromEntries(ETAPAS.filter(x => x !== 'VENDA').map(x => { const m = mediana(rs.filter(r => r.etapa === x).map(r => Number(r.dias))); return [x, m == null ? null : r2(m)] }))
    const m = mediana(rs.map(r => Number(r.dias)))
    return { valor: m == null ? null : r2(m), amostra: rs.length, detalhe: porEtapa }
  },
  async taxa_resposta(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; a: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM pro_labore_assistente_conversas cv JOIN pro_labore_assistente_mensagens m ON m."conversaId" = cv.id
        WHERE cv."leadId" = x."leadId" AND m.remetente = 'CONTATO' AND m."enviadaEm" > x.em)) a
      FROM (SELECT h."leadId", min(h."criadoEm") em FROM pro_labore_lead_estagio_historico h JOIN pro_labore_leads l ON l.id = h."leadId"
            WHERE l."usuarioId" = ${e.usuarioId} AND h."estagioNovo" = 'ABORDADO' AND h."criadoEm" >= ${ini} AND h."criadoEm" < ${fim}${vend(e)} GROUP BY 1) x`)
    return { valor: pct(num(r.a), num(r.n)), amostra: num(r.n) }
  },
  async tentativas_ate_resposta(e, p) {
    const { ini, fim } = instantes(p)
    // Primeira resposta do cliente depois de a loja ter falado primeiro; tentativas = mensagens da loja/robô antes dela.
    const rs = await q<{ t: bigint }>(Prisma.sql`
      SELECT (SELECT count(*) FROM pro_labore_assistente_mensagens s WHERE s."conversaId" = c.id AND s.remetente <> 'CONTATO' AND s."enviadaEm" < c.resp) t
      FROM (SELECT cv.id, (SELECT min(m."enviadaEm") FROM pro_labore_assistente_mensagens m WHERE m."conversaId" = cv.id AND m.remetente = 'CONTATO'
                           AND m."enviadaEm" > (SELECT min(o."enviadaEm") FROM pro_labore_assistente_mensagens o WHERE o."conversaId" = cv.id AND o.remetente <> 'CONTATO')) resp
            FROM pro_labore_assistente_conversas cv JOIN pro_labore_leads l ON l.id = cv."leadId" WHERE l."usuarioId" = ${e.usuarioId}${vend(e)}) c
      WHERE c.resp >= ${ini} AND c.resp < ${fim}`)
    const m = mediana(rs.map(r => num(r.t)))
    return { valor: m, amostra: rs.length }
  },
  async levantamentos_completos(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; a: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM pro_labore_lead_estagio_historico h2 WHERE h2."leadId" = x."leadId" AND (h2."estagioNovo" = 'MQL' OR (h2."estagioNovo" = 'NEGOCIACAO' AND x.fp = 'A_VISTA')))) a
      FROM (SELECT DISTINCT h."leadId", l."formaPagamento" fp FROM pro_labore_lead_estagio_historico h JOIN pro_labore_leads l ON l.id = h."leadId"
            WHERE l."usuarioId" = ${e.usuarioId} AND h."estagioNovo" = 'LEVANTAMENTO' AND h."criadoEm" >= ${ini} AND h."criadoEm" < ${fim}${vend(e)}) x`)
    return { valor: pct(num(r.a), num(r.n)), amostra: num(r.n) }
  },
  async perfil_pagamento(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; av: bigint; fin: bigint; semcnh: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE l."formaPagamento" = 'A_VISTA') av, count(*) FILTER (WHERE l."formaPagamento" = 'FINANCIADO') fin,
             count(*) FILTER (WHERE l."situacaoCnh" = 'NAO_TEM') semcnh
      FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId}${vend(e)} AND l.id IN (
        SELECT h."leadId" FROM pro_labore_lead_estagio_historico h WHERE h."criadoEm" >= ${ini} AND h."criadoEm" < ${fim}
          AND (h."estagioNovo" = 'MQL' OR h."estagioNovo" = 'NEGOCIACAO'))
        AND l."levantamentoCompleto"`)
    const n = num(r.n)
    return { valor: pct(num(r.av), n), amostra: n, detalhe: { aVista: pct(num(r.av), n), financiado: pct(num(r.fin), n), semCnh: pct(num(r.semcnh), n) } }
  },
  async simulacao_vira_ficha(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; a: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM pro_labore_assistente_fichas_credito fc JOIN pro_labore_assistente_analises_credito an ON an."fichaId" = fc.id WHERE fc."leadId" = x."leadId" AND an."enviadaEm" IS NOT NULL)) a
      FROM (SELECT DISTINCT h."leadId" FROM pro_labore_lead_estagio_historico h JOIN pro_labore_leads l ON l.id = h."leadId"
            WHERE l."usuarioId" = ${e.usuarioId} AND h."estagioNovo" = 'MQL' AND h."criadoEm" >= ${ini} AND h."criadoEm" < ${fim} AND coalesce(l."formaPagamento", '') <> 'A_VISTA'${vend(e)}) x`)
    return { valor: pct(num(r.a), num(r.n)), amostra: num(r.n) }
  },
  async tempo_resposta_banco(e, p) {
    const { ini, fim } = instantes(p)
    const rs = await q<{ banco: string; min: number }>(Prisma.sql`
      SELECT an.banco, EXTRACT(EPOCH FROM (an."respondidoEm" - an."enviadaEm")) / 60 min
      FROM pro_labore_assistente_analises_credito an JOIN pro_labore_assistente_fichas_credito fc ON fc.id = an."fichaId" LEFT JOIN pro_labore_leads l ON l.id = fc."leadId"
      WHERE an."usuarioId" = ${e.usuarioId} AND an."enviadaEm" IS NOT NULL AND an."respondidoEm" >= ${ini} AND an."respondidoEm" < ${fim}${vend(e)}`)
    const xs = rs.map(r => Number(r.min)).filter(x => x >= 0)
    const bancos = [...new Set(rs.map(r => r.banco))]
    const m = mediana(xs)
    return { valor: m == null ? null : r2(m), amostra: xs.length, detalhe: Object.fromEntries(bancos.map(b => { const mb = mediana(rs.filter(r => r.banco === b).map(r => Number(r.min)).filter(x => x >= 0)); return [b, mb == null ? null : r2(mb)] })) }
  },
  async tempo_ate_vendedor(e, p) {
    const { ini, fim } = instantes(p)
    const rs = await q<{ min: number }>(Prisma.sql`
      SELECT EXTRACT(EPOCH FROM (ps."passadaEm" - (SELECT min(h."criadoEm") FROM pro_labore_lead_estagio_historico h WHERE h."leadId" = ps."leadId" AND h."estagioNovo" = 'SQL'))) / 60 min
      FROM pro_labore_lead_passagens ps JOIN pro_labore_leads l ON l.id = ps."leadId"
      WHERE ps."usuarioId" = ${e.usuarioId} AND ps."passadaEm" >= ${ini} AND ps."passadaEm" < ${fim}${vend(e, Prisma.sql`ps."vendedorId"`)}`)
    const xs = rs.map(r => Number(r.min)).filter(x => Number.isFinite(x) && x >= 0)
    const m = mediana(xs)
    return { valor: m == null ? null : r2(m), amostra: xs.length }
  },
  async taxa_devolucao(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; d: bigint }>(Prisma.sql`SELECT count(*) n, count(*) FILTER (WHERE ps.devolvida) d FROM pro_labore_lead_passagens ps WHERE ps."usuarioId" = ${e.usuarioId} AND ps."passadaEm" >= ${ini} AND ps."passadaEm" < ${fim}${vend(e, Prisma.sql`ps."vendedorId"`)}`)
    return { valor: pct(num(r.d), num(r.n)), amostra: num(r.n) }
  },
  async objecoes_frequentes(e) {
    const rs = await prisma.assistenteConhecimento.findMany({ where: { usuarioId: e.usuarioId, tipo: 'OBJECAO', ocorrencias: { gt: 0 } }, orderBy: { ocorrencias: 'desc' }, take: 10, select: { titulo: true, ocorrencias: true } })
    return { valor: rs.reduce((s, x) => s + x.ocorrencias, 0), detalhe: rs }
  },
  async negociacoes_com_troca(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; t: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE 'TEM_TROCA' = ANY(l.etiquetas) OR l."tipoNegociacao" ILIKE '%troca%') t
      FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId}${vend(e)} AND l.id IN (SELECT h."leadId" FROM pro_labore_lead_estagio_historico h WHERE h."estagioNovo" = 'NEGOCIACAO' AND h."criadoEm" >= ${ini} AND h."criadoEm" < ${fim})`)
    return { valor: pct(num(r.t), num(r.n)), amostra: num(r.n) }
  },
  async propostas_enviadas(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; s: number | null }>(Prisma.sql`SELECT count(*) n, sum(pr.preco) s FROM pro_labore_lead_propostas pr JOIN pro_labore_leads l ON l.id = pr."leadId" WHERE pr."usuarioId" = ${e.usuarioId} AND pr."criadoEm" >= ${ini} AND pr."criadoEm" < ${fim}${vend(e)}`)
    return { valor: num(r.n), detalhe: { soma: num(r.s) } }
  },
  async valor_medio_propostas(e, p, agora) {
    const r = await CALC.propostas_enviadas(e, p, agora)
    const soma = (r.detalhe as { soma: number }).soma
    return { valor: r.valor ? r2(soma / r.valor) : null, amostra: r.valor ?? 0 }
  },
  async tempo_resposta_proposta(e, p) {
    const { ini, fim } = instantes(p)
    const rs = await q<{ min: number }>(Prisma.sql`SELECT EXTRACT(EPOCH FROM (pr."respondidaEm" - pr."enviadaEm")) / 60 min FROM pro_labore_lead_propostas pr JOIN pro_labore_leads l ON l.id = pr."leadId" WHERE pr."usuarioId" = ${e.usuarioId} AND pr."enviadaEm" IS NOT NULL AND pr."respondidaEm" >= ${ini} AND pr."respondidaEm" < ${fim}${vend(e)}`)
    const m = mediana(rs.map(r => Number(r.min)).filter(x => x >= 0))
    return { valor: m == null ? null : r2(m), amostra: rs.length }
  },
  async visitas_agendadas(e, p) {
    const { ini, fim } = instantes(p)
    const n = await prisma.leadVisita.count({ where: { usuarioId: e.usuarioId, marcadaPara: { gte: ini, lt: fim }, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}), lead: { vendaSemVisita: false } } })
    return { valor: n }
  },
  async taxa_comparecimento(e, p, agora) {
    const { ini, fim } = instantes(p)
    const ate = fim < agora ? fim : agora
    const base = { usuarioId: e.usuarioId, marcadaPara: { gte: ini, lt: ate }, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}), lead: { vendaSemVisita: false } }
    const [n, c] = await Promise.all([prisma.leadVisita.count({ where: base }), prisma.leadVisita.count({ where: { ...base, checkinEm: { not: null } } })])
    return { valor: pct(c, n), amostra: n }
  },
  async faltas_remarcacoes(e, p, agora) {
    const { ini, fim } = instantes(p)
    const ate = fim < agora ? fim : agora
    const w = { usuarioId: e.usuarioId, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}) }
    const [faltas, remarcadas] = await Promise.all([
      prisma.leadVisita.count({ where: { ...w, marcadaPara: { gte: ini, lt: ate }, checkinEm: null } }),
      prisma.leadVisita.count({ where: { ...w, remarcacoes: { gt: 0 }, atualizadoEm: { gte: ini, lt: fim } } }),
    ])
    return { valor: faltas + remarcadas, detalhe: { faltas, remarcadas } }
  },
  async conversao_visita(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; v: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE l."vendaId" IS NOT NULL) v FROM pro_labore_lead_visitas vi JOIN pro_labore_leads l ON l.id = vi."leadId"
      WHERE vi."usuarioId" = ${e.usuarioId} AND vi."checkinEm" >= ${ini} AND vi."checkinEm" < ${fim} AND NOT l."vendaSemVisita"${vend(e)}`)
    return { valor: pct(num(r.v), num(r.n)), amostra: num(r.n) }
  },
  async tempo_total_jornada(e, p) {
    const rs = await q<{ dias: number }>(Prisma.sql`
      SELECT EXTRACT(EPOCH FROM (coalesce(v."confirmadaEm", v.data) - l."criadoEm")) / 86400 dias FROM pro_labore_vendas v JOIN pro_labore_leads l ON l."vendaId" = v.id
      WHERE v."usuarioId" = ${e.usuarioId} AND v.situacao = 'CONFIRMADA' AND v.data >= ${dataDia(p.inicio)} AND v.data < ${dataDia(maisDias(p.fim, 1))}${vend(e)}`)
    const m = mediana(rs.map(r => Number(r.dias)).filter(x => x >= 0))
    return { valor: m == null ? null : r2(m), amostra: rs.length }
  },
  async faturamento_por_origem(e, p) {
    const rs = await q<{ grupo: string; s: number | null }>(Prisma.sql`
      SELECT CASE WHEN l."reativadoEm" IS NOT NULL THEN 'RECUPERADO_CENTRAL' WHEN l."origemLista" = 'RETORNO_ESPONTANEO' THEN 'RETORNO_ESPONTANEO' ELSE 'NOVO_CLIENTE' END grupo, sum(v."valorVenda") s
      FROM pro_labore_vendas v LEFT JOIN pro_labore_leads l ON l."vendaId" = v.id
      WHERE v."usuarioId" = ${e.usuarioId} AND v.situacao = 'CONFIRMADA' AND v.data >= ${dataDia(p.inicio)} AND v.data < ${dataDia(maisDias(p.fim, 1))}${vend(e, Prisma.sql`v."vendedorId"`)}
      GROUP BY 1`)
    const d = { NOVO_CLIENTE: 0, RECUPERADO_CENTRAL: 0, RETORNO_ESPONTANEO: 0 } as Record<string, number>
    for (const r of rs) d[r.grupo] = r2(num(r.s))
    return { valor: r2(Object.values(d).reduce((a, b) => a + b, 0)), detalhe: d }
  },

  // --- Terceiro lote (PDF 04 · números do Hoje) ---
  async vendas_por_dia_necessarias(e, _p, agora) {
    const mes = mesCorrente(agora), meta = await metaDoMes(e)
    const dm = ultimoDiaDoMes(Number(mes.inicio.slice(0, 4)), Number(mes.inicio.slice(5, 7)) - 1), restantes = dm - diasDe(mes) + 1
    const [vendas, ticket] = await Promise.all([CALC.vendas(e, mes, agora), CALC.ticket_medio({ ...e, vendedorId: null }, { inicio: maisDias(mes.fim, -89), fim: mes.fim }, agora)])
    if (!meta || !ticket.valor) return { valor: null, detalhe: { meta, motivo: !meta ? 'Sem meta do mês' : 'Sem vendas nos últimos 90 dias para o ticket médio' } }
    const metaVendas = meta / ticket.valor, faltam = Math.max(0, metaVendas - (vendas.valor ?? 0))
    // PDF 06 · correção 5: além do número da ficha, o ritmo em vendas inteiras e dias úteis ("faltam 4 vendas em 12 dias úteis").
    const texto = ritmoEmVendas(Math.ceil(faltam - 1e-9), diasUteisRestantes(hojeBrt(agora)), faltam <= 0)
    return { valor: Math.round((faltam / restantes) * 10) / 10, detalhe: { meta: r2(meta), metaVendas: Math.round(metaVendas * 10) / 10, vendas: vendas.valor, diasRestantes: restantes, ticketMedio: ticket.valor, texto } }
  },
  async clientes_esperando(e, _p, agora) {
    const rs = await q<{ id: string; min: number }>(Prisma.sql`
      SELECT cv.id, EXTRACT(EPOCH FROM (${agora}::timestamp - COALESCE(cv."aguardandoVendedorEm", cv."ultimaMensagemEm"))) / 60 AS min
      FROM pro_labore_assistente_conversas cv
      JOIN pro_labore_assistente_comercial a ON a.id = cv."assistenteId"
      JOIN pro_labore_vendedores v ON v.id = a."vendedorId"
      WHERE v."usuarioId" = ${e.usuarioId} AND cv.tipo = 'LEAD' AND cv."encerradaEm" IS NULL${vend(e, Prisma.sql`a."vendedorId"`)}
        AND (cv.status = 'AGUARDANDO_VENDEDOR' OR (cv.status = 'ASSUMIDA' AND (SELECT m.remetente FROM pro_labore_assistente_mensagens m WHERE m."conversaId" = cv.id ORDER BY m."criadoEm" DESC LIMIT 1) = 'CONTATO'))`)
    const maior = rs.reduce((m, x) => Math.max(m, Number(x.min) || 0), 0)
    return { valor: rs.length, detalhe: { maiorEsperaMin: Math.round(maior), ids: rs.map(x => x.id) } }
  },
  async leads_sem_primeira_resposta(e, _p, agora) {
    const desde = new Date(agora.getTime() - 30 * DIA_MS)
    const sdr = e.vendedorId ? Prisma.sql` AND (l."responsavelQualificacaoId" = ${e.vendedorId} OR (l."responsavelQualificacaoId" IS NULL AND l."vendedorId" = ${e.vendedorId}))` : Prisma.empty
    const rs = await q<{ id: string }>(Prisma.sql`
      SELECT DISTINCT l.id FROM pro_labore_leads l JOIN pro_labore_assistente_conversas cv ON cv."leadId" = l.id
      WHERE l."usuarioId" = ${e.usuarioId} AND l."criadoEm" >= ${desde} AND l."perdidoEm" IS NULL AND l."vendaId" IS NULL AND coalesce(l.etapa, 'LEAD') = 'LEAD'${sdr}
        AND EXISTS (SELECT 1 FROM pro_labore_assistente_mensagens m WHERE m."conversaId" = cv.id AND m.remetente = 'CONTATO')
        AND NOT EXISTS (SELECT 1 FROM pro_labore_assistente_mensagens m JOIN pro_labore_assistente_conversas c2 ON c2.id = m."conversaId" WHERE c2."leadId" = l.id AND m."primeiraRespostaHumana")`)
    return { valor: rs.length, detalhe: { ids: rs.map(x => x.id) } }
  },
  async leads_passados(e, p) {
    const { ini, fim } = instantes(p)
    const n = await prisma.leadPassagem.count({ where: { usuarioId: e.usuarioId, passadaEm: { gte: ini, lt: fim }, ...(e.vendedorId ? { sdrId: e.vendedorId } : {}) } })
    const prem = await prisma.parametroLiquidez.findUnique({ where: { usuarioId: e.usuarioId }, select: { metaDiariaSdr: true } })
    return { valor: n, detalhe: { metaDiaria: prem?.metaDiariaSdr ?? null, metaPeriodo: prem?.metaDiariaSdr != null ? r2(prem.metaDiariaSdr * diasDe(p)) : null } }
  },
  async fichas_aguardando_banco(e, _p, agora) {
    const sdr = e.vendedorId ? Prisma.sql` AND coalesce(l."responsavelQualificacaoId", l."vendedorId") = ${e.vendedorId}` : Prisma.empty
    const rs = await q<{ id: string; banco: string; min: number }>(Prisma.sql`
      SELECT an.id, an.banco, EXTRACT(EPOCH FROM (${agora}::timestamp - an."enviadaEm")) / 60 AS min
      FROM pro_labore_assistente_analises_credito an JOIN pro_labore_assistente_fichas_credito fc ON fc.id = an."fichaId" LEFT JOIN pro_labore_leads l ON l.id = fc."leadId"
      WHERE an."usuarioId" = ${e.usuarioId} AND an."enviadaEm" IS NOT NULL AND an."respondidoEm" IS NULL AND an.status NOT IN ('APROVADA','RECUSADA','CANCELADO')${sdr}`)
    // Além do normal: mais que o dobro da mediana do banco (mínimo 24 h), a mesma regra do detector de crédito.
    const normal = await q<{ banco: string; med: number }>(Prisma.sql`SELECT banco, percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM ("respondidoEm" - "enviadaEm")) / 60) med FROM pro_labore_assistente_analises_credito WHERE "usuarioId" = ${e.usuarioId} AND "respondidoEm" IS NOT NULL AND "enviadaEm" IS NOT NULL GROUP BY banco`)
    const med = new Map(normal.map(x => [x.banco, Number(x.med)]))
    const alem = rs.filter(x => Number(x.min) > Math.max(24 * 60, 2 * (med.get(x.banco) ?? 0)))
    return { valor: rs.length, detalhe: { alemDoNormal: alem.length, ids: rs.map(x => x.id), idsAlem: alem.map(x => x.id) } }
  },
  async itens_escalonados(e) {
    const rs = await q<{ id: string }>(Prisma.sql`
      SELECT DISTINCT a.id FROM pro_labore_atividades a JOIN pro_labore_regua_registros r ON r."atividadeId" = a.id
      WHERE a."usuarioId" = ${e.usuarioId} AND a.status = 'PENDENTE' AND r.etapa = 'ESCALONAMENTO'${e.vendedorId ? Prisma.sql` AND r."destinatarioId" = ${e.vendedorId}` : Prisma.empty}`)
    return { valor: rs.length, detalhe: { ids: rs.map(x => x.id) } }
  },
  async decisoes_aguardando(e) {
    const [vendas, sugestoes, divergentes] = await Promise.all([
      prisma.venda.count({ where: { usuarioId: e.usuarioId, situacao: 'AGUARDANDO_CONFIRMACAO' } }),
      prisma.sugestaoAjuste.count({ where: { usuarioId: e.usuarioId, status: 'PENDENTE' } }),
      prisma.venda.count({ where: { usuarioId: e.usuarioId, situacao: 'CONFIRMADA', valorComissao: { gt: 0 }, pagamentoComissaoId: null } }),
    ])
    // PDF 06 · correção 10: o texto conta do mesmo jeito que a fila (por venda e por sugestão).
    const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
    const texto = [vendas ? pl(vendas, 'venda a confirmar', 'vendas a confirmar') : '', divergentes ? pl(divergentes, 'venda aguardando pagamento', 'vendas aguardando pagamento') : '', sugestoes ? pl(sugestoes, 'sugestão de ajuste', 'sugestões de ajuste') : ''].filter(Boolean).join(' · ')
    return { valor: vendas + sugestoes + divergentes, detalhe: { vendasAConfirmar: vendas, pagamentosAAprovar: divergentes, sugestoes, texto: texto || 'nada aguardando' } }
  },
  async gasto_anuncio(e, p) {
    // Ajuste 1: sem nenhuma fonte de gasto no período (Tráfego sem dados e nada digitado no mês), o número fica
    // "sem dado" em vez de R$ 0 — é o que fazia aparecer "−100%" no começo do mês, antes de lançar o gasto.
    if (!(await temGastoNoIntervalo(e.usuarioId, p))) return { valor: null, detalhe: { orcamentoMensal: (await prisma.parametroLiquidez.findUnique({ where: { usuarioId: e.usuarioId }, select: { orcamentoAnuncioMensal: true } }))?.orcamentoAnuncioMensal ?? null, semDado: true } }
    const gasto = await gastoDoIntervalo(e.usuarioId, p)
    const prm = await prisma.parametroLiquidez.findUnique({ where: { usuarioId: e.usuarioId }, select: { orcamentoAnuncioMensal: true } })
    return { valor: gasto, detalhe: { orcamentoMensal: prm?.orcamentoAnuncioMensal ?? null } }
  },
  async comissoes_a_pagar(e) {
    const r = await prisma.venda.aggregate({ where: { usuarioId: e.usuarioId, situacao: 'CONFIRMADA', valorComissao: { gt: 0 }, pagamentoComissaoId: null, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}) }, _sum: { valorComissao: true }, _count: true })
    return { valor: r2(r._sum.valorComissao ?? 0), amostra: r._count }
  },
  async pagamentos_semana() {
    return { valor: null, detalhe: { naoDefinido: true } }
  },
  async divergencias_vendas_financeiro(e) {
    const rs = await q<{ id: string }>(Prisma.sql`
      SELECT p.id FROM pro_labore_pagamentos_comissao p
      WHERE p."usuarioId" = ${e.usuarioId} AND p."canceladoEm" IS NULL AND p.tipo = 'COMISSAO'
        AND abs(p."valorTotal" - coalesce((SELECT sum(v."valorComissao") FROM pro_labore_vendas v WHERE v."pagamentoComissaoId" = p.id), 0)) > 1`)
    return { valor: rs.length, detalhe: { ids: rs.map(x => x.id) } }
  },
  // --- Quarto lote (PDF 05) ---
  async taxa_recuperacao(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ base: bigint; rec: bigint }>(Prisma.sql`
      SELECT count(*) base, count(*) FILTER (WHERE l."reativadoEm" >= ${ini} AND l."reativadoEm" < ${fim}) rec
      FROM pro_labore_leads l LEFT JOIN pro_labore_clientes c ON c.id = l."clienteId"
      WHERE l."usuarioId" = ${e.usuarioId} AND l."perdidoEm" IS NOT NULL AND l."perdidoEm" < ${fim} AND coalesce(c.bloqueado, false) = false
        AND (l."destinoPerda" IS NULL OR l."destinoPerda" NOT IN ('ENCERRADA','DESCARTADA'))
        AND (l.estagio = 'PERDIDO' OR l."reativadoEm" >= ${ini})${vend(e)}`)
    return { valor: pct(num(r.rec), num(r.base)), amostra: num(r.base), detalhe: { reativados: num(r.rec), naReativacao: num(r.base) } }
  },
  async frequencia_anuncio(e, p) {
    const rs = await insightsPorAnuncio(e.usuarioId, p)
    const imp = rs.reduce((s, x) => s + x.impressoes, 0), alc = rs.reduce((s, x) => s + x.alcance, 0)
    return { valor: alc > 0 ? r2(imp / alc) : null, amostra: imp, detalhe: rs.map(x => ({ adId: x.adId, adNome: x.adNome, frequencia: x.alcance ? r2(x.impressoes / x.alcance) : null, impressoes: x.impressoes })) }
  },
  async ctr_anuncio(e, p) {
    const rs = await insightsPorAnuncio(e.usuarioId, p)
    const imp = rs.reduce((s, x) => s + x.impressoes, 0), cli = rs.reduce((s, x) => s + x.cliques, 0)
    return { valor: pct(cli, imp), amostra: imp, detalhe: rs.map(x => ({ adId: x.adId, adNome: x.adNome, ctr: pct(x.cliques, x.impressoes), cliques: x.cliques, impressoes: x.impressoes })) }
  },
  async avanco_por_campanha(e, p) {
    const { ini, fim } = instantes(p)
    const rs = await q<{ campanha: string; n: bigint; av: bigint }>(Prisma.sql`
      SELECT l."origemCampanha" campanha, count(*) n,
        count(*) FILTER (WHERE l.etapa IN ('MQL','SQL','NEGOCIACAO','PROPOSTA','AGENDAMENTO','VISITA','VENDA') OR EXISTS (SELECT 1 FROM pro_labore_lead_estagio_historico h WHERE h."leadId" = l.id AND h."estagioNovo" IN ('MQL','SQL','NEGOCIACAO','PROPOSTA','AGENDAMENTO','VISITA','VENDA'))) av
      FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l."origemCampanha" IS NOT NULL AND l."criadoEm" >= ${ini} AND l."criadoEm" < ${fim}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}
      GROUP BY 1`)
    const n = rs.reduce((s, x) => s + num(x.n), 0), av = rs.reduce((s, x) => s + num(x.av), 0)
    return { valor: pct(av, n), amostra: n, detalhe: rs.map(x => ({ campanha: x.campanha, leads: num(x.n), avancaram: num(x.av), avanco: pct(num(x.av), num(x.n)) })) }
  },
  async aderencia_agenda(e, p, agora) {
    const hoje = hojeBrt(agora)
    const fimP = p.fim >= hoje ? maisDias(hoje, -1) : p.fim
    if (fimP < p.inicio) return { valor: null, amostra: 0 }
    const [r] = await q<{ n: bigint; ok: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE t."feitaEm" IS NOT NULL AND t."feitaEm" < t.dia + interval '27 hours') ok
      FROM pro_labore_agenda_tarefas t WHERE t."usuarioId" = ${e.usuarioId} AND t.dia >= ${dataDia(p.inicio)} AND t.dia < ${dataDia(maisDias(fimP, 1))}${e.vendedorId ? Prisma.sql` AND t."autorId" = ${e.vendedorId}` : Prisma.empty}`)
    return { valor: pct(num(r.ok), num(r.n)), amostra: num(r.n), detalhe: { feitas: num(r.ok), tarefas: num(r.n) } }
  },
  async atividades_feitas(e, p) {
    const { ini, fim } = instantes(p)
    const n = await prisma.atividade.count({ where: { usuarioId: e.usuarioId, status: 'EXECUTADA', executadaEm: { gte: ini, lt: fim }, ...(e.vendedorId ? { responsavelId: e.vendedorId } : {}) } })
    return { valor: n }
  },
  // --- Quinto lote (Ajuste 1) ---
  async aprovacoes_vencendo(e, _p, agora) {
    const ate = new Date(agora.getTime() + 2 * DIA_MS)
    const sdr = e.vendedorId ? Prisma.sql` AND coalesce(l."responsavelQualificacaoId", l."vendedorId") = ${e.vendedorId}` : Prisma.empty
    const rs = await q<{ id: string }>(Prisma.sql`
      SELECT DISTINCT l.id FROM pro_labore_leads l JOIN pro_labore_assistente_fichas_credito fc ON fc."leadId" = l.id
      JOIN pro_labore_assistente_analises_credito an ON an."fichaId" = fc.id AND an.status = 'APROVADA'
      WHERE l."usuarioId" = ${e.usuarioId} AND l."perdidoEm" IS NULL AND l."vendaId" IS NULL AND an."validadeAte" >= ${agora} AND an."validadeAte" < ${ate}${sdr}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}`)
    return { valor: rs.length, detalhe: { ids: rs.map(x => x.id) } }
  },
  async visitas_do_dia(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint }>(Prisma.sql`SELECT count(*) n FROM pro_labore_lead_visitas l WHERE l."usuarioId" = ${e.usuarioId} AND l."marcadaPara" >= ${ini} AND l."marcadaPara" < ${fim}${vend(e)}${sus(e, Prisma.sql`l."leadId"`, 'pro_labore_leads')}`)
    return { valor: num(r.n) }
  },
  async propostas_sem_follow(e) {
    const rs = await q<{ id: string }>(Prisma.sql`
      SELECT l.id FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l.etapa = 'PROPOSTA' AND l."perdidoEm" IS NULL AND l."vendaId" IS NULL${vend(e)}
        AND NOT EXISTS (SELECT 1 FROM pro_labore_atividades a WHERE a."leadId" = l.id AND a.status = 'PENDENTE')${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}`)
    return { valor: rs.length, detalhe: { ids: rs.map(x => x.id) } }
  },
  async sql_sem_contato(e) {
    const rs = await q<{ id: string }>(Prisma.sql`
      SELECT DISTINCT l.id FROM pro_labore_leads l JOIN pro_labore_lead_passagens ps ON ps."leadId" = l.id AND NOT ps.devolvida
      JOIN pro_labore_atividades a ON a."leadId" = l.id AND a.tipo = 'PRIMEIRO_CONTATO' AND a.status = 'PENDENTE'
      WHERE l."usuarioId" = ${e.usuarioId} AND l."perdidoEm" IS NULL AND l."vendaId" IS NULL${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}`)
    return { valor: rs.length, detalhe: { ids: rs.map(x => x.id) } }
  },
  async prioridade_sem_atividade(e) {
    const { perdidosNaReativacao } = await import('./detectoresOnda4')
    const altos = (await perdidosNaReativacao(e.usuarioId)).filter(l => l.alta && (!e.vendedorId || l.responsavel === e.vendedorId))
    const comAtv = new Set((await prisma.atividade.findMany({ where: { usuarioId: e.usuarioId, status: 'PENDENTE', leadId: { in: altos.map(l => l.id) } }, select: { leadId: true } })).map(a => a.leadId))
    const ids = altos.filter(l => !comAtv.has(l.id)).map(l => l.id)
    return { valor: ids.length, amostra: altos.length, detalhe: { ids } }
  },
  async taxa_resposta_reativacao(e, p) {
    const { ini, fim } = instantes(p)
    const rs = await q<{ grupo: string | null; n: bigint; r: bigint }>(Prisma.sql`
      SELECT x.grupo, count(*) n, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM pro_labore_assistente_mensagens c WHERE c."conversaId" = x.cid AND c.remetente = 'CONTATO' AND c."criadoEm" > x.em)) r
      FROM (SELECT cv.id cid, coalesce(l."destinoPerda", 'OUTRO') grupo, min(m."criadoEm") em
            FROM pro_labore_assistente_mensagens m JOIN pro_labore_assistente_conversas cv ON cv.id = m."conversaId" JOIN pro_labore_leads l ON l.id = cv."leadId"
            WHERE l."usuarioId" = ${e.usuarioId} AND m.origem = 'FOLLOW' AND m."followFluxo" = 'REATIVACAO' AND m."criadoEm" >= ${ini} AND m."criadoEm" < ${fim}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}
            GROUP BY 1, 2) x GROUP BY 1`)
    const n = rs.reduce((t, x) => t + num(x.n), 0), r = rs.reduce((t, x) => t + num(x.r), 0)
    return { valor: pct(r, n), amostra: n, detalhe: rs.map(x => ({ campanha: x.grupo, enviados: num(x.n), responderam: num(x.r), taxa: pct(num(x.r), num(x.n)) })) }
  },
  async custo_por_venda(e, p) {
    const [gasto, [r]] = await Promise.all([
      gastoDoIntervalo(e.usuarioId, p),
      q<{ n: bigint }>(Prisma.sql`SELECT count(*) n FROM pro_labore_vendas l WHERE l."usuarioId" = ${e.usuarioId} AND l.situacao = 'CONFIRMADA' AND l.data >= ${dataDia(p.inicio)} AND l.data < ${dataDia(maisDias(p.fim, 1))}
        AND EXISTS (SELECT 1 FROM pro_labore_leads pl WHERE pl."vendaId" = l.id AND (pl."origemTipo" = 'ANUNCIO' OR pl."tipoLead" = 'TRAFEGO'))${sus(e, Prisma.sql`l.id`, 'pro_labore_vendas')}`),
    ])
    const n = num(r.n)
    return { valor: gasto > 0 && n > 0 ? r2(gasto / n) : null, amostra: n, detalhe: { gasto, vendasTrafego: n } }
  },
  async custo_por_etapa(e, p, agora) {
    const { ini, fim } = instantes(p)
    const [gasto, etapas, venda] = await Promise.all([
      gastoDoIntervalo(e.usuarioId, p),
      conversaoPorEtapa({ usuarioId: e.usuarioId, ...whereFiltros(e), AND: [{ OR: [{ origemTipo: 'ANUNCIO' }, { tipoLead: 'TRAFEGO' }] }] }, ini, fim),
      CALC.custo_por_venda(e, p, agora),
    ])
    const det = [...etapas.map(x => ({ etapa: x.etapa, leads: x.chegaram, custo: gasto > 0 && x.chegaram > 0 ? r2(gasto / x.chegaram) : null })), { etapa: 'VENDA', leads: (venda.detalhe as { vendasTrafego: number }).vendasTrafego, custo: venda.valor }]
    return { valor: venda.valor, amostra: det[0]?.leads ?? 0, detalhe: { gasto, etapas: det } }
  },
  async perda_por_etapa(e, p) {
    const { ini, fim } = instantes(p)
    const fora = await idsSuspeitos(e)
    const [etapas, perdas] = await Promise.all([
      conversaoPorEtapa({ usuarioId: e.usuarioId, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}), ...whereFiltros(e), ...(fora.length ? { id: { notIn: fora } } : {}) }, ini, fim),
      q<{ etapa: string; motivo: string | null; n: bigint }>(Prisma.sql`
        SELECT coalesce(l."estagioPerda", l.etapa, 'LEAD') etapa, l."motivoPerda" motivo, count(*) n FROM pro_labore_leads l
        WHERE l."usuarioId" = ${e.usuarioId} AND l."perdidoEm" >= ${ini} AND l."perdidoEm" < ${fim}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')} GROUP BY 1, 2`),
    ])
    const det = etapas.map(x => {
      const ps = perdas.filter(r => r.etapa === x.etapa)
      const n = ps.reduce((t, r) => t + num(r.n), 0)
      const motivos = ps.map(r => ({ motivo: r.motivo ?? 'Sem motivo', n: num(r.n) })).sort((a, b) => b.n - a.n).slice(0, 3)
      return { etapa: x.etapa, chegaram: x.chegaram, perdidos: n, pct: pct(n, x.chegaram), motivos }
    })
    const n = det.reduce((t, x) => t + x.perdidos, 0), base = etapas[0]?.chegaram ?? 0
    return { valor: pct(n, base), amostra: base, detalhe: det }
  },
  async valores_por_etapa(e, p, agora) {
    const { ini, fim } = instantes(p)
    const desde = new Date(agora.getTime() - 180 * DIA_MS)
    const fora = await idsSuspeitos(e)
    const where = { usuarioId: e.usuarioId, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}), ...whereFiltros(e), ...(fora.length ? { id: { notIn: fora } } : {}) }
    const [etapas, hist, medias, abertos, perdas] = await Promise.all([
      conversaoPorEtapa(where, ini, fim),
      conversaoPorEtapa(where, desde, agora),
      prisma.venda.aggregate({ where: { usuarioId: e.usuarioId, situacao: 'CONFIRMADA', data: { gte: desde } }, _avg: { valorProLabore: true, valorComissao: true } }),
      prisma.lead.groupBy({ by: ['etapa'], where: { ...where, perdidoEm: null, vendaId: null, etapa: { not: null } }, _count: true }),
      prisma.lead.groupBy({ by: ['estagioPerda'], where: { ...where, perdidoEm: { gte: ini, lt: fim } }, _count: true }),
    ])
    const todosIds = [...new Set(etapas.flatMap(x => x.ids))]
    const valorDe = new Map((await prisma.lead.findMany({ where: { id: { in: todosIds } }, select: { id: true, valorNegociacao: true } })).map(l => [l.id, l.valorNegociacao ?? 0]))
    const histIds = [...new Set(hist.flatMap(x => x.ids))]
    const vendidos = new Set((await prisma.lead.findMany({ where: { id: { in: histIds }, vendaId: { not: null } }, select: { id: true } })).map(l => l.id))
    const pl = medias._avg.valorProLabore ?? 0, com = medias._avg.valorComissao ?? 0
    const det = etapas.map(x => {
      const h = hist.find(y => y.etapa === x.etapa)
      const conv = h && h.chegaram ? h.ids.filter(id => vendidos.has(id)).length / h.chegaram : 0
      const ab = abertos.find(a => a.etapa === x.etapa)?._count ?? 0
      const perd = perdas.find(a => a.estagioPerda === x.etapa)?._count ?? 0
      return { etapa: x.etapa, oportunidade: r2(x.ids.reduce((t, id) => t + (valorDe.get(id) ?? 0), 0)), abertos: ab, conversaoAteVenda: r2(conv * 100), proLaborePrevisto: r2(ab * conv * pl), comissaoPrevista: r2(ab * conv * com), perdidos: perd, comissaoPerdida: r2(perd * conv * com) }
    })
    return { valor: r2(det.reduce((t, x) => t + x.proLaborePrevisto, 0)), detalhe: { medias: { proLabore: r2(pl), comissao: r2(com) }, etapas: det } }
  },
  // --- Sexto lote (PDF 07) ---
  async dias_em_estoque(e, _p, agora) {
    const ms = await prisma.smMotoEstoque.findMany({ where: { usuarioId: e.usuarioId, situacao: { in: ['DISPONIVEL', 'RESERVADA'] } }, select: { id: true, modelo: true, ano: true, entradaEm: true } })
    const dias = ms.map(m => ({ id: m.id, moto: `${m.modelo}${m.ano ? ` ${m.ano}` : ''}`, dias: Math.max(0, Math.floor((agora.getTime() - m.entradaEm.getTime()) / DIA_MS)) }))
    const md = mediana(dias.map(d => d.dias))
    return { valor: md == null ? null : r2(md), amostra: dias.length, detalhe: dias.sort((a, b) => b.dias - a.dias).slice(0, 10) }
  },
  async giro_estoque(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ vendidas: bigint; noInicio: bigint; noFim: bigint }>(Prisma.sql`
      SELECT count(*) FILTER (WHERE m.situacao = 'VENDIDA' AND m."saidaEm" >= ${ini} AND m."saidaEm" < ${fim}) vendidas,
             count(*) FILTER (WHERE m."entradaEm" < ${ini} AND (m."saidaEm" IS NULL OR m."saidaEm" >= ${ini})) "noInicio",
             count(*) FILTER (WHERE m."entradaEm" < ${fim} AND (m."saidaEm" IS NULL OR m."saidaEm" >= ${fim})) "noFim"
      FROM pro_labore_sm_motos_estoque m WHERE m."usuarioId" = ${e.usuarioId}`)
    const medio = (num(r.noInicio) + num(r.noFim)) / 2
    return { valor: medio > 0 ? r2(num(r.vendidas) / medio) : null, amostra: num(r.vendidas), detalhe: { vendidas: num(r.vendidas), estoqueMedio: medio } }
  },
  async motos_paradas(e, _p, agora) {
    const limite = new Date(agora.getTime() - 60 * DIA_MS)
    const ms = await prisma.smMotoEstoque.findMany({ where: { usuarioId: e.usuarioId, situacao: { in: ['DISPONIVEL', 'RESERVADA'] }, entradaEm: { lt: limite } }, orderBy: { entradaEm: 'asc' }, select: { id: true, modelo: true, ano: true, entradaEm: true } })
    return { valor: ms.length, detalhe: ms.slice(0, 20).map(m => ({ id: m.id, moto: `${m.modelo}${m.ano ? ` ${m.ano}` : ''}`, dias: Math.floor((agora.getTime() - m.entradaEm.getTime()) / DIA_MS) })) }
  },
  async leads_por_campanha(e, p) {
    const { ini, fim } = instantes(p)
    const rs = await q<{ campanha: string; n: bigint }>(Prisma.sql`
      SELECT l."origemCampanha" campanha, count(*) n FROM pro_labore_leads l
      WHERE l."usuarioId" = ${e.usuarioId} AND l."criadoEm" >= ${ini} AND l."criadoEm" < ${fim} AND l."origemCampanha" IS NOT NULL${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}
      GROUP BY 1 ORDER BY 2 DESC`)
    return { valor: rs.reduce((s, x) => s + num(x.n), 0), detalhe: rs.slice(0, 15).map(x => ({ campanha: x.campanha, leads: num(x.n) })) }
  },
  async engajamento_posts(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ inter: bigint; alcance: bigint; posts: bigint }>(Prisma.sql`
      SELECT coalesce(sum(m.curtidas + m.comentarios + m.salvamentos + m.compartilhamentos), 0) inter, coalesce(sum(m.alcance), 0) alcance, count(*) posts
      FROM pro_labore_social_media_midias m JOIN pro_labore_social_media_contas c ON c.id = m."contaId"
      WHERE c."usuarioId" = ${e.usuarioId} AND m."publicadoEm" >= ${ini} AND m."publicadoEm" < ${fim}`)
    return { valor: pct(num(r.inter), num(r.alcance)), amostra: num(r.posts), detalhe: { alcance: num(r.alcance), interacoes: num(r.inter), posts: num(r.posts) } }
  },
  async conversas_sem_resposta_dia(e, p) {
    const { ini, fim } = instantes(p)
    // Por dia de Brasília: a última mensagem do cliente no dia não teve resposta de pessoa da loja depois dela, no mesmo dia.
    const [r] = await q<{ n: bigint }>(Prisma.sql`
      WITH ultimas AS (
        SELECT m."conversaId", date_trunc('day', m."criadoEm" - interval '3 hours') dia, max(m."criadoEm") ultima
        FROM pro_labore_assistente_mensagens m
        JOIN pro_labore_assistente_conversas cv ON cv.id = m."conversaId"
        JOIN pro_labore_assistente_comercial a ON a.id = cv."assistenteId"
        JOIN pro_labore_vendedores v ON v.id = a."vendedorId"
        WHERE v."usuarioId" = ${e.usuarioId} AND cv.tipo = 'LEAD' AND m.remetente = 'CONTATO' AND m."criadoEm" >= ${ini} AND m."criadoEm" < ${fim}${vend(e, Prisma.sql`a."vendedorId"`)}
        GROUP BY 1, 2)
      SELECT count(*) n FROM ultimas u
      WHERE NOT EXISTS (SELECT 1 FROM pro_labore_assistente_mensagens r WHERE r."conversaId" = u."conversaId" AND r.remetente = 'VENDEDOR'
                          AND r."criadoEm" > u.ultima AND r."criadoEm" < u.dia + interval '1 day' + interval '3 hours')`)
    return { valor: num(r.n) }
  },
  async ocorrencias_abertas(e, _p, agora) {
    const [abertas, resolvidas] = await Promise.all([
      prisma.ocorrencia.count({ where: { usuarioId: e.usuarioId, status: { notIn: ['RESOLVIDA', 'ENCERRADA'] }, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}) } }),
      prisma.ocorrencia.findMany({ where: { usuarioId: e.usuarioId, status: { in: ['RESOLVIDA', 'ENCERRADA'] }, atualizadoEm: { gte: new Date(agora.getTime() - 90 * DIA_MS) } }, select: { dataRegistro: true, atualizadoEm: true } }),
    ])
    const md = mediana(resolvidas.map(o => (o.atualizadoEm.getTime() - o.dataRegistro.getTime()) / DIA_MS))
    return { valor: abertas, detalhe: { medianaDiasAteResolver: md == null ? null : r2(md), resolvidas90d: resolvidas.length } }
  },
  async decisoes_daily_pendentes(e, _p, agora) {
    const ds = await prisma.dailyDecisao.findMany({ where: { usuarioId: e.usuarioId, prazo: { lt: agora } }, select: { id: true, texto: true, prazo: true, atividadeIds: true } })
    const ids = ds.flatMap(d => d.atividadeIds)
    const feitas = new Set((ids.length ? await prisma.atividade.findMany({ where: { id: { in: ids }, status: { in: ['EXECUTADA', 'CANCELADA'] } }, select: { id: true } }) : []).map(a => a.id))
    const pendentes = ds.filter(d => !d.atividadeIds.length || d.atividadeIds.some(id => !feitas.has(id)))
    return { valor: pendentes.length, detalhe: pendentes.slice(0, 10).map(d => ({ id: d.id, texto: d.texto.slice(0, 120), prazo: d.prazo })) }
  },
  async custo_por_lead_qualificado(e, p) {
    const { ini, fim } = instantes(p)
    const [gasto, [r]] = await Promise.all([
      gastoDoIntervalo(e.usuarioId, p),
      q<{ n: bigint; qual: bigint }>(Prisma.sql`SELECT count(*) n, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM pro_labore_lead_estagio_historico h WHERE h."leadId" = l.id AND h."estagioNovo" IN ('MQL', 'SQL', 'NEGOCIACAO', 'PROPOSTA', 'AGENDAMENTO', 'VISITA', 'VENDA'))) qual FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l."criadoEm" >= ${ini} AND l."criadoEm" < ${fim} AND (l."origemTipo" = 'ANUNCIO' OR l."tipoLead" = 'TRAFEGO')${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}`),
    ])
    const n = num(r.qual)
    return { valor: gasto > 0 && n > 0 ? r2(gasto / n) : null, amostra: n, detalhe: { gasto, leadsTrafego: num(r.n), qualificados: n } }
  },
  async leads_com_origem(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; com: bigint }>(Prisma.sql`SELECT count(*) n, count(*) FILTER (WHERE l."origemTipo" IS NOT NULL AND l."origemTipo" <> 'DESCONHECIDA') com FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l."criadoEm" >= ${ini} AND l."criadoEm" < ${fim}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}`)
    return { valor: pct(num(r.com), num(r.n)), amostra: num(r.n), detalhe: { comOrigem: num(r.com), semOrigem: num(r.n) - num(r.com) } }
  },
  async perdas_com_motivo(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; com: bigint }>(Prisma.sql`SELECT count(*) n, count(*) FILTER (WHERE COALESCE(NULLIF(trim(l."motivoPerda"), ''), NULLIF(trim(l."motivoPerdaLegado"), '')) IS NOT NULL AND COALESCE(l."motivoPerda", l."motivoPerdaLegado") <> 'SEM_MOTIVO') com FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l."perdidoEm" >= ${ini} AND l."perdidoEm" < ${fim}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')}`)
    return { valor: pct(num(r.com), num(r.n)), amostra: num(r.n), detalhe: { comMotivo: num(r.com), semMotivo: num(r.n) - num(r.com) } }
  },
  async vendas_indicacao_recompra(e, p) {
    const [r] = await q<{ n: bigint; ind: bigint; rec: bigint; algum: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE x.ind) ind, count(*) FILTER (WHERE x.rec) rec, count(*) FILTER (WHERE x.ind OR x.rec) algum FROM (
        SELECT (COALESCE(l."origemLista", '') = 'INDICACAO' OR COALESCE(v.origem, '') = 'INDICACAO' OR COALESCE(l.origem, '') ILIKE '%indica%') ind,
          (l."clienteId" IS NOT NULL AND EXISTS (SELECT 1 FROM pro_labore_leads l2 JOIN pro_labore_vendas v2 ON v2.id = l2."vendaId" WHERE l2."clienteId" = l."clienteId" AND l2.id <> l.id AND v2.situacao = 'CONFIRMADA' AND v2.data < v.data)) rec
        FROM pro_labore_vendas v LEFT JOIN pro_labore_leads l ON l."vendaId" = v.id
        WHERE v."usuarioId" = ${e.usuarioId} AND v.situacao = 'CONFIRMADA' AND v.data >= ${dataDia(p.inicio)} AND v.data < ${dataDia(maisDias(p.fim, 1))}${vend(e, Prisma.sql`v."vendedorId"`)}${sus(e, Prisma.sql`v.id`, 'pro_labore_vendas')}
      ) x`)
    return { valor: pct(num(r.algum), num(r.n)), amostra: num(r.n), detalhe: { indicacao: num(r.ind), recompra: num(r.rec), vendas: num(r.n) } }
  },
  async pos_venda_em_dia(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; dia: bigint; tarde: bigint }>(Prisma.sql`SELECT count(*) n, count(*) FILTER (WHERE f.status = 'FEITO' AND f."feitoEm" <= f."agendadoPara" + interval '1 day') dia, count(*) FILTER (WHERE f.status = 'FEITO' AND f."feitoEm" > f."agendadoPara" + interval '1 day') tarde FROM pro_labore_lead_follows f WHERE f."usuarioId" = ${e.usuarioId} AND f.tipo = 'JORNADA' AND f.contexto->>'atividade' LIKE 'POS\_%' AND f.status <> 'CANCELADO' AND f."agendadoPara" >= ${ini} AND f."agendadoPara" < ${fim}${vend(e, Prisma.sql`f."vendedorId"`)}`)
    const n = num(r.n), dia = num(r.dia), tarde = num(r.tarde)
    return { valor: pct(dia, n), amostra: n, detalhe: { noPrazo: dia, atrasados: tarde, pendentes: n - dia - tarde } }
  },
  async entregas_no_prazo_sem_pendencia(e, p) {
    const { ini, fim } = instantes(p)
    const [r] = await q<{ n: bigint; prazo: bigint; completo: bigint; ok: bigint }>(Prisma.sql`
      SELECT count(*) n, count(*) FILTER (WHERE x.prazo) prazo, count(*) FILTER (WHERE x.completo) completo, count(*) FILTER (WHERE x.prazo AND x.completo) ok FROM (
        SELECT (f.status = 'FEITO' AND f."feitoEm" <= f."agendadoPara" + interval '1 day') prazo,
          (v.placa IS NOT NULL AND trim(v.placa) <> '' AND v.modelo IS NOT NULL AND trim(v.modelo) <> '' AND v.cidade IS NOT NULL AND trim(v.cidade) <> '') completo
        FROM pro_labore_lead_follows f JOIN pro_labore_leads l ON l.id = f."leadId" JOIN pro_labore_vendas v ON v.id = l."vendaId"
        WHERE f."usuarioId" = ${e.usuarioId} AND f.tipo = 'JORNADA' AND f.contexto->>'atividade' = 'POS_ENTREGA' AND f.status <> 'CANCELADO' AND v.situacao = 'CONFIRMADA'
          AND f."agendadoPara" >= ${ini} AND f."agendadoPara" < ${fim}${vend(e, Prisma.sql`v."vendedorId"`)}${sus(e, Prisma.sql`v.id`, 'pro_labore_vendas')}
      ) x`)
    const n = num(r.n)
    return { valor: pct(num(r.ok), n), amostra: n, detalhe: { devidas: n, noPrazo: num(r.prazo), registroCompleto: num(r.completo), noPrazoSemPendencia: num(r.ok) } }
  },
  async vendas_com_comissao_definida(e, p) {
    const [r] = await q<{ n: bigint; semVend: bigint; semCom: bigint; ok: bigint }>(Prisma.sql`SELECT count(*) n, count(*) FILTER (WHERE v."vendedorId" IS NULL) "semVend", count(*) FILTER (WHERE v."valorComissao" IS NULL) "semCom", count(*) FILTER (WHERE v."vendedorId" IS NOT NULL AND v."valorComissao" IS NOT NULL) ok FROM pro_labore_vendas v WHERE v."usuarioId" = ${e.usuarioId} AND v.situacao = 'CONFIRMADA' AND v.data >= ${dataDia(p.inicio)} AND v.data < ${dataDia(maisDias(p.fim, 1))}${vend(e, Prisma.sql`v."vendedorId"`)}${sus(e, Prisma.sql`v.id`, 'pro_labore_vendas')}`)
    return { valor: pct(num(r.ok), num(r.n)), amostra: num(r.n), detalhe: { semVendedor: num(r.semVend), semComissao: num(r.semCom) } }
  },
  async vendedores_no_ritmo_da_meta(e, _p, agora) {
    const r = await ritmoDasPessoas(e, agora)
    const comMeta = r.pessoas.filter(x => x.meta != null)
    return { valor: pct(comMeta.filter(x => x.noRitmo).length, comMeta.length), amostra: comMeta.length, detalhe: { comMeta: comMeta.length, semMeta: r.pessoas.length - comMeta.length, noRitmo: comMeta.filter(x => x.noRitmo).length, fracaoDoMes: r.fracaoDoMes } }
  },
  async falhas_automacao(e, p) {
    // Horários (não datas de calendário): o dia da loja vai de 00:00 a 24:00 em Belém (instantes).
    const { ini: de, fim: ate } = instantes(p)
    const [disparo, robo, fila] = await Promise.all([
      prisma.disparoMensagem.count({ where: { status: 'FALHOU', falhouEm: { gte: de, lt: ate }, campanha: { usuarioId: e.usuarioId } } }),
      prisma.respostaAutomaticaClaim.count({ where: { usuarioId: e.usuarioId, status: 'FALHA', criadoEm: { gte: de, lt: ate } } }),
      prisma.filaPensamento.count({ where: { usuarioId: e.usuarioId, situacao: 'EXPIRADA', expiradoEm: { gte: de, lt: ate } } }),
    ])
    return { valor: disparo + robo + fila, detalhe: { disparo, robo, fila } }
  },
  async erro_previsao(e, _p, agora) {
    const [a, m] = hojeBrt(agora).slice(0, 7).split('-').map(Number)
    const ini = new Date(Date.UTC(a, m - 2, 1)), mes = ini.toISOString().slice(0, 7)
    const per: Periodo = { inicio: `${mes}-01`, fim: `${mes}-${String(ultimoDiaDoMes(ini.getUTCFullYear(), ini.getUTCMonth())).padStart(2, '0')}` }
    const [rs, fat] = await Promise.all([
      prisma.metricaPadrao.findMany({ where: { usuarioId: e.usuarioId, chave: PREVISAO_DIA, escopo: 'LOJA', dia: { gte: dataDia(per.inicio), lte: dataDia(per.fim) } }, select: { valor: true } }),
      CALC.faturamento({ usuarioId: e.usuarioId, papel: 'DONO' }, per, agora),
    ])
    const xs = rs.map(r => r.valor).filter((x): x is number => x != null), real = fat.valor ?? 0
    if (xs.length < 7 || real <= 0) return { valor: null, amostra: xs.length, detalhe: { mes, diasGravados: xs.length, real: r2(real), motivo: xs.length < 7 ? `Previsão gravada em ${xs.length} ${xs.length === 1 ? 'dia' : 'dias'} de ${mes}; precisa de 7` : 'Sem faturamento confirmado no mês fechado' } }
    const erro = (xs.reduce((s, x) => s + Math.abs(x - real) / real, 0) / xs.length) * 100
    return { valor: Math.round(erro * 10) / 10, amostra: xs.length, detalhe: { mes, diasGravados: xs.length, real: r2(real), previsaoMedia: r2(xs.reduce((s, x) => s + x, 0) / xs.length) } }
  },
  async travas_violadas(e, p) {
    // Horários (não datas de calendário): o dia da loja vai de 00:00 a 24:00 em Belém (instantes).
    const { ini: de, fim: ate } = instantes(p)
    const [rls, optOut, autonomia] = await Promise.all([travaRls(), enviosAposOptOut(e.usuarioId, de, ate), violacoesAutonomia(e.usuarioId, de, ate)])
    return { valor: rls.semTrava + optOut + autonomia.total, detalhe: { rlsSemTrava: rls.semTrava, rlsTotal: rls.total, optOut, autonomia: autonomia.total } }
  },
  async aceite_propostas(e, p) {
    const { ini, fim } = instantes(p)
    const rs = await q<{ resultado: string | null; n: bigint }>(Prisma.sql`SELECT pr.resultado, count(*) n FROM pro_labore_lead_propostas pr JOIN pro_labore_leads l ON l.id = pr."leadId" WHERE pr."usuarioId" = ${e.usuarioId} AND pr."criadoEm" >= ${ini} AND pr."criadoEm" < ${fim}${vend(e)} GROUP BY 1`)
    const por = Object.fromEntries(rs.map(r => [r.resultado ?? 'ABERTA', num(r.n)])) as Record<string, number>
    const total = Object.values(por).reduce((a, b) => a + b, 0)
    return { valor: total ? r2(((por.ACEITA ?? 0) / total) * 100) : null, amostra: total, detalhe: { aceitas: por.ACEITA ?? 0, recusadas: por.RECUSADA ?? 0, semResposta: por.SEM_RESPOSTA ?? 0, abertas: por.ABERTA ?? 0 } }
  },
  async experimentos_com_resultado(e, p) {
    const { ini, fim } = instantes(p)
    const [exps, efeitos] = await Promise.all([
      prisma.cerebroExperimento.findMany({ where: { usuarioId: e.usuarioId, estado: 'CONCLUIDO', decididoEm: { gte: ini, lt: fim } }, select: { agenteChave: true, decisao: true } }),
      prisma.cerebroConsenso.findMany({ where: { usuarioId: e.usuarioId, efeitoMedidoEm: { gte: ini, lt: fim } }, select: { calculoEfeito: true } }),
    ])
    const porDecisao: Record<string, number> = {}
    for (const x of exps) porDecisao[x.decisao ?? 'SEM_DECISAO'] = (porDecisao[x.decisao ?? 'SEM_DECISAO'] ?? 0) + 1
    const porEfeito: Record<string, number> = {}
    for (const c of efeitos) { const r = String((c.calculoEfeito as { resultado?: string } | null)?.resultado ?? 'SEM_NUMERO'); porEfeito[r] = (porEfeito[r] ?? 0) + 1 }
    return { valor: exps.length + efeitos.length, amostra: exps.length + efeitos.length, detalhe: { experimentos: exps.length, porDecisao, efeitosMedidos: efeitos.length, porEfeito } }
  },
  async perguntas_sem_resposta(e, p) {
    const { ini, fim } = instantes(p)
    const n = await prisma.pergunteConversa.count({ where: { usuarioId: e.usuarioId, naoSabe: true, criadoEm: { gte: ini, lt: fim } } })
    return { valor: n }
  },
  async comissoes_pagas(e, p) {
    const { ini, fim } = instantes(p)
    const r = await prisma.pagamentoComissao.aggregate({ where: { usuarioId: e.usuarioId, tipo: 'COMISSAO', canceladoEm: null, pagoEm: { gte: ini, lt: fim }, ...(e.vendedorId ? { vendedorId: e.vendedorId } : {}) }, _sum: { valorTotal: true }, _count: true })
    return { valor: r2(r._sum.valorTotal ?? 0), amostra: r._count }
  },
  async saidas_financeiro(e, p) {
    const { ini, fim } = instantes(p)
    const r = await prisma.lancamentoFinanceiro.aggregate({ where: { usuarioId: e.usuarioId, canceladoEm: null, pagoEm: { gte: ini, lt: fim } }, _sum: { valorTotal: true }, _count: true })
    return { valor: r2(r._sum.valorTotal ?? 0), amostra: r._count }
  },
  async posts_publicados(e, p) {
    const { ini, fim } = instantes(p)
    const [publicados, planejados] = await Promise.all([
      prisma.smPauta.count({ where: { usuarioId: e.usuarioId, publicadaEm: { gte: ini, lt: fim } } }),
      prisma.smPauta.count({ where: { usuarioId: e.usuarioId, agendadoPara: { gte: ini, lt: fim } } }),
    ])
    return { valor: publicados, detalhe: { planejados } }
  },
  async leads_dos_posts(e, p) {
    const { ini, fim } = instantes(p)
    const n = await prisma.lead.count({ where: { usuarioId: e.usuarioId, criadoEm: { gte: ini, lt: fim }, OR: [{ midiaId: { not: null } }, { postCode: { not: null } }] } })
    return { valor: n }
  },
  async vendas_por_post(e, p) {
    const { ini, fim } = instantes(p)
    const [vendas, posts] = await Promise.all([
      prisma.venda.count({ where: { usuarioId: e.usuarioId, situacao: 'CONFIRMADA', data: { gte: dataDia(p.inicio), lt: dataDia(maisDias(p.fim, 1)) }, OR: [{ midiaId: { not: null } }, { postCode: { not: null } }] } }),
      prisma.smPauta.count({ where: { usuarioId: e.usuarioId, publicadaEm: { gte: ini, lt: fim } } }),
    ])
    return { valor: posts > 0 ? r2(vendas / posts) : null, amostra: posts, detalhe: { vendas, posts } }
  },
}

/** Insights do Tráfego por anúncio no período (conta da loja conectada). */
export async function insightsPorAnuncio(usuarioId: string, p: Periodo) {
  const conta = await prisma.trafegoConta.findUnique({ where: { usuarioId }, select: { id: true } })
  if (!conta) return []
  const rs = await q<{ adId: string; adNome: string | null; campanha: string | null; impressoes: bigint; alcance: bigint; cliques: bigint }>(Prisma.sql`
    SELECT i."adId", max(i."adNome") "adNome", max(i."campanhaNome") campanha, sum(i.impressoes) impressoes, sum(i.alcance) alcance, sum(i.cliques) cliques
    FROM pro_labore_trafego_insights i WHERE i."contaId" = ${conta.id} AND i.data >= ${dataDia(p.inicio)} AND i.data < ${dataDia(maisDias(p.fim, 1))} GROUP BY 1`)
  return rs.map(r => ({ adId: r.adId, adNome: r.adNome, campanha: r.campanha, impressoes: num(r.impressoes), alcance: num(r.alcance), cliques: num(r.cliques) }))
}

/**
 * Meta OFICIAL de faturamento do mês (números oficiais · item 1). Uma fonte só para todas as telas:
 * - pessoa: a meta do vendedor (ou o padrão da conta);
 * - loja: a meta mensal de Metas e premissas (Inteligência, com auditoria). Sem planejamento salvo, a anual ÷ 12.
 */
export async function metaDoMes(e: Pick<Escopo, 'usuarioId' | 'vendedorId'>): Promise<number | null> {
  const p = await prisma.parametroLiquidez.findUnique({ where: { usuarioId: e.usuarioId }, select: { metaFaturamentoAnual: true, metaMensalPadrao: true } })
  if (e.vendedorId) {
    const v = await prisma.vendedor.findUnique({ where: { id: e.vendedorId }, select: { metaMensal: true } })
    const m = v?.metaMensal ?? p?.metaMensalPadrao ?? null
    return m && m > 0 ? m : null
  }
  const plan = await prisma.intelPlanejamento.findUnique({ where: { usuarioId: e.usuarioId }, select: { metaFaturamentoMensal: true } })
  if (plan?.metaFaturamentoMensal && plan.metaFaturamentoMensal > 0) return r2(plan.metaFaturamentoMensal)
  const m = (p?.metaFaturamentoAnual ?? 0) / 12
  return m > 0 ? r2(m) : null
}

/**
 * Ritmo de cada vendedor ativo na própria meta do mês (09 Pessoas): meta oficial (metaDoMes: a do vendedor ou o
 * padrão da conta), faturamento e vendas confirmadas do mês, e se já chega à meta × dias passados ÷ dias do mês.
 * Valores em R$ aqui; quem expõe decide (o agente nunca vê R$).
 */
export async function ritmoDasPessoas(e: Pick<Escopo, 'usuarioId' | 'vendedorId' | 'semSuspeitos' | 'papel'>, agora = new Date()) {
  const mes = mesCorrente(agora)
  const dm = ultimoDiaDoMes(Number(mes.inicio.slice(0, 4)), Number(mes.inicio.slice(5, 7)) - 1)
  const fracaoDoMes = Math.round((diasDe(mes) / dm) * 1000) / 1000
  const [vs, p, fat] = await Promise.all([
    prisma.vendedor.findMany({ where: { usuarioId: e.usuarioId, ativo: true, papel: 'VENDEDOR', ...(e.vendedorId ? { id: e.vendedorId } : {}) }, select: { id: true, nome: true, metaMensal: true }, orderBy: { nome: 'asc' } }),
    prisma.parametroLiquidez.findUnique({ where: { usuarioId: e.usuarioId }, select: { metaMensalPadrao: true } }),
    q<{ v: string; s: number | null; n: bigint }>(Prisma.sql`SELECT v."vendedorId" v, sum(v."valorVenda") s, count(*) n FROM pro_labore_vendas v WHERE v."usuarioId" = ${e.usuarioId} AND v.situacao = 'CONFIRMADA' AND v."vendedorId" IS NOT NULL AND v.data >= ${dataDia(mes.inicio)} AND v.data < ${dataDia(maisDias(mes.fim, 1))}${sus(e as Escopo, Prisma.sql`v.id`, 'pro_labore_vendas')} GROUP BY 1`),
  ])
  const porV = new Map(fat.map(f => [f.v, { s: num(f.s), n: num(f.n) }]))
  const pessoas = vs.map(v => {
    const m = v.metaMensal ?? p?.metaMensalPadrao ?? null
    const meta = m && m > 0 ? r2(m) : null
    const f = porV.get(v.id) ?? { s: 0, n: 0 }
    return { vendedorId: v.id, nome: v.nome, meta, faturamento: r2(f.s), vendas: f.n, pctDaMeta: meta ? Math.round((f.s / meta) * 1000) / 10 : null, noRitmo: meta ? f.s >= meta * fracaoDoMes : null }
  })
  return { pessoas, fracaoDoMes, mes: mes.inicio.slice(0, 7) }
}

/** 12 Governança · trava de RLS: tabelas do esquema public com e sem RLS ligado, agora (a plataforma toda). */
export async function travaRls() {
  const rs = await q<{ relname: string; rls: boolean }>(Prisma.sql`SELECT c.relname, c.relrowsecurity rls FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') ORDER BY c.relname`)
  const sem = rs.filter(r => !r.rls).map(r => r.relname)
  return { total: rs.length, comTrava: rs.length - sem.length, semTrava: sem.length, semTravaNomes: sem }
}

/** 12 Governança · opt-out: mensagens do disparo aceitas no período depois de o contato sair. Vale a situação do
 * telefone no momento do envio (a linha mais recente até ali; BLOQUEADO vale para tudo, REVOGADO para marketing),
 * a mesma regra de lib/disparo/autorizacao.ts. */
export async function enviosAposOptOut(usuarioId: string, de: Date, ate: Date): Promise<number> {
  const [r] = await q<{ n: bigint }>(Prisma.sql`
    SELECT count(*) n FROM pro_labore_disparo_mensagens m
    JOIN pro_labore_disparo_destinatarios d ON d.id = m."destinatarioId"
    JOIN pro_labore_disparo_campanhas c ON c.id = m."campanhaId"
    JOIN LATERAL (
      SELECT a.situacao FROM pro_labore_contato_autorizacoes a
      WHERE a."usuarioId" = c."usuarioId" AND a.canal = 'WHATSAPP' AND a.telefone = d.telefone AND a."criadoEm" <= m."aceitaEm"
      ORDER BY (a.situacao = 'BLOQUEADO') DESC, a."criadoEm" DESC LIMIT 1
    ) s ON true
    WHERE c."usuarioId" = ${usuarioId} AND m."aceitaEm" >= ${de} AND m."aceitaEm" < ${ate}
      AND (s.situacao = 'BLOQUEADO' OR (s.situacao = 'REVOGADO' AND c.finalidade = 'MARKETING'))`)
  return num(r?.n)
}

/** As ações que passam por consenso (igual a ACOES_CONSENSO de lib/autonomiaAgentes.ts; o teste confere). */
export const ACOES_DE_CONSENSO = ['TORNAR_VERDADE', 'ENTRAR_RAMIFICACAO']

/** 12 Governança · faixa de autonomia: consenso aplicado sem os dois concordarem ou fora do catálogo de consenso, e
 * reversão feita por agente sem o cálculo antes × depois, no período. */
export async function violacoesAutonomia(usuarioId: string, de: Date, ate: Date) {
  const [semConsenso, foraDoCatalogo, reversaoSemCalculo] = await Promise.all([
    prisma.cerebroConsenso.count({ where: { usuarioId, aplicadoEm: { gte: de, lt: ate }, decididoPor: 'CONSENSO', OR: [{ posicaoUltron: null }, { posicaoUltron: { not: 'CONCORDA' } }, { posicaoClaude: null }, { posicaoClaude: { not: 'CONCORDA' } }] } }),
    prisma.cerebroConsenso.count({ where: { usuarioId, aplicadoEm: { gte: de, lt: ate }, acao: { notIn: ACOES_DE_CONSENSO } } }),
    prisma.cerebroConsenso.count({ where: { usuarioId, estado: 'REVERTIDO', revertidoEm: { gte: de, lt: ate }, calculoReversao: { equals: Prisma.DbNull }, NOT: { revertidoPor: { endsWith: '(dono)' } } } }),
  ])
  return { total: semConsenso + foraDoCatalogo + reversaoSemCalculo, semConsenso, foraDoCatalogo, reversaoSemCalculo }
}

export async function calcular(chave: string, e: Escopo, p: Periodo, agora = new Date()): Promise<Valor> {
  const fn = CALC[chave]
  if (!fn) throw new Error(`Métrica sem cálculo: ${chave}`)
  return fn(e, p, agora)
}

// --- Padrão da loja e faixas ---

/** Padrão da loja: mediana do valor em janelas de 7 dias nos últimos 90 dias (13 janelas). Guardado por dia. */
export async function padraoDaLoja(chave: string, e: Escopo, agora = new Date()): Promise<number | null> {
  const ficha = FICHAS_PADRAO.find(x => x.chave === chave)!
  const hoje = hojeBrt(agora)
  const escopoChave = `${e.vendedorId ?? 'LOJA'}${temFiltro(e) ? `|${e.filtros?.sdrId ?? ''}|${e.filtros?.origem ?? ''}|${e.filtros?.formaPagamento ?? ''}` : ''}`
  const salvo = await prisma.metricaPadrao.findUnique({ where: { usuarioId_chave_escopo_dia: { usuarioId: e.usuarioId, chave, escopo: escopoChave, dia: dataDia(hoje) } } })
  if (salvo) return salvo.valor
  let valor: number | null
  if (ficha.retrato) {
    // Retratos diários guardados pelo cron; com menos de 7 dias de histórico ainda não há padrão.
    const rs = await prisma.metricaPadrao.findMany({ where: { usuarioId: e.usuarioId, chave: `${chave}#retrato`, escopo: escopoChave, dia: { gte: dataDia(maisDias(hoje, -90)) } } })
    valor = rs.length >= 7 ? mediana(rs.map(r => r.valor).filter((x): x is number => x != null)) : null
  } else {
    const xs: number[] = []
    for (let k = 0; k < 13; k++) {
      const fim = maisDias(hoje, -1 - 7 * k), inicio = maisDias(fim, -6)
      const v = await calcular(chave, e, { inicio, fim }, agora).catch(() => ({ valor: null }))
      if (v.valor != null) xs.push(v.valor)
    }
    valor = xs.length >= 4 ? mediana(xs) : null
  }
  await prisma.metricaPadrao.upsert({
    where: { usuarioId_chave_escopo_dia: { usuarioId: e.usuarioId, chave, escopo: escopoChave, dia: dataDia(hoje) } },
    create: { usuarioId: e.usuarioId, chave, escopo: escopoChave, dia: dataDia(hoje), valor }, update: { valor },
  })
  return valor
}

export type Faixa = 'BOM' | 'ATENCAO' | 'CRITICO'
/** Bom: no padrão ou melhor; atenção: até 20% pior; crítico: mais de 20% pior. */
export function faixaDe(valor: number | null, referencia: number | null, melhor: Melhor, manual?: { bom: number; critico: number } | null): Faixa | null {
  if (valor == null || melhor === 'NEUTRO') return null
  if (manual) {
    if (melhor === 'MAIOR') return valor >= manual.bom ? 'BOM' : valor > manual.critico ? 'ATENCAO' : 'CRITICO'
    return valor <= manual.bom ? 'BOM' : valor < manual.critico ? 'ATENCAO' : 'CRITICO'
  }
  // Sem histórico (padrão zero ou ausente) não há referência para classificar.
  if (referencia == null || referencia === 0) return null
  if (melhor === 'MAIOR') return valor >= referencia ? 'BOM' : valor >= referencia * 0.8 ? 'ATENCAO' : 'CRITICO'
  return valor <= referencia ? 'BOM' : valor <= referencia * 1.2 ? 'ATENCAO' : 'CRITICO'
}

export interface Leitura {
  chave: string; nome: string; unidade: Unidade; melhor: Melhor; versao: number
  periodo: Periodo; valor: number | null; amostra?: number; detalhe?: unknown
  anterior: { periodo: Periodo; valor: number | null } | null
  variacao: number | null // % sobre o mesmo intervalo anterior
  projecao: number | null // fechamento do período em andamento (métricas somáveis)
  padrao: number | null // padrão da loja ajustado à duração do período
  faixa: Faixa | null
}

/** Leitura completa de uma métrica: valor, comparação pelo mesmo intervalo, projeção e faixa. */
/** Leads recebidos por dia no período (mesmo filtro de `leads_novos`), um número por dia, do primeiro ao último. */
export async function leadsPorDia(e: Escopo, p: Periodo): Promise<number[]> {
  const { ini, fim } = instantes(p)
  const rs = await q<{ dia: string; n: bigint }>(Prisma.sql`SELECT to_char((l."criadoEm" - interval '3 hours'), 'YYYY-MM-DD') dia, count(*) n FROM pro_labore_leads l WHERE l."usuarioId" = ${e.usuarioId} AND l."criadoEm" >= ${ini} AND l."criadoEm" < ${fim}${vend(e)}${sus(e, Prisma.sql`l.id`, 'pro_labore_leads')} GROUP BY 1`)
  const porDia = new Map(rs.map(r => [r.dia, num(r.n)]))
  return Array.from({ length: diasDe(p) }, (_, i) => porDia.get(maisDias(p.inicio, i)) ?? 0)
}

export async function ler(chave: string, e: Escopo, p: Periodo, agora = new Date(), opcoes: { faixas?: boolean } = {}): Promise<Leitura> {
  const lista = await fichas(e.usuarioId)
  const ficha = lista.find(x => x.chave === chave)
  if (!ficha) throw new Error('Métrica não encontrada')
  const atual = await calcular(chave, e, p, agora)
  const ant = ficha.retrato || chave === 'previsao_fechamento' ? null : periodoAnterior(p)
  const anterior = ant ? { periodo: ant, valor: (await calcular(chave, e, ant, agora)).valor } : null
  const variacao = anterior && anterior.valor && atual.valor != null ? r2(((atual.valor - anterior.valor) / Math.abs(anterior.valor)) * 100) : null
  // Período em andamento: projeta o fechamento pelo ritmo (só métricas somáveis).
  const hoje = hojeBrt(agora)
  let projecao: number | null = null
  let fechamento = p
  if (ficha.aditiva && atual.valor != null && p.inicio <= hoje && p.fim >= hoje) {
    const i = dataDia(p.inicio)
    fechamento = i.getUTCDate() === 1 ? { inicio: p.inicio, fim: iso(new Date(Date.UTC(i.getUTCFullYear(), i.getUTCMonth(), ultimoDiaDoMes(i.getUTCFullYear(), i.getUTCMonth())))) } : p
    const passados = diasDe({ inicio: p.inicio, fim: hoje })
    projecao = r2((atual.valor / passados) * diasDe(fechamento))
  }
  let padrao: number | null = null
  if (opcoes.faixas !== false && ficha.melhor !== 'NEUTRO' && !ficha.faixas) {
    if (chave === 'previsao_fechamento') {
      // A previsão é do mês inteiro: comparada ao padrão de faturamento da loja no mesmo número de dias.
      const m = mesCorrente(agora), i = dataDia(m.inicio)
      const base = await padraoDaLoja('faturamento', e, agora)
      padrao = base == null ? null : r2((base / 7) * ultimoDiaDoMes(i.getUTCFullYear(), i.getUTCMonth()))
    } else {
      const base = await padraoDaLoja(chave, e, agora)
      padrao = base == null ? null : ficha.aditiva ? r2((base / 7) * diasDe(fechamento)) : base
    }
  }
  const comparado = projecao ?? atual.valor
  return {
    chave, nome: ficha.nome, unidade: ficha.unidade, melhor: ficha.melhor, versao: ficha.versao,
    periodo: p, valor: atual.valor, amostra: atual.amostra, detalhe: atual.detalhe,
    anterior, variacao, projecao, padrao, faixa: faixaDe(comparado, padrao, ficha.melhor, ficha.faixas),
  }
}

/** Quem vê: a ficha diz os perfis; vendedor e SDR veem só a própria produção (o escopo já recorta). */
export const podeVer = (ficha: Pick<Ficha, 'quemVe'>, papel: Papel) => ficha.quemVe.includes(papel)

/** Chave diária da previsão de fechamento gravada pela rotina do dia (base do erro_previsao). */
export const PREVISAO_DIA = 'previsao_fechamento#dia'

/** Cron diário: guarda o retrato das métricas de "agora" (leads parados, atividades atrasadas) para o padrão. */
export async function guardarRetratos(agora = new Date()) {
  const contas = await prisma.proLaboreUsuario.findMany({ select: { id: true } })
  const dia = dataDia(hojeBrt(agora))
  let n = 0
  for (const c of contas) {
    for (const chave of ['leads_parados', 'atividades_atrasadas', 'clientes_esperando', 'leads_sem_primeira_resposta', 'fichas_aguardando_banco']) {
      const v = await calcular(chave, { usuarioId: c.id, papel: 'DONO' }, { inicio: hojeBrt(agora), fim: hojeBrt(agora) }, agora).catch(() => null)
      if (!v) continue
      await prisma.metricaPadrao.upsert({
        where: { usuarioId_chave_escopo_dia: { usuarioId: c.id, chave: `${chave}#retrato`, escopo: 'LOJA', dia } },
        create: { usuarioId: c.id, chave: `${chave}#retrato`, escopo: 'LOJA', dia, valor: v.valor }, update: { valor: v.valor },
      })
      n++
    }
    // 11 Dados: a previsão do mês gravada todo dia, para medir depois o erro dela (erro_previsao). Só acrescenta.
    const pv = await calcular('previsao_fechamento', { usuarioId: c.id, papel: 'DONO' }, { inicio: hojeBrt(agora), fim: hojeBrt(agora) }, agora).catch(() => null)
    if (pv && pv.valor != null) {
      await prisma.metricaPadrao.upsert({
        where: { usuarioId_chave_escopo_dia: { usuarioId: c.id, chave: PREVISAO_DIA, escopo: 'LOJA', dia } },
        create: { usuarioId: c.id, chave: PREVISAO_DIA, escopo: 'LOJA', dia, valor: pv.valor }, update: { valor: pv.valor },
      })
      n++
    }
  }
  return { retratosMetricas: n }
}
