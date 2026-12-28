// Sistemas nervosos do cérebro (Etapa 6 do pacote do João, ligação de 25/12/2026).
//
// "Cérebro reservando, aprendendo, ensinando os agentes, buscando, melhorando, crescendo e se retroalimentando com
// conhecimento novo. Agentes solucionadores: estudar muito, aplicar, testar, revisar, melhorar, aprender e mandar o
// conhecimento pro cérebro."
//
// O ciclo, cada parte com número real:
//   guardar        → a memória única (afirmações aprovadas e esperando o OK);
//   aprender       → lições tiradas do resultado real (lib/cerebroLicoes.ts), esperando o OK do João;
//   ensinar        → o agente consulta o cérebro antes de agir e recebe só o que já é verdade (com as lições e o que
//                    não repetir), mascarado (P1);
//   buscar         → tema sem cobertura vira lacuna na pauta da pesquisa (Fase 6), que já pesquisa pela fila;
//   melhorar       → a proposta de consenso pode citar o estudo (consultaId) e a métrica de efeito;
//   retroalimentar → aos 30 dias o servidor mede o efeito sozinho, e o resultado volta como lição.
// Nada aqui aprova, apaga, gasta ou manda mensagem.
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { ErroCerebro, palavrasDaBusca } from './cerebroMemoria'
import { cartas } from './cerebroCartas'
import { mascararSensivel } from './mascarar'
import { DIAS_PARA_MEDIR, ORIGEM_LICOES } from './cerebroLicoes'
import type { Agente } from './filaPensamento'

const DIA = 86_400_000
const APROVADOS = ['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO']
const ESPERANDO = ['RECEBIDA', 'INVESTIGADA']
/** Lições que dizem o que não repetir (palavra-chave gravada na lição). */
const NAO_REPETIR = ['nao-repetir', 'piorou-aplicada', 'sem-efeito']
export const VALIDADE_ESTUDO_DIAS = 14
const corta = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t)

/** Quantas palavras do tema aparecem no texto (puro; testado). */
export function pontos(termos: string[], a: { enunciado: string; explicacao: string | null; palavrasChave: string[] }): number {
  const e = a.enunciado.toLowerCase(), x = (a.explicacao ?? '').toLowerCase()
  return termos.reduce((s, t) => s + (e.includes(t) ? 2 : 0) + (x.includes(t) ? 1 : 0) + (a.palavrasChave.includes(t) ? 1 : 0), 0)
}

/**
 * Ensinar o agente: antes de agir, o agente pergunta ao cérebro sobre um tema e recebe o que já é verdade (aprovado),
 * as lições do resultado real e o que não repetir, com a carta do departamento como norte. Fica registrado. Sem
 * cobertura, o tema entra na pauta da pesquisa.
 */
