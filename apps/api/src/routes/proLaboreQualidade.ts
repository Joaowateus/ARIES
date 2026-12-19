// PDF 02 · 4.8 Saúde dos dados (correções pendentes, com filtro por
// responsável e por tipo de problema), correção orientada no registro e a
// matriz de ações (4.7) para consulta.
import { Router, Request, Response } from 'express'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { requireProLaboreAuth, requireDonoOuSupervisor } from '../middleware/authProLabore'
import { requireModulo } from '../lib/acessos'
import { leadWhereBase } from '../lib/escopoLead'
import { REGRAS, avaliar } from '../lib/qualidade'
import { ACOES, perfilDe } from '../lib/matrizAcoes'
import { aceitePdf02 } from '../lib/aceitePdf02'
import { TABELAS_AUDITADAS, TABELAS_DA_EQUIPE, trilha } from '../lib/trilhaAuditoria'
import { requireDono } from '../middleware/authProLabore'
import { etapaEfetiva, pendenciasDaVenda, filaMutirao } from '../lib/vendasCrmQualidade'

const router = Router()
const vejaEquipe = (req: Request) => ['DONO', 'SUPERVISOR'].includes(req.proLaboreUser!.papel)
const eu = (req: Request) => req.proLaboreUser!.vendedorId ?? req.proLaboreUser!.sub

router.get('/qualidade/correcoes', requireProLaboreAuth, async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const { responsavelId, regra } = req.query
  const status = req.query.status === 'RESOLVIDA' ? 'RESOLVIDA' : 'ABERTA'
  const where = {
    usuarioId, status,
    ...(vejaEquipe(req) ? (typeof responsavelId === 'string' && responsavelId ? { responsavelId } : {}) : { responsavelId: eu(req) }),
    ...(typeof regra === 'string' && regra ? { regra } : {}),
  }
  const [itens, porRegra, porResp] = await Promise.all([
    prisma.correcaoPendente.findMany({ where, orderBy: { criadaEm: 'desc' }, take: 300 }),
    prisma.correcaoPendente.groupBy({ by: ['regra'], where: { usuarioId, status: 'ABERTA', ...(vejaEquipe(req) ? {} : { responsavelId: eu(req) }) }, _count: true }),
    vejaEquipe(req) ? prisma.correcaoPendente.groupBy({ by: ['responsavelId'], where: { usuarioId, status: 'ABERTA' }, _count: true }) : Promise.resolve([]),
  ])
  const leads = await prisma.lead.findMany({ where: { id: { in: itens.map(i => i.leadId).filter((x): x is string => !!x) } }, select: { id: true, nomeCliente: true } })
  const nome = new Map(leads.map(l => [l.id, l.nomeCliente]))
  const pessoas = await prisma.vendedor.findMany({ where: { usuarioId }, select: { id: true, nome: true } })
  const nomePessoa = (id: string | null) => (id === usuarioId ? 'Dono' : pessoas.find(p => p.id === id)?.nome ?? '—')
  res.json({
    regras: REGRAS,
    porRegra: Object.fromEntries(porRegra.map(r => [r.regra, r._count])),
    porResponsavel: porResp.map(r => ({ responsavelId: r.responsavelId, nome: nomePessoa(r.responsavelId), total: r._count })),
    itens: itens.map(i => ({ ...i, lead: i.leadId ? nome.get(i.leadId) ?? null : null, responsavel: nomePessoa(i.responsavelId), problema: REGRAS[i.regra]?.nome ?? i.regra })),
  })
})

// Reavaliar agora (dono e supervisor; o cron faz isso todo dia).
router.post('/qualidade/avaliar', requireProLaboreAuth, requireDonoOuSupervisor, async (req: Request, res: Response) => {
  res.json(await avaliar(req.proLaboreUser!.sub))
})

