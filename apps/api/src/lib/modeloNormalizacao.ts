// Normalização de modelo de moto: lista fechada canônica + aliases exatos.
//
// Auditoria 19/12/2026 (item 11): estoque com 11 grafias para 22 motos e
// leads com 702 valores distintos em modeloInteresse; demanda × estoque
// saía sem_dados. Regra aqui é conservadora: só classifica o inequívoco.
// "BIZ" (110 ou 125), "PCX" (150 ou 160), "XRE" (190 ou 300), "FACTOR"
// (125 ou 150), "BROS" sem cilindrada, "160"/"250" sozinhos e texto livre
// ("Moto", "Bom dia") NÃO viram modelo — voltam naoClassificado e a
// demanda declara esse buraco em vez de inventar casamento.

export const MODELOS_CANONICOS = [
  'BIZ 110', 'BIZ 125', 'POP 110', 'CG 160', 'CG 150', 'NXR 160', 'XRE 300',
  'CB TWISTER 250', 'CB 300F', 'CB 500X', 'PCX 150', 'FACTOR 150',
  'FZ25', 'FZ15', 'MT-03', 'TORNADO 300',
] as const
export type ModeloCanonico = (typeof MODELOS_CANONICOS)[number]

/** Alias (já limpo por limparModelo) -> canônico. Só equivalência certa. */
const ALIASES: Record<string, ModeloCanonico> = {
  'BIZ 110': 'BIZ 110', 'BIZ110': 'BIZ 110',
  'BIZ 125': 'BIZ 125', 'BIZ125': 'BIZ 125',
  // Pop só existe 110; "partida elétrica" é característica, não outro modelo.
  'POP': 'POP 110', 'POP 110': 'POP 110', 'POP110': 'POP 110',
  'POP PARTIDA ELETRICA': 'POP 110', 'POP 110 PARTIDA ELETRICA': 'POP 110',
  // Titan/Fan/Start 160 são versões da CG 160 (estoque já guarda assim).
  'CG 160': 'CG 160', 'CG160': 'CG 160',
  'TITAN 160': 'CG 160', 'FAN 160': 'CG 160', 'START 160': 'CG 160',
  'CG 160 TITAN': 'CG 160', 'CG 160 FAN': 'CG 160', 'CG 160 START': 'CG 160',
  // Bros 160 é a versão da NXR 160 (estoque já guarda assim).
  'CG 150': 'CG 150', 'TITAN 150': 'CG 150', 'FAN 150': 'CG 150', 'START 150': 'CG 150',
  'NXR 160': 'NXR 160', 'BROZ 160': 'NXR 160', 'NXR160': 'NXR 160', 'BROS 160': 'NXR 160', 'NXR 160 BROS': 'NXR 160',
  'XRE 300': 'XRE 300', 'XRE300': 'XRE 300',
  // CB 250 / Twister: a CB Twister 250.
  'CB TWISTER 250': 'CB TWISTER 250', 'CB250': 'CB TWISTER 250', 'CB 250': 'CB TWISTER 250',
  'TWISTER 250': 'CB TWISTER 250', 'CB TWISTER': 'CB TWISTER 250',
  'CB 300F': 'CB 300F', 'CB300F': 'CB 300F', 'CB 300 F': 'CB 300F',
  'CB 500X': 'CB 500X', 'CB500X': 'CB 500X', 'CB 500 X': 'CB 500X', '500X': 'CB 500X',
  'PCX 150': 'PCX 150', 'PCX150': 'PCX 150',
  'FACTOR 150': 'FACTOR 150', 'FACTOR150': 'FACTOR 150', 'FAZER 150': 'FACTOR 150',
  'FZ25': 'FZ25', 'FZ 25': 'FZ25',
  'FZ15': 'FZ15', 'FZ 15': 'FZ15',
  'MT 03': 'MT-03', 'MT03': 'MT-03',
  'TORNADO 300': 'TORNADO 300',
}

const MARCAS = new Set(['HONDA', 'YAMAHA'])
const RUIDO = new Set(['0KM', 'KM', 'ABS', 'CBS', 'CONNECTED', 'ES', 'EX', 'DLX'])

/**
 * Limpeza mecânica, sem decidir modelo: maiúsculas, sem acento/pontuação,
 * sem marca, sem ano (19xx/20xx) e sem ruído de anúncio (0KM, ABS...).
 * "HONDA BIZ 110 110 2020" -> "BIZ 110" (token repetido colapsa).
 */
export function limparModelo(bruto: string | null | undefined): string {
  if (!bruto) return ''
  const tokens = bruto
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ')
    .split(' ').filter(Boolean)
    .filter(t => !MARCAS.has(t) && !RUIDO.has(t) && !/^(19|20)\d{2}$/.test(t))
  return tokens.filter((t, i) => t !== tokens[i - 1]).join(' ')
}

