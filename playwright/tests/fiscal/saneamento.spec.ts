import { test, expect } from '../../fixtures'
import { sufixo } from '../../support/dados/texto'

// As contagens saem do banco na hora. O CNPJ alfanumérico é conferido em estoque/fornecedores.spec
test.describe('Saneamento cadastral fiscal', () => {
    test('Deve mostrar com o motivo o produto sem NCM e o fornecedor sem CNPJ', async ({ emissaoFiscalPage, produtosApi, fornecedoresApi, fiscalApi, evidencia }) => {
        await test.step('Produto novo sem NCM é recusado', async () => {
            const semNcm = await produtosApi.tentarCriar({ nome: `Sem NCM ${sufixo()}`, ncm: null })
            expect(semNcm.status()).toBe(422)
            expect((await semNcm.json()).message).toContain('NCM')
        })

        await fornecedoresApi.criar({ nome: `Fornecedor sem doc ${sufixo()}`, tipoPessoa: 'PJ' })
        await emissaoFiscalPage.abrir()
        await emissaoFiscalPage.abrirSaneamento()

        await test.step('Só os produtos antigos sem dados fiscais bloqueiam a emissão', async () => {
            // Pela API não dá mais para criar um: a tela tem de concordar com a contagem que a base tiver
            const antigos = await fiscalApi.quantidadeNoSaneamento('PRODUTO_FISCAL')
            await expect(emissaoFiscalPage.grupoSaneamento('Produtos ativos sem dados fiscais').getByText('Bloqueia emissão'))
                .toHaveCount(antigos > 0 ? 1 : 0)
        })

        await test.step('Fornecedor sem CNPJ pede atenção', async () => {
            expect(await fiscalApi.quantidadeNoSaneamento('FORNECEDOR_SEM_DOCUMENTO')).toBeGreaterThan(0)
            await expect(emissaoFiscalPage.grupoSaneamento('Fornecedores sem CPF/CNPJ')).toContainText('Atenção')
            await evidencia('01 - Saneamento cadastral')
        })
    })
})
