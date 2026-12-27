import type { Page, Locator } from '@playwright/test'

// Janela da ordem de produção: materiais, mudança de situação e andamento
export class OrdemModal {
    readonly previaDaEstrutura: Locator
    readonly engenhariaCongelada: Locator
    readonly btnLiberar: Locator
    readonly btnIniciarProducao: Locator
    readonly btnCancelarOp: Locator
    readonly btnConfirmar: Locator
    readonly btnVoltar: Locator
    readonly produzido: Locator
    readonly paradas: Locator

    constructor(private readonly page: Page) {
        this.previaDaEstrutura = page.getByText(/prévia da estrutura ativa/)
        this.engenhariaCongelada = page.getByText('Engenharia congelada')
        this.btnLiberar = page.getByRole('button', { name: 'Liberar para produção' })
        this.btnIniciarProducao = page.getByRole('button', { name: 'Iniciar produção' })
        this.btnCancelarOp = page.getByRole('button', { name: 'Cancelar OP' })
        this.btnConfirmar = page.getByRole('button', { name: 'Confirmar' })
        this.btnVoltar = page.getByRole('button', { name: 'Voltar', exact: true })
        this.produzido = page.getByText('Produzido:')
        this.paradas = page.getByText('Paradas durante a OP')
    }

    material(nome: string): Locator {
        return this.page.getByRole('row').filter({ hasText: nome })
    }

    texto(texto: string): Locator {
        return this.page.getByText(texto)
    }
}
