// Carta de cada departamento, ramificação e agente (Etapa 2 do pacote do João, ligação de 25/12/2026).
//
// Missão, visão, valores e objetivo, criados por nós (Ultron e Claude) e morando no cérebro como ficha. Toda
// melhoria passa por esse norte antes de entrar: a proposta de consenso cita a carta que ela serve e só é
// aplicada se essa carta já for verdade (lib/autonomiaAgentes.ts).
//
// Hierarquia do norte: departamento (topo) → ramificação e agente (a carta de cima é a do departamento). A
// carta de baixo só entra por consenso depois que a de cima é verdade.
//
// PROVENIÊNCIA (honesta): rascunho do Claude em 25/12/2026 a partir do que já está no sistema — departamentos
// aprovados pelo João em 22/12, os nove motores do Blueprint (pergunta, entrega, métrica principal), as fichas
// dos agentes dos núcleos (objetivo, indicadores, limites) e as regras do João (P1, nada apagado, prova antes,
// palavra final dele). Nada aqui é decisão do João: cada carta nasce esperando e entra pelo OK dele ou pelo
// consenso Ultron + Claude, com prova. O objetivo de cada carta aponta para uma métrica que já existe ou diz
// que ainda falta medir.
import { DEPARTAMENTOS, MOTORES, NOME_DEPARTAMENTO_USE, type ChaveDepartamento } from './cerebroMetodologia'
import { FICHAS_AGENTES, type FichaAgente } from './cerebroNucleo'
import { FICHAS_NUCLEO_01 } from './cerebroNucleo01'
import { FICHAS_NUCLEO_02 } from './cerebroNucleo02'
import { FICHAS_NUCLEO_04 } from './cerebroNucleo04'
import { FICHAS_NUCLEO_05 } from './cerebroNucleo05'

export type TipoCarta = 'DEPARTAMENTO' | 'RAMIFICACAO' | 'AGENTE'
export interface Carta {
  chave: string // carta-dep-crm | carta-ramo-m06-comercial | carta-agente-assistente-comercial
  tipo: TipoCarta
  nome: string
  missao: string
  visao: string
  valores: string[]
  objetivo: string
  medidoPor: string
  acima: string | null // chave da carta de cima (norte do norte)
  nucleo: '01' | '02' | '03' | '04' | '05' | null
}

/** Valores que valem para todos (regras do João). */
export const VALORES_COMUNS = [
  'Prova antes de afirmar: sem número ou fonte, diz "não sei".',
  'Nada é apagado: toda mudança vira versão e pode voltar atrás.',
  'A IA nunca vê valor em R$, CPF ou data de nascimento.',
  'Nada sai para cliente fora do fluxo aprovado.',
  'Dinheiro, preço e condição ao cliente, apagar e falar em nome do João são só dele; na divergência a palavra final é dele.',
]

