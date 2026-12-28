// Relatório dos agentes que passa pelo Ultron (Etapa 5 do pacote do João, ligação de 25/12/2026).
//
// "Relatório dos agentes passa por mim, eu explico as melhorias ao João."
// O servidor junta o que os agentes fizeram desde o último relatório enviado: consensos aplicados e revertidos (com o
// cálculo de que valeu a pena), metas que entraram ou não fecharam e questionamentos resolvidos ou travados. O
// rascunho só vai ao João quando o Ultron explica cada item e escreve o resumo; o Claude não envia. O João lê o
// relatório já explicado e marca como lido. Nada é apagado.
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { ErroCerebro } from './cerebroMemoria'
import { cartas } from './cerebroCartas'
import type { Agente } from './filaPensamento'
import { metricasDeEfeito, type Calculo } from './cerebroCompensou'
import { quemReverteu } from './autonomiaAgentes'

const DIA = 86_400_000
export const JANELA_INICIAL_DIAS = 30

export type TipoItem = 'CONSENSO_APLICADO' | 'CONSENSO_REVERTIDO' | 'EFEITO_MEDIDO' | 'META_ATIVA' | 'META_NAO_FECHA' | 'QUESTIONAMENTO_ACORDO' | 'QUESTIONAMENTO_NAO_FECHA' | 'QUESTIONAMENTO_DECIDIDO'
export interface Item { ref: string; tipo: TipoItem; titulo: string; detalhe: string; em: string }

const nomeAg = (a: string | null | undefined) => (a === 'ULTRON' ? 'Ultron' : a === 'CLAUDE' ? 'Claude' : a ?? '—')
const nomeCarta = (k: string | null | undefined) => (k ? cartas().find(c => c.chave === k)?.nome ?? k : null)
const corta = (t: string, n = 160) => (t.length > n ? `${t.slice(0, n - 1)}…` : t)

