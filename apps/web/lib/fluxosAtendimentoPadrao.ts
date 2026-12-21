// Fluxos padrão de atendimento — versão v1 (20/12/2026), revisados um por um
// com João. Fonte versionada: docs/fluxos-atendimento/fluxos-padrao-atendimento-v1-2026-12-20.md
// (consolidação integral). Esta é a leitura da equipe em Conversas → Fluxos
// padrão; serve de padrão para a operação e para outra loja (trocar nome da
// loja, modelos, médias e cupom mantendo a estrutura, e subir a versão aqui e
// no documento). A ativação no motor é por pessoa e fica registrada em
// STATUS_ATIVACAO_FLUXOS abaixo, como foto de conferência (não tempo real).
// Normalizações declaradas sobre o texto consolidado, pelas regras finais
// aprovadas: médias da CB 300F preenchidas (R$ 38/dia, R$ 263/semana,
// R$ 1.141/mês). O Fluxo 2 ficou registrado em resumo na consolidação.

export interface MensagemFluxoPadrao { numero: string; texto: string; nota?: string }
export interface FluxoPadrao { id: string; titulo: string; caminho: string; mensagens: MensagemFluxoPadrao[] }

export const FLUXOS_PADRAO_VERSAO = {
  versao: 'v1',
  data: '20/12/2026',
  status: 'Padrão aprovado para leitura da equipe — ativação por pessoa na foto de conferência abaixo',
  fonte: 'docs/fluxos-atendimento/fluxos-padrao-atendimento-v1-2026-12-20.md',
} as const

export interface StatusAtivacaoFluxo {
  nome: string
  papel: string
  // Só os 4 dígitos finais do WhatsApp comercial; número completo nunca aqui.
  finalWhatsapp?: string
  status: 'ATIVO' | 'PENDENTE' | 'NÃO APLICÁVEL'
  detalhe: string
}

// Foto da conferência de ativação por pessoa — NÃO é tempo real: vale o que
// foi conferido na data/hora abaixo. Nova conferência atualiza este bloco
// (data, status e detalhe) no mesmo commit que muda a tela.
export const STATUS_ATIVACAO_FLUXOS: { conferencia: string; nota: string; pessoas: StatusAtivacaoFluxo[] } = {
  conferencia: '20/12/2026 às 21:07 (America/Belem)',
  nota: 'Foto da conferência de 20/12/2026 às 21:07 (America/Belem) — não é tempo real. Se o motor de alguém cair ou parear depois disso, esta seção só muda na próxima conferência registrada. Para ativação, esta foto substitui a observação histórica do documento-fonte v1.',
  pessoas: [
    {
      nome: 'João Mateus',
      papel: 'Comercial (dono)',
      finalWhatsapp: '0303',
      status: 'ATIVO',
      detalhe: 'Fluxo final provado, motor conectado.',
    },
    {
      nome: 'Ellen',
      papel: 'Vendedora',
      finalWhatsapp: '4430',
      status: 'ATIVO',
      detalhe: 'Fluxo final provado, motor conectado, anti-loop ativo.',
    },
    {
      nome: 'Naiza',
      papel: 'Vendedora',
      finalWhatsapp: '3982',
      status: 'PENDENTE',
      detalhe: 'Pendente pareamento do motor. Configuração de fluxo final + anti-loop pronta; Evolution saudável no processo v29. Diretiva urgente cmxwimx9e00a0b9tu1r21atb0.',
    },
    {
      nome: 'Mano (João Tavares)',
      papel: 'Social Media',
      status: 'NÃO APLICÁVEL',
      detalhe: 'Sem WhatsApp comercial de vendas; o fluxo de atendimento não se aplica.',
    },
  ],
}

export const REGRAS_FLUXOS_PADRAO: string[] = [
  "Compromisso em todos os fluxos: “O que ela precisa te entregar pra tu dizeres: fechado, é minha?” (sem “me diz de verdade”). Exceção: Fluxo 5, em que a faixa de preço é o compromisso.",
  "Palavras de destaque em CAIXA ALTA; números e código do cupom em negrito (formato WhatsApp *assim*).",
  "Sonho/patrimônio em todos os fluxos; lista numerada de modelos é a base (carrossel rejeitado pelo WhatsApp no teste de 20/12/2026); foto só real, com prova de modelo/cor/ano/unidade — foto de internet nunca para cliente.",
  "Nunca dizer “simulação” ao cliente: o passo é buscar uma proposta no banco, sem prometer aprovação, parcela, taxa, preço, avaliação da usada ou estoque.",
  "Parcela sempre em dia/semana/mês com repertório: Uber/transporte/besteira (dia), festa/combo e moto como ATIVO que gera renda (semana), já paga de qualquer forma + patrimônio + família (mês).",
  "Cupom TANQUE CHEIO em mensagem separada em todos os fluxos: código TANQUE-M&M-2026-XX (XX = dois últimos dígitos do número do cliente), validade de 7 dias.",
  "Cartão em até 21 vezes só com taxa administrativa (condição afirmada por João em 20/12/2026). Avaliação da moto de entrada é humana; o sistema não promete valor.",
  "Horários de contato dos textos são exemplo da revisão: em operação precisam ser reais/dinâmicos. Faixas de preço do Fluxo 5 são exemplificativas, não preços reais.",
  "Cancelados por João e fora do padrão: modelo do anúncio indisponível, preço direto e objeções.",
  "Para outra loja/operação: trocar nome da loja (M&M), modelos, médias e código do cupom mantendo a estrutura; registrar a nova versão neste arquivo e no documento-fonte."
]

export const MEDIAS_PARCELA_FLUXOS = {
  base: 'FIPE + R$ 5.000, 48x, juros de 2,50% a.m., sem entrada (com entrada a parcela cai)',
  linhas: [
    {
        "modelo": "Pop 110",
        "dia": "R$ 20",
        "semana": "R$ 138",
        "mes": "R$ 596"
    },
    {
        "modelo": "Fan 160",
        "dia": "R$ 30",
        "semana": "R$ 206",
        "mes": "R$ 891"
    },
    {
        "modelo": "Titan 160",
        "dia": "R$ 31",
        "semana": "R$ 217",
        "mes": "R$ 942"
    },
    {
        "modelo": "Fazer 250",
        "dia": "R$ 35",
        "semana": "R$ 244",
        "mes": "R$ 1.055"
    },
    {
        "modelo": "CB 300F",
        "dia": "R$ 38",
        "semana": "R$ 263",
        "mes": "R$ 1.141"
    }
],
} as const

