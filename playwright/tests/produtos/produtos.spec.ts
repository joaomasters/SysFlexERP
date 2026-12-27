import { test, expect } from '../../fixtures'
import { faker } from '@faker-js/faker'
import { etiquetaBalanca } from '../../support/dados/etiquetaBalanca'
import { sufixo } from '../../support/dados/texto'

test.describe('Busca de produtos', () => {
    test('Deve achar pelo nome sem acento', async ({ produtosApi, produtosPage, evidencia }) => {
        const codigo = sufixo(8)
        const produto = await produtosApi.criar({ nome: `Limão Taiti ${codigo}` })

        await produtosPage.abrir()
        await produtosPage.buscar(`limao taiti ${codigo}`)
        await expect(produtosPage.linha(produto.nome)).toHaveCount(1)
        await evidencia('01 - Produto encontrado')
    })

    test('Deve achar pelo código interno', async ({ produtosApi, produtosPage, evidencia }) => {
        const produto = await produtosApi.criar()

        await produtosPage.abrir()
        await produtosPage.buscar(produto.codigoInterno)
        await expect(produtosPage.linha(produto.nome)).toHaveCount(1)
        await evidencia('01 - Produto encontrado')
    })

    test('Deve achar pelo código de barras completo e pelo início dele', async ({ produtosApi, produtosPage, evidencia }) => {
        const produto = await produtosApi.criar()
        await produtosPage.abrir()

        await produtosPage.buscar(produto.ean13)
        await expect(produtosPage.linha(produto.nome)).toHaveCount(1)

        await produtosPage.buscar(produto.ean13.slice(0, 11))
        await expect(produtosPage.linha(produto.nome)).toHaveCount(1)
        await evidencia('01 - Encontrado pelo início do código')
    })

    test('Deve avisar quando nenhum produto é encontrado', async ({ produtosPage, evidencia }) => {
        await produtosPage.abrir()
        await produtosPage.buscar('0000000000000')
        await expect(produtosPage.nenhumEncontrado('0000000000000')).toBeVisible()
        await evidencia('01 - Nenhum produto encontrado')
    })

    test('Deve achar com o leitor, e o segundo código bipado substitui o primeiro', async ({ produtosApi, produtosPage, evidencia }) => {
        const primeiro = await produtosApi.criar({ nome: `Bipado A ${sufixo(10)}` })
        const segundo = await produtosApi.criar({ nome: `Bipado B ${sufixo(10)}` })

        await test.step('Com o foco fora do campo, o leitor preenche a busca', async () => {
            await produtosPage.abrir()
            // Bipar só com a lista carregada: renderizar a tabela no meio da leitura atrasa as teclas
            await expect(produtosPage.tabela).toBeVisible()
            await produtosPage.titulo.click()
            await produtosPage.bipar(primeiro.ean13)
            await expect(produtosPage.busca).toHaveValue(primeiro.ean13)
            await expect(produtosPage.linha(primeiro.nome)).toHaveCount(1)
            await expect(produtosPage.linha(segundo.nome)).toHaveCount(0)
            await evidencia('01 - Primeiro código bipado')
        })

        await test.step('Com o foco no campo, o segundo código substitui o primeiro', async () => {
            await expect(produtosPage.busca).toBeFocused()
            await produtosPage.bipar(segundo.ean13)
            await expect(produtosPage.busca).toHaveValue(segundo.ean13)
            await expect(produtosPage.linha(segundo.nome)).toHaveCount(1)
            await expect(produtosPage.linha(primeiro.nome)).toHaveCount(0)
            await evidencia('02 - Segundo código bipado')
        })
    })

    test('Deve achar produto de balança pela etiqueta', async ({ produtosApi, produtosPage, evidencia }) => {
        const codigoBalanca = faker.number.int({ min: 100_000, max: 899_999 })
        const produto = await produtosApi.criar({
            nome: `Pesado ${sufixo(10)}`, unidadeMedida: 'KG', tipoProduto: 'CORTE', codigoBalanca,
        })

        await produtosPage.abrir()
        await produtosPage.buscar(etiquetaBalanca(codigoBalanca, 12.34))
        await expect(produtosPage.linha(produto.nome)).toHaveCount(1)
        await evidencia('01 - Encontrado pela etiqueta')
    })
})