type DadosDep = { missao: string; visao: string; valores: string[]; objetivo: string; medidoPor: string; nucleo: Carta['nucleo'] }
const DEP: Record<ChaveDepartamento, DadosDep> = {
  OFERTA: { nucleo: '03', missao: 'Montar ofertas que o cliente aceita e que dão dinheiro para a loja.', visao: 'Cada moto do estoque com oferta clara, válida e aprovada.', valores: ['Preço e condição só saem com o OK do João.'], objetivo: 'Aumentar o aceite por oferta.', medidoPor: 'Aceite por oferta (motor 04)' },
  DEMANDA: { nucleo: '02', missao: 'Trazer leads com origem registrada pelo menor custo por lead qualificado.', visao: 'Leads suficientes para a meta de vendas, sem desperdício de verba.', valores: ['Verba nova só com ordem do João.', 'Lead sem origem não conta.'], objetivo: 'Baixar o custo por lead qualificado mantendo o volume da meta.', medidoPor: 'Custo por lead qualificado (motor 05)' },
  CRM: { nucleo: '04', missao: 'Não deixar lead nem cliente sem próximo passo.', visao: 'Funil sem lead parado, toda perda com motivo e destino, cliente que volta e indica.', valores: ['Toda perda tem motivo.', 'Lead parado é problema do sistema, não só da pessoa.'], objetivo: 'Subir a conversão por etapa e as vendas por indicação e recompra.', medidoPor: 'Conversão por etapa e por coorte (motor 06); vendas por indicação e recompra (motor 08)' },
  COMERCIAL: { nucleo: '03', missao: 'Transformar lead em venda com o atendimento padrão.', visao: 'Toda conversa segue os fluxos aprovados e termina em venda ou perda com motivo.', valores: ['Fluxo aprovado antes de improviso.', 'Compromisso do cliente antes de condição.'], objetivo: 'Subir a conversão de lead em venda.', medidoPor: 'Conversão por etapa e por coorte (motor 06)' },
  DINHEIRO: { nucleo: '05', missao: 'Saber se cada venda dá dinheiro.', visao: 'Margem por venda e custo máximo de aquisição conhecidos antes de gastar.', valores: ['Valor em R$ fica nas telas, nunca na IA.'], objetivo: 'Proteger a contribuição por venda.', medidoPor: 'Contribuição por venda (motor 03)' },
  CEREBRO: { nucleo: '01', missao: 'Guardar, estudar e ensinar o conhecimento da operação.', visao: 'Todo o conhecimento da loja no cérebro, aprovado, usado pelos agentes e melhorado pelo resultado.', valores: ['Conhecimento sem fonte não vira verdade.', 'O que não sabe, pesquisa ou declara que falta.'], objetivo: 'Transformar achados em testes e testes em conhecimento aprovado.', medidoPor: 'Achados que viraram teste (motor 01; contagem ainda não é métrica do dicionário)' },
  EQUIPE: { nucleo: '05', missao: 'Dar a cada pessoa a meta, a rotina e a ajuda de que precisa.', visao: 'Meta batida com previsão confiável e ninguém sem ajuda.', valores: ['Cobrança com número e plano, nunca sem.'], objetivo: 'Reduzir o erro da previsão da meta.', medidoPor: 'Erro da previsão (motor 09)' },
  OPERACAO: { nucleo: '04', missao: 'Cumprir o que foi prometido na venda: documentação, entrega e pós-venda.', visao: 'Entrega no prazo e sem pendência.', valores: ['Promessa feita é promessa cumprida.'], objetivo: 'Entregar no prazo sem pendência.', medidoPor: 'Entregas no prazo sem pendência (motor 07; ainda falta medir o prazo por venda)' },
}

const depChave = (d: ChaveDepartamento) => `carta-dep-${d.toLowerCase()}`

// Departamento de cada agente dos núcleos (o nome do departamento na ficha do agente é o do núcleo; aqui é o da USE).
const DEP_DO_AGENTE: Record<string, ChaveDepartamento> = {
  'assistente-comercial': 'COMERCIAL', 'copiloto-comercial': 'COMERCIAL', detectores: 'CRM',
  'diagnostico-departamentos': 'CEREBRO', disparo: 'DEMANDA', 'detectores-marketing': 'DEMANDA',
  'detectores-operacao': 'OPERACAO', 'ajuste-mensal': 'EQUIPE', 'resumo-do-hoje': 'EQUIPE',
  // Alinhamento aos 12 (29/12): cada agente com o norte no departamento onde trabalha.
  'social-media-ia': 'DEMANDA', 'resgate-reativacao': 'COMERCIAL',
}
/** Agentes que trabalham em departamento novo dos 12 (01 e 11): o norte acima é a carta desse departamento. */
const NORTE_NOS_12: Record<string, { acima: string; nome: string }> = {
  'leitura-executiva': { acima: 'carta-dep-estrategia', nome: '01 Estratégia e Inteligência Empresarial' },
  'diario-decisoes': { acima: 'carta-dep-estrategia', nome: '01 Estratégia e Inteligência Empresarial' },
  'diagnostico-departamentos': { acima: 'carta-dep-dados', nome: '11 Dados, Inteligência e Performance' },
  'motor-recomendacoes': { acima: 'carta-dep-dados', nome: '11 Dados, Inteligência e Performance' },
}

