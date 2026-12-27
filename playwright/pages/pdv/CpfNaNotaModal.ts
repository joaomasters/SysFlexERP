import type { Page, Locator } from '@playwright/test'

// Pergunta "CPF na nota?" antes de emitir a NFC-e
export class CpfNaNotaModal {
    readonly janela: Locator
    readonly documento: Locator
    readonly documentoInvalido: Locator

    constructor(page: Page) {
        this.janela = page.getByRole('dialog', { name: 'CPF na nota' })
        this.documento = page.getByLabel('CPF ou CNPJ do cliente')
        this.documentoInvalido = page.getByText('CPF ou CNPJ inválido: confira os números.')
    }
}
