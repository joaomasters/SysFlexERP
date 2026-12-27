import { test, expect } from '../../fixtures'
import { ambiente } from '../../support/ambiente'
import { sufixo } from '../../support/dados/texto'

test.describe('Integração SysAnalytics: chave de leitura e feed de mudanças', () => {
    test('Deve ler o feed só com a chave criada pela tela e perder o acesso quando ela é revogada', async ({ integracoesPage, integracaoApi, confirmDialog, evidencia }) => {
        const nome = `E2E ${sufixo()}`
        integracaoApi.revogarDepois(nome)

        const chave = await test.step('Criar a chave', async () => {
            await integracoesPage.abrir()
            await integracoesPage.criarChave(nome)
            await expect(integracoesPage.chaveCriada).toHaveValue(new RegExp(`^sfx_${ambiente.empresa}_`))
            const segredo = await integracoesPage.chaveCriada.inputValue()
            await integracoesPage.btnJaGuardei.click()
            await expect(integracoesPage.linha(nome)).toContainText('Ativa')
            // Depois de fechar a janela: a evidência não pode mostrar a chave
            await evidencia('01 - Chave ativa')
            return segredo
        })

        await test.step('Ler a empresa e o feed com a chave', async () => {
            const empresa = await integracaoApi.empresa(chave)
            expect(empresa.ok()).toBeTruthy()
            expect((await empresa.json()).codigo).toBe(ambiente.empresa)

            const { mudancas, cursor } = await integracaoApi.mudancas(chave, 0, 50)
            expect(mudancas.length).toBeGreaterThan(0)
            expect(cursor).toBeGreaterThanOrEqual(mudancas[mudancas.length - 1].seq)
        })

        await test.step('A chave não abre o resto do sistema, nem o login abre a integração', async () => {
            expect((await integracaoApi.produtosComChave(chave)).status()).toBe(401)
            expect((await integracaoApi.empresa()).ok()).toBeFalsy()
        })

        await test.step('Revogar corta o acesso', async () => {
            await integracoesPage.revogar(nome)
            await confirmDialog.confirmarNaJanela(`Revogar a chave "${nome}"?`, 'Revogar')
            await expect(integracoesPage.linha(nome)).toContainText('Revogada')
            expect((await integracaoApi.empresa(chave)).status()).toBe(401)
            await evidencia('02 - Chave revogada')
        })
    })

    test('Deve mostrar no feed a venda fechada e, depois do estorno, a mesma venda cancelada', async ({ integracaoApi, produtosApi, pdvApi }) => {
        const chave = await integracaoApi.criarChave(`E2E feed ${sufixo()}`)
        const { cursorAtual } = await (await integracaoApi.empresa(chave)).json()
        const produto = await produtosApi.criar({ estoqueAtual: 5 })
        const { id: vendaId } = await pdvApi.abrirVenda()
        const { total } = await pdvApi.adicionarItem(vendaId, produto.id)

        const daVenda = async () => {
            const { mudancas } = await integracaoApi.mudancas(chave, cursorAtual, 500)
            return mudancas.filter(m => m.entidade === 'venda' && m.id === vendaId)
        }

        await test.step('Venda fechada entra com os pagamentos', async () => {
            await pdvApi.fecharVendaEmDinheiro(vendaId, total)
            const fechada = await daVenda()
            expect(fechada).toHaveLength(1)
            expect(fechada[0].dados.status).toBe('FECHADA')
            expect(fechada[0].dados.pagamentos?.[0]).toMatchObject({ forma: 'DINHEIRO' })
        })

        await test.step('Estornada, aparece uma vez só, com o estado atual', async () => {
            const estorno = await pdvApi.estornarVenda(vendaId, {
                senha: ambiente.senhaAdministrador, motivo: 'Teste do feed de integração',
            })
            expect(estorno.ok(), await estorno.text()).toBeTruthy()
            const cancelada = await daVenda()
            expect(cancelada).toHaveLength(1)
            expect(cancelada[0].dados.status).toBe('CANCELADA')
        })
    })
})
