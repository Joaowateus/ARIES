# Home de produção (aba Início)

A home de produção mostra o trabalho de **cada pessoa**: o próprio score, a fila do dia, os leads e os indicadores. Não é um painel da loja e não mostra faturamento.

- **Vendedor:** vê só a própria produção.
- **Gestor:** alterna entre **Eu** e **Equipe**.
- **Dono:** abre direto na visão Equipe.

Fonte de verdade: o pacote aprovado em 15/12/2026 (especificação, fórmulas, modelo de dados, componentes e critérios de aceite).

## Como rodar

```bash
# banco local (Postgres) e variáveis do apps/api/.env
cd apps/api
npx prisma migrate deploy
npm run seed:home-exemplo   # cria a "Loja Exemplo (home)"; só aceita banco local e nunca apaga nada
npm run dev                 # API em :3001
cd ../web && npm run dev    # site em :3000 → /pro-labore/hoje
```

O comando `seed:home-exemplo` mostra os logins de exemplo. A senha de todos é `demo1234`.

| Login | O que mostra |
|---|---|
| `paula.exemplo@aries.local` | Vendedora do cenário de referência: score 61 (atenção), esperado 75, follow-up como pior eixo (42%), 18 de 24 itens da fila atrasados, gargalo em Lead→Abordado (35% contra meta de 70%) |
| `gestor.exemplo@aries.local` | Gestor: alterna Eu \| Equipe e abre a home de cada pessoa |
| `dono.exemplo@aries.local` | Dono: abre na visão Equipe (6 pessoas, percentil e metas) |

Todos os números da tela são **calculados** a partir de registros brutos: leads, follows, ligações, mensagens, conversas e retratos diários. Nenhum valor é gravado pronto. O teste `apps/api/tests/homeCenario.test.ts` prova o cenário.

## Testes

```bash
cd apps/api && npm run test:home   # 28 testes: fórmulas, rotas e cenário de exemplo
```

Os testes cobrem:
- **Score:** a média ponderada e a paridade 500/500 com o `simulador-score.html`.
- **Resposta:** a nota com interpolação e o relógio do SLA, que pausa à noite, no domingo e fora das 8h–18h.
- **Follow-up:** a remarcação com motivo.
- **Conversão:** o descarte com motivo.
- **Amostra mínima:** o peso redistribuído e "sem dados" no lugar de zero.
- **Acesso por papel:** escopo e regras de acesso, tanto pela função pura quanto pela API.
- **Rotinas e fila:** o percentil (só com 5 ou mais pessoas), a correlação, a carga, o retrato diário, o concluir com delta, as metas e as ausências.

## Arquitetura

| Camada | Arquivo | O que faz |
|---|---|---|
| Cálculo (puro) | `apps/api/src/lib/homeProducao/formulas.ts` | Score, os 6 eixos, horário comercial, carga, risco, projeção, Spearman, percentil, descarte, escopo por papel |
| Leitura | `apps/api/src/lib/homeProducao/dados.ts` | Uma leitura da loja e o cálculo de cada pessoa em memória |
| Histórico | `apps/api/src/lib/homeProducao/historico.ts` | Retrato diário (rotina das 06:00), tendência e mudança na semana |
| Parâmetros | `apps/api/src/lib/homeProducao/parametros.ts` | Decisões em aberto, configuráveis por variável de ambiente |
| Exemplo | `apps/api/src/lib/homeProducao/exemplo.ts` + `scripts/semear-home-exemplo.ts` | Dados de exemplo do cenário |
| API | `apps/api/src/routes/proLaboreHomeProducao.ts` | `GET /pro-labore/home?visao=eu\|equipe&usuario_id=`, `POST /pro-labore/home/fila/concluir`, `GET/PUT /pro-labore/home/config` |
| Ações | `lib/followEncerrar.ts`, `registrarLigacao` em `lib/ligacoes.ts` | Mesmo código e mesma auditoria da tela de follow e de ligações |
| Tela | `HomeProducao.tsx`, `graficos.tsx`, `MetasEquipe.tsx`, `producao.css` | Grade bento de 12 colunas, os 15 gráficos em SVG/CSS próprios, fila executável, metas |

### Componentes

