import type { Page, Locator } from '@playwright/test'
import { janela } from '../../components/janela'
import { ApontamentoAberto } from './ApontamentoAberto'

// Tela de tablet do operador (ChaoDeFabricaPage do frontend, rota /industrial/chao)
export class ChaoDeFabricaPage {
    readonly apontamento: ApontamentoAberto

    constructor(private readonly page: Page) {
        this.apontamento = new ApontamentoAberto(page)
    }

    async abrir() {
        await this.page.goto('/industrial/chao')
    }

    async escolherCentro(centro: { codigo: string; nome: string }) {
        await this.page.getByLabel('Centro de trabalho').selectOption({ label: `${centro.codigo} · ${centro.nome}` })
    }

    // O cartão não tem papel nem nome acessível: é o quadro mais interno com o número da OP e o botão Iniciar
    operacaoDaOp(numeroOp: string): Locator {
        return this.page.locator('div', { hasText: numeroOp })
            .filter({ has: this.page.getByRole('button', { name: 'Iniciar' }) })
            .last()
    }

    /** A única máquina livre do tipo já vem escolhida na janela. */
    async iniciar(numeroOp: string) {
        await this.operacaoDaOp(numeroOp).getByRole('button', { name: 'Iniciar' }).click()
        await janela(this.page, new RegExp(`^Iniciar ${numeroOp}`)).getByRole('button', { name: 'Iniciar' }).click()
    }

    aviso(texto: string | RegExp): Locator {
        return this.page.getByText(texto)
    }
}