// No registro: o que falta corrigir neste lead (e nas atividades dele).
router.get('/qualidade/leads/:id', requireProLaboreAuth, requireModulo('crm', 'VER'), async (req: Request, res: Response) => {
  const lead = await prisma.lead.findFirst({ where: { id: String(req.params.id), ...leadWhereBase(req) }, select: { id: true } })
  if (!lead) { res.status(404).json({ error: 'Oportunidade não encontrada' }); return }
  const [conf, correcoes] = await Promise.all([
    prisma.confiabilidade.findUnique({ where: { registroTabela_registroId: { registroTabela: 'pro_labore_leads', registroId: lead.id } } }),
    prisma.correcaoPendente.findMany({ where: { leadId: lead.id, status: 'ABERTA' }, orderBy: { criadaEm: 'asc' } }),
  ])
  res.json({ classificacao: conf?.classificacao ?? 'CONFIRMADO', correcoes: correcoes.map(c => ({ ...c, problema: REGRAS[c.regra]?.nome ?? c.regra })) })
})

// Correção orientada da origem (lead com origem incompleta): a lista fechada. Origem confirmada não muda (o banco garante).
const origemSchema = z.object({ origemLista: z.enum(['INDICACAO', 'LOJA_FISICA', 'RETORNO_ESPONTANEO']) })
router.put('/qualidade/leads/:id/origem', requireProLaboreAuth, requireModulo('crm', 'EDITAR'), async (req: Request, res: Response) => {
  const p = origemSchema.safeParse(req.body)
  if (!p.success) { res.status(400).json({ error: 'Escolha a origem' }); return }
  const lead = await prisma.lead.findFirst({ where: { id: String(req.params.id), ...leadWhereBase(req) }, select: { id: true, origemConfiabilidade: true } })
  if (!lead) { res.status(404).json({ error: 'Oportunidade não encontrada' }); return }
  if (lead.origemConfiabilidade === 'CONFIRMADO') { res.status(409).json({ error: 'A origem já está confirmada e não muda' }); return }
  await prisma.lead.update({ where: { id: lead.id }, data: { origemLista: p.data.origemLista } })
  await avaliar(req.proLaboreUser!.sub)
  const l = await prisma.lead.findUnique({ where: { id: lead.id }, select: { origemTipo: true, origemLista: true, origemConfiabilidade: true } })
  res.json(l)
})

// Matriz de ações (4.7), para consulta em Configurações.
router.get('/qualidade/matriz', requireProLaboreAuth, async (req: Request, res: Response) => {
  res.json({ meuPerfil: perfilDe(req.proLaboreUser!), acoes: Object.entries(ACOES).map(([chave, a]) => ({ chave, ...a })) })
})

// Trilha de auditoria (4.7 "ver a auditoria"): dono vê tudo; supervisor, a da equipe.
router.get('/auditoria/eventos', requireProLaboreAuth, requireDonoOuSupervisor, async (req: Request, res: Response) => {
  const papel = req.proLaboreUser!.papel
  const q = req.query
  const dia = (v: unknown, fim = false) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(new Date(`${v}T03:00:00.000Z`).getTime() + (fim ? 86_400_000 : 0)) : undefined)
  const itens = await trilha(req.proLaboreUser!.sub, papel, {
    tabela: typeof q.tabela === 'string' && q.tabela ? q.tabela : undefined,
    registroId: typeof q.registroId === 'string' && q.registroId ? q.registroId : undefined,
    autorId: typeof q.autorId === 'string' && q.autorId ? q.autorId : undefined,
    desde: dia(q.desde), ate: dia(q.ate, true),
  })
  const tabelas = papel === 'DONO' ? Object.keys(TABELAS_AUDITADAS) : TABELAS_DA_EQUIPE
  res.json({ tabelas: tabelas.map(t => ({ chave: t, nome: TABELAS_AUDITADAS[t] })), itens })
})

// PDF 02 · seção 9: teste de aceite calculado na produção (só o dono).
router.get('/qualidade/aceite-pdf02', requireProLaboreAuth, requireDono, async (req: Request, res: Response) => {
  res.json(await aceitePdf02(req.proLaboreUser!.sub))
})


