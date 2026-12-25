// Segundo Cérebro · conhecimento da operação (ordem do João, 25/12/2026, repassada pelo Ultron):
// "todo o conhecimento que a gente tem em relação à operação dentro do cérebro; depois as
// ramificações, habilidades e funções do sistema nascem dele, uma a uma".
//
// De onde vem cada ficha (nada inventado: só o que o sistema já usa ou já foi aprovado):
// - JORNADA: as 10 etapas, as fases, os motivos de perda por etapa e o destino de cada motivo
//   (lib/etapasJornada.ts, PDF 01 e decisão do dono de 06/11/2026). Regra em vigor no sistema.
// - METRICAS: o dicionário de métricas (lib/metricas.ts, FICHAS_PADRAO): nome, definição,
//   fórmula, fonte e responsável. O VALOR nunca entra: é calculado na hora, nas telas.
// - ATENDIMENTO: os fluxos padrão de atendimento v1 de 20/12/2026, revisados com o João
//   mensagem por mensagem (lib/fluxosAtendimentoPadrao.ts, cópia idêntica da leitura da equipe).
// - CREDITO: simulação de financiamento e pré-análise nos bancos parceiros, como o sistema
//   faz hoje (docs/assistente-comercial/SIMULACAO_FINANCIAMENTO.md, lib/assistenteSimulacao.ts).
// - METAS, DECISOES e SOCIAL vêm do banco de cada conta (metas do funil, decisões do Daily e
//   respostas rápidas do Social Media) e são montadas em lerOperacaoDaConta.
//
// Regras: valor em R$ nunca entra (P1: o texto passa por semReais); tudo entra RECEBIDA,
// esperando o OK do João ("nada vira verdade sem o OK dele"); nada é apagado.
import { ETAPAS, NOME_ETAPA, NOME_MOTIVO, NOME_DESTINO, MOTIVOS_DA_ETAPA, destinoDoMotivo, faseDa, type DestinoPerda } from './etapasJornada'
import { FICHAS_PADRAO } from './metricas'
import { FLUXOS_PADRAO, FLUXOS_PADRAO_VERSAO, REGRAS_FLUXOS_PADRAO } from './fluxosAtendimentoPadrao'

export const AREAS_OPERACAO = ['JORNADA', 'METRICAS', 'ATENDIMENTO', 'CREDITO', 'METAS', 'DECISOES', 'SOCIAL'] as const
export type AreaOperacao = typeof AREAS_OPERACAO[number]
export const NOME_AREA_OPERACAO: Record<AreaOperacao, string> = {
  JORNADA: 'Jornada de compra', METRICAS: 'Métricas e indicadores', ATENDIMENTO: 'Fluxos de atendimento',
  CREDITO: 'Crédito e financiamento', METAS: 'Metas do funil', DECISOES: 'Decisões do Daily', SOCIAL: 'Respostas do Social Media',
}

export interface FichaOperacao {
  /** Chave estável: vira o origemId da afirmação. O prefixo até o primeiro "-" é a área em minúsculas. */
  chave: string
  area: AreaOperacao
  enunciado: string
  explicacao: string
  /** Onde a regra vive no sistema (para o João conferir). */
  ondeVive: string
  /** Quem lê depois de aprovada: a mesma regra das telas. */
  visivel: 'EQUIPE' | 'DONO' | 'SOCIAL_MEDIA'
  palavrasChave: string[]
  /** Já aplicada pelo sistema (regra no código) ou só registrada. */
  emVigor: boolean
}

/** Tira valor em reais do texto (P1). O valor continua na tela de origem. */
export function semReais(t: string): string {
  return t.replace(/\*?R\$\s?\*?\s?\d[\d.,]*(\s?(mil|k)\b)?\*?/gi, '‹valor em R$›')
}

export const areaDaChave = (chave: string): AreaOperacao | null => {
  const p = chave.split('-')[0].toUpperCase()
  return (AREAS_OPERACAO as readonly string[]).includes(p) ? p as AreaOperacao : null
}

