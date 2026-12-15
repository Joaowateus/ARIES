// Decisões em aberto do pacote, parametrizadas (não travam a entrega). Mudam por variável de ambiente da API.
//  - HOME_GLOW_PADRAO: prata | ambar | vermelho | ciano (decidido: prata neutro, 15/12/2026)
//  - HOME_SCORE_SEMPRE_VISIVEL: "nao" esconde o número atrás de um toque (recomendação do pacote: visível)
//  - HOME_PERCENTIL: "nao" desliga o percentil anônimo; HOME_PERCENTIL_MINIMO: mínimo de pessoas (pacote: 5)
const GLOWS = ['prata', 'ambar', 'vermelho', 'ciano'] as const
export type GlowHome = (typeof GLOWS)[number]

export function parametrosHome(env: NodeJS.ProcessEnv = process.env) {
  const glow = (GLOWS as readonly string[]).includes(env.HOME_GLOW_PADRAO ?? '') ? env.HOME_GLOW_PADRAO as GlowHome : 'prata'
  const minimo = Math.max(5, Math.floor(Number(env.HOME_PERCENTIL_MINIMO) || 5))
  return {
    glow_padrao: glow,
    score_sempre_visivel: env.HOME_SCORE_SEMPRE_VISIVEL !== 'nao',
    percentil_ativo: env.HOME_PERCENTIL !== 'nao',
    percentil_minimo_usuarios: minimo,
  }
}