test.describe('Relatório de estoque', () => {
    test('Deve abrir, filtrar por tipo e buscar por código de barras', async ({ produtosApi, produtosPage, evidencia }) => {
        const { relatorio } = produtosPage
        const higiene = await produtosApi.criar({ nome: `Sabonete ${sufixo(10)}`, tipoProduto: 'HIGIENE' })
        const limpeza = await produtosApi.criar({ nome: `Detergente ${sufixo(10)}`, tipoProduto: 'LIMPEZA' })

        await test.step('Abrir o relatório', async () => {
            await produtosPage.abrir()
            await produtosPage.abrirRelatorio()
            await expect(relatorio.linha(higiene.nome)).toContainText('Higiene')
        })

        await test.step('Filtrar por Limpeza', async () => {
            await relatorio.filtrarPorTipo('LIMPEZA')
            await expect(relatorio.linha(limpeza.nome)).toHaveCount(1)
            await expect(relatorio.linha(higiene.nome)).toHaveCount(0)
            await evidencia('01 - Filtrado por tipo')
        })

        await test.step('Buscar pelo código de barras', async () => {
            await relatorio.filtrarPorTipo('')
            await relatorio.buscar(higiene.ean13)
            await expect(relatorio.linha(higiene.nome)).toHaveCount(1)
            await expect(relatorio.linha(limpeza.nome)).toHaveCount(0)
            await evidencia('02 - Buscado pelo código de barras')
        })

        await test.step('Fechar', async () => {
            await relatorio.fechar()
            await expect(relatorio.titulo).toBeHidden()
        })
    })
})

test.describe('Inativação de produto', () => {
    test('Deve inativar um produto pela listagem', async ({ produtosApi, produtosPage, confirmDialog, toast, evidencia }) => {
        const produto = await produtosApi.criar()

        await test.step('Pedir a inativação mostra a confirmação', async () => {
            await produtosPage.abrir()
            await produtosPage.inativar(produto.nome)
            await expect(confirmDialog.titulo('Inativar produto?')).toBeVisible()
            await expect(confirmDialog.mensagem(`"${produto.nome}" deixará de aparecer nas vendas e listagens ativas.`)).toBeVisible()
            await evidencia('01 - Confirmação')
        })

        await test.step('Confirmar tira o produto da lista', async () => {
            await confirmDialog.confirmar('Inativar')
            await expect(toast.comMensagem('Produto inativado')).toBeVisible()
            await expect(produtosPage.linha(produto.nome)).toHaveCount(0)
            await evidencia('02 - Produto fora da lista')
        })
    })
})

test.describe('Planilha fiscal (SUPER_ADMIN)', () => {
    test('Deve mostrar a prévia da planilha, aplicar e atualizar o produto', async ({ produtosApi, produtosPage, evidencia }) => {
        const { planilhaFiscal } = produtosPage
        const produto = await produtosApi.criar({ unidadeMedida: 'KG', tipoProduto: 'CORTE' })

        await test.step('Enviar o arquivo mostra o que vai mudar e o que não foi achado', async () => {
            await produtosPage.abrir()
            await produtosPage.btnPlanilhaFiscal.click()
            await planilhaFiscal.enviarCsv([
                'codigo_interno;codigo_barras;descricao;ncm;cest;cfop;origem;csosn',
                `${produto.codigoInterno};;linguiça toscana;1601.00.00;;;;500`,
                'NAO-EXISTE-XYZ;;;02013000;;;;',
            ])
            await expect(planilhaFiscal.aviso('NCM → 16010000')).toBeVisible()
            await expect(planilhaFiscal.aviso('Produto não encontrado.')).toBeVisible()
            await evidencia('01 - Prévia da planilha')
        })

        await test.step('Aplicar atualiza só o que veio preenchido', async () => {
            await planilhaFiscal.aplicar(1)
            await expect(planilhaFiscal.aviso('1 produto(s) atualizado(s).')).toBeVisible()
            expect(await produtosApi.buscarPorId(produto.id)).toMatchObject({
                nome: 'LINGUIÇA TOSCANA', ncm: '16010000', csosn: '500', cfop: '5102',
            })
            await evidencia('02 - Planilha aplicada')
        })
    })
})
