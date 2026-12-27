import type { Page, Locator } from '@playwright/test'

// Menu lateral do sistema (AppLayout do frontend)
export class MenuLateral {
    readonly btnSair: Locator

    constructor(private readonly page: Page) {
        this.btnSair = page.getByRole('button', { name: 'Sair' })
    }

    link(nome: string): Locator {
        return this.page.getByRole('navigation').getByRole('link', { name: nome })
    }

    /** Troca de tela sem recarregar a página. */
    async ir(nome: string) {
        await this.link(nome).click()
    }

    async abrirInicio() {
        await this.page.goto('/inicio')
    }

    async sair() {
        await this.btnSair.click()
    }
}
