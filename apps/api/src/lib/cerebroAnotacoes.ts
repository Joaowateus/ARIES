// Anotações do João ligadas a departamento (28/12/2026).
//
// O nó de anotação do cérebro (filamento arrastado pelo João, 28/12 20:16)
// não cria tabela nova: cada destino vira uma ficha branca
// (RECEBIDA) na memória única, na origem fora da sincronia dos ensinamentos do dono.
// O destino escolhido fica no origemId (anotacao-<01..12|N1>-<grupo>), então a
// estrutura conta a ficha no departamento certo, a fila dos agentes enxerga o que
// espera absorção e o consenso/OK do dono move a mesma ficha para verdade.
// Salvar não é aprender: enquanto RECEBIDA, o estado honesto é aguardando absorção.
import { createHash, randomUUID } from 'crypto'
import { prisma } from './prisma'
import { ErroCerebro, destinoAnotacao } from './cerebroMemoria'
import { FONTE_ENSINAMENTOS, palavras } from './cerebroEnsinamentos'
import { DEPARTAMENTOS_12 } from './cerebroEstrutura'
import { cartas, norteSugerido } from './cerebroCartas'
import { mascararSensivel } from './mascarar'

export const DESTINOS_ANOTACAO = [...DEPARTAMENTOS_12.map(d => d.numero), 'N1'] as const
export type DestinoAnotacao = typeof DESTINOS_ANOTACAO[number]

const corta = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
export function nomeDestinoAnotacao(destino: string): string {
  if (destino === 'N1') return 'Segundo Cérebro'
  const d = DEPARTAMENTOS_12.find(x => x.numero === destino)
  return d ? `${d.numero} · ${d.nome}` : destino
}
function cartaDoDestino(destino: string): string {
  return destino === 'N1' ? 'carta-dep-cerebro' : DEPARTAMENTOS_12.find(d => d.numero === destino)!.carta
}
function validarDestinos(bruto: unknown): DestinoAnotacao[] {
  if (!Array.isArray(bruto) || bruto.length === 0) throw new ErroCerebro(400, 'Escolha pelo menos um departamento para conectar a anotação.')
  const destinos = [...new Set(bruto.map(d => String(d ?? '').trim().toUpperCase()))]
  if (destinos.length > DESTINOS_ANOTACAO.length || destinos.some(d => !(DESTINOS_ANOTACAO as readonly string[]).includes(d))) {
    throw new ErroCerebro(400, `Destino deve ser um dos 12 departamentos (01 a 12) ou N1 (Segundo Cérebro).`)
  }
  return destinos as DestinoAnotacao[]
}

interface LinhaAnotacao {
  id: string; enunciado: string; explicacao: string | null; estado: string; origemTabela: string; origemId: string
  criadoEm: Date; atualizadoEm: Date; autor: string | null
}
const SELECT_ANOTACAO = {
  id: true, enunciado: true, explicacao: true, estado: true, origemTabela: true, origemId: true,
  criadoEm: true, atualizadoEm: true, autor: true,
} as const

function grupoDaLinha(l: LinhaAnotacao): string {
  return l.origemId.split('-').slice(2).join('-')
}
function estadoResumo(linhas: LinhaAnotacao[]): string {
  if (linhas.every(l => l.estado === 'ARQUIVADA')) return 'ARQUIVADA'
  if (linhas.some(l => l.estado === 'RECEBIDA' || l.estado === 'INVESTIGADA')) return 'AGUARDANDO_ABSORCAO'
  if (linhas.filter(l => l.estado !== 'ARQUIVADA').every(l => ['APROVADA', 'DISTRIBUIDA', 'RESULTADO_OBSERVADO'].includes(l.estado))) return 'APROVADA'
  return linhas.find(l => l.estado !== 'ARQUIVADA')?.estado ?? 'ARQUIVADA'
}
function vistaGrupo(linhas: LinhaAnotacao[]) {
  const ordenadas = [...linhas].sort((a, b) => String(destinoAnotacao(a.origemTabela, a.origemId)).localeCompare(String(destinoAnotacao(b.origemTabela, b.origemId))))
  const primeira = ordenadas[0]
  const estado = estadoResumo(ordenadas)
  return {
    grupo: grupoDaLinha(primeira),
    titulo: primeira.enunciado,
    texto: primeira.explicacao ?? primeira.enunciado,
    autor: 'João',
    criadoEm: new Date(Math.min(...ordenadas.map(l => l.criadoEm.getTime()))).toISOString(),
    atualizadoEm: new Date(Math.max(...ordenadas.map(l => l.atualizadoEm.getTime()))).toISOString(),
    estado,
    estadoNome: estado === 'AGUARDANDO_ABSORCAO' ? 'Aguardando absorção' : estado === 'APROVADA' ? 'Absorvida (verdade no cérebro)' : estado === 'ARQUIVADA' ? 'Arquivada' : estado,
    proximoPasso: estado === 'AGUARDANDO_ABSORCAO'
      ? 'Os agentes do departamento leem na fila de absorção; vira verdade por consenso Ultron + Claude com prova ou pelo seu OK.'
      : estado === 'APROVADA' ? 'Já entra no estudo dos agentes como conhecimento aprovado.' : 'Nada pendente nesta anotação.',
    destinos: ordenadas.map(l => {
      const destino = destinoAnotacao(l.origemTabela, l.origemId)!
      return { destino, nome: nomeDestinoAnotacao(destino), fichaId: l.id, estado: l.estado, norte: norteSugerido(l.origemTabela, l.origemId) }
    }),
  }
}

