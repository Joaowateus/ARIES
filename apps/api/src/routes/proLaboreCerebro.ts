// Segundo Cérebro · Fase 1 — leitura da memória única (afirmações) e sincronização sob pedido.
// Toda leitura passa pela mesma regra de quem vê dos aprendizados da Central Ultron (podeVerAfirmacao):
// o servidor filtra; a tela nunca recebe o que a pessoa não pode ver.
import { Router, type Request, type Response } from 'express'
import { baseSessao } from './proLaboreMusePessoal'
import { lerEpisodios, sincronizarEpisodios } from '../lib/cerebroEpisodios'
import { lerPesquisa, pesquisarAgora } from '../lib/cerebroPesquisa'
import { lerMetodologia, pensarMetodologia } from '../lib/cerebroEstudoUse'
import { aprovarGrupo, lerConhecimento } from '../lib/cerebroConhecimento'
import { desempatar, marcarRelatorioLido, relatorioAutonomia, reverterConsenso } from '../lib/autonomiaAgentes'
import { lerMetas, rejeitarMeta, cadastrarBigMetaPeloDono, cadastrarMicrometaPeloDono, pessoasParaMetas } from '../lib/cerebroMetas'
import { decidirQuestionamento, lerQuestionamentos } from '../lib/cerebroQuestionamento'
import { marcarRelatorioDoUltronLido, relatoriosDoUltron } from '../lib/cerebroRelatorio'
import { acompanharDecisao, desligarContexto01, lerNucleo01, ligarContexto01, reverDecisao } from '../lib/cerebroNucleo01'
import { aplicarCalibragem05, concluir05, gerarCalibragem05, lerNucleo05 } from '../lib/cerebroNucleo05'
import { concluir04, gerarProposta04, lerNucleo04, marcarAplicada04 } from '../lib/cerebroNucleo04'
import { concluirExperimento02, gerarPacote02, iniciarExperimento02, lerNucleo02, reverterPacote02 } from '../lib/cerebroNucleo02'
import { concluirExperimento, gerarPacote, iniciarExperimento, lerNucleo, reverterPacoteAtivo } from '../lib/cerebroNucleo'
import { TIPOS_ENSINO, ensinar, resolverEnsino, type TipoEnsino } from '../lib/cerebroEnsinamentos'
import { ESTADOS, TIPOS, ErroCerebro, decidirAfirmacao, lerAfirmacao, lerMemoria, sincronizarConta } from '../lib/cerebroMemoria'
import { pulsoDosNervos } from '../lib/cerebroNervos'
import { lerEstrutura } from '../lib/cerebroEstrutura'
import { lerLaboratorio } from '../lib/cerebroPD'
import { lerVitrine } from '../lib/cerebroOfertas'
import { lerAquisicao } from '../lib/cerebroMarketing'
import { lerComercial } from '../lib/cerebroComercial'
import { lerRetencao } from '../lib/cerebroRetencao'
import { lerOperacao } from '../lib/cerebroProcessos'
import { lerControladoria } from '../lib/cerebroControladoria'
import { lerPessoas } from '../lib/cerebroPessoas'
import { lerTecnologia } from '../lib/cerebroTecnologia'
import { lerDados } from '../lib/cerebroDados'
import { lerGovernanca } from '../lib/cerebroGovernanca'
import { arquivarAnotacao, conectarAnotacao, criarAnotacao, listarAnotacoes } from '../lib/cerebroAnotacoes'

const router = Router()
const texto = (v: unknown, max = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

router.get('/cerebro/memoria', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const tipo = texto(req.query.tipo, 20), estado = texto(req.query.estado, 30)
  if (tipo && !(TIPOS as readonly string[]).includes(tipo)) { res.status(400).json({ error: 'Tipo desconhecido' }); return }
  if (estado && !(ESTADOS as readonly string[]).includes(estado)) { res.status(400).json({ error: 'Estado desconhecido' }); return }
  const limite = Math.max(1, Math.min(100, Number(req.query.limite) || 30))
  res.json(await lerMemoria(c.usuarioId, c.papel, c.pessoa, { q: texto(req.query.q), tipo, estado, limite }))
})

router.get('/cerebro/memoria/:id', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const a = await lerAfirmacao(c.usuarioId, c.papel, c.pessoa, String(req.params.id))
  if (!a) { res.status(404).json({ error: 'Não encontrada' }); return }
  res.json(a)
})

