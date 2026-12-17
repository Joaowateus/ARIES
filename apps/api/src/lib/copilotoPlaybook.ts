// Playbook semanal de sábado (Pergunte ao ARIES): por pessoa, a partir dos
// gargalos medidos da semana. IA já configurada redige quando pode; sem IA
// ou sem cota, o modelo determinístico entrega o mesmo playbook. Fica
// gravado na aba, sem enviar mensagem a ninguém.
import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { COMPETENCIAS, type Competencia } from './copilotoCompetencias'
import { DICAS } from './copilotoModelos'
import { gerarDia, hojeChave, memoriaParaIA, telaDoDia } from './copiloto'
import { gerarPlaybookIA, iaLigada } from './copilotoIA'

export interface ConteudoPlaybook {
  titulo: string; situacao: string; passos: string[]; abordagemPronta: string
  exercicio: string; criterio: string; fontes: string[]
}

/** Sábado (Brasília) da semana de `agora`, como AAAA-MM-DD. */
export function sabadoDaSemana(agora = new Date()): string {
  const br = new Date(agora.getTime() - 3 * 3600e3)
  const dow = br.getUTCDay() // 0 dom ... 6 sáb
  const delta = dow === 6 ? 0 : dow === 0 ? -1 : 6 - dow
  return new Date(br.getTime() + delta * 24 * 3600e3).toISOString().slice(0, 10)
}
export const ehSabado = (agora = new Date()) => new Date(agora.getTime() - 3 * 3600e3).getUTCDay() === 6

export function playbookModelo(foco: Competencia, gargalo: string): ConteudoPlaybook {
  const d = DICAS[foco]
  return {
    titulo: `Semana de ${COMPETENCIAS[foco].nome.toLowerCase()}`,
    situacao: gargalo,
    passos: [d.tecnica, 'Aplique em toda conversa da semana antes de mudar de assunto.', 'No fim do dia, marque no plano o que fez e o que travou.'],
    abordagemPronta: d.exemplo,
    exercicio: `Treino de 5 minutos: repita a abordagem pronta em voz alta e adapte para um lead real da sua fila. ${d.reflexao}`,
    criterio: 'Critério da semana: usar a técnica nas conversas da fila e registrar o resultado no plano; o índice da próxima semana mostra o antes/depois, sem prometer causa.',
    fontes: ['Seus gargalos medidos da semana', 'Seu briefing e plano do Copiloto'],
  }
}

export async function gerarPlaybookSemanal(usuarioId: string, pessoa: string, agora = new Date()) {
  const semana = sabadoDaSemana(agora)
  const existente = await prisma.copilotoPlaybookSemanal.findUnique({ where: { usuarioId_pessoa_semana: { usuarioId, pessoa, semana } } })
  if (existente) return existente
  if (!(await telaDoDia(usuarioId, pessoa, agora))) await gerarDia(usuarioId, pessoa, { agora })
  const tela = await telaDoDia(usuarioId, pessoa, agora)
  if (!tela) return null
  const foco = tela.relatorio.foco
  const gargalo = tela.relatorio.atencao[0] ?? tela.relatorio.erros[0] ?? COMPETENCIAS[foco].descricao
  const dias = await prisma.copilotoDia.findMany({ where: { usuarioId, pessoa, dia: { lte: hojeChave(agora) } }, orderBy: { dia: 'desc' }, take: 7, select: { dia: true, indice: true } })
  const indices = dias.map(d => d.indice).filter((x): x is number => x != null)
  const indiceAntes = indices.length ? Math.round(indices.reduce((a, b) => a + b, 0) / indices.length) : tela.indice
  let conteudo = playbookModelo(foco, gargalo)
  let origem = 'MODELO'
  if (iaLigada()) {
    const ia = await gerarPlaybookIA(usuarioId, {
      foco: COMPETENCIAS[foco].nome, gargalo, achados: tela.achados.map(a => ({ tipo: a.tipo, texto: a.texto })),
      plano: tela.acoes.map(a => ({ texto: a.texto, status: a.status })), memoria: await memoriaParaIA(usuarioId, pessoa),
      indicesSemana: dias,
    }).catch(() => null)
    if (ia) { conteudo = { ...ia, fontes: [...conteudo.fontes, 'Memória pessoal e anotações autorizadas'] }; origem = 'IA' }
  }
  // Antes/depois do playbook anterior: índice médio desta semana, associação.
  const anterior = await prisma.copilotoPlaybookSemanal.findFirst({ where: { usuarioId, pessoa, semana: { lt: semana } }, orderBy: { semana: 'desc' } })
  if (anterior && anterior.indiceDepois == null) await prisma.copilotoPlaybookSemanal.update({ where: { id: anterior.id }, data: { indiceDepois: indiceAntes } })
  return prisma.copilotoPlaybookSemanal.create({
    data: { usuarioId, pessoa, semana, foco, gargalo, conteudo: conteudo as unknown as Prisma.InputJsonValue, origem, indiceAntes },
  })
}

export async function playbookAtual(usuarioId: string, pessoa: string, agora = new Date()) {
  return prisma.copilotoPlaybookSemanal.findFirst({ where: { usuarioId, pessoa, semana: { lte: sabadoDaSemana(agora) } }, orderBy: { semana: 'desc' } })
}

/** Cron de sábado: um playbook por perfil ativo recente. Sem mensagens. */
export async function rodarPlaybooksSabado(agora = new Date(), orcamentoMs = 20000) {
  const r = { playbooks: 0, playbooksIA: 0 }
  if (!ehSabado(agora)) return r
  const inicio = Date.now()
  const perfis = await prisma.copilotoPerfil.findMany({ where: { ativo: true, ultimoAcessoEm: { gte: new Date(agora.getTime() - 30 * 24 * 3600e3) } }, select: { usuarioId: true, pessoa: true } })
  for (const p of perfis) {
    if (Date.now() - inicio > orcamentoMs) break
    try { const pb = await gerarPlaybookSemanal(p.usuarioId, p.pessoa, agora); if (pb) { r.playbooks++; if (pb.origem === 'IA') r.playbooksIA++ } }
    catch (e) { console.error('[playbook-sabado]', e) }
  }
  return r
}
