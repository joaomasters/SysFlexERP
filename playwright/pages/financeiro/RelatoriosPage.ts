import type { Page, Locator } from '@playwright/test'

export type RelatorioFinanceiro =
    | 'horarios' | 'curva-abc' | 'margem-tipo' | 'operadores' | 'fechamentos-caixa' | 'inadimplencia' | 'desempenho'

// Relatórios financeiros (RelatoriosPage do frontend, rota /financeiro/relatorios)
export class RelatoriosPage {
    readonly erro: Locator
    /** Quadros de indicador que comparam com o período anterior: "▲ 12,3% vs 17/10–31/10". */
    readonly comparacoes: Locator

    constructor(private readonly page: Page) {
        this.erro = page.getByText(/Erro interno|Request failed/)
        this.comparacoes = page.getByText(/vs \d{2}\/\d{2}–\d{2}\/\d{2}/)
    }

    async abrir(relatorio: RelatorioFinanceiro) {
        await this.page.goto(`/financeiro/relatorios?relatorio=${relatorio}`)
    }

    titulo(texto: string): Locator {
        return this.page.getByRole('heading', { name: texto })
    }
}