// Fase 2: o dono aprova ou rejeita uma ficha de conhecimento externo (nada é apagado; tudo vira versão).
router.post('/cerebro/memoria/:id/decidir', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const decisao = req.body?.decisao
  if (decisao !== 'APROVAR' && decisao !== 'REJEITAR') { res.status(400).json({ error: 'Decisão deve ser APROVAR ou REJEITAR' }); return }
  try { res.json(await decidirAfirmacao(c.usuarioId, c.papel, c.pessoa, String(req.params.id), decisao, texto(req.body?.motivo, 300))) }
  catch (e) { if (e instanceof ErroCerebro) { res.status(e.status).json({ error: e.message }); return } throw e }
})

// Fase 3: o dono ensina o ARIES (vira afirmação na hora, com tipo, conflitos e pergunta quando há dúvida).
const falha = (res: Response, e: unknown) => { if (e instanceof ErroCerebro) { res.status(e.status).json({ error: e.message }); return } throw e }
router.post('/cerebro/ensinamentos', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const tipo = req.body?.tipo
  if (tipo !== 'CLASSIFICAR' && !(TIPOS_ENSINO as readonly string[]).includes(tipo)) { res.status(400).json({ error: 'Tipo deve ser ENSINAMENTO, DECISAO, PREFERENCIA, HIPOTESE ou CLASSIFICAR' }); return }
  const texto = typeof req.body?.texto === 'string' ? req.body.texto.slice(0, 2000) : ''
  try { res.json(await ensinar(c.usuarioId, c.papel, c.pessoa, { texto, tipo: tipo as TipoEnsino | 'CLASSIFICAR', privado: req.body?.privado === true })) } catch (e) { falha(res, e) }
})
// Anotações do João conectadas a departamento (28/12): a aba móvel do cérebro salva
// informação nova/branca (RECEBIDA) no destino escolhido; absorção é o ciclo seguinte.
router.post('/cerebro/anotacoes', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.status(201).json(await criarAnotacao(c.usuarioId, c.papel, c.pessoa, { titulo: req.body?.titulo, texto: req.body?.texto, destinos: req.body?.destinos })) }
  catch (e) { falha(res, e) }
})
router.get('/cerebro/anotacoes', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await listarAnotacoes(c.usuarioId, c.papel, Number(req.query.limite) || 12)) }
  catch (e) { falha(res, e) }
})
// Filamento arrastado pelo dono: conecta a anotação já salva a outro departamento.
router.post('/cerebro/anotacoes/:grupo/conectar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await conectarAnotacao(c.usuarioId, c.papel, c.pessoa, String(req.params.grupo), req.body?.destino)) }
  catch (e) { falha(res, e) }
})
router.post('/cerebro/anotacoes/:grupo/arquivar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await arquivarAnotacao(c.usuarioId, c.papel, String(req.params.grupo))) }
  catch (e) { falha(res, e) }
})
router.post('/cerebro/ensinamentos/:id/resolver', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const acao = req.body?.acao
  if (acao !== undefined && !['MANTER_AMBAS', 'SUBSTITUI', 'DESCARTAR'].includes(acao)) { res.status(400).json({ error: 'Ação inválida' }); return }
  const tipo = req.body?.tipo
  if (tipo !== undefined && !(TIPOS_ENSINO as readonly string[]).includes(tipo)) { res.status(400).json({ error: 'Tipo inválido' }); return }
  try { res.json(await resolverEnsino(c.usuarioId, c.papel, c.pessoa, String(req.params.id), { tipo, acao })) } catch (e) { falha(res, e) }
})

// Só o dono pede a sincronização na hora (a rotina da hora já faz sozinha).
router.post('/cerebro/memoria/sincronizar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  if (c.papel !== 'DONO') { res.status(403).json({ error: 'Só o dono sincroniza a memória.' }); return }
  const memoria = await sincronizarConta(c.usuarioId)
  res.json({ ...memoria, ...(await sincronizarEpisodios(c.usuarioId)) })
})

