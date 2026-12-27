import type { Page, Locator } from '@playwright/test'

// Janela "Configurar Veloce Smart TEF" (ProvedorConfigModal do frontend)
export class VeloceConfigModal {
    readonly ativa: Locator
    readonly email: Locator
    readonly senha: Locator
    readonly cnpj: Locator
    readonly btnSalvar: Locator

    constructor(page: Page) {
        this.ativa = page.getByLabel('Adquirente ativa nesta empresa')
        // Os rótulos não são ligados aos campos, e senha não tem papel: usa o tipo
        this.email = page.locator('input[type="email"]')
        this.senha = page.locator('input[type="password"]')
        this.cnpj = page.getByPlaceholder('00.000.000/0000-00')
        this.btnSalvar = page.getByRole('button', { name: 'Salvar' })
    }

    async salvar(dados: { login: string; senha: string; cnpj: string }) {
        await this.ativa.check()
        await this.email.fill(dados.login)
        await this.senha.fill(dados.senha)
        await this.cnpj.fill(dados.cnpj)
        await this.btnSalvar.click()
    }
}
