// Home de produção: lê os dados da loja UMA vez e calcula cada pessoa em memória
// (a visão Equipe não multiplica as consultas por vendedor). Pessoa = vendedor (lead.vendedorId).
import { Prisma } from '@prisma/client'
import { prisma } from '../prisma'
import { ETAPAS } from '../etapasJornada'
import * as F from './formulas'

const DIA = 864e5
const ORIGEM_AUTOMATICA = new Set(['FOLLOW', 'DISPARO', 'AUTOMACAO', 'ROBO', 'RESPOSTA_SAIR', 'CADENCIA', 'APRENDIDO'])
const LEGADO: Record<string, number> = { LEAD: 0, ABORDADO: 1, NEGOCIACAO: 5, PROPOSTA: 6, FECHADO: 9 }
/** Posição da etapa na jornada de 10 (aceita os nomes antigos de estágio). */
const indiceEtapa = (etapa: string | null | undefined) => {
  if (!etapa) return -1
  const i = (ETAPAS as readonly string[]).indexOf(etapa)
  return i >= 0 ? i : LEGADO[etapa] ?? -1
}
const IDX_ABORDADO = 1, IDX_NEGOCIACAO = 5, IDX_VENDA = 9
/** As 3 etapas da home: lead · abordado · negociação (vendido fica fora da fila). */
const etapaHome = (i: number) => (i >= IDX_NEGOCIACAO ? 'negociacao' : i >= IDX_ABORDADO ? 'abordado' : 'lead')

export interface Config { metaVendedor: number; metaGestor: number; slaMin: number; esperado: number; esperadoRampa: number }
export const CONFIG_PADRAO: Config = { metaVendedor: 30, metaGestor: 15, slaMin: 5, esperado: 75, esperadoRampa: 60 }

const inicioDoDia = (d: Date) => new Date(`${F.diaLocal(d)}T00:00:00-03:00`)
/** Os últimos n dias úteis antes de hoje (hoje fora: dia ainda em andamento). Ausência justificada sai da janela. */
function diasUteisAntes(agora: Date, n: number, ausencias: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = []
  for (let t = inicioDoDia(agora).getTime() - DIA; out.length < n && t > agora.getTime() - 120 * DIA; t -= DIA) {
    const d = new Date(t + 12 * 3600e3)
    if (F.ehDiaUtil(d) && !ausencias.has(F.diaLocal(d))) out.unshift(F.diaLocal(d))
  }
  return out
}
/** Semana do lead (segunda-feira local, AAAA-MM-DD) para a amostra da correlação. */
const semanaDe = (d: Date) => { const l = new Date(d.getTime() - 3 * 3600e3); l.setUTCDate(l.getUTCDate() - ((l.getUTCDay() + 6) % 7)); return l.toISOString().slice(0, 10) }