export async function criarAnotacao(
  usuarioId: string, papel: string, pessoa: string,
  entrada: { titulo?: unknown; texto?: unknown; destinos?: unknown },
) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono anota direto no cérebro.')
  const titulo = typeof entrada.titulo === 'string' ? entrada.titulo.trim() : ''
  const texto = typeof entrada.texto === 'string' ? entrada.texto.trim() : ''
  if (titulo.length > 120) throw new ErroCerebro(400, 'Título com no máximo 120 caracteres.')
  if (texto.length < 8) throw new ErroCerebro(400, 'Escreva a anotação com pelo menos 8 caracteres.')
  if (texto.length > 4000) throw new ErroCerebro(400, 'Anotação com no máximo 4.000 caracteres.')
  const destinos = validarDestinos(entrada.destinos)
  const enunciado = corta(titulo || texto.split('\n')[0].trim(), 240)
  const grupo = randomUUID().replace(/-/g, '').slice(0, 24)
  const fonte = await prisma.cerebroFonte.upsert({
    where: { usuarioId_chave: { usuarioId, chave: FONTE_ENSINAMENTOS.chave } },
    create: { usuarioId, chave: FONTE_ENSINAMENTOS.chave, tipo: FONTE_ENSINAMENTOS.tipo, nome: FONTE_ENSINAMENTOS.nome },
    update: {}, select: { id: true },
  })
  const linhas = await prisma.$transaction(async tx => {
    const criadas: LinhaAnotacao[] = []
    for (const destino of destinos) {
      const origemId = `anotacao-${destino}-${grupo}`
      const carta = cartas().find(c => c.chave === cartaDoDestino(destino))
      const a = await tx.cerebroAfirmacao.create({
        data: {
          usuarioId, enunciado, explicacao: texto, tipo: 'ENSINAMENTO', escopo: 'EMPRESA',
          nucleo: carta?.nucleo ?? null, estado: 'RECEBIDA', confianca: 0.3,
          confiancaMotivo: `Anotação do João para ${nomeDestinoAnotacao(destino)}; informação nova aguardando absorção pelo departamento.`,
          fonteId: fonte.id, origemTabela: FONTE_ENSINAMENTOS.tabela, origemId,
          origemHash: createHash('sha256').update(`${usuarioId}|${destino}|${titulo}|${texto}`).digest('hex').slice(0, 32),
          visibilidade: 'PRIVADO', papelAutor: 'DONO', pessoaAutor: pessoa, autor: 'João',
          aprovadoPor: null, aprovadoEm: null,
          palavrasChave: [...new Set(['anotacao-joao', `departamento-${destino.toLowerCase()}`, ...palavras(`${titulo} ${texto}`)])].slice(0, 14),
          versao: 1,
        },
        select: SELECT_ANOTACAO,
      })
      await tx.cerebroAfirmacaoVersao.create({
        data: {
          afirmacaoId: a.id, usuarioId, versao: 1, enunciado, explicacao: texto, tipo: 'ENSINAMENTO',
          estado: 'RECEBIDA', confianca: 0.3,
          motivo: `Anotação do João conectada a ${nomeDestinoAnotacao(destino)}; aguardando absorção.`,
        },
      })
      criadas.push(a)
    }
    return criadas
  })
  return vistaGrupo(linhas)
}

