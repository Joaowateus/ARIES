// GET /pro-labore/home — a home de produção do usuário (pacote aprovado em 15/12/2026).
// POST /pro-labore/home/fila/concluir — conclui follow/ligação da fila e devolve o delta e a home nova.
// Acesso: vendedor/SDR só a própria produção (o bloco de equipe nem existe na resposta);
// supervisor e dono alternam Eu | Equipe e podem abrir a home de uma pessoa (usuario_id).
import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { requireProLaboreAuth } from '../middleware/authProLabore'
import { requireModulo } from '../lib/acessos'
import { leadWhereBase } from '../lib/escopoLead'
import { encerrarFollow } from '../lib/followEncerrar'
import { registrarLigacao, registroLigacaoSchema } from '../lib/ligacoes'
import { parametrosHome } from '../lib/homeProducao/parametros'
import { carregarLoja, calcularPessoa, EQUIPE, type HomePessoa } from '../lib/homeProducao/dados'
import { historicoDaPessoa, chaveEquipe } from '../lib/homeProducao/historico'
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
  if ((r.aguardando_agora ?? 0) > 0) out.push({ texto: `${r.aguardando_agora} ${r.aguardando_agora === 1 ? 'cliente aguarda' : 'clientes aguardam'} primeira resposta${esperando[0] ? `; ${esperando[0].motivo.replace('aguardando resposta ', 'o mais antigo espera ')}` : ''}.`, acao: { tipo: 'filtrar_fila', filtro: 'aguardando' } })
  const cor = h.indicadores.correlacao as { sem_padrao?: boolean; conversao_por_faixa_atraso?: Array<number | null> }
  if (!cor.sem_padrao && cor.conversao_por_faixa_atraso) {
    const [rapido, , , lento] = cor.conversao_por_faixa_atraso
    if (rapido != null && lento != null && rapido > lento) out.push({ texto: lento > 0 ? `Lead atendido em até 1 dia chega à negociação ${String(Math.round((rapido / lento) * 10) / 10).replace('.', ',')}× mais que com 30+ dias de atraso (${rapido}% contra ${lento}%).` : `Lead atendido em até 1 dia chega à negociação em ${rapido}% dos casos; com 30+ dias de atraso, em nenhum.`, acao: { tipo: 'filtrar_fila', filtro: 'atrasados' } })
  }
  if (h.carga.alerta && h.carga.atrasadas > 0) out.push({ texto: `${h.carga.pct_atrasadas}% da fila está atrasada (${h.carga.atrasadas}). Zerar em 5 dias pede cerca de ${h.carga.acoes_dia_para_zerar_em_5} ${h.carga.acoes_dia_para_zerar_em_5 === 1 ? 'ação' : 'ações'} por dia.`, acao: { tipo: 'filtrar_fila', filtro: 'atrasados' } })
  return out.slice(0, 3)
}

type Usuario = NonNullable<Request['proLaboreUser']>

