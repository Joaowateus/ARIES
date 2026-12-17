// Pergunte ao ARIES com o contexto de quem pergunta (17/12/2026, pedido do João): o que o
// "Debata com seu agente comercial" fazia passou para dentro do Pergunte, e o cartão saiu da tela.
// - Sabe o briefing do dia, os gargalos medidos, o plano, a fila e a memória da pessoa
//   (incluindo só as anotações que ela autorizou ensinar) e o playbook da semana. Só os dela.
// - "lembre que ..." grava na memória pessoal (a mesma do Desenvolvimento).
// - Sem IA, perguntas sobre o próprio dia ("por onde começo hoje?") respondem pelas regras.
// - Com IA, o contexto vai junto da pergunta, sem valores em R$ (fatosParaIA + semDinheiro + P1).
import type { Request } from 'express'
import { prisma } from './prisma'
import { nivelAtende } from './acessos'
import { EQUIPE, primeiroNome } from './copilotoFatos'
import { fatosParaIA, gerarDia, memoriaParaIA, telaDoDia, type Relatorio } from './copiloto'
import { ROTULO_MOTIVO, filaDoCopiloto } from './copilotoFila'
import { DICAS, pedidoDeMemoria } from './copilotoModelos'
import { semDinheiro } from './smIA'
import { playbookAtual } from './copilotoPlaybook'

export interface Eu { usuarioId: string; pessoa: string; nome: string; podeLembrar: boolean }

/** De quem é o contexto pessoal (mesma regra do Desenvolvimento): dono = equipe; vendedor = ele. */
export async function euDoPedido(req: Request): Promise<Eu | null> {
  const u = req.proLaboreUser!
  const acesso = req.acessos?.copiloto
  if (u.papel === 'DONO') {
    const dono = await prisma.proLaboreUsuario.findUnique({ where: { id: u.sub }, select: { nome: true } })
    return { usuarioId: u.sub, pessoa: EQUIPE, nome: primeiroNome(dono?.nome), podeLembrar: true }
  }
  if (!u.vendedorId || !nivelAtende(acesso, 'VER')) return null
  const v = await prisma.vendedor.findUnique({ where: { id: u.vendedorId }, select: { nome: true } })
  return { usuarioId: u.sub, pessoa: u.vendedorId, nome: primeiroNome(v?.nome), podeLembrar: nivelAtende(acesso, 'EDITAR') }
}

const sem = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Pergunta sobre o próprio dia, fila, gargalos ou desempenho. */
export function ehPerguntaPessoal(p: string): boolean {
  return /\b(por onde (eu )?comec|o que (eu )?(faco|fazer|priorizo)( primeiro)? (hoje|agora)|minha fila|meu dia\b|meu plano|meu briefing|briefing|meus? gargalos?|onde (eu )?(estou|to|tou) travando|quem (eu )?(atendo|atender|chamo|retomo)|o que (voce|vc) sabe sobre (mim|a minha|minha)|como (eu )?(estou|to) indo|meu desempenho|meu foco|tecnica do dia|playbook)/.test(sem(p))
}

export { pedidoDeMemoria }

export async function lembrar(eu: Eu, texto: string) {
  const ja = await prisma.copilotoMemoria.findFirst({ where: { usuarioId: eu.usuarioId, pessoa: eu.pessoa, texto } })
  if (!ja) await prisma.copilotoMemoria.create({ data: { usuarioId: eu.usuarioId, pessoa: eu.pessoa, tipo: 'PREFERENCIA', texto, natureza: 'PEDIDO', origem: 'USUARIO' } })
}

async function dia(eu: Eu) {
  if (!(await telaDoDia(eu.usuarioId, eu.pessoa))) await gerarDia(eu.usuarioId, eu.pessoa)
  return (await telaDoDia(eu.usuarioId, eu.pessoa))!
}

/** Contexto pessoal para a IA do Pergunte: sem valores em R$, clientes só pelo primeiro nome. */
export async function contextoPessoalParaIa(eu: Eu): Promise<string> {
  const tela = await dia(eu)
  const fila = (await filaDoCopiloto(eu.usuarioId, eu.pessoa).catch(() => null))?.itens.slice(0, 8) ?? []
  const pb = await playbookAtual(eu.usuarioId, eu.pessoa).catch(() => null)
  return JSON.stringify(semDinheiro({
    de: eu.pessoa === EQUIPE ? 'a equipe toda (o dono pergunta)' : `${eu.nome} (só os dados dele)`,
    foco: (tela.relatorio as Relatorio)?.foco ?? null,
    fatos: fatosParaIA(tela.fatos),
    gargalos: tela.achados.map(a => ({ tipo: a.tipo, texto: a.texto })),
    plano: tela.acoes.map(a => ({ texto: a.texto, status: a.status })),
    fila: fila.map(i => ({ nome: primeiroNome(i.nome), etapa: i.estagio, motivo: ROTULO_MOTIVO[i.motivo.tipo], detalhe: i.motivo.texto, passo: i.passo, vendedor: i.vendedor })),
    memoria: await memoriaParaIA(eu.usuarioId, eu.pessoa),
    playbook: pb ? pb.conteudo : null,
  })).slice(0, 12_000)
}

/** Sem IA: o essencial do dia, pelas regras. */
export async function respostaPessoalSemIa(eu: Eu): Promise<string> {
  const tela = await dia(eu)
  const fila = (await filaDoCopiloto(eu.usuarioId, eu.pessoa).catch(() => null))?.itens.slice(0, 3) ?? []
  const r = tela.relatorio as Relatorio
  const d = DICAS[r.foco]
  const passos = fila.length
    ? fila.map((x, i) => `${i + 1}. ${primeiroNome(x.nome)}${x.vendedor && eu.pessoa === EQUIPE ? ` (${primeiroNome(x.vendedor)})` : ''}: ${x.motivo.texto.charAt(0).toLowerCase()}${x.motivo.texto.slice(1)}`)
    : tela.acoes.filter(a => a.status === 'PENDENTE').slice(0, 3).map((a, i) => `${i + 1}. ${a.texto}`)
  return [
    `${eu.nome ? `${eu.nome}, ` : ''}por onde começar ${eu.pessoa === EQUIPE ? 'na equipe ' : ''}hoje:`,
    ...(passos.length ? passos : ['Nada pendente na fila agora.']),
    tela.achados.length ? `Gargalo medido: ${tela.achados[0].texto}` : '',
    `Técnica do dia: ${d.titulo}. ${d.tecnica}`,
    'Para eu lembrar de algo, escreva "lembre que ...".',
  ].filter(Boolean).join('\n')
}