export async function ensinarAgente(agente: Agente, corpo: Record<string, unknown>, agora = new Date()) {
  const usuarioId = String(corpo.usuarioId ?? '').trim()
  if (!usuarioId || !(await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } }))) throw new ErroCerebro(404, 'Conta não encontrada (usuarioId).')
  const tema = mascararSensivel(String(corpo.tema ?? '').replace(/\s+/g, ' ').trim())
  if (tema.length < 3 || tema.length > 200) throw new ErroCerebro(400, 'tema: de 3 a 200 caracteres (o que o agente vai estudar antes de agir).')
  const depChave = typeof corpo.departamento === 'string' && corpo.departamento.trim() ? corpo.departamento.trim() : null
  const dep = depChave ? cartas().find(c => c.chave === depChave && c.tipo === 'DEPARTAMENTO') : null
  if (depChave && !dep) throw new ErroCerebro(400, 'departamento: a chave de uma carta de departamento (carta-dep-…; veja servico/cartas).')
  const termos = palavrasDaBusca(tema).map(t => t.toLowerCase())
  const campos = (t: string) => ({ OR: [{ enunciado: { contains: t, mode: 'insensitive' as const } }, { explicacao: { contains: t, mode: 'insensitive' as const } }, { palavrasChave: { has: t } }] })
  const select = { id: true, enunciado: true, explicacao: true, tipo: true, nucleo: true, origemTabela: true, autor: true, palavrasChave: true } as const
  const base = { usuarioId, estado: { in: APROVADOS } }
  // Todas as palavras primeiro; sem nada, aceita o que tiver pelo menos metade delas.
  let linhas = await prisma.cerebroAfirmacao.findMany({ where: { ...base, AND: termos.map(campos) }, select, take: 60 })
  if (!linhas.length && termos.length > 1) {
    const minimo = Math.ceil(termos.length / 2)
    linhas = (await prisma.cerebroAfirmacao.findMany({ where: { ...base, OR: termos.map(campos) }, select, take: 120 }))
      .filter(a => termos.filter(t => pontos([t], a) > 0).length >= minimo)
  }
  const ordenadas = linhas
    .map(a => ({ a, p: pontos(termos, a) + (dep && a.nucleo === dep.nucleo ? 1 : 0) }))
    .sort((x, y) => y.p - x.p).map(x => x.a)
  const vista = (a: typeof linhas[number]) => ({ id: a.id, enunciado: mascararSensivel(a.enunciado), explicacao: a.explicacao ? corta(mascararSensivel(a.explicacao), 400) : null, tipo: a.tipo, fonte: a.autor })
  const licoesTodas = ordenadas.filter(a => a.origemTabela === ORIGEM_LICOES)
  const naoRepetir = licoesTodas.filter(a => a.palavrasChave.some(p => NAO_REPETIR.includes(p))).slice(0, 5)
  const licoes = licoesTodas.filter(a => !naoRepetir.includes(a)).slice(0, 5)
  const conhecimento = ordenadas.filter(a => a.origemTabela !== ORIGEM_LICOES).slice(0, 8)
  const entregues = [...conhecimento, ...licoes, ...naoRepetir]
  const cobertura = entregues.length > 0
  const consulta = await prisma.cerebroConsultaAgente.create({
    data: { usuarioId, agente, tema, departamento: dep?.chave ?? null, afirmacoes: entregues.map(a => a.id), licoes: licoes.length + naoRepetir.length, cobertura, criadoEm: agora },
    select: { id: true },
  })
  return {
    consultaId: consulta.id, tema, cobertura,
    norte: dep ? { chave: dep.chave, nome: dep.nome, missao: dep.missao, objetivo: dep.objetivo, medidoPor: dep.medidoPor } : null,
    conhecimento: conhecimento.map(vista), licoes: licoes.map(vista), naoRepetir: naoRepetir.map(vista),
    proximoPasso: cobertura
      ? `Estudo registrado. Para propor uma melhoria sobre isto, cite consultaId=${consulta.id} na proposta de consenso (vale ${VALIDADE_ESTUDO_DIAS} dias) e declare a metricaEfeito: aos ${DIAS_PARA_MEDIR} dias o cérebro mede sozinho e a lição volta para cá.`
      : 'Sem cobertura no que já é verdade: o tema entrou na pauta da pesquisa (lacuna). Pesquise pela fila, mande o achado ao cérebro e espere o OK do João antes de usar como verdade.',
  }
}

/** Estudo citado na proposta: do mesmo agente, da mesma conta e recente. Devolve o id ou erro claro. */
export async function exigirEstudo(consultaId: unknown, agente: Agente, usuarioId: string, agora = new Date()): Promise<string | null> {
  if (typeof consultaId !== 'string' || !consultaId.trim()) return null
  const c = await prisma.cerebroConsultaAgente.findUnique({ where: { id: consultaId.trim() }, select: { id: true, agente: true, usuarioId: true, criadoEm: true, cobertura: true } })
  if (!c || c.usuarioId !== usuarioId) throw new ErroCerebro(400, 'consultaId: estudo não encontrado nesta conta (veja servico/cerebro/ensinar).')
  if (c.agente !== agente) throw new ErroCerebro(409, 'consultaId: o estudo citado é do outro agente; cada um estuda antes de propor.')
  if (agora.getTime() - c.criadoEm.getTime() > VALIDADE_ESTUDO_DIAS * DIA) throw new ErroCerebro(409, `consultaId: o estudo tem mais de ${VALIDADE_ESTUDO_DIAS} dias; estude de novo antes de propor.`)
  return c.id
}

export interface Nervo { chave: string; nome: string; frase: string; vivo: boolean; numeros: Array<{ rotulo: string; valor: number | string }>; leitura: string }
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')

