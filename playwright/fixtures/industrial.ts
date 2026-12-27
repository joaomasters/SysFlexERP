import { mergeTests } from '@playwright/test'
import { ClientesApi } from '../api/financeiro/clientes/ClientesApi'
import { EngenhariaApi } from '../api/industrial/EngenhariaApi'
import { EstruturaApi } from '../api/industrial/EstruturaApi'
import { ExtrusaoApi } from '../api/industrial/ExtrusaoApi'
import { OrdensApi } from '../api/industrial/OrdensApi'
import { QualidadeApi } from '../api/industrial/QualidadeApi'
import { ChaoDeFabricaPage } from '../pages/industrial/ChaoDeFabricaPage'
import { EngenhariaPage } from '../pages/industrial/EngenhariaPage'
import { EstruturaIndustrialPage } from '../pages/industrial/EstruturaIndustrialPage'
import { ExpedicaoPage } from '../pages/industrial/ExpedicaoPage'
import { ExtrusaoPage } from '../pages/industrial/ExtrusaoPage'
import { GestaoIndustrialPage } from '../pages/industrial/GestaoIndustrialPage'
import { OrdensPage } from '../pages/industrial/OrdensPage'
import { QualidadePage } from '../pages/industrial/QualidadePage'
import { CenarioFabrica } from '../support/cenarioFabrica'
import { test as acesso } from './acesso'
import { comLimpeza } from './comum'
import { test as estoque } from './estoque'

type Fixtures = {
    /** Liga os módulos industriais da empresa e devolve como estava no fim. As demais deste arquivo já a incluem. */
    industriaLigada: void
    estruturaIndustrialPage: EstruturaIndustrialPage
    engenhariaPage: EngenhariaPage
    ordensPage: OrdensPage
    chaoDeFabricaPage: ChaoDeFabricaPage
    extrusaoPage: ExtrusaoPage
    qualidadePage: QualidadePage
    expedicaoPage: ExpedicaoPage
    gestaoIndustrialPage: GestaoIndustrialPage
    estruturaApi: EstruturaApi
    engenhariaApi: EngenhariaApi
    ordensApi: OrdensApi
    extrusaoApi: ExtrusaoApi
    qualidadeApi: QualidadeApi
    clientesApi: ClientesApi
    fabrica: CenarioFabrica
}

// A ordem das dependências é a da limpeza, ao contrário: primeiro as OPs, depois a estrutura, os produtos e a indústria
export const test = mergeTests(acesso, estoque).extend<Fixtures>({
    industriaLigada: async ({ empresasApi }, use, testInfo) => {
        testInfo.skip(!(await empresasApi.listar()).ok(), 'Usuário de teste não gerencia empresas')
        await empresasApi.definirIndustria(true)
        await use()
    },

    estruturaIndustrialPage: async ({ page, industriaLigada }, use) => use(new EstruturaIndustrialPage(page)),
    engenhariaPage: async ({ page, industriaLigada }, use) => use(new EngenhariaPage(page)),
    ordensPage: async ({ page, industriaLigada }, use) => use(new OrdensPage(page)),
    chaoDeFabricaPage: async ({ page, industriaLigada }, use) => use(new ChaoDeFabricaPage(page)),
    extrusaoPage: async ({ page, industriaLigada }, use) => use(new ExtrusaoPage(page)),
    qualidadePage: async ({ page, industriaLigada }, use) => use(new QualidadePage(page)),
    expedicaoPage: async ({ page, industriaLigada }, use) => use(new ExpedicaoPage(page)),
    gestaoIndustrialPage: async ({ page, industriaLigada }, use) => use(new GestaoIndustrialPage(page)),

    estruturaApi: async ({ request, industriaLigada }, use) => comLimpeza(new EstruturaApi(request), use),
    engenhariaApi: async ({ request, industriaLigada, produtosApi }, use) => comLimpeza(new EngenhariaApi(request), use),
    extrusaoApi: async ({ request, industriaLigada, produtosApi }, use) => comLimpeza(new ExtrusaoApi(request), use),
    qualidadeApi: async ({ request, industriaLigada, produtosApi }, use) => comLimpeza(new QualidadeApi(request), use),
    clientesApi: async ({ request }, use) => comLimpeza(new ClientesApi(request), use),

    ordensApi: async ({ request, estruturaApi, engenhariaApi }, use) => {
        const ordens = new OrdensApi(request)
        await ordens.encerrarApontamentoAberto()
        await use(ordens)
        // O teste pode ter falhado com o apontamento em andamento
        await ordens.encerrarApontamentoAberto()
        await ordens.limpar()
    },

    fabrica: async ({ estruturaApi, engenhariaApi, ordensApi, produtosApi }, use) =>
        use(new CenarioFabrica(estruturaApi, engenhariaApi, ordensApi, produtosApi)),
})