const NOME_FASE = { PRE_VENDA: 'pré-venda', VENDA: 'venda', FECHAMENTO: 'fechamento' } as const
const palavras = (...xs: string[]) => [...new Set(xs.flatMap(x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/)).filter(p => p.length > 2))]

// ---------- Jornada ----------
function fichasJornada(): FichaOperacao[] {
  const onde = 'lib/etapasJornada.ts (PDF 01)'
  const lista: FichaOperacao[] = [{
    chave: 'jornada-etapas', area: 'JORNADA', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
    enunciado: `A jornada de compra tem 10 etapas: ${ETAPAS.map(e => NOME_ETAPA[e]).join(' → ')}.`,
    explicacao: 'Três fases: pré-venda (Lead até SQL), venda (Negociação até Visita confirmada) e fechamento (Venda). Toda conversão, perda e meta do funil é contada nessas etapas.',
    palavrasChave: palavras('jornada etapas funil fases pre-venda venda fechamento', ...ETAPAS.map(e => NOME_ETAPA[e])),
  }]
  ETAPAS.forEach((e, i) => {
    const motivos = MOTIVOS_DA_ETAPA[e]
    lista.push({
      chave: `jornada-etapa-${e.toLowerCase()}`, area: 'JORNADA', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
      enunciado: `Etapa ${i + 1} · ${NOME_ETAPA[e]} (fase de ${NOME_FASE[faseDa(e)]}): perda só por ${motivos.map(m => NOME_MOTIVO[m].toLowerCase()).join(', ')}.`,
      explicacao: `Quem registra a perda escolhe só o motivo; o sistema aplica o destino: ${motivos.map(m => { const d = destinoDoMotivo(m); return `${NOME_MOTIVO[m]} → ${d ? NOME_DESTINO[d] : 'sem destino'}` }).join('; ')}.`,
      palavrasChave: palavras(`etapa ${NOME_ETAPA[e]} perda motivo destino`, ...motivos.map(m => NOME_MOTIVO[m])),
    })
  })
  const destinos = Object.keys(NOME_DESTINO) as DestinoPerda[]
  lista.push({
    chave: 'jornada-destinos-perda', area: 'JORNADA', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
    enunciado: 'Cada motivo de perda tem um destino fixo: não conta como perda, encerrada ou uma das filas da Reativação.',
    explicacao: destinos.map(d => `${NOME_DESTINO[d]}: ${Object.keys(NOME_MOTIVO).filter(m => destinoDoMotivo(m) === d).map(m => NOME_MOTIVO[m]).join(', ') || '—'}`).join('. ') + '.',
    palavrasChave: palavras('destino perda reativacao encerrada descartada sem resposta interesse negociacao retomada'),
  }, {
    chave: 'jornada-decisao-mql', area: 'JORNADA', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
    enunciado: 'Decisão do dono (06/11/2026): no MQL, "desistiu depois da simulação" vai para Reativação · negociação interrompida e "não autorizou a análise" vai para Reativação · interesse não convertido.',
    explicacao: 'Os dois motivos não estavam na tabela do PDF 01; o dono decidiu o destino.',
    palavrasChave: palavras('mql simulacao analise reativacao decisao dono'),
  }, {
    chave: 'jornada-cliente-bloqueado', area: 'JORNADA', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
    enunciado: 'Cliente que pediu para não ser contatado fica bloqueado: nunca recebe abordagem ativa, campanha nem sugestão.',
    explicacao: 'O motivo "Pediu para não ser contatado" encerra a oportunidade e bloqueia o cliente em todas as filas.',
    palavrasChave: palavras('bloqueado nao contatar campanha abordagem lgpd'),
  }, {
    chave: 'jornada-fora-reativacao', area: 'JORNADA', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
    enunciado: 'Perdas encerradas e descartadas não voltam: não entram na Reativação.',
    explicacao: 'Só os destinos de Reativação alimentam as filas de retomada.',
    palavrasChave: palavras('reativacao encerrada descartada retomada'),
  })
  return lista
}