export async function listarAnotacoes(usuarioId: string, papel: string, limite = 12) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'As anotações do cérebro são do dono.')
  const linhas = await prisma.cerebroAfirmacao.findMany({
    where: { usuarioId, origemTabela: FONTE_ENSINAMENTOS.tabela, origemId: { startsWith: 'anotacao-' } },
    orderBy: { criadoEm: 'desc' }, take: 200, select: SELECT_ANOTACAO,
  })
  const grupos = new Map<string, LinhaAnotacao[]>()
  for (const l of linhas) {
    if (!destinoAnotacao(l.origemTabela, l.origemId)) continue
    const g = grupoDaLinha(l)
    grupos.set(g, [...(grupos.get(g) ?? []), l])
  }
  const itens = [...grupos.values()].map(vistaGrupo)
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
    .slice(0, Math.max(1, Math.min(50, limite || 12)))
  return { itens, destinos: DESTINOS_ANOTACAO.map(d => ({ destino: d, nome: nomeDestinoAnotacao(d) })) }
}

export async function arquivarAnotacao(usuarioId: string, papel: string, grupoBruto: string) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono arquiva as próprias anotações.')
  const grupo = String(grupoBruto ?? '').trim()
  if (!/^[a-f0-9]{16,}$/.test(grupo)) throw new ErroCerebro(400, 'Anotação inválida.')
  const linhas = await prisma.cerebroAfirmacao.findMany({
    where: { usuarioId, origemTabela: FONTE_ENSINAMENTOS.tabela, origemId: { endsWith: `-${grupo}` } },
    select: { ...SELECT_ANOTACAO, versao: true, tipo: true },
  })
  const validas = linhas.filter(l => destinoAnotacao(l.origemTabela, l.origemId) && grupoDaLinha(l) === grupo)
  if (!validas.length) throw new ErroCerebro(404, 'Anotação não encontrada')
  await prisma.$transaction(async tx => {
    for (const l of validas) {
      if (l.estado === 'ARQUIVADA') continue
      const versao = l.versao + 1
      await tx.cerebroAfirmacao.update({
        where: { id: l.id },
        data: { estado: 'ARQUIVADA', confianca: null, confiancaMotivo: 'Anotação arquivada pelo João.', aprovadoPor: null, aprovadoEm: null, versao },
      })
      await tx.cerebroAfirmacaoVersao.create({
        data: { afirmacaoId: l.id, usuarioId, versao, enunciado: l.enunciado, explicacao: l.explicacao, tipo: l.tipo, estado: 'ARQUIVADA', confianca: null, motivo: 'Anotação arquivada pelo João' },
      })
    }
  })
  const depois = await prisma.cerebroAfirmacao.findMany({
    where: { id: { in: validas.map(l => l.id) } }, select: SELECT_ANOTACAO,
  })
  return vistaGrupo(depois)
}

/**
 * Conectar pelo filamento (João 28/12 20:16): a anotação já salva no cérebro
 * ganha um destino novo arrastando o filamento até o departamento. Cria a
 * ficha branca RECEBIDA daquele destino no mesmo grupo; idempotente se o
 * destino já estiver conectado. Salvar/conectar não é absorver.
 */
