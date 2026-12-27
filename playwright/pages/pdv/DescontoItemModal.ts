import type { Page, Locator } from '@playwright/test'

// Janela "Desconto no item" (DescontoItemModal do frontend)
export class DescontoItemModal {
    readonly janela: Locator
    readonly valor: Locator
    readonly btnPercentual: Locator
    readonly btnAplicar: Locator
    readonly btnRemover: Locator

    constructor(page: Page) {
        // A janela não tem papel nem nome acessível: identifica o formulário pelo título
        this.janela = page.locator('form').filter({ hasText: 'Desconto no item' })
        this.valor = this.janela.getByRole('textbox')
        this.btnPercentual = this.janela.getByRole('button', { name: '%', exact: true })
        this.btnAplicar = this.janela.getByRole('button', { name: 'Aplicar' })
        this.btnRemover = this.janela.getByRole('button', { name: 'Remover' })
    }

    // Em reais, o campo formata a partir dos centavos: "500" vira R$ 5,00
    async aplicar(valor: string) {
        await this.valor.fill(valor)
        await this.btnAplicar.click()
    }
}