// ---------- Métricas ----------
const NOME_UNIDADE = { QTD: 'quantidade', PCT: 'percentual', BRL: 'valor em reais', MIN: 'minutos', DIAS: 'dias', X: 'vezes' } as const
function fichasMetricas(): FichaOperacao[] {
  return FICHAS_PADRAO.map(m => {
    const todos = ['SUPERVISOR', 'VENDEDOR'].every(p => (m.quemVe as string[]).includes(p))
    return {
      chave: `metricas-${m.chave.replace(/_/g, '-')}`, area: 'METRICAS' as const, emVigor: !m.naoDefinido, visivel: todos ? 'EQUIPE' as const : 'DONO' as const,
      ondeVive: 'lib/metricas.ts (dicionário de métricas, PDF 04)',
      enunciado: `${m.nome}: ${m.definicao}.`,
      explicacao: [
        `Fórmula: ${m.formula}.`, `Fonte: ${m.fonte}.`, `Unidade: ${NOME_UNIDADE[m.unidade]}; melhor quando ${m.melhor === 'MAIOR' ? 'sobe' : m.melhor === 'MENOR' ? 'desce' : 'fica estável'}.`,
        `Responsável: ${m.responsavel}.`, m.retrato ? 'É retrato de agora (não depende do período).' : `Janela: ${m.janela}.`,
        m.naoDefinido ? `Ainda sem fonte no sistema: ${m.naoDefinido}` : 'O valor é calculado na hora, nas telas; nunca é copiado para o cérebro.',
      ].join(' '),
      palavrasChave: palavras(`metrica indicador kpi ${m.nome} ${m.fonte} ${m.chave}`),
    }
  })
}

// ---------- Atendimento ----------
function fichasAtendimento(): FichaOperacao[] {
  const onde = `Conversas → Fluxos padrão · ${FLUXOS_PADRAO_VERSAO.fonte}`
  const lista: FichaOperacao[] = [{
    chave: 'atendimento-fluxos-v1', area: 'ATENDIMENTO', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
    enunciado: `Os fluxos padrão de atendimento são a versão ${FLUXOS_PADRAO_VERSAO.versao} de ${FLUXOS_PADRAO_VERSAO.data}, revisados com o João mensagem por mensagem: ${FLUXOS_PADRAO.length} fluxos.`,
    explicacao: `${FLUXOS_PADRAO_VERSAO.status}. Fluxos: ${FLUXOS_PADRAO.map(f => f.titulo).join('; ')}.`,
    palavrasChave: palavras('fluxos atendimento whatsapp padrao versao roteiro'),
  }]
  REGRAS_FLUXOS_PADRAO.forEach((r, i) => lista.push({
    chave: `atendimento-regra-${i + 1}`, area: 'ATENDIMENTO', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
    enunciado: semReais(r), explicacao: `Regra ${i + 1} de ${REGRAS_FLUXOS_PADRAO.length} que valem para todos os fluxos de atendimento (v1, 20/12/2026).`,
    palavrasChave: palavras('regra atendimento fluxo', r),
  }))
  lista.push({
    chave: 'atendimento-medias-parcela', area: 'ATENDIMENTO', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
    enunciado: 'Nos fluxos, a parcela é apresentada pela média aprovada por modelo (base FIPE, 48 vezes, juros de 2,50% ao mês, sem entrada), sempre em dia, semana e mês.',
    explicacao: 'Os valores por modelo ficam na tela Fluxos padrão; valor em reais não entra no cérebro.',
    palavrasChave: palavras('parcela media fipe juros dia semana mes'),
  })
  for (const f of FLUXOS_PADRAO) lista.push({
    chave: `atendimento-fluxo-${f.id.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`, area: 'ATENDIMENTO', emVigor: true, visivel: 'EQUIPE', ondeVive: onde,
    enunciado: semReais(`${f.titulo}: ${f.caminho}.`),
    explicacao: semReais(f.mensagens.map(m => `Mensagem ${m.numero}: ${m.texto}${m.nota ? ` (${m.nota})` : ''}`).join('\n\n')),
    palavrasChave: palavras(`fluxo atendimento ${f.titulo} ${f.caminho}`),
  })
  return lista
}

