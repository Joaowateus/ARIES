// Segundo Cérebro · Metodologia USE (Universal Sales Engine), por ordem do João em 24/12/2026.
//
// A USE é a base metodológica; o ARIES é o sistema que estuda, executa e aprende; a MM é o laboratório.
// O cérebro estuda a metodologia contra os números que o próprio sistema já tem, procura oportunidades de
// melhoria e propõe ramificações (departamento → função → agente/ferramenta). Nada vira verdade sem o OK do
// João: cada ficha daqui nasce RECEBIDA e espera a aprovação dele no painel do centro.
//
// PROVENIÊNCIA (honesta):
//   - Seções 9 a 11: texto do João de 23/12, repassado pelo Ultron em 24/12 pelo canal do cérebro, em forma
//     resumida. As fichas trazem o que veio, sem acréscimo; conferir contra o original antes de aprovar.
//   - Departamentos 6+2: aprovados pelo João em 22/12 (tarefa tar-mxy4b47i-80ea7cc0).
//   - Nove motores, ordem do gargalo, níveis de autonomia, ciclo de aprendizado e roteiro: documento
//     "Universal Sales Engine: Blueprint Mestre v1" (Claude Docs da conta do João, 23/12/2026), escrito por um
//     Claude em outra conversa como correção da "estrutura original" do João. Os nomes e o contrato de cada motor
//     vêm de lá; a definição ORIGINAL do João para cada motor não chegou ao cérebro.
//   - Ligação de cada motor com as métricas que o sistema já tem: PROPOSTA do Claude, para o João ajustar.
//   - NÃO RECEBIDO (fica declarado, nada é inventado): seções 1 a 8 da USE e a "estrutura original" (10 fases,
//     25 referências, 5 arquétipos) citada pelo Blueprint.

export interface FichaMetodologia {
  chave: string
  secao: string
  enunciado: string
  explicacao: string
  nucleo: '01' | '02' | '03' | '04' | '05' | null
  palavrasChave: string[]
  /** Já decidido pelo João fora do cérebro (fica registrado; a aprovação aqui confirma). */
  decididoEm?: string
}

const ORIGEM_9_11 = 'Fonte: USE, seções 9 a 11 (João Mateus, 23/12/2026), repassadas pelo Ultron em 24/12 em forma resumida. Conferir contra o texto original antes de aprovar.'

export const PRINCIPIOS_USE = [
  { chave: 'use-principio-justificativa', numero: 1, texto: 'Nenhuma metodologia sem justificativa.' },
  { chave: 'use-principio-finalidade', numero: 2, texto: 'Nenhum processo sem finalidade mensurável.' },
  { chave: 'use-principio-compreender', numero: 3, texto: 'Nenhuma automação antes de compreender o processo.' },
  { chave: 'use-principio-indicador', numero: 4, texto: 'Nenhum indicador sem definição matemática.' },
  { chave: 'use-principio-validacao', numero: 5, texto: 'Nenhuma arquitetura universal sem validação em modelos diferentes.' },
] as const
export type ChavePrincipio = typeof PRINCIPIOS_USE[number]['chave']

