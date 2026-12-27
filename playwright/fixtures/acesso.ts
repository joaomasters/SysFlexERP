import { EmpresasApi, type EmpresaNova } from '../api/admin/tenants/EmpresasApi'
import { AuditoriaApi } from '../api/auditoria/AuditoriaApi'
import { IntegracaoApi } from '../api/integracao/IntegracaoApi'
import { ManutencaoApi } from '../api/manutencao/ManutencaoApi'
import { ConsultaSqlPage } from '../pages/acesso/ConsultaSqlPage'
import { IntegracoesPage } from '../pages/acesso/IntegracoesPage'
import { ManutencaoPage } from '../pages/acesso/ManutencaoPage'
import { LoginPage } from '../pages/auth/LoginPage'
import { comLimpeza, test as base } from './comum'

type Fixtures = {
    loginPage: LoginPage
    consultaSqlPage: ConsultaSqlPage
    integracoesPage: IntegracoesPage
    manutencaoPage: ManutencaoPage
    auditoriaApi: AuditoriaApi
    empresasApi: EmpresasApi
    integracaoApi: IntegracaoApi
    manutencaoApi: ManutencaoApi
}

type FixturesDoWorker = {
    /**
     * Empresa vazia, só para leitura. Uma por worker, e não por teste: criar uma roda todas as migrations,
     * e o backend não exclui empresa (fica desativada).
     */
    empresaVazia: EmpresaNova
}

export const test = base.extend<Fixtures, FixturesDoWorker>({
    loginPage: async ({ page }, use) => use(new LoginPage(page)),
    consultaSqlPage: async ({ page }, use) => use(new ConsultaSqlPage(page)),
    integracoesPage: async ({ page }, use) => use(new IntegracoesPage(page)),
    manutencaoPage: async ({ page }, use) => use(new ManutencaoPage(page)),

    auditoriaApi: async ({ request }, use) => use(new AuditoriaApi(request)),
    empresasApi: async ({ request }, use) => comLimpeza(new EmpresasApi(request), use),
    integracaoApi: async ({ request }, use) => comLimpeza(new IntegracaoApi(request), use),
    manutencaoApi: async ({ request }, use) => use(new ManutencaoApi(request)),

    empresaVazia: [async ({ playwright }, use, workerInfo) => {
        const request = await playwright.request.newContext({ baseURL: workerInfo.project.use.baseURL })
        const empresas = new EmpresasApi(request)
        await use(await empresas.criar())
        await empresas.limpar()
        await request.dispose()
    }, { scope: 'worker', timeout: 120_000 }],
})
