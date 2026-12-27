import type { Page, Locator } from '@playwright/test'

// Janela "Quantidade" do item (QuantidadeItemModal do frontend)
export class QuantidadeItemModal {
    readonly quantidade: Locator

    constructor(page: Page) {
        this.quantidade = page.getByLabel('Quantidade', { exact: true })
    }

    async alterar(quantidade: string) {
        await this.quantidade.fill(quantidade)
        await this.quantidade.press('Enter')
    }
}