// Fase 5: núcleo piloto 03 (fichas, pacotes, testes fixos, experimento, distribuir/reverter).
router.get('/cerebro/nucleo', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerNucleo(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo/pacotes', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const criterio = req.body?.criterio === 'BASE_ATUAL' ? 'BASE_ATUAL' : 'SEM_BAIXO_DESEMPENHO'
  try { res.json(await gerarPacote(c.usuarioId, c.papel, c.pessoa, criterio)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo/experimentos', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const grupo = Array.isArray(req.body?.grupo) ? req.body.grupo.filter((x: unknown): x is string => typeof x === 'string').slice(0, 50) : []
  try { res.json(await iniciarExperimento(c.usuarioId, c.papel, c.pessoa, { pacoteId: String(req.body?.pacoteId ?? ''), grupo, dias: Number(req.body?.dias) || 14 })) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo/experimentos/:id/concluir', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const decisao = req.body?.decisao
  if (decisao !== 'DISTRIBUIR' && decisao !== 'REVERTER') { res.status(400).json({ error: 'Decisão deve ser DISTRIBUIR ou REVERTER' }); return }
  try { res.json(await concluirExperimento(c.usuarioId, c.papel, c.pessoa, String(req.params.id), decisao)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo/pacotes/reverter', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await reverterPacoteAtivo(c.usuarioId, c.papel, c.pessoa)) } catch (e) { falha(res, e) }
})

// Fase 7: núcleo 02 Marketing & Aquisição (diretrizes aprovadas na IA do Social Media, experimento antes × depois).
router.get('/cerebro/nucleo02', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerNucleo02(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo02/pacotes', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await gerarPacote02(c.usuarioId, c.papel, c.pessoa)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo02/experimentos', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await iniciarExperimento02(c.usuarioId, c.papel, c.pessoa, { pacoteId: String(req.body?.pacoteId ?? ''), dias: Number(req.body?.dias) || 14 })) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo02/experimentos/:id/concluir', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const decisao = req.body?.decisao
  if (decisao !== 'DISTRIBUIR' && decisao !== 'REVERTER') { res.status(400).json({ error: 'Decisão deve ser DISTRIBUIR ou REVERTER' }); return }
  try { res.json(await concluirExperimento02(c.usuarioId, c.papel, c.pessoa, String(req.params.id), decisao)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo02/pacotes/reverter', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await reverterPacote02(c.usuarioId, c.papel, c.pessoa)) } catch (e) { falha(res, e) }
})

// Fase 7: núcleo 04 Operações (o Cérebro propõe; a mudança no resgate é aplicada pelo João na Reativação).
router.get('/cerebro/nucleo04', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerNucleo04(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo04/propostas', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await gerarProposta04(c.usuarioId, c.papel, c.pessoa)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo04/propostas/:id/aplicada', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await marcarAplicada04(c.usuarioId, c.papel, c.pessoa, { pacoteId: String(req.params.id), oQueMudou: String(req.body?.oQueMudou ?? ''), dias: Number(req.body?.dias) || 30 })) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo04/medicoes/:id/concluir', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const decisao = req.body?.decisao
  if (decisao !== 'MANTER' && decisao !== 'DESFAZER') { res.status(400).json({ error: 'Decisão deve ser MANTER ou DESFAZER' }); return }
  try { res.json(await concluir04(c.usuarioId, c.papel, c.pessoa, String(req.params.id), decisao)) } catch (e) { falha(res, e) }
})

// Fase 7: núcleo 05 Gestão (calibragem do motor de recomendações, aplicada e revertida só pelo dono).
router.get('/cerebro/nucleo05', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerNucleo05(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo05/calibragens', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await gerarCalibragem05(c.usuarioId, c.papel, c.pessoa)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo05/calibragens/:id/aplicar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await aplicarCalibragem05(c.usuarioId, c.papel, c.pessoa, req.proLaboreUser!.sub, { pacoteId: String(req.params.id), dias: Number(req.body?.dias) || 30 })) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo05/medicoes/:id/concluir', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const decisao = req.body?.decisao
  if (decisao !== 'MANTER' && decisao !== 'REVERTER') { res.status(400).json({ error: 'Decisão deve ser MANTER ou REVERTER' }); return }
  try { res.json(await concluir05(c.usuarioId, c.papel, c.pessoa, req.proLaboreUser!.sub, String(req.params.id), decisao)) } catch (e) { falha(res, e) }
})

// Fase 7: núcleo 01 Estratégia (diário de decisões; decisões vigentes na leitura executiva).
router.get('/cerebro/nucleo01', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerNucleo01(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo01/decisoes/:id/acompanhar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await acompanharDecisao(c.usuarioId, c.papel, c.pessoa, { afirmacaoId: String(req.params.id), metrica: String(req.body?.metrica ?? ''), diasRevisao: Number(req.body?.diasRevisao) || 60 })) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo01/acompanhamentos/:id/rever', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  const decisao = req.body?.decisao
  if (decisao !== 'MANTER' && decisao !== 'REVER') { res.status(400).json({ error: 'Decisão deve ser MANTER ou REVER' }); return }
  try { res.json(await reverDecisao(c.usuarioId, c.papel, c.pessoa, String(req.params.id), decisao, String(req.body?.nota ?? ''))) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo01/leitura/ligar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await ligarContexto01(c.usuarioId, c.papel, c.pessoa)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/nucleo01/leitura/desligar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await desligarContexto01(c.usuarioId, c.papel, c.pessoa)) } catch (e) { falha(res, e) }
})

// Fase 6: pesquisa permanente (pauta de lacunas medidas, agente pesquisador, evolução mês a mês).
router.get('/cerebro/pesquisa', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerPesquisa(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/pesquisa/:chave/pesquisar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await pesquisarAgora(c.usuarioId, c.papel, c.pessoa, String(req.params.chave))) } catch (e) { falha(res, e) }
})

// Todo o conhecimento do cérebro agrupado (25/12): o centro mostra só o cérebro. Quem vê o quê segue a regra de cada afirmação.
router.get('/cerebro/conhecimento', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  res.json(await lerConhecimento(c.usuarioId, c.papel, c.pessoa))
})
// O dono aprova de uma vez o que espera aprovação num grupo (cada ficha ganha a sua versão; nada é apagado).
router.post('/cerebro/conhecimento/aprovar-grupo', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await aprovarGrupo(c.usuarioId, c.papel, c.pessoa, texto(req.body?.grupo, 80) ?? '')) } catch (e) { falha(res, e) }
})

