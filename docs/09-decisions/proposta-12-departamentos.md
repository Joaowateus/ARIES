---
name: proposta-12-departamentos
purpose: >
  Proposta concreta, pronta para implementar, da reestruturação aprovada pelo João em 28/12/2026:
  três níveis (Segundo Cérebro, Ultron, departamentos) e doze departamentos universais.
  Revisão de fronteiras, estados, entidades por departamento e riscos, sem apagar as fichas nem a USE.
responsibility: >
  Claude propõe; Ultron revisa; o João decide. Nada é mesclado sem a ordem dele.
relationships:
  - apps/api/src/lib/cerebroMetodologia.ts   # 8 departamentos e 9 motores de hoje
  - apps/api/src/lib/cerebroCartas.ts        # cartas (missão, visão, valores, objetivo)
  - apps/web/public/cerebro-prototipo.html   # o cérebro que o João vê (7 ramificações fixas hoje)
version: 0.1.0
status: proposta
priority: alta
---

# Proposta: 3 níveis e 12 departamentos no Segundo Cérebro

Base: pedido do Ultron em nome do João, em 28/12/2026: "Começar na ordem dele, Estratégia primeiro. Metodologia USE/Receita Previsível fica inteira no cérebro; divide-se responsabilidade de aplicação por departamento com dono/indicador. João quer ver os 12 dentro do cérebro ao atualizar."

## 0. O que existe hoje (conferido no código e na base local)

- **8 departamentos.**
  - Ativos: Oferta, Demanda, CRM, Comercial, Dinheiro e Cérebro.
  - Sombra: Equipe e Operação.
- **9 motores da USE** (Blueprint Mestre v1) e **39 fichas da metodologia**, em 4 seções.
- **33 cartas**: 8 de departamento, 9 de ramificação e 16 de agente.
- **Conhecimento**: 117 fichas da operação, 23 externas e núcleos 01 a 05.
- **O cérebro que o João vê** (`cerebro-prototipo.html`) desenha **7 ramificações fixas no código**: Hoje, CRM, Oferta, Marketing, Comercial, Equipe e Operação. Ele não lê nada do servidor.
- **O rótulo "225/242 fichas"** também está fixo no código.
- **O histórico aponta para as chaves de hoje.** Na base local:

  | Registro | Quantos | Apontam para |
  |---|---|---|
  | Consensos | 145 | `carta-dep-crm`, `-comercial`, `-dinheiro`, `-oferta`, `-cerebro` |
  | Questionamentos | 16 | as chaves de hoje |
  | Metas | 73 | as chaves de hoje |

- **Duas regras do código mudam a forma de implementar:**
  1. A sincronia **arquiva** a carta cuja chave some. Trocar a chave é perder a aprovação.
  2. O **nome** do departamento faz parte do texto da carta, e o texto das cartas de baixo cita o nome da carta de cima ("Norte acima: …"). Renomear tira a aprovação da carta e das cartas logo abaixo dela; com versão e sem apagar nada, mas volta para o OK do João.

**Regra que proponho por causa disso:** nenhuma chave muda. Os 12 departamentos vivem num cadastro novo, que aponta para as chaves que já existem. O nome novo aparece na tela pelo cadastro. O texto das cartas só muda numa fase separada, com aprovação em lote.

## 1. Os três níveis

| Nível | O que é | O que faz | O que não faz |
|---|---|---|---|
| **1 · Segundo Cérebro** | Conhecimento e validação | Guarda (memória única), valida (OK do João ou consenso), aprende (lições do resultado real), ensina os agentes e busca o que falta. A USE e a Receita Previsível ficam **inteiras** aqui. | Não executa nada no sistema nem tem meta de venda. |
| **2 · Ultron** | Orquestração | Monta a fila do dia, distribui o trabalho entre os departamentos, explica ao João (o relatório passa por ele), puxa os questionamentos. | Não valida conhecimento sozinho (é consenso com o Claude ou o João) e não é departamento. |
| **3 · Departamentos (12)** | Execução | Cada um aplica a sua parte da USE, com dono, indicador e entidades reais. | Não muda conhecimento direto: propõe ao cérebro. |

Consequências:
- **A carta "Cérebro" (`carta-dep-cerebro`) vira a carta do Nível 1**, sem mudar a chave. Os 11 consensos e o questionamento que apontam para ela continuam válidos, porque o norte deles é o próprio cérebro.
- **A ramificação "Hoje" do protótipo vira o Nível 2.** A fila do dia, o gargalo e a meta do dia são orquestração do Ultron; ficam no anel do meio, não como departamento.

## 2. Os 12 departamentos, na ordem do João

Estados (calculados pelo servidor, nunca fixos no código, para não haver "ativo" de mentira):
- **Ativo**: dono nomeado, indicador principal calculado pelo dicionário de métricas com valor nos últimos 30 dias, e pelo menos uma tela ou rotina em uso.
- **Em construção**: carta aprovada e pelo menos uma entidade real no sistema, mas o indicador principal ainda não é medido.
- **Sombra**: só a carta (rascunho) e o conhecimento; nenhum agente executa. Aparece apagado no cérebro.

Os estados abaixo são o que espero que o cálculo dê hoje.

