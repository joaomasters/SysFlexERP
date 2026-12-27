import { test as base, type Page } from '@playwright/test'
import type { ApiBase } from '../api/ApiBase'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { MenuLateral } from '../components/MenuLateral'
import { Toast } from '../components/Toast'

type Fixtures = {
    toast: Toast
    confirmDialog: ConfirmDialog
    menu: MenuLateral
    /** Abre outro navegador com a sessão do teste, como se fosse outro computador. Fecha no fim. */
    novoComputador: () => Promise<Page>
    evidencia: (nome: string, outraPagina?: Page) => Promise<void>
}

/** Entrega a API ao teste e, no fim, desfaz o que ela criou, mesmo que o teste falhe. */
export async function comLimpeza<T extends ApiBase>(api: T, use: (api: T) => Promise<void>) {
    await use(api)
    await api.limpar()
}

// Usado por todos os módulos: cada arquivo de fixtures estende este
export const test = base.extend<Fixtures>({
    toast: async ({ page }, use) => use(new Toast(page)),
    confirmDialog: async ({ page }, use) => use(new ConfirmDialog(page)),
    menu: async ({ page }, use) => use(new MenuLateral(page)),

    novoComputador: async ({ browser, page, baseURL, locale }, use) => {
        const contextos: Awaited<ReturnType<typeof browser.newContext>>[] = []
        await use(async () => {
            const contexto = await browser.newContext({
                baseURL, locale, storageState: await page.context().storageState(),
            })
            contextos.push(contexto)
            return contexto.newPage()
        })
        for (const contexto of contextos) await contexto.close()
    },

    // Screenshot anexado ao passo no relatório HTML; outraPagina serve aos testes com um segundo usuário
    evidencia: async ({ page }, use, testInfo) => {
        await use(async (nome, outraPagina) => {
            await testInfo.attach(nome, {
                body: await (outraPagina ?? page).screenshot({ fullPage: true }),
                contentType: 'image/png',
            })
        })
    },
})