/** O pulso dos seis sistemas nervosos, com número real dos últimos 30 dias (só o dono). */
export async function pulsoDosNervos(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Os sistemas nervosos do cérebro são vistos pelo dono.')
  const desde = new Date(agora.getTime() - 30 * DIA)
  const naoArq = { usuarioId, estado: { not: 'ARQUIVADA' } }
  const [total, aprovadas, esperando, licoes, licoesNovas, licoesAprovadas, licoesEsperando, consultas, aplicados, medidos, revertidosComCalc, aMedir, pesquisadas, ultimas] = await Promise.all([
    prisma.cerebroAfirmacao.count({ where: naoArq }),
    prisma.cerebroAfirmacao.count({ where: { usuarioId, estado: { in: APROVADOS } } }),
    prisma.cerebroAfirmacao.count({ where: { usuarioId, estado: { in: ESPERANDO } } }),
    prisma.cerebroAfirmacao.count({ where: { ...naoArq, origemTabela: ORIGEM_LICOES } }),
    prisma.cerebroAfirmacao.count({ where: { ...naoArq, origemTabela: ORIGEM_LICOES, criadoEm: { gte: desde } } }),
    prisma.cerebroAfirmacao.count({ where: { usuarioId, origemTabela: ORIGEM_LICOES, estado: { in: APROVADOS } } }),
    prisma.cerebroAfirmacao.count({ where: { usuarioId, origemTabela: ORIGEM_LICOES, estado: { in: ESPERANDO } } }),
    prisma.cerebroConsultaAgente.findMany({ where: { usuarioId, criadoEm: { gte: desde } }, select: { agente: true, cobertura: true, licoes: true } }),
    prisma.cerebroConsenso.findMany({ where: { usuarioId, aplicadoEm: { gte: desde } }, select: { metricaEfeito: true, consultaId: true } }),
    prisma.cerebroConsenso.findMany({ where: { usuarioId, efeitoMedidoEm: { not: null } }, select: { calculoEfeito: true } }),
    prisma.cerebroConsenso.count({ where: { usuarioId, calculoReversao: { not: Prisma.DbNull } } }),
    prisma.cerebroConsenso.findMany({ where: { usuarioId, estado: 'APLICADO', metricaEfeito: { not: null }, efeitoMedidoEm: null }, select: { aplicadoEm: true }, orderBy: { aplicadoEm: 'asc' } }),
    prisma.cerebroAfirmacao.count({ where: { usuarioId, origemTabela: 'cerebro_pesquisa', criadoEm: { gte: desde } } }),
    prisma.cerebroConsultaAgente.findMany({ where: { usuarioId }, orderBy: { criadoEm: 'desc' }, take: 8, select: { id: true, agente: true, tema: true, cobertura: true, afirmacoes: true, licoes: true, departamento: true, criadoEm: true } }),
  ])
  const porAgente = (a: string) => consultas.filter(c => c.agente === a).length
  const comCobertura = consultas.filter(c => c.cobertura).length, semCobertura = consultas.length - comCobertura
  const comLicao = consultas.filter(c => c.licoes > 0).length
  const resultado = (r: string) => medidos.filter(m => (m.calculoEfeito as { resultado?: string } | null)?.resultado === r).length
  const proxima = aMedir[0]?.aplicadoEm ? new Date(aMedir[0].aplicadoEm.getTime() + (DIAS_PARA_MEDIR - 1) * DIA) : null
  const dataBr = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })
  const nervos: Nervo[] = [
    { chave: 'GUARDAR', nome: 'Guardar', frase: 'A memória única: tudo o que o sistema sabe, com a fonte.', vivo: aprovadas > 0,
      numeros: [{ rotulo: 'no cérebro', valor: total }, { rotulo: 'já são verdade', valor: aprovadas }, { rotulo: 'esperando o seu OK', valor: esperando }],
      leitura: aprovadas ? `${pct(aprovadas, total)} do que está guardado já é verdade.` : 'Nada aprovado ainda: os agentes não têm o que ensinar.' },
    { chave: 'APRENDER', nome: 'Aprender', frase: 'Lições tiradas do resultado real, sem ninguém escrever à mão.', vivo: licoesNovas > 0,
      numeros: [{ rotulo: 'lições', valor: licoes }, { rotulo: 'novas em 30 dias', valor: licoesNovas }, { rotulo: 'aprovadas', valor: licoesAprovadas }, { rotulo: 'esperando o seu OK', valor: licoesEsperando }],
      leitura: licoesNovas ? (licoesNovas === 1 ? '1 lição nova em 30 dias.' : `${licoesNovas} lições novas em 30 dias.`) : 'Nenhuma lição nova em 30 dias: falta resultado medido, reversão com cálculo ou questionamento fechado.' },
    { chave: 'ENSINAR', nome: 'Ensinar os agentes', frase: 'O agente estuda no cérebro antes de agir e recebe só o que é verdade.', vivo: consultas.length > 0,
      numeros: [{ rotulo: 'estudos em 30 dias', valor: consultas.length }, { rotulo: 'Ultron', valor: porAgente('ULTRON') }, { rotulo: 'Claude', valor: porAgente('CLAUDE') }, { rotulo: 'com resposta', valor: pct(comCobertura, consultas.length) }],
      leitura: !consultas.length ? 'Nenhum agente estudou no cérebro em 30 dias.' : !comLicao ? 'Nenhum estudo levou lição do resultado real ainda: as lições esperam o seu OK.' : comLicao === 1 ? '1 estudo levou lição do resultado real ao agente.' : `${comLicao} estudos levaram lição do resultado real ao agente.` },
    { chave: 'BUSCAR', nome: 'Buscar', frase: 'O que o cérebro não sabe vira pauta de pesquisa.', vivo: semCobertura + pesquisadas > 0,
      numeros: [{ rotulo: 'estudos sem resposta', valor: semCobertura }, { rotulo: 'pesquisas feitas em 30 dias', valor: pesquisadas }],
      leitura: semCobertura ? (semCobertura === 1 ? '1 tema sem resposta entrou na pauta da pesquisa.' : `${semCobertura} temas sem resposta entraram na pauta da pesquisa.`) : consultas.length ? 'Todo estudo dos agentes achou resposta no cérebro.' : 'Sem estudos, sem lacunas novas.' },
    { chave: 'MELHORAR', nome: 'Melhorar', frase: 'Melhoria entra por consenso, com estudo antes e métrica para medir.', vivo: aplicados.length > 0,
      numeros: [{ rotulo: 'aplicadas em 30 dias', valor: aplicados.length }, { rotulo: 'com métrica de efeito', valor: pct(aplicados.filter(a => a.metricaEfeito).length, aplicados.length) }, { rotulo: 'com estudo antes', valor: pct(aplicados.filter(a => a.consultaId).length, aplicados.length) }],
      leitura: aplicados.length ? 'Sem métrica de efeito, a melhoria não é medida e não vira lição.' : 'Nenhuma melhoria aplicada em 30 dias.' },
    { chave: 'RETROALIMENTAR', nome: 'Retroalimentar', frase: `Aos ${DIAS_PARA_MEDIR} dias o cérebro mede o efeito sozinho e a lição volta aos agentes.`, vivo: medidos.length + revertidosComCalc > 0,
      numeros: [{ rotulo: 'efeitos medidos', valor: medidos.length }, { rotulo: 'compensou', valor: resultado('COMPENSOU') }, { rotulo: 'sem efeito', valor: resultado('EMPATE') }, { rotulo: 'piorou', valor: resultado('PIOROU') }, { rotulo: 'esperando medir', valor: aMedir.length }],
      leitura: proxima ? `Próxima medição: ${dataBr(proxima)}.` : medidos.length ? 'Tudo o que tinha métrica já foi medido.' : 'Nada para medir: nenhuma melhoria aplicada com métrica de efeito.' },
  ]
  const nomeDep = (k: string | null) => (k ? cartas().find(c => c.chave === k)?.nome.replace(/^Departamento /, '') ?? null : null)
  return {
    nervos, vivos: nervos.filter(n => n.vivo).length,
    ultimasConsultas: ultimas.map(u => ({ id: u.id, agente: u.agente === 'ULTRON' ? 'Ultron' : 'Claude', tema: u.tema, cobertura: u.cobertura, entregues: u.afirmacoes.length, licoes: u.licoes, departamento: nomeDep(u.departamento), em: u.criadoEm.toISOString() })),
  }
}