export const FICHAS_USE: FichaMetodologia[] = [
  {
    chave: 'use-identidade', secao: '9 a 11', nucleo: '01',
    enunciado: 'A USE (Universal Sales Engine) é a Universal Sales Architecture: metodologia proprietária de engenharia, gestão e otimização de receita.',
    explicacao: `Identidade da metodologia. A USE dá os fundamentos, modelos e processos; o ARIES é o sistema que organiza, executa e aprende; a empresa operada é onde tudo é validado.\n\n${ORIGEM_9_11}`,
    palavrasChave: ['use', 'universal', 'sales', 'engine', 'architecture', 'metodologia', 'receita'],
  },
  {
    chave: 'use-pilares', secao: '9 a 11', nucleo: '01',
    enunciado: 'A USE se apoia em três pilares: Intelligence (inteligência), Execution (execução) e Performance (desempenho).',
    explicacao: `Os três pilares organizam o que a metodologia cobre: entender com dados, executar com processo e medir o resultado.\n\n${ORIGEM_9_11}`,
    palavrasChave: ['pilares', 'intelligence', 'execution', 'performance', 'inteligência', 'execução', 'desempenho'],
  },
  {
    chave: 'use-ciclo', secao: '9 a 11', nucleo: '01',
    enunciado: 'O ciclo da USE é Understand → Engineer → Execute → Scale: compreender, projetar, executar e escalar, nessa ordem.',
    explicacao: `Nenhuma etapa pula a anterior: primeiro se compreende o processo, depois se projeta, executa e só então se escala.\n\n${ORIGEM_9_11}`,
    palavrasChave: ['ciclo', 'understand', 'engineer', 'execute', 'scale', 'compreender', 'escalar'],
  },
  ...PRINCIPIOS_USE.map(p => ({
    chave: p.chave, secao: '9 a 11', nucleo: '05' as const,
    enunciado: `Princípio ${p.numero} da USE: ${p.texto}`,
    explicacao: `Um dos cinco princípios da USE. O cérebro usa este princípio para conferir o próprio sistema e apontar oportunidades de melhoria (estudo da metodologia).\n\n${ORIGEM_9_11}`,
    palavrasChave: ['princípio', 'use', ...p.texto.toLowerCase().replace(/[.]/g, '').split(' ').filter(w => w.length >= 6)],
  })),
  {
    chave: 'use-laboratorio', secao: '9 a 11', nucleo: '04',
    enunciado: 'A USE é validada no laboratório MM/ARIES testando nove frentes: inteligência de mercado, aquisição, qualificação, WhatsApp, gestão de vendedores, conversão, estoque e margem, pós-venda, e IA e automações.',
    explicacao: `A MM Negócios & Veículos é o primeiro laboratório; cada frente precisa de medida e de resultado observado.\n\n${ORIGEM_9_11}`,
    palavrasChave: ['laboratório', 'validação', 'frentes', 'aquisição', 'qualificação', 'whatsapp', 'conversão', 'estoque', 'margem', 'pós-venda', 'automações'],
  },
  {
    chave: 'use-estado-atual', secao: '9 a 11', nucleo: '01',
    enunciado: 'Conclusão do João (23/12): temos uma fundação boa, mas ainda não uma metodologia pronta; temos visão estratégica, biblioteca de referências e arquitetura preliminar.',
    explicacao: `Retrato honesto do ponto de partida: a USE está em construção, e o laboratório é que vai transformá-la em metodologia validada.\n\n${ORIGEM_9_11}`,
    palavrasChave: ['fundação', 'metodologia', 'biblioteca', 'arquitetura', 'preliminar', 'visão'],
  },
  {
    chave: 'use-biblioteca-viva', secao: '9 a 11', nucleo: '01',
    enunciado: 'A biblioteca da USE é viva: as referências entram, são testadas no laboratório e mudam com o resultado.',
    explicacao: `É o papel do Segundo Cérebro: guardar as referências com fonte e confiança, testar e versionar, sem apagar nada.\n\n${ORIGEM_9_11}`,
    palavrasChave: ['biblioteca', 'viva', 'referências', 'versão', 'teste'],
  },
  {
    chave: 'use-blueprint-primeiro', secao: '9 a 11', nucleo: '01',
    enunciado: 'A construção da USE começa pelo Blueprint Mestre, antes dos nove motores.',
    explicacao: `Ordem de trabalho definida pelo João. O Blueprint Mestre e os nove motores ainda não chegaram ao cérebro (seções 1 a 8 e motores: não recebidos).\n\n${ORIGEM_9_11}`,
    palavrasChave: ['blueprint', 'mestre', 'motores', 'ordem'],
  },
  {
    chave: 'use-departamentos-6-2', secao: 'Decisão de 22/12', nucleo: '05', decididoEm: '22/12/2026',
    enunciado: 'A estrutura do ARIES tem 6 departamentos (Oferta, Demanda, CRM, Comercial, Dinheiro, Cérebro) mais 2 em sombra (Equipe e Operação).',
    explicacao: 'Estrutura aprovada pelo João em 22/12/2026 (tarefa tar-mxy4b47i-80ea7cc0). As ramificações que o cérebro propõe se encaixam nesses departamentos. Aprovar aqui confirma a estrutura como conhecimento do cérebro.',
    palavrasChave: ['departamentos', 'oferta', 'demanda', 'crm', 'comercial', 'dinheiro', 'cérebro', 'equipe', 'operação'],
  },
]