// Autonomia dos agentes (Etapa 1, 25/12): o João recebe o relatório do que Ultron e Claude fizeram por consenso,
// dá a palavra final nas divergências e pode reverter qualquer consenso aplicado (volta ao estado anterior, com versão).
router.get('/cerebro/autonomia', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await relatorioAutonomia(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/autonomia/lido', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await marcarRelatorioLido(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/autonomia/:id/desempatar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await desempatar(c.usuarioId, c.papel, c.pessoa, String(req.params.id), req.body?.decisao, req.body?.motivo)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/autonomia/:id/reverter', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  if (c.papel !== 'DONO') { res.status(403).json({ error: 'Só o dono reverte pela tela.' }); return }
  try { res.json(await reverterConsenso(String(req.params.id), { tipo: 'DONO', nome: 'João' }, c.usuarioId, { motivo: req.body?.motivo, metrica: req.body?.metrica })) } catch (e) { falha(res, e) }
})

// Big Meta e micrometas (Etapa 3, 25/12): a gestão lê a árvore do mês com o número real de cada etapa e onde a
// conta não fechou; o dono tem a palavra final (rejeita qualquer meta; o que estava amarrado nela perde a base).
router.get('/cerebro/metas', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  if (c.papel !== 'DONO' && c.papel !== 'SUPERVISOR') { res.status(403).json({ error: 'As metas do cérebro são lidas pela gestão.' }); return }
  res.json(await lerMetas(c.usuarioId))
})
// 01 Estratégia (29/12): o João cadastra e edita a Big Meta e as micrometas na tela (só o dono).
router.post('/cerebro/metas/big', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.status(201).json(await cadastrarBigMetaPeloDono(c.usuarioId, c.papel, req.body ?? {})) } catch (e) { falha(res, e) }
})
router.post('/cerebro/metas/micro', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.status(201).json(await cadastrarMicrometaPeloDono(c.usuarioId, c.papel, req.body ?? {})) } catch (e) { falha(res, e) }
})
router.get('/cerebro/metas/pessoas', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  if (c.papel !== 'DONO') { res.status(403).json({ error: 'Só o dono.' }); return }
  res.json({ pessoas: await pessoasParaMetas(c.usuarioId) })
})
router.post('/cerebro/metas/:id/rejeitar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await rejeitarMeta(c.usuarioId, c.papel, c.pessoa, String(req.params.id), req.body?.motivo)) } catch (e) { falha(res, e) }
})

