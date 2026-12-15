// GET /pro-labore/home — a home de produção do usuário (pacote aprovado em 15/12/2026).
// Acesso: vendedor/SDR só a própria produção (o bloco de equipe nem existe na resposta);
// supervisor e dono alternam Eu | Equipe e podem abrir a home de uma pessoa (usuario_id).
import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { requireProLaboreAuth } from '../middleware/authProLabore'
import { carregarLoja, calcularPessoa, type HomePessoa } from '../lib/homeProducao/dados'
import { historicoDaPessoa } from '../lib/homeProducao/historico'
import * as F from '../lib/homeProducao/formulas'

const router = Router()

const NOME_EIXO: Record<F.Eixo, string> = { atividade: 'Atividade', resposta: 'Resposta', follow_up: 'Follow-up', conversao: 'Conversão', organizacao: 'Organização', constancia: 'Constância' }

/** Até 3 frases, todas com ação quando houver (pior eixo, cliente esperando, fila atrasada). */
function insights(h: HomePessoa) {
  const out: Array<{ texto: string; acao?: { tipo: string; filtro?: string; eixo?: string } }> = []
  const c = h.corrigindo
  if (c.eixo && c.score != null && h.comparativo.score != null && c.score > h.comparativo.score) {
    out.push({ texto: `${NOME_EIXO[c.eixo]} é o eixo que mais segura o score (${h.eixos[c.eixo]}). Levar à meta sobe o score de ${h.comparativo.score} para ${c.score}.`, acao: { tipo: 'abrir_eixo', eixo: c.eixo } })
  }
  const r = h.indicadores.resposta as { aguardando_agora?: number }
  const esperando = h.fila_hoje.filter(f => f.origem === 'conversa')
  if ((r.aguardando_agora ?? 0) > 0) out.push({ texto: `${r.aguardando_agora} ${r.aguardando_agora === 1 ? 'cliente aguarda' : 'clientes aguardam'} primeira resposta${esperando[0] ? `; ${esperando[0].motivo.replace('aguardando resposta ', 'o mais antigo ')}` : ''}.`, acao: { tipo: 'filtrar_fila', filtro: 'aguardando' } })
  if (h.carga.alerta && h.carga.atrasadas > 0) out.push({ texto: `${h.carga.pct_atrasadas}% da fila está atrasada (${h.carga.atrasadas}). Zerar em 5 dias pede cerca de ${h.carga.acoes_dia_para_zerar_em_5} ${h.carga.acoes_dia_para_zerar_em_5 === 1 ? 'ação' : 'ações'} por dia.`, acao: { tipo: 'filtrar_fila', filtro: 'atrasados' } })
  return out.slice(0, 3)
}

router.get('/home', requireProLaboreAuth, async (req: Request, res: Response) => {
  const u = req.proLaboreUser!
  if (u.papel === 'SOCIAL_MEDIA') { res.status(403).json({ error: 'A home de produção é da equipe comercial' }); return }
  const gestor = u.papel === 'DONO' || u.papel === 'SUPERVISOR'
  const agora = new Date()
  const dados = await carregarLoja(u.sub, agora)
  const ids = dados.vendedores.map(v => v.id)
  const pedida = typeof req.query.usuario_id === 'string' ? req.query.usuario_id : null
  // Vendedor: sempre ele mesmo, qualquer que seja o pedido (nem visão Equipe, nem outra pessoa).
  const visao = gestor && req.query.visao === 'equipe' && !pedida ? 'equipe' : 'eu'
  const alvo = gestor ? (pedida && ids.includes(pedida) ? pedida : u.vendedorId ?? null) : u.vendedorId ?? null
  if (gestor && pedida && !ids.includes(pedida)) { res.status(404).json({ error: 'Pessoa não encontrada na equipe' }); return }

  // Score de todos (percentil anônimo e equipe), calculado da mesma leitura.
  const todos = ids.map(id => ({ id, nome: dados.vendedores.find(v => v.id === id)!.nome, h: calcularPessoa(dados, id) }))
  const scores = todos.map(t => t.h.comparativo.score).filter((s): s is number => s != null)

  const base = {
    usuario: { nome: u.nome, papel: gestor ? 'gestor' : 'vendedor', pode_equipe: gestor },
    visao,
    gerado_em: agora.toISOString(),
  }

  // Bloco de equipe: só gestor/dono (vendedor nunca recebe, nem na visão Eu).
  const equipe = gestor ? (() => {
    const media = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null
    const pessoas = todos.map(t => ({ usuario_id: t.id, nome: t.nome, score: t.h.comparativo.score, faixa: t.h.comparativo.faixa, atrasadas: t.h.carga.atrasadas, aguardando: (t.h.indicadores.resposta as { aguardando_agora?: number }).aguardando_agora ?? 0 }))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
    return { media, esperado: 75, pessoas, em_risco: pessoas.filter(p => p.score != null && p.score < 50).length }
  })() : undefined

  if (visao === 'equipe') { res.json({ ...base, equipe }); return }

  if (!alvo) {
    // Dono sem cadastro de vendedor: não há produção própria para mostrar.
    res.json({ ...base, ...(equipe ? { equipe } : {}), sem_producao_propria: true, mensagem: gestor ? 'Você não tem leads em seu nome. Abra a visão Equipe.' : 'Seu login não está ligado a um vendedor.' })
    return
  }
  const h = todos.find(t => t.id === alvo)?.h ?? calcularPessoa(dados, alvo)
  const hist = await historicoDaPessoa(u.sub, alvo, agora, h).catch(() => null)
  res.json({
    ...base,
    pessoa: h.pessoa,
    config: h.config,
    comparativo: { ...h.comparativo, delta_semana: hist?.deltaSemana ?? null, percentil: h.comparativo.score != null ? F.percentil(h.comparativo.score, scores) : null },
    eixos: h.eixos,
    eixos_sem_amostra: h.eixosSemAmostra,
    insights: insights(h),
    fila_hoje: h.fila_hoje,
    carga: h.carga,
    indicadores: {
      ...h.indicadores,
      tendencia: hist?.tendencia ?? { sem_historico: true },
      mudanca_semana: hist?.mudanca ?? { sem_historico: true },
    },
    ...(equipe ? { equipe } : {}),
  })
})

