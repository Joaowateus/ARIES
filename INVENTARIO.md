# Inventário do ARIES — 16/12/2026

Este é o retrato honesto do que existe. Ele foi montado a partir do código no repositório (branch `claude/pro-labore-tracking-platform-ti17lc`, igual à produção em 16/12/2026) e do que foi feito nesta sessão de trabalho com o Claude.

**Como ler as marcas**

| Marca | Significa |
|---|---|
| ✅ **Certeza** | Conferido no código, no Git, ou feito e verificado nesta sessão. |
| ⚠️ **Suposição** | Inferido por evidência indireta. Precisa de confirmação. |
| ❓ **Não sei** | Não há como saber daqui. Fica registrado como lacuna. |

**Limites deste inventário**

- O clone do Git é raso: o histórico visível começa em 08/11/2026, com 252 commits. O que veio antes só aparece pelo que restou no código.
- Desta sessão, o site e a API publicados **não podem ser abertos** (o ambiente bloqueia esses endereços). Tudo o que está "no ar" foi confirmado pelos status de deploy da Vercel e pelos prints enviados pelo dono, não por acesso direto.
- Nomes de contas aparecem só como nome do serviço. Nenhuma senha, chave, token ou e-mail está aqui.

---

## 1. O que é o sistema e para que serve

✅ **ARIES** é um sistema comercial (CRM + operação de vendas) em português, usado pela equipe comercial de uma loja. O módulo em uso se chama internamente **Pró-Labore**: as rotas ficam em `/pro-labore/...` no site e na API.

✅ O domínio da operação é **venda de motos**:
- a loja de demonstração se chama "Aries Motos (demo)";
- existe uma vitrine de motos, simulação de financiamento e pré-análise de crédito;
- os modelos de interesse são CG 160, Biz e similares.

⚠️ Pelos dados de exemplo e pelos prints, a loja real é do dono (aparece como "João Mateus" na tela).

✅ O dono declarou na sessão a intenção de **comercializar o sistema para outras empresas** no futuro.

**O que o sistema faz** (✅ conferido nas rotas e telas):

| Área | O que faz |
|---|---|
| Início | **Home de produção**: score de 0 a 100 em 6 eixos, fila do dia executável, 15 gráficos. Visão "Eu" para todos; visão "Equipe" para gestor e dono. Item "Minha fila" no menu. |
| Painel | Dashboard do mês, com gráficos e o painel detalhado do dono. |
| CRM | Funil com a jornada de 10 etapas (Lead → Abordado → … → Venda), leads, follow-ups, ligações, agenda, crédito (pré-análise), reativação, pós-venda, atividades, notas. |
| WhatsApp / Assistente Comercial | Cada vendedor conecta o próprio WhatsApp. Um robô faz o primeiro atendimento, cadastra o lead, simula o financiamento e passa a conversa ao vendedor. |
| Disparo | Campanhas de mensagens em massa pelo WhatsApp, com ritmo, retomada, remarketing e biblioteca de mídias. |
| Tráfego | Leitura de campanhas e anúncios da Meta (Facebook/Instagram Ads): custo por lead, públicos. |
| Social Media | Espaço separado (`/pro-labore/sm`, instalável como app no celular) para quem cuida do Instagram: planejamento, produção, calendário, atendimento, desempenho, concorrentes. |
| Inteligência | Recomendações automáticas, "Pergunte ao ARIES" (IA), Copiloto, Daily e diagnósticos. |
| Comercial | Vendas e pagamentos, financeiro, comissões, metas e premissas. |
| Equipe e rotina | Vendedores, permissões por módulo, reuniões e apresentações ao vivo, ocorrências, auditoria. |
| Configurações | Conexões (Meta, WhatsApp), metas, jornada, a liberação das "telas novas" e outras. |

✅ Também existe no repositório uma **base antiga** (telas em `apps/web/app/(app)/` e rotas da API como `/dashboard`, `/oportunidades`, `/contratos`). Abrir o endereço raiz leva ao Pró-Labore. Só quem tem sessão da base antiga ainda cai no `/dashboard` antigo.