/** O que a metodologia ainda não tem no cérebro. Aparece no painel; nada é inventado no lugar. */
export const FALTANDO_USE = [
  { item: 'Seções 1 a 8 da USE', com: 'João' },
  { item: 'Estrutura original do João citada pelo Blueprint (10 fases, 25 referências, 5 arquétipos e a definição original de cada motor)', com: 'João' },
  { item: 'Texto original das seções 9 a 11 (o que entrou foi o resumo repassado pelo Ultron)', com: 'Ultron' },
  { item: 'Confirmação de quem escreveu o Blueprint Mestre v1 e se ele é a base aprovada', com: 'Ultron e João' },
]

export const DEPARTAMENTOS = [
  { chave: 'OFERTA', nome: 'Oferta', sombra: false },
  { chave: 'DEMANDA', nome: 'Demanda', sombra: false },
  { chave: 'CRM', nome: 'CRM', sombra: false },
  { chave: 'COMERCIAL', nome: 'Comercial', sombra: false },
  { chave: 'DINHEIRO', nome: 'Dinheiro', sombra: false },
  { chave: 'CEREBRO', nome: 'Cérebro', sombra: false },
  { chave: 'EQUIPE', nome: 'Equipe', sombra: true },
  { chave: 'OPERACAO', nome: 'Operação', sombra: true },
] as const
export type ChaveDepartamento = typeof DEPARTAMENTOS[number]['chave']
export const NOME_DEPARTAMENTO_USE = Object.fromEntries(DEPARTAMENTOS.map(d => [d.chave, d.nome])) as Record<ChaveDepartamento, string>

const ORIGEM_BLUEPRINT = 'Fonte: "Universal Sales Engine: Blueprint Mestre v1" (Claude Docs da conta do João, 23/12/2026), escrito por um Claude como correção da estrutura original do João. A definição original do João não chegou ao cérebro; conferir antes de aprovar.'

/**
 * Os nove motores (Blueprint Mestre v1): pergunta, entrada, entrega, métrica principal e dono no ARIES.
 * metricas: fichas do dicionário (lib/metricas.ts) que já medem o motor; diagnosticos: prefixos das chaves da
 * Inteligência; faltaMedir: o que o motor precisa e o sistema ainda não mede (oportunidade pelo princípio 4).
 * A ligação com metricas/diagnosticos é PROPOSTA do Claude.
 */
