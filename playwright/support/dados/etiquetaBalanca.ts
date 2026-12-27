import { centavos } from './dinheiro'

/**
 * Código da etiqueta que a balança imprime, no formato lido por EanBalancaParser (backend):
 * 2 + código do produto na balança (6 dígitos) + valor em centavos (5) + dígito verificador do EAN-13.
 * Ex.: produto 800 com R$ 9,68 → 2000800009683
 */
export function etiquetaBalanca(codigoBalanca: number, valor: number): string {
    const base = `2${String(codigoBalanca).padStart(6, '0')}${String(centavos(valor)).padStart(5, '0')}`
    if (base.length !== 12) throw new Error(`Código ${codigoBalanca} ou valor ${valor} não cabe na etiqueta`)
    const soma = [...base].reduce((s, digito, i) => s + Number(digito) * (i % 2 ? 3 : 1), 0)
    return base + (10 - soma % 10) % 10
}
