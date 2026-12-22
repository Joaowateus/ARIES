// Serviço do lead único do motor + fila única do vendedor (Fase 0).
// Flag LEAD_CRM_MOTOR (desligada por padrão) controla SÓ a entrada:
// desligada, registrar recusa com 503 e o motor mantém a fila local de
// hoje; listar/assumir/resolver seguem sempre (rollback drena a fila
// pendente). Entrada exige também allowlist LEAD_CRM_MOTOR_PESSOAS
// (vazia = nenhum motor; prova controlada liga só o motor do João).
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
  DESFECHOS_FILA, STATUS_FILA, alertaSlaFila, chaveContatoFila, chaveIdempotenciaFila,
  decisaoAssumir, decisaoFilaAberta, decisaoResolver, ehNumeroEquipeExtra,
  leadCrmMotorLigado, operacaoFilaPermitida, pessoaPermitidaLeadMotor, planoCapturaMotor,
  podeVerItemFila, slaVenceEmFila, telefoneMascarado, validarEntradaLeadMotor,
  type MotivoFila,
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
  erro(503, 'LEAD_CRM_MOTOR desligada: entrada nova recusada, motor mantém a fila local. Fila pendente segue legível/assumível/resolvível (drenagem).')

const dtoItem = (i: {
  id: string; leadId: string | null; vendedorId: string; pessoaMotorId: string | null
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
  // Nenhum alerta automático de SLA existe nesta fase (nem contato novo):
  // slaVenceEm/slaVencido são meta e ordenação, não promessa de aviso.
  alertaSla: alertaSlaFila(i.motivo as MotivoFila),
  assumidoPorId: i.assumidoPorId, assumidoEm: i.assumidoEm, resolvidoEm: i.resolvidoEm,
  desfecho: i.desfecho, telefoneMascarado: i.telefoneMascarado,
  nomeCliente: i.lead?.nomeCliente ?? null, modeloInteresse: i.lead?.modeloInteresse ?? null,
  estagioLead: i.lead?.estagio ?? null, criadoEm: i.criadoEm, atualizadoEm: i.atualizadoEm,
})

const SELECT_ITEM = {
  id: true, leadId: true, vendedorId: true, pessoaMotorId: true, motivo: true, origem: true,
  status: true, ultimaMensagemMascarada: true, tipoMidia: true, ocorrencias: true, slaVenceEm: true,
  assumidoPorId: true, assumidoEm: true, resolvidoEm: true, desfecho: true,
  telefoneMascarado: true, mensagemExternaId: true, chaveContato: true, criadoEm: true, atualizadoEm: true,
  lead: { select: { nomeCliente: true, modeloInteresse: true, estagio: true } },
  vendedor: { select: { nome: true } },
} as const

/**
 * POST lead-motor (só chave do dono/Ultron, mesmo padrão do motor-registro):
 * o servidor deriva loja/dono de pessoaId — motor nunca escolhe dono de
 * outro; lead já existente de outro vendedor não troca de dono, a fila nasce
 * para o dono atual. Equipe/opt-out: 422 sem criar nada.
 *
 * Correções do Crítico (22/12/2026): allowlist por pessoa no servidor;
 * um item aberto por contato (ocorrência soma, motivo sobe por prioridade,
 * reabertura nunca duplica); já-comprou/pós-venda nunca cria lead de venda
 * nem cadência (sem vínculo no CRM, fila nasce sem lead); ambíguo/contato
 * novo sem cadência até o vendedor assumir; mensagem mascarada no servidor.
 */
