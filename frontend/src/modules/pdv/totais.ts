import type { Venda } from '@/types/venda'

const centavos = (v: number) => Math.round(v * 100)

/** O subtotal é a soma dos itens e o total é o subtotal menos o desconto, comparados em centavos. */
export function totalConfere(venda: Venda): boolean {
  const itens = centavos((venda.itens ?? []).reduce((soma, i) => soma + i.totalItem, 0))
  return itens === centavos(venda.subtotal ?? 0)
    && itens - centavos(venda.desconto ?? 0) === centavos(venda.total ?? 0)
}
