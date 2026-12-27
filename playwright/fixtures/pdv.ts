import type { Page } from '@playwright/test'
import { ComprovanteApi } from '../api/comprovante/ComprovanteApi'
import { MaquininhasApi } from '../api/maquininhas/MaquininhasApi'
import { PdvApi } from '../api/pdv/PdvApi'
import { UsuariosApi } from '../api/usuarios/UsuariosApi'
import { Toast } from '../components/Toast'
import { CupomImpresso } from '../pages/pdv/CupomImpresso'
import { PdvPage } from '../pages/pdv/PdvPage'
import { comLimpeza, test as base } from './comum'

/** Segundo usuário, com perfil CAIXA e navegador próprio. */
type OperadorCaixa = {
    page: Page
    pdvPage: PdvPage
    pdvApi: PdvApi
    toast: Toast
}

type Fixtures = {
    pdvPage: PdvPage
    cupomImpresso: CupomImpresso
    comprovanteApi: ComprovanteApi
    maquininhasApi: MaquininhasApi
    pdvApi: PdvApi
    usuariosApi: UsuariosApi
    operadorCaixa: OperadorCaixa
}

export const test = base.extend<Fixtures>({
    pdvPage: async ({ page }, use) => use(new PdvPage(page)),
    cupomImpresso: async ({ page }, use) => use(new CupomImpresso(page)),

    comprovanteApi: async ({ request }, use) => comLimpeza(new ComprovanteApi(request), use),
    maquininhasApi: async ({ request }, use) => comLimpeza(new MaquininhasApi(request), use),
    pdvApi: async ({ request }, use) => comLimpeza(new PdvApi(request), use),
    usuariosApi: async ({ request }, use) => comLimpeza(new UsuariosApi(request), use),

    operadorCaixa: async ({ browser, request, baseURL, locale, usuariosApi }, use) => {
        const sessao = await usuariosApi.entrarComoCaixa()
        const contexto = await browser.newContext({
            baseURL,
            locale,
            storageState: {
                cookies: [],
                origins: [{
                    origin: new URL(baseURL!).origin,
                    localStorage: [{ name: 'acougue_sessao', value: JSON.stringify(sessao) }],
                }],
            },
        })
        const page = await contexto.newPage()
        const pdvApi = new PdvApi(request, sessao.token)
        await use({ page, pdvPage: new PdvPage(page), pdvApi, toast: new Toast(page) })
        await contexto.close()
        await pdvApi.limpar()
    },
})