export interface ModeloNormalizado {
  canonico: ModeloCanonico | null
  /** Texto limpo que foi tentado casar (auditoria do porquê não classificou). */
  limpo: string
}

export function normalizarModelo(bruto: string | null | undefined): ModeloNormalizado {
  const limpo = limparModelo(bruto)
  return { canonico: ALIASES[limpo] ?? null, limpo }
}

export interface DemandaModelo {
  modelo: ModeloCanonico
  leads: number
  estoqueDisponivel: number
  semEstoque: boolean
}

export interface DemandaEstoque {
  porModelo: DemandaModelo[]
  /** Modelos pedidos no período sem nenhuma unidade disponível. */
  semEstoque: DemandaModelo[]
  naoClassificados: { leads: number; valoresDistintos: number }
  semModelo: number
}

/**
 * Demanda (leads por modeloInteresse bruto) × estoque disponível (modelos
 * brutos do estoque). Ambos os lados passam pela mesma normalização;
 * o que não classifica é contado à parte, nunca distribuído.
 */
export function agregarDemandaEstoque(
  demandaBruta: Array<{ modelo: string | null; quantidade: number }>,
  estoqueBruto: Array<{ modelo: string | null; quantidade: number }>,
): DemandaEstoque {
  const leads = new Map<ModeloCanonico, number>()
  const estoque = new Map<ModeloCanonico, number>()
  let naoClassLeads = 0, naoClassDistintos = 0, semModelo = 0
  for (const d of demandaBruta) {
    if (!d.modelo?.trim()) { semModelo += d.quantidade; continue }
    const { canonico } = normalizarModelo(d.modelo)
    if (canonico) leads.set(canonico, (leads.get(canonico) ?? 0) + d.quantidade)
    else { naoClassLeads += d.quantidade; naoClassDistintos += 1 }
  }
  for (const e of estoqueBruto) {
    const { canonico } = normalizarModelo(e.modelo)
    if (canonico) estoque.set(canonico, (estoque.get(canonico) ?? 0) + e.quantidade)
  }
  const modelos = new Set([...leads.keys(), ...estoque.keys()])
  const porModelo = [...modelos]
    .map(modelo => {
      const l = leads.get(modelo) ?? 0
      const est = estoque.get(modelo) ?? 0
      return { modelo, leads: l, estoqueDisponivel: est, semEstoque: l > 0 && est === 0 }
    })
    .sort((a, b) => b.leads - a.leads || a.modelo.localeCompare(b.modelo))
  return {
    porModelo,
    semEstoque: porModelo.filter(m => m.semEstoque),
    naoClassificados: { leads: naoClassLeads, valoresDistintos: naoClassDistintos },
    semModelo,
  }
}

/**
 * Validação de cadastro de moto no estoque. Devolve a lista de erros
 * (vazia = ok) e o modelo canônico para gravar. Placa é opcional no
 * cadastro (a loja nem sempre tem na entrada), mas se vier tem que ser
 * ABC1234/ABC1D23; placa ausente vira pendência visível na leitura,
 * nunca é inventada. Ano aceito: 1980 até ano que vem (modelo novo).
 */
export function validarCadastroMoto(
  entrada: { modelo?: string | null; ano?: number | null; placa?: string | null },
  anoAtual = new Date().getFullYear(),
): { erros: string[]; modeloCanonico: ModeloCanonico | null; placaNormalizada: string | null } {
  const erros: string[] = []
  const { canonico } = normalizarModelo(entrada.modelo)
  // modelo undefined = campo não tocado (PATCH parcial): não valida.
  // No cadastro novo a rota exige o campo antes de chegar aqui.
  if (entrada.modelo !== undefined && !entrada.modelo?.trim()) erros.push('Informe o modelo')
  else if (entrada.modelo !== undefined && !canonico) {
    erros.push(`Modelo fora da lista fechada: use um de ${MODELOS_CANONICOS.join(', ')} (versões como Titan/Fan/Start 160 e Bros 160 são aceitas)`)
  }
  if (entrada.ano != null && (!Number.isInteger(entrada.ano) || entrada.ano < 1980 || entrada.ano > anoAtual + 1)) {
    erros.push(`Ano inválido: use entre 1980 e ${anoAtual + 1}`)
  }
  let placaNormalizada: string | null = null
  const placaLimpa = (entrada.placa ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (placaLimpa) {
    if (/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placaLimpa)) placaNormalizada = placaLimpa
    else erros.push('Placa inválida: use o formato ABC1234 ou ABC1D23')
  }
  return { erros, modeloCanonico: canonico, placaNormalizada }
}
