import type { Page, Locator } from '@playwright/test'

// Ferramentas do SUPER_ADMIN (ManutencaoPage do frontend, rota /acesso/manutencao)
export class ManutencaoPage {
    readonly ultimaLimpeza: Locator
    readonly btnLimparCache: Locator

    constructor(private readonly page: Page) {
        this.ultimaLimpeza = page.getByText(/Última limpeza:/)
        this.btnLimparCache = page.getByRole('button', { name: 'Limpar cache' })
    }

    async abrir() {
        await this.page.goto('/acesso/manutencao')
    }
}
