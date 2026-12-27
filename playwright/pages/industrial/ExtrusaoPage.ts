import type { Page, Locator } from '@playwright/test'
import { escolherProduto } from '../../components/BuscaProduto'

type Aba = 'Ligas' | 'Lotes de matéria-prima'

// Ligas e lotes de matéria-prima (ExtrusaoPage do frontend, rota /industrial/extrusao)
export class ExtrusaoPage {
    readonly btnConfirmar: Locator

    constructor(private readonly page: Page) {
        this.btnConfirmar = page.getByRole('button', { name: 'Confirmar' })
    }

    async irPara(aba: Aba) {
        await this.page.getByRole('button', { name: aba }).click()
    }

    ligaCadastrada(codigo: string): Locator {
        return this.page.getByRole('cell', { name: codigo })
    }

    async cadastrarLiga(dados: { codigo: string; descricao: string; elemento: string; minimo: string; maximo: string }) {
        await this.page.getByRole('button', { name: 'Nova liga' }).click()
        await this.page.getByLabel('Código *').fill(dados.codigo)
        await this.page.getByLabel('Descrição *').fill(dados.descricao)
        await this.page.getByLabel('Elemento 1', { exact: true }).fill(dados.elemento)
        await this.page.getByLabel('Mínimo do elemento 1').fill(dados.minimo)
        await this.page.getByLabel('Máximo do elemento 1').fill(dados.maximo)
        await this.salvar()
    }

    async receberLote(dados: { material: string; numero: string; liga: string; quantidade: string; mg: string }) {
        await this.page.getByRole('button', { name: 'Receber lote' }).click()
        await escolherProduto(this.page, 'Tarugo, lingote...', dados.material)
        await this.page.getByLabel('Número do lote / corrida *').fill(dados.numero)
        await this.page.getByLabel('Liga *').selectOption({ label: dados.liga })
        await this.page.getByLabel('Quantidade *').fill(dados.quantidade)
        await this.page.getByLabel('Mg', { exact: true }).fill(dados.mg)
        await this.salvar()
    }

    lote(numero: string): Locator {
        return this.page.getByRole('row').filter({ hasText: numero })
    }

    btnLiberar(numeroLote: string): Locator {
        return this.lote(numeroLote).getByRole('button', { name: 'Liberar' })
    }

    async filtrarLiberados() {
        await this.page.getByRole('button', { name: 'Liberados' }).click()
    }

    private async salvar() {
        await this.page.getByRole('button', { name: 'Salvar' }).click()
    }
}
