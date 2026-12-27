import type { Page, Locator } from '@playwright/test'
import { janela } from '../../components/janela'

// Janela "Consumo de material": escolhe o material, o lote e a quantidade
export class ConsumoMaterialModal {
    readonly quantidade: Locator
    readonly btnRegistrar: Locator
    readonly btnFechar: Locator

    constructor(private readonly page: Page) {
        this.quantidade = page.getByLabel(/Quantidade \(KG\)/)
        this.btnRegistrar = page.getByRole('button', { name: 'Registrar consumo' })
        // O X do cabeçalho também se chama Fechar: usa o que tem texto
        this.btnFechar = janela(page, /^Consumo de material/).getByText('Fechar', { exact: true })
    }

    /** Botão do material ou do lote. */
    opcao(texto: string): Locator {
        return this.page.getByRole('button').filter({ hasText: texto })
    }
}
