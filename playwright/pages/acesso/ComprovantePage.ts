import type { Page, Locator } from '@playwright/test'

// Configuração do comprovante de venda, com a prévia (ComprovantePage do frontend, rota /acesso/comprovante)
export class ComprovantePage {
    readonly previa: Locator
    readonly btnDanfe: Locator

    constructor(private readonly page: Page) {
        this.previa = page.getByTestId('previa-comprovante')
        this.btnDanfe = page.getByRole('button', { name: 'DANFE NFC-e' })
    }

    async abrir() {
        await this.page.goto('/acesso/comprovante')
    }
}
