import type { Page, Locator } from '@playwright/test'
import { escolherProduto } from '../../components/BuscaProduto'

// Estruturas e roteiros dos produtos (EngenhariaPage do frontend, rota /industrial/engenharia)
export class EngenhariaPage {
    readonly titulo: Locator
    readonly btnSalvarRascunho: Locator
    readonly btnTornarObsoleta: Locator
    readonly btnNovaVersao: Locator

    constructor(private readonly page: Page) {
        this.titulo = page.getByRole('heading', { name: 'Engenharia de produto' })
        this.btnSalvarRascunho = page.getByRole('button', { name: 'Salvar rascunho' })
        this.btnTornarObsoleta = page.getByRole('button', { name: 'Tornar obsoleta' })
        this.btnNovaVersao = page.getByRole('button', { name: 'Nova versão a partir desta' })
    }

    /** Estrutura de um componente só. Aceita a confirmação do navegador. */
    async criarEAtivarEstrutura(dados: { produto: string; componente: string; quantidade: string; perda: string }) {
        await this.page.getByRole('button', { name: 'Nova estrutura' }).click()
        await escolherProduto(this.page, 'Buscar o produto fabricado...', dados.produto)
        await escolherProduto(this.page, 'Componente 1...', dados.componente)
        await this.page.getByLabel('Quantidade do componente 1').fill(dados.quantidade)
        await this.page.getByLabel('Perda do componente 1').fill(dados.perda)
        this.page.once('dialog', d => d.accept())
        await this.page.getByRole('button', { name: 'Salvar e ativar' }).click()
    }

    tituloEstrutura(produto: string, versao: number): Locator {
        return this.page.getByText(`Estrutura de ${produto} · v${versao}`)
    }

    async calcularNecessidade(quantidade: string) {
        await this.page.getByLabel('Quantidade a produzir (KG)').fill(quantidade)
        await this.page.getByRole('button', { name: 'Calcular' }).click()
    }

    necessidade(quantidade: string): Locator {
        return this.page.getByRole('cell', { name: quantidade })
    }
}