- **Estrutura:** `HomeProducao`, `Barra` (Eu \| Equipe, período, comparativo), `Esqueleto`.
- **Visões:** `VisaoEu`, `VisaoEquipe`.
- **Fila:** `FilaDeHoje`, com filtros: tudo, aguardando, atrasados, hoje, amanhã e 7 dias.
- **Linha da fila:** `LinhaFila`, com WhatsApp, Ligar e Concluir.
- **Metas:** `MetasEquipe`.

Os gráficos ficam em `graficos.tsx`, um para cada item aprovado:

| # | Gráfico | Componente |
|---|---|---|
| 1 | Score | `DialScore` |
| 2 | Equilíbrio | `Radar` (operável pelo teclado) |
| 3 | Atividade por tipo | `AtividadeBarras` |
| 4 | Resposta | `BulletSla` |
| 5, 10 | Follow-up e leads em risco | `Linha` |
| 6 | Conversão | `Funil` |
| 7 | Organização | `BarraPontos` |
| 8, 12, 14 | Constância, atraso e correlação | `Colunas` |
| 9 | Carga | `Waffle` |
| 11 | Tendência | `Tendencia` |
| 13 | Mudança na semana | `Divergente` |
| 15 | Score da equipe | `Lollipop` |

### Layout

Grade de 12 colunas com gap de 16 px:

- **Herói:** score 3 · equilíbrio 4 · insights 5.
- **Ação:** fila 8 · carga 4.
- **Indicadores:**
  - atividade 5 · resposta 3 · follow-up 4;
  - funil 4 (altura dupla) · tendência 8;
  - organização 4 · constância 4;
  - risco 5 · atraso 3 · correlação 4;
  - mudança 4 · equipe 8 (só para gestor) ou próximos 7 dias.

Comportamento por tamanho de tela:

- **1366×768 e 1280×720:** score, radar, insights, fila e carga cabem na primeira tela.
- **≥1440:** mais respiro.
- **1024–1279:** herói em 2 colunas.
- **<1024:** blocos empilhados na ordem score → fila → radar → insights → carga → resto.

Não há rolagem lateral em nenhuma largura. A barra lateral, a busca e a navegação do celular são as do sistema.

## Campos e migrações adicionados

São só acréscimos; nada foi apagado.

- `20261231120000_home_score_dia`: tabela `pro_labore_home_score_dia`, com o retrato diário do score e dos 6 eixos por pessoa.
- `20261231130000_home_config_reagendamento`:
  - `pro_labore_lead_follows.reagendadoEm` e `motivoReagendamento`: quando o follow foi trocado e por quê;
  - tabela `pro_labore_home_config_pessoa`: meta de ações por dia, SLA de resposta, score esperado e ausências justificadas.

Os demais campos do modelo do pacote já existiam: etapa e data de entrada na etapa, próxima ação (follow e ligação pendentes), valor, modelo, motivo e destino da perda, resultado, origem da mensagem e primeira resposta humana.

## Decisões em aberto (parametrizadas)

| Decisão | Padrão | Como mudar |
|---|---|---|
| Cor do glow | prata neutro (escolhida em 15/12/2026) | `HOME_GLOW_PADRAO=prata\|ambar\|vermelho\|ciano` na API. O seletor discreto no rodapé serve para testes e guarda a escolha no navegador de cada pessoa. |
| Score sempre visível | sim (recomendação do pacote) | `HOME_SCORE_SEMPRE_VISIVEL=nao`: o número fica atrás de "Mostrar meu score". |
| Percentil anônimo | ligado, mínimo de 5 pessoas | `HOME_PERCENTIL=nao` desliga; `HOME_PERCENTIL_MINIMO` só aceita valores de 5 para cima. |

## Escolhas de implementação (onde o pacote não definia)

- **Conversão:** pesos das etapas 1/2/3. Na correlação, "converteu" quer dizer chegar à negociação.
- **Risco:** sem valor de negociação, o valor entra como neutro (0,5).
- **Organização:**
  - "etapa atualizada" = não está marcada para revisar e está há até 30 dias na etapa;
  - "interação recente" = algo registrado nos últimos 14 dias.
- **Meta:** 15 ações por dia para supervisor e dono; o fuso é America/Belem (UTC−3 fixo).
- **Atrasado:** o que venceu antes de hoje. Item de hoje cujo horário já passou aparece como "hoje · passou das HH:MM".
- **Correlação:** Spearman lead a lead nas últimas 12 semanas, usando o maior atraso das ações vencidas de cada lead.
- **Remarcações antigas:** as feitas antes de existir o motivo continuam fora da conta do follow-up.
