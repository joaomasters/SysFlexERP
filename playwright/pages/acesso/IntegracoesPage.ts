import type { Page, Locator } from '@playwright/test'

// Chaves de integração (IntegracoesPage do frontend, rota /acesso/integracoes)
export class IntegracoesPage {
    readonly nome: Locator
    readonly btnCriar: Locator
    readonly chaveCriada: Locator
    readonly btnJaGuardei: Locator

    constructor(private readonly page: Page) {
        this.nome = page.getByLabel('Nome da chave')
        this.btnCriar = page.getByRole('button', { name: 'Criar chave' })
        this.chaveCriada = page.getByLabel('Chave de integração')
        this.btnJaGuardei = page.getByRole('button', { name: 'Já guardei' })
    }

    async abrir() {
        await this.page.goto('/acesso/integracoes')
    }

    linha(nome: string): Locator {
        return this.page.getByRole('row').filter({ hasText: nome })
    }

    async criarChave(nome: string) {
        await this.nome.fill(nome)
        await this.btnCriar.click()
    }

    async revogar(nome: string) {
        await this.linha(nome).getByRole('button', { name: 'Revogar' }).click()
    }
}
