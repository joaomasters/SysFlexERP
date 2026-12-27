import type { Page, Locator } from '@playwright/test'
import { escolherProduto } from '../../components/BuscaProduto'
import { OrdemModal } from './OrdemModal'

// PCP: ordens de produção e carga dos centros (OrdensProducaoPage do frontend, rota /industrial/ordens)
export class OrdensPage {
    readonly ordem: OrdemModal

    constructor(private readonly page: Page) {
        this.ordem = new OrdemModal(page)
    }

    async abrir() {
        await this.page.goto('/industrial/ordens')
    }

    async abrirCarga() {
        await this.page.goto('/industrial/ordens?aba=carga')
    }

    /** Datas no formato "2026-12-27". */
    async criar(dados: { produto: string; quantidade: string; inicio: string; fim: string; pedido: string }) {
        await this.page.getByRole('button', { name: 'Nova OP' }).click()
        await escolherProduto(this.page, 'Buscar o produto a fabricar...', dados.produto)
        await this.page.getByLabel(/Quantidade \*/).fill(dados.quantidade)
        await this.page.getByLabel('Início previsto *').fill(dados.inicio)
        await this.page.getByLabel('Fim previsto *').fill(dados.fim)
        await this.page.getByLabel('Pedido do cliente').fill(dados.pedido)
        await this.page.getByRole('button', { name: 'Salvar' }).click()
    }

    async filtrar(situacao: 'Concluídas') {
        await this.page.getByRole('button', { name: situacao }).click()
    }

    // A lista é paginada: busca antes de abrir
    async abrirOrdem(numero: string) {
        await this.page.getByLabel('Buscar ordens').fill(numero)
        await this.linha(numero).getByRole('button', { name: 'Abrir' }).click()
    }

    linha(texto: string): Locator {
        return this.page.getByRole('row').filter({ hasText: texto })
    }

    async verOrdensDoCentro(centro: string) {
        await this.linha(centro).getByRole('button', { name: /Ver OPs/ }).click()
    }
}