// ---------- Metas e ausências por pessoa (só gestor e dono) ----------
const ehGestor = (req: Request) => req.proLaboreUser!.papel === 'DONO' || req.proLaboreUser!.papel === 'SUPERVISOR'
const DIA_RE = /^\d{4}-\d{2}-\d{2}$/
const configSchema = z.object({
  meta_atividade_dia: z.number().int().min(1, 'Meta mínima: 1 ação por dia').max(200, 'Meta máxima: 200 ações por dia').nullable(),
  sla_resposta_min: z.number().int().min(1, 'SLA mínimo: 1 minuto').max(240, 'SLA máximo: 240 minutos').nullable(),
  score_esperado: z.number().int().min(30, 'Esperado mínimo: 30').max(95, 'Esperado máximo: 95').nullable(),
  ausencias: z.array(z.string().regex(DIA_RE, 'Data de ausência inválida')).max(200, 'No máximo 200 dias de ausência'),
})

/** Lista da equipe com a configuração de cada pessoa (vazio = padrão do papel). */
router.get('/home/config', requireProLaboreAuth, async (req: Request, res: Response) => {
  if (!ehGestor(req)) { res.status(403).json({ error: 'Só gestor e dono ajustam metas' }); return }
  const usuarioId = req.proLaboreUser!.sub
  const [vendedores, configs] = await Promise.all([
    prisma.vendedor.findMany({ where: { usuarioId, ativo: true, vende: true }, select: { id: true, nome: true, papel: true }, orderBy: { nome: 'asc' } }),
    prisma.homeConfigPessoa.findMany({ where: { usuarioId } }),
  ])
  res.json({
    padrao: { meta_vendedor: 30, meta_gestor: 15, sla_resposta_min: 5, score_esperado: 75, score_esperado_rampa: 60 },
    pessoas: vendedores.map(v => {
      const c = configs.find(x => x.vendedorId === v.id)
      return { usuario_id: v.id, nome: v.nome, papel: v.papel, meta_atividade_dia: c?.metaAtividadeDia ?? null, sla_resposta_min: c?.slaRespostaMin ?? null, score_esperado: c?.scoreEsperado ?? null, ausencias: [...(c?.ausencias ?? [])].sort(), atualizado_por: c?.atualizadoPor ?? null, atualizado_em: c?.atualizadoEm ?? null }
    }),
  })
})

router.put('/home/config/:vendedorId', requireProLaboreAuth, async (req: Request, res: Response) => {
  if (!ehGestor(req)) { res.status(403).json({ error: 'Só gestor e dono ajustam metas' }); return }
  const p = configSchema.safeParse(req.body)
  if (!p.success) { res.status(400).json({ error: p.error.issues[0].message }); return }
  const usuarioId = req.proLaboreUser!.sub
  const v = await prisma.vendedor.findFirst({ where: { id: String(req.params.vendedorId), usuarioId }, select: { id: true } })
  if (!v) { res.status(404).json({ error: 'Pessoa não encontrada na equipe' }); return }
  const ausencias = [...new Set(p.data.ausencias)].sort()
  const dados = { metaAtividadeDia: p.data.meta_atividade_dia, slaRespostaMin: p.data.sla_resposta_min, scoreEsperado: p.data.score_esperado, ausencias, atualizadoPor: req.proLaboreUser!.nome ?? null }
  const c = await prisma.homeConfigPessoa.upsert({ where: { vendedorId: v.id }, create: { vendedorId: v.id, usuarioId, ...dados }, update: dados })
  res.json({ usuario_id: c.vendedorId, meta_atividade_dia: c.metaAtividadeDia, sla_resposta_min: c.slaRespostaMin, score_esperado: c.scoreEsperado, ausencias: c.ausencias, atualizado_por: c.atualizadoPor, atualizado_em: c.atualizadoEm })
})

export default router
