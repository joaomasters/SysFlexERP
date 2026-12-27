import { sufixo } from './texto'

// Cálculo oficial do CNPJ alfanumérico: cada caractere vale o código ASCII menos 48, com pesos de 2 a 9 da direita para a esquerda
function digito(base: string): number {
    const soma = [...base].reverse().reduce((s, c, i) => s + (c.charCodeAt(0) - 48) * (2 + (i % 8)), 0)
    return soma % 11 < 2 ? 0 : 11 - (soma % 11)
}

const formatar = (cnpj: string) => cnpj.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, '$1.$2.$3/$4-$5')

/**
 * CNPJ alfanumérico válido e único (o sistema recusa repetido, mesmo de fornecedor inativo),
 * com o mesmo número de dígito verificador errado para testar a recusa.
 */
export function cnpjAlfanumerico() {
    const base = `A${sufixo(11)}`
    const primeiro = digito(base)
    const segundo = digito(`${base}${primeiro}`)
    return {
        semMascara: `${base}${primeiro}${segundo}`,
        formatado: formatar(`${base}${primeiro}${segundo}`),
        digitoErrado: formatar(`${base}${primeiro}${(segundo + 1) % 10}`),
    }
}
