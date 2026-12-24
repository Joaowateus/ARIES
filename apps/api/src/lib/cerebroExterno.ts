// Segundo Cérebro · Fase 2 — conhecimento externo (autores e métodos citados na arquitetura aprovada em 23/12/2026).
//
// Cada ficha resume uma obra ou um método: a ideia central, quando usar, os limites, as tensões com outros
// métodos e uma HIPÓTESE de aplicação na loja (nunca um fato sobre a MM). Desde 24/12/2026 a base metodológica
// é a USE do João (lib/cerebroMetodologia.ts); estas fichas são a biblioteca de referências que ela usa, sem
// limitar o ARIES a ela.
//
// PROVENIÊNCIA (honesta): as fichas foram redigidas pelo Claude a partir do conhecimento geral sobre cada
// obra, sem conferência página a página. Por isso nascem no estado RECEBIDA, com confiança baixa, e só viram
// conhecimento aprovado quando o João aprova no painel do centro. Corrigir uma ficha aprovada muda o conteúdo
// e a devolve para revisão (nova versão), nunca em silêncio.
//
// Mudar o texto de uma ficha aqui = nova versão na memória na próxima sincronização. Remover uma ficha daqui =
// a afirmação é arquivada (não apagada).

export interface FichaExterna {
  chave: string
  /** Obra ou referência: autor, título e ano da primeira edição. */
  autor: string
  obra: string
  ano: number | null
  /** Sem obra única de referência (conceito de mercado): a credibilidade da fonte é menor. */
  conceitoDeMercado?: boolean
  metodos: string[]
  nucleo: '01' | '02' | '03' | '04' | '05'
  enunciado: string
  ideia: string
  quandoUsar: string
  limites: string
  tensoes: string
  hipoteseMM: string
  palavrasChave: string[]
}

