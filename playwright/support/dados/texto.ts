import { faker } from '@faker-js/faker'

/** Trecho único para nomes e códigos criados pelo teste. Só letras maiúsculas e números: serve em expressão regular. */
export const sufixo = (tamanho = 6) => faker.string.alphanumeric({ length: tamanho, casing: 'upper' })

/** "Pão de Queijo" → "pao de queijo" */
export const semAcento = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