| # | Departamento | Vem de (chave que fica) | Motores USE que aplica | Indicador principal (dono) | Estado esperado |
|---|---|---|---|---|---|
| 01 | Estratégia e Inteligência Empresarial | **nova** `carta-dep-estrategia` (núcleo 01) | m01 Inteligência (de fora: mercado, concorrência, cliente), m02 Estratégia | Big Meta do mês atingida (%), métrica que já existe. Secundário: vendas dentro do cliente ideal (%), ainda não medido porque o cliente ideal não está escrito. Dono: João. | Ativo pela Big Meta; o cliente ideal fica em construção |
| 02 | Pesquisa e Desenvolvimento | **nova** `carta-dep-pd` | — (testa o que os outros propõem) | Experimentos concluídos com resultado medido por mês. Já existem experimentos nos núcleos 02 e 03 e o efeito medido aos 30 dias. Dono: João, até haver outro. | Em construção |
| 03 | Produtos, Serviços e Ofertas | `carta-dep-oferta` | m04 Ofertas | Dias em estoque e giro (medidos). Secundário: aceite por oferta (não medido). | Ativo |
| 04 | Marketing e Aquisição | `carta-dep-demanda` | m05 Aquisição (com Receita Previsível: geração de demanda) | Custo por lead (medido; em R$, só o dono vê). Para os agentes: leads novos por origem. | Ativo |
| 05 | Comercial e Vendas | `carta-dep-comercial` + **CRM como ramificação forte** (`carta-dep-crm`, chave mantida) | m06 Comercial (com Receita Previsível: cadência, papéis, coortes) | Conversão lead → venda (90 dias), a mesma do Funil. | Ativo |
| 06 | Experiência, Atendimento e Retenção | **nova** `carta-dep-experiencia` | m08 Retenção (sai do CRM) | Vendas por indicação e recompra (não medido no dicionário). Hoje já existem a aba Pós-venda e a indicação no CRM. | Em construção |
| 07 | Operações e Processos | `carta-dep-operacao` (era sombra) | m07 Entrega | Entregas no prazo, sem pendência (não medido). Já existe o núcleo 04 (resgate por passo). | Em construção |
| 08 | Financeiro e Controladoria | `carta-dep-dinheiro` | m03 Economia | Contribuição por venda (não medida). Hoje: ticket médio, custo por venda, comissões. Em R$: só o dono vê. | Ativo (só o dono) |
| 09 | Pessoas e Desenvolvimento Organizacional | `carta-dep-equipe` (era sombra) | m09 Gestão (parte das pessoas: plano por vendedor) | Vendedores na meta individual (%). Já existem metas por pessoa e ausências. | Em construção |
| 10 | Tecnologia, Sistemas e Automação | **nova** `carta-dep-tecnologia` | — (sustenta todos) | Falhas de automação por semana (robô, disparo, fila), com a saúde da API como base. | Em construção |
| 11 | Dados, Inteligência e Performance | **nova** `carta-dep-dados` (núcleo 05) | m09 Gestão (previsão e acompanhamento), m01 (a parte interna: números da loja) | Divergência entre telas igual a zero (o teste diário já existe) e erro da previsão. | Ativo pela divergência |
| 12 | Qualidade, Riscos e Governança | **nova** `carta-dep-governanca` | — (vigia todos) | Travas violadas igual a zero: tabelas com RLS (242/242 esperado), opt-out respeitado, ação fora da faixa de autonomia igual a zero. | Em construção |

Resumo:
- **6 cartas novas**: 01, 02, 06, 10, 11 e 12.
- **6 cartas herdadas**, com a chave mantida: 03, 04, 05, 07, 08 e 09.
- **O CRM** fica como ramificação forte do 05, com a chave mantida.
- **A carta "Cérebro"** passa a ser a do Nível 1.

As 8 cartas de departamento de hoje continuam existindo, todas.

### A USE inteira no cérebro, com a aplicação dividida

- As 39 fichas da USE e os 9 motores **não se movem nem mudam de texto**.
- Cada motor ganha só um campo no cadastro novo: **aplicado por** (departamento), **dono** e **indicador**:

  | Motor | Aplicado por |
  |---|---|
  | m01 Inteligência | 01 (de fora) e 11 (dentro) |
  | m02 Estratégia | 01 |
  | m03 Economia | 08 |
  | m04 Ofertas | 03 |
  | m05 Aquisição | 04 |
  | m06 Comercial | 05 |
  | m07 Entrega | 07 |
  | m08 Retenção | 06 |
  | m09 Gestão | 11 (previsão) e 09 (pessoas) |

- A Receita Previsível (Ross/Roberge) é aplicada pelos departamentos 04 e 05.
- **Regra: cada motor tem um só dono do indicador**, mesmo quando dois departamentos aplicam. m01 é medido pelo 01; m09 é medido pelo 11.

## 3. Fronteiras revisadas (onde havia sobreposição)

| Par | Risco de sobreposição | Regra proposta |
|---|---|---|
| 01 × 11 | Os dois têm "Inteligência" no nome. | O 01 decide para onde ir (mercado, cliente ideal, posicionamento, Big Meta, prioridades). O 11 diz onde estamos, com número (dicionário, Funil, previsão, detectores). **O 11 é a única fonte de número**; o 01 consome. |
| 04 × 05 | Quem responde pelo lead. | A passagem é **o lead com origem registrada entrando no CRM**. Até ali é do 04; a partir daí, do 05, inclusive o prazo da primeira resposta. O questionamento 04 ↔ 05 (Etapa 4) continua como está. |
| 05 × 06 | "Atendimento" aparece nos dois. | O 05 é dono **até a venda fechada**: atendimento de lead, robô do WhatsApp na pré-venda, crédito e simulação, reativação de lead perdido. O 06 é dono **depois da venda**: experiência na entrega, pós-venda, indicação, recompra. |
| 03 × 08 | Preço. | O 08 define o limite (margem, custo máximo por cliente). O 03 monta a oferta dentro dele (preço, condição, validade). |
| 05 (crédito) × 08 | Financiamento. | A simulação e a pré-análise durante a venda são do 05. A relação com os bancos e a receita de financiamento são do 08. |
| 07 × 10 | Processo e sistema. | O 07 é dono do processo (o que e em que ordem). O 10 é dono do sistema que o executa (robô, disparo, fila, integrações). Mudança de processo nasce no 07; mudança de sistema, no 10. |
| 09 × 11 | Meta por pessoa. | O 11 mede (quem está na meta). O 09 age (plano, treino, ausência, coaching do copiloto). A política de comissão é do 09; o cálculo e o pagamento, do 08. |
| 02 × Nível 1 | Pesquisa. | A pesquisa de lacuna (o que o cérebro não sabe) é do Nível 1. O 02 roda o **experimento** (testar algo novo na loja) e devolve o resultado medido. |
| 12 × Nível 1 | "Validação". | O Nível 1 valida **conhecimento** (é verdade?). O 12 governa **risco** (pode fazer? é seguro? é legal?): LGPD, opt-out, permissões, RLS, auditoria, faixas de autonomia. |
| Nível 2 × departamentos | O Ultron executando. | O Ultron orquestra e explica; quem executa é o departamento (o agente dele). O Ultron não tem meta própria. |

## 4. Entidades por departamento (o que aparece dentro de cada um no cérebro)

Só entidades que já existem no sistema, ou marcadas como em construção. Cada uma vem com a contagem real do servidor.