export const MOTORES = [
  { chave: 'm01-inteligencia', numero: '01', nome: 'Inteligência', pergunta: 'O que mudou no mercado e no cliente?', recebe: 'Conversas, perdas, concorrência', entrega: 'Achados com fonte e data', metricaPrincipal: 'Achados que viraram teste', dono: ['CEREBRO'], agente: 'Cérebro', metodos: 'JTBD, Dunford, Porter, Deming',
    metricas: ['objecoes_frequentes', 'perguntas_sem_resposta', 'faturamento_por_origem'], diagnosticos: [], faltaMedir: ['Achados com fonte que viraram teste (a pesquisa e os experimentos existem, a contagem ainda não é métrica do dicionário)', 'Motivo de perda registrado em toda perda'] },
  { chave: 'm02-estrategia', numero: '02', nome: 'Estratégia', pergunta: 'Para quem vendemos e por que nos escolhem?', recebe: 'Achados do motor 01', entrega: 'Cliente ideal, posicionamento, prioridades', metricaPrincipal: 'Vendas dentro do cliente ideal (%)', dono: ['CEREBRO'], agente: 'Cérebro (propõe; o João decide)', metodos: 'JTBD, Dunford, Porter',
    metricas: ['perfil_pagamento', 'faturamento_por_origem'], diagnosticos: [], faltaMedir: ['Vendas dentro do cliente ideal (%): o cliente ideal ainda não está escrito no sistema'] },
  { chave: 'm03-economia', numero: '03', nome: 'Economia', pergunta: 'Essa venda dá dinheiro?', recebe: 'Custos, preços, comissões', entrega: 'Margem por venda, CAC máximo', metricaPrincipal: 'Contribuição por venda', dono: ['DINHEIRO'], agente: 'Dinheiro', metodos: 'Economia unitária',
    metricas: ['ticket_medio', 'custo_por_venda', 'custo_por_lead', 'roas', 'comissoes_pagas'], diagnosticos: ['custo-venda', 'custo_venda'], faltaMedir: ['Contribuição por venda (preço − custo da moto − impostos − taxas − preparação e documentação + receita de financiamento)', 'CAC máximo (contribuição − parcela dos custos fixos − lucro mínimo)'] },
  { chave: 'm04-ofertas', numero: '04', nome: 'Ofertas', pergunta: 'O que oferecemos e em que condição?', recebe: 'Posicionamento, estoque, CAC máximo', entrega: 'Oferta com preço, condição e validade', metricaPrincipal: 'Aceite por oferta', dono: ['OFERTA'], agente: 'Oferta', metodos: 'Hormozi, Abraham',
    metricas: ['dias_em_estoque', 'giro_estoque', 'motos_paradas', 'propostas_enviadas', 'valor_medio_propostas'], diagnosticos: ['estoque-parado'], faltaMedir: ['Aceite por oferta (oferta com preço, condição e validade registrada)'] },
  { chave: 'm05-aquisicao', numero: '05', nome: 'Aquisição', pergunta: 'De onde vêm os próximos clientes?', recebe: 'Oferta aprovada, meta de leads', entrega: 'Leads com origem registrada', metricaPrincipal: 'Custo por lead qualificado', dono: ['DEMANDA'], agente: 'Demanda', metodos: 'Schwartz, Ogilvy, Ross',
    metricas: ['leads_novos', 'custo_por_lead', 'ctr_anuncio', 'frequencia_anuncio', 'leads_por_campanha', 'leads_dos_posts', 'avanco_por_campanha'], diagnosticos: ['volume-leads', 'leads_mes', 'cpl', 'qualidade', 'investimento', 'invest_ritmo', 'fonte-investimento', 'social'], faltaMedir: ['Custo por lead qualificado (gasto de mídia ÷ leads de tráfego que passaram da qualificação)'] },
  { chave: 'm06-comercial', numero: '06', nome: 'Comercial', pergunta: 'Como o lead vira venda?', recebe: 'Leads, oferta, agenda', entrega: 'Venda ou perda com motivo', metricaPrincipal: 'Conversão por etapa e por coorte', dono: ['CRM', 'COMERCIAL'], agente: 'CRM e Comercial', metodos: 'SPIN, Holmes, Blount, coortes, Roberge',
    metricas: ['tempo_primeira_resposta', 'taxa_abordagem', 'conversao_por_etapa', 'conversao_lead_venda', 'conversao_visita', 'taxa_comparecimento', 'propostas_sem_follow', 'aprovacao_credito', 'perda_por_etapa', 'leads_parados', 'vendas'], diagnosticos: ['sem-abordar', 'sem_abordar', 'tempo_abordagem', 'abordagem:', 'whats-esperando', 'whats_esperando', 'ritmo-vendas', 'sem-vendas', 'vendas_mes', 'conv-', 'conv:'], faltaMedir: [] },
  { chave: 'm07-entrega', numero: '07', nome: 'Entrega', pergunta: 'Cumprimos o que prometemos?', recebe: 'Venda fechada', entrega: 'Entrega concluída, pendências', metricaPrincipal: 'Entregas no prazo sem pendência', dono: [], agente: 'CRM (rotina)', metodos: 'Lean, BPM',
    metricas: ['ocorrencias_abertas'], diagnosticos: [], faltaMedir: ['Entregas no prazo sem pendência (prazo de documentação e entrega por venda)'] },
  { chave: 'm08-retencao', numero: '08', nome: 'Retenção', pergunta: 'O cliente volta ou indica?', recebe: 'Entregas concluídas', entrega: 'Recompra e indicação', metricaPrincipal: 'Vendas por indicação e recompra', dono: ['CRM'], agente: 'CRM', metodos: 'Reichheld, Peppers e Rogers',
    metricas: ['taxa_recuperacao', 'taxa_resposta_reativacao'], diagnosticos: [], faltaMedir: ['Vendas por indicação e recompra (origem "indicação" ou cliente que já comprou)'] },
  { chave: 'm09-gestao', numero: '09', nome: 'Gestão', pergunta: 'Vamos bater a meta, e quem precisa de ajuda?', recebe: 'Métricas de todos', entrega: 'Metas, previsão, plano por vendedor', metricaPrincipal: 'Erro da previsão', dono: ['EQUIPE'], agente: 'Equipe', metodos: 'Drucker, Holmes, Goldratt',
    metricas: ['previsao_fechamento', 'vendas_por_dia_necessarias', 'atividades_atrasadas', 'atividades_feitas', 'aderencia_agenda', 'prioridade_sem_atividade'], diagnosticos: ['acoes-atrasadas', 'acoes_atrasadas', 'apoio-'], faltaMedir: ['Erro da previsão ((previsto − realizado) ÷ realizado, com a previsão registrada antes do período)'] },
] as const satisfies ReadonlyArray<{ chave: string; numero: string; nome: string; pergunta: string; recebe: string; entrega: string; metricaPrincipal: string; dono: readonly ChaveDepartamento[]; agente: string; metodos: string; metricas: readonly string[]; diagnosticos: readonly string[]; faltaMedir: readonly string[] }>
export type Motor = typeof MOTORES[number]
export type ChaveMotor = Motor['chave']