// ---------- Crédito ----------
function fichasCredito(): FichaOperacao[] {
  const onde = 'Assistente Comercial → Simulação · docs/assistente-comercial/SIMULACAO_FINANCIAMENTO.md'
  const f = (chave: string, enunciado: string, explicacao: string, chaves: string): FichaOperacao =>
    ({ chave: `credito-${chave}`, area: 'CREDITO', emVigor: true, visivel: 'EQUIPE', ondeVive: onde, enunciado, explicacao, palavrasChave: palavras(`credito financiamento ${chaves}`) })
  return [
    f('simulacao', 'O lead chega ao vendedor já com uma simulação (entrada, prazo e parcela) e a leitura de quanto a parcela pesa no orçamento dele.',
      'A simulação é por regra, sem IA. Começa desligada e só liga depois de a loja salvar as taxas de referência por prazo, a entrada mínima e o comprometimento máximo da renda (padrão 30%). Sem preço da moto no estoque, não simula.', 'simulacao parcela entrada prazo renda'),
    f('simulacao-cliente', 'O cliente vê as parcelas por prazo, a entrada usada, a taxa de referência e o aviso "simulação ilustrativa, sem IOF e tarifas, sujeita à análise de crédito". Nada é chamado de "aprovado".',
      'O preço da moto só aparece se "Preço no WhatsApp" estiver ligado.', 'simulacao aviso cliente aprovado'),
    f('leitura-parcela', 'A leitura da parcela tem três faixas: cabe no bolso (dentro do comprometimento máximo), apertada (até 10 pontos acima) ou não cabe.',
      'Vira etiqueta no CRM (Simulou, Parcela cabe, Parcela apertada, Parcela não cabe) e entra na nota do lead: +5 por ter simulado, +10 se cabe, −10 se não cabe.', 'parcela cabe apertada etiqueta nota lead'),
    f('bancos', 'A loja trabalha com Santander, BV e PAN; nenhum dos três publica API aberta para lojista, então a pré-análise é feita pelo portal de cada banco.',
      'A ficha fica na conversa com "Copiar ficha" para colar no portal de cada banco.', 'santander bv pan banco portal pre-analise'),
    f('pre-analise', 'Depois da simulação, o robô pergunta se o cliente autoriza a pré-análise nos bancos; com o sim, pede CPF e data de nascimento. A pergunta, a resposta e o horário ficam guardados (LGPD).',
      '"Não", "agora não" ou "não quero" encerram normalmente e não contam como pedido para parar de receber mensagens. Só o vendedor da conversa e a gestão veem a ficha.', 'pre-analise autorizacao cpf lgpd ficha'),
    f('resposta-banco', 'Cada banco responde a enviar, em análise, aprovada (entrada, prazo, parcela e taxa) ou recusada. Crédito aprovado leva o lead de Abordado para Negociação, e a aprovação enviada ao cliente conta como Proposta.',
      'Nota do lead: +10 pela autorização, +20 se algum banco aprovou, −20 se todos recusaram. A condição vai ao cliente "sujeita à confirmação dos documentos pelo banco". Placar por banco em 30 dias: fichas, % de aprovação e taxa média.', 'aprovada recusada negociacao proposta placar'),
    f('privacidade', 'CPF e data de nascimento nunca vão para a IA, nem para o aviso no WhatsApp do vendedor, nem para as respostas do roteiro; a renda e valores em reais também não vão para a IA.',
      'O filtro de todas as camadas de IA mascara CPF e datas de nascimento; a mensagem em que o cliente informou a renda vai mascarada.', 'privacidade cpf nascimento ia renda'),
  ]
}

