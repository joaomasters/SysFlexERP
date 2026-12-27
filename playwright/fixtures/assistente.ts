import { Assistente } from '../components/Assistente'
import { test as base } from './comum'

type Fixtures = {
    assistente: Assistente
}

export const test = base.extend<Fixtures>({
    assistente: async ({ page }, use) => use(new Assistente(page)),
})