/** Ordem de diagnóstico do Blueprint: o sistema pergunta nesta ordem e para no primeiro "não". Ali está o gargalo. */
export const ORDEM_GARGALO = [
  { chave: 'dados', pergunta: 'Os dados são confiáveis?', porque: 'Se duas telas mostram números diferentes, corrigir isso vem antes de tudo.', motor: null },
  { chave: 'dinheiro', pergunta: 'A venda dá dinheiro?', porque: 'Se a contribuição por venda é negativa, vender mais piora o resultado.', motor: 'm03-economia' },
  { chave: 'capacidade', pergunta: 'A equipe dá conta do volume atual?', porque: 'Se o lead espera demais, comprar mais leads só aumenta a fila.', motor: 'm06-comercial' },
  { chave: 'processo', pergunta: 'O processo converte o esperado?', porque: 'Olhar etapa por etapa, por origem e por vendedor.', motor: 'm06-comercial' },
  { chave: 'entrega', pergunta: 'O que foi vendido está sendo bem entregue?', porque: 'Entrega ruim corta indicação e recompra.', motor: 'm07-entrega' },
  { chave: 'demanda', pergunta: 'Falta demanda?', porque: 'Só aqui faz sentido aumentar a verba de mídia.', motor: 'm05-aquisicao' },
] as const
export type ChaveGargalo = typeof ORDEM_GARGALO[number]['chave']

