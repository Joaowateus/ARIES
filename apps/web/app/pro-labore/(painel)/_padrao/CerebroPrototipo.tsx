'use client'

// Segundo Cérebro do protótipo aprovado pelo João (27/12/2026): fusão da base
// dive-in intocável com a versão otimizada — esfera no centro, mergulho nos
// departamentos, painel da entidade minimizável, departamentos conversando.
// Só o dono vê (CockpitAries decide); equipe/menu/rotas intactos.
// Rollback imediato sem deploy: abrir com ?cerebro=antigo volta à esfera anterior.
export function CerebroPrototipo() {
  return (
    <div
      data-cerebro-prototipo
      style={{
        position: 'relative',
        width: '100%',
        height: 'min(78dvh, 860px)',
        minHeight: 520,
        borderRadius: 18,
        overflow: 'hidden',
        background: '#050506',
      }}
    >
      <iframe
        src="/cerebro-prototipo.html"
        title="Segundo Cérebro — toque num departamento para entrar, segure um pontinho para ver até onde a informação vai"
        style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
      />
    </div>
  )
}