/** Monta o payload da home (GET e o retorno do concluir usam a mesma montagem). */
async function montarHome(u: Usuario, pedido: { visao?: unknown; usuario_id?: unknown }, agora = new Date()): Promise<{ status: number; corpo: Record<string, unknown> }> {
  const param = parametrosHome()
  const dados = await carregarLoja(u.sub, agora)
  const ids = dados.vendedores.map(v => v.id)
  // Vendedor: sempre ele mesmo, qualquer que seja o pedido (nem visão Equipe, nem outra pessoa).
  const esc = F.escopoHome({ papel: u.papel, vendedorId: u.vendedorId ?? null }, pedido, ids)
  if (esc.erro) return { status: 404, corpo: { error: 'Pessoa não encontrada na equipe' } }
  const { gestor, visao, alvo } = esc

  // Score de todos (percentil anônimo e equipe), calculado da mesma leitura.
  const todos = ids.map(id => ({ id, nome: dados.vendedores.find(v => v.id === id)!.nome, h: calcularPessoa(dados, id) }))
  const scores = todos.map(t => t.h.comparativo.score).filter((s): s is number => s != null)

  const base = {
    usuario: { nome: u.nome, papel: gestor ? 'gestor' : 'vendedor', pode_equipe: gestor },
    visao,
    gerado_em: agora.toISOString(),
    periodo: { eixos: '7 dias úteis', conversao: '30 dias', constancia: '5 semanas', fuso: 'America/Belem', horario: 'seg–sáb 8h–18h' },
    parametros: { glow_padrao: param.glow_padrao, score_sempre_visivel: param.score_sempre_visivel, percentil_minimo_usuarios: param.percentil_minimo_usuarios },
  }

  // Bloco de equipe: só gestor/dono (vendedor nunca recebe, nem na visão Eu).
  const equipe = gestor ? (() => {
    const media = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null
    const pessoas = todos.map(t => {
      const ind = t.h.indicadores as { atividade: { hoje: number; meta: number }; resposta: { aguardando_agora?: number }; follow_up: { pct_no_prazo: number | null } }
      return {
        usuario_id: t.id, nome: t.nome, score: t.h.comparativo.score, faixa: t.h.comparativo.faixa, esperado: t.h.comparativo.esperado,
        atrasadas: t.h.carga.atrasadas, aguardando: ind.resposta.aguardando_agora ?? 0,
        // Números do dia e os 6 eixos (só gestor/dono recebem; nunca vira ranking para a equipe).
        acoes_hoje: ind.atividade.hoje, meta_dia: ind.atividade.meta, fila: t.h.fila_hoje.length, pendencias: t.h.carga.total, eixos: t.h.eixos,
      }
    }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
    const soma = (f: (p: typeof pessoas[number]) => number) => pessoas.reduce((x, p) => x + f(p), 0)
    return {
      media, esperado: 75, pessoas, em_risco: pessoas.filter(p => p.score != null && p.score < 50).length,
      totais: { acoes_hoje: soma(p => p.acoes_hoje), meta_dia: soma(p => p.meta_dia), atrasadas: soma(p => p.atrasadas), aguardando: soma(p => p.aguardando), fila: soma(p => p.fila), pendencias: soma(p => p.pendencias), pessoas: pessoas.length },
    }
  })() : undefined

  if (visao === 'equipe') {
    // A mesma home completa, calculada com a produção da equipe inteira (só gestor e dono chegam aqui).
    const t = calcularPessoa(dados, EQUIPE)
    const histT = await historicoDaPessoa(u.sub, chaveEquipe(u.sub), agora, t).catch(() => null)
    return {
      status: 200,
      corpo: {
        ...base,
        pessoa: t.pessoa,
        config: t.config,
        comparativo: { ...t.comparativo, delta_semana: histT?.deltaSemana ?? null, percentil: null },
        eixos: t.eixos,
        eixos_sem_amostra: t.eixosSemAmostra,
        insights: insights(t),
        fila_hoje: t.fila_hoje,
        proximos: t.proximos,
        carga: t.carga,
        indicadores: { ...t.indicadores, tendencia: histT?.tendencia ?? { sem_historico: true }, mudanca_semana: histT?.mudanca ?? { sem_historico: true } },
        equipe,
      },
    }
  }

  if (!alvo) {
    // Dono sem cadastro de vendedor: não há produção própria; a tela abre na visão Equipe.
    return { status: 200, corpo: { ...base, ...(equipe ? { equipe } : {}), sem_producao_propria: true, mensagem: gestor ? 'Você não tem leads em seu nome. Abra a visão Equipe.' : 'Seu login não está ligado a um vendedor.' } }
  }
  const h = todos.find(t => t.id === alvo)?.h ?? calcularPessoa(dados, alvo)
  const hist = await historicoDaPessoa(u.sub, alvo, agora, h).catch(() => null)
  return {
    status: 200,
    corpo: {
      ...base,
      pessoa: h.pessoa,
      config: h.config,
      comparativo: { ...h.comparativo, delta_semana: hist?.deltaSemana ?? null, percentil: param.percentil_ativo && h.comparativo.score != null ? F.percentil(h.comparativo.score, scores, param.percentil_minimo_usuarios) : null },
      eixos: h.eixos,
      eixos_sem_amostra: h.eixosSemAmostra,
      insights: insights(h),
      fila_hoje: h.fila_hoje,
      proximos: h.proximos,
      carga: h.carga,
      indicadores: {
        ...h.indicadores,
        tendencia: hist?.tendencia ?? { sem_historico: true },
        mudanca_semana: hist?.mudanca ?? { sem_historico: true },
      },
      ...(equipe ? { equipe } : {}),
    },
  }
}

router.get('/home', requireProLaboreAuth, async (req: Request, res: Response) => {
  const u = req.proLaboreUser!
  if (u.papel === 'SOCIAL_MEDIA') { res.status(403).json({ error: 'A home de produção é da equipe comercial' }); return }
  const r = await montarHome(u, { visao: req.query.visao, usuario_id: req.query.usuario_id })
  res.status(r.status).json(r.corpo)
})

// ---------- Concluir na fila (sem sair da home): executa e devolve o delta ----------
const concluirSchema = z.discriminatedUnion('origem', [
  z.object({ origem: z.literal('follow'), id: z.string().min(1), resultado: z.string().trim().min(2, 'Diga como foi').max(1000) }),
  z.object({ origem: z.literal('ligacao'), id: z.string().min(1), registro: registroLigacaoSchema }),
])
type Retrato = { atividade_hoje: number; follow_up_pct: number | null; score: number | null; fila: number; atrasadas: number }
const retrato = (c: { indicadores?: unknown; comparativo?: unknown; fila_hoje?: unknown; carga?: unknown } | null): Retrato | null => {
  if (!c?.indicadores) return null
  const ind = c.indicadores as { atividade: { hoje: number }; follow_up: { pct_no_prazo: number | null } }
  return { atividade_hoje: ind.atividade.hoje, follow_up_pct: ind.follow_up.pct_no_prazo, score: (c.comparativo as { score: number | null }).score, fila: (c.fila_hoje as unknown[]).length, atrasadas: (c.carga as { atrasadas: number }).atrasadas }
}

router.post('/home/fila/concluir', requireProLaboreAuth, requireModulo('crm', 'EDITAR'), async (req: Request, res: Response) => {
  const u = req.proLaboreUser!
  if (u.papel === 'SOCIAL_MEDIA') { res.status(403).json({ error: 'A home de produção é da equipe comercial' }); return }
  const p = concluirSchema.safeParse(req.body)
  if (!p.success) { res.status(400).json({ error: p.error.issues[0].message }); return }
  const antes = retrato((await montarHome(u, { visao: 'eu' })).corpo as never)
  const quem = { id: u.vendedorId ?? u.sub, nome: u.nome ?? null }
  if (p.data.origem === 'follow') {
    // Mesmo escopo da janela do follow: o vendedor só alcança os follows dos próprios leads.
    const atual = await prisma.leadFollow.findFirst({ where: { id: p.data.id, lead: { ...leadWhereBase(req) } }, include: { lead: { select: { id: true, usuarioId: true, vendedorId: true } } } })
    if (!atual) { res.status(404).json({ error: 'Follow não encontrado' }); return }
    if (atual.status !== 'PENDENTE') { res.status(409).json({ error: 'Este follow já foi encerrado.' }); return }
    await encerrarFollow(atual, { status: 'FEITO', resultado: p.data.resultado }, quem.nome, { id: true })
  } else {
    const l = await prisma.ligacaoTarefa.findFirst({ where: { id: p.data.id, lead: { ...leadWhereBase(req) } }, include: { lead: { select: { id: true, vendedorId: true } } } })
    if (!l) { res.status(404).json({ error: 'Ligação não encontrada' }); return }
    if (l.status !== 'PENDENTE') { res.status(409).json({ error: 'Esta ligação já foi registrada.' }); return }
    await registrarLigacao(l, p.data.registro, quem, new Date(), { id: true })
  }
  const depois = await montarHome(u, { visao: 'eu' })
  const d = retrato(depois.corpo as never)
  const par = <K extends keyof Retrato>(k: K) => ({ antes: antes?.[k] ?? null, depois: d?.[k] ?? null })
  res.json({
    ok: true,
    delta: antes && d ? { atividade_hoje: par('atividade_hoje'), follow_up_pct: par('follow_up_pct'), score: par('score'), fila: par('fila'), atrasadas: par('atrasadas') } : null,
    home: depois.corpo,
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
