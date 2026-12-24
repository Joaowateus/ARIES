// IA sem custo novo · etapa 4: a resposta sugerida das conversas do Instagram sem IA.
// Ordem: (1) a resposta rápida que a própria loja cadastrou para o assunto; (2) o que a
// loja já respondeu, de próprio punho, quando outro cliente perguntou a mesma coisa;
// (3) o texto-base do assunto. Quem atende sempre revisa antes de enviar: nada daqui
// envia mensagem. Respostas antigas com número, link, @ ou nome do outro cliente ficam fora.
import { prisma } from './prisma'
import { TEMAS } from './smInsights'

export type OrigemSugestao = 'RESPOSTA_RAPIDA' | 'HISTORICO' | 'PADRAO'
export interface SugestaoLoja { texto: string; origem: OrigemSugestao; base: string | null; temas: string[] }

// Os assuntos da loja: os do Atendimento, mais disponibilidade e visita.
const ASSUNTOS: Array<{ tema: string; re: RegExp; resposta: string }> = [
  ...TEMAS,
  { tema: 'disponibilidade', re: /dispon[ií]ve|ainda (tem|est[áa])|j[áa] vendeu|foi vendida|tem (essa|ela|a moto)/i, resposta: 'Vou confirmar no estoque e já te respondo. Quer que eu te mande um vídeo dela também?' },
  { tema: 'visita', re: /visit|endere[çc]o|onde fica|localiza|hor[áa]rio|abre|passar a[ií]|ir a[ií]/i, resposta: 'Vai ser ótimo te receber! Qual dia e horário ficam melhores para você?' },
]
const DIA = 86_400_000

/** Assuntos da mensagem, na ordem da lista (no máximo dois). */
export function assuntosDa(texto: string): string[] {
  return ASSUNTOS.filter(a => a.re.test(texto)).map(a => a.tema).slice(0, 2)
}
const assunto = (tema: string) => ASSUNTOS.find(a => a.tema === tema)!

/** A resposta rápida da loja para o assunto: pelo título ou pelo texto. */
export function rapidaDoAssunto(tema: string, rapidas: Array<{ titulo: string; texto: string }>) {
  const a = assunto(tema)
  return rapidas.find(r => a.re.test(r.titulo) || r.titulo.toLowerCase().includes(tema)) ?? rapidas.find(r => a.re.test(r.texto)) ?? null
}

/** Limpa uma resposta antiga da loja para servir de base: tira a saudação com nome; recusa o que não dá para reaproveitar. */
export function respostaReaproveitavel(texto: string, nomeDoOutroCliente: string | null): string | null {
  let t = texto.replace(/\s+/g, ' ').trim()
  t = t.replace(/^(oi|olá|ola|bom dia|boa tarde|boa noite|e a[ií])\b[^.!?]{0,40}[!.,]\s*/i, '').trim()
  if (t.length < 15 || t.length > 320) return null
  if (/\d|R\$|https?:|www\.|@/.test(t)) return null
  const nome = nomeDoOutroCliente?.split(' ')[0]?.trim()
  if (nome && nome.length > 2 && new RegExp(`\\b${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(t)) return null
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** O que a loja (uma pessoa, não a automação) já respondeu a outros clientes sobre o assunto, mais repetido primeiro. */
export async function respostasDaLojaSobre(usuarioId: string, tema: string, exceto: string, agora = new Date()) {
  const re = assunto(tema).re
  const ins = (await prisma.smMensagem.findMany({
    where: { direcao: 'IN', enviadaEm: { gte: new Date(agora.getTime() - 90 * DIA) }, conversaId: { not: exceto }, conversa: { usuarioId } },
    orderBy: { enviadaEm: 'desc' }, take: 400, select: { conversaId: true, texto: true, enviadaEm: true },
  })).filter(m => re.test(m.texto)).slice(0, 40)
  if (!ins.length) return []
  const ids = [...new Set(ins.map(m => m.conversaId))]
  const [outs, conversas] = await Promise.all([
    prisma.smMensagem.findMany({ where: { conversaId: { in: ids }, direcao: 'OUT', autor: 'HUMANO' }, orderBy: { enviadaEm: 'asc' }, select: { conversaId: true, texto: true, enviadaEm: true } }),
    prisma.smConversa.findMany({ where: { id: { in: ids } }, select: { id: true, clienteNome: true } }),
  ])
  const nomeDe = new Map(conversas.map(c => [c.id, c.clienteNome]))
  const contagem = new Map<string, { texto: string; vezes: number; ultima: number }>()
  for (const m of ins) {
    const resp = outs.find(o => o.conversaId === m.conversaId && o.enviadaEm > m.enviadaEm && o.enviadaEm.getTime() - m.enviadaEm.getTime() < 2 * DIA)
    const t = resp ? respostaReaproveitavel(resp.texto, nomeDe.get(m.conversaId) ?? null) : null
    if (!t) continue
    const k = t.toLowerCase()
    const atual = contagem.get(k)
    contagem.set(k, { texto: atual?.texto ?? t, vezes: (atual?.vezes ?? 0) + 1, ultima: Math.max(atual?.ultima ?? 0, resp!.enviadaEm.getTime()) })
  }
  return [...contagem.values()].sort((a, b) => b.vezes - a.vezes || b.ultima - a.ultima)
}

/** Monta a resposta sugerida do Instagram com o jeito da loja. */
export async function sugestaoPelaLoja(p: {
  usuarioId: string; conversaId: string; nome: string | null; ultima: string; moto: string | null
  rapidas: Array<{ titulo: string; texto: string }>
}, agora = new Date()): Promise<SugestaoLoja> {
  const oi = p.nome ? `Oi, ${p.nome}!` : 'Oi!'
  const temas = assuntosDa(p.ultima)
  const corpos: string[] = []
  const bases: string[] = []
  const origens: OrigemSugestao[] = []
  for (const tema of temas) {
    const rapida = rapidaDoAssunto(tema, p.rapidas)
    if (rapida) { corpos.push(rapida.texto.trim()); bases.push(`resposta rápida "${rapida.titulo}"`); origens.push('RESPOSTA_RAPIDA'); continue }
    const historico = (await respostasDaLojaSobre(p.usuarioId, tema, p.conversaId, agora))[0]
    if (historico) { corpos.push(historico.texto); bases.push(`resposta que a loja já deu ${historico.vezes === 1 ? '1 vez' : `${historico.vezes} vezes`} sobre ${tema}`); origens.push('HISTORICO'); continue }
    corpos.push(assunto(tema).resposta); bases.push(`texto-base de ${tema}`); origens.push('PADRAO')
  }
  const unicos = [...new Set(corpos)]
  let texto: string
  if (!unicos.length) {
    texto = `${oi} Obrigado pela mensagem${p.moto ? ` sobre a ${p.moto}` : ''}. Me conta o que você quer saber, ou me passa seu WhatsApp que o consultor fala com você.`
  } else {
    texto = `${oi} ${unicos.join(' ')}`
    // Sem pergunta no fim, puxa o próximo passo (sem prometer nada).
    if (!/\?\s*$/.test(texto) && !/whats/i.test(texto)) texto += ' Se preferir, me passa seu WhatsApp que o consultor fala com você.'
  }
  // A origem é a do assunto principal (o primeiro da mensagem).
  return { texto: texto.replace(/\s{2,}/g, ' ').trim().slice(0, 1000), origem: origens[0] ?? 'PADRAO', base: bases.length ? bases.join(' + ') : null, temas }
}