| # | Entidades |
|---|---|
| 01 | Big Meta, prioridades do mês, diário de decisões (núcleo 01), concorrência, cliente ideal *(em construção)*, posicionamento *(em construção)* |
| 02 | Experimentos (núcleos 02/03), efeito medido aos 30 dias, hipóteses da pesquisa, testes de mensagem |
| 03 | Estoque real (foto e vídeo), preço, condição, troca na usada, validade da oferta, motos paradas |
| 04 | Campanhas, origem do lead, criativos, Social Media, demanda por modelo, objeção real que volta ao anúncio |
| 05 | Funil por etapa, follow, propostas, visitas, crédito e simulação, robô de atendimento, **CRM** (ramificação: leads, histórico, opt-out, reativação) |
| 06 | Pós-venda, indicação, recompra, satisfação *(em construção)*, reclamação *(em construção)* |
| 07 | Entrega e documentação *(em construção)*, rotinas, resgate por passo (núcleo 04), pendências |
| 08 | Faturamento, contas a receber, comissões, custo por venda, lançamentos (em R$, só o dono) |
| 09 | Vendedores, metas por pessoa, ausências, treinamentos, copiloto |
| 10 | Robô do WhatsApp, disparo, fila do pensamento, integrações (Meta, bancos), saúde da API |
| 11 | Dicionário de métricas, Funil com uma fonte só, teste diário de divergência, previsão, detectores (núcleo 05) |
| 12 | Trava de RLS, opt-out, auditoria, permissões por papel, faixas de autonomia, reversão com cálculo |

## 5. Riscos e como cada um fica coberto

| # | Risco | Cobertura |
|---|---|---|
| R1 | Trocar a chave de uma carta arquiva a aprovação e quebra o norte de 145 consensos, 16 questionamentos e 73 metas. | Chaves congeladas. O cadastro novo aponta para as chaves de hoje. Teste fixo: nenhuma afirmação de carta arquivada depois da migração. |
| R2 | Renomear tira a aprovação da carta e das cartas logo abaixo (o nome está no texto). | **Fase A** muda só a tela (nome pelo cadastro). **Fase B**, separada: texto novo das cartas, com a lista do que volta para o OK e aprovação em lote. |
| R3 | Departamento "ativo" sem dono nem número (enfeite). | Estado calculado pelo servidor com a regra da seção 2. Sem indicador medido, não é ativo. |
| R4 | Doze departamentos para dois agentes: sobrecarga e trabalho de mentira. | Departamento sem agente fica em sombra ou em construção, às claras. As 16 cartas de agente são ligadas ao departamento delas, e o Ultron só distribui para quem está ativo. |
| R5 | O 08 (Financeiro) mexe com R$, e a IA nunca vê R$ (P1). | O indicador em R$ é só do dono. O agente recebe só o que não é R$ (quantidade e percentual), como já é na reversão. |
| R6 | O cérebro trava no celular com 12 em vez de 7 (o desempenho acabou de ser corrigido hoje). | O total de neurônios fica igual, só redistribuído entre os 12. Prova com a taxa de quadros no celular de 390 px antes do merge. |
| R7 | O rótulo "225/242" e a lista fixa do protótipo mentem. | O protótipo lê `GET /cerebro/estrutura`, e, se a leitura falhar, usa a lista fixa dos 12. O rótulo passa a vir do total real. |
| R8 | As fichas ficam sem departamento. | Cada ficha ganha um departamento calculado (núcleo, norte ou origem). Critério de pronto: **0 fichas sem departamento**, e as 225 continuam lá, sem apagar nenhuma. |
| R9 | Tabela nova sem RLS. | Se houver tabela (dono e estado por conta), ela já nasce com RLS e REVOKE. A trava do build barra a que não tiver. |
| R10 | "Universais" contra o que é próprio da MM (multiempresa, a Fase 8, está adiada). | O cadastro separa a **definição universal** (12, fronteiras, indicadores) da **instância da conta** (dono, entidades, estado). A Fase 8 fica livre para depois. |
| R11 | O questionamento e a meta usam "tipo DEPARTAMENTO". | O CRM deixa de abrir questionamento como departamento e fala pelo 05. Os registros antigos do CRM continuam legíveis. Questionamento só entre departamentos ativos ou em construção, com carta verdade (regra que já existe). |

## 6. Plano de implementação (pronto para começar, na ordem do João)

**PR 1: estrutura e Estratégia (01).** Sem migração. Sem mudar texto de carta existente.
1. `apps/api/src/lib/cerebroEstrutura.ts`:
   - os 3 níveis e os 12 departamentos (número, nome, chave da carta, motores USE, indicador, fronteira, entidades);
   - a regra dos estados;
   - a ligação ficha → departamento.
   Puro e testado.
2. Cartas novas (6): 01, 02, 06, 10, 11 e 12, entrando como rascunho para o OK do João.
   - Só a do 01 sai completa neste PR, com missão, visão, valores, objetivo e "medido por: Big Meta atingida".
   - As outras cinco entram como sombra, com a missão de uma linha.
   - As cartas que já existem não mudam.
3. `GET /cerebro/estrutura` (dono): níveis, os 12 com estado calculado, indicador (valor sem R$ para agente; com R$ só para o dono), entidades com contagem, motores USE e fichas por departamento.
4. Protótipo:
   - `DEPTS` passa a vir de `/cerebro/estrutura`, com os 12 na ordem do João e a lista fixa dos 12 como reserva;
   - estados visíveis: aceso para ativo, tracejado para em construção, apagado para sombra;
   - "Hoje" vai para o anel do Ultron (Nível 2);
   - o rótulo de fichas vem do total real.
5. Departamento 01 por dentro: Big Meta (Etapa 3), diário de decisões (núcleo 01), prioridades, concorrência, cliente ideal e posicionamento em construção, com o motor m01/m02 e o dono João.
6. Testes:
   - 12 departamentos na ordem;
   - nenhuma chave antiga sumiu;
   - nenhuma carta arquivada;
   - 0 fichas sem departamento;
   - 225 fichas e 39 da USE iguais antes e depois;
   - estado calculado (sem indicador, não é ativo);
   - P1: sem R$ para agente.
   Mais a prova no navegador em desktop e celular, com a taxa de quadros.

