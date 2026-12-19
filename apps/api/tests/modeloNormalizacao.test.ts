// Normalização de modelo (auditoria 19/12/2026 item 11): só o inequívoco
// classifica; ambíguo/texto livre fica naoClassificado, nunca inventado.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  agregarDemandaEstoque, limparModelo, normalizarModelo, validarCadastroMoto,
} from '../src/lib/modeloNormalizacao'

test('grafias reais dos leads/estoque casam no canônico', () => {
  const casos: Array<[string, string]> = [
    ['fz25', 'FZ25'], ['FZ 25', 'FZ25'], ['fz25 2025', 'FZ25'],
    ['POP', 'POP 110'], ['pop 110 2026', 'POP 110'], ['POP PARTIDA ELETRICA', 'POP 110'],
    ['POP 0KM', 'POP 110'], ['pop 110 0km', 'POP 110'],
    ['TITAN 160', 'CG 160'], ['titan 160 2024', 'CG 160'], ['FAN 160', 'CG 160'],
    ['start 160 2021', 'CG 160'], ['HONDA CG 160 2020', 'CG 160'], ['CG 160', 'CG 160'],
    ['CB 250', 'CB TWISTER 250'], ['CB250', 'CB TWISTER 250'], ['Cb Twister 250', 'CB TWISTER 250'],
    ['HONDA CB TWISTER 250 2022', 'CB TWISTER 250'],
    ['biz 110', 'BIZ 110'], ['HONDA BIZ 110 110 2020', 'BIZ 110'], ['BIZ 125', 'BIZ 125'],
    ['xre 300', 'XRE 300'], ['HONDA XRE 300 2021', 'XRE 300'], ['XRE300', 'XRE 300'],
    ['BROS 160', 'NXR 160'], ['NXR 160', 'NXR 160'],
    ['pcx 150', 'PCX 150'], ['factor 150', 'FACTOR 150'],
    ['MT-03', 'MT-03'], ['CB 500X', 'CB 500X'], ['500x', 'CB 500X'],
    ['CB 300F', 'CB 300F'], ['CB300F', 'CB 300F'], ['fz15', 'FZ15'], ['TORNADO 300', 'TORNADO 300'],
  ]
  for (const [bruto, esperado] of casos) {
    assert.equal(normalizarModelo(bruto).canonico, esperado, bruto)
  }
})

test('ambíguo e texto livre NÃO classificam', () => {
  for (const bruto of ['BIZ', 'Biz ', 'PCX', 'XRE', 'FACTOR', 'BROS', 'START', '160', '250',
    'Moto', 'Bom dia', 'Sim', 'BIZ OU POP', 'CB amarela', 'TORNADO ANUN', '', null, undefined]) {
    assert.equal(normalizarModelo(bruto as string).canonico, null, String(bruto))
  }
  assert.equal(limparModelo('HONDA BIZ 110 110 2020'), 'BIZ 110')
})

test('demanda × estoque: sem estoque só com lead classificado e zero unidade', () => {
  const r = agregarDemandaEstoque(
    [
      { modelo: 'fz25', quantidade: 10 }, { modelo: 'FZ25', quantidade: 5 },
      { modelo: 'MT-03', quantidade: 3 }, { modelo: 'BIZ', quantidade: 7 },
      { modelo: null, quantidade: 4 }, { modelo: 'pop 110', quantidade: 2 },
    ],
    [
      { modelo: 'FZ25', quantidade: 4 }, { modelo: 'POP PARTIDA ELETRICA', quantidade: 2 },
      { modelo: 'POP', quantidade: 2 }, { modelo: 'BIZ 125', quantidade: 3 },
    ],
  )
  assert.deepEqual(r.porModelo.find(m => m.modelo === 'FZ25'),
    { modelo: 'FZ25', leads: 15, estoqueDisponivel: 4, semEstoque: false })
  assert.deepEqual(r.semEstoque, [{ modelo: 'MT-03', leads: 3, estoqueDisponivel: 0, semEstoque: true }])
  assert.equal(r.porModelo.find(m => m.modelo === 'POP 110')?.estoqueDisponivel, 4)
  assert.equal(r.porModelo.find(m => m.modelo === 'BIZ 125')?.leads, 0)
  assert.deepEqual(r.naoClassificados, { leads: 7, valoresDistintos: 1 })
  assert.equal(r.semModelo, 4)
})

test('cadastro: modelo fora da lista, ano e placa inválidos barram; placa ausente não', () => {
  assert.deepEqual(validarCadastroMoto({ modelo: 'Titan 160', ano: 2024, placa: 'abc1d23' }, 2026),
    { erros: [], modeloCanonico: 'CG 160', placaNormalizada: 'ABC1D23' })
  assert.equal(validarCadastroMoto({ modelo: 'BIZ', ano: 2024 }, 2026).erros.length, 1)
  assert.equal(validarCadastroMoto({ modelo: 'FZ25', ano: 2100 }, 2026).erros.length, 1)
  assert.equal(validarCadastroMoto({ modelo: 'FZ25', ano: 2027 }, 2026).erros.length, 0)
  assert.equal(validarCadastroMoto({ modelo: 'FZ25', ano: 1979 }, 2026).erros.length, 1)
  assert.equal(validarCadastroMoto({ modelo: 'FZ25', placa: 'AB1234' }, 2026).erros.length, 1)
  assert.deepEqual(validarCadastroMoto({ modelo: 'FZ25', ano: 2025, placa: null }, 2026).erros, [])
  assert.deepEqual(validarCadastroMoto({ ano: 2025 }, 2026).erros, []) // PATCH sem tocar modelo
  assert.equal(validarCadastroMoto({ modelo: '' }, 2026).erros.length, 1)
})
