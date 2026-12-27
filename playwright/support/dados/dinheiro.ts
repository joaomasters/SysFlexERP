/** 69.9 → "69,90" */
export const num = (v: number) => v.toFixed(2).replace('.', ',')
/** 69.9 → "R$ 69,90" */
export const brl = (v: number) => `R$ ${num(v)}`
/** Em centavos as somas são exatas, e é o que os campos de valor recebem: 6990 vira R$ 69,90. */
export const centavos = (v: number) => Math.round(v * 100)

// Espelha NOTAS de frontend/src/modules/pdv/components/ModalPagamento.tsx
const NOTAS = [5, 10, 20, 50, 100, 200]

/** Menor nota oferecida pela tela que cobre o valor e ainda dá troco. */
export function notaComTroco(valor: number): number {
    const nota = NOTAS.find(n => centavos(n) > centavos(valor))
    if (!nota) throw new Error(`Não há nota acima de ${brl(valor)}`)
    return nota
}