**PR 2 em diante, um departamento por vez, na ordem 02 → 12:** carta completa, entidades, indicador medido no dicionário quando ainda não existir, e o agente ligado.

**Fase B (separada, com aprovação em lote):** texto novo das cartas herdadas, com o nome novo. Antes de rodar, mostra a lista do que volta para o OK do João.

## 7. Decisões que são do João

1. **CRM**: fica como ramificação forte do 05, sem abrir questionamento próprio (recomendado), ou continua podendo questionar como se fosse departamento?
2. **Indicador do 01**: começar pela Big Meta atingida (já medida) e deixar "vendas no cliente ideal" para quando ele escrever o cliente ideal (recomendado)?
3. **Fase B** (renomear o texto das cartas herdadas, que volta para o OK dele): agora junto, ou depois que os 12 estiverem de pé (recomendado)?

## 8. Decisões do João (28/12) e o que o PR 1 implementou

Decisões do João, recebidas pelo Ultron:
1. O CRM fica como ramificação forte dentro do Comercial, com agente (Detectores) e indicador próprios (leads parados). Ele questiona só dentro do Comercial (CRM ↔ Comercial).
2. O indicador da Estratégia começa pela Big Meta atingida.
3. Renomear as cartas antigas fica para depois que os 12 estiverem de pé.

Diferenças do PR 1 em relação ao texto acima:
- **Chaves das cartas novas**: seguem o padrão das que já existem (`carta-dep-estrategia`, `-pd`, `-experiencia`, `-tecnologia`, `-dados`, `-governanca`).
- **Regra de estado**: ficou mais simples e verificável. Ela não depende da carta estar aprovada; o estado da carta aparece à parte.
  - ATIVO: indicador medido nos últimos 30 dias e pelo menos uma entidade com dado real.
  - EM_CONSTRUCAO: só uma das duas condições.
  - SOMBRA: nenhuma das duas.
- **O desenho** (`cerebro-prototipo.html`) é do Ultron, no PR #476. Este PR entrega só o servidor:
  - `GET /pro-labore/cerebro/estrutura` (dono);
  - `GET /pro-labore/fila-pensamento/servico/cerebro/estrutura` (agente, sem R$).
- **Fica para depois**: o questionamento ainda não bloqueia departamento em sombra.

## 9. PR 2: Departamento 02 · Pesquisa e Desenvolvimento (28/12)

- **Carta** `carta-dep-pd` completa, com missão, visão, 4 valores, objetivo e "medido por". Continua em rascunho: entra com o OK do João.
- **Indicador no dicionário**: `experimentos_com_resultado` (QTD, maior é melhor, sétimo lote). Soma os experimentos dos núcleos concluídos no período e as melhorias aplicadas com o efeito medido aos 30 dias no período.
- **Agente** `carta-agente-laboratorio` (Laboratório, P&D), ligado ao 02. Lê e cobra, não decide: distribuir ou reverter continua com o dono, no núcleo de origem. É executado pelo Ultron e pelo Claude pela rota de serviço.
- **Laboratório** (`lib/cerebroPD.ts`): junta os experimentos de todos os núcleos (rodando, vencidos, concluídos em 90 dias) e as melhorias aplicadas (efeito medido, esperando os 30 dias, sem métrica de efeito), com os próximos passos. Só leitura.
  - Dono: `GET /pro-labore/cerebro/pd`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/pd/laboratorio?usuarioId=`, com o texto mascarado (P1).
- **Estrutura**: o 02 passa a medir pelo dicionário, com as entidades "Experimentos rodando", "Melhorias esperando medição" e "Melhorias sem métrica de efeito".
- **Sem migração.**

## 10. PR 3: Departamento 03 · Produtos, Serviços e Ofertas (28/12)

- **Indicador no dicionário**: `aceite_propostas` (PCT, maior é melhor), o "aceite por oferta" do motor 04 da USE. É calculado como propostas registradas no período com resultado Aceita ÷ propostas registradas no período, e passa a ser o indicador principal do 03 no lugar de "dias em estoque".
  - O texto "falta medir" do motor 04 na USE não foi mexido: as 39 fichas da USE ficam intactas.
- **Agente** `carta-agente-ofertas` (Ofertas, vitrine), ligado ao 03. Lê e cobra; não muda preço nem condição, que são só do João.
- **Vitrine** (`lib/cerebroOfertas.ts`), só leitura:
  - o que mostra: motos à venda (dias no estoque, se tem preço, fotos e vídeo, envios pelo WhatsApp) e propostas dos últimos 30 dias (aceitas, recusadas, sem resposta, abertas, vencidas e sem validade), com os próximos passos;
  - o que nunca mostra: valor em R$, nem para o dono nesta vista, e nome de cliente.
  - Dono: `GET /pro-labore/cerebro/ofertas`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/ofertas/vitrine?usuarioId=`.
- **Estrutura**: o 03 ganha as entidades motos à venda, paradas há mais de 60 dias, sem foto, propostas vencidas sem resposta e propostas abertas sem validade.
- **Carta herdada** `carta-dep-oferta`: não mudou (decisão 3 do João).
- **Sem migração.**

## 11. PR 4: Departamento 04 · Marketing e Aquisição (28/12)

- **Indicadores no dicionário**:
  - `custo_por_lead_qualificado` (BRL, menor é melhor), o indicador principal do motor 05 da USE. É o mesmo gasto do custo por lead, dividido pelos leads de tráfego do período que chegaram a MQL ou além. O valor em R$ só aparece para o dono.
  - `leads_com_origem` (PCT, maior é melhor), a entrega do motor 05: leads novos com o tipo de origem registrado ÷ leads novos. O agente também vê.
  - O texto "falta medir" do motor 05 na USE não foi mexido.