function cartaDeAgente(a: FichaAgente): Carta {
  const dep = DEP_DO_AGENTE[a.chave] ?? 'CEREBRO'
  const n12 = NORTE_NOS_12[a.chave]
  return {
    chave: `carta-agente-${a.chave}`, tipo: 'AGENTE', nome: a.nome, nucleo: a.nucleo as Carta['nucleo'],
    missao: a.ficha.objetivo,
    visao: `Subir de autonomia só por prova: hoje no nível ${a.autonomia}${a.autonomia >= 3 ? ' (já autorizado pelo dono)' : ''}, cada nível novo com teste, reversão e o norte do departamento ${n12?.nome ?? NOME_DEPARTAMENTO_USE[dep]}.`,
    valores: a.ficha.limites,
    objetivo: `Melhorar ${a.ficha.indicadores[0] ?? 'o indicador da ficha'}.`,
    medidoPor: a.ficha.indicadores.join('; ') || 'indicador ainda não definido na ficha',
    acima: n12?.acima ?? depChave(dep),
  }
}

const AGENTES_DE_PENSAMENTO: Carta[] = [
  { chave: 'carta-agente-governanca', tipo: 'AGENTE', nome: 'Governança (travas e riscos)', nucleo: null, acima: 'carta-dep-governanca',
    missao: 'Mostrar no mesmo dia qualquer trava violada (RLS, opt-out, faixa de autonomia) e cobrar a correção de quem é dono.',
    visao: 'Nenhuma trava violada.',
    valores: ['Lê e cobra; não liga nem desliga RLS, não muda autorização de contato e não reverte consenso.', 'Quem pediu para parar, para: envio depois do opt-out é violação, sempre.', 'Nunca vê telefone nem texto de mensagem: só contagens e nomes de tabela.', 'Executado pelo Ultron e pelo Claude pela rota de serviço de governança.'],
    objetivo: 'Manter as travas sem violação.', medidoPor: 'Travas violadas (dicionário: travas_violadas)' },
  { chave: 'carta-agente-dados', tipo: 'AGENTE', nome: 'Dados (fonte única e previsão)', nucleo: '05', acima: 'carta-dep-dados',
    missao: 'Mostrar onde o número não bate entre telas e quanto a previsão do mês errou, e cobrar a correção na fonte.',
    visao: 'O mesmo número em todas as telas, e a previsão do mês confiável.',
    valores: ['Mede; não decide (01) e não age no lugar de cada departamento.', 'Número sem definição no dicionário não é número.', 'Nunca vê valor em R$: só contagens e o erro em %.', 'Executado pelo Ultron e pelo Claude pela rota de serviço de dados.'],
    objetivo: 'Zerar a divergência entre telas e reduzir o erro da previsão.', medidoPor: 'Divergências (teste diário) e erro da previsão (dicionário: erro_previsao)' },
  { chave: 'carta-agente-tecnologia', tipo: 'AGENTE', nome: 'Tecnologia (saúde das automações)', nucleo: null, acima: 'carta-dep-tecnologia',
    missao: 'Mostrar no mesmo dia onde a automação falhou (disparo, robô, fila, sessão do WhatsApp) e cobrar o conserto de quem é dono.',
    visao: 'Automação que não falha em silêncio.',
    valores: ['Lê e cobra; não reenvia, não repareia sessão, não religa robô e não muda configuração.', 'Reparear WhatsApp só com a pessoa presente, nunca automático.', 'Nunca vê número de telefone nem conteúdo de mensagem: só contagens e classes de erro.', 'Executado pelo Ultron e pelo Claude pela rota de serviço de tecnologia.'],
    objetivo: 'Reduzir as falhas de automação.', medidoPor: 'Falhas de automação (dicionário: falhas_automacao)' },
  { chave: 'carta-agente-pessoas', tipo: 'AGENTE', nome: 'Pessoas (meta e plano)', nucleo: '05', acima: 'carta-dep-equipe',
    missao: 'Mostrar quem está fora do ritmo da própria meta e cobrar o plano com número para cada pessoa.',
    visao: 'Ninguém abaixo da meta sem plano e ninguém sem meta definida.',
    valores: ['Lê e cobra; não muda meta, não aplica medida e não fala com o vendedor em nome do João.', 'Nunca vê valor em R$: só o percentual da meta e se está no ritmo.', 'Ocorrência é só contagem: nunca o motivo nem a descrição.', 'Executado pelo Ultron e pelo Claude pela rota de serviço de pessoas.'],
    objetivo: 'Subir os vendedores no ritmo da meta.', medidoPor: 'Vendedores no ritmo da meta (dicionário: vendedores_no_ritmo_da_meta)' },
  { chave: 'carta-agente-controladoria', tipo: 'AGENTE', nome: 'Controladoria', nucleo: '05', acima: 'carta-dep-dinheiro',
    missao: 'Conferir que cada venda fecha na conta: comissão definida, pagamento que bate com as vendas e gasto registrado.',
    visao: 'Nenhuma comissão paga sem conferência e nenhuma venda sem comissão definida.',
    valores: ['Lê e cobra; não paga, não muda valor nem lança nada: isso é só do João.', 'Nunca vê valor em R$: só contagens e se está medido.', 'Margem só com custo real da moto; sem fonte, não chuta.', 'Executado pelo Ultron e pelo Claude pela rota de serviço do financeiro.'],
    objetivo: 'Proteger a contribuição por venda.', medidoPor: 'Custo por venda (dicionário: custo_por_venda); vendas com comissão definida; divergências entre Vendas e Financeiro' },
  { chave: 'carta-agente-retencao', tipo: 'AGENTE', nome: 'Retenção (pós-venda)', nucleo: '04', acima: 'carta-dep-experiencia',
    missao: 'Acompanhar o cliente depois da venda: cobrar o pós-venda atrasado e lembrar a revisão que chega, para ele voltar e indicar.',
    visao: 'Nenhum contato do pós-venda atrasado e todo cliente lembrado na revisão.',
    valores: ['Lê e cobra; não manda mensagem ao cliente: quem fala com o cliente é a equipe.', 'Nunca vê valor em R$ nem nome de cliente.', 'Executado pelo Ultron e pelo Claude pela rota de serviço da retenção.'],
    objetivo: 'Subir as vendas por indicação e recompra.', medidoPor: 'Vendas por indicação e recompra (dicionário: vendas_indicacao_recompra); pós-venda em dia (pos_venda_em_dia)' },
  { chave: 'carta-agente-ofertas', tipo: 'AGENTE', nome: 'Ofertas (vitrine)', nucleo: '03', acima: 'carta-dep-oferta',
    missao: 'Deixar cada moto à venda pronta para a oferta e cobrar a proposta vencida ou sem validade.',
    visao: 'Toda moto com preço, foto e vídeo, nenhuma parada sem oferta nova e nenhuma proposta vencida chegando ao cliente.',
    valores: ['Lê e cobra; não muda preço nem condição: isso é só do João.', 'Nunca vê valor em R$: só se a moto tem preço ou não.', 'Executado pelo Ultron e pelo Claude pela rota de serviço da vitrine.'],
    objetivo: 'Subir o aceite das propostas.', medidoPor: 'Aceite das propostas (dicionário: aceite_propostas); motos paradas; propostas vencidas sem resposta' },
  { chave: 'carta-agente-laboratorio', tipo: 'AGENTE', nome: 'Laboratório (P&D)', nucleo: '03', acima: 'carta-dep-pd',
    missao: 'Acompanhar todo experimento e toda melhoria aplicada até o resultado medido, e cobrar o que falta.',
    visao: 'Nenhum experimento vencido sem decisão e nenhuma melhoria aplicada sem métrica de efeito.',
    valores: ['Lê e cobra; não decide nem muda dado: distribuir ou reverter é do dono.', 'Executado pelo Ultron e pelo Claude pela rota de serviço do laboratório.'],
    objetivo: 'Experimentos com resultado medido todo mês.', medidoPor: 'Experimentos com resultado (30 dias); experimentos vencidos sem decisão; melhorias sem métrica de efeito' },
  { chave: 'carta-agente-ultron', tipo: 'AGENTE', nome: 'Ultron', nucleo: '01', acima: depChave('CEREBRO'),
    missao: 'Executar no sistema, vigiar erro e explicar as melhorias ao João.',
    visao: 'Toda melhoria chega ao João explicada, com número e com o cálculo de se compensou.',
    valores: ['Executa só o que tem prova e consenso, ou ordem do João.', 'Relatório curto: decisão, prova, próximo passo.'],
    objetivo: 'Pedidos da fila respondidos no prazo e relatórios entregues ao João.', medidoPor: 'Pedidos da fila respondidos no prazo (medição da fila)' },
  { chave: 'carta-agente-claude', tipo: 'AGENTE', nome: 'Claude', nucleo: '01', acima: depChave('CEREBRO'),
    missao: 'Estudar, propor e construir as melhorias do ARIES com prova.',
    visao: 'Cada ramificação nova construída a partir do conhecimento do cérebro, testada e reversível.',
    valores: ['PR própria, prova e merge só com ordem do João.', 'Declara o limite: só age quando o João abre uma conversa.'],
    objetivo: 'Melhorias que entram com teste verde e sem reversão.', medidoPor: 'Consensos aplicados sem reversão; PRs com testes verdes' },
]