/** Fichas do Blueprint: os motores e as regras de trabalho (todas RECEBIDA, esperando o João). */
export const FICHAS_BLUEPRINT: FichaMetodologia[] = [
  {
    chave: 'bp-fundacao', secao: 'Blueprint Mestre v1', nucleo: '01',
    enunciado: 'A USE se organiza em nove motores: 01 Inteligência, 02 Estratégia, 03 Economia, 04 Ofertas, 05 Aquisição, 06 Comercial, 07 Entrega, 08 Retenção e 09 Gestão.',
    explicacao: `Antes de virar agente, a metodologia precisa de quatro coisas: métricas com definição única, uma regra para achar o gargalo, um dono para cada motor no ARIES e limites claros de autonomia. Oferta e Economia trabalham em ciclo (nenhuma oferta chega à Aquisição sem passar pela conta da margem); o motor 09 devolve o resultado para o 01 e o ciclo recomeça.\n\n${ORIGEM_BLUEPRINT}`,
    palavrasChave: ['motores', 'blueprint', 'inteligência', 'estratégia', 'economia', 'ofertas', 'aquisição', 'comercial', 'entrega', 'retenção', 'gestão'],
  },
  ...MOTORES.map(m => ({
    chave: `bp-${m.chave}`, secao: 'Blueprint Mestre v1', nucleo: null,
    enunciado: `Motor ${m.numero} · ${m.nome}: responde "${m.pergunta}" Recebe ${m.recebe.toLowerCase()}; entrega ${m.entrega.toLowerCase()}; é medido por ${m.metricaPrincipal.toLowerCase()}.`,
    explicacao: `Dono no ARIES: ${m.dono.length ? m.dono.map(d => NOME_DEPARTAMENTO_USE[d]).join(' e ') : 'nenhum departamento do 6+2 (começa como rotina do agente CRM)'}. Métodos que o agente carrega: ${m.metodos}. O que não couber nesse contrato pertence a outro motor.\n\n${ORIGEM_BLUEPRINT}`,
    palavrasChave: ['motor', m.numero, m.nome.toLowerCase()],
  })),
  {
    chave: 'bp-ordem-gargalo', secao: 'Blueprint Mestre v1', nucleo: '05',
    enunciado: `Para achar o gargalo, o sistema pergunta nesta ordem e para no primeiro "não": ${ORDEM_GARGALO.map((q, i) => `${i + 1}) ${q.pergunta}`).join(' ')} Um gargalo por vez.`,
    explicacao: `${ORDEM_GARGALO.map(q => `${q.pergunta} ${q.porque}`).join('\n')}\n\n${ORIGEM_BLUEPRINT}`,
    palavrasChave: ['gargalo', 'diagnóstico', 'ordem', 'restrições', 'goldratt'],
  },
  {
    chave: 'bp-metrica-definida', secao: 'Blueprint Mestre v1', nucleo: '05',
    enunciado: 'Uma métrica só entra no sistema com fórmula, período, população e fonte; cada taxa declara o seu denominador.',
    explicacao: `É o princípio 4 da USE aplicado. O próprio ARIES mostrou por quê: em 23/12 o funil aparecia com dois totais de leads e três conversões diferentes conforme a tela.\n\n${ORIGEM_BLUEPRINT}`,
    palavrasChave: ['métrica', 'fórmula', 'denominador', 'dicionário', 'definição'],
  },
  {
    chave: 'bp-autonomia', secao: 'Blueprint Mestre v1', nucleo: '03',
    enunciado: 'Autonomia dos agentes em quatro níveis: 0 ler, 1 propor, 2 agir por dentro (interno e reversível, com registro e como desfazer), 3 agir por fora (mensagem a cliente, preço, verba, apagar dado) só com ordem do João ou regra que ele aprovou antes.',
    explicacao: `Os níveis 0 a 2 rodam sem pedir aprovação, tudo registrado. Enquanto não houver regra de nível 3 aprovada, o agente para e pergunta.\n\n${ORIGEM_BLUEPRINT}`,
    palavrasChave: ['autonomia', 'níveis', 'permissão', 'agente'],
  },
  {
    chave: 'bp-ciclo-aprendizado', secao: 'Blueprint Mestre v1', nucleo: '05',
    enunciado: 'Ciclo de aprendizado: observar, diagnosticar, propor hipótese ("se mudarmos X, a métrica Y vai de A para B até a data D"), testar contra um grupo que não mudou, medir, registrar e só então incorporar.',
    explicacao: `Funcionou, não funcionou ou inconclusivo: os três têm valor. Só o que tem evidência vira regra; regra sem uso ou vencida é revista. Quem propõe a mudança não é quem avalia o resultado.\n\n${ORIGEM_BLUEPRINT}`,
    palavrasChave: ['aprendizado', 'hipótese', 'teste', 'pdsa', 'deming', 'kohavi', 'experimento'],
  },
  {
    chave: 'bp-agentes-por-funcao', secao: 'Blueprint Mestre v1', nucleo: '03',
    enunciado: 'Os agentes do ARIES são organizados por função, não por autor: cada agente carrega os métodos do seu motor e a regra de quando não usá-los.',
    explicacao: `Um "agente Hormozi" responderia tudo com oferta, mesmo quando o problema fosse tempo de resposta. O agente parte do problema e chega ao método, nunca o contrário.\n\n${ORIGEM_BLUEPRINT}`,
    palavrasChave: ['agentes', 'função', 'métodos'],
  },
  {
    chave: 'bp-teste-no-meio-do-funil', secao: 'Blueprint Mestre v1', nucleo: '05',
    enunciado: 'Com conversão final baixa, os testes medem as etapas do começo e do meio (resposta, contato, qualificação, visita); a venda final só confirma o acumulado.',
    explicacao: `Para provar um salto pequeno na conversão final seriam necessários milhares de leads por grupo; para provar um salto na taxa de contato bastam algumas centenas.\n\n${ORIGEM_BLUEPRINT}`,
    palavrasChave: ['teste', 'amostra', 'funil', 'etapa', 'estatística'],
  },
  {
    chave: 'bp-roteiro', secao: 'Blueprint Mestre v1', nucleo: '01',
    enunciado: 'Roteiro por etapas que só liberam a próxima com critério cumprido: números confiáveis, funil sob controle, venda com margem conhecida, primeiro ciclo completo, expansão, entrega e indicação, e segunda empresa.',
    explicacao: `Só depois de validar numa segunda empresa de estrutura diferente a metodologia pode ser chamada de universal (princípio 5).\n\n${ORIGEM_BLUEPRINT}`,
    palavrasChave: ['roteiro', 'etapas', 'critério', 'universal', 'validação'],
  },
]