---

## 2. Arquitetura, tecnologias e onde cada parte roda

| Parte | Tecnologia | Onde roda | Marca |
|---|---|---|---|
| Site (`apps/web`) | Next.js 16.2, React 19.2, TypeScript, CSS próprio (sem framework de componentes); gráficos em SVG/CSS próprios; jsPDF e html-to-image para PDFs | Vercel, projeto **"aries"**, domínio **ariessalessystems.app** | ✅ |
| API (`apps/api`) | Node.js + Express 5 + TypeScript (ts-node), Prisma 5.22, Zod, JWT, pino, helmet e rate limit | Vercel, projeto **"ariessistemacomercial"**, como uma função serverless (`api/index.ts`, até 30 s); domínio **api.ariessalessystems.app** | ✅ |
| Banco de dados | PostgreSQL. O schema Prisma tem **210 modelos** e **162 migrações** (de `20260703…init_postgresql` a `20261231130000_home_config_reagendamento`) | **Supabase**, plano **Pro**, região São Paulo (`aws-1-sa-east-1`, via pooler) | ✅ |
| Arquivos e mídias | Supabase Storage (bucket privado `aries-arquivos`), com o Vercel Blob como alternativa e o próprio Postgres como último recurso. Servidos pela API, nunca por link direto | Supabase / Vercel | ✅ (ordem de preferência no código) / ⚠️ qual está ativo em produção |
| Rotinas automáticas | 4 cron jobs da Vercel: disparo (a cada minuto), minuto (a cada 5 min), hora, dia (09:00 UTC = 06:00 em Belém) | Vercel (no lugar do cron-job.org desde a PR #342) | ✅ |
| WhatsApp | **Evolution API** (servidor próprio que mantém o WhatsApp dos vendedores conectado) | Servidor separado. Há guia de instalação para Oracle Cloud e Google Cloud em `infra/whatsapp-evolution/` | ✅ que existe e como se instala / ❓ **onde está rodando hoje** (Oracle, Google ou outro) |
| IA | API da Anthropic (Claude). Modelo padrão no código: `claude-haiku-4-5`, trocável pelas variáveis `IA_MODELO`, `SM_IA_MODELO` e `COPILOTO_IA_MODELO`; limites diários por função | Anthropic | ✅ padrão no código / ❓ qual modelo está configurado em produção |
| E-mail | Resend (recuperação de acesso e convites) | Resend | ✅ no código / ❓ se está configurado em produção |
| Meta | Graph API (anúncios, Instagram, webhooks) | Meta for Developers | ✅ |
| Notificações no celular | Web Push (VAPID) do espaço do Social Media | — | ✅ no código |
| Banco antigo | Importador somente leitura do **Neon** para o banco atual (`lib/importacaoNeon.ts`) | Neon | ✅ o importador existe / ❓ se o Neon ainda está ativo |

**Ambiente de teste da Vercel** ✅: com `AMBIENTE=teste`, a API exige `TESTE_DATABASE_URL` e recusa subir apontando para o banco de produção.

**Fluxo de código** ✅:
1. Desenvolvimento na branch `claude/pro-labore-tracking-platform-ti17lc`.
2. Cada fase vira uma PR para `claude/soe-project-setup-sqgryt`, que é a **branch de produção**.
3. A Vercel gera os dois deploys (site e API).
4. O merge só acontece com os dois status de deploy em sucesso.
5. As migrações do banco rodam no deploy da API (`scripts/migrar.js`) e são **só aditivas**.

**Variáveis de ambiente que o código lê** (✅ só os nomes, tirados do código; ❓ quais estão preenchidas em produção):

- **Banco e infraestrutura:** `DATABASE_URL`, `DIRECT_URL`, `NEON_DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BLOB_READ_WRITE_TOKEN`, `BLOB_STORE_ID`, `BANCO_LIMITE_MB`, `BANCO_ALERTA_MB`, `AMBIENTE` e as `TESTE_*`.
- **Acesso e segurança:** `JWT_SECRET`, `PRO_LABORE_JWT_SECRET`, `PRO_LABORE_RECOVERY_SECRET`, `CHAVE_RESTAURACAO`, `PERMITIR_RESTAURACAO`, `PERMITIR_MIGRACAO_JORNADA`, `CORS_ORIGENS_EXTRAS`, `FRONTEND_URL`, `API_PUBLIC_URL`.
- **Rotinas:** `CRON_SECRET`, `SOCIAL_MEDIA_CRON_SECRET`, `TRAFEGO_CRON_SECRET`, `CRON_MINUTO_INTERVALO`, `CRON_FIM_MADRUGADA`, `CRON_ECONOMIA`.
- **Meta e Instagram:** `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `META_GRAPH_VERSION`, `META_GRAPH_BASE`, `FACEBOOK_GRAPH_BASE`, `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_GRAPH_BASE`, `NEXT_PUBLIC_INSTAGRAM_APP_ID`.
- **WhatsApp:** `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `AGENTE_FOTO_URL`.
- **IA:** `ANTHROPIC_API_KEY`, `IA_MODELO`, `SM_IA_MODELO`, `COPILOTO_IA_MODELO`, `PERGUNTE_IA_MODELO`, `SM_IA_LIMITE_DIA`, `COPILOTO_IA_LIMITE_DIA`, `ASSISTENTE_IA_LIMITE_DIA`, `INTEL_IA_LIMITE_DIA`.
- **E-mail e push:** `RESEND_API_KEY`, `RESEND_API_URL`, `EMAIL_FROM`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- **Disparo (teste):** `DISPARO_PROVEDOR_TESTE`, `DISPARO_TESTE_SEM_RITMO`.
- **Home de produção:** `HOME_GLOW_PADRAO`, `HOME_SCORE_SEMPRE_VISIVEL`, `HOME_PERCENTIL`, `HOME_PERCENTIL_MINIMO`.
- **Site:** `NEXT_PUBLIC_API_URL` (fixado em `apps/web/vercel.json`), `NEXT_PUBLIC_API_URL_TESTE`.

---

## 3. Arquivos, projetos e artefatos, com o estado de cada um

### 3.1 Repositório `Joaowateus/ARIES` (GitHub)

| Caminho | O que é | Estado |
|---|---|---|
| `apps/api` | API do sistema: 81 arquivos de rotas, 193 arquivos em `src/lib`, cerca de 59 mil linhas, 19 arquivos de teste | ✅ **Em produção**, ativo |
| `apps/web` | Site: 96 páginas, 58 delas no Pró-Labore; cerca de 74 mil linhas | ✅ **Em produção**, ativo |
| `apps/web/app/pro-labore/(painel)/hoje/producao/` | Home de produção: `HomeProducao.tsx`, `graficos.tsx`, `MetasEquipe.tsx`, `producao.css` e o `README.md` dela | ✅ Em produção (PRs #344–#350) |
| `apps/web/app/(app)/` e as rotas antigas da API | Base antiga do sistema | ⚠️ **Legado**: ainda no código e acessível; não foi alterada nesta sessão e não está claro se alguém ainda a usa |
| `apps/web/app/pro-labore/(painel)/hoje/InicioAries.tsx` | Início antigo | ✅ Fora do Início da equipe comercial desde a PR #348; ainda usado só para o papel Social Media |
| `packages/` (`core`, `cap-01`…`cap-09` e outros) | Monorepo "aries-soe" com cerca de 298 arquivos TypeScript | ✅ **Não é importado por `apps/`** (busca sem resultado); ⚠️ é um esqueleto de uma fase anterior, sem uso atual |
| `docs/` | 235 arquivos Markdown | ✅ 63 são esqueletos ("documento em estruturação"); os úteis são os de `docs/disparo`, `docs/social-media`, `docs/assistente-comercial` e `docs/design-system` |
| `README.md`, `CLAUDE.md`, `SYSTEM.md`, `CHANGELOG.md`, `CONTRIBUTING.md` | Documentos da raiz | ✅ São **esqueletos vazios**: não descrevem o sistema real |
| `infra/whatsapp-evolution/` | Guia e instalador do servidor do WhatsApp (Oracle e Google Cloud) | ✅ Existe; ❓ não sei se foi o usado na instalação atual |
| `apps/api/prisma/` | Schema e 162 migrações | ✅ Ativo; a última é de 15/12/2026 (dentro da sessão) |
| `apps/api/scripts/semear-home-exemplo.ts` | Cria a "Loja Exemplo (home)" com os dados de demonstração | ✅ Só aceita banco **local** e nunca apaga nada |
| `INVENTARIO.md` | Este documento | ✅ Novo |

### 3.2 Testes automatizados da API

Situação na **última execução nesta sessão**, em banco local (✅):

| Suíte | Resultado |
|---|---|
| `test:home` | 28/28 |
| `test:infra` | 7/7 |
| `test:funil` | 5/5 |
| `test:copiloto` | 11/11 |
| `test:agente` | 10/10 |
| `test:central` | 18/18 |
| `test:painel` | 2/2 |
| `test:disparo` | 52/52 |
| `test:assistente` | **38/42**. As 4 falhas são **anteriores** a esta sessão e acontecem também sem as mudanças dela: o texto da pergunta de renda do robô mudou e o teste não foi atualizado. O dono decidiu deixar como está. |
| `test:intel` | 16/16 numa etapa anterior desta sessão; não foi rodada depois das mudanças da home |
| `test:diagnostico` | ❓ Não foi rodada nesta sessão |

### 3.3 Documentos e artefatos fora do repositório

- ✅ **Revisão de infraestrutura e custos** (doc no claude.ai): https://claude.ai/artifact/Y43EnGzcN3REYXFGdWDqwb
- ✅ **Orçamento da operação própria** (doc no claude.ai): https://claude.ai/artifact/H5nkDW74jV1Th22grevvDv
- ✅ **Pacote da Home aprovado em 15/12/2026**, enviado pelo dono: especificação, fórmulas, modelo de dados, componentes, critérios de aceite, protótipo e simulador. Ficou só na área temporária desta sessão, **não** no repositório. ⚠️ O original continua com o dono.
- ✅ **Lembrete agendado** para 22/12/2026, 09:00 (Belém), nesta mesma conversa: redirecionar os domínios antigos e fazer a limpeza (ver seção 5).

### 3.4 Ambiente local desta sessão

✅ O banco local (Postgres) tem as lojas de demonstração "Aries Motos (demo)" e "Loja Exemplo (home)".

⚠️ Esse ambiente é **descartável**: some quando a sessão termina. Nada dele está em produção.

---

## 4. Decisões já tomadas e o motivo

### Infraestrutura e operação

| Decisão | Motivo | Marca |
|---|---|---|
| Vercel **Pro** | O plano gratuito estourou a CPU (4h12 de 4h) e pausou os deploys | ✅ |
| Supabase **Pro** | O egress chegou a 19,8 GB de 5 GB e o banco ficou restrito. A causa: o Disparo baixava a mesma mídia uma vez **por destinatário** | ✅ |
| Cache de mídia do Disparo em memória, com envio em base64 e volta para URL em caso de erro 413 | Corta o egress repetido (PR #339) | ✅ |
| Limite de alerta do banco em 8 GB | Combinar com o plano Pro do Supabase (PR #340) | ✅ |
| Domínio próprio **ariessalessystems.app** e **api.ariessalessystems.app** | Endereço profissional, comprado pela Vercel (PR #341) | ✅ |
| Rotinas pelo **agendador da Vercel**, no lugar do cron-job.org | Já incluso no Pro; uma peça externa a menos (PR #342) | ✅ |
| Fuso dos gráficos do Disparo corrigido | Conversão de fuso dupla mostrava o dia errado à noite (PR #343) | ✅ |
| Migrações **só aditivas**; **nunca apagar dados**; auditoria intacta; não mandar mensagem a cliente real em teste | Regras do dono, vigentes em toda a sessão | ✅ |
| A IA nunca vê R$, CPF nem data de nascimento em claro (P1); permissões checadas no servidor (P7); nada é apagado (P11) | Regras dos documentos PDF do projeto | ✅ |
| Fases pequenas, cada uma numa PR mesclada só com os dois deploys da Vercel verdes | Rastreabilidade e reversão fácil | ✅ |

### Home de produção (15–16/12/2026)

| Decisão | Motivo | Marca |
|---|---|---|
| A home mostra a produção **da pessoa**, não o faturamento da loja | Pacote aprovado pelo dono | ✅ |
| Score = 0,25 Conversão + 0,20 Atividade + 0,20 Follow-up + 0,15 Resposta + 0,10 Organização + 0,10 Constância; faixas 85/70/50; esperado 75 (60 nos primeiros 30 dias) | Fórmulas aprovadas. A aritmética bate com o simulador do pacote em 500 de 500 casos | ✅ |
| Fuso America/Belem; dia útil de segunda a sábado; horário comercial 8h–18h | Pacote | ✅ |
| Cor de destaque **prata neutro** | Escolha do dono em 15/12 | ✅ |
| Score sempre visível; percentil anônimo só com 5 ou mais pessoas | Recomendação do pacote; os dois ficaram parametrizados | ✅ |
| Sem amostra suficiente aparece "sem dados" ou "amostra pequena", **nunca zero**; pessoa sem carteira fica "sem dados" | Regra inegociável do pacote | ✅ |
| O vendedor nunca recebe dado de outra pessoa nem o bloco da equipe, **nem pela API** | Regra inegociável; há testes | ✅ |
| Tela antiga do Início removida; dono e supervisor abrem na visão **Equipe** | Pedido do dono em 15 e 16/12 | ✅ |
| Visão Equipe = a mesma home com as **mesmas fórmulas sobre os dados de todo o time**, não a média das notas | Pedido do dono: "a produção da equipe completa" | ✅ |
| A fila da equipe é **só leitura** | Uma ação do gestor numa pendência de outra pessoa entraria na conta do dono da pendência | ✅ (decisão minha, avisada ao dono) |
| "Converteu", na correlação atraso × conversão, = chegou à negociação | Vendas fechadas são poucas, e o gráfico demoraria a aparecer | ✅ (decisão minha, avisada ao dono) |
| Pesos da conversão 1/2/3; risco com valor neutro quando não há valor; "etapa atualizada" = não marcada para revisar e com até 30 dias na etapa; "interação" = nos últimos 14 dias; meta de 15 ações por dia para gestor | O pacote não definia | ✅ (decisões minhas, registradas no README da home) |
| Remarcação de follow-up com motivo, antes do vencimento, sai da conta; remarcações antigas (sem a data) ficam fora | O pacote manda tirar da conta a remarcação com motivo. Não penalizar o que veio antes de o motivo existir | ✅ |
| Teste do robô de financiamento desatualizado: **deixar como está** | Decisão do dono em 15/12 | ✅ |

---

## 5. Pendências e riscos conhecidos

### Pendências com data ou dono

| Pendência | Quem | Quando | Marca |
|---|---|---|---|
| Redirecionar os domínios antigos `.vercel.app` (site e API) para o domínio novo, sem quebrar os webhooks, e limpar as referências no código | Claude | **22/12/2026** (já agendado) | ✅ |
| Apagar a variável `CORS_ORIGENS_EXTRAS` da API na Vercel | Dono | Depois do redirecionamento | ✅ |
| Remover da Meta as URLs antigas que ficaram junto com as novas | Dono | Depois do redirecionamento | ✅ |
| Desativar no cron-job.org a tarefa "Mantenha-se Vivo" | Dono | Quando puder | ✅ ⚠️ não sei se já foi feito |
| Conferir o limite diário do follow automático | A definir | — | ⚠️ ficou citado como pendente, sem detalhe registrado nesta sessão |

### Lacunas de dados da home

- ✅ **Tendência e mudança na semana da equipe:** começaram a ser gravadas em 16/12. A curva aparece no 2º dia e a comparação semanal depois de 7 dias.
- ✅ **Correlação atraso × conversão:** fica "sem padrão ainda" até ter 8 semanas ou 30 leads acompanhados.
- ✅ **Metas, SLA e ausências por pessoa:** o gestor ajusta na visão Equipe. Enquanto ninguém ajustar, valem os padrões.

### Riscos

- ⚠️ **Servidor único do WhatsApp (Evolution API).** Se ele cair, param o atendimento do robô, o cadastro automático de leads e o Disparo. ❓ Não sei onde ele roda hoje, nem se há monitoramento.
- ⚠️ **Dependência de serviços pagos:** Vercel Pro, Supabase Pro, Anthropic e Meta. Uma fatura em atraso pausa o sistema; já aconteceu com a Vercel nesta sessão.
- ✅ **O site publicado não é verificável daqui.** A validação visual é feita no ambiente local. Uma diferença de dados ou de configuração em produção só aparece pelos prints do dono.
- ✅ **Abas abertas antes de um deploy continuam na versão antiga** (proteção de versão da Vercel) até alguém recarregar a página. Isso já confundiu o dono uma vez.
- ✅ **Código legado e documentação vazia:**
  - a base antiga, `packages/` e 63 documentos esqueleto continuam no repositório;
  - os documentos da raiz (README, CLAUDE.md) não descrevem o sistema real;
  - para alguém novo no projeto, a fonte confiável hoje é o código, este inventário e os README de `docs/disparo`, `docs/social-media` e da home.
- ✅ **Histórico do Git raso** nesta cópia: decisões anteriores a 08/11/2026 não estão documentadas aqui.
- ⚠️ **Plano de venda para outras empresas.** O sistema hoje separa os dados por conta (`usuarioId` em cada registro), mas não foi auditado como multiempresa. Antes de comercializar, isso precisa de revisão de isolamento, de cobrança e de suporte.
- ✅ **Teste desatualizado do robô:** 4 falhas conhecidas e aceitas no `test:assistente`. Elas podem esconder uma falha nova nesse mesmo trecho.
- ✅ **Banco:** o alerta está configurado para 8 GB. ❓ Não sei o tamanho atual em produção.

---

## 6. Acessos e contas envolvidos (só nomes)

| Serviço | Para que | Marca |
|---|---|---|
| **GitHub**, repositório `Joaowateus/ARIES` | Código e PRs (branch de produção `claude/soe-project-setup-sqgryt`) | ✅ |
| **Vercel** (plano Pro), projetos **aries** (site) e **ariessistemacomercial** (API) | Hospedagem, deploys, domínio, rotinas, variáveis de ambiente, Vercel Blob | ✅ |
| **Domínio ariessalessystems.app** | Endereço do site e da API | ✅ comprado pela Vercel |
| **Supabase** (plano Pro) | Banco PostgreSQL e Storage | ✅ / ❓ nome do projeto |
| **Meta for Developers** (app da Meta) e **Meta Business / Gerenciador de Anúncios** | Login com Facebook/Instagram, anúncios, Instagram, webhooks | ✅ / ❓ nome do app |
| **Instagram** da loja | Social Media e atendimento | ✅ |
| **Anthropic** (API do Claude) | IA do robô, do Copiloto, do Pergunte, da Inteligência e do Social Media | ✅ que é usada / ❓ nome da conta |
| **Servidor da Evolution API** (Oracle Cloud ou Google Cloud, pelos guias) | WhatsApp dos vendedores | ⚠️ provedor não confirmado |
| **Resend** | E-mails do sistema | ✅ no código / ❓ se a conta existe |
| **Neon** | Banco antigo; existe um importador somente leitura | ✅ no código / ❓ se a conta continua ativa |
| **cron-job.org** | Antigo agendador; deve ser desativado | ✅ |
| **claude.ai** (Claude Code e docs) | Esta sessão de desenvolvimento e os dois documentos citados na seção 3.3 | ✅ |

Logins do sistema:
- ✅ O dono entra com o próprio login (papel DONO).
- ✅ Vendedores, supervisores e Social Media têm logins próprios, com permissão por módulo.
- ✅ Logins de demonstração (`*.demo@disparo.local`, `*.exemplo@aries.local`) existem **só no banco local** desta sessão.