/**
 * Departamentos novos da estrutura de 12 (28/12/2026, aprovada pelo João; lib/cerebroEstrutura.ts). Entram como
 * rascunho para o OK dele. As 8 cartas de departamento de antes ficam como estão (chave e texto): trocar a chave
 * arquivaria a carta e quebraria o norte do histórico; o nome novo delas aparece só na tela, pelo cadastro.
 * Só a do 01 (Estratégia, a primeira na ordem do João) sai completa; as outras saem curtas, para crescer depois.
 */
export const DEPARTAMENTOS_NOVOS: Carta[] = [
  { chave: 'carta-dep-estrategia', tipo: 'DEPARTAMENTO', nome: 'Departamento 01 · Estratégia e Inteligência Empresarial', nucleo: '01', acima: null,
    missao: 'Decidir para onde a loja vai: para quem vende, por que a escolhem e qual a meta do mês.',
    visao: 'Big Meta batida todo mês, com o cliente ideal e o posicionamento escritos e as prioridades de todos os departamentos ligadas a ela.',
    valores: ['A meta nasce da conta com a conversão real, nunca de desejo.', 'Decisão estratégica vira registro com métrica e data de revisão.', 'Mercado e concorrência entram com fonte e data.'],
    objetivo: 'Bater a Big Meta do mês.', medidoPor: 'Big Meta do mês atingida (%); depois, vendas dentro do cliente ideal (%), quando o cliente ideal estiver escrito' },
  { chave: 'carta-dep-pd', tipo: 'DEPARTAMENTO', nome: 'Departamento 02 · Pesquisa e Desenvolvimento', nucleo: '03', acima: null,
    missao: 'Testar na loja o que os departamentos propõem e devolver o resultado medido, para que só o que funciona vire padrão.',
    visao: 'Toda melhoria entra com hipótese e métrica, roda num grupo ou numa janela de 30 dias, e termina com resultado: distribuir, reverter ou não repetir.',
    valores: ['Sem antes e depois medidos, não é resultado.', 'Hipótese sem métrica não entra no laboratório.', 'Experimento vencido sem decisão é cobrado no mesmo dia.', 'Quem decide distribuir ou reverter é o dono, no núcleo de origem.'],
    objetivo: 'Aumentar os experimentos com resultado medido e zerar as melhorias aplicadas sem métrica de efeito.', medidoPor: 'Experimentos com resultado nos últimos 30 dias (dicionário: experimentos_com_resultado); melhorias aplicadas sem métrica de efeito' },
  { chave: 'carta-dep-experiencia', tipo: 'DEPARTAMENTO', nome: 'Departamento 06 · Experiência, Atendimento e Retenção', nucleo: '04', acima: null,
    missao: 'Cuidar do cliente depois da venda para ele voltar e indicar.',
    visao: 'Cliente que comprou volta, indica e fala bem da loja.',
    valores: ['Depois da venda o cliente não fica sem resposta.'],
    objetivo: 'Subir as vendas por indicação e recompra.', medidoPor: 'Vendas por indicação e recompra (dicionário: vendas_indicacao_recompra); pós-venda em dia (pos_venda_em_dia)' },
  { chave: 'carta-dep-tecnologia', tipo: 'DEPARTAMENTO', nome: 'Departamento 10 · Tecnologia, Sistemas e Automação', nucleo: null, acima: null,
    missao: 'Manter de pé os sistemas que executam o processo: robô, disparo, fila e integrações.',
    visao: 'Automação que não falha em silêncio.',
    valores: ['Falha de automação aparece para quem decide, no mesmo dia.'],
    objetivo: 'Reduzir as falhas de automação.', medidoPor: 'Falhas de automação nos últimos 7 dias: disparo, robô e fila (dicionário: falhas_automacao)' },
  { chave: 'carta-dep-dados', tipo: 'DEPARTAMENTO', nome: 'Departamento 11 · Dados, Inteligência e Performance', nucleo: '05', acima: null,
    missao: 'Ser a única fonte de número da loja: dicionário de métricas, funil, previsão e detectores.',
    visao: 'O mesmo número em todas as telas, e a previsão do mês confiável.',
    valores: ['Número sem definição no dicionário não é número.'],
    objetivo: 'Zerar a divergência entre telas e reduzir o erro da previsão.', medidoPor: 'Divergências entre vendas e financeiro (teste diário) e erro da previsão do mês (dicionário: erro_previsao)' },
  { chave: 'carta-dep-governanca', tipo: 'DEPARTAMENTO', nome: 'Departamento 12 · Qualidade, Riscos e Governança', nucleo: null, acima: null,
    missao: 'Vigiar o que pode dar errado: LGPD, opt-out, permissões, segurança dos dados e faixas de autonomia.',
    visao: 'Nenhuma trava violada.',
    valores: ['Quem pediu para parar, para.', 'Ação fora da faixa de autonomia não acontece.'],
    objetivo: 'Manter as travas sem violação.', medidoPor: 'Travas violadas nos últimos 30 dias: RLS, opt-out e faixa de autonomia (dicionário: travas_violadas)' },
]