/**
 * Ramificações propostas (motor → departamento → agente → métricas de prova). PROPOSTA do Claude a partir do
 * Blueprint; cada uma é uma hipótese que o João aprova ou rejeita. Aprovada, fica pronta para virar ficha de
 * agente no núcleo 03 (passo seguinte, com PR próprio e ordem do João).
 */
export function ramificacaoDe(m: Motor): FichaMetodologia {
  const dono = m.dono.length ? m.dono.map(d => NOME_DEPARTAMENTO_USE[d]).join(' e ') : 'CRM (rotina, até as pendências de entrega justificarem departamento próprio)'
  return {
    chave: `ramo-${m.chave}`, secao: 'Proposta de ramificação', nucleo: '03',
    enunciado: `Proposta: o motor ${m.numero} · ${m.nome} vira ramificação do departamento ${dono}, com o agente ${m.agente} começando no nível 1 (propõe), cobrado por ${m.metricaPrincipal.toLowerCase()}.`,
    explicacao: [
      `Pergunta que o agente responde: ${m.pergunta}`,
      `Medidas que o sistema já tem: ${m.metricas.join(', ')}.`,
      m.faltaMedir.length ? `Ferramenta a criar antes de cobrar o agente: ${m.faltaMedir.join('; ')}.` : 'Nada a criar: a medida principal já existe no sistema.',
      'Proposta do Claude a partir do Blueprint Mestre v1, esperando o João. Aprovar não liga agente nenhum: libera o passo seguinte (ficha de agente no núcleo 03, com teste, experimento e reversão).',
    ].join('\n\n'),
    palavrasChave: ['ramificação', 'proposta', 'agente', m.nome.toLowerCase(), ...m.dono.map(d => d.toLowerCase())],
  }
}
export const RAMIFICACOES: FichaMetodologia[] = MOTORES.map(ramificacaoDe)

/** Tudo o que a metodologia põe na memória do cérebro. */
export const TODAS_FICHAS_METODOLOGIA: FichaMetodologia[] = [...FICHAS_USE, ...FICHAS_BLUEPRINT, ...RAMIFICACOES]
