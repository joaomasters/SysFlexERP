import type { Page, Locator } from '@playwright/test'
import { FuncoesTefModal } from './FuncoesTefModal'
import { VeloceConfigModal } from './VeloceConfigModal'

// Adquirentes e maquininhas (MaquininhasPage do frontend, rota /acesso/maquininhas)
export class MaquininhasPage {
    readonly configuracaoVeloce: VeloceConfigModal
    readonly funcoesTef: FuncoesTefModal

    constructor(private readonly page: Page) {
        this.configuracaoVeloce = new VeloceConfigModal(page)
        this.funcoesTef = new FuncoesTefModal(page)
    }

    async abrir() {
        await this.page.goto('/acesso/maquininhas')
    }

    // O cartão não tem papel nem nome acessível: é o quadro mais interno com o nome e o botão Configurar
    adquirente(nome: string): Locator {
        return this.page.locator('div')
            .filter({ has: this.page.getByText(nome, { exact: true }) })
            .filter({ has: this.page.getByRole('button', { name: 'Configurar' }) })
            .last()
    }

    async configurar(nome: string) {
        await this.adquirente(nome).getByRole('button', { name: 'Configurar' }).click()
    }

    async testarConexao(nome: string) {
        await this.adquirente(nome).getByRole('button', { name: 'Testar conexão' }).click()
    }

    async abrirFuncoesTef(nomeMaquininha: string) {
        await this.page.getByRole('row').filter({ hasText: nomeMaquininha }).getByTitle(/Funções TEF/).click()
    }
}
