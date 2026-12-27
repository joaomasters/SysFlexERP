import { RelatoriosApi } from '../api/financeiro/relatorios/RelatoriosApi'
import { RelatoriosPage } from '../pages/financeiro/RelatoriosPage'
import { test as base } from './comum'

type Fixtures = {
    relatoriosPage: RelatoriosPage
    relatoriosApi: RelatoriosApi
}

export const test = base.extend<Fixtures>({
    relatoriosPage: async ({ page }, use) => use(new RelatoriosPage(page)),
    relatoriosApi: async ({ request }, use) => use(new RelatoriosApi(request)),
})