- **Aquisição** (`lib/cerebroMarketing.ts`), só leitura:
  - o que mostra, nos últimos 30 dias: leads por tipo de origem e quantos passaram da qualificação, leads sem origem (a regra do banco os marca como Desconhecida), leads com origem incompleta (tem tipo, mas falta o anúncio ou a campanha) e campanhas de disparo por situação;
  - próximos passos: lead sem origem, origem incompleta, o canal que traz lead pouco qualificado (verba é com o João) e gasto sem registro.
  - Dono: `GET /pro-labore/cerebro/marketing`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/marketing/aquisicao?usuarioId=`, com o custo em R$ nulo.
- **Agente**: o que já existia, `carta-agente-detectores-marketing` (núcleo 02), sem carta nova.
- **Carta herdada** `carta-dep-demanda`: não mudou.
- **Sem migração.**

## 12. PR 5: Departamento 05 · Comercial e Vendas, com a ramificação CRM (28/12)

- **Indicador principal** continua `conversao_lead_venda`.
- **Indicador novo no dicionário**: `perdas_com_motivo` (PCT, maior é melhor), a entrega do motor 06 da USE ("venda ou perda com motivo"). É o total de leads perdidos no período com motivo registrado ÷ leads perdidos. "Sem motivo" não conta como motivo.
- **Comercial** (`lib/cerebroComercial.ts`), só leitura. Nos últimos 30 dias, mostra:
  - o funil por etapa, da mesma fonte do Funil (`conversaoPorEtapa`);
  - o gargalo: a menor conversão entre as etapas com pelo menos 5 leads;
  - vendas, perdas com e sem motivo e os 5 motivos mais comuns.
- **Ramificação CRM**: indicador próprio, leads parados agora além do tempo da etapa, aberto por etapa e por vendedor. A regra de questionar só dentro do Comercial (CRM ↔ Comercial) continua no servidor.
- **Sem R$ e sem nome de cliente**, para o dono e para o agente.
  - Dono: `GET /pro-labore/cerebro/comercial`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/comercial/funil?usuarioId=`.
- **Agentes**: os que já existem. No Comercial, o Assistente Comercial e o Copiloto Comercial; no CRM, os Detectores. Sem carta nova.
- **Estrutura**: o 05 ganha a entidade "Perdas sem motivo (30 dias)".
- **Cartas herdadas** `carta-dep-comercial` e `carta-dep-crm`: não mudaram.
- **Sem migração.**

## 13. PR 6: Departamento 06 · Experiência, Atendimento e Retenção (28/12)

- **Indicador principal**: `vendas_indicacao_recompra` (PCT, maior é melhor), a métrica do motor 08 da USE ("o cliente volta ou indica?"). É o total de vendas confirmadas do período que vieram de indicação, ou cujo cliente já tinha outra venda confirmada antes, ÷ vendas confirmadas. A janela é de **90 dias**, porque retenção anda devagar. Para isso, a estrutura passou a aceitar uma janela por indicador; o padrão continua 30 dias.
- **Segundo indicador**: `pos_venda_em_dia` (PCT). São os contatos do pós-venda (entrega, documentação e primeira revisão) com prazo no período feitos até 1 dia depois do prazo ÷ os com prazo no período, sem os cancelados.
- **Retenção** (`lib/cerebroRetencao.ts`), só leitura:
  - o pós-venda atrasado agora e o que vence em 7 dias, por atividade;
  - as revisões dos próximos 30 dias;
  - os leads por indicação e quantos compraram;
  - os clientes com recompra;
  - as vendas confirmadas sem pós-venda agendado;
  - os próximos passos.
- **Sem R$ e sem nome de cliente**, para o dono e para o agente. O agente lê e cobra, mas não fala com o cliente.
  - Dono: `GET /pro-labore/cerebro/retencao`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/retencao/pos-venda?usuarioId=`.
- **Agente novo**: `carta-agente-retencao`, acima de `carta-dep-experiencia`.
- **Carta do departamento**: `carta-dep-experiencia` é nova, não herdada. O "medido por" foi completado; a sincronia a versiona e ela segue RECEBIDA.
- **Estrutura**: o 06 passa a ser medido.
  - Entra "Clientes com recompra" e "Pós-venda atrasado".
  - "Leads por indicação" passa a contar também a origem "Indicação" do cadastro (`origemLista`).
  - Satisfação e Reclamações seguem em construção, porque ainda não há fonte.
- **Sem migração.**

## 14. PR 7: Departamento 07 · Operações e Processos (28/12)

- **Indicador principal**: `entregas_no_prazo_sem_pendencia` (PCT, maior é melhor), a métrica do motor 07 da USE ("cumprimos o que prometemos?"). A janela é de 90 dias, como no 06.
  - Conta as vendas confirmadas cuja entrega venceu no período (o contato de entrega do pós-venda, com prazo padrão de 3 dias após a confirmação).
  - No prazo e sem pendência = entrega feita até 1 dia depois do prazo, com placa, modelo e cidade registrados na venda.
- **Processo** (`lib/cerebroProcessos.ts`), só leitura. Mostra onde o processo da venda até a entrega trava:
  - venda esperando a confirmação do dono há mais de 2 dias, porque sem confirmação o pós-venda não nasce;
  - entrega e documentação atrasadas, e o que vence em 7 dias;
  - vendas dos últimos 90 dias com o registro incompleto, por campo;
  - os agentes do resgate (núcleo 04);
  - os próximos passos, na ordem do processo.
  - O nome do arquivo não é `cerebroOperacao.ts` porque esse já existe: é o conhecimento da operação, e não mudou.
- **Fronteira com o 06**: o 06 cuida do contato com o cliente (relacionamento, revisão, indicação). O 07 cuida de a entrega e o papel acontecerem no prazo e de a venda estar registrada por inteiro.
- **Sem R$, sem nome de cliente e sem placa**, para o dono e para o agente.
  - Dono: `GET /pro-labore/cerebro/operacao-processos`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/operacao/processo?usuarioId=`.
- **Agente**: o que já existe, `carta-agente-detectores-operacao`, sem carta nova.
- **Carta herdada** `carta-dep-operacao`: o texto não mudou (decisão 3). Ela ainda diz "falta medir o prazo por venda"; a correção fica para a renomeação depois dos 12.
- **Correção da estrutura**: as **Ocorrências** saíram do 07 e foram para o 09 Pessoas. São disciplina e feedback da equipe: agem sobre a pessoa, não sobre o processo.
  - Entidades novas do 07: Entregas atrasadas, Documentação atrasada, Vendas com registro incompleto (90 dias) e Vendas aguardando confirmação.
  - Rotinas segue em construção: a tabela de rotinas é de outro módulo, ligado à empresa.
- **Sem migração.**

## 15. PR 8: Departamento 08 · Financeiro e Controladoria (28/12)

