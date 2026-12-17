// Pergunte ao ARIES pessoal: regras puras do aprendizado opt-in.
// Anotação só ensina quando a própria pessoa liga "ensinar ao ARIES";
// o texto guardado na memória já vai mascarado (P1) e resumido.
export function mascararTextoP1(texto: string): string {
  return texto
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '***.***.***-**')
    .replace(/\b\d{2}\/\d{2}\/\d{4}\b/g, '**/**/****')
    .replace(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9\d{4}[- ]?\d{4}\b/g, '(**) *****-****')
    .replace(/R\$\s*[\d.,]+/gi, 'R$ [valor]')
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, '[e-mail]')
}

export function textoDaAnotacaoParaMemoria(titulo: string | null, conteudo: string): string {
  const limpo = mascararTextoP1(conteudo).replace(/\s+/g, ' ').trim().slice(0, 900)
  const nome = mascararTextoP1(titulo ?? '').trim().slice(0, 120)
  return `Anotação que você autorizou ensinar ao ARIES${nome ? ` ("${nome}")` : ''}: ${limpo}`
}

export const chaveAnotacao = (notaId: string) => `anotacao:${notaId}`