/** Tudo o que a home precisa da loja, numa leitura só (janela máxima: 35 dias para a constância). */
export async function carregarLoja(usuarioId: string, agora = new Date()) {
  const ini35 = new Date(inicioDoDia(agora).getTime() - 36 * DIA)
  const ini30 = new Date(agora.getTime() - 30 * DIA)
  const ini14 = new Date(agora.getTime() - 14 * DIA)
  const ate7 = new Date(inicioDoDia(agora).getTime() + 8 * DIA)
  const ini84 = new Date(agora.getTime() - 84 * DIA)
  const [vendedores, followsFeitos, ligacoesFeitas, mensagens, followsJanela, followsPend, ligacoesPend, respostas, aguardando, leadsAtivos, notas, coorte, acompanhados, configs] = await Promise.all([
    prisma.vendedor.findMany({ where: { usuarioId, ativo: true, vende: true }, select: { id: true, nome: true, papel: true, criadoEm: true }, orderBy: { nome: 'asc' } }),
    prisma.leadFollow.findMany({ where: { usuarioId, status: 'FEITO', feitoEm: { gte: ini35 } }, select: { leadId: true, vendedorId: true, feitoEm: true, resultado: true, lead: { select: { vendedorId: true } } } }),
    prisma.ligacaoTarefa.findMany({ where: { usuarioId, status: 'FEITA', registradaEm: { gte: ini35 } }, select: { leadId: true, vendedorId: true, registradaEm: true, resultado: true, lead: { select: { vendedorId: true } } } }),
    prisma.assistenteMensagem.findMany({ where: { remetente: 'VENDEDOR', criadoEm: { gte: ini35 }, conversa: { assistente: { vendedor: { usuarioId } } } }, select: { criadoEm: true, origem: true, conversa: { select: { leadId: true, assistente: { select: { vendedorId: true } } } } } }),
    // Venceram na janela: pendentes, feitos e os trocados por outro follow (remarcados).
    prisma.leadFollow.findMany({ where: { usuarioId, agendadoPara: { gte: ini14, lte: agora }, OR: [{ status: { in: ['PENDENTE', 'FEITO'] } }, { status: 'CANCELADO', reagendadoEm: { not: null } }] }, select: { vendedorId: true, agendadoPara: true, feitoEm: true, status: true, reagendadoEm: true, motivoReagendamento: true, lead: { select: { vendedorId: true } } } }),
    prisma.leadFollow.findMany({ where: { usuarioId, status: 'PENDENTE', agendadoPara: { lte: ate7 } }, select: { id: true, leadId: true, vendedorId: true, agendadoPara: true, canal: true, nota: true, lead: { select: { vendedorId: true, nomeCliente: true, telefone: true, etapa: true, estagio: true, valorNegociacao: true, modeloInteresse: true } } } }),
    prisma.ligacaoTarefa.findMany({ where: { usuarioId, status: 'PENDENTE', agendadaPara: { lte: ate7 } }, select: { id: true, leadId: true, vendedorId: true, agendadaPara: true, instrucao: true, lead: { select: { vendedorId: true, nomeCliente: true, telefone: true, etapa: true, estagio: true, valorNegociacao: true, modeloInteresse: true } } } }),
    prisma.$queryRaw<Array<{ vendedorId: string; contato: Date | null; resposta: Date }>>(Prisma.sql`
      SELECT a."vendedorId" AS "vendedorId", r."enviadaEm" AS resposta,
        (SELECT min(c."enviadaEm") FROM pro_labore_assistente_mensagens c WHERE c."conversaId" = r."conversaId" AND c.remetente = 'CONTATO' AND c."enviadaEm" <= r."enviadaEm") AS contato
      FROM pro_labore_assistente_mensagens r
      JOIN pro_labore_assistente_conversas cv ON cv.id = r."conversaId"
      JOIN pro_labore_assistente_comercial a ON a.id = cv."assistenteId"
      JOIN pro_labore_vendedores v ON v.id = a."vendedorId"
      WHERE r."primeiraRespostaHumana" AND r."enviadaEm" >= ${ini30} AND v."usuarioId" = ${usuarioId}`),
    prisma.assistenteConversa.findMany({ where: { status: 'AGUARDANDO_VENDEDOR', aguardandoVendedorEm: { not: null }, assistente: { vendedor: { usuarioId } } }, select: { id: true, leadId: true, nomeContato: true, aguardandoVendedorEm: true, assistente: { select: { vendedorId: true } } } }),
    prisma.lead.findMany({ where: { usuarioId, estagio: { notIn: ['FECHADO', 'PERDIDO'] }, NOT: { etapa: 'VENDA' } }, select: { id: true, vendedorId: true, nomeCliente: true, telefone: true, modeloInteresse: true, valorNegociacao: true, etapa: true, estagio: true, entrouNaEtapaEm: true, criadoEm: true, revisarEtapa: true } }),
    prisma.leadNota.findMany({ where: { criadoEm: { gte: ini14 }, lead: { usuarioId } }, select: { leadId: true } }),
    prisma.lead.findMany({ where: { usuarioId, criadoEm: { gte: ini30 } }, select: { id: true, vendedorId: true, etapa: true, estagio: true, vendaId: true, motivoPerda: true, destinoPerda: true, historico: { select: { estagioNovo: true } } } }),
    // Correlação atraso × conversão: leads das últimas 12 semanas com as ações que venceram.
    prisma.lead.findMany({ where: { usuarioId, criadoEm: { gte: ini84 } }, select: {
      vendedorId: true, criadoEm: true, etapa: true, estagio: true, vendaId: true, motivoPerda: true, destinoPerda: true, historico: { select: { estagioNovo: true } },
      follows: { where: { agendadoPara: { lte: agora }, tipo: { not: 'CREDITO' } }, select: { agendadoPara: true, feitoEm: true, status: true, reagendadoEm: true } },
      ligacoes: { where: { agendadaPara: { lte: agora } }, select: { agendadaPara: true, registradaEm: true, status: true } },
    } }),
    prisma.homeConfigPessoa.findMany({ where: { usuarioId } }),
  ])
  return { agora, vendedores, followsFeitos, ligacoesFeitas, mensagens, followsJanela, followsPend, ligacoesPend, respostas, aguardando, leadsAtivos, notas, coorte, acompanhados, configs }
}
export type DadosLoja = Awaited<ReturnType<typeof carregarLoja>>