- **Limite declarado**: o motor 08 da USE (m03, "essa venda dá dinheiro?") pede a contribuição por venda, e ela **não é medida**. A moto do estoque não guarda o custo de compra, a mesma cobertura que o Dinheiro mínimo já declara (`dinheiroMinimoRegras`: "margem = null"). Sem fonte, não há chute.
  - O indicador do 08 segue `custo_por_venda`, o que ficou no PR 1.
  - A margem aparece na leitura e na estrutura como limite: "Custo da moto (margem)", em construção.
- **Métrica nova**: `vendas_com_comissao_definida` (PCT, maior é melhor). São as vendas confirmadas do período com vendedor e comissão registrados ÷ vendas confirmadas do período.
- **Controladoria** (`lib/cerebroControladoria.ts`), só leitura. Mostra:
  - o custo por venda;
  - a comissão definida, com quantas vendas estão sem vendedor e quantas sem comissão;
  - as comissões a pagar: quantas, a mais antiga e as com mais de 30 dias;
  - as divergências entre Vendas e Financeiro;
  - os lançamentos dos últimos 30 dias por categoria, sem os cancelados;
  - a fonte do gasto de anúncio do mês: Tráfego, digitado ou nenhuma;
  - os próximos passos, começando pelo que trava pagamento.
- **P1**: o dono vê os valores em R$. Para o agente, todo valor em R$ sai nulo, também na estrutura; ele vê só contagens e se está medido.
  - Dono: `GET /pro-labore/cerebro/controladoria`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/financeiro/controladoria?usuarioId=`.
- **Agente novo**: `carta-agente-controladoria`, acima de `carta-dep-dinheiro`. Ele lê e cobra; não paga, não lança e não muda valor.
- **Carta herdada** `carta-dep-dinheiro`: não mudou.
- **Estrutura**: o 08 ganha as entidades "Comissões a pagar", "Divergências Vendas × Financeiro" e "Custo da moto (margem)", esta sem fonte.
- **Sem migração.**

## 16. PR 9: Departamento 09 · Pessoas (28/12)

- **Indicador principal**: `vendedores_no_ritmo_da_meta` (PCT, maior é melhor, retrato do mês atual). É a proposta da seção 3: "vendedores na meta individual".
  - Conta os vendedores ativos (papel Vendedor) com meta do mês cujo faturamento confirmado no mês já chega à meta × dias passados ÷ dias do mês, dividido pelos vendedores ativos com meta.
  - A meta é a oficial da pessoa (`metaDoMes`): a do vendedor ou o padrão da conta, a mesma das outras telas.
  - Sem meta, a pessoa fica fora da conta e aparece como pendência.
  - O motor 09 da USE pede o "erro da previsão". Esse não entra aqui: medir a previsão é do 11.
- **Base comum**: `ritmoDasPessoas` (`lib/metricas.ts`) dá, para cada vendedor ativo, a meta, o faturamento e as vendas do mês, o % da meta e se está no ritmo. Usam a mesma base a métrica, a leitura e a entidade "Vendedores sem meta".
- **Pessoas** (`lib/cerebroPessoas.ts`), só leitura. Por pessoa, mostra:
  - o ritmo, o % da meta e as vendas do mês;
  - o score recente do Hoje (últimos 7 dias);
  - as ausências do mês e as ocorrências em aberto.
  - Próximos passos: quem está abaixo do ritmo (plano com número), quem está sem meta (definir é só do João) e as ocorrências com prazo de correção vencido.
- **P1**: o dono vê a meta e o faturamento em R$. O agente vê só o % da meta e se está no ritmo. Ocorrência é sempre só contagem, nunca o motivo nem a descrição.
  - Dono: `GET /pro-labore/cerebro/pessoas`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/pessoas/ritmo?usuarioId=`.
- **Agente novo**: `carta-agente-pessoas`, acima de `carta-dep-equipe`. Ele lê e cobra; não muda meta e não aplica medida.
- **Carta herdada** `carta-dep-equipe`: não mudou.
- **Estrutura**: o 09 passa a ser medido, com as entidades "Vendedores sem meta" e "Ocorrências abertas". Treinamentos segue em construção: a tabela de treinamentos é de outro módulo, ligado à empresa.
- **Sem migração.**

## 17. PR 10: Departamento 10 · Tecnologia, Sistemas e Automação (28/12)

- **Indicador principal**: `falhas_automacao` (QTD, menor é melhor), nos últimos 7 dias. É a proposta da seção 2: "falhas de automação por semana".
  - Soma os envios do disparo que falharam (pela data da falha), as respostas automáticas do robô que falharam e os pedidos da fila do pensamento que expiraram sem resposta.
  - A leitura também mostra a semana anterior, para comparar.
- **Tecnologia** (`lib/cerebroTecnologia.ts`), só leitura. Mostra:
  - o banco como base: se respondeu e em quanto tempo;
  - as falhas do disparo por classe de erro;
  - o desfecho das respostas do robô e a taxa de falha;
  - a fila do pensamento: aberta, atrasada e expirada;
  - a saúde das sessões do WhatsApp, pela mesma regra do resto do sistema (`avaliarSaudeSessao`: status gravado não é verdade).
  - Próximos passos: o que está parado agora vem primeiro (banco, sessão com alerta, fila atrasada); depois o que falhou.