export const FICHAS_EXTERNAS: FichaExterna[] = [
  {
    chave: 'kotler-administracao-marketing', autor: 'Philip Kotler', obra: 'Administração de Marketing', ano: 1967, metodos: ['STP', 'Mix de marketing'], nucleo: '01',
    enunciado: 'Segmentar o mercado, escolher o público-alvo e posicionar a oferta vem antes de decidir produto, preço, praça e promoção.',
    ideia: 'Marketing começa por entender necessidades e dividir o mercado em grupos com comportamento parecido (segmentação), escolher onde competir (público-alvo) e definir o lugar da marca na cabeça do cliente (posicionamento). Só então se ajusta o mix: produto, preço, praça e promoção.',
    quandoUsar: 'Planejamento anual, entrada em um segmento novo, revisão de portfólio e de comunicação.',
    limites: 'É uma estrutura ampla, não um passo a passo de execução; precisa de dados de cliente para não virar opinião.',
    tensoes: 'O posicionamento de Kotler é refinado por April Dunford (posicionamento a partir das alternativas competitivas) e por Geoffrey Moore (nichos em mercados de tecnologia).',
    hipoteseMM: 'Hipótese: separar comunicação e oferta por segmento (primeira moto e trabalho, troca e upgrade, lazer) melhora a conversão em relação a uma mensagem única.',
    palavrasChave: ['kotler', 'segmentacao', 'posicionamento', 'stp', 'mix', '4ps'],
  },
  {
    chave: 'dunford-obviously-awesome', autor: 'April Dunford', obra: 'Obviously Awesome', ano: 2019, metodos: ['Posicionamento'], nucleo: '01',
    enunciado: 'O posicionamento nasce das alternativas que o cliente usaria se você não existisse, não do que você acha que vende.',
    ideia: 'Sequência de cinco componentes: alternativas competitivas, atributos únicos frente a elas, o valor que esses atributos entregam, o cliente que mais se importa com esse valor e a categoria de mercado que torna o valor óbvio.',
    quandoUsar: 'Quando a mensagem não diferencia, quando o vendedor explica demais ou quando o cliente compara com a opção errada.',
    limites: 'Pensado principalmente para produtos de tecnologia e B2B; em varejo de veículos, o atributo único costuma estar no atendimento, no crédito e na condição, mais do que no produto.',
    tensoes: 'Refina o posicionamento de Kotler; usa a mesma lógica de Jobs to Be Done (Christensen) para entender o que o cliente "contrataria" em vez de você.',
    hipoteseMM: 'Hipótese: a alternativa real do cliente de moto de entrada é o transporte público ou a moto usada de particular; posicionar contra essas alternativas (parcela, garantia, documentação) converte mais do que comparar com outra loja.',
    palavrasChave: ['dunford', 'posicionamento', 'alternativas', 'diferenciacao'],
  },
  {
    chave: 'christensen-jtbd', autor: 'Clayton Christensen', obra: 'Muito além da sorte (Competing Against Luck)', ano: 2016, metodos: ['Jobs to Be Done'], nucleo: '01',
    enunciado: 'O cliente "contrata" um produto para fazer um trabalho na vida dele; entender esse trabalho explica a compra melhor do que dados demográficos.',
    ideia: 'Jobs to Be Done: o progresso que a pessoa quer fazer numa circunstância específica, com dimensões funcionais, emocionais e sociais. As forças de mudança (dor da situação atual, atração da nova) competem com a ansiedade e o hábito.',
    quandoUsar: 'Pesquisa de cliente, criação de oferta, roteiro de qualificação e entrevistas com quem comprou e quem desistiu.',
    limites: 'Exige entrevistas bem feitas; respostas genéricas ("queria uma moto") não revelam o trabalho. Não substitui números de funil.',
    tensoes: 'Alimenta o posicionamento de Dunford e as perguntas de Situação e Problema do SPIN (Rackham).',
    hipoteseMM: 'Hipótese: os trabalhos mais comuns são "chegar ao trabalho sem depender de ônibus" e "ganhar dinheiro com entregas"; roteiros de atendimento por trabalho aumentam a passagem para levantamento.',
    palavrasChave: ['christensen', 'jtbd', 'jobs to be done', 'trabalho', 'progresso'],
  },
  {
    chave: 'hormozi-100m-offers', autor: 'Alex Hormozi', obra: '$100M Offers', ano: 2021, metodos: ['Engenharia de ofertas'], nucleo: '01',
    enunciado: 'Valor percebido = (resultado sonhado × probabilidade percebida de conseguir) ÷ (tempo até o resultado × esforço e sacrifício).',
    ideia: 'Uma oferta irresistível aumenta o resultado e a certeza e reduz o tempo e o esforço do cliente, empilhando componentes (bônus, garantias, condições) até o valor ficar muito acima do preço.',
    quandoUsar: 'Montar campanhas, condições comerciais, pacotes (moto + documentação + acessórios) e garantias.',
    limites: 'Escassez e urgência artificiais corroem a confiança; garantias precisam caber na margem e na lei. É mais forte em serviços e infoprodutos do que em bens com preço de tabela.',
    tensoes: 'Tensão com Reichheld: oferta agressiva sem entrega gera detratores. Complementa Jay Abraham (reversão de risco).',
    hipoteseMM: 'Hipótese: reduzir "tempo e esforço" (aprovação de crédito no mesmo dia, documentação resolvida pela loja) aumenta mais o fechamento do que desconto no preço.',
    palavrasChave: ['hormozi', 'oferta', 'equacao de valor', 'garantia', 'bonus', 'grand slam'],
  },
  {
    chave: 'schwartz-breakthrough-advertising', autor: 'Eugene Schwartz', obra: 'Breakthrough Advertising', ano: 1966, metodos: ['Níveis de consciência'], nucleo: '02',
    enunciado: 'A mensagem certa depende de quanto o cliente já sabe: do problema, da solução, do produto e da oferta.',
    ideia: 'Cinco níveis de consciência (inconsciente, consciente do problema, da solução, do produto e totalmente consciente) e níveis de sofisticação do mercado. A publicidade canaliza um desejo que já existe; não cria desejo do zero.',
    quandoUsar: 'Escrever anúncios, posts e mensagens de disparo para públicos em momentos diferentes.',
    limites: 'Livro de redação direta dos anos 1960; os exemplos são de mídia impressa, e os níveis precisam ser medidos, não adivinhados.',
    tensoes: 'Conversa com Brunson (funil por etapa) e com Ogilvy (títulos e fatos específicos).',
    hipoteseMM: 'Hipótese: quem já pediu simulação está "consciente do produto" e responde a condição e prazo; quem só curtiu um post responde a problema e solução.',
    palavrasChave: ['schwartz', 'consciencia', 'copy', 'anuncio', 'sofisticacao'],
  },
  {
    chave: 'ogilvy-on-advertising', autor: 'David Ogilvy', obra: 'Ogilvy on Advertising', ano: 1983, metodos: ['Publicidade baseada em pesquisa'], nucleo: '02',
    enunciado: 'Publicidade existe para vender: títulos claros, fatos específicos e teste do que funciona valem mais do que criatividade pela criatividade.',
    ideia: 'O título carrega a maior parte da leitura; fatos concretos convencem mais do que adjetivos; promessa de benefício clara; pesquisa e teste para decidir.',
    quandoUsar: 'Revisão de anúncios, títulos de posts, roteiros de vídeo e mensagens de campanha.',
    limites: 'Mídia e formatos mudaram (vídeo curto, algoritmos); as regras de formato precisam ser testadas nos canais atuais.',
    tensoes: 'Compatível com Schwartz; o "teste" de Ogilvy é o mesmo princípio do experimento controlado da evolução do ARIES.',
    hipoteseMM: 'Hipótese: posts com a condição concreta (entrada, parcela, prazo) no título geram mais conversas do que posts só com a foto da moto.',
    palavrasChave: ['ogilvy', 'publicidade', 'titulo', 'anuncio', 'teste'],
  },
  {
    chave: 'brunson-dotcom-secrets', autor: 'Russell Brunson', obra: 'DotCom Secrets', ano: 2015, metodos: ['Funil de vendas', 'Escada de valor'], nucleo: '02',
    enunciado: 'Uma sequência de passos (gancho, história, oferta) leva o desconhecido até a compra, e uma escada de valor leva o cliente a compras maiores ao longo do tempo.',
    ideia: 'Funis com etapas e ofertas próprias, captura de contato, sequência de mensagens e ofertas crescentes (escada de valor).',
    quandoUsar: 'Desenhar a jornada do anúncio até a conversa no WhatsApp, sequências de disparo e pós-venda com ofertas (revisão, acessórios, troca).',
    limites: 'Muito ligado a infoprodutos e páginas de venda; em loja física, parte do funil acontece no atendimento humano e na visita.',
    tensoes: 'Conversa com Schwartz (mensagem por nível de consciência) e com Abraham (frequência e ticket).',
    hipoteseMM: 'Hipótese: uma escada simples (moto → acessórios → revisões → troca em 24 a 36 meses) aumenta a receita por cliente.',
    palavrasChave: ['brunson', 'funil', 'escada de valor', 'gancho', 'oferta'],
  },
  {
    chave: 'ross-receita-previsivel', autor: 'Aaron Ross e Marylou Tyler', obra: 'Receita Previsível (Predictable Revenue)', ano: 2011, metodos: ['Predictable Revenue', 'Outbound'], nucleo: '03',
    enunciado: 'Receita fica previsível quando funções são especializadas (quem prospecta não fecha) e há três fontes de lead: sementes, redes e lanças.',
    ideia: 'Separação entre pré-venda, vendedor e sucesso do cliente; sementes (indicação, relacionamento), redes (marketing) e lanças (prospecção ativa); matemática do funil de trás para frente a partir da meta.',
    quandoUsar: 'Desenhar a estrutura comercial, metas de geração de leads e o critério de passagem entre pré-venda e vendedor.',
    limites: 'Nasceu em vendas B2B de software (Salesforce); a prospecção fria por e-mail tem pouca aplicação no varejo de motos, onde predominam redes e sementes.',
    tensoes: 'Refinado por Jeb Blount (disciplina de prospecção) e por Mark Roberge (gestão por dados); complementa o Inbound (Halligan e Shah).',
    hipoteseMM: 'Hipótese: com pré-venda separada e critério de passagem escrito, o vendedor dedica mais tempo a visitas e o fechamento por visita sobe.',
    palavrasChave: ['ross', 'receita previsivel', 'predictable revenue', 'sdr', 'pre-venda', 'sementes', 'redes', 'lancas', 'outbound'],
  },
  {
    chave: 'rackham-spin-selling', autor: 'Neil Rackham', obra: 'Alcançando Excelência em Vendas: SPIN Selling', ano: 1988, metodos: ['SPIN Selling'], nucleo: '03',
    enunciado: 'Em vendas complexas, perguntas de Situação, Problema, Implicação e Necessidade de solução levam o cliente a perceber o valor por conta própria.',
    ideia: 'Baseado em pesquisa com milhares de visitas de venda: perguntas de implicação (consequências do problema) e de necessidade de solução (valor da solução nas palavras do cliente) diferenciam os melhores vendedores; técnicas de fechamento pressionado funcionam pior em vendas grandes.',
    quandoUsar: 'Roteiro de qualificação e de atendimento, principalmente quando o cliente ainda não tem clareza do problema.',
    limites: 'Foi estudado em vendas grandes e longas; em compras rápidas e de menor valor, perguntas demais podem atrasar a venda.',
    tensoes: 'Complementa Jobs to Be Done (Christensen) e MEDDPICC (qualificação); contrasta com técnicas de fechamento por pressão.',
    hipoteseMM: 'Hipótese: perguntas de implicação ("quanto você gasta hoje com transporte?") aumentam a passagem para simulação de crédito.',
    palavrasChave: ['rackham', 'spin', 'situacao', 'problema', 'implicacao', 'necessidade', 'perguntas'],
  },
  {
    chave: 'holmes-ultimate-sales-machine', autor: 'Chet Holmes', obra: 'A Máquina de Vendas Definitiva (The Ultimate Sales Machine)', ano: 2007, metodos: ['Dream 100', 'Educação do mercado'], nucleo: '03',
    enunciado: 'Crescimento vem de dominar poucos fundamentos com repetição e de perseguir com disciplina os melhores clientes potenciais.',
    ideia: 'Treinar e repetir poucos processos até a excelência; "Dream 100" (lista dos melhores compradores, abordados com persistência); vender educando o mercado com dados úteis, não só oferecendo produto.',
    quandoUsar: 'Rotina de treinamento da equipe, contas estratégicas (frotas, empresas de entrega) e conteúdo educativo.',
    limites: 'Muitas recomendações vêm de casos e da experiência do autor, com pouca pesquisa controlada.',
    tensoes: 'Compatível com Blount (disciplina) e com Ross (lanças para contas estratégicas).',
    hipoteseMM: 'Hipótese: uma lista "Dream 100" de empresas com motoboys (farmácias, delivery) abre vendas em lote.',
    palavrasChave: ['holmes', 'dream 100', 'treinamento', 'educacao do mercado', 'disciplina'],
  },
  {
    chave: 'roberge-sales-acceleration', autor: 'Mark Roberge', obra: 'The Sales Acceleration Formula', ano: 2015, metodos: ['Gestão comercial por dados'], nucleo: '05',
    enunciado: 'Contratar, treinar, gerir e gerar demanda podem seguir um processo medido, como engenharia, e não como arte.',
    ideia: 'Perfil de contratação validado por desempenho, treinamento com certificação, gestão por métricas de atividade e conversão, alinhamento entre marketing e vendas por acordos de nível de serviço.',
    quandoUsar: 'Contratação e treinamento de vendedores, definição de metas de atividade e acordo entre marketing e vendas.',
    limites: 'Construído numa empresa de software em crescimento acelerado; precisa de volume de dados para que os padrões sejam confiáveis.',
    tensoes: 'Refina Aaron Ross com gestão por dados; conversa com BI e Analytics.',
    hipoteseMM: 'Hipótese: um acordo de nível de serviço entre tráfego e pré-venda (tempo máximo de primeira resposta) aumenta a conversão de lead em visita.',
    palavrasChave: ['roberge', 'hubspot', 'contratacao', 'treinamento', 'sla', 'dados'],
  },
  {
    chave: 'blount-fanatical-prospecting', autor: 'Jeb Blount', obra: 'Fanatical Prospecting', ano: 2015, metodos: ['Prospecção'], nucleo: '03',
    enunciado: 'Funil vazio é o maior problema de vendas, e só se resolve com prospecção diária, disciplinada e em vários canais.',
    ideia: 'Blocos fixos de prospecção todos os dias, regra dos 30 dias (o que se prospecta hoje vira resultado em 30 a 90 dias), telefone, mensagem, redes e presencial combinados.',
    quandoUsar: 'Rotina de reativação de base, retorno a leads frios e cadência de contato do vendedor.',
    limites: 'Contato insistente sem consentimento esbarra em regras de privacidade e na reputação; em B2C a frequência precisa ser cuidadosa.',
    tensoes: 'Refina Aaron Ross (lanças); tensão com a experiência do cliente se a cadência for agressiva.',
    hipoteseMM: 'Hipótese: um bloco diário fixo de retorno à base (leads de 30 a 90 dias) gera visitas sem custo de anúncio.',
    palavrasChave: ['blount', 'prospeccao', 'cadencia', 'reativacao', '30 dias'],
  },
  {
    chave: 'abraham-getting-everything', autor: 'Jay Abraham', obra: 'Getting Everything You Can Out of All You\'ve Got', ano: 2000, metodos: ['Três formas de crescer', 'Reversão de risco'], nucleo: '01',
    enunciado: 'Uma empresa cresce de três formas: mais clientes, maior valor por compra e maior frequência de compra.',
    ideia: 'Alavancas combinadas multiplicam o resultado; reversão de risco (garantias) reduz a barreira de compra; parcerias com quem já atende o mesmo cliente trazem clientes mais baratos.',
    quandoUsar: 'Planejamento de crescimento, parcerias (oficinas, autoescolas, empresas) e desenho de garantias.',
    limites: 'Livro de estratégias de marketing direto, com exemplos de casos; os números de impacto precisam ser medidos no contexto.',
    tensoes: 'Complementa Hormozi (oferta) e Brunson (escada de valor).',
    hipoteseMM: 'Hipótese: parceria com autoescolas (aluno recém-habilitado) traz leads com custo menor do que anúncio.',
    palavrasChave: ['abraham', 'crescimento', 'parceria', 'reversao de risco', 'ticket', 'frequencia'],
  },
  {
    chave: 'reichheld-ultimate-question', autor: 'Fred Reichheld', obra: 'A Pergunta Definitiva (The Ultimate Question)', ano: 2006, metodos: ['NPS'], nucleo: '04',
    enunciado: 'A probabilidade de o cliente recomendar a empresa (NPS) indica lealdade, e clientes leais trazem crescimento por recompra e indicação.',
    ideia: 'Pergunta "de 0 a 10, quanto recomendaria?": promotores (9–10) menos detratores (0–6). Lucro que vem de clientes insatisfeitos ("lucro ruim") destrói o crescimento futuro.',
    quandoUsar: 'Pós-venda, entrega da moto, revisões e acompanhamento da equipe por satisfação.',
    limites: 'O NPS é uma medida simples e pode ser manipulado se a equipe pedir nota; deve vir com o motivo e com acompanhamento.',
    tensoes: 'Tensão com ofertas agressivas (Hormozi) e com prospecção insistente (Blount).',
    hipoteseMM: 'Hipótese: perguntar a nota na entrega e ligar para os detratores em até 48 horas aumenta as indicações.',
    palavrasChave: ['reichheld', 'nps', 'lealdade', 'recomendacao', 'pos-venda', 'indicacao'],
  },
  {
    chave: 'moore-crossing-the-chasm', autor: 'Geoffrey Moore', obra: 'Atravessando o Abismo (Crossing the Chasm)', ano: 1991, metodos: ['Ciclo de adoção', 'Cabeça de praia'], nucleo: '01',
    enunciado: 'Entre os primeiros entusiastas e a maioria pragmática existe um abismo, atravessado ao dominar primeiro um nicho específico.',
    ideia: 'Ciclo de adoção (inovadores, visionários, pragmáticos, conservadores, céticos); a maioria compra referência e solução completa; concentrar esforço numa "cabeça de praia".',
    quandoUsar: 'Lançar algo novo: motos elétricas, um serviço novo (assinatura, consórcio próprio) ou o próprio ARIES para outras empresas.',
    limites: 'Feito para produtos de tecnologia disruptiva; pouco útil para a venda corrente de motos já conhecidas.',
    tensoes: 'Refina a segmentação de Kotler para inovação.',
    hipoteseMM: 'Hipótese: ao lançar motos elétricas, começar por um nicho (entregadores de aplicativo) com prova de economia antes de anunciar para todos.',
    palavrasChave: ['moore', 'abismo', 'adocao', 'nicho', 'lancamento', 'inovacao'],
  },
  {
    chave: 'meddpicc', autor: 'Jack Napoli e Dick Dunkel (MEDDIC, PTC)', obra: 'MEDDIC / MEDDPICC (método de qualificação)', ano: null, metodos: ['MEDDPICC'], nucleo: '03',
    enunciado: 'Uma oportunidade só está qualificada quando se conhecem métricas, decisor econômico, critérios e processo de decisão, processo de compra, dor, defensor e concorrência.',
    ideia: 'Lista de verificação de qualificação para vendas complexas: Metrics, Economic buyer, Decision criteria, Decision process, Paper process, Identify pain, Champion, Competition.',
    quandoUsar: 'Vendas para empresas e frotas, onde há mais de uma pessoa na decisão.',
    limites: 'Pesado demais para a venda individual de uma moto; aplicado ao varejo vira burocracia.',
    tensoes: 'Complementa o SPIN (que conduz a conversa); o critério de passagem da pré-venda pode usar uma versão reduzida.',
    hipoteseMM: 'Hipótese: uma versão curta (dor, decisor, forma de pagamento, prazo) como critério de passagem reduz visitas sem chance.',
    palavrasChave: ['meddpicc', 'meddic', 'qualificacao', 'decisor', 'criterio de passagem'],
  },
  {
    chave: 'revops', autor: 'Conceito de mercado (sem obra única)', obra: 'Revenue Operations (RevOps)', ano: null, conceitoDeMercado: true, metodos: ['RevOps'], nucleo: '05',
    enunciado: 'Marketing, vendas e sucesso do cliente operam como um só sistema de receita, com dados, processos e metas comuns.',
    ideia: 'Uma função de operações cuida de ferramentas, dados, processos e indicadores de ponta a ponta da receita, eliminando passagens quebradas entre as áreas.',
    quandoUsar: 'Quando cada área tem um número diferente para a mesma coisa ou quando o lead se perde entre marketing e vendas.',
    limites: 'Termo popularizado por empresas de software e consultorias, sem um corpo de pesquisa único; o risco é virar só um cargo novo.',
    tensoes: 'É o que o próprio ARIES faz com o dicionário de métricas como fonte única; conversa com BI e Analytics.',
    hipoteseMM: 'Hipótese: números oficiais únicos entre telas (o item 1 do checklist) reduzem decisões tomadas sobre o número errado.',
    palavrasChave: ['revops', 'operacoes de receita', 'fonte unica', 'integracao'],
  },
  {
    chave: 'inbound-halligan-shah', autor: 'Brian Halligan e Dharmesh Shah', obra: 'Inbound Marketing', ano: 2009, metodos: ['Inbound'], nucleo: '02',
    enunciado: 'Atrair clientes com conteúdo útil e ser encontrado funciona melhor do que interromper quem não pediu.',
    ideia: 'Atrair, converter, fechar e encantar: conteúdo e presença nas buscas e redes trazem visitantes, que viram contatos, clientes e promotores.',
    quandoUsar: 'Conteúdo do Social Media, presença no Instagram e Google, materiais de dúvida frequente.',
    limites: 'Resultado lento e dependente de constância; sozinho pode não gerar volume suficiente para a meta do mês.',
    tensoes: 'Complementa o Outbound de Aaron Ross; ambos convivem na matriz de sementes, redes e lanças.',
    hipoteseMM: 'Hipótese: conteúdo que responde às dúvidas mais frequentes da base do Assistente gera leads mais qualificados.',
    palavrasChave: ['inbound', 'halligan', 'shah', 'conteudo', 'atrair'],
  },
  {
    chave: 'customer-success-mehta', autor: 'Nick Mehta, Dan Steinman e Lincoln Murphy', obra: 'Customer Success', ano: 2016, metodos: ['Customer Success'], nucleo: '04',
    enunciado: 'O cliente precisa alcançar o resultado que comprou; acompanhar isso de forma ativa gera retenção e expansão.',
    ideia: 'Sucesso do cliente proativo: resultado desejado claro, acompanhamento com sinais de saúde, intervenção antes do problema e expansão quando o cliente vai bem.',
    quandoUsar: 'Pós-venda, revisões, retenção de clientes e recompra.',
    limites: 'Nasceu em software por assinatura, com receita recorrente; numa compra única, a lógica se aplica à recompra e à indicação.',
    tensoes: 'Sobrepõe-se a pós-venda e retenção (por isso a arquitetura propõe um departamento só).',
    hipoteseMM: 'Hipótese: contato ativo na primeira revisão e aos 12 meses aumenta revisões feitas na loja e trocas futuras.',
    palavrasChave: ['customer success', 'sucesso do cliente', 'retencao', 'pos-venda', 'recompra'],
  },
  {
    chave: 'unit-economics', autor: 'Conceito de finanças (sem obra única)', obra: 'Unit Economics', ano: null, conceitoDeMercado: true, metodos: ['Unit Economics'], nucleo: '05',
    enunciado: 'Cada venda precisa se pagar: o custo para conquistar o cliente deve ficar bem abaixo da margem que ele gera ao longo do tempo.',
    ideia: 'Custo de aquisição (CAC), margem de contribuição por venda, valor do cliente ao longo do tempo (LTV) e prazo para recuperar o custo de aquisição.',
    quandoUsar: 'Decidir quanto investir em anúncio, qual canal escalar e qual condição comercial é sustentável.',
    limites: 'Depende de margem e de custo corretos por venda; com dados incompletos, a conta engana.',
    tensoes: 'Conversa com Abraham (valor por cliente) e com o dicionário de métricas (custo por lead, ROAS).',
    hipoteseMM: 'Hipótese: comparar o custo por venda de cada canal com a margem média mostra canais que crescem a venda e diminuem o lucro.',
    palavrasChave: ['unit economics', 'cac', 'ltv', 'margem', 'payback', 'custo de aquisicao'],
  },
  {
    chave: 'bpm-abpmp', autor: 'ABPMP (associação internacional de profissionais de BPM)', obra: 'BPM CBOK — Guia para o Gerenciamento de Processos de Negócio', ano: null, metodos: ['BPM'], nucleo: '04',
    enunciado: 'Processos de ponta a ponta devem ser desenhados, medidos e melhorados de forma contínua, com um dono para cada um.',
    ideia: 'Ciclo de gestão de processos: modelar, analisar, redesenhar, implantar, monitorar e refinar, com indicadores e responsáveis.',
    quandoUsar: 'Entrega da moto, documentação, crédito e qualquer passagem entre áreas que hoje depende de memória.',
    limites: 'Mapeamento excessivo vira papel sem uso; precisa estar ligado a indicadores e a uma ferramenta.',
    tensoes: 'Base para Lean e Six Sigma (melhoria) e para a ficha de agentes do ARIES (processo de execução).',
    hipoteseMM: 'Hipótese: um processo escrito de entrega (do contrato à moto na rua) reduz o tempo de entrega e as reclamações.',
    palavrasChave: ['bpm', 'processo', 'cbok', 'abpmp', 'mapeamento'],
  },
  {
    chave: 'lean-six-sigma', autor: 'James Womack e Daniel Jones; Motorola (Six Sigma)', obra: 'A Mentalidade Enxuta (Lean Thinking) e Six Sigma', ano: 1996, metodos: ['Lean', 'Six Sigma'], nucleo: '04',
    enunciado: 'Eliminar desperdício (Lean) e reduzir variação (Six Sigma) melhora qualidade e velocidade ao mesmo tempo.',
    ideia: 'Lean: valor pelo olhar do cliente, fluxo contínuo, puxar pela demanda, perfeição. Six Sigma: ciclo DMAIC (definir, medir, analisar, melhorar, controlar) com dados.',
    quandoUsar: 'Gargalos de processo: demora na resposta, crédito parado, entrega atrasada.',
    limites: 'Nascidos na manufatura (Toyota, Motorola); em vendas, a variação humana é maior e as metas estatísticas precisam ser simplificadas.',
    tensoes: 'Compatível com BPM; o DMAIC é o mesmo ciclo do experimento controlado da evolução do ARIES.',
    hipoteseMM: 'Hipótese: um ciclo DMAIC sobre o tempo de primeira resposta reduz a mediana e a espera mais longa.',
    palavrasChave: ['lean', 'six sigma', 'dmaic', 'desperdicio', 'melhoria continua'],
  },
  {
    chave: 'bi-analytics-davenport', autor: 'Thomas Davenport e Jeanne Harris', obra: 'Competição Analítica (Competing on Analytics)', ano: 2007, metodos: ['BI e Analytics'], nucleo: '05',
    enunciado: 'Empresas que decidem com dados e análise de forma sistemática criam vantagem competitiva.',
    ideia: 'Estágios de maturidade analítica, liderança que exige dados, analistas próximos do negócio e decisões repetitivas apoiadas por modelos.',
    quandoUsar: 'Definir indicadores, painéis, rotinas de decisão e o que o ARIES deve medir antes de recomendar.',
    limites: 'Dados ruins produzem decisões ruins com cara de ciência; exige fonte única e conferência.',
    tensoes: 'Conversa com Roberge (gestão por dados) e RevOps (fonte única).',
    hipoteseMM: 'Hipótese: uma reunião semanal decidida a partir de 5 indicadores oficiais muda mais o resultado do que relatórios longos.',
    palavrasChave: ['bi', 'analytics', 'davenport', 'dados', 'indicadores', 'painel'],
  },
]

