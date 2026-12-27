import { FiscalApi } from '../api/fiscal/FiscalApi'
import { ComprovantePage } from '../pages/acesso/ComprovantePage'
import { EmissaoFiscalPage } from '../pages/fiscal/EmissaoFiscalPage'
import { comLimpeza, test as base } from './comum'

type Fixtures = {
    emissaoFiscalPage: EmissaoFiscalPage
    comprovantePage: ComprovantePage
    fiscalApi: FiscalApi
}

export const test = base.extend<Fixtures>({
    emissaoFiscalPage: async ({ page }, use) => use(new EmissaoFiscalPage(page)),
    comprovantePage: async ({ page }, use) => use(new ComprovantePage(page)),
    fiscalApi: async ({ request }, use) => comLimpeza(new FiscalApi(request), use),
})
