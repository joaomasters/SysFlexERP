import { test, expect } from '../../fixtures'

const headers = () => ({ Authorization: `Bearer ${process.env.E2E_TOKEN}` })

test.describe('Cancelar venda já fechada', () => {
    test('Devolve o estoque, sai do caixa e exige motivo e senha de administrador', async ({ request, produtosApi }) => {
        // O cadastro aceita o estoque inicial: a venda precisa de saldo para baixar
        const produto = await produtosApi.criar({ unidadeMedida: 'UN', estoqueAtual: 10 } as Parameters<typeof produtosApi.criar>[0])
        const estoque = async () => (await (await request.get(`/api/estoque/produtos/${produto.id}`, { headers: headers() })).json()).estoqueAtual

        const usuarioId = JSON.parse(Buffer.from(process.env.E2E_TOKEN!.split('.')[1], 'base64url').toString()).usuarioId
        let caixa = await request.get(`/api/pdv/caixa/aberto?operadorId=${usuarioId}`, { headers: headers() })
        if (!caixa.ok()) caixa = await request.post('/api/pdv/caixa/abrir?valorAbertura=100', { headers: headers() })
        const caixaId = (await caixa.json()).id
        const venda = await (await request.post('/api/pdv/vendas/abrir', { headers: headers(), data: { caixaId } })).json()
        await request.post(`/api/pdv/vendas/${venda.id}/itens`, { headers: headers(), data: { produtoId: produto.id, quantidade: 2, tipoEntrada: 'MANUAL' } })
        const aberta = await (await request.get(`/api/pdv/vendas/${venda.id}`, { headers: headers() })).json()
        const fechada = await request.post('/api/pdv/vendas/fechar', {
            headers: headers(), data: { vendaId: venda.id, pagamentos: [{ formaPagamento: 'DINHEIRO', valor: aberta.total }] },
        })
        expect(fechada.ok(), await fechada.text()).toBeTruthy()
        const depoisDaVenda = Number(await estoque())

        const url = `/api/pdv/vendas/${venda.id}/estornar`
        const semMotivo = await request.post(url, { headers: headers(), data: { senha: process.env.E2E_PASSWORD, motivo: 'erro' } })
        expect(semMotivo.status()).toBe(422)
        const senhaErrada = await request.post(url, { headers: headers(), data: { senha: 'nao-e-a-senha', motivo: 'Venda lançada por engano no teste' } })
        expect(senhaErrada.ok()).toBeFalsy()

        const ok = await request.post(url, { headers: headers(), data: { senha: process.env.E2E_PASSWORD, motivo: 'Venda lançada por engano no teste' } })
        expect(ok.ok(), await ok.text()).toBeTruthy()
        expect((await ok.json()).status).toBe('CANCELADA')
        expect(Number(await estoque())).toBeCloseTo(depoisDaVenda + 2, 3)

        const deNovo = await request.post(url, { headers: headers(), data: { senha: process.env.E2E_PASSWORD, motivo: 'Venda lançada por engano no teste' } })
        expect(await deNovo.text()).toContain('já está cancelada')

        const auditoria = await (await request.get('/api/auditoria?modulo=PDV&acao=ESTORNO_VENDA', { headers: headers() })).text()
        expect(auditoria).toContain(`#${venda.id}`)

        await produtosApi.inativar(produto.id)
    })
})