export async function registrarLeadMotorAgente(ctx: CtxPonte, body: unknown): Promise<ResultadoLeadMotor> {
  if (!operacaoFilaPermitida('ENTRADA')) return flagDesligada()
  if (!(ctx.papel === 'DONO' && ctx.pessoaChave === 'EQUIPE')) {
    return erro(403, 'LEAD_MOTOR_SOMENTE_DONO: registrar lead do motor é só pela chave do dono/Ultron (worker do motor).')
  }
  const v = validarEntradaLeadMotor(body)
  if (!v.ok) return erro(400, v.erro)
  const d = v.dados
  // Trava por motor/pessoa: flag ligada sem allowlist não liga ninguém;
  // na prova controlada entra só o pessoaId do João.
  if (!pessoaPermitidaLeadMotor(d.pessoaId)) {
    return erro(403, 'LEAD_MOTOR_PESSOA_NAO_PERMITIDA: motor/pessoa fora da allowlist LEAD_CRM_MOTOR_PESSOAS; nada criado.')
  }
  const alvo = await prisma.vendedor.findFirst({
    where: { id: d.pessoaId, usuarioId: ctx.usuarioId, ativo: true }, select: { id: true, nome: true },
  })
  if (!alvo) return erro(404, 'Pessoa não encontrada na equipe ativa desta loja.')

  const chave = chaveTelefone(d.telefone)
  if (!chave) return erro(400, 'telefone sem DDD+8 extraível.')
  const ultimos8 = d.telefone.slice(-8)

  // Número da equipe nunca vira lead: sessões cadastradas, contatos
  // ignorados pelos assistentes e números extras de motor ainda não
  // cadastrado (LEAD_CRM_MOTOR_NUMEROS_EQUIPE).
  const [assistentes, ignorados] = await Promise.all([
    prisma.assistenteComercial.findMany({
      where: { vendedor: { usuarioId: ctx.usuarioId }, numeroWhatsapp: { not: null } },
      select: { numeroWhatsapp: true },
    }),
    prisma.assistenteContatoIgnorado.findMany({
      where: { assistente: { vendedor: { usuarioId: ctx.usuarioId } }, numero: { endsWith: ultimos8 } },
      select: { numero: true },
    }),
  ])
  if (ehNumeroEquipeExtra(d.telefone)
    || assistentes.some(a => chaveTelefone(a.numeroWhatsapp) === chave)
    || ignorados.some(i => chaveTelefone(i.numero) === chave)) {
    return erro(422, 'Contato é da equipe: nada criado.', { ignorado: 'equipe' })
  }
  // Opt-out: cliente bloqueado ou autorização revogada/bloqueada (a linha
  // mais recente do telefone vale) não entra em lead/fila.
  const [bloqueados, autorizacoes] = await Promise.all([
    prisma.cliente.findMany({
      where: { usuarioId: ctx.usuarioId, bloqueado: true }, select: { telefone: true },
    }),
    prisma.contatoAutorizacao.findMany({
      where: { usuarioId: ctx.usuarioId, telefone: { endsWith: ultimos8 } },
      orderBy: { criadoEm: 'desc' }, take: 20,
      select: { telefone: true, situacao: true },
    }),
  ])
  const autorizacaoAtual = autorizacoes.find(a => chaveTelefone(a.telefone) === chave)
  if (bloqueados.some(c => chaveTelefone(c.telefone) === chave)
    || autorizacaoAtual?.situacao === 'REVOGADO' || autorizacaoAtual?.situacao === 'BLOQUEADO') {
    return erro(422, 'Contato pediu para não ser contatado (opt-out): nada criado.', { ignorado: 'optout' })
  }

  const plano = planoCapturaMotor(d.motivo)
  const chaveContato = chaveContatoFila(ctx.usuarioId, d.telefone)
  const idempotencyKey = chaveIdempotenciaFila(ctx.usuarioId, d.telefone, d.motivo)
  const agora = new Date()

  const r = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`lead-motor:${ctx.usuarioId}:${chave}`}))`

    const lead = await capturarLeadMotor(tx, {
      usuarioId: ctx.usuarioId, vendedorId: alvo.id, vendedorNome: alvo.nome,
      numero: d.telefone, nomePerfil: d.nomePerfil, texto: d.ultimaMensagemMascarada ?? '',
      origem: d.origem === 'ANUNCIO' ? 'ANUNCIO' : 'CONTATO_NOVO',
      anuncioId: d.origemAnuncio, tituloAnuncio: null,
      modeloInteresse: d.modeloInteresse,
      naoCriarSeCliente: !plano.reabreCliente,
      somenteVincularExistente: !plano.criarLeadNovo,
      semCadencia: !plano.cadencia,
      semSinalRetorno: !plano.sinalRetorno,
    })
    // Só já-comprou/pós-venda pode ficar sem lead (fila sem vínculo, p/ o
    // vendedor decidir). Motivo de venda sem lead é falha, não fila órfã.
    if (!lead && plano.criarLeadNovo) return null

    // Um item aberto por contato: reabertura soma ocorrência e sobe o
    // motivo por prioridade — nunca segundo item, qualquer motivo/dia/motor.
    const aberto = await tx.filaVendedor.findFirst({
      where: { usuarioId: ctx.usuarioId, chaveContato, status: { in: ['AGUARDANDO', 'ASSUMIDO'] } },
      orderBy: { criadoEm: 'asc' }, select: SELECT_ITEM,
    })
    const decisao = decisaoFilaAberta(aberto ? { motivo: aberto.motivo as MotivoFila } : null, d.motivo)
    if (aberto && decisao.acao === 'SOMAR_OCORRENCIA') {
      const replay = !!d.mensagemExternaId && aberto.mensagemExternaId === d.mensagemExternaId
      const item = replay ? aberto : await tx.filaVendedor.update({
        where: { id: aberto.id },
        data: {
          ocorrencias: { increment: 1 }, pessoaMotorId: d.pessoaId, motivo: decisao.motivoFinal,
          // Nasceu sem lead e agora vinculou: liga, sem trocar o dono da fila.
          ...(aberto.leadId ? {} : lead ? { leadId: lead.id } : {}),
          ...(d.ultimaMensagemMascarada && { ultimaMensagemMascarada: d.ultimaMensagemMascarada }),
          ...(d.tipoMidia && { tipoMidia: d.tipoMidia }),
          ...(d.mensagemExternaId && { mensagemExternaId: d.mensagemExternaId }),
        },
        select: SELECT_ITEM,
      })
      return { item, leadCriado: lead?.criado ?? false, filaCriada: false, situacao: lead?.situacao ?? 'SEM_LEAD_VINCULADO' as const }
    }

    const jaUsada = await tx.filaVendedor.findUnique({
      where: { idempotencyKey }, select: { id: true },
    })
    const item = await tx.filaVendedor.create({
      data: {
        usuarioId: ctx.usuarioId, leadId: lead?.id ?? null,
        // Dono atual do lead manda; sem lead/sem dono fica com quem recebeu.
        vendedorId: lead?.vendedorId ?? alvo.id,
        pessoaMotorId: d.pessoaId, motivo: d.motivo, origem: d.origem,
        status: 'AGUARDANDO', ultimaMensagemMascarada: d.ultimaMensagemMascarada,
        tipoMidia: d.tipoMidia, mensagemExternaId: d.mensagemExternaId,
        telefoneMascarado: telefoneMascarado(d.telefone), chaveContato,
        slaVenceEm: slaVenceEmFila(agora),
        // Item do dia já resolvido/expirado: contato novo abre item novo.
        idempotencyKey: jaUsada ? `${idempotencyKey}:r${agora.getTime()}` : idempotencyKey,
      },
      select: SELECT_ITEM,
    })
    return { item, leadCriado: lead?.criado ?? false, filaCriada: true, situacao: lead?.situacao ?? 'SEM_LEAD_VINCULADO' as const }
  })

  if (!r) return erro(422, 'Não foi possível vincular nem criar o lead deste contato.', { ignorado: 'sem_lead' })
  return {
    ok: true, status: r.filaCriada ? 201 : 200,
    dados: {
      ...dtoItem(r.item), criado: r.leadCriado, duplicado: !r.filaCriada,
      situacaoLead: r.situacao, cadenciaAplicada: plano.cadencia && r.leadCriado, idempotencyKey,
    },
  }
}

/** GET fila filtrada por papel: gestão vê tudo; vendedor só a dele. */
export async function listarFilaVendedorAgente(ctx: CtxPonte, statusBruto: unknown): Promise<ResultadoLeadMotor> {
  // Sem trava da flag: rollback drena a fila pendente (leitura sempre).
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
  return {
    ok: true, status: 200,
    dados: {
      status, total: itens.length, itens: itens.map(dtoItem),
      // Entrada ligada ou só drenando o que já existe (rollback).
      entradaLigada: leadCrmMotorLigado(), drenando: !leadCrmMotorLigado(),
    },
  }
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
  // Sem trava da flag: assumir segue no rollback, para drenar a fila.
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
  // Sem trava da flag: resolver segue no rollback, para drenar a fila.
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
