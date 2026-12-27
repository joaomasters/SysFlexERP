import { TransacoesApi } from '../api/pagamento/TransacoesApi'
import { SimuladoresApi } from '../api/simuladores/SimuladoresApi'
import { MaquininhasPage } from '../pages/pagamento/MaquininhasPage'
import { test as base } from './comum'

type Fixtures = {
    maquininhasPage: MaquininhasPage
    transacoesApi: TransacoesApi
    simuladoresApi: SimuladoresApi
}

export const test = base.extend<Fixtures>({
    maquininhasPage: async ({ page }, use) => use(new MaquininhasPage(page)),
    transacoesApi: async ({ request }, use) => use(new TransacoesApi(request)),
    simuladoresApi: async ({ request }, use) => use(new SimuladoresApi(request)),
})