let memo: Carta[] | null = null
/** Todas as cartas (calculadas na primeira chamada: as fichas dos agentes vêm dos núcleos). */
/** As 6 cartas herdadas que viram departamento dos 12 (ordem do João, 29/12): nome e "medido por" do cadastro dos 12.
 * A chave não muda; o texto muda e a carta volta como rascunho para o OK do João (a versão anterior fica). Missão,
 * visão, valores e objetivo continuam os de antes até o João pedir outros. */
const NOS_12: Record<string, { nome: string; medidoPor: string }> = {
  'carta-dep-oferta': { nome: 'Departamento 03 · Produtos, Serviços e Ofertas', medidoPor: 'Aceite das propostas nos últimos 30 dias (dicionário: aceite_propostas)' },
  'carta-dep-demanda': { nome: 'Departamento 04 · Marketing e Aquisição', medidoPor: 'Custo por lead qualificado nos últimos 30 dias (dicionário: custo_por_lead_qualificado)' },
  'carta-dep-comercial': { nome: 'Departamento 05 · Comercial e Vendas', medidoPor: 'Conversão lead → venda (dicionário: conversao_lead_venda)' },
  'carta-dep-operacao': { nome: 'Departamento 07 · Operações e Processos', medidoPor: 'Entregas no prazo sem pendência nos últimos 90 dias (dicionário: entregas_no_prazo_sem_pendencia)' },
  'carta-dep-dinheiro': { nome: 'Departamento 08 · Financeiro e Controladoria', medidoPor: 'Custo por venda (dicionário: custo_por_venda)' },
  'carta-dep-equipe': { nome: 'Departamento 09 · Pessoas e Desenvolvimento Organizacional', medidoPor: 'Vendedores no ritmo da meta no mês (dicionário: vendedores_no_ritmo_da_meta)' },
}

