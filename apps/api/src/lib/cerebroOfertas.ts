/**
 * Departamento 03 · Produtos, Serviços e Ofertas (estrutura dos 12, 28/12/2026; lib/cerebroEstrutura.ts).
 *
 * A vitrine junta o que a oferta precisa estar pronta antes da conversa: as motos à venda (há quanto tempo, com preço,
 * foto e vídeo) e as propostas (aceitas, recusadas, sem resposta, vencidas, sem validade). O agente de Ofertas
 * (carta-agente-ofertas; executado pelo Ultron e pelo Claude pela rota de serviço) lê a vitrine e cobra o que falta.
 *
 * Só leitura. Preço e condição ao cliente são só do João (valor da carta): a vitrine nunca traz valor em R$, só se a
 * moto tem preço ou não (P1, vale para o dono e para o agente). Nome do cliente não entra.
 * Indicador: aceite_propostas (dicionário de métricas, 30 dias) — o motor 04 da USE.
 */
import { prisma } from './prisma'
import { calcular, hojeBrt } from './metricas'
import { ErroCerebro } from './cerebroMemoria'

const DIA = 86_400_000
export const AGENTE_OFERTAS = 'carta-agente-ofertas'
export const DIAS_PARADA = 60
const A_VENDA = ['DISPONIVEL', 'RESERVADA']

/** Próximos passos da vitrine (pura): o que o 03 cobra, em ordem. */
export function proximosPassos(n: { paradas: number; paradasSemMidia: number; semPreco: number; semFoto: number; vencidas: number; semValidade: number; aVenda: number }): string[] {
  const p: string[] = []
  const s = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  if (n.vencidas) p.push(`${s(n.vencidas, 'proposta venceu', 'propostas venceram')} sem resposta: oferta vencida não volta ao cliente; renovar preço ou condição é com o João.`)
  if (n.paradasSemMidia) p.push(`${s(n.paradasSemMidia, `moto parada há mais de ${DIAS_PARADA} dias está`, `motos paradas há mais de ${DIAS_PARADA} dias estão`)} sem foto ou sem vídeo: completar antes de pedir nova oferta.`)
  if (n.paradas) p.push(`${s(n.paradas, 'moto está parada', 'motos estão paradas')} há mais de ${DIAS_PARADA} dias: o 03 propõe uma oferta nova (preço e condição com o OK do João).`)
  if (n.semPreco) p.push(`${s(n.semPreco, 'moto à venda está', 'motos à venda estão')} sem preço no estoque: sem preço não sai proposta.`)
  if (n.semFoto) p.push(`${s(n.semFoto, 'moto à venda está', 'motos à venda estão')} sem foto: foto da moto real, nunca de catálogo.`)
  if (n.semValidade) p.push(`${s(n.semValidade, 'proposta aberta está', 'propostas abertas estão')} sem validade: toda oferta sai com prazo.`)
  if (!p.length) p.push(n.aVenda ? 'Vitrine em ordem: toda moto com preço e foto, nenhuma parada, nenhuma proposta vencida.' : 'Sem moto à venda no estoque do sistema.')
  return p
}

/** A vitrine da conta. Sem valor em R$ para ninguém. */
export async function lerVitrine(usuarioId: string, papel: string, agora = new Date()) {
  if (papel !== 'DONO' && papel !== 'AGENTE') throw new ErroCerebro(403, 'A vitrine de Ofertas é do dono.')
  const u = await prisma.proLaboreUsuario.findUnique({ where: { id: usuarioId }, select: { id: true } })
  if (!u) throw new ErroCerebro(404, 'Conta não encontrada')
  const desde = new Date(agora.getTime() - 30 * DIA)
  const [motos, propostas30, abertas, indicador] = await Promise.all([
    prisma.smMotoEstoque.findMany({ where: { usuarioId, situacao: { in: A_VENDA } }, orderBy: { entradaEm: 'asc' }, select: { id: true, modelo: true, marca: true, ano: true, situacao: true, entradaEm: true, preco: true, fotos: true, videoUrl: true, enviosWhatsapp: true } }),
    prisma.leadProposta.groupBy({ by: ['resultado'], where: { usuarioId, criadoEm: { gte: desde } }, _count: true }),
    prisma.leadProposta.findMany({ where: { usuarioId, resultado: null }, orderBy: { criadoEm: 'asc' }, select: { id: true, leadId: true, validade: true, enviadaEm: true, criadoEm: true } }),
    calcular('aceite_propostas', { usuarioId, papel: 'DONO', semSuspeitos: true }, { inicio: hojeBrt(new Date(agora.getTime() - 29 * DIA)), fim: hojeBrt(agora) }, agora),
  ])
  const dias = (d: Date) => Math.floor((agora.getTime() - d.getTime()) / DIA)
  const vista = motos.map(m => ({
    id: m.id, moto: [m.marca, m.modelo, m.ano].filter(Boolean).join(' '), situacao: m.situacao, diasNoEstoque: dias(m.entradaEm),
    temPreco: m.preco != null && m.preco > 0, fotos: m.fotos.length, temVideo: !!m.videoUrl, enviosWhatsapp: m.enviosWhatsapp,
    parada: dias(m.entradaEm) > DIAS_PARADA,
  }))
  const paradas = vista.filter(m => m.parada)
  const vencidas = abertas.filter(p => p.validade && p.validade.getTime() < agora.getTime())
  const semValidade = abertas.filter(p => !p.validade)
  const por = Object.fromEntries(propostas30.map(g => [g.resultado ?? 'ABERTA', g._count])) as Record<string, number>
  const num = {
    aVenda: vista.length, paradas: paradas.length, paradasSemMidia: paradas.filter(m => !m.fotos || !m.temVideo).length,
    semPreco: vista.filter(m => !m.temPreco).length, semFoto: vista.filter(m => !m.fotos).length,
    vencidas: vencidas.length, semValidade: semValidade.length,
  }
  return {
    departamento: { numero: '03', nome: 'Produtos, Serviços e Ofertas', carta: 'carta-dep-oferta', agente: AGENTE_OFERTAS },
    indicador: { metrica: 'aceite_propostas', rotulo: 'Aceite das propostas (30 dias)', valor: indicador.valor == null ? null : Number(indicador.valor), unidade: 'PCT', amostra: indicador.amostra ?? 0 },
    numeros: num,
    propostas30dias: { aceitas: por.ACEITA ?? 0, recusadas: por.RECUSADA ?? 0, semResposta: por.SEM_RESPOSTA ?? 0, abertas: por.ABERTA ?? 0 },
    proximosPassos: proximosPassos(num),
    paradas: paradas.slice(0, 20),
    estoque: vista.slice(0, 50),
    propostasVencidas: vencidas.slice(0, 20).map(p => ({ id: p.id, leadId: p.leadId, venceuHaDias: dias(p.validade!), enviadaEm: p.enviadaEm })),
    propostasSemValidade: semValidade.slice(0, 20).map(p => ({ id: p.id, leadId: p.leadId, criadaHaDias: dias(p.criadoEm) })),
    medidoEm: agora.toISOString(),
  }
}