/** Catálogo fixo (igual para toda conta): jornada, métricas, atendimento e crédito. */
export const FICHAS_OPERACAO: FichaOperacao[] = [...fichasJornada(), ...fichasMetricas(), ...fichasAtendimento(), ...fichasCredito()]
  .map(f => ({ ...f, enunciado: semReais(f.enunciado), explicacao: semReais(f.explicacao) }))

// ---------- Da conta (banco) ----------
type Prisma = typeof import('./prisma').prisma
const NOME_ETAPA_META: Record<string, string> = { LEAD: 'Lead', ABORDADO: 'Abordado', NEGOCIACAO: 'Negociação', PROPOSTA: 'Proposta', FECHADO: 'Fechado' }

/** Metas do funil, decisões do Daily e respostas rápidas do Social Media de uma conta. */
export async function lerOperacaoDaConta(prisma: Prisma, usuarioId: string): Promise<FichaOperacao[]> {
  const [metas, decisoes, respostas] = await Promise.all([
    prisma.metaFunilProLabore.findMany({ where: { usuarioId }, select: { etapa: true, metaPct: true, tipoMeta: true } }),
    prisma.dailyDecisao.findMany({ where: { usuarioId }, select: { id: true, texto: true, bloco: true, prioridade: true, prazo: true, responsaveis: true }, orderBy: { criadoEm: 'desc' } }),
    prisma.smRespostaRapida.findMany({ where: { usuarioId }, select: { id: true, titulo: true, texto: true } }),
  ])
  const lista: FichaOperacao[] = []
  for (const m of metas) {
    const nome = NOME_ETAPA_META[m.etapa] ?? m.etapa
    const pct = `${Math.round(m.metaPct * 1000) / 10}%`
    lista.push({
      chave: `metas-funil-${m.etapa.toLowerCase()}`, area: 'METAS', emVigor: true, visivel: 'EQUIPE', ondeVive: 'Configurações → Metas do funil',
      enunciado: m.tipoMeta === 'MAXIMO_CUSTO' ? `Meta do funil em ${nome}: teto de custo por resultado.`
        : m.tipoMeta === 'MAXIMO_PERDA' ? `Meta do funil em ${nome}: perda máxima de ${pct}.` : `Meta do funil em ${nome}: conversão mínima de ${pct}.`,
      explicacao: m.tipoMeta === 'MAXIMO_CUSTO' ? 'O valor do teto em reais fica na tela de metas e não entra no cérebro.' : 'Definida pela gestão; quando muda, a ficha volta para a aprovação do João.',
      palavrasChave: palavras(`meta funil ${nome} conversao okr`),
    })
  }
  for (const d of decisoes) lista.push({
    chave: `decisoes-daily-${d.id}`, area: 'DECISOES', emVigor: true, visivel: 'EQUIPE', ondeVive: 'Daily ao vivo → decisões',
    enunciado: semReais(d.texto),
    explicacao: `Decidido no Daily (${d.bloco}), prioridade ${d.prioridade.toLowerCase()}, prazo ${d.prazo.toISOString().slice(0, 10).split('-').reverse().join('/')}${d.responsaveis.length ? `, ${d.responsaveis.length} responsável(is)` : ''}.`,
    palavrasChave: palavras(`decisao daily ${d.bloco}`, d.texto),
  })
  for (const r of respostas) lista.push({
    chave: `social-resposta-${r.id}`, area: 'SOCIAL', emVigor: true, visivel: 'SOCIAL_MEDIA', ondeVive: 'Social Media → Respostas rápidas',
    enunciado: semReais(`Resposta rápida "${r.titulo}": ${r.texto}`), explicacao: 'Texto usado pelo Social Media nas respostas do Instagram.',
    palavrasChave: palavras(`resposta rapida social instagram ${r.titulo}`),
  })
  return lista
}