/** O que os agentes fizeram numa janela, em itens com número. */
export async function compilarItens(usuarioId: string, desde: Date, ate: Date): Promise<Item[]> {
  const janela = { gt: desde, lte: ate }
  const [aplicados, revertidos, metas, quests, medidos] = await Promise.all([
    prisma.cerebroConsenso.findMany({ where: { usuarioId, aplicadoEm: janela } }),
    prisma.cerebroConsenso.findMany({ where: { usuarioId, revertidoEm: janela } }),
    prisma.cerebroMeta.findMany({ where: { usuarioId, criadoEm: janela, estado: { in: ['ATIVA', 'NAO_FECHA'] } } }),
    prisma.cerebroQuestionamento.findMany({ where: { usuarioId, atualizadoEm: janela, estado: { in: ['ACORDO', 'NAO_FECHA', 'DECIDIDO'] } } }),
    // Etapa 6: o efeito que o cérebro mediu sozinho aos 30 dias.
    prisma.cerebroConsenso.findMany({ where: { usuarioId, efeitoMedidoEm: janela } }),
  ])
  const fichas = new Map((await prisma.cerebroAfirmacao.findMany({ where: { id: { in: [...aplicados, ...revertidos].map(c => c.afirmacaoId).concat(medidos.map(c => c.afirmacaoId)) } }, select: { id: true, enunciado: true } })).map(f => [f.id, f.enunciado]))
  const itens: Item[] = []
  for (const c of medidos) {
    const calc = c.calculoEfeito as unknown as Calculo | null
    if (!calc) continue
    itens.push({ ref: `EFEITO_MEDIDO:${c.id}`, tipo: 'EFEITO_MEDIDO', titulo: corta(fichas.get(c.afirmacaoId) ?? 'Ficha'), em: c.efeitoMedidoEm!.toISOString(),
      detalhe: `Medido pelo cérebro aos 30 dias: ${calc.explicacao}${c.estado === 'REVERTIDO' ? ' · já revertida' : ''}` })
  }
  for (const c of aplicados) {
    itens.push({ ref: `CONSENSO_APLICADO:${c.id}`, tipo: 'CONSENSO_APLICADO', titulo: corta(fichas.get(c.afirmacaoId) ?? 'Ficha'), em: c.aplicadoEm!.toISOString(),
      detalhe: [`${c.acao === 'ENTRAR_RAMIFICACAO' ? 'Ramificação nova' : 'Conhecimento novo'} aplicado por ${c.decididoPor === 'JOAO' ? 'você (desempate)' : 'consenso Ultron + Claude'}`, nomeCarta(c.norte) ? `norte: ${nomeCarta(c.norte)}` : null, c.metricaEfeito ? `métrica de efeito: ${metricasDeEfeito().find(m => m.chave === c.metricaEfeito)?.nome ?? c.metricaEfeito}` : 'sem métrica de efeito declarada', `teste: ${corta(c.teste, 120)}`].filter(Boolean).join(' · ') })
  }
  for (const c of revertidos) {
    const calc = c.calculoReversao as unknown as Calculo | null
    itens.push({ ref: `CONSENSO_REVERTIDO:${c.id}`, tipo: 'CONSENSO_REVERTIDO', titulo: corta(fichas.get(c.afirmacaoId) ?? 'Ficha'), em: c.revertidoEm!.toISOString(),
      detalhe: [`Revertido por ${quemReverteu(c.revertidoPor)}: ${corta(c.motivoReversao ?? '', 140)}`, calc ? calc.explicacao : 'sem cálculo registrado (reversão do João)'].join(' · ') })
  }
  for (const m of metas) {
    const conta = (m.conta ?? null) as { explicacao?: string } | null
    itens.push({ ref: `${m.estado === 'ATIVA' ? 'META_ATIVA' : 'META_NAO_FECHA'}:${m.id}`, tipo: m.estado === 'ATIVA' ? 'META_ATIVA' : 'META_NAO_FECHA', em: m.criadoEm.toISOString(),
      titulo: m.tipo === 'BIG' ? `Big Meta: ${m.alvo} vendas em ${m.mes}` : `Micrometa ${m.etapa}: ${m.alvo}${m.estado === 'NAO_FECHA' ? ' (não entrou)' : ''}`,
      detalhe: m.tipo === 'BIG' ? `Proposta por ${nomeAg(m.criadaPor)}, confirmada por ${nomeAg(m.confirmadaPor)} · norte: ${nomeCarta(m.norte) ?? '—'}` : (conta?.explicacao ?? m.motivo ?? '') })
  }
  for (const q of quests) {
    const tipo: TipoItem = q.estado === 'ACORDO' ? 'QUESTIONAMENTO_ACORDO' : q.estado === 'NAO_FECHA' ? 'QUESTIONAMENTO_NAO_FECHA' : 'QUESTIONAMENTO_DECIDIDO'
    itens.push({ ref: `${tipo}:${q.id}`, tipo, em: q.atualizadoEm.toISOString(),
      titulo: `${nomeCarta(q.de)?.replace('Departamento ', '')} questiona ${nomeCarta(q.para)?.replace('Departamento ', '')}`,
      detalhe: q.estado === 'ACORDO' ? `Acordo: ${corta(q.acordo ?? '', 200)}` : q.estado === 'DECIDIDO' ? `Você decidiu: ${corta(q.decisaoJoao ?? '', 160)} · onde não fechava: ${corta(q.ondeNaoFecha ?? '', 200)}` : `Onde o número não fecha: ${corta(q.ondeNaoFecha ?? '', 240)}` })
  }
  return itens.sort((a, b) => a.em.localeCompare(b.em))
}

async function inicioDaJanela(usuarioId: string, agora: Date) {
  const ultimo = await prisma.cerebroRelatorioAgentes.findFirst({ where: { usuarioId, estado: { in: ['ENVIADO', 'LIDO'] } }, orderBy: { ate: 'desc' }, select: { ate: true } })
  return ultimo?.ate ?? new Date(agora.getTime() - JANELA_INICIAL_DIAS * DIA)
}

/** Para o Ultron: o rascunho do relatório da conta (criado ou atualizado agora). Sem nada novo, não cria. */
export async function rascunhoDoRelatorio(usuarioId: string, agora = new Date()) {
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const existente = await prisma.cerebroRelatorioAgentes.findFirst({ where: { usuarioId, estado: 'RASCUNHO' } })
  const desde = existente?.desde ?? await inicioDaJanela(usuarioId, agora)
  const itens = await compilarItens(usuarioId, desde, agora)
  if (!itens.length && !existente) return { rascunho: null, mensagem: 'Nada novo desde o último relatório.' }
  const dados = { ate: agora, itens: itens as unknown as Prisma.InputJsonValue }
  const r = existente
    ? await prisma.cerebroRelatorioAgentes.update({ where: { id: existente.id }, data: dados })
    : await prisma.cerebroRelatorioAgentes.create({ data: { usuarioId, desde, estado: 'RASCUNHO', ...dados } })
  return { rascunho: vista(r) }
}