/** Relações honestas entre fichas (de → para). */
export const RELACOES_EXTERNAS: Array<{ de: string; para: string; tipo: 'SUSTENTA' | 'REFINA' | 'CONTRADIZ' | 'SUBSTITUI'; motivo: string }> = [
  { de: 'dunford-obviously-awesome', para: 'kotler-administracao-marketing', tipo: 'REFINA', motivo: 'Posicionamento a partir das alternativas competitivas.' },
  { de: 'moore-crossing-the-chasm', para: 'kotler-administracao-marketing', tipo: 'REFINA', motivo: 'Segmentação aplicada à adoção de inovação.' },
  { de: 'christensen-jtbd', para: 'dunford-obviously-awesome', tipo: 'SUSTENTA', motivo: 'O trabalho do cliente revela as alternativas reais.' },
  { de: 'blount-fanatical-prospecting', para: 'ross-receita-previsivel', tipo: 'REFINA', motivo: 'Disciplina diária de prospecção.' },
  { de: 'roberge-sales-acceleration', para: 'ross-receita-previsivel', tipo: 'REFINA', motivo: 'Gestão comercial por dados.' },
  { de: 'meddpicc', para: 'rackham-spin-selling', tipo: 'SUSTENTA', motivo: 'MEDDPICC qualifica; SPIN conduz a conversa.' },
  { de: 'lean-six-sigma', para: 'bpm-abpmp', tipo: 'REFINA', motivo: 'Melhoria de processos com dados.' },
]