const dono = (x: { vendedorId: string | null; lead?: { vendedorId: string | null } | null }) => x.vendedorId ?? x.lead?.vendedorId ?? null

/** A equipe inteira como uma "pessoa": as mesmas fórmulas sobre os dados de todo o time (visão Equipe do gestor). */
export const EQUIPE = '__equipe__'
const ehGestorPapel = (papel: string | null | undefined) => papel === 'SUPERVISOR' || papel === 'DONO'

/** Calcula a home de uma pessoa (ou da equipe inteira, com EQUIPE) a partir dos dados da loja. */
export function calcularPessoa(d: DadosLoja, vendedorId: string, cfg: Config = CONFIG_PADRAO) {
  const { agora } = d
  const time = vendedorId === EQUIPE
  // Equipe: tudo o que é da loja conta (inclusive o que ainda não tem dono); pessoa: só o que é dela.
  const meu = (id: string | null | undefined) => (time ? true : id === vendedorId)
  const nomeDe = new Map(d.vendedores.map(v => [v.id, v.nome]))
  const pessoa = time ? undefined : d.vendedores.find(v => v.id === vendedorId)
  const gestor = ehGestorPapel(pessoa?.papel)
  // Meta, SLA e esperado da pessoa (o gestor ajusta); vazio = padrão do papel. Equipe: soma das metas de cada um.
  const conf = time ? undefined : d.configs.find(c => c.vendedorId === vendedorId)
  const metaDe = (v: { id: string; papel: string | null }) => d.configs.find(c => c.vendedorId === v.id)?.metaAtividadeDia ?? (ehGestorPapel(v.papel) ? cfg.metaGestor : cfg.metaVendedor)
  const meta = time ? Math.max(1, d.vendedores.reduce((s, v) => s + metaDe(v), 0)) : conf?.metaAtividadeDia ?? (gestor ? cfg.metaGestor : cfg.metaVendedor)
  const slaMin = conf?.slaRespostaMin ?? cfg.slaMin
  const ausencias = new Set(conf?.ausencias ?? [])
  const hoje = F.diaLocal(agora)
  const iniHoje = inicioDoDia(agora)

  // --- Ações válidas (follow feito, ligação registrada, mensagem humana) ---
  const acoes: F.Acao[] = [
    ...d.followsFeitos.filter(f => meu(dono(f)) && f.feitoEm).map(f => ({ leadId: f.leadId, tipo: 'follow_up' as const, em: f.feitoEm!, resultado: f.resultado ?? 'feito', automatica: false })),
    ...d.ligacoesFeitas.filter(l => meu(dono(l)) && l.registradaEm).map(l => ({ leadId: l.leadId, tipo: 'ligacao' as const, em: l.registradaEm!, resultado: l.resultado, automatica: false })),
    ...d.mensagens.filter(m => meu(m.conversa.assistente.vendedorId)).map(m => ({ leadId: m.conversa.leadId, tipo: 'mensagem' as const, em: m.criadoEm, resultado: 'enviada', automatica: ORIGEM_AUTOMATICA.has(m.origem ?? '') })),
  ]
  const porDia = F.acoesValidasPorDia(acoes)
  const dias7 = diasUteisAntes(agora, 7, ausencias)
  const dias30 = diasUteisAntes(agora, 30, ausencias)
  const media7 = dias7.reduce((s, dd) => s + F.totalDoDia(porDia.get(dd)), 0) / Math.max(1, dias7.length)
  const eixoAtividade = F.notaAtividade(media7, meta)
  const hojeAcoes = F.totalDoDia(porDia.get(hoje))
  const graficoDias = [...dias7.slice(-6), hoje].map(dd => ({ dia: dd, ...(porDia.get(dd) ?? { follow_up: 0, ligacao: 0, mensagem: 0 }) }))

  // --- Resposta ao lead novo (minutos comerciais) ---
  const tempos = d.respostas.filter(r => meu(r.vendedorId) && r.contato && r.resposta >= new Date(agora.getTime() - 7 * DIA)).map(r => F.minutosComerciais(r.contato!, r.resposta))
  const med = F.mediana(tempos)
  const pctSla = tempos.length ? Math.round((tempos.filter(t => t <= slaMin).length / tempos.length) * 100) : null
  const aguardando = d.aguardando.filter(a => meu(a.assistente.vendedorId))
  const eixoResposta = tempos.length >= F.AMOSTRA_MINIMA && med != null ? F.notaResposta(med) : null

  // --- Follow-up no prazo (vencidos na janela de 7 dias úteis) ---
  const iniJanela = dias7.length ? new Date(`${dias7[0]}T00:00:00-03:00`) : iniHoje
  // Remarcado antes do vencimento com motivo sai do denominador; remarcado depois (ou sem motivo) conta como não feito no prazo.
  const vencidos = d.followsJanela.filter(f => meu(dono(f)) && f.agendadoPara >= iniJanela).map(f => ({
    vencimento: f.agendadoPara,
    concluidoEm: f.status === 'FEITO' ? f.feitoEm : null,
    reagendadoAntesComMotivo: f.status === 'CANCELADO' && !!f.reagendadoEm && f.reagendadoEm <= f.agendadoPara && !!f.motivoReagendamento?.trim(),
  }))
  const fu = F.pctFollowNoPrazo(vencidos)
  const eixoFollow = fu.vencidos >= F.AMOSTRA_MINIMA ? fu.pct : null

  // --- Pendências: fila, carga, atraso, risco ---
  const pend = [
    ...d.followsPend.filter(f => meu(dono(f))).map(f => ({ quem: dono(f), id: f.id, origem: 'follow' as const, leadId: f.leadId, quando: f.agendadoPara, texto: f.nota ?? `follow ${f.canal?.toLowerCase() ?? ''}`.trim(), lead: f.lead })),
    ...d.ligacoesPend.filter(l => meu(dono(l))).map(l => ({ quem: dono(l), id: l.id, origem: 'ligacao' as const, leadId: l.leadId, quando: l.agendadaPara, texto: l.instrucao ?? 'ligação', lead: l.lead })),
  ]
  const fimHoje = new Date(iniHoje.getTime() + DIA)
  const atrasadas = pend.filter(p => p.quando < iniHoje)
  const deHoje = pend.filter(p => p.quando >= iniHoje && p.quando < fimHoje)
  const prox7 = pend.filter(p => p.quando >= fimHoje)
  const diasAtraso = (q: Date) => Math.max(0, Math.floor((iniHoje.getTime() - inicioDoDia(q).getTime()) / DIA))
  const valorMax = Math.max(0, ...pend.map(p => p.lead.valorNegociacao ?? 0))
  const risco = (p: typeof pend[number]) => F.riscoDoLead(diasAtraso(p.quando), etapaHome(indiceEtapa(p.lead.etapa ?? p.lead.estagio)), p.lead.valorNegociacao || null, valorMax || null)

  // Fila de hoje: atrasadas e de hoje + clientes esperando resposta; por risco e vencimento.
  const fila = [
    ...aguardando.map(a => ({ ...(time ? { responsavel: nomeDe.get(a.assistente.vendedorId ?? '') ?? 'Sem responsável', responsavel_id: a.assistente.vendedorId ?? null } : {}), id: a.id, origem: 'conversa' as const, lead_id: a.leadId, nome: a.nomeContato ?? 'Cliente', etapa: null as string | null, motivo: (() => { const m = F.minutosComerciais(a.aguardandoVendedorEm!, agora); return m > 0 ? `aguardando resposta há ${m} min` : `aguardando resposta desde ${a.aguardandoVendedorEm!.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Belem' })} (fora do horário)` })(), risco: 100, quando: a.aguardandoVendedorEm!.toISOString(), telefone: null as string | null, acoes: ['responder', 'ligar'] })),
    ...[...atrasadas, ...deHoje].map(p => {
      const atraso = diasAtraso(p.quando)
      return {
        ...(time ? { responsavel: nomeDe.get(p.quem ?? '') ?? 'Sem responsável', responsavel_id: p.quem && nomeDe.has(p.quem) ? p.quem : null } : {}),
        id: p.id, origem: p.origem, lead_id: p.leadId, nome: p.lead.nomeCliente, etapa: etapaHome(indiceEtapa(p.lead.etapa ?? p.lead.estagio)),
        motivo: atraso > 0 ? `${p.origem === 'ligacao' ? 'ligação' : 'follow-up'} atrasado há ${atraso} ${atraso === 1 ? 'dia' : 'dias'}` : `vence hoje · ${p.texto}`,
        risco: risco(p), quando: p.quando.toISOString(), telefone: p.lead.telefone, acoes: p.origem === 'ligacao' ? ['ligar', 'concluir'] : ['whatsapp', 'concluir'],
      }
    }),
  ].sort((a, b) => b.risco - a.risco || a.quando.localeCompare(b.quando)).slice(0, time ? 80 : 30)
  // Amanhã e próximos 7 dias (o clique nas faixas do follow-up abre esta lista na própria home).
  const fimAmanha = new Date(fimHoje.getTime() + DIA)
  const proximos = prox7.sort((a, b) => a.quando.getTime() - b.quando.getTime()).slice(0, time ? 80 : 40).map(p => ({
    ...(time ? { responsavel: nomeDe.get(p.quem ?? '') ?? 'Sem responsável', responsavel_id: p.quem && nomeDe.has(p.quem) ? p.quem : null } : {}),
    id: p.id, origem: p.origem, lead_id: p.leadId, nome: p.lead.nomeCliente, etapa: etapaHome(indiceEtapa(p.lead.etapa ?? p.lead.estagio)),
    motivo: p.texto, risco: risco(p), quando: p.quando.toISOString(), telefone: p.lead.telefone, faixa: p.quando < fimAmanha ? 'amanha' as const : 'proximos' as const,
    acoes: p.origem === 'ligacao' ? ['ligar', 'concluir'] : ['whatsapp', 'concluir'],
  }))

  // --- Organização (leads ativos) ---
  const ativos = d.leadsAtivos.filter(l => meu(l.vendedorId))
  const comAcao = new Set([...d.followsPend, ...d.ligacoesPend].filter(x => meu(dono(x))).map(x => x.leadId))
  // Também conta próxima ação agendada além de 7 dias (fora da carga, mas definida).
  const interagiu = new Set<string>([
    ...d.notas.map(n => n.leadId),
    ...acoes.filter(a => a.em >= new Date(agora.getTime() - 14 * DIA) && a.leadId).map(a => a.leadId!),
  ])
  const org = F.organizacao(ativos.map(l => ({
    temProximaAcao: comAcao.has(l.id),
    etapaAtualizada: !l.revisarEtapa && agora.getTime() - (l.entrouNaEtapaEm ?? l.criadoEm).getTime() <= 30 * DIA,
    dadosCompletos: !!l.nomeCliente?.trim() && !!l.telefone?.trim() && (!!l.modeloInteresse?.trim() || (l.valorNegociacao ?? 0) > 0),
    interacaoRegistrada: interagiu.has(l.id),
  })))

  // --- Conversão (coorte de 30 dias; descarte válido sai) ---
  const coorte = d.coorte.filter(l => meu(l.vendedorId) && !F.saiDaCoorte(l))
  const alcance = (l: typeof coorte[number]) => Math.max(indiceEtapa(l.etapa), indiceEtapa(l.estagio), ...l.historico.map(h => indiceEtapa(h.estagioNovo)), l.vendaId ? IDX_VENDA : -1)
  const qtd = { lead: coorte.length, abordado: coorte.filter(l => alcance(l) >= IDX_ABORDADO).length, negociacao: coorte.filter(l => alcance(l) >= IDX_NEGOCIACAO).length, vendido: coorte.filter(l => alcance(l) >= IDX_VENDA).length }
  const conv = F.conversaoDaCoorte(qtd)
  const eixoConversao = coorte.length >= F.AMOSTRA_MINIMA ? conv.nota : null

  // --- Constância (5 semanas de dias úteis) ---
  const semanas: number[] = []
  for (let s = 0; s < 5; s++) {
    const bloco = dias30.slice(Math.max(0, dias30.length - 6 * (5 - s)), dias30.length - 6 * (4 - s))
    const pct = F.constancia(bloco.map(dd => ({ dia: dd, acoes: F.totalDoDia(porDia.get(dd)) })), meta)
    if (pct != null) semanas.push(pct)
  }
  const eixoConstancia = F.constancia(dias30.map(dd => ({ dia: dd, acoes: F.totalDoDia(porDia.get(dd)) })), meta)
  let sequencia = 0
  for (const dd of [...dias30].reverse()) { if (F.totalDoDia(porDia.get(dd)) >= 0.6 * meta) sequencia++; else break }

  // Sem carteira e sem nenhum registro (pessoa recém-cadastrada): não há o que medir → "sem dados", nunca score 0.
  const semRegistro = ativos.length === 0 && coorte.length === 0 && pend.length === 0 && acoes.length === 0 && aguardando.length === 0 && tempos.length === 0
  const eixos: Record<F.Eixo, number | null> = semRegistro
    ? { atividade: null, resposta: null, follow_up: null, conversao: null, organizacao: null, constancia: null }
    : { atividade: eixoAtividade, resposta: eixoResposta, follow_up: eixoFollow, conversao: eixoConversao, organizacao: org?.nota ?? null, constancia: eixoConstancia }
  const sc = F.scoreDe(eixos)
  const esperado = conf?.scoreEsperado ?? F.scoreEsperado(pessoa?.criadoEm ?? null, agora, cfg.esperado, cfg.esperadoRampa)
  const cg = F.carga(atrasadas.length, deHoje.length, prox7.length, meta)
  const atr = F.faixasDeAtraso(atrasadas.map(p => diasAtraso(p.quando)))
  // Top 5 em risco: um por lead, o maior risco.
  const porLead = new Map<string, { lead_id: string; nome: string; etapa: string; dias_atraso: number; risco: number }>()
  for (const p of atrasadas) {
    const r = risco(p), atual = porLead.get(p.leadId)
    if (!atual || r > atual.risco) porLead.set(p.leadId, { lead_id: p.leadId, nome: p.lead.nomeCliente, etapa: etapaHome(indiceEtapa(p.lead.etapa ?? p.lead.estagio)), dias_atraso: diasAtraso(p.quando), risco: r })
  }
  const riscos = [...porLead.values()].sort((a, b) => b.risco - a.risco)

  // --- Atraso × conversão (12 semanas): maior atraso das ações vencidas de cada lead × se chegou à negociação ---
  function correlacao() {
    const amostra: F.LeadAtraso[] = []
    for (const l of d.acompanhados) {
      if (!meu(l.vendedorId) || F.saiDaCoorte(l)) continue
      const atrasos = [
        ...l.follows.map(f => (f.status === 'FEITO' && f.feitoEm ? f.feitoEm.getTime() - f.agendadoPara.getTime()
          : f.status === 'PENDENTE' ? agora.getTime() - f.agendadoPara.getTime()
          : f.reagendadoEm ? f.reagendadoEm.getTime() - f.agendadoPara.getTime() : null)),
        ...l.ligacoes.map(g => (g.status === 'FEITA' && g.registradaEm ? g.registradaEm.getTime() - g.agendadaPara.getTime()
          : g.status === 'PENDENTE' ? agora.getTime() - g.agendadaPara.getTime() : null)),
      ].filter((x): x is number => x != null)
      if (!atrasos.length) continue
      const alcance = Math.max(indiceEtapa(l.etapa), indiceEtapa(l.estagio), ...l.historico.map(h => indiceEtapa(h.estagioNovo)), l.vendaId ? IDX_VENDA : -1)
      amostra.push({ atrasoDias: Math.max(0, Math.floor(Math.max(...atrasos) / DIA)), converteu: alcance >= IDX_NEGOCIACAO, semana: semanaDe(l.criadoEm) })
    }
    const c = F.correlacaoAtrasoConversao(amostra)
    if (c.exibir) return { conversao_por_faixa_atraso: c.conversao_por_faixa_atraso, qtd_por_faixa: c.qtd_por_faixa, r: c.r, amostra_semanas: c.amostra_semanas, amostra_leads: c.amostra_leads }
    const pouca = c.amostra_semanas < 8 && c.amostra_leads < 30
    return {
      sem_padrao: true as const, amostra_semanas: c.amostra_semanas, amostra_leads: c.amostra_leads, r: c.r,
      motivo: pouca
        ? `Sem padrão ainda: faltam 8 semanas ou 30 leads acompanhados (${c.amostra_leads} ${c.amostra_leads === 1 ? 'lead' : 'leads'} em ${c.amostra_semanas} ${c.amostra_semanas === 1 ? 'semana' : 'semanas'}).`
        : `Sem padrão claro entre atraso e conversão${c.r != null ? ` (r = ${String(c.r).replace('.', ',')})` : ''}.`,
    }
  }

  return {
    pessoa: time ? { id: 'equipe', nome: 'Equipe', papel: 'equipe' } : pessoa ? { id: pessoa.id, nome: pessoa.nome, papel: gestor ? 'gestor' : 'vendedor' } : null,
    config: { meta_atividade_dia: meta, sla_resposta_min: slaMin, score_esperado: esperado, ausencias_na_janela: [...ausencias].filter(x => x >= (dias30[0] ?? hoje) && x < hoje).length, personalizada: !!conf && (conf.metaAtividadeDia != null || conf.slaRespostaMin != null || conf.scoreEsperado != null) },
    comparativo: { score: sc.score, faixa: sc.faixa, esperado, delta: sc.score == null ? null : sc.score - esperado },
    eixos, eixosSemAmostra: F.EIXOS.filter(e => eixos[e] == null),
    corrigindo: F.scoreCorrigindoPiorEixo(eixos),
    fila_hoje: fila,
    proximos,
    carga: { ...cg, sem_proxima_acao: org?.semProximaAcao ?? 0 },
    indicadores: {
      atividade: { hoje: hojeAcoes, meta, media_7d: Math.round(media7 * 10) / 10, dias: graficoDias, amostra: dias7.reduce((s, dd) => s + F.totalDoDia(porDia.get(dd)), 0) },
      resposta: tempos.length ? { mediana_min: med, pct_no_sla: pctSla, sla_min: slaMin, aguardando_agora: aguardando.length, amostra: tempos.length, amostra_pequena: tempos.length < F.AMOSTRA_MINIMA } : { sem_dados: true, aguardando_agora: aguardando.length, sla_min: slaMin },
      follow_up: { pct_no_prazo: fu.pct, no_prazo: fu.noPrazo, vencidos: fu.vencidos, meta: 90, atrasados: atrasadas.length, hoje: deHoje.length, amanha: prox7.filter(p => p.quando < new Date(fimHoje.getTime() + DIA)).length, proximos_7d: prox7.length, amostra_pequena: fu.vencidos < F.AMOSTRA_MINIMA },
      conversao: { etapas: [{ etapa: 'lead', qtd: qtd.lead }, { etapa: 'abordado', qtd: qtd.abordado }, { etapa: 'negociacao', qtd: qtd.negociacao }, { etapa: 'vendido', qtd: qtd.vendido }], taxas: conv.taxas, metas: conv.metas, gargalo: conv.gargalo, nota: conv.nota, amostra_pequena: coorte.length < F.AMOSTRA_MINIMA },
      organizacao: org ? { ...org, leads_ativos: ativos.length, sem_acao: ativos.filter(l => !comAcao.has(l.id)).sort((a, b) => indiceEtapa(b.etapa ?? b.estagio) - indiceEtapa(a.etapa ?? a.estagio)).slice(0, 8).map(l => ({ lead_id: l.id, nome: l.nomeCliente, etapa: etapaHome(indiceEtapa(l.etapa ?? l.estagio)) })) } : { sem_dados: true },
      constancia: { pct: eixoConstancia, meta: 90, semanas, sequencia_dias: sequencia },
      risco_top5: riscos.slice(0, 5),
      risco_resumo: { alto: riscos.filter(r => r.risco >= 60).length, ativos: ativos.length },
      correlacao: correlacao(),
      atraso: atr,
    },
  }
}
export type HomePessoa = ReturnType<typeof calcularPessoa>