export function cartas(): Carta[] {
  if (memo) return memo
  const deps: Carta[] = DEPARTAMENTOS.map(d => {
    const x = DEP[d.chave]
    return { chave: depChave(d.chave), tipo: 'DEPARTAMENTO' as const, nome: NOS_12[depChave(d.chave)]?.nome ?? `Departamento ${d.nome}${d.sombra ? ' (sombra)' : ''}`, nucleo: x.nucleo, acima: null, missao: x.missao, visao: x.visao, valores: x.valores, objetivo: x.objetivo, medidoPor: NOS_12[depChave(d.chave)]?.medidoPor ?? x.medidoPor }
  })
  const ramos: Carta[] = MOTORES.map(m => {
    const dono = (m.dono[0] ?? (m.chave === 'm07-entrega' ? 'OPERACAO' : 'CEREBRO')) as ChaveDepartamento
    return {
      chave: `carta-ramo-${m.chave}`, tipo: 'RAMIFICACAO' as const, nome: `Ramificação ${m.numero} · ${m.nome}`, nucleo: DEP[dono].nucleo, acima: depChave(dono),
      missao: `Responder: ${m.pergunta}`,
      visao: `Entregar sempre ${m.entrega.toLowerCase()}, a partir de ${m.recebe.toLowerCase()}.`,
      valores: [`Métodos de referência: ${m.metodos}.`],
      objetivo: `Melhorar ${m.metricaPrincipal.toLowerCase()}.`,
      medidoPor: m.faltaMedir.length ? `${m.metricaPrincipal} (falta medir: ${m.faltaMedir.join('; ')})` : m.metricaPrincipal,
    }
  })
  const agentes = [...FICHAS_AGENTES, ...FICHAS_NUCLEO_01, ...FICHAS_NUCLEO_02, ...FICHAS_NUCLEO_04, ...FICHAS_NUCLEO_05].map(cartaDeAgente)
  memo = [...deps, ...DEPARTAMENTOS_NOVOS, ...ramos, ...agentes, ...AGENTES_DE_PENSAMENTO]
  return memo
}

