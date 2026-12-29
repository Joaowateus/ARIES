/**
 * Estrutura do cérebro em 3 níveis e 12 departamentos universais (28/12/2026, aprovada pelo João; proposta em
 * docs/09-decisions/proposta-12-departamentos.md).
 *
 * Nível 1 · Segundo Cérebro (conhecimento e validação; a USE e a Receita Previsível ficam inteiras aqui).
 * Nível 2 · Ultron (orquestração). Nível 3 · os 12 departamentos (execução), na ordem do João.
 *
 * Cadastro novo que APONTA para o que já existe: nenhuma chave de carta muda (trocar arquivaria a carta e quebraria o
 * norte de consensos, questionamentos e metas). Seis departamentos herdam uma carta de antes; seis têm carta nova
 * (rascunho para o OK do João). O CRM é ramificação forte do 05 Comercial, com agente e indicador próprios.
 *
 * O estado de cada departamento é calculado aqui, nunca fixo: ATIVO = indicador principal medido na janela dele (30 dias; 90 no 06)
 * e pelo menos uma entidade com dado real; EM_CONSTRUCAO = alguma entidade com dado real (ou o indicador medido), mas
 * não as duas; SOMBRA = nada real ainda, só a carta e o conhecimento.
 */
import { prisma } from './prisma'
import { calcular, enviosAposOptOut, FICHAS_PADRAO, hojeBrt, PREVISAO_DIA, ritmoDasPessoas, travaRls, type Periodo } from './metricas'
// Chave diária do teste de divergência entre telas (lib/conferenciaNumeros.ts).
export const CHAVE_TESTE_DIARIO = 'conferencia_numeros#divergencias'
import { avaliarSaudeSessao } from './whatsappSaudeRegras'
// Ocorrência ainda em aberto (sem resolução): o 09 cobra a verificação da correção.
export const OCORRENCIA_ABERTA = ['ABERTA', 'EM_PRAZO', 'EM_VERIFICACAO', 'REINCIDENTE', 'ESCALONADA']
import { ErroCerebro, destinoAnotacao } from './cerebroMemoria'
import { cartas } from './cerebroCartas'
import { atuaisDoMes, mesDe } from './cerebroMetas'
import { AGENTE_DECISOES } from './cerebroNucleo01'
import { MOTORES } from './cerebroMetodologia'

const DIA = 86_400_000

export const NIVEIS = [
  { numero: 1, chave: 'cerebro', nome: 'Segundo Cérebro', carta: 'carta-dep-cerebro',
    papel: 'Conhecimento e validação: guarda, valida (OK do João ou consenso Ultron + Claude), aprende com o resultado real, ensina os agentes e busca o que falta. A metodologia USE e a Receita Previsível ficam inteiras aqui.' },
  { numero: 2, chave: 'ultron', nome: 'Ultron', carta: 'carta-agente-ultron',
    papel: 'Orquestração: monta a fila do dia, distribui o trabalho entre os departamentos e explica ao João. Não é departamento nem tem meta própria.' },
  { numero: 3, chave: 'departamentos', nome: 'Departamentos', carta: null,
    papel: 'Execução: cada um aplica a sua parte da USE, com dono, indicador e entidades reais. Muda conhecimento só propondo ao cérebro.' },
] as const

type Contar = (usuarioId: string, agora: Date) => Promise<number>
export interface EntidadeDef { nome: string; contar: Contar | null } // contar null = em construção (não existe no sistema)
export type IndicadorDef =
  | { tipo: 'METRICA'; rotulo: string; metrica: string; dias?: number } // dias: janela do indicador (padrão 30)
  | { tipo: 'BIG_META'; rotulo: string }
  | { tipo: 'CONTAGEM'; rotulo: string; contar: Contar }
  | { tipo: 'NAO_MEDIDO'; rotulo: string }
export interface RamificacaoDef { chave: string; nome: string; carta: string; agente: string; indicador: IndicadorDef; entidades: EntidadeDef[]; regra: string }
export interface DepartamentoDef {
  numero: string; chave: string; nome: string; carta: string; herdada: boolean
  motores: string[]; receitaPrevisivel: boolean; dono: string
  indicador: IndicadorDef; fronteira: string; entidades: EntidadeDef[]; ramificacoes: RamificacaoDef[]
}