export const FLUXOS_PADRAO: FluxoPadrao[] = [
  {
    "id": "1",
    "titulo": "Fluxo 1 — Financiamento com moto de entrada (Fazer 250)",
    "caminho": "Abertura 1 (modelo em mente) → Fazer 250 → parcelado pelo financiamento → moto de entrada",
    "mensagens": [
      {
        "numero": "1",
        "texto": "Boa tarde! Sou da M&M, recebi tua mensagem por aqui.\n\nPra eu conseguir te ajudar da melhor forma e do jeito certo: tu já tens um modelo em mente ou queres que eu te mostre o que temos hoje?\n\n*1* Já tenho um modelo em mente\n*2* Me mostra as opções de hoje\n*3* Quero a que vi no anúncio",
        "nota": "Cliente responde *1*."
      },
      {
        "numero": "2",
        "texto": "Perfeito, meu amigo. Como tu já tens um modelo em mente, a escolha fica muito mais tranquila.\n\nA gente consegue te ajudar na realização desse sonho e na conquista do teu patrimônio. Escolhe um dos modelos que temos disponíveis hoje no estoque que eu já te mando as fotos e todas as informações dele:\n\n*1* Fazer 250\n*2* Titan 160\n*3* Fan 160\n*4* Pop 110\n*5* CB 300F",
        "nota": "Cliente responde *1* (Fazer 250). Lista real vem do estoque atualizado; lista numerada é a base (carrossel rejeitado no teste de 20/12/2026)."
      },
      {
        "numero": "3",
        "texto": "[Foto real da Fazer 250]\n\nBoa escolha, meu amigo. Essa é a FAZER 250 que temos disponível hoje.\n\nÉ um modelo top pra quem usa todo dia: forte, confortável e aguenta bem o trabalho sem te deixar na mão."
      },
      {
        "numero": "4",
        "texto": "Hoje, quem investe numa Fazer 250 assume um compromisso de mais ou menos *R$ 35 por dia*.\n\nIsso é basicamente o que tu já gastas hoje por não ter uma moto — e pior: pagando Uber caro na hora do pico, esperando transporte público lotado, chegando atrasado, gastando com besteira no trabalho e dependendo dos outros pra te locomover, sem liberdade nenhuma pra ir e vir na hora que tu queres."
      },
      {
        "numero": "5",
        "texto": "Por semana, dá em torno de *R$ 244* — o que muita gente gasta numa festa, num combo, e no outro dia não sobra nada.\n\nOu seja: é um valor que dá pra guardar. E usando a própria moto pra trabalhar, ela mesma se paga: em um ou dois dias tu já fazes esse valor. É totalmente factível.\n\nAí a moto deixa de ser gasto e vira ATIVO: ela gera renda pra ti. Tu não dependes mais só do teu emprego — se acontecer algum problema, tens uma ferramenta tua pra fazer dinheiro."
      },
      {
        "numero": "6",
        "texto": "No mês, em torno de *R$ 1.055*. E esse valor tu já pagas de qualquer forma — com Uber, transporte, besteira, tudo que a gente conversou. A diferença é que agora ele vai pra algo que está construindo o que é teu.\n\nTu paras de ser o cara que atrasa a rodada porque todo mundo tem que esperar teu Uber chegar. Paras de ouvir “aquele ali não tem moto”, paras de chegar de carona, de transporte lotado, de moto velha que te deixa na mão na frente de todo mundo.\n\nIsso acaba aqui. Agora tu chegas na tua moto, no teu horário, com tua ferramenta de trabalho e teu patrimônio sendo construído mês a mês.\n\nE quando tua família precisar — buscar alguém, resolver uma emergência, levar uma compra pra casa — tu não dependes de ninguém. Tu resolves.\n\nO que faz essa parcela subir ou descer é:\n• o valor de ENTRADA que tu vais investir\n• a PROPOSTA que a vendedora vai conseguir pra ti\n• o RELACIONAMENTO que tu vais construir com o banco, caso ainda não tenhas\n• a TAXA DE JUROS que tu pegares",
        "nota": "Média FIPE aprovada por João em 20/12/2026: FIPE + R$ 5.000, 48x, juros 2,50% a.m., sem entrada (com entrada cai). Tabela completa em medias-parcela-fipe-2026-12-20.md."
      },
      {
        "numero": "7",
        "texto": "Mas não te preocupa com isso, meu amigo. A gente tem o melhor time pra te atender e entregar a melhor negociação do mercado — é por isso que nosso nome é M&M NEGÓCIOS E VEÍCULOS.\n\nComo tu estás pensando em comprar ela: à vista ou parcelado?\n\n*1* À vista\n*2* Parcelado pelo financiamento\n*3* Parcelado pelo cartão de crédito",
        "nota": "Cliente responde *2* (parcelado pelo financiamento)."
      },
      {
        "numero": "8",
        "texto": "Perfeito, meu amigo. No financiamento, a gente busca uma proposta no banco pra ti e tu pagas a moto em parcelas mensais, construindo teu patrimônio mês a mês.\n\nPra essa parcela ficar do tamanho certo pra ti, me diz: tu queres investir uma moto como entrada ou já tens um valor reservado pra esse investimento?\n\n*1* Quero dar minha moto de entrada\n*2* Tenho um valor reservado que quero investir na entrada\n*3* Ainda não tenho entrada",
        "nota": "Cliente responde *1* (moto de entrada). Nunca usar a palavra “simulação” com o cliente; o passo é buscar/consultar uma proposta no banco, sem prometer aprovação ou valor."
      },
      {
        "numero": "9",
        "texto": "Boa, meu amigo. Tua moto atual entra como parte do investimento e já baixa tua parcela.\n\nPra vendedora avaliar ela de forma justa — sem tu precisares vir até a M&M só pra isso — me manda:\n\n• modelo e ano\n• quilometragem\n• cidade onde ela está\n• algum detalhe ou defeito\n• documento em dia?\n• fotos: frente, laterais, painel e pneu traseiro",
        "nota": "Avaliação final da moto de entrada é humana."
      },
      {
        "numero": "10",
        "texto": "Enquanto tu levantas isso, já me manda também pra gente buscar tua proposta no banco:\n\n• nome completo\n• CPF\n• data de nascimento\n• telefone\n• e-mail\n• tem CNH? sim ou não\n\nManda só aqui nessa conversa, que a vendedora já adianta tudo pra ti."
      },
      {
        "numero": "11",
        "texto": "O que ela precisa te entregar pra tu dizeres: fechado, é minha?\n\nDentro da realidade que eu te passei — como funciona o banco, a média de parcela da Fazer — o que ela tem que chegar pra vocês fecharem?\n\nPergunto porque ela vai direto buscar isso pra ti, sem tomar teu tempo nem o dela. Pode mandar em áudio ou texto, do teu jeito."
      },
      {
        "numero": "12",
        "texto": "Perfeito. Com tudo isso em mãos, uma pessoa do nosso time entra em contato contigo pra fazer o negócio acontecer.\n\nQual horário fica mais confortável pra ti?\n\n*1* Hoje, 16h–17h\n*2* Hoje, 18h–19h\n*3* Amanhã, 9h–10h\n\nSe nenhum servir, me diz o teu horário que a gente se adapta.",
        "nota": "Horários são exemplo da revisão; em produção precisam ser reais/dinâmicos."
      },
      {
        "numero": "13",
        "texto": "Fechado, meu amigo. Obrigado por confiar na M&M.\n\nE pra ti sair daqui já ganhando: teu cupom de TANQUE CHEIO é *TANQUE-M&M-2026-XX*, válido por 7 dias. É só mostrar esse código pra vendedora que, ao finalizar a negociação, teu tanque cheio está garantido.",
        "nota": "XX = dois últimos dígitos do número do cliente, para ele ver que o cupom foi feito só para ele. Cupom entra em todos os fluxos."
      }
    ]
  },
  {
    "id": "2",
    "titulo": "Fluxo 2 — Mostrar opções, financiamento sem entrada (Pop 110)",
    "caminho": "Abertura 2 (mostrar opções) → Pop 110 → parcelado pelo financiamento → ainda não tenho entrada",
    "mensagens": [
      {
        "numero": "3",
        "texto": "foto real Pop 110, leve/prática/econômica.",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "4",
        "texto": "compromisso de *R$ 20 por dia* (média FIPE aprovada), repertório Uber/transporte lotado/dependência.",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "5",
        "texto": "*R$ 138* por semana, festa/combo, moto vira ATIVO que gera renda.",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "6",
        "texto": "*R$ 596* por mês, já paga de qualquer forma, PATRIMÔNIO, família, fatores ENTRADA/PROPOSTA/RELACIONAMENTO/TAXA DE JUROS.",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "7",
        "texto": "forma à vista × parcelado financiamento × parcelado cartão; cliente responde *2*.",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "8",
        "texto": "entrada — moto / valor reservado / ainda não tenho; cliente responde *3*.",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "9",
        "texto": "sem problema, muita gente começa sem entrada; melhor proposta mesmo sem entrada; se não der 100%, menor entrada possível ou modelo que encaixe.",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "10",
        "texto": "uso trabalho/passeio/tudo; cliente responde *1*.",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "11",
        "texto": "reforço trabalho + pré-análise (nome, CPF, nascimento, telefone, e-mail, CNH).",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "12",
        "texto": "compromisso — “O que ela precisa te entregar pra tu dizeres: fechado, é minha?”",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      },
      {
        "numero": "13",
        "texto": "horários de contato.",
        "nota": "Resumo registrado na consolidação de 20/12/2026 (texto integral segue o padrão dos demais fluxos, com as médias da Pop 110)."
      }
    ]
  },
  {
    "id": "3",
    "titulo": "Fluxo 3 — Veio pelo anúncio + cartão com moto como parte (Fan 160)",
    "caminho": "Abertura 3 (anúncio) → Fan 160 → cartão → moto como parte",
    "mensagens": [
      {
        "numero": "1",
        "texto": "Boa tarde! Sou da M&M, recebi tua mensagem por aqui.\n\nPra eu conseguir te ajudar da melhor forma e do jeito certo: tu já tens um modelo em mente ou queres que eu te mostre o que temos hoje?\n\n*1* Já tenho um modelo em mente\n*2* Me mostra as opções de hoje\n*3* Quero a que vi no anúncio",
        "nota": "Cliente responde *3* (quero a que vi no anúncio)."
      },
      {
        "numero": "2",
        "texto": "Perfeito, meu amigo. Fica tranquilo que a gente consegue te ajudar na realização desse sonho e na conquista do teu patrimônio.\n\nMe diz qual foi a moto do anúncio que chamou tua atenção. Escolhe um dos modelos que temos disponíveis hoje no estoque que eu já te mando as fotos e todas as informações dele:\n\n*1* Fazer 250\n*2* Titan 160\n*3* Fan 160\n*4* Pop 110\n*5* CB 300F",
        "nota": "Lista real vem do estoque atualizado. Base oficial: lista numerada + foto real do modelo escolhido (carrossel rejeitado no teste de 20/12/2026; foto só com prova de modelo/cor/ano/unidade disponível, nunca foto de internet para cliente)."
      },
      {
        "numero": "3",
        "texto": "[Foto real da Fan 160]\n\nBoa escolha, meu amigo. Essa é a FAN 160 que temos disponível hoje — a mesma linha do anúncio que tu viste.\n\nÉ forte pro dia a dia, econômica e aguenta a rotina de trabalho sem te deixar na mão."
      },
      {
        "numero": "4",
        "texto": "Hoje, quem investe numa Fan 160 assume um compromisso de mais ou menos *R$ 30 por dia*.\n\nIsso é basicamente o que tu já gastas hoje por não ter uma moto — e pior: pagando Uber caro na hora do pico, esperando transporte público lotado, chegando atrasado, gastando com besteira no trabalho e dependendo dos outros pra te locomover, sem liberdade nenhuma pra ir e vir na hora que tu queres."
      },
      {
        "numero": "5",
        "texto": "Por semana, dá em torno de *R$ 206* — o que muita gente gasta numa festa, num combo, e no outro dia não sobra nada.\n\nOu seja: é um valor que dá pra guardar. E usando a própria moto pra trabalhar, ela mesma se paga: em um ou dois dias tu já fazes esse valor. É totalmente factível.\n\nAí a moto deixa de ser gasto e vira ATIVO: ela gera renda pra ti. Tu não dependes mais só do teu emprego — se acontecer algum problema, tens uma ferramenta tua pra fazer dinheiro."
      },
      {
        "numero": "6",
        "texto": "No mês, em torno de *R$ 891*. E esse valor tu já pagas de qualquer forma — com Uber, transporte, besteira, tudo que a gente conversou. A diferença é que agora ele vai pra algo que está construindo o que é teu.\n\nTu paras de ser o cara que atrasa a rodada porque todo mundo tem que esperar teu Uber chegar. Paras de ouvir “aquele ali não tem moto”, paras de chegar de carona, de transporte lotado, de moto velha que te deixa na mão na frente de todo mundo.\n\nIsso acaba aqui. Agora tu chegas na tua moto, no teu horário, com tua ferramenta de trabalho e teu patrimônio sendo construído mês a mês.\n\nE quando tua família precisar — buscar alguém, resolver uma emergência, levar uma compra pra casa — tu não dependes de ninguém. Tu resolves.\n\nO que faz essa parcela subir ou descer é:\n• o valor de ENTRADA que tu vais investir\n• a PROPOSTA que a vendedora vai conseguir pra ti\n• o RELACIONAMENTO que tu vais construir com o banco, caso ainda não tenhas\n• a TAXA DE JUROS que tu pegares",
        "nota": "Média FIPE aprovada por João em 20/12/2026 (FIPE + R$ 5.000, 48x, 2,50% a.m., sem entrada)."
      },
      {
        "numero": "7",
        "texto": "Mas não te preocupa com isso, meu amigo. A gente tem o melhor time pra te atender e entregar a melhor negociação do mercado — é por isso que nosso nome é M&M NEGÓCIOS E VEÍCULOS.\n\nComo tu estás pensando em comprar ela: à vista ou parcelado?\n\n*1* À vista\n*2* Parcelado pelo financiamento\n*3* Parcelado pelo cartão de crédito",
        "nota": "Cliente responde *3* (parcelado pelo cartão de crédito)."
      },
      {
        "numero": "8",
        "texto": "Perfeito, meu amigo. No cartão, tu podes dar tua moto atual como parte e passar só o restante no cartão, em até *21 vezes*, só com a taxa administrativa do cartão — sem depender de banco.\n\nComo tu estás pensando em fazer?\n\n*1* Dar minha moto como parte e passar o restante no cartão\n*2* Passar o valor todo no cartão",
        "nota": "Condição de até 21 vezes só com taxa administrativa afirmada por João em 20/12/2026. Cliente responde *1*."
      },
      {
        "numero": "9",
        "texto": "Boa, meu amigo. A gente avalia tua moto, abate esse valor e tu passas só a diferença no cartão. Assim a parcela cai bastante.\n\nPra vendedora avaliar ela de forma justa — sem tu precisares vir até a M&M só pra isso — me manda:\n\n• modelo e ano\n• quilometragem\n• cidade onde ela está\n• algum detalhe ou defeito\n• documento em dia?\n• fotos: frente, laterais, painel e pneu traseiro",
        "nota": "Avaliação final da moto é humana; sistema não promete valor."
      },
      {
        "numero": "10",
        "texto": "Enquanto tu levantas isso, me diz: dependendo da avaliação da tua moto, em quanto a parcela do cartão precisa ficar pra tu fechares negócio?\n\nPode mandar o valor que cabe no teu bolso, em áudio ou texto, do teu jeito. A vendedora já busca a melhor forma de chegar nele pra ti."
      },
      {
        "numero": "11",
        "texto": "O que ela precisa te entregar pra tu dizeres: fechado, é minha?\n\nDentro da realidade que eu te passei — o parcelamento em até 21 vezes no cartão, só com a taxa administrativa, e a avaliação da tua moto abatendo o valor — o que ela tem que chegar pra vocês fecharem?\n\nPergunto porque ela vai direto buscar isso pra ti, sem tomar teu tempo nem o dela. Pode mandar em áudio ou texto, do teu jeito."
      },
      {
        "numero": "12",
        "texto": "Perfeito. Com tudo isso em mãos, uma pessoa do nosso time entra em contato contigo pra fazer o negócio acontecer.\n\nQual horário fica mais confortável pra ti?\n\n*1* Hoje, 16h–17h\n*2* Hoje, 18h–19h\n*3* Amanhã, 9h–10h\n\nSe nenhum servir, me diz o teu horário que a gente se adapta.",
        "nota": "Horários são exemplo da revisão; em produção precisam ser reais/dinâmicos."
      },
      {
        "numero": "13",
        "texto": "Fechado, meu amigo. Obrigado por confiar na M&M.\n\nE pra ti sair daqui já ganhando, olha o que eu separei pra ti:"
      },
      {
        "numero": "14",
        "texto": "🎟️ CUPOM TANQUE CHEIO\n\nCódigo: *TANQUE-M&M-2026-XX*\nValidade: 7 dias\n\nMostra esse código pra vendedora que, ao finalizar a negociação, teu tanque cheio está garantido.",
        "nota": "XX = dois últimos dígitos do número do cliente. Cupom em mensagem separada, em todos os fluxos."
      }
    ]
  },
  {
    "id": "4",
    "titulo": "Fluxo 4 — À vista com moto como parte (Titan 160)",
    "caminho": "Abertura 1 → Titan 160 → à vista → moto como parte",
    "mensagens": [
      {
        "numero": "1",
        "texto": "Boa tarde! Sou da M&M, recebi tua mensagem por aqui.\n\nPra eu conseguir te ajudar da melhor forma e do jeito certo: tu já tens um modelo em mente ou queres que eu te mostre o que temos hoje?\n\n*1* Já tenho um modelo em mente\n*2* Me mostra as opções de hoje\n*3* Quero a que vi no anúncio",
        "nota": "Cliente responde *1* (já tenho um modelo em mente)."
      },
      {
        "numero": "2",
        "texto": "Perfeito, meu amigo. Como tu já tens um modelo em mente, a escolha fica muito mais tranquila.\n\nA gente consegue te ajudar na realização desse sonho e na conquista do teu patrimônio. Escolhe um dos modelos que temos disponíveis hoje no estoque que eu já te mando as fotos e todas as informações dele:\n\n*1* Fazer 250\n*2* Titan 160\n*3* Fan 160\n*4* Pop 110\n*5* CB 300F",
        "nota": "Lista real vem do estoque atualizado. Base oficial: lista numerada + foto real do modelo escolhido (carrossel rejeitado no teste de 20/12/2026; foto só com prova de modelo/cor/ano/unidade disponível, nunca foto de internet para cliente)."
      },
      {
        "numero": "3",
        "texto": "[Foto real da Titan 160]\n\nBoa escolha, meu amigo. Essa é a TITAN 160 que temos disponível hoje.\n\nÉ a moto da economia: leve, ágil no trânsito e com manutenção que cabe no bolso, pra tu resolveres teu dia sem gastar muito."
      },
      {
        "numero": "4",
        "texto": "Hoje, quem investe numa Titan 160 assume um compromisso de mais ou menos *R$ 31 por dia*.\n\nIsso é basicamente o que tu já gastas hoje por não ter uma moto — e pior: pagando Uber caro na hora do pico, esperando transporte público lotado, chegando atrasado, gastando com besteira no trabalho e dependendo dos outros pra te locomover, sem liberdade nenhuma pra ir e vir na hora que tu queres."
      },
      {
        "numero": "5",
        "texto": "Por semana, dá em torno de *R$ 217* — o que muita gente gasta numa festa, num combo, e no outro dia não sobra nada.\n\nOu seja: é um valor que dá pra guardar. E usando a própria moto pra trabalhar, ela mesma se paga: em um ou dois dias tu já fazes esse valor. É totalmente factível.\n\nAí a moto deixa de ser gasto e vira ATIVO: ela gera renda pra ti. Tu não dependes mais só do teu emprego — se acontecer algum problema, tens uma ferramenta tua pra fazer dinheiro."
      },
      {
        "numero": "6",
        "texto": "No mês, em torno de *R$ 942*. E esse valor tu já pagas de qualquer forma — com Uber, transporte, besteira, tudo que a gente conversou. A diferença é que agora ele vai pra algo que está construindo o que é teu.\n\nTu paras de ser o cara que atrasa a rodada porque todo mundo tem que esperar teu Uber chegar. Paras de ouvir “aquele ali não tem moto”, paras de chegar de carona, de transporte lotado, de moto velha que te deixa na mão na frente de todo mundo.\n\nIsso acaba aqui. Agora tu chegas na tua moto, no teu horário, com tua ferramenta de trabalho e teu patrimônio sendo construído mês a mês.\n\nE quando tua família precisar — buscar alguém, resolver uma emergência, levar uma compra pra casa — tu não dependes de ninguém. Tu resolves.\n\nO que faz essa parcela subir ou descer é:\n• o valor de ENTRADA que tu vais investir\n• a PROPOSTA que a vendedora vai conseguir pra ti\n• o RELACIONAMENTO que tu vais construir com o banco, caso ainda não tenhas\n• a TAXA DE JUROS que tu pegares",
        "nota": "Média FIPE aprovada por João em 20/12/2026 (FIPE + R$ 5.000, 48x, 2,50% a.m., sem entrada)."
      },
      {
        "numero": "7",
        "texto": "Mas não te preocupa com isso, meu amigo. A gente tem o melhor time pra te atender e entregar a melhor negociação do mercado — é por isso que nosso nome é M&M NEGÓCIOS E VEÍCULOS.\n\nComo tu estás pensando em comprar ela: à vista ou parcelado?\n\n*1* À vista\n*2* Parcelado pelo financiamento\n*3* Parcelado pelo cartão de crédito",
        "nota": "Cliente responde *1* (à vista)."
      },
      {
        "numero": "8",
        "texto": "Perfeito, meu amigo. À vista, a moto sai quitada, sem parcela mensal e sem dever nada pra ninguém. É patrimônio teu desde o primeiro dia.\n\nComo tu estás pensando em fazer?\n\n*1* Dar minha moto como parte e pagar a diferença\n*2* Pagar o valor todo\n*3* Investir uma parte em dinheiro e financiar o restante",
        "nota": "Cliente responde *1*. Opção “ainda estou decidindo” foi excluída por João."
      },
      {
        "numero": "9",
        "texto": "Boa, meu amigo. Tua moto atual entra como parte do investimento e tu pagas só a diferença pra sair de Titan quitada.\n\nPra vendedora avaliar ela de forma justa — sem tu precisares vir até a M&M só pra isso — me manda:\n\n• modelo e ano\n• quilometragem\n• cidade onde ela está\n• algum detalhe ou defeito\n• documento em dia?\n• fotos: frente, laterais, painel e pneu traseiro",
        "nota": "Avaliação final da moto é humana; sistema não promete valor nem diferença final."
      },
      {
        "numero": "10",
        "texto": "O que ela precisa te entregar pra tu dizeres: fechado, é minha?\n\nDentro da realidade que eu te passei — a avaliação da tua moto abatendo o valor e tu saindo de moto quitada, sem parcela mensal — o que ela tem que chegar pra vocês fecharem?\n\nPergunto porque ela vai direto buscar isso pra ti, sem tomar teu tempo nem o dela. Pode mandar em áudio ou texto, do teu jeito."
      },
      {
        "numero": "11",
        "texto": "Perfeito. Com tudo isso em mãos, uma pessoa do nosso time entra em contato contigo pra fazer o negócio acontecer.\n\nQual horário fica mais confortável pra ti?\n\n*1* Hoje, 16h–17h\n*2* Hoje, 18h–19h\n*3* Amanhã, 9h–10h\n\nSe nenhum servir, me diz o teu horário que a gente se adapta.",
        "nota": "Horários são exemplo da revisão; em produção precisam ser reais/dinâmicos."
      },
      {
        "numero": "12",
        "texto": "Fechado, meu amigo. Obrigado por confiar na M&M.\n\nE pra ti sair daqui já ganhando, olha o que eu separei pra ti:"
      },
      {
        "numero": "13",
        "texto": "🎟️ CUPOM TANQUE CHEIO\n\nCódigo: *TANQUE-M&M-2026-XX*\nValidade: 7 dias\n\nMostra esse código pra vendedora que, ao finalizar a negociação, teu tanque cheio está garantido.",
        "nota": "XX = dois últimos dígitos do número do cliente. Cupom em mensagem separada, em todos os fluxos."
      }
    ]
  },
  {
    "id": "5",
    "titulo": "Fluxo 5 — À vista valor todo, faixas de preço (Titan 160)",
    "caminho": "Abertura 1 → Titan 160 → à vista → valor todo → faixa de preço (exemplo)",
    "mensagens": [
      {
        "numero": "1",
        "texto": "Boa tarde! Sou da M&M, recebi tua mensagem por aqui.\n\nPra eu conseguir te ajudar da melhor forma e do jeito certo: tu já tens um modelo em mente ou queres que eu te mostre o que temos hoje?\n\n*1* Já tenho um modelo em mente\n*2* Me mostra as opções de hoje\n*3* Quero a que vi no anúncio",
        "nota": "Cliente responde *1*."
      },
      {
        "numero": "2",
        "texto": "Perfeito, meu amigo. Como tu já tens um modelo em mente, a escolha fica muito mais tranquila.\n\nA gente consegue te ajudar na realização desse sonho e na conquista do teu patrimônio. Escolhe um dos modelos que temos disponíveis hoje no estoque que eu já te mando as fotos e todas as informações dele:\n\n*1* Fazer 250\n*2* Titan 160\n*3* Fan 160\n*4* Pop 110\n*5* CB 300F",
        "nota": "Lista real vem do estoque atualizado. Base oficial: lista numerada + foto real do modelo escolhido (carrossel rejeitado no teste de 20/12/2026; foto só com prova de modelo/cor/ano/unidade disponível, nunca foto de internet para cliente)."
      },
      {
        "numero": "3",
        "texto": "[Foto real da Titan 160]\n\nBoa escolha, meu amigo. Essa é a TITAN 160 que temos disponível hoje.\n\nÉ a moto da economia: leve, ágil no trânsito e com manutenção que cabe no bolso, pra tu resolveres teu dia sem gastar muito."
      },
      {
        "numero": "4",
        "texto": "Hoje, quem investe numa Titan 160 assume um compromisso de mais ou menos *R$ 31 por dia*.\n\nIsso é basicamente o que tu já gastas hoje por não ter uma moto — e pior: pagando Uber caro na hora do pico, esperando transporte público lotado, chegando atrasado, gastando com besteira no trabalho e dependendo dos outros pra te locomover, sem liberdade nenhuma pra ir e vir na hora que tu queres."
      },
      {
        "numero": "5",
        "texto": "Por semana, dá em torno de *R$ 217* — o que muita gente gasta numa festa, num combo, e no outro dia não sobra nada.\n\nOu seja: é um valor que dá pra guardar. E usando a própria moto pra trabalhar, ela mesma se paga: em um ou dois dias tu já fazes esse valor. É totalmente factível.\n\nAí a moto deixa de ser gasto e vira ATIVO: ela gera renda pra ti. Tu não dependes mais só do teu emprego — se acontecer algum problema, tens uma ferramenta tua pra fazer dinheiro."
      },
      {
        "numero": "6",
        "texto": "No mês, em torno de *R$ 942*. E esse valor tu já pagas de qualquer forma — com Uber, transporte, besteira, tudo que a gente conversou. A diferença é que agora ele vai pra algo que está construindo o que é teu.\n\nTu paras de ser o cara que atrasa a rodada porque todo mundo tem que esperar teu Uber chegar. Paras de ouvir “aquele ali não tem moto”, paras de chegar de carona, de transporte lotado, de moto velha que te deixa na mão na frente de todo mundo.\n\nIsso acaba aqui. Agora tu chegas na tua moto, no teu horário, com tua ferramenta de trabalho e teu patrimônio sendo construído mês a mês.\n\nE quando tua família precisar — buscar alguém, resolver uma emergência, levar uma compra pra casa — tu não dependes de ninguém. Tu resolves.\n\nO que faz essa parcela subir ou descer é:\n• o valor de ENTRADA que tu vais investir\n• a PROPOSTA que a vendedora vai conseguir pra ti\n• o RELACIONAMENTO que tu vais construir com o banco, caso ainda não tenhas\n• a TAXA DE JUROS que tu pegares",
        "nota": "Média FIPE aprovada por João em 20/12/2026 (FIPE + R$ 5.000, 48x, 2,50% a.m., sem entrada)."
      },
      {
        "numero": "7",
        "texto": "Mas não te preocupa com isso, meu amigo. A gente tem o melhor time pra te atender e entregar a melhor negociação do mercado — é por isso que nosso nome é M&M NEGÓCIOS E VEÍCULOS.\n\nComo tu estás pensando em comprar ela: à vista ou parcelado?\n\n*1* À vista\n*2* Parcelado pelo financiamento\n*3* Parcelado pelo cartão de crédito",
        "nota": "Cliente responde *1* (à vista)."
      },
      {
        "numero": "8",
        "texto": "Perfeito, meu amigo. À vista, a moto sai quitada, sem parcela mensal e sem dever nada pra ninguém. É patrimônio teu desde o primeiro dia.\n\nComo tu estás pensando em fazer?\n\n*1* Dar minha moto como parte e pagar a diferença\n*2* Pagar o valor todo\n*3* Investir uma parte em dinheiro e financiar o restante",
        "nota": "Cliente responde *2* (valor todo)."
      },
      {
        "numero": "9",
        "texto": "Boa, meu amigo. Valor todo, moto quitada, sem dever nada pra ninguém. Do jeito que tu queres.\n\nE vou ser direto contigo: a Titan é um dos modelos mais procurados que a gente tem. Tem diversidade de preço conforme ano e estado, e a procura é alta — quem garante primeiro, escolhe melhor.",
        "nota": "Nunca dizer estoque baixo. Não inventar preço."
      },
      {
        "numero": "10",
        "texto": "Pra eu não te fazer perder tempo com valor que tu não queres pagar, me diz em qual faixa tu estás procurando:\n\n*1* R$ 23.800 a R$ 25.800\n*2* R$ 28.600 a R$ 31.000\n*3* R$ 32.900 a R$ 35.700\n\nMe responde o número da faixa que a vendedora já separa as melhores opções dentro dela pra ti.",
        "nota": "FAIXAS APENAS EXEMPLIFICATIVAS (montadas em 20/12/2026 a partir da FIPE de referência, a pedido de João, só para continuar o fluxo). Não são preços reais da M&M; precificação real será criada depois. Sistema não promete preço final."
      },
      {
        "numero": "11",
        "texto": "Perfeito, meu amigo. Com a tua faixa em mãos, a vendedora separa as Titans que encaixam nela e te apresenta a melhor negociação — sem tu precisares ficar pesquisando loja por loja e perdendo tempo.\n\nE lembra: pagando o valor todo, tu sais de moto quitada, com teu patrimônio construído e sem parcela pesando no teu mês."
      },
      {
        "numero": "12",
        "texto": "Perfeito. Com tudo isso em mãos, uma pessoa do nosso time entra em contato contigo pra fazer o negócio acontecer.\n\nQual horário fica mais confortável pra ti?\n\n*1* Hoje, 16h–17h\n*2* Hoje, 18h–19h\n*3* Amanhã, 9h–10h\n\nSe nenhum servir, me diz o teu horário que a gente se adapta.",
        "nota": "Horários são exemplo da revisão; em produção precisam ser reais/dinâmicos. Neste caminho NÃO entra a pergunta genérica de compromisso (“o que precisas pra fechar”): o cliente já demonstrou que quer preço; a faixa é o compromisso dele."
      },
      {
        "numero": "13",
        "texto": "Fechado, meu amigo. Obrigado por confiar na M&M.\n\nE pra ti sair daqui já ganhando, olha o que eu separei pra ti:"
      },
      {
        "numero": "14",
        "texto": "🎟️ CUPOM TANQUE CHEIO\n\nCódigo: *TANQUE-M&M-2026-XX*\nValidade: 7 dias\n\nMostra esse código pra vendedora que, ao finalizar a negociação, teu tanque cheio está garantido.",
        "nota": "XX = dois últimos dígitos do número do cliente. Cupom em mensagem separada, em todos os fluxos."
      }
    ]
  },
  {
    "id": "6-7",
    "titulo": "Fluxo 6/7 — Entrada em dinheiro + financiar o restante (CB 300F)",
    "caminho": "Um só fluxo, duas portas: financiamento com valor reservado OU à vista parcial + financiar o restante",
    "mensagens": [
      {
        "numero": "1",
        "texto": "Boa tarde! Sou da M&M, recebi tua mensagem por aqui.\n\nPra eu conseguir te ajudar da melhor forma e do jeito certo: tu já tens um modelo em mente ou queres que eu te mostre o que temos hoje?\n\n*1* Já tenho um modelo em mente\n*2* Me mostra as opções de hoje\n*3* Quero a que vi no anúncio",
        "nota": "Cliente responde *2* (me mostra as opções de hoje)."
      },
      {
        "numero": "2",
        "texto": "Perfeito, meu amigo. Vou te apresentar os modelos que temos hoje no nosso estoque.\n\nFica tranquilo que a gente consegue te ajudar na realização desse sonho e na conquista do teu patrimônio. Escolhe um dos modelos que eu já te mando as fotos e todas as informações dele:\n\n*1* Fazer 250\n*2* Titan 160\n*3* Fan 160\n*4* Pop 110\n*5* CB 300F",
        "nota": "Lista real vem do estoque atualizado. Base oficial: lista numerada + foto real do modelo escolhido (carrossel rejeitado no teste de 20/12/2026; foto só com prova de modelo/cor/ano/unidade disponível, nunca foto de internet para cliente)."
      },
      {
        "numero": "3",
        "texto": "[Foto real da CB 300F]\n\nBoa escolha, meu amigo. Essa é a CB 300F que temos disponível hoje.\n\nÉ moto de presença: forte, confortável e com aquela pegada de quem já chegou em outro nível."
      },
      {
        "numero": "4",
        "texto": "Hoje, quem investe numa CB 300F assume um compromisso de mais ou menos *R$ 38 por dia*.\n\nIsso é basicamente o que tu já gastas hoje por não ter uma moto — e pior: pagando Uber caro na hora do pico, esperando transporte público lotado, chegando atrasado, gastando com besteira no trabalho e dependendo dos outros pra te locomover, sem liberdade nenhuma pra ir e vir na hora que tu queres."
      },
      {
        "numero": "5",
        "texto": "Por semana, dá em torno de *R$ 263* — o que muita gente gasta numa festa, num combo, e no outro dia não sobra nada.\n\nOu seja: é um valor que dá pra guardar. E usando a própria moto pra trabalhar, ela mesma se paga: em um ou dois dias tu já fazes esse valor. É totalmente factível.\n\nAí a moto deixa de ser gasto e vira ATIVO: ela gera renda pra ti. Tu não dependes mais só do teu emprego — se acontecer algum problema, tens uma ferramenta tua pra fazer dinheiro."
      },
      {
        "numero": "6",
        "texto": "No mês, em torno de *R$ 1.141*. E esse valor tu já pagas de qualquer forma — com Uber, transporte, besteira, tudo que a gente conversou. A diferença é que agora ele vai pra algo que está construindo o que é teu.\n\nTu paras de ser o cara que atrasa a rodada porque todo mundo tem que esperar teu Uber chegar. Paras de ouvir “aquele ali não tem moto”, paras de chegar de carona, de transporte lotado, de moto velha que te deixa na mão na frente de todo mundo.\n\nIsso acaba aqui. Agora tu chegas na tua moto, no teu horário, com tua ferramenta de trabalho e teu patrimônio sendo construído mês a mês.\n\nE quando tua família precisar — buscar alguém, resolver uma emergência, levar uma compra pra casa — tu não dependes de ninguém. Tu resolves.\n\nO que faz essa parcela subir ou descer é:\n• o valor de ENTRADA que tu vais investir\n• a PROPOSTA que a vendedora vai conseguir pra ti\n• o RELACIONAMENTO que tu vais construir com o banco, caso ainda não tenhas\n• a TAXA DE JUROS que tu pegares",
        "nota": "Média FIPE aprovada por João em 20/12/2026 (FIPE + R$ 5.000, 48x, 2,50% a.m., sem entrada)."
      },
      {
        "numero": "7",
        "texto": "Mas não te preocupa com isso, meu amigo. A gente tem o melhor time pra te atender e entregar a melhor negociação do mercado — é por isso que nosso nome é M&M NEGÓCIOS E VEÍCULOS.\n\nComo tu estás pensando em comprar ela: à vista ou parcelado?\n\n*1* À vista\n*2* Parcelado pelo financiamento\n*3* Parcelado pelo cartão de crédito",
        "nota": "Cliente responde *2* (parcelado pelo financiamento)."
      },
      {
        "numero": "8",
        "texto": "Perfeito, meu amigo. No financiamento, a gente busca uma proposta no banco pra ti e tu pagas a moto em parcelas mensais, construindo teu patrimônio mês a mês.\n\nPra essa parcela ficar do tamanho certo pra ti, me diz: tu queres investir uma moto como entrada ou já tens um valor reservado pra esse investimento?\n\n*1* Quero dar minha moto de entrada\n*2* Tenho um valor reservado que quero investir na entrada\n*3* Ainda não tenho entrada",
        "nota": "Cliente responde *2*. Nunca usar “simulação” com o cliente; é buscar uma proposta no banco, sem prometer aprovação ou valor."
      },
      {
        "numero": "9",
        "texto": "Boa, meu amigo. Quem já tem um valor reservado sai na frente: a entrada baixa a parcela e a proposta no banco fica bem mais tranquila de aprovar.\n\nMe diz só a faixa desse valor, não precisa ser o número exato:\n\n*1* R$ 1.000 a R$ 3.000\n*2* R$ 3.000 a R$ 5.000\n*3* R$ 5.000 a R$ 10.000\n*4* Acima de R$ 10.000",
        "nota": "Exceção aceita à regra de 3 opções: faixa de entrada é o próprio conteúdo. Exemplo revisado: cliente responde *3* (R$ 5.000–10.000)."
      },
      {
        "numero": "10",
        "texto": "Perfeito. Com uma entrada nessa faixa, a tendência é tua parcela ficar bem tranquila pra uma CB 300F.\n\nO que vai definir o valor final é a proposta que a vendedora negociar com o banco pra ti, teu relacionamento com o banco que aprova o crédito e a taxa de juros que ela conseguir buscar.\n\nE fica tranquilo: a gente busca todas as condições pra te entregar a melhor negociação do mercado e o melhor relacionamento com o banco pra ti. É por isso que nosso nome é M&M NEGÓCIOS E VEÍCULOS."
      },
      {
        "numero": "11",
        "texto": "Pra gente já buscar tua proposta no banco, me manda:\n\n• nome completo\n• CPF\n• data de nascimento\n• telefone\n• e-mail\n• tem CNH? sim ou não\n\nManda só aqui nessa conversa, que a vendedora já adianta tudo pra ti."
      },
      {
        "numero": "12",
        "texto": "O que ela precisa te entregar pra tu dizeres: fechado, é minha?\n\nDentro da realidade que eu te passei — como funciona o banco, a média de parcela da CB e a entrada que tu já tens reservada — o que ela tem que chegar pra vocês fecharem?\n\nPergunto porque ela vai direto buscar isso pra ti, sem tomar teu tempo nem o dela. Pode mandar em áudio ou texto, do teu jeito."
      },
      {
        "numero": "13",
        "texto": "Perfeito. Com tudo isso em mãos, uma pessoa do nosso time entra em contato contigo pra fazer o negócio acontecer.\n\nQual horário fica mais confortável pra ti?\n\n*1* Hoje, 16h–17h\n*2* Hoje, 18h–19h\n*3* Amanhã, 9h–10h\n\nSe nenhum servir, me diz o teu horário que a gente se adapta.",
        "nota": "Horários são exemplo da revisão; em produção precisam ser reais/dinâmicos."
      },
      {
        "numero": "14",
        "texto": "Fechado, meu amigo. Obrigado por confiar na M&M.\n\nE pra ti sair daqui já ganhando, olha o que eu separei pra ti:"
      },
      {
        "numero": "15",
        "texto": "🎟️ CUPOM TANQUE CHEIO\n\nCódigo: *TANQUE-M&M-2026-XX*\nValidade: 7 dias\n\nMostra esse código pra vendedora que, ao finalizar a negociação, teu tanque cheio está garantido.",
        "nota": "XX = dois últimos dígitos do número do cliente. Cupom em mensagem separada, em todos os fluxos."
      }
    ]
  },
  {
    "id": "8",
    "titulo": "Fluxo 8 — Cartão valor todo (Fan 160)",
    "caminho": "Abertura 3 (anúncio) → Fan 160 → cartão → valor todo em até 21x",
    "mensagens": [
      {
        "numero": "1",
        "texto": "Boa tarde! Sou da M&M, recebi tua mensagem por aqui.\n\nPra eu conseguir te ajudar da melhor forma e do jeito certo: tu já tens um modelo em mente ou queres que eu te mostre o que temos hoje?\n\n*1* Já tenho um modelo em mente\n*2* Me mostra as opções de hoje\n*3* Quero a que vi no anúncio",
        "nota": "Cliente responde *3* (quero a que vi no anúncio)."
      },
      {
        "numero": "2",
        "texto": "Perfeito, meu amigo. Fica tranquilo que a gente consegue te ajudar na realização desse sonho e na conquista do teu patrimônio.\n\nMe diz qual foi a moto do anúncio que chamou tua atenção. Escolhe um dos modelos que temos disponíveis hoje no estoque que eu já te mando as fotos e todas as informações dele:\n\n*1* Fazer 250\n*2* Titan 160\n*3* Fan 160\n*4* Pop 110\n*5* CB 300F",
        "nota": "Lista real vem do estoque atualizado. Base oficial: lista numerada + foto real do modelo escolhido (carrossel rejeitado no teste de 20/12/2026; foto só com prova de modelo/cor/ano/unidade disponível, nunca foto de internet para cliente)."
      },
      {
        "numero": "3",
        "texto": "[Foto real da Fan 160]\n\nBoa escolha, meu amigo. Essa é a FAN 160 que temos disponível hoje — a mesma linha do anúncio que tu viste.\n\nÉ forte pro dia a dia, econômica e aguenta a rotina de trabalho sem te deixar na mão."
      },
      {
        "numero": "4",
        "texto": "Hoje, quem investe numa Fan 160 assume um compromisso de mais ou menos *R$ 30 por dia*.\n\nIsso é basicamente o que tu já gastas hoje por não ter uma moto — e pior: pagando Uber caro na hora do pico, esperando transporte público lotado, chegando atrasado, gastando com besteira no trabalho e dependendo dos outros pra te locomover, sem liberdade nenhuma pra ir e vir na hora que tu queres."
      },
      {
        "numero": "5",
        "texto": "Por semana, dá em torno de *R$ 206* — o que muita gente gasta numa festa, num combo, e no outro dia não sobra nada.\n\nOu seja: é um valor que dá pra guardar. E usando a própria moto pra trabalhar, ela mesma se paga: em um ou dois dias tu já fazes esse valor. É totalmente factível.\n\nAí a moto deixa de ser gasto e vira ATIVO: ela gera renda pra ti. Tu não dependes mais só do teu emprego — se acontecer algum problema, tens uma ferramenta tua pra fazer dinheiro."
      },
      {
        "numero": "6",
        "texto": "No mês, em torno de *R$ 891*. E esse valor tu já pagas de qualquer forma — com Uber, transporte, besteira, tudo que a gente conversou. A diferença é que agora ele vai pra algo que está construindo o que é teu.\n\nTu paras de ser o cara que atrasa a rodada porque todo mundo tem que esperar teu Uber chegar. Paras de ouvir “aquele ali não tem moto”, paras de chegar de carona, de transporte lotado, de moto velha que te deixa na mão na frente de todo mundo.\n\nIsso acaba aqui. Agora tu chegas na tua moto, no teu horário, com tua ferramenta de trabalho e teu patrimônio sendo construído mês a mês.\n\nE quando tua família precisar — buscar alguém, resolver uma emergência, levar uma compra pra casa — tu não dependes de ninguém. Tu resolves.\n\nO que faz essa parcela subir ou descer é:\n• o valor de ENTRADA que tu vais investir\n• a PROPOSTA que a vendedora vai conseguir pra ti\n• o RELACIONAMENTO que tu vais construir com o banco, caso ainda não tenhas\n• a TAXA DE JUROS que tu pegares",
        "nota": "Média FIPE aprovada por João em 20/12/2026 (FIPE + R$ 5.000, 48x, 2,50% a.m., sem entrada)."
      },
      {
        "numero": "7",
        "texto": "Mas não te preocupa com isso, meu amigo. A gente tem o melhor time pra te atender e entregar a melhor negociação do mercado — é por isso que nosso nome é M&M NEGÓCIOS E VEÍCULOS.\n\nComo tu estás pensando em comprar ela: à vista ou parcelado?\n\n*1* À vista\n*2* Parcelado pelo financiamento\n*3* Parcelado pelo cartão de crédito",
        "nota": "Cliente responde *3* (parcelado pelo cartão de crédito)."
      },
      {
        "numero": "8",
        "texto": "Perfeito, meu amigo. No cartão, tu podes dar tua moto atual como parte e passar só o restante no cartão, em até *21 vezes*, só com a taxa administrativa do cartão — sem depender de banco.\n\nComo tu estás pensando em fazer?\n\n*1* Dar minha moto como parte e passar o restante no cartão\n*2* Passar o valor todo no cartão",
        "nota": "Cliente responde *2* (valor todo no cartão) — caminho novo, desenhado em 20/12/2026. “Ainda decidindo” excluído."
      },
      {
        "numero": "9",
        "texto": "Boa, meu amigo. Valor todo no cartão, em até *21 vezes*, só com a taxa administrativa do cartão — sem depender de banco, sem esperar aprovação de financiamento e sem mexer no teu dinheiro guardado.\n\nTu sais de Fan hoje, constrói teu patrimônio mês a mês e ainda mantém tua reserva intacta pra qualquer emergência da família.",
        "nota": "Condição de até 21 vezes só com taxa administrativa afirmada por João em 20/12/2026. Sistema não promete valor de parcela nem limite do cartão do cliente."
      },
      {
        "numero": "10",
        "texto": "Pra vendedora já deixar tudo pronto pra ti, me diz: em quanto a parcela do cartão precisa ficar pra tu fechares negócio?\n\nPode mandar o valor que cabe no teu bolso, em áudio ou texto, do teu jeito. Com isso em mãos, ela já te apresenta a melhor forma de parcelar dentro das 21 vezes."
      },
      {
        "numero": "11",
        "texto": "O que ela precisa te entregar pra tu dizeres: fechado, é minha?\n\nDentro da realidade que eu te passei — o parcelamento em até 21 vezes no cartão, só com a taxa administrativa, sem depender de banco — o que ela tem que chegar pra vocês fecharem?\n\nPergunto porque ela vai direto buscar isso pra ti, sem tomar teu tempo nem o dela. Pode mandar em áudio ou texto, do teu jeito."
      },
      {
        "numero": "12",
        "texto": "Perfeito. Com tudo isso em mãos, uma pessoa do nosso time entra em contato contigo pra fazer o negócio acontecer.\n\nQual horário fica mais confortável pra ti?\n\n*1* Hoje, 16h–17h\n*2* Hoje, 18h–19h\n*3* Amanhã, 9h–10h\n\nSe nenhum servir, me diz o teu horário que a gente se adapta.",
        "nota": "Horários são exemplo da revisão; em produção precisam ser reais/dinâmicos."
      },
      {
        "numero": "13",
        "texto": "Fechado, meu amigo. Obrigado por confiar na M&M.\n\nE pra ti sair daqui já ganhando, olha o que eu separei pra ti:"
      },
      {
        "numero": "14",
        "texto": "🎟️ CUPOM TANQUE CHEIO\n\nCódigo: *TANQUE-M&M-2026-XX*\nValidade: 7 dias\n\nMostra esse código pra vendedora que, ao finalizar a negociação, teu tanque cheio está garantido.",
        "nota": "XX = dois últimos dígitos do número do cliente. Cupom em mensagem separada, em todos os fluxos."
      }
    ]
  }
]