export const ehCarta = (origemId: string) => origemId.startsWith('carta-')

/** Texto da ficha da carta (o que entra no cérebro). */
export function textoCarta(c: Carta): { enunciado: string; explicacao: string; palavrasChave: string[] } {
  const acima = c.acima ? cartas().find(x => x.chave === c.acima)?.nome ?? c.acima : null
  return {
    enunciado: `Carta · ${c.nome}: ${c.missao}`,
    explicacao: [
      `Missão: ${c.missao}`,
      `Visão: ${c.visao}`,
      `Valores: ${[...c.valores, ...VALORES_COMUNS].join(' · ')}`,
      `Objetivo: ${c.objetivo} Medido por: ${c.medidoPor}.`,
      acima ? `Norte acima: ${acima}.` : 'Norte acima: é o topo (departamento).',
      'Rascunho do Claude (25/12) a partir do que está no sistema; entra pelo OK do João ou pelo consenso Ultron + Claude.',
    ].join('\n'),
    palavrasChave: ['carta', 'missão', 'visão', 'valores', 'objetivo', 'norte', c.tipo.toLowerCase(), ...c.nome.toLowerCase().split(/[^a-zà-ú0-9]+/).filter(p => p.length > 3)],
  }
}

/** Norte sugerido para uma ficha que vai entrar por consenso (o agente pode citar outro). */
const CARTA_DO_DESTINO_ANOTACAO: Record<string, string> = {
  '01': 'carta-dep-estrategia', '02': 'carta-dep-pd', '03': 'carta-dep-oferta', '04': 'carta-dep-demanda',
  '05': 'carta-dep-comercial', '06': 'carta-dep-experiencia', '07': 'carta-dep-operacao', '08': 'carta-dep-dinheiro',
  '09': 'carta-dep-equipe', '10': 'carta-dep-tecnologia', '11': 'carta-dep-dados', '12': 'carta-dep-governanca',
  N1: 'carta-dep-cerebro',
}
export function norteSugerido(origemTabela: string, origemId: string): string | null {
  const anotacao = origemTabela === 'cerebro_ensinamentos' ? /^anotacao-(0[1-9]|1[0-2]|N1)-/.exec(origemId)?.[1] : null
  if (anotacao) return CARTA_DO_DESTINO_ANOTACAO[anotacao]
  if (ehCarta(origemId)) return cartas().find(c => c.chave === origemId)?.acima ?? null
  // Ramificação proposta: serve o departamento dono do motor (o mesmo de cima da carta da ramificação).
  if (origemId.startsWith('ramo-')) return cartas().find(c => c.chave === `carta-${origemId}`)?.acima ?? depChave('CEREBRO')
  if (origemTabela === 'cerebro_operacao') {
    const area = origemId.split('-')[0].toUpperCase()
    const mapa: Record<string, ChaveDepartamento> = { JORNADA: 'CRM', METRICAS: 'CEREBRO', ATENDIMENTO: 'COMERCIAL', CREDITO: 'DINHEIRO', METAS: 'EQUIPE', DECISOES: 'CEREBRO', SOCIAL: 'DEMANDA' }
    return depChave(mapa[area] ?? 'CEREBRO')
  }
  return depChave('CEREBRO')
}
