import type { Page, Locator } from '@playwright/test'

const ROTULO_CONFIRMAR = {
    'Excluir item?': 'Excluir item',
    'Cancelar esta venda?': 'Cancelar venda',
} as const

// Autorização de administrador para excluir item e cancelar venda (AutorizacaoAdminModal do frontend)
export class AutorizacaoAdminModal {
    readonly janela: Locator
    readonly titulo: Locator
    readonly senha: Locator
    readonly btnConfirmar: Locator

    constructor(page: Page, titulo: keyof typeof ROTULO_CONFIRMAR) {
        this.janela = page.getByRole('dialog', { name: titulo })
        this.titulo = this.janela.getByRole('heading', { name: titulo })
        // O rótulo não é ligado ao campo, e campo de senha não tem papel: usa o autocomplete
        this.senha = this.janela.locator('input[autocomplete="new-password"]')
        this.btnConfirmar = this.janela.getByRole('button', { name: ROTULO_CONFIRMAR[titulo], exact: true })
    }

    /** Digita a senha de um administrador e confirma com Enter, como no caixa. */
    async autorizar(senha: string) {
        await this.senha.fill(senha)
        await this.senha.press('Enter')
    }
}