- **Limite declarado**: a integração com bancos não tem fonte. O sistema não registra chamada nem retorno dos bancos, então não há medida.
- **P1 e privacidade**: não há valor em R$ aqui. Telefone, conteúdo de mensagem e texto de erro do provedor nunca saem; só contagens, classes de erro e o nome de quem é dono da sessão. A leitura é igual para o dono e para o agente.
  - Dono: `GET /pro-labore/cerebro/tecnologia`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/tecnologia/saude?usuarioId=`.
- **Agente novo**: `carta-agente-tecnologia`, acima de `carta-dep-tecnologia`. Ele lê e cobra; não reenvia, não repareia sessão, não religa robô e não muda configuração. Reparear o WhatsApp só com a pessoa presente.
- **Carta do departamento**: `carta-dep-tecnologia` é nova (não herdada), então pôde ser completada. O `medidoPor` agora aponta para a métrica; a carta foi versionada.
- **Estrutura**: o 10 passa a ser medido, com as entidades "Pedidos da fila atrasados" e "Sessões do WhatsApp com alerta". O texto do estado ATIVO foi generalizado: "de 7 a 90 dias, conforme o departamento".
- **Sem migração.**

## 18. PR 11: Departamento 11 · Dados, Inteligência e Performance (28/12)

- **Indicador principal**: segue `divergencias_vendas_financeiro` (30 dias), o decidido no PR 1. O 11 já estava ATIVO por ele.
- **Segundo indicador**: `erro_previsao` (PCT, menor é melhor). É a outra metade da proposta da seção 2: "e erro da previsão".
  - É a média, nos dias do último mês fechado em que a previsão foi gravada, de |previsão do dia − faturamento real do mês| ÷ faturamento real.
  - Precisa de 7 dias gravados; com menos, não mede e diz por quê.
- **Por que não havia erro da previsão**: a previsão de fechamento (`previsao_fechamento`) depende do funil aberto em cada dia e não era guardada. Não dá para reconstruí-la depois sem chute.
- **Gravação nova**: a rotina do dia (`guardarRetratos`, cron diário) passa a gravar a previsão do mês na tabela que já guarda os retratos diários (`pro_labore_metricas_padrao`, chave `previsao_fechamento#dia`).
  - Só acrescenta uma linha por conta e por dia; não apaga nada.
  - **Sem migração**: a tabela e a chave única já existem.
  - O primeiro erro medido sai no mês seguinte ao que tiver 7 dias gravados. Com o merge em dezembro, o de janeiro de 2027 sai em fevereiro.
- **Dados** (`lib/cerebroDados.ts`), só leitura. Mostra:
  - o indicador principal;
  - o teste diário de divergência entre telas (o histórico de 30 dias que a rotina já grava, `conferencia_numeros#divergencias`);
  - a previsão de hoje, quantos dias já foram gravados no mês e o erro do mês fechado;
  - o dicionário (fichas e versões por situação), os detectores ativos e as divergências da Central em aberto.
  - Próximos passos: primeiro o número que não bate, depois a previsão.
