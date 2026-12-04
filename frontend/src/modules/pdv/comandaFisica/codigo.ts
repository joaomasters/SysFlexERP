/** Código de cartão de comanda física: "CMD" + número (ex.: CMD000042). Nunca coincide com EAN de produto. */
const FORMATO = /^CMD\d{1,12}$/i

export function ehCodigoComanda(texto: string | null | undefined): boolean {
  return !!texto && FORMATO.test(texto.trim())
}

/** Maiúsculas e sem espaços: o leitor com Caps Lock ligado manda "cmd000042". */
export function normalizarCodigoComanda(texto: string): string {
  return texto.trim().toUpperCase()
}

/** Situação do cartão agora, como o backend responde em GET /pdv/comandas-fisicas/codigo/{codigo}. */
export interface ComandaFisica {
  id: number
  codigo: string
  loteId: number
  ativa: boolean
  situacao: 'LIVRE' | 'EM_USO' | 'INATIVA'
  vendaId: number | null
  criadaEm: string
}

export interface LoteComanda {
  id: number
  descricao: string | null
  quantidade: number
  primeiroCodigo: string | null
  ultimoCodigo: string | null
  criadoEm: string
}