const desde = (agora: Date, dias = 30) => new Date(agora.getTime() - dias * DIA)
const c = {
  bigAtiva: (u: string, a: Date) => prisma.cerebroMeta.count({ where: { usuarioId: u, mes: mesDe(a), tipo: 'BIG', estado: 'ATIVA' } }),
  microAtivas: (u: string, a: Date) => prisma.cerebroMeta.count({ where: { usuarioId: u, mes: mesDe(a), tipo: 'MICRO', estado: 'ATIVA' } }),
  decisoes: (u: string) => prisma.cerebroPacote.count({ where: { usuarioId: u, agenteChave: AGENTE_DECISOES } }),
  concorrentes: (u: string) => prisma.smConcorrente.count({ where: { usuarioId: u } }),
  experimentos: (u: string) => prisma.cerebroExperimento.count({ where: { usuarioId: u } }),
  experimentosRodando: (u: string) => prisma.cerebroExperimento.count({ where: { usuarioId: u, estado: 'RODANDO' } }),
  aguardandoMedicao: (u: string) => prisma.cerebroConsenso.count({ where: { usuarioId: u, estado: 'APLICADO', efeitoMedidoEm: null, metricaEfeito: { not: null } } }),
  semMetrica: (u: string) => prisma.cerebroConsenso.count({ where: { usuarioId: u, estado: 'APLICADO', efeitoMedidoEm: null, metricaEfeito: null } }),
  efeitosMedidos: (u: string) => prisma.cerebroConsenso.count({ where: { usuarioId: u, efeitoMedidoEm: { not: null } } }),
  pacotesEmTeste: (u: string) => prisma.cerebroPacote.count({ where: { usuarioId: u, estado: 'EM_TESTE' } }),
  pesquisas: (u: string) => prisma.cerebroAfirmacao.count({ where: { usuarioId: u, origemTabela: 'cerebro_pesquisa' } }),
  motosAVenda: (u: string) => prisma.smMotoEstoque.count({ where: { usuarioId: u, situacao: { in: ['DISPONIVEL', 'RESERVADA'] } } }),
  motosParadas: (u: string, a: Date) => prisma.smMotoEstoque.count({ where: { usuarioId: u, situacao: { in: ['DISPONIVEL', 'RESERVADA'] }, entradaEm: { lt: desde(a, 60) } } }),
  motosSemFoto: (u: string) => prisma.smMotoEstoque.count({ where: { usuarioId: u, situacao: { in: ['DISPONIVEL', 'RESERVADA'] }, fotos: { isEmpty: true } } }),
  propostasVencidas: (u: string, a: Date) => prisma.leadProposta.count({ where: { usuarioId: u, resultado: null, validade: { lt: a } } }),
  propostasSemValidade: (u: string) => prisma.leadProposta.count({ where: { usuarioId: u, resultado: null, validade: null } }),
  propostas: (u: string) => prisma.leadProposta.count({ where: { usuarioId: u } }),
  campanhas: (u: string) => prisma.disparoCampanha.count({ where: { usuarioId: u } }),
  leadsComOrigem: (u: string) => prisma.lead.count({ where: { usuarioId: u, origem: { not: null } } }),
  pautas: (u: string) => prisma.smPauta.count({ where: { usuarioId: u } }),
  perdasSemMotivo30: (u: string, a: Date) => prisma.lead.count({ where: { usuarioId: u, perdidoEm: { gte: desde(a) }, AND: [{ OR: [{ motivoPerda: null }, { motivoPerda: '' }, { motivoPerda: 'SEM_MOTIVO' }] }, { OR: [{ motivoPerdaLegado: null }, { motivoPerdaLegado: '' }, { motivoPerdaLegado: 'SEM_MOTIVO' }] }] } }),
  leadsSemOrigem30: (u: string, a: Date) => prisma.lead.count({ where: { usuarioId: u, criadoEm: { gte: desde(a) }, OR: [{ origemTipo: null }, { origemTipo: 'DESCONHECIDA' }] } }),
  leadsIncompletos30: (u: string, a: Date) => prisma.lead.count({ where: { usuarioId: u, criadoEm: { gte: desde(a) }, origemConfiabilidade: 'INCOMPLETO', origemTipo: { notIn: ['DESCONHECIDA'] }, NOT: { origemTipo: null } } }),
  trafego: (u: string) => prisma.trafegoConta.count({ where: { usuarioId: u } }),
  funilAberto: (u: string) => prisma.lead.count({ where: { usuarioId: u, estagio: { notIn: ['FECHADO', 'PERDIDO'] } } }),
  visitas: (u: string) => prisma.leadVisita.count({ where: { usuarioId: u } }),
  fichasCredito: (u: string) => prisma.assistenteFichaCredito.count({ where: { usuarioId: u } }),
  robo: (u: string) => prisma.agenteWhatsapp.count({ where: { usuarioId: u } }),
  leads: (u: string) => prisma.lead.count({ where: { usuarioId: u } }),
  clientes: (u: string) => prisma.cliente.count({ where: { usuarioId: u } }),
  follows: (u: string) => prisma.leadFollow.count({ where: { usuarioId: u } }),
  vendas: (u: string) => prisma.venda.count({ where: { usuarioId: u } }),
  indicacoes: (u: string) => prisma.lead.count({ where: { usuarioId: u, OR: [{ origemLista: 'INDICACAO' }, { origem: { contains: 'indica', mode: 'insensitive' } }] } }),
  clientesRecompra: async (u: string) => Number((await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) n FROM (SELECT l."clienteId" FROM pro_labore_leads l JOIN pro_labore_vendas v ON v.id = l."vendaId" WHERE l."usuarioId" = ${u} AND l."clienteId" IS NOT NULL AND v.situacao = 'CONFIRMADA' GROUP BY 1 HAVING count(*) > 1) x`)[0].n),
  posVendaAtrasado: (u: string, a: Date) => prisma.leadFollow.count({ where: { usuarioId: u, tipo: 'JORNADA', status: 'PENDENTE', agendadoPara: { lt: a }, contexto: { path: ['atividade'], string_starts_with: 'POS_' } } }),
  ocorrencias: (u: string) => prisma.ocorrencia.count({ where: { usuarioId: u } }),
  resgate: (u: string) => prisma.cerebroAgente.count({ where: { usuarioId: u, nucleo: '04' } }),
  entregasAtrasadas: (u: string, a: Date) => prisma.leadFollow.count({ where: { usuarioId: u, tipo: 'JORNADA', status: 'PENDENTE', agendadoPara: { lt: a }, contexto: { path: ['atividade'], equals: 'POS_ENTREGA' } } }),
  documentacaoAtrasada: (u: string, a: Date) => prisma.leadFollow.count({ where: { usuarioId: u, tipo: 'JORNADA', status: 'PENDENTE', agendadoPara: { lt: a }, contexto: { path: ['atividade'], equals: 'POS_DOCUMENTACAO' } } }),
  registroIncompleto90: (u: string, a: Date) => prisma.venda.count({ where: { usuarioId: u, situacao: 'CONFIRMADA', data: { gte: desde(a, 90) }, OR: [{ placa: null }, { placa: '' }, { modelo: null }, { modelo: '' }, { cidade: null }, { cidade: '' }] } }),
  aguardandoConfirmacao: (u: string) => prisma.venda.count({ where: { usuarioId: u, situacao: 'AGUARDANDO_CONFIRMACAO' } }),
  lancamentos: (u: string) => prisma.lancamentoFinanceiro.count({ where: { usuarioId: u } }),
  comissoesAPagar: (u: string) => prisma.venda.count({ where: { usuarioId: u, situacao: 'CONFIRMADA', valorComissao: { gt: 0 }, pagamentoComissaoId: null } }),
  divergenciasFinanceiro: async (u: string, a: Date) => Number((await calcular('divergencias_vendas_financeiro', { usuarioId: u, papel: 'DONO' }, periodoDe(a), a)).valor ?? 0),
  comissoes: (u: string) => prisma.pagamentoComissao.count({ where: { usuarioId: u } }),
  vendedores: (u: string) => prisma.vendedor.count({ where: { usuarioId: u, ativo: true } }),
  metasPessoa: (u: string) => prisma.homeConfigPessoa.count({ where: { usuarioId: u } }),
  copiloto: (u: string) => prisma.copilotoPerfil.count({ where: { usuarioId: u, ativo: true } }),
  semMeta: async (u: string, a: Date) => (await ritmoDasPessoas({ usuarioId: u, papel: 'DONO' }, a)).pessoas.filter(x => x.meta == null).length,
  ocorrenciasAbertas: (u: string) => prisma.ocorrencia.count({ where: { usuarioId: u, status: { in: OCORRENCIA_ABERTA } } }),
  fila: (u: string) => prisma.filaPensamento.count({ where: { usuarioId: u } }),
  filaAtrasada: (u: string, a: Date) => prisma.filaPensamento.count({ where: { usuarioId: u, situacao: { in: ['ABERTA', 'EM_ANDAMENTO'] }, prazoEm: { lt: a } } }),
  sessoesComAlerta: async (u: string, a: Date) => (await prisma.assistenteComercial.findMany({ where: { vendedor: { usuarioId: u } }, select: { status: true, conectadoEm: true, ultimoEventoEm: true } })).filter(x => avaliarSaudeSessao(x, a).alerta).length,
  detectores: (u: string) => prisma.detector.count({ where: { usuarioId: u, ativo: true } }),
  versoesMetrica: (u: string) => prisma.metricaVersao.count({ where: { usuarioId: u } }),
  divergencias: (u: string) => prisma.centralDivergencia.count({ where: { usuarioId: u } }),
  testesDivergencia: (u: string, a: Date) => prisma.metricaPadrao.count({ where: { usuarioId: u, chave: CHAVE_TESTE_DIARIO, escopo: 'LOJA', dia: { gte: new Date(`${hojeBrt(new Date(a.getTime() - 29 * DIA))}T00:00:00.000Z`) } } }),
  previsoesMes: (u: string, a: Date) => prisma.metricaPadrao.count({ where: { usuarioId: u, chave: PREVISAO_DIA, escopo: 'LOJA', dia: { gte: new Date(`${hojeBrt(a).slice(0, 7)}-01T00:00:00.000Z`) } } }),
  optOut: (u: string) => prisma.contatoAutorizacao.count({ where: { usuarioId: u, situacao: { in: ['REVOGADO', 'BLOQUEADO'] } } }),
  consensos: (u: string) => prisma.cerebroConsenso.count({ where: { usuarioId: u } }),
  revertidos: (u: string) => prisma.cerebroConsenso.count({ where: { usuarioId: u, estado: 'REVERTIDO' } }),
  semRls: async () => (await travaRls()).semTrava,
  enviosAposOptOut: (u: string, a: Date) => enviosAposOptOut(u, new Date(`${hojeBrt(new Date(a.getTime() - 29 * DIA))}T03:00:00.000Z`), new Date(`${hojeBrt(new Date(a.getTime() + DIA))}T03:00:00.000Z`)),
}
const e = (nome: string, contar: Contar | null = null): EntidadeDef => ({ nome, contar })

/** Os 12, na ordem do João. A chave da carta é a que já existe (herdada) ou a nova (lib/cerebroCartas.ts). */
export const DEPARTAMENTOS_12: DepartamentoDef[] = [
  { numero: '01', chave: 'estrategia', nome: 'Estratégia e Inteligência Empresarial', carta: 'carta-dep-estrategia', herdada: false,
    motores: ['m01-inteligencia', 'm02-estrategia'], receitaPrevisivel: false, dono: 'João',
    indicador: { tipo: 'BIG_META', rotulo: 'Big Meta do mês atingida (%)' },
    fronteira: 'Decide para onde ir (cliente ideal, posicionamento, Big Meta, prioridades). Número vem do 11.',
    entidades: [e('Big Meta ativa', c.bigAtiva), e('Micrometas ativas', c.microAtivas), e('Diário de decisões', c.decisoes), e('Concorrentes acompanhados', c.concorrentes), e('Cliente ideal'), e('Posicionamento')],
    ramificacoes: [] },
  { numero: '02', chave: 'pd', nome: 'Pesquisa e Desenvolvimento', carta: 'carta-dep-pd', herdada: false,
    motores: [], receitaPrevisivel: false, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Experimentos com resultado (30 dias)', metrica: 'experimentos_com_resultado' },
    fronteira: 'Roda o experimento na loja e devolve o resultado medido. A pesquisa do que o cérebro não sabe é do Nível 1.',
    entidades: [e('Experimentos', c.experimentos), e('Experimentos rodando', c.experimentosRodando), e('Efeitos medidos aos 30 dias', c.efeitosMedidos), e('Melhorias esperando medição', c.aguardandoMedicao), e('Melhorias sem métrica de efeito', c.semMetrica), e('Pacotes em teste', c.pacotesEmTeste), e('Pesquisas', c.pesquisas)],
    ramificacoes: [] },
  { numero: '03', chave: 'ofertas', nome: 'Produtos, Serviços e Ofertas', carta: 'carta-dep-oferta', herdada: true,
    motores: ['m04-ofertas'], receitaPrevisivel: false, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Aceite das propostas (30 dias)', metrica: 'aceite_propostas' },
    fronteira: 'Monta a oferta (preço, condição, validade) dentro do limite que o 08 define.',
    entidades: [e('Motos à venda', c.motosAVenda), e('Motos paradas (60+ dias)', c.motosParadas), e('Motos à venda sem foto', c.motosSemFoto), e('Propostas', c.propostas), e('Propostas vencidas sem resposta', c.propostasVencidas), e('Propostas abertas sem validade', c.propostasSemValidade), e('Troca na usada')],
    ramificacoes: [] },
  { numero: '04', chave: 'marketing', nome: 'Marketing e Aquisição', carta: 'carta-dep-demanda', herdada: true,
    motores: ['m05-aquisicao'], receitaPrevisivel: true, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Custo por lead qualificado (30 dias)', metrica: 'custo_por_lead_qualificado' },
    fronteira: 'Dono do lead até ele entrar no CRM com a origem registrada.',
    entidades: [e('Campanhas de disparo', c.campanhas), e('Leads com origem', c.leadsComOrigem), e('Leads sem origem (30 dias)', c.leadsSemOrigem30), e('Leads com origem incompleta (30 dias)', c.leadsIncompletos30), e('Pautas do Social Media', c.pautas), e('Conta de tráfego', c.trafego)],
    ramificacoes: [] },
  { numero: '05', chave: 'comercial', nome: 'Comercial e Vendas', carta: 'carta-dep-comercial', herdada: true,
    motores: ['m06-comercial'], receitaPrevisivel: true, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Conversão lead → venda', metrica: 'conversao_lead_venda' },
    fronteira: 'Dono do lead do CRM até a venda fechada: atendimento, robô na pré-venda, crédito e simulação, reativação.',
    entidades: [e('Leads no funil', c.funilAberto), e('Propostas', c.propostas), e('Visitas', c.visitas), e('Fichas de crédito', c.fichasCredito), e('Robô do WhatsApp', c.robo), e('Perdas sem motivo (30 dias)', c.perdasSemMotivo30)],
    ramificacoes: [{ chave: 'crm', nome: 'CRM', carta: 'carta-dep-crm', agente: 'carta-agente-detectores',
      indicador: { tipo: 'METRICA', rotulo: 'Leads parados', metrica: 'leads_parados' },
      entidades: [e('Leads', c.leads), e('Clientes', c.clientes), e('Follows', c.follows)],
      regra: 'Ramificação forte do Comercial: agente e indicador próprios; questiona só dentro do Comercial (CRM ↔ Comercial).' }] },
  { numero: '06', chave: 'experiencia', nome: 'Experiência, Atendimento e Retenção', carta: 'carta-dep-experiencia', herdada: false,
    motores: ['m08-retencao'], receitaPrevisivel: false, dono: 'João',
    // Retenção anda devagar: a janela do indicador é de 90 dias (a mesma da leitura do 06, lib/cerebroRetencao.ts).
    indicador: { tipo: 'METRICA', rotulo: 'Vendas por indicação e recompra (90 dias)', metrica: 'vendas_indicacao_recompra', dias: 90 },
    fronteira: 'Dono do cliente depois da venda: entrega, pós-venda, indicação e recompra.',
    entidades: [e('Vendas no pós-venda', c.vendas), e('Leads por indicação', c.indicacoes), e('Clientes com recompra', c.clientesRecompra), e('Pós-venda atrasado', c.posVendaAtrasado), e('Satisfação'), e('Reclamações')],
    ramificacoes: [] },
  { numero: '07', chave: 'operacoes', nome: 'Operações e Processos', carta: 'carta-dep-operacao', herdada: true,
    motores: ['m07-entrega'], receitaPrevisivel: false, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Entregas no prazo sem pendência (90 dias)', metrica: 'entregas_no_prazo_sem_pendencia', dias: 90 },
    fronteira: 'Dono do processo (o que e em que ordem). O sistema que executa é do 10.',
    // Ocorrências (disciplina e feedback da equipe) foram para o 09 Pessoas em 28/12: agem sobre a pessoa, não sobre o processo.
    entidades: [e('Entregas atrasadas', c.entregasAtrasadas), e('Documentação atrasada', c.documentacaoAtrasada), e('Vendas com registro incompleto (90 dias)', c.registroIncompleto90), e('Vendas aguardando confirmação', c.aguardandoConfirmacao), e('Agentes do resgate (núcleo 04)', c.resgate), e('Rotinas')],
    ramificacoes: [] },
  { numero: '08', chave: 'financeiro', nome: 'Financeiro e Controladoria', carta: 'carta-dep-dinheiro', herdada: true,
    motores: ['m03-economia'], receitaPrevisivel: false, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Custo por venda', metrica: 'custo_por_venda' },
    fronteira: 'Define o limite (margem, custo máximo por cliente), o cálculo e o pagamento de comissão, os bancos e a receita de financiamento.',
    // Margem por venda (motor 03) não tem fonte: a moto do estoque não guarda o custo de compra (dinheiroMinimoRegras).
    entidades: [e('Lançamentos financeiros', c.lancamentos), e('Comissões pagas', c.comissoes), e('Vendas', c.vendas), e('Comissões a pagar', c.comissoesAPagar), e('Divergências Vendas × Financeiro', c.divergenciasFinanceiro), e('Custo da moto (margem)')],
    ramificacoes: [] },
  { numero: '09', chave: 'pessoas', nome: 'Pessoas e Desenvolvimento Organizacional', carta: 'carta-dep-equipe', herdada: true,
    motores: ['m09-gestao'], receitaPrevisivel: false, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Vendedores no ritmo da meta (mês atual)', metrica: 'vendedores_no_ritmo_da_meta' },
    fronteira: 'Age sobre as pessoas (plano, treino, ausência, política de comissão). Quem mede é o 11.',
    entidades: [e('Vendedores ativos', c.vendedores), e('Metas por pessoa', c.metasPessoa), e('Copiloto ativo', c.copiloto), e('Vendedores sem meta', c.semMeta), e('Ocorrências', c.ocorrencias), e('Ocorrências abertas', c.ocorrenciasAbertas), e('Treinamentos')],
    ramificacoes: [] },
  { numero: '10', chave: 'tecnologia', nome: 'Tecnologia, Sistemas e Automação', carta: 'carta-dep-tecnologia', herdada: false,
    motores: [], receitaPrevisivel: false, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Falhas de automação (7 dias)', metrica: 'falhas_automacao', dias: 7 },
    fronteira: 'Dono do sistema que executa o processo (robô, disparo, fila, integrações). O processo é do 07.',
    entidades: [e('Fila do pensamento', c.fila), e('Pedidos da fila atrasados', c.filaAtrasada), e('Robô do WhatsApp', c.robo), e('Sessões do WhatsApp com alerta', c.sessoesComAlerta), e('Disparo (envio)', c.campanhas), e('Integração com bancos')],
    ramificacoes: [] },
  { numero: '11', chave: 'dados', nome: 'Dados, Inteligência e Performance', carta: 'carta-dep-dados', herdada: false,
    motores: ['m09-gestao', 'm01-inteligencia'], receitaPrevisivel: false, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Divergências vendas × financeiro', metrica: 'divergencias_vendas_financeiro' },
    fronteira: 'A única fonte de número: dicionário, funil, previsão e detectores. Mede; quem decide é o 01 e quem age é cada departamento.',
    entidades: [e('Detectores ativos', c.detectores), e('Versões de métrica', c.versoesMetrica), e('Divergências registradas', c.divergencias), e('Testes diários de divergência (30 dias)', c.testesDivergencia), e('Previsões gravadas no mês', c.previsoesMes)],
    ramificacoes: [] },
  { numero: '12', chave: 'governanca', nome: 'Qualidade, Riscos e Governança', carta: 'carta-dep-governanca', herdada: false,
    motores: [], receitaPrevisivel: false, dono: 'João',
    indicador: { tipo: 'METRICA', rotulo: 'Travas violadas (RLS, opt-out, faixa de autonomia; 30 dias)', metrica: 'travas_violadas' },
    fronteira: 'Governa o risco (pode fazer? é seguro? é legal?). Se o conhecimento é verdade, quem diz é o Nível 1.',
    entidades: [e('Contatos com opt-out', c.optOut), e('Consensos na faixa de autonomia', c.consensos), e('Consensos revertidos', c.revertidos), e('Tabelas sem RLS (plataforma)', c.semRls), e('Envios depois do opt-out (30 dias)', c.enviosAposOptOut)],
    ramificacoes: [] },
]

/** Quem aplica cada motor da USE e quem é dono do indicador dele (um só dono por motor). */
export const APLICACAO_USE: Record<string, { aplicadoPor: string[]; donoIndicador: string }> = {
  'm01-inteligencia': { aplicadoPor: ['01', '11'], donoIndicador: '01' },
  'm02-estrategia': { aplicadoPor: ['01'], donoIndicador: '01' },
  'm03-economia': { aplicadoPor: ['08'], donoIndicador: '08' },
  'm04-ofertas': { aplicadoPor: ['03'], donoIndicador: '03' },
  'm05-aquisicao': { aplicadoPor: ['04'], donoIndicador: '04' },
  'm06-comercial': { aplicadoPor: ['05'], donoIndicador: '05' },
  'm07-entrega': { aplicadoPor: ['07'], donoIndicador: '07' },
  'm08-retencao': { aplicadoPor: ['06'], donoIndicador: '06' },
  'm09-gestao': { aplicadoPor: ['11', '09'], donoIndicador: '11' },
}

// ---------- Ficha → departamento ----------
export type Destino = string // '01'..'12' | 'N1' (Segundo Cérebro) | 'N2' (Ultron)
const CARTA_DEP: Record<string, Destino> = Object.fromEntries([
  ...DEPARTAMENTOS_12.map(d => [d.carta, d.numero]),
  ...DEPARTAMENTOS_12.flatMap(d => d.ramificacoes.map(r => [r.carta, d.numero])),
  ['carta-dep-cerebro', 'N1'],
])
// Agentes cuja carta tem o Cérebro como norte, mas cujo trabalho é de um departamento (só para contar as fichas;
// o texto da carta não muda).
const AGENTE_DEP: Record<string, Destino> = {
  'carta-agente-ultron': 'N2', 'carta-agente-claude': 'N1',
  'carta-agente-leitura-executiva': '01', 'carta-agente-diario-decisoes': '01',
  'carta-agente-diagnostico-departamentos': '11', 'carta-agente-motor-recomendacoes': '11',
  'carta-agente-social-media-ia': '04', 'carta-agente-resgate-reativacao': '05',
}
const NUCLEO_DEP: Record<string, Destino> = { '01': '01', '02': '04', '03': '05', '04': '07', '05': '11' }
const AREA_DEP: Record<string, Destino> = { JORNADA: '05', METRICAS: '11', ATENDIMENTO: '05', CREDITO: '05', METAS: '01', DECISOES: '01', SOCIAL: '04' }
// Fontes com dono fixo: a base do Assistente é do Comercial; doutrina e aprendizados da Central são do Ultron.
const TABELA_DEP: Record<string, Destino> = { pro_labore_assistente_conhecimento: '05', pro_labore_ultron_doutrina_versoes: 'N2', pro_labore_ultron_aprendizados_agentes: 'N2' }
const TABELAS_DO_CEREBRO = new Set(['cerebro_cartas', 'cerebro_metodologia_use', 'cerebro_conhecimento_externo', 'cerebro_operacao', 'cerebro_ensinamentos', 'cerebro_licoes', 'cerebro_pesquisa', 'pro_labore_notas'])
const depDoMotor = (m: string): Destino | null => APLICACAO_USE[m]?.donoIndicador ?? null

/** Para qual departamento (ou nível) a ficha conta. null = sem departamento (o critério de pronto é zero). */
export function destinoDaFicha(origemTabela: string, origemId: string, nucleo: string | null): Destino | null {
  const anotacao = destinoAnotacao(origemTabela, origemId)
  if (anotacao) return anotacao
  if (origemTabela === 'cerebro_cartas') {
    if (CARTA_DEP[origemId]) return CARTA_DEP[origemId]
    if (AGENTE_DEP[origemId]) return AGENTE_DEP[origemId]
    const ramo = /^carta-ramo-(m\d\d-[a-z]+)/.exec(origemId)
    if (ramo) return depDoMotor(ramo[1])
    const acima = cartas().find(x => x.chave === origemId)?.acima
    if (acima && CARTA_DEP[acima]) return CARTA_DEP[acima]
  }
  if (origemTabela === 'cerebro_metodologia_use') {
    const m = /^(?:ramo|bp)-(m\d\d-[a-z]+)/.exec(origemId)
    if (m) return depDoMotor(m[1])
    return 'N1' // a fundação da USE (identidade, princípios, ciclo) é do cérebro inteiro
  }
  if (origemTabela === 'cerebro_operacao') {
    const area = AREA_DEP[origemId.split('-')[0].toUpperCase()]
    if (area) return area
  }
  if (TABELA_DEP[origemTabela]) return TABELA_DEP[origemTabela]
  if (nucleo && NUCLEO_DEP[nucleo]) return NUCLEO_DEP[nucleo]
  return TABELAS_DO_CEREBRO.has(origemTabela) ? 'N1' : null
}

// ---------- Estado e leitura ----------
export type Estado = 'ATIVO' | 'EM_CONSTRUCAO' | 'SOMBRA'
/** Regra do estado (pura). */
export function estadoDe(indicadorMedido: boolean, entidadesComDado: number): { estado: Estado; motivo: string } {
  if (indicadorMedido && entidadesComDado > 0) return { estado: 'ATIVO', motivo: 'Indicador medido na janela dele (de 7 a 90 dias, conforme o departamento) e entidades com dado real.' }
  if (indicadorMedido) return { estado: 'EM_CONSTRUCAO', motivo: 'Indicador medido, mas nenhuma entidade com dado real ainda.' }
  if (entidadesComDado > 0) return { estado: 'EM_CONSTRUCAO', motivo: 'Entidades com dado real, mas o indicador principal ainda não é medido.' }
  return { estado: 'SOMBRA', motivo: 'Só a carta e o conhecimento; nada real no sistema ainda.' }
}

const periodoDe = (agora: Date, dias = 30): Periodo => ({ inicio: hojeBrt(new Date(agora.getTime() - (dias - 1) * DIA)), fim: hojeBrt(agora) })

async function medirIndicador(ind: IndicadorDef, usuarioId: string, agora: Date, comReais: boolean) {
  const base = { rotulo: ind.rotulo, metrica: ind.tipo === 'METRICA' ? ind.metrica : null }
  if (ind.tipo === 'NAO_MEDIDO') return { ...base, valor: null, unidade: null, medido: false, emReais: false }
  if (ind.tipo === 'CONTAGEM') return { ...base, valor: await ind.contar(usuarioId, agora), unidade: 'QTD', medido: true, emReais: false }
  if (ind.tipo === 'BIG_META') {
    const big = await prisma.cerebroMeta.findFirst({ where: { usuarioId, mes: mesDe(agora), tipo: 'BIG', estado: 'ATIVA' }, select: { alvo: true } })
    if (!big || big.alvo <= 0) return { ...base, valor: null, unidade: 'PCT', medido: false, emReais: false, detalhe: 'Sem Big Meta ativa no mês.' }
    const vendas = (await atuaisDoMes(usuarioId, agora)).VENDA ?? 0
    return { ...base, valor: Math.round((vendas / big.alvo) * 1000) / 10, unidade: 'PCT', medido: true, emReais: false, detalhe: `${vendas} de ${big.alvo} vendas no mês.` }
  }
  const ficha = FICHAS_PADRAO.find(f => f.chave === ind.metrica)
  const emReais = ficha?.unidade === 'BRL'
  try {
    const v = await calcular(ind.metrica, { usuarioId, papel: 'DONO', semSuspeitos: true }, periodoDe(agora, ind.dias), agora)
    const valor = v.valor == null ? null : Number(v.valor)
    // P1: valor em R$ só para o dono; para agente vai só "medido ou não".
    return { ...base, valor: emReais && !comReais ? null : valor, unidade: ficha?.unidade ?? null, medido: valor != null && Number.isFinite(valor), emReais }
  } catch {
    return { ...base, valor: null, unidade: ficha?.unidade ?? null, medido: false, emReais }
  }
}

async function lerEntidades(defs: EntidadeDef[], usuarioId: string, agora: Date) {
  return Promise.all(defs.map(async d => ({ nome: d.nome, quantidade: d.contar ? await d.contar(usuarioId, agora) : null, emConstrucao: !d.contar })))
}
const comDado = (ents: Array<{ quantidade: number | null }>) => ents.filter(x => (x.quantidade ?? 0) > 0).length

/** Fichas do cérebro (não arquivadas) por departamento ou nível. */
export async function fichasPorDestino(usuarioId: string) {
  const linhas = await prisma.cerebroAfirmacao.findMany({ where: { usuarioId, estado: { not: 'ARQUIVADA' } }, select: { origemTabela: true, origemId: true, nucleo: true, estado: true } })
  const por: Record<string, { total: number; aprovadas: number }> = {}
  let semDepartamento = 0
  for (const l of linhas) {
    const d = destinoDaFicha(l.origemTabela, l.origemId, l.nucleo)
    if (!d) { semDepartamento++; continue }
    por[d] ??= { total: 0, aprovadas: 0 }
    por[d].total++
    if (l.estado === 'APROVADA') por[d].aprovadas++
  }
  return { total: linhas.length, semDepartamento, por }
}

/**
 * A estrutura com o estado de cada departamento calculado na conta. `comReais` = o dono (vê o valor em R$); para os
 * agentes, o valor em R$ sai nulo (P1).
 */
/** Cartas da conta que ainda esperam o OK do João (ou o consenso Ultron + Claude), uma a uma. Só leitura. */
export async function cartasEmRascunho(usuarioId: string) {
  const linhas = await prisma.cerebroAfirmacao.findMany({ where: { usuarioId, origemTabela: 'cerebro_cartas', estado: { in: ['RECEBIDA', 'INVESTIGADA'] } }, select: { origemId: true, estado: true, versao: true, atualizadoEm: true }, orderBy: { origemId: 'asc' } })
  const porChave = new Map(cartas().map(c => [c.chave, c]))
  return linhas.map(l => { const c = porChave.get(l.origemId); return { chave: l.origemId, nome: c?.nome ?? l.origemId, tipo: c?.tipo ?? null, acima: c?.acima ?? null, estado: l.estado, versao: l.versao, desde: l.atualizadoEm.toISOString() } })
}

export async function lerEstrutura(usuarioId: string, papel: string, agora = new Date(), comReais = papel === 'DONO') {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'A estrutura do cérebro é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const chavesCarta = [...DEPARTAMENTOS_12.map(d => d.carta), ...DEPARTAMENTOS_12.flatMap(d => d.ramificacoes.map(r => r.carta)), ...NIVEIS.flatMap(n => n.carta ? [n.carta] : [])]
  const [afirmacoesCarta, fichas] = await Promise.all([
    prisma.cerebroAfirmacao.findMany({ where: { usuarioId, origemTabela: 'cerebro_cartas', origemId: { in: chavesCarta } }, select: { origemId: true, estado: true } }),
    fichasPorDestino(usuarioId),
  ])
  const estadoCarta = (k: string) => afirmacoesCarta.find(a => a.origemId === k)?.estado ?? 'NAO_SINCRONIZADA'
  const nomeCarta = (k: string) => cartas().find(x => x.chave === k)?.nome ?? k
  const agentesDe = (numero: string) => cartas().filter(x => x.tipo === 'AGENTE' && destinoDaFicha('cerebro_cartas', x.chave, x.nucleo) === numero).map(x => ({ chave: x.chave, nome: x.nome }))

  const departamentos = await Promise.all(DEPARTAMENTOS_12.map(async d => {
    const [indicador, entidades, ramificacoes] = await Promise.all([
      medirIndicador(d.indicador, usuarioId, agora, comReais),
      lerEntidades(d.entidades, usuarioId, agora),
      Promise.all(d.ramificacoes.map(async r => {
        const [ind, ents] = await Promise.all([medirIndicador(r.indicador, usuarioId, agora, comReais), lerEntidades(r.entidades, usuarioId, agora)])
        return { chave: r.chave, nome: r.nome, regra: r.regra, carta: { chave: r.carta, nome: nomeCarta(r.carta), estado: estadoCarta(r.carta) }, agente: { chave: r.agente, nome: nomeCarta(r.agente) }, indicador: ind, entidades: ents }
      })),
    ])
    const dadoReal = comDado(entidades) + ramificacoes.reduce((n, r) => n + comDado(r.entidades), 0)
    const { estado, motivo } = estadoDe(indicador.medido, dadoReal)
    return {
      numero: d.numero, chave: d.chave, nome: d.nome, estado, motivoEstado: motivo, dono: d.dono, fronteira: d.fronteira,
      carta: { chave: d.carta, nome: nomeCarta(d.carta), estado: estadoCarta(d.carta), herdada: d.herdada },
      indicador,
      motores: d.motores.map(m => { const mo = MOTORES.find(x => x.chave === m); return { chave: m, numero: mo?.numero ?? '', nome: mo?.nome ?? m, donoIndicador: APLICACAO_USE[m]?.donoIndicador === d.numero } }),
      receitaPrevisivel: d.receitaPrevisivel,
      entidades, ramificacoes, agentes: agentesDe(d.numero),
      fichas: fichas.por[d.numero] ?? { total: 0, aprovadas: 0 },
    }
  }))
  return {
    niveis: NIVEIS.map(n => ({ numero: n.numero, chave: n.chave, nome: n.nome, papel: n.papel, carta: n.carta ? { chave: n.carta, estado: estadoCarta(n.carta) } : null, fichas: fichas.por[`N${n.numero}`] ?? (n.numero === 3 ? null : { total: 0, aprovadas: 0 }) })),
    departamentos,
    resumo: {
      ativos: departamentos.filter(d => d.estado === 'ATIVO').length,
      emConstrucao: departamentos.filter(d => d.estado === 'EM_CONSTRUCAO').length,
      sombra: departamentos.filter(d => d.estado === 'SOMBRA').length,
    },
    fichas: { total: fichas.total, semDepartamento: fichas.semDepartamento },
    medidoEm: agora.toISOString(),
  }
}