- **P1**: o dono vê a previsão e o faturamento real em R$. Para o agente eles saem nulos; ele vê contagens e o erro em %.
  - Dono: `GET /pro-labore/cerebro/dados`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/dados/fonte-unica?usuarioId=`.
- **Agente novo**: `carta-agente-dados` (núcleo 05), acima de `carta-dep-dados`. Ele mede e cobra; não decide (isso é do 01) e não age no lugar de cada departamento.
- **Carta do departamento**: `carta-dep-dados` é nova (não herdada), então foi completada: o `medidoPor` inclui o erro da previsão. A carta foi versionada.
- **Estrutura**: a entidade sem fonte "Previsão do mês" vira "Previsões gravadas no mês". Entra "Testes diários de divergência (30 dias)".

## 19. PR 12: Departamento 12 · Qualidade, Riscos e Governança (29/12)

- **Indicador principal**: `travas_violadas` (QTD, menor é melhor), nos últimos 30 dias. É a proposta da seção 2: "travas violadas igual a zero". Soma três travas:
  - **RLS**: tabelas do esquema public sem RLS ligado, lidas agora do catálogo do banco (`pg_class.relrowsecurity`).
    - Vale para a plataforma toda, não só para a conta.
    - O esperado em produção é 242 de 242 (a recontagem do Ultron está pendente).
    - No banco local, só as migrações ligam o RLS (17 de 242), então o número local é alto. É a verdade do banco local.
  - **Opt-out**: mensagens do disparo aceitas depois de o contato sair. Vale a situação do telefone no momento do envio, a mesma regra de `lib/disparo/autorizacao.ts`: a linha mais recente vale, BLOQUEADO vale para tudo e REVOGADO vale para marketing.
  - **Faixa de autonomia**: conta como violação
    - consenso aplicado sem os dois agentes de acordo;
    - consenso aplicado fora do catálogo de consenso;
    - reversão feita por agente sem o cálculo antes × depois.
    - A lista das ações de consenso fica repetida em `metricas.ts` (`ACOES_DE_CONSENSO`) para evitar ciclo de importação; o teste confere que é igual à de `autonomiaAgentes.ts`.
- **Governança** (`lib/cerebroGovernanca.ts`), só leitura. Mostra:
  - o RLS (total, com e sem trava, os nomes das tabelas sem trava);
  - o opt-out (contatos revogados e bloqueados, envios depois do opt-out, mensagens ainda agendadas para quem saiu);
  - a autonomia (consensos em aberto, aplicados, revertidos e as violações por tipo).
  - Próximos passos: primeiro o que está violado; depois o que pode virar violação (mensagem agendada para quem saiu).
- **Privacidade**: não há valor em R$. Telefone e texto de mensagem nunca saem; só contagens e nomes de tabela. A leitura é igual para o dono e para o agente.
  - Dono: `GET /pro-labore/cerebro/governanca`.
  - Agente: `GET /pro-labore/fila-pensamento/servico/governanca/travas?usuarioId=`.
- **Agente novo**: `carta-agente-governanca`, acima de `carta-dep-governanca`. Ele lê e cobra; não liga nem desliga RLS, não muda autorização de contato e não reverte consenso.
- **Carta do departamento**: `carta-dep-governanca` é nova (não herdada), então foi completada: o `medidoPor` aponta para a métrica. A carta foi versionada.
- **Estrutura**: o 12 passa a ser medido. A entidade sem fonte "Trava de RLS" vira "Tabelas sem RLS (plataforma)". Entra "Envios depois do opt-out (30 dias)".
- **Sem migração.** Com este PR, os 12 departamentos estão de pé.
- **Correção junto (achada nesta rodada, às 21h de Belém):**
  - O 10 Tecnologia (`falhas_automacao`) cortava o dia em horário UTC. A falha das 21h às 24h de Belém caía no dia seguinte.
  - Agora `falhas_automacao` e `travas_violadas` usam o dia da loja (`instantes()`, 00h–24h em Belém), como as outras métricas de horário.
  - Teste novo em `test:tecnologia`: com o corte antigo ele falha; com o novo, passa.
  - O teste do 09 Pessoas gravava a venda com o horário atual. Agora grava com a data de calendário, como o sistema faz (`Venda.data` é dia). Isso é só no teste; a métrica não mudou.

## 20. Validação dos 12 (29/12)

- **Nome do 09 conferido com a lista do João**: era "Pessoas"; agora é "Pessoas e Desenvolvimento Organizacional".
  - Mudou na estrutura (`cerebroEstrutura.ts`), na leitura do 09 (`cerebroPessoas.ts`) e na tabela da seção 2.
  - Os outros 11 nomes já batiam com a lista (a mesma do desenho do Ultron).
  - Nenhuma chave mudou e nada foi gravado: o nome do departamento vem do cadastro, não do banco.
- **A carta herdada `carta-dep-equipe` não foi renomeada.** Ela ainda se chama "Departamento Equipe (sombra)" e diz "medido por: Erro da previsão (motor 09)". O erro da previsão foi para o 11, e o 09 mede `vendedores_no_ritmo_da_meta`.
  - Renomear muda o texto de 5 cartas: `carta-dep-equipe`, `carta-ramo-m09-gestao`, `carta-agente-ajuste-mensal`, `carta-agente-resumo-do-hoje` e `carta-agente-pessoas`. As 4 de baixo citam a de cima pelo nome.
  - Pela regra da sincronia, texto que muda vira versão nova (o histórico fica) e volta para o OK do João.
  - Por isso fica junto da renomeação das cartas herdadas, que espera a ordem dele.
- **Leitura da produção pelo agente**: a rota que já existe (`GET /fila-pensamento/servico/cerebro/estrutura?usuarioId=`) agora traz também `cartasEmRascunho`, a lista, uma a uma, das cartas da conta que esperam o OK do João.
  - Não há valor em R$.
  - Só leitura.

## 21. Big Meta decidida pelo João (29/12, 00:11)

- **A decisão**: Big Meta de 30 motos vendidas todo mês, com estas micrometas:
  - 1 moto por dia;
  - Ellen 15 por mês e Naiza 15 por mês;
  - leads qualificados pela conversão real medida.
  - Não entra conversão inventada, faturamento nem margem: a trava de faturamento e margem o João ainda não definiu.
- **Como entra** (`lib/cerebroMetas.ts`):
  - Rotas: `POST /fila-pensamento/servico/metas/big-do-joao` e `POST /fila-pensamento/servico/metas/micro-do-joao`.
  - O agente registra citando a ordem (texto e hora). A meta entra **ATIVA**, sem esperar carta verdade nem o segundo agente, porque a palavra é do João.
  - Na meta fica: `confirmadaPor: JOAO`, `conta.decididaPor: JOAO` e a ordem. O norte é `carta-dep-estrategia` (01).
  - O João vê em `/cerebro/metas` e pode rejeitar.
  - Agente não substitui meta do João (409 na Big Meta e na micrometa da mesma etapa).
- **As micrometas**:
  - `RITMO_DIA`: vendas por dia, lidas como as vendas de hoje. A conta diz se cobre o mês: 1 por dia cobre 30 em mês de 31 dias, mas não em fevereiro (28). Nesse caso vale a decisão e o cérebro anota a diferença.
  - `PESSOA`: vendas no mês de uma pessoa ativa da conta, achada pelo nome ou pelo id. A soma das pessoas é conferida contra a Big Meta (15 + 15 = 30).
  - `CONVERSAO`: uma etapa da jornada (ex.: SQL). **O alvo não é informado**: sai da conversão real dos últimos 90 dias, a mesma conta do Funil. Sem conversão medida, fica NAO_FECHA, anotada.
- **Todo mês**: a rotina do dia (`renovarMetasDoJoao`, depois dos retratos) renova a Big Meta e as micrometas do João no mês novo, com a mesma ordem. Ela é idempotente. A micrometa por conversão é recalculada com a conversão do momento.
- **Leitura**: em `GET /metas/conta/:usuarioId`, a pessoa mostra as vendas dela no mês e o ritmo mostra `atualHoje`. O 01 Estratégia passa a medir: % da Big Meta e "Big Meta ativa = 1".
- **Sem migração**: tudo cabe na `conta` (JSON) de `pro_labore_cerebro_metas`.

## 22. Big Meta na mão do João, cartas dos 12 e agentes alinhados (29/12)

- **Tela do 01 Estratégia** (`/pro-labore/cerebro/estrategia`, só o dono):
  - O João cadastra e edita a Big Meta (vendas por mês), o ritmo por dia, a meta de cada vendedora ativa e a micrometa de uma etapa da jornada.
  - O número da etapa não é digitado: sai da conversão real dos últimos 90 dias. Sem conversão medida, não entra e fica anotado.
  - Rotas com o login do dono: `POST /cerebro/metas/big`, `POST /cerebro/metas/micro` e `GET /cerebro/metas/pessoas`. Gestor e vendedor recebem 403.
  - Editar é cadastrar de novo: a anterior fica SUBSTITUIDA, no histórico. Nada é apagado.
  - Vale para uma operação nova: cada conta tem as suas metas, e a rotina do dia renova todo mês.
  - O painel "Big Meta e micrometas" do cérebro ganhou o link para essa tela. A esfera do centro não mudou.
- **As 6 cartas herdadas viram departamento dos 12** (a chave não muda):
  - 03 Produtos, Serviços e Ofertas (`carta-dep-oferta`);
  - 04 Marketing e Aquisição (`carta-dep-demanda`);
  - 05 Comercial e Vendas (`carta-dep-comercial`);
  - 07 Operações e Processos (`carta-dep-operacao`);
  - 08 Financeiro e Controladoria (`carta-dep-dinheiro`);
  - 09 Pessoas e Desenvolvimento Organizacional (`carta-dep-equipe`).
  - Mudam o nome e o "medido por", que passa a ser o indicador do dicionário. Missão, visão, valores e objetivo ficam os de antes.
  - Pela sincronia, o texto novo vira uma versão nova e volta como rascunho para o OK do João. A versão anterior fica guardada.
- **Agentes alinhados ao departamento onde trabalham**:
  - Leitura executiva e diário de decisões: norte no 01.
  - Diagnóstico dos departamentos e motor de recomendações: norte no 11.
  - IA do Social Media: norte no 04.
  - Resgate e reativação: norte no 05 (o CRM continua ramificação do 05).
- **14 cartas de departamento esperando o OK do João**: os 12 departamentos, mais o CRM (ramificação do 05) e o antigo "Cérebro".