// Item 6 auditoria 19/12/2026: resumo vendas/CRM com etapa efetiva e
// pendências por campo mínimo. Só leitura; nada é preenchido ou enviado.
router.get('/qualidade/vendas-crm', requireProLaboreAuth, requireDonoOuSupervisor, async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const ano = Number(req.query.ano) || new Date().getUTCFullYear()
  const [vendas, leads] = await Promise.all([
    prisma.venda.findMany({
      where: { usuarioId, situacao: 'CONFIRMADA', data: { gte: new Date(Date.UTC(ano, 0, 1)), lt: new Date(Date.UTC(ano + 1, 0, 1)) } },
      select: {
        id: true, situacao: true, vendedorId: true, motoId: true, modelo: true, cidade: true, origem: true,
        lead: { select: { etapa: true, estagio: true, modeloInteresse: true, origemTipo: true } },
        moto: { select: { modelo: true } },
      },
    }),
    prisma.lead.groupBy({ by: ['etapa', 'estagio'], where: { usuarioId }, _count: { _all: true } }),
  ])
  const pendencias: Record<string, number> = {}
  for (const v of vendas) for (const p of pendenciasDaVenda(v)) pendencias[p] = (pendencias[p] ?? 0) + 1
  const porEtapaEfetiva: Record<string, number> = {}
  for (const l of leads) {
    const e = etapaEfetiva({ etapa: l.etapa, estagio: l.estagio })
    porEtapaEfetiva[e] = (porEtapaEfetiva[e] ?? 0) + l._count._all
  }
  res.json({ ano, vendasConfirmadas: vendas.length, pendencias, porEtapaEfetiva })
})

// Mutirão de follows vencidos: fila priorizada por responsável com teto
// por dia. Preparação apenas — nenhum follow é reagendado, cancelado ou
// enviado por esta rota; follow de lead perdido/vendido vem em `encerrar`
// para decisão humana.
router.get('/qualidade/mutirao-follows', requireProLaboreAuth, async (req: Request, res: Response) => {
  const usuarioId = req.proLaboreUser!.sub
  const teto = Math.min(100, Math.max(1, Number(req.query.tetoPorDia) || 20))
  const follows = await prisma.leadFollow.findMany({
    where: {
      usuarioId, status: 'PENDENTE', agendadoPara: { lt: new Date() },
      ...(vejaEquipe(req) ? {} : { vendedorId: eu(req) }),
    },
    select: {
      id: true, leadId: true, vendedorId: true, agendadoPara: true, canal: true, tipo: true,
      lead: { select: { etapa: true, estagio: true, atualizadoEm: true, vendedorId: true } },
    },
    orderBy: { agendadoPara: 'asc' }, take: 2000,
  })
  const porResponsavel = new Map<string, typeof follows>()
  for (const f of follows) {
    const resp = f.vendedorId ?? f.lead.vendedorId ?? usuarioId
    porResponsavel.set(resp, [...(porResponsavel.get(resp) ?? []), f])
  }
  const pessoas = await prisma.vendedor.findMany({ where: { usuarioId }, select: { id: true, nome: true } })
  const nome = (id: string) => (id === usuarioId ? 'Dono' : pessoas.find(p => p.id === id)?.nome ?? '—')
  const resumo = (x: { follow: typeof follows[number]; diasVencido: number; pontos: number }) => ({
    followId: x.follow.id, leadId: x.follow.leadId, canal: x.follow.canal, tipo: x.follow.tipo,
    agendadoPara: x.follow.agendadoPara, diasVencido: x.diasVencido, pontos: x.pontos,
    etapaEfetiva: etapaEfetiva(x.follow.lead),
  })
  res.json({
    totalVencidos: follows.length, tetoPorDia: teto,
    responsaveis: [...porResponsavel.entries()].map(([responsavelId, lista]) => {
      const fila = filaMutirao(lista.map(f => ({
        ...f, etapa: f.lead.etapa, estagio: f.lead.estagio, atualizadoEm: f.lead.atualizadoEm,
      })), teto)
      return {
        responsavelId, nome: nome(responsavelId), total: fila.total,
        diasEstimados: fila.diasEstimados,
        atacarHoje: fila.atacarHoje.map(x => resumo({ ...x, follow: lista.find(f => f.id === x.follow.id)! })),
        atacarDepois: fila.atacarDepois.length,
        encerrar: fila.encerrar.map(x => resumo({ ...x, follow: lista.find(f => f.id === x.follow.id)! })),
      }
    }).sort((a, b) => b.total - a.total),
  })
})

export default router
