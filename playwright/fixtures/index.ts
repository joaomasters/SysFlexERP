import { mergeTests } from '@playwright/test'
import { test as acesso } from './acesso'
import { test as assistente } from './assistente'
import { test as estoque } from './estoque'
import { test as financeiro } from './financeiro'
import { test as fiscal } from './fiscal'
import { test as industrial } from './industrial'
import { test as jarvis } from './jarvis'
import { test as pagamento } from './pagamento'
import { test as pdv } from './pdv'

// Os testes importam `test` daqui e recebem páginas e APIs prontas como parâmetro.
// Fixture nova entra no arquivo do módulo dela
export const test = mergeTests(acesso, assistente, estoque, financeiro, fiscal, industrial, jarvis, pagamento, pdv)

export { expect } from '@playwright/test'