/** Só o Ultron envia: explica cada item e escreve o resumo para o João. */
export async function enviarRelatorio(agente: Agente, id: string, corpo: Record<string, unknown>, agora = new Date()) {
  if (agente !== 'ULTRON') throw new ErroCerebro(403, 'O relatório dos agentes passa pelo Ultron (ordem do João): só ele explica e envia.')
  const r = await prisma.cerebroRelatorioAgentes.findUnique({ where: { id } })
  if (!r) throw new ErroCerebro(404, 'Relatório não encontrado')
  if (r.estado !== 'RASCUNHO') throw new ErroCerebro(409, `Relatório já ${r.estado.toLowerCase()}.`)
  const resumo = typeof corpo.resumo === 'string' ? corpo.resumo.trim() : ''
  if (resumo.length < 40) throw new ErroCerebro(400, 'O resumo para o João é obrigatório (mínimo 40 letras).')
  if (/R\$\s*\d/.test(resumo)) throw new ErroCerebro(400, 'O resumo não pode ter valor em R$ (P1).')
  const bruto = (corpo.explicacoes && typeof corpo.explicacoes === 'object') ? corpo.explicacoes as Record<string, unknown> : {}
  // Junta de novo na hora de enviar: o que chegou depois também precisa de explicação.
  const itens = await compilarItens(r.usuarioId, r.desde, agora)
  if (!itens.length) throw new ErroCerebro(409, 'Não há item para relatar.')
  const explicacoes: Record<string, string> = {}
  const faltam: string[] = []
  for (const it of itens) {
    const t = typeof bruto[it.ref] === 'string' ? (bruto[it.ref] as string).trim() : ''
    if (t.length < 20 || /R\$\s*\d/.test(t)) faltam.push(it.ref); else explicacoes[it.ref] = t.slice(0, 1500)
  }
  if (faltam.length) throw new ErroCerebro(409, `Cada melhoria precisa da explicação do Ultron (mínimo 20 letras, sem R$). Faltam: ${faltam.join(', ')}`)
  return vista(await prisma.cerebroRelatorioAgentes.update({ where: { id }, data: { estado: 'ENVIADO', ate: agora, itens: itens as unknown as Prisma.InputJsonValue, explicacoes, resumo: resumo.slice(0, 3000), enviadoPor: 'ULTRON', enviadoEm: agora } }))
}

type Linha = NonNullable<Awaited<ReturnType<typeof prisma.cerebroRelatorioAgentes.findUnique>>>
function vista(r: Linha) {
  const { usuarioId: _u, ...resto } = r
  const exp = (r.explicacoes ?? {}) as Record<string, string>
  return { ...resto, itens: (r.itens as unknown as Item[]).map(i => ({ ...i, explicacao: exp[i.ref] ?? null })) }
}

/** Para o João: os relatórios que o Ultron já explicou e quanto ainda espera explicação. */
export async function relatoriosDoUltron(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'O relatório dos agentes é do dono.')
  const enviados = await prisma.cerebroRelatorioAgentes.findMany({ where: { usuarioId, estado: { in: ['ENVIADO', 'LIDO'] } }, orderBy: { enviadoEm: 'desc' }, take: 10 })
  const esperando = (await compilarItens(usuarioId, await inicioDaJanela(usuarioId, agora), agora)).length
  return { naoLidos: enviados.filter(r => r.estado === 'ENVIADO').length, esperandoUltron: esperando, relatorios: enviados.map(vista) }
}

export async function marcarRelatorioDoUltronLido(usuarioId: string, papel: string, id: string, agora = new Date()) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'O relatório dos agentes é do dono.')
  const r = await prisma.cerebroRelatorioAgentes.findFirst({ where: { id, usuarioId } })
  if (!r) throw new ErroCerebro(404, 'Relatório não encontrado')
  if (r.estado === 'RASCUNHO') throw new ErroCerebro(409, 'Este relatório ainda espera o Ultron.')
  return vista(await prisma.cerebroRelatorioAgentes.update({ where: { id }, data: { estado: 'LIDO', lidoEm: r.lidoEm ?? agora } }))
}
