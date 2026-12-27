import { test, expect } from '../../fixtures'
import { ambiente } from '../../support/ambiente'

test.describe('Cancelar venda já fechada', () => {
    test('Deve devolver o estoque e exigir motivo e senha de administrador', async ({ pdvApi, produtosApi, auditoriaApi }) => {
        const senha = ambiente.senhaAdministrador
        const motivo = 'Venda lançada por engano no teste'
        // O cadastro aceita o estoque inicial: a venda precisa de saldo para baixar
        const produto = await produtosApi.criar({ unidadeMedida: 'UN', estoqueAtual: 10 })
        const estoque = async () => Number((await produtosApi.buscarPorId(produto.id)).estoqueAtual)

        const { id: vendaId } = await pdvApi.abrirVenda()
        const { total } = await pdvApi.adicionarItem(vendaId, produto.id, 2)
        await pdvApi.fecharVendaEmDinheiro(vendaId, total)
        const depoisDaVenda = await estoque()

        await test.step('Recusar motivo curto e senha errada', async () => {
            const semMotivo = await pdvApi.estornarVenda(vendaId, { senha, motivo: 'erro' })
            expect(semMotivo.status()).toBe(422)
            const senhaErrada = await pdvApi.estornarVenda(vendaId, { senha: 'nao-e-a-senha', motivo })
            expect(senhaErrada.ok()).toBeFalsy()
        })

        await test.step('Estornar cancela a venda e devolve o estoque', async () => {
            const estorno = await pdvApi.estornarVenda(vendaId, { senha, motivo })
            expect(estorno.ok(), await estorno.text()).toBeTruthy()
            expect((await estorno.json()).status).toBe('CANCELADA')
            expect(await estoque()).toBeCloseTo(depoisDaVenda + 2, 3)
        })

        await test.step('Recusar o segundo estorno da mesma venda', async () => {
            const deNovo = await pdvApi.estornarVenda(vendaId, { senha, motivo })
            expect(await deNovo.text()).toContain('já está cancelada')
        })

        await test.step('Registrar o estorno na auditoria', async () => {
            const registros = await auditoriaApi.listar({ modulo: 'PDV', acao: 'ESTORNO_VENDA' })
            expect(registros.map(r => r.descricao).join('\n')).toContain(`#${vendaId}`)
        })
    })
})
