import type { Page, Locator } from '@playwright/test'
import { janela } from '../../components/janela'

// Janela "Medição de processo": compara os valores com a receita
export class MedicaoModal {
    readonly foraDaFaixa: Locator
    readonly acaoTomada: Locator
    readonly btnRegistrar: Locator
    readonly btnFechar: Locator

    constructor(private readonly page: Page) {
        this.foraDaFaixa = page.getByText(/Fora da faixa da receita/)
        this.acaoTomada = page.getByLabel('Ação tomada *')
        this.btnRegistrar = page.getByRole('button', { name: 'Registrar medição' })
        // O X do cabeçalho também se chama Fechar: usa o que tem texto
        this.btnFechar = janela(page, 'Medição de processo').getByText('Fechar', { exact: true })
    }

    parametro(nome: RegExp): Locator {
        return this.page.getByLabel(nome)
    }
}