export async function conectarAnotacao(
  usuarioId: string, papel: string, pessoa: string, grupoBruto: string, destinoBruto: unknown,
) {
  if (papel !== 'DONO') throw new ErroCerebro(403, 'Só o dono conecta anotação no cérebro.')
  const grupo = String(grupoBruto ?? '').trim()
  if (!/^[a-f0-9]{16,}$/.test(grupo)) throw new ErroCerebro(400, 'Anotação inválida.')
  const [destino] = validarDestinos([destinoBruto])
  const linhas = await prisma.cerebroAfirmacao.findMany({
    where: { usuarioId, origemTabela: FONTE_ENSINAMENTOS.tabela, origemId: { endsWith: `-${grupo}` } },
    select: SELECT_ANOTACAO,
  })
  const validas = linhas.filter(l => destinoAnotacao(l.origemTabela, l.origemId) && grupoDaLinha(l) === grupo)
  if (!validas.length) throw new ErroCerebro(404, 'Anotação não encontrada')
  if (validas.some(l => destinoAnotacao(l.origemTabela, l.origemId) === destino && l.estado !== 'ARQUIVADA')) {
    return vistaGrupo(validas)
  }
  const base = validas.find(l => l.estado !== 'ARQUIVADA') ?? validas[0]
  const texto = base.explicacao ?? base.enunciado
  const fonte = await prisma.cerebroFonte.upsert({
    where: { usuarioId_chave: { usuarioId, chave: FONTE_ENSINAMENTOS.chave } },
    create: { usuarioId, chave: FONTE_ENSINAMENTOS.chave, tipo: FONTE_ENSINAMENTOS.tipo, nome: FONTE_ENSINAMENTOS.nome },
    update: {}, select: { id: true },
  })
  const carta = cartas().find(c => c.chave === cartaDoDestino(destino))
  const criada = await prisma.$transaction(async tx => {
    const a = await tx.cerebroAfirmacao.create({
      data: {
        usuarioId, enunciado: base.enunciado, explicacao: texto, tipo: 'ENSINAMENTO', escopo: 'EMPRESA',
        nucleo: carta?.nucleo ?? null, estado: 'RECEBIDA', confianca: 0.3,
        confiancaMotivo: `Anotação do João conectada pelo filamento a ${nomeDestinoAnotacao(destino)}; informação nova aguardando absorção pelo departamento.`,
        fonteId: fonte.id, origemTabela: FONTE_ENSINAMENTOS.tabela,
        origemId: `anotacao-${destino}-${grupo}`,
        origemHash: createHash('sha256').update(`${usuarioId}|${destino}|${base.enunciado}|${texto}`).digest('hex').slice(0, 32),
        visibilidade: 'PRIVADO', papelAutor: 'DONO', pessoaAutor: pessoa, autor: 'João',
        aprovadoPor: null, aprovadoEm: null,
        palavrasChave: [...new Set(['anotacao-joao', `departamento-${destino.toLowerCase()}`, ...palavras(`${base.enunciado} ${texto}`)])].slice(0, 14),
        versao: 1,
      },
      select: SELECT_ANOTACAO,
    })
    await tx.cerebroAfirmacaoVersao.create({
      data: {
        afirmacaoId: a.id, usuarioId, versao: 1, enunciado: base.enunciado, explicacao: texto, tipo: 'ENSINAMENTO',
        estado: 'RECEBIDA', confianca: 0.3,
        motivo: `Anotação do João conectada pelo filamento a ${nomeDestinoAnotacao(destino)}; aguardando absorção.`,
      },
    })
    return a
  })
  return vistaGrupo([...validas, criada])
}

/** Caminho do agente do departamento: lê só o que espera absorção, mascarado (P1). */
export async function lerAnotacoesAgente(usuarioId: string, destinoBruto?: string | null, limite = 30) {
  const destino = destinoBruto ? String(destinoBruto).trim().toUpperCase() : null
  if (destino && !(DESTINOS_ANOTACAO as readonly string[]).includes(destino)) throw new ErroCerebro(400, 'destino deve ser 01 a 12 ou N1.')
  if (usuarioId && !(await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } }))) {
    throw new ErroCerebro(404, 'Conta não encontrada (usuarioId).')
  }
  const linhas = await prisma.cerebroAfirmacao.findMany({
    where: {
      ...(usuarioId ? { usuarioId } : {}),
      estado: { in: ['RECEBIDA', 'INVESTIGADA'] },
      origemTabela: FONTE_ENSINAMENTOS.tabela,
      origemId: { startsWith: destino ? `anotacao-${destino}-` : 'anotacao-' },
    },
    orderBy: { criadoEm: 'asc' }, take: Math.max(1, Math.min(100, limite || 30)), select: SELECT_ANOTACAO,
  })
  return {
    itens: linhas.filter(l => destinoAnotacao(l.origemTabela, l.origemId)).map(l => {
      const d = destinoAnotacao(l.origemTabela, l.origemId)!
      return {
        fichaId: l.id, grupo: grupoDaLinha(l), titulo: mascararSensivel(l.enunciado),
        texto: mascararSensivel(l.explicacao ?? l.enunciado), autor: 'João', criadoEm: l.criadoEm.toISOString(),
        estado: l.estado, destino: d, destinoNome: nomeDestinoAnotacao(d),
        norteSugerido: norteSugerido(l.origemTabela, l.origemId),
        proximoPasso: 'Trabalhar a anotação no departamento e propor a absorção por consenso com prova, teste e reversão; sem isso ela continua aguardando.',
      }
    }),
  }
}