// Relatório dos agentes explicado pelo Ultron (Etapa 5, 25/12): o dono lê o que o Ultron já explicou.
router.get('/cerebro/relatorios-ultron', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await relatoriosDoUltron(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Sistemas nervosos (Etapa 6, 25/12): o pulso de guardar, aprender, ensinar, buscar, melhorar e retroalimentar (só o dono).
router.get('/cerebro/nervos', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await pulsoDosNervos(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Estrutura dos 12 departamentos (28/12): 3 níveis, os 12 com estado calculado, indicador, entidades e fichas (só o dono).
router.get('/cerebro/estrutura', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerEstrutura(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 02 · P&D (28/12): o laboratório com todos os experimentos e as melhorias até o resultado (só o dono).
router.get('/cerebro/pd', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerLaboratorio(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 03 · Ofertas (28/12): a vitrine com o estoque e as propostas, sem valor em R$ (só o dono).
router.get('/cerebro/ofertas', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerVitrine(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 04 · Marketing (28/12): leads por origem, qualificação, custo por lead qualificado (só o dono).
router.get('/cerebro/marketing', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerAquisicao(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 05 · Comercial e Vendas com a ramificação CRM (28/12): funil, gargalo, perdas com motivo, leads parados.
router.get('/cerebro/comercial', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerComercial(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 06 · Experiência, Atendimento e Retenção (28/12): pós-venda, indicação e recompra.
router.get('/cerebro/retencao', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerRetencao(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 07 · Operações e Processos (28/12): onde o processo da venda até a entrega trava.
router.get('/cerebro/operacao-processos', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerOperacao(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 08 · Financeiro e Controladoria (28/12): a venda fecha na conta? Valores em R$ só para o dono.
router.get('/cerebro/controladoria', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerControladoria(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 09 · Pessoas (28/12): ritmo de cada vendedor na própria meta, ausências e ocorrências em aberto.
router.get('/cerebro/pessoas', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerPessoas(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 10 · Tecnologia (28/12): falhas de automação, fila, robô, sessões do WhatsApp e o banco como base.
router.get('/cerebro/tecnologia', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerTecnologia(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 11 · Dados (28/12): divergências, teste diário entre telas, erro da previsão, dicionário e detectores.
router.get('/cerebro/dados', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerDados(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
// Departamento 12 · Governança (29/12): travas de RLS, opt-out e faixa de autonomia, e o que pode virar violação.
router.get('/cerebro/governanca', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerGovernanca(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/relatorios-ultron/:id/lido', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await marcarRelatorioDoUltronLido(c.usuarioId, c.papel, String(req.params.id))) } catch (e) { falha(res, e) }
})

// Questionamento entre departamentos (Etapa 4, 25/12): a gestão lê as falas com número e onde o número não fechou;
// a palavra final é do dono.
router.get('/cerebro/questionamentos', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  if (c.papel !== 'DONO' && c.papel !== 'SUPERVISOR') { res.status(403).json({ error: 'Os questionamentos são lidos pela gestão.' }); return }
  res.json(await lerQuestionamentos(c.usuarioId))
})
router.post('/cerebro/questionamentos/:id/decidir', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await decidirQuestionamento(c.usuarioId, c.papel, c.pessoa, String(req.params.id), req.body?.decisao)) } catch (e) { falha(res, e) }
})

// Metodologia USE (24/12): o cérebro estuda a metodologia contra os números da loja (só leitura; só o dono).
router.get('/cerebro/metodologia', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.json(await lerMetodologia(c.usuarioId, c.papel)) } catch (e) { falha(res, e) }
})
router.post('/cerebro/metodologia/pensar', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  try { res.status(201).json(await pensarMetodologia(c.usuarioId, c.papel, c.pessoa)) } catch (e) { falha(res, e) }
})

// Fase 4: episódios (atuações com resultado medido) e a cobertura; vendedor vê só as próprias conversas.
router.get('/cerebro/episodios', ...baseSessao, async (req: Request, res: Response) => {
  const c = req.museSessao!
  res.json(await lerEpisodios(c.usuarioId, c.papel, c.pessoa))
})

export default router
