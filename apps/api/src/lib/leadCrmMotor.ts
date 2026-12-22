// Serviço do lead único do motor + fila única do vendedor (Fase 0).
// Atrás da flag LEAD_CRM_MOTOR (desligada por padrão): desligada, tudo aqui
// recusa com 503 e o motor mantém a fila local de hoje.
//
// Reusa capturarLeadMotor (assistenteMotor): dedupe DDD+8, perdido que volta
// sinaliza retorno, fechado vira fila pós-venda sem pitch, lead novo nasce
// com histórico + cadências e origemCadastro WHATSAPP_MOTOR. Nada de lógica
// de captura duplicada aqui — este arquivo só orquestra fila/idempotência.
//
// Corrida de dois motores no mesmo telefone: advisory lock transacional por
// (loja + chave do telefone) serializa a captura; o índice parcial único de
// lead aberto fica para depois da conferência de duplicados existentes
// (não travar deploy — desenho 21/12/2026).

import { prisma } from './prisma'
import { capturarLeadMotor } from './assistenteMotor'
import { chaveTelefone } from './whatsappSaudeRegras'
import type { CtxPonte } from './musePessoalLeituras'
import {
  DESFECHOS_FILA, STATUS_FILA, chaveIdempotenciaFila, decisaoAssumir, decisaoResolver,
  leadCrmMotorLigado, motivoReabreCliente, podeVerItemFila, slaVenceEmFila,
  telefoneMascarado, validarEntradaLeadMotor,
} from './leadCrmMotorRegras'

export interface ResultadoLeadMotor {
  ok: boolean
  status: number
  erro?: string
  dados?: Record<string, unknown>
}
const erro = (status: number, msg: string, dados?: Record<string, unknown>): ResultadoLeadMotor =>
  ({ ok: false, status, erro: msg, dados })
const gestao = (ctx: CtxPonte) => ctx.papel === 'DONO' || ctx.papel === 'SUPERVISOR'
const flagDesligada = (): ResultadoLeadMotor =>
  erro(503, 'LEAD_CRM_MOTOR desligada: lead/fila do motor não registrados; motor mantém a fila local.')

const dtoItem = (i: {
  id: string; leadId: string; vendedorId: string; pessoaMotorId: string | null
  motivo: string; origem: string; status: string; ultimaMensagemMascarada: string | null
  tipoMidia: string | null; ocorrencias: number; slaVenceEm: Date
  assumidoPorId: string | null; assumidoEm: Date | null; resolvidoEm: Date | null
  desfecho: string | null; telefoneMascarado: string | null; criadoEm: Date; atualizadoEm: Date
  lead?: { nomeCliente: string; modeloInteresse: string | null; estagio: string } | null
  vendedor?: { nome: string } | null
}) => ({
  filaId: i.id, leadId: i.leadId, vendedorId: i.vendedorId, vendedorNome: i.vendedor?.nome ?? null,
  pessoaMotorId: i.pessoaMotorId, motivo: i.motivo, origem: i.origem, status: i.status,
  ultimaMensagemMascarada: i.ultimaMensagemMascarada, tipoMidia: i.tipoMidia,
  ocorrencias: i.ocorrencias, slaVenceEm: i.slaVenceEm, slaVencido: i.status === 'AGUARDANDO' && i.slaVenceEm < new Date(),
  assumidoPorId: i.assumidoPorId, assumidoEm: i.assumidoEm, resolvidoEm: i.resolvidoEm,
  desfecho: i.desfecho, telefoneMascarado: i.telefoneMascarado,
  nomeCliente: i.lead?.nomeCliente ?? null, modeloInteresse: i.lead?.modeloInteresse ?? null,
  estagioLead: i.lead?.estagio ?? null, criadoEm: i.criadoEm, atualizadoEm: i.atualizadoEm,
})

const SELECT_ITEM = {
  id: true, leadId: true, vendedorId: true, pessoaMotorId: true, motivo: true, origem: true,
  status: true, ultimaMensagemMascarada: true, tipoMidia: true, ocorrencias: true, slaVenceEm: true,
  assumidoPorId: true, assumidoEm: true, resolvidoEm: true, desfecho: true,
  telefoneMascarado: true, mensagemExternaId: true, criadoEm: true, atualizadoEm: true,
  lead: { select: { nomeCliente: true, modeloInteresse: true, estagio: true } },
  vendedor: { select: { nome: true } },
} as const

/**
 * POST lead-motor (só chave do dono/Ultron, mesmo padrão do motor-registro):
 * o servidor deriva loja/dono de pessoaId — motor nunca escolhe dono de
 * outro; lead já existente de outro vendedor não troca de dono, a fila nasce
 * para o dono atual. Equipe/opt-out: 422 sem criar nada.
 */
