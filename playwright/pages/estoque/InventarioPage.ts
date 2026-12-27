import type { Page, Locator } from '@playwright/test'

// Inventário físico (InventarioPage do frontend, rota /estoque/inventario)
export class InventarioPage {
    readonly busca: Locator
    readonly btnLimparPesquisa: Locator
    readonly itens: Locator
    readonly nenhumEncontrado: Locator

    constructor(private readonly page: Page) {
        this.busca = page.getByLabel('Pesquisar produto no inventário')
        this.btnLimparPesquisa = page.getByRole('button', { name: 'Limpar pesquisa' })
        // A linha do cabeçalho também tem papel "row", mas não tem células de dados
        this.itens = page.getByRole('row').filter({ has: page.getByRole('cell') })
        this.nenhumEncontrado = page.getByText(/Nenhum produto encontrado/)
    }

    async abrir(inventarioId: number) {
        await this.page.goto('/estoque/inventario')
        await this.page.getByRole('button', { name: new RegExp(`#${inventarioId}\\b`) }).click()
    }

    item(nomeProduto: string): Locator {
        return this.itens.filter({ hasText: nomeProduto })
    }
}
