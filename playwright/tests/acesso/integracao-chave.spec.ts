import { test, expect } from '../../fixtures'

const auth = () => ({ Authorization: `Bearer ${process.env.E2E_TOKEN}` })

test.describe('Integração SysAnalytics: chave de leitura e feed de mudanças', () => {
    test('Cria a chave pela tela, lê o feed só com ela e, revogada, perde o acesso', async ({ page, request }) => {
        const nome = `E2E ${Date.now()}`
        await page.goto('/acesso/integracoes')
        await page.getByLabel('Nome da chave').fill(nome)
        await page.getByRole('button', { name: 'Criar chave' }).click()
        const campo = page.getByLabel('Chave de integração')
        await expect(campo).toHaveValue(/^sfx_001_/)
        const chave = await campo.inputValue()
        await page.getByRole('button', { name: 'Já guardei' }).click()
        await expect(page.getByRole('row', { name: new RegExp(nome) })).toContainText('Ativa')

        const comChave = { Authorization: `Bearer ${chave}` }
        const empresa = await request.get('/api/integracao/v1/empresa', { headers: comChave })
        expect(empresa.ok()).toBeTruthy()
        expect((await empresa.json()).codigo).toBe('001')

        const feed = await (await request.get('/api/integracao/v1/mudancas?depois=0&limite=50', { headers: comChave })).json()
        expect(feed.mudancas.length).toBeGreaterThan(0)
        expect(feed.cursor).toBeGreaterThanOrEqual(feed.mudancas[feed.mudancas.length - 1].seq)

        // a chave não serve para mais nada; o login do usuário não serve na API de integração
        expect((await request.get('/api/estoque/produtos', { headers: comChave })).status()).toBe(401)
        expect((await request.get('/api/integracao/v1/empresa', { headers: auth() })).ok()).toBeFalsy()

        await page.getByRole('row', { name: new RegExp(nome) }).getByRole('button', { name: 'Revogar' }).click()
        await page.getByRole('button', { name: 'Revogar', exact: true }).last().click()
        await expect(page.getByRole('row', { name: new RegExp(nome) })).toContainText('Revogada')
        expect((await request.get('/api/integracao/v1/empresa', { headers: comChave })).status()).toBe(401)
    })

    test('Venda fechada entra no feed com pagamentos; cancelada volta como cancelada', async ({ request, produtosApi }) => {
        const criada = await (await request.post('/api/integracao/chaves', { headers: auth(), data: { nome: `E2E feed ${Date.now()}` } })).json()
        const comChave = { Authorization: `Bearer ${criada.segredo}` }
        const cursor = (await (await request.get('/api/integracao/v1/empresa', { headers: comChave })).json()).cursorAtual

        const produto = await produtosApi.criar({ unidadeMedida: 'UN', estoqueAtual: 5 } as Parameters<typeof produtosApi.criar>[0])
        const usuarioId = JSON.parse(Buffer.from(process.env.E2E_TOKEN!.split('.')[1], 'base64url').toString()).usuarioId
        let caixa = await request.get(`/api/pdv/caixa/aberto?operadorId=${usuarioId}`, { headers: auth() })
        if (!caixa.ok()) caixa = await request.post('/api/pdv/caixa/abrir?valorAbertura=100', { headers: auth() })
        const venda = await (await request.post('/api/pdv/vendas/abrir', { headers: auth(), data: { caixaId: (await caixa.json()).id } })).json()
        await request.post(`/api/pdv/vendas/${venda.id}/itens`, { headers: auth(), data: { produtoId: produto.id, quantidade: 1, tipoEntrada: 'MANUAL' } })
        const total = (await (await request.get(`/api/pdv/vendas/${venda.id}`, { headers: auth() })).json()).total
        expect((await request.post('/api/pdv/vendas/fechar', {
            headers: auth(), data: { vendaId: venda.id, pagamentos: [{ formaPagamento: 'DINHEIRO', valor: total }] },
        })).ok()).toBeTruthy()

        const daVenda = async () => {
            const f = await (await request.get(`/api/integracao/v1/mudancas?depois=${cursor}&limite=500`, { headers: comChave })).json()
            return f.mudancas.filter((m: { entidade: string; id: number }) => m.entidade === 'venda' && m.id === venda.id)
        }
        const fechada = await daVenda()
        expect(fechada).toHaveLength(1)
        expect(fechada[0].dados.status).toBe('FECHADA')
        expect(fechada[0].dados.pagamentos[0]).toMatchObject({ forma: 'DINHEIRO' })

        await request.post(`/api/pdv/vendas/${venda.id}/estornar`, {
            headers: auth(), data: { senha: process.env.E2E_PASSWORD, motivo: 'Teste do feed de integracao' },
        })
        const cancelada = await daVenda()
        expect(cancelada).toHaveLength(1)   // a mesma venda aparece uma vez, com o estado atual
        expect(cancelada[0].dados.status).toBe('CANCELADA')

        await request.delete(`/api/integracao/chaves/${criada.chave.id}`, { headers: auth() })
        await produtosApi.inativar(produto.id)
    })
})
