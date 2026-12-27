import type { Page, Locator } from '@playwright/test'

// Janela "Funções TEF": menu administrativo do SiTef pelo agente deste computador
export class FuncoesTefModal {
    readonly agenteConectado: Locator
    readonly modoSimulado: Locator
    readonly btnAbrirMenu: Locator
    readonly operacaoConcluida: Locator
    readonly btnImprimirComprovante: Locator

    constructor(private readonly page: Page) {
        this.agenteConectado = page.getByText('Agente conectado')
        this.modoSimulado = page.getByText('Simulado (não cobra)')
        this.btnAbrirMenu = page.getByRole('button', { name: 'Abrir menu administrativo' })
        this.operacaoConcluida = page.getByText('Operação concluída no SiTef')
        this.btnImprimirComprovante = page.getByRole('button', { name: 'Imprimir comprovante' })
    }

    async escolher(opcao: RegExp) {
        await this.page.getByRole('button', { name: opcao }).click()
    }
}