export async function registrarLeadMotorAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoLeadMotor> {
  if (!leadCrmMotorLigado()) return flagDesligada()
  if (!(ctx.papel === 'DONO' && ctx.pessoaChave === 'EQUIPE')) {
    return erro(403, 'LEAD_MOTOR_SOMENTE_DONO: registrar lead do motor é só pela chave do dono/Ultron (worker do motor).')
  }
  const v = validarEntradaLeadMotor(body)
  if (!v.ok) return erro(400, v.erro)
  const d = v.dados
  const alvo = await prisma.vendedor.findFirst({
    where: { id: d.pessoaId, usuarioId: ctx.usuarioId, ativo: true }, select: { id: true, nome: true },
  })
  if (!alvo) return erro(404, 'Pessoa não encontrada na equipe ativa desta loja.')

  const chave = chaveTelefone(d.telefone)
  if (!chave) return erro(400, 'telefone sem DDD+8 extraível.')

  // Número da equipe nunca vira lead (sessões conectadas da loja).
  const assistentes = await prisma.assistenteComercial.findMany({
    where: { vendedor: { usuarioId: ctx.usuarioId }, numeroWhatsapp: { not: null } },
    select: { numeroWhatsapp: true },
  })
  if (assistentes.some(a => chaveTelefone(a.numeroWhatsapp) === chave)) {
    return erro(422, 'Contato é da equipe: nada criado.', { ignorado: 'equipe' })
  }
  // Opt-out: cliente bloqueado não entra em lead/fila.
  const bloqueados = await prisma.cliente.findMany({
    where: { usuarioId: ctx.usuarioId, bloqueado: true }, select: { telefone: true },
  })
  if (bloqueados.some(c => chaveTelefone(c.telefone) === chave)) {
    return erro(422, 'Contato pediu para não ser contatado (opt-out): nada criado.', { ignorado: 'optout' })
  }

  // Chave canônica do servidor (loja+telefone+motivo+dia Belem): o mesmo
  // contato em dois motores cai no mesmo item; replay não duplica.
  const idempotencyKey = chaveIdempotenciaFila(ctx.usuarioId, d.telefone, d.motivo)
  const agora = new Date()

  const r = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`lead-motor:${ctx.usuarioId}:${chave}`}))`

    const existente = await tx.filaVendedor.findUnique({
      where: { idempotencyKey }, select: SELECT_ITEM,
    })
    if (existente && existente.status !== 'RESOLVIDO' && existente.status !== 'EXPIRADO') {
      const replay = !!d.mensagemExternaId && existente.mensagemExternaId === d.mensagemExternaId
      const item = replay ? existente : await tx.filaVendedor.update({
        where: { id: existente.id },
        data: {
          ocorrencias: { increment: 1 }, pessoaMotorId: d.pessoaId,
          ...(d.ultimaMensagemMascarada && { ultimaMensagemMascarada: d.ultimaMensagemMascarada }),
          ...(d.tipoMidia && { tipoMidia: d.tipoMidia }),
          ...(d.mensagemExternaId && { mensagemExternaId: d.mensagemExternaId }),
        },
        select: SELECT_ITEM,
      })
      return { item, leadCriado: false, filaCriada: false, situacao: 'DUPLICADO' as const }
    }

    const lead = await capturarLeadMotor(tx, {
      usuarioId: ctx.usuarioId, vendedorId: alvo.id, vendedorNome: alvo.nome,
      numero: d.telefone, nomePerfil: d.nomePerfil, texto: d.ultimaMensagemMascarada ?? '',
      origem: d.origem === 'ANUNCIO' ? 'ANUNCIO' : 'CONTATO_NOVO',
      anuncioId: d.origemAnuncio, tituloAnuncio: null,
      modeloInteresse: d.modeloInteresse,
      naoCriarSeCliente: !motivoReabreCliente(d.motivo),
    })
    if (!lead) return null

    const item = await tx.filaVendedor.create({
      data: {
        usuarioId: ctx.usuarioId, leadId: lead.id,
        // Dono atual do lead manda; lead novo/sem dono fica com quem recebeu.
        vendedorId: lead.vendedorId ?? alvo.id,
        pessoaMotorId: d.pessoaId, motivo: d.motivo, origem: d.origem,
        status: 'AGUARDANDO', ultimaMensagemMascarada: d.ultimaMensagemMascarada,
        tipoMidia: d.tipoMidia, mensagemExternaId: d.mensagemExternaId,
        telefoneMascarado: telefoneMascarado(d.telefone),
        slaVenceEm: slaVenceEmFila(agora),
        // Item do dia já resolvido/expirado: contato novo abre item novo.
        idempotencyKey: existente ? `${idempotencyKey}:r${agora.getTime()}` : idempotencyKey,
      },
      select: SELECT_ITEM,
    })
    return { item, leadCriado: lead.criado, filaCriada: true, situacao: lead.situacao }
  })

  if (!r) return erro(422, 'Não foi possível vincular nem criar o lead deste contato.', { ignorado: 'sem_lead' })
  return {
    ok: true, status: r.filaCriada ? 201 : 200,
    dados: {
      ...dtoItem(r.item), criado: r.leadCriado, duplicado: !r.filaCriada,
      situacaoLead: r.situacao, idempotencyKey,
    },
  }
}

/** GET fila filtrada por papel: gestão vê tudo; vendedor só a dele. */
export async function listarFilaVendedorAgente(ctx: CtxPonte, statusBruto: unknown): Promise<ResultadoLeadMotor> {
  if (!leadCrmMotorLigado()) return flagDesligada()
  const status = typeof statusBruto === 'string' && statusBruto ? statusBruto : 'AGUARDANDO'
  if (!(STATUS_FILA as readonly string[]).includes(status)) {
    return erro(400, `status deve ser um de: ${STATUS_FILA.join(', ')}.`)
  }
  const itens = await prisma.filaVendedor.findMany({
    where: {
      usuarioId: ctx.usuarioId, status,
      ...(gestao(ctx) ? {} : { OR: [{ vendedorId: ctx.vendedorId ?? '__nenhum__' }, { assumidoPorId: ctx.vendedorId ?? '__nenhum__' }] }),
    },
    orderBy: { slaVenceEm: 'asc' }, take: 100, select: SELECT_ITEM,
  })
  return { ok: true, status: 200, dados: { status, total: itens.length, itens: itens.map(dtoItem) } }
}

async function itemVisivel(ctx: CtxPonte, id: string) {
  const item = await prisma.filaVendedor.findFirst({
    where: { id, usuarioId: ctx.usuarioId }, select: SELECT_ITEM,
  })
  if (!item || !podeVerItemFila(item, { gestao: gestao(ctx), vendedorId: ctx.vendedorId })) return null
  return item
}

/** Assumir condicional: segundo a assumir recebe 409 com quem pegou. */
export async function assumirFilaVendedorAgente(ctx: CtxPonte, id: string): Promise<ResultadoLeadMotor> {
  if (!leadCrmMotorLigado()) return flagDesligada()
  const quemId = ctx.vendedorId ?? ctx.usuarioId
  const item = await itemVisivel(ctx, id)
  if (!item) return erro(404, 'Item da fila não encontrado no seu acesso.')
  const decisao = decisaoAssumir(item, quemId)
  if (!decisao.ok) {
    return erro(409, 'Item já assumido por outra pessoa.', { assumidoPorId: decisao.assumidoPorId, status: item.status })
  }
  if (decisao.jaEraMeu) return { ok: true, status: 200, dados: { ...dtoItem(item), jaEraMeu: true } }
  const upd = await prisma.filaVendedor.updateMany({
    where: { id, usuarioId: ctx.usuarioId, status: 'AGUARDANDO' },
    data: { status: 'ASSUMIDO', assumidoPorId: quemId, assumidoEm: new Date() },
  })
  if (upd.count === 0) {
    const atual = await itemVisivel(ctx, id)
    return erro(409, 'Item já assumido por outra pessoa.', { assumidoPorId: atual?.assumidoPorId ?? null, status: atual?.status ?? null })
  }
  const atualizado = await itemVisivel(ctx, id)
  return { ok: true, status: 200, dados: { ...dtoItem(atualizado!), jaEraMeu: false } }
}

/** Resolver com desfecho: só quem assumiu ou a gestão; nunca apaga. */
export async function resolverFilaVendedorAgente(ctx: CtxPonte, id: string, body: unknown): Promise<ResultadoLeadMotor> {
  if (!leadCrmMotorLigado()) return flagDesligada()
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const desfecho = typeof b.desfecho === 'string' ? b.desfecho : ''
  if (!(DESFECHOS_FILA as readonly string[]).includes(desfecho)) {
    return erro(400, `desfecho deve ser um de: ${DESFECHOS_FILA.join(', ')}.`)
  }
  const quemId = ctx.vendedorId ?? ctx.usuarioId
  const item = await itemVisivel(ctx, id)
  if (!item) return erro(404, 'Item da fila não encontrado no seu acesso.')
  const decisao = decisaoResolver(item, { gestao: gestao(ctx), id: quemId })
  if (!decisao.ok) return erro(409, 'Só quem assumiu (ou a gestão) resolve este item.', { assumidoPorId: item.assumidoPorId, status: item.status })
  if (decisao.jaResolvido) return { ok: true, status: 200, dados: { ...dtoItem(item), jaResolvido: true } }
  const upd = await prisma.filaVendedor.updateMany({
    where: { id, usuarioId: ctx.usuarioId, status: { in: ['AGUARDANDO', 'ASSUMIDO'] } },
    data: { status: 'RESOLVIDO', desfecho, resolvidoEm: new Date(), assumidoPorId: item.assumidoPorId ?? quemId },
  })
  if (upd.count === 0) {
    const atual = await itemVisivel(ctx, id)
    return atual?.status === 'RESOLVIDO'
      ? { ok: true, status: 200, dados: { ...dtoItem(atual), jaResolvido: true } }
      : erro(409, 'Item mudou de estado agora; recarregue a fila.', { status: atual?.status ?? null })
  }
  const atualizado = await itemVisivel(ctx, id)
  return { ok: true, status: 200, dados: { ...dtoItem(atualizado!), jaResolvido: false } }
}
