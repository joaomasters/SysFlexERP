import type { Page, Locator } from '@playwright/test'

// Indicadores, custos e MRP (GestaoPage do frontend, rota /industrial/gestao)
export class GestaoIndustrialPage {
    readonly concluidasNoPrazo: Locator
    readonly oeePorMaquina: Locator
    readonly explicacaoDosCustos: Locator
    readonly opCriada: Locator

    constructor(private readonly page: Page) {
        this.concluidasNoPrazo = page.getByText('OPs concluídas no prazo')
        this.oeePorMaquina = page.getByRole('heading', { name: 'OEE por máquina' })
        this.explicacaoDosCustos = page.getByText(/Estimado: materiais previstos/)
        this.opCriada = page.getByText(/criada como planejada/)
    }

    async abrir() {
        await this.page.goto('/industrial/gestao')
    }

    async irPara(aba: 'MRP' | 'Custos por OP') {
        await this.page.getByRole('button', { name: aba }).click()
    }

    // A linha de um componente também cita o produto que o consome: filtra pelo tipo da sugestão
    sugestao(tipo: 'Produzir' | 'Comprar', produto: string): Locator {
        return this.page.getByRole('row').filter({ hasText: tipo }).filter({ hasText: produto })
    }

    async criarOpSugerida(produto: string) {
        await this.sugestao('Produzir', produto).getByRole('button', { name: 'Criar OP planejada' }).click()
    }
}
