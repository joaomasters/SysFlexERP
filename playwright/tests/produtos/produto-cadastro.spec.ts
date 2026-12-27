import { test, expect } from '../../fixtures'
import { faker } from '@faker-js/faker'
import { eanAleatorio } from '../../api/estoque/produtos/ProdutosApi'
import { TIPOS_PRODUTO } from '../../pages/produtos/ProdutoCadastroPage'
import { sufixo } from '../../support/dados/texto'

test.describe('Cadastro de produtos', () => {
    test.beforeEach(async ({ produtosPage }) => {
        await produtosPage.abrir()
    })

    test('Não deve cadastrar um produto com o nome em branco', async ({ produtosPage, evidencia }) => {
        await produtosPage.cadastrar({ nome: ' ', ean13: eanAleatorio(), precoVenda: faker.commerce.price() })

        await expect(produtosPage.cadastro.erro('Informe a descrição do produto.')).toBeVisible()
        await expect(produtosPage.cadastro.titulo('Novo Produto')).toBeVisible()
        await evidencia('01 - Descrição obrigatória')
    })

    test('Deve cadastrar informando só os campos obrigatórios', async ({ produtosPage, produtosApi, toast, evidencia }) => {
        const nome = `${faker.commerce.productName()} ${sufixo(10)}`
        produtosApi.limparDepois(nome)

        await produtosPage.cadastrar({ nome, ean13: eanAleatorio(), precoVenda: faker.commerce.price() })
        await expect(toast.comMensagem('Produto cadastrado!')).toBeVisible()

        await produtosPage.buscar(nome)
        await expect(produtosPage.linha(nome)).toHaveCount(1)
        await evidencia('01 - Produto na listagem')
    })

    test('Não deve permitir dois produtos com o mesmo código de barras', async ({ produtosPage, produtosApi, toast, evidencia }) => {
        const primeiro = await produtosApi.criar()

        await produtosPage.cadastrar({ nome: `Segundo ${sufixo(10)}`, ean13: primeiro.ean13, precoVenda: faker.commerce.price() })

        await expect(toast.comMensagem(`Código de barras ${primeiro.ean13} já cadastrado no produto "${primeiro.nome}".`)).toBeVisible()
        await expect(produtosPage.cadastro.titulo('Novo Produto')).toBeVisible()
        await evidencia('01 - Código de barras repetido')
    })

    test('Deve mostrar todos os tipos e gravar um tipo novo', async ({ produtosPage, produtosApi, toast, evidencia }) => {
        const nome = `Queijo ${sufixo(10)}`
        produtosApi.limparDepois(nome)

        await test.step('Conferir a lista de tipos', async () => {
            await produtosPage.btnNovoProduto.click()
            await expect(produtosPage.cadastro.opcoesTipo).toHaveText(TIPOS_PRODUTO.map(t => t.nome))
        })

        await test.step('Gravar como Frios e Laticínios', async () => {
            await produtosPage.cadastro.preencher({
                nome, ean13: eanAleatorio(), precoVenda: faker.commerce.price(), tipo: 'FRIOS_LATICINIOS',
            })
            await produtosPage.cadastro.salvar()
            await expect(toast.comMensagem('Produto cadastrado!')).toBeVisible()
            await produtosPage.buscar(nome)
            await expect(produtosPage.linha(nome)).toContainText('Frios e Laticínios')
            await evidencia('01 - Produto com o tipo novo')
        })
    })
})

test.describe('Margem', () => {
    test('Deve calcular o preço de venda pela margem digitada, e a margem pelo preço', async ({ produtosPage: { cadastro }, evidencia }) => {
        await test.step('Sem custo não há margem para calcular', async () => {
            await cadastro.abrir()
            await expect(cadastro.margem).toBeDisabled()
        })

        await test.step('Margem de 50% sobre a venda: 10 / (1 - 0,5)', async () => {
            await cadastro.precoCusto.fill('1000') // R$ 10,00: o campo formata a partir dos centavos
            await cadastro.margem.fill('50')
            await expect(cadastro.precoVenda).toHaveValue(/20,00/)
            await evidencia('01 - Preço calculado pela margem')
        })

        await test.step('Margem inválida não mexe no preço', async () => {
            await cadastro.margem.fill('100')
            await expect(cadastro.erro('Use uma margem de 0 a 99,9%.')).toBeVisible()
            await expect(cadastro.precoVenda).toHaveValue(/20,00/)
            await evidencia('02 - Margem inválida')
        })

        await test.step('Mudar o preço atualiza a margem', async () => {
            await cadastro.precoVenda.fill('2500')
            await expect(cadastro.margem).toHaveValue('60,0')
        })
    })
})

test.describe('Informações fiscais e estoque máximo', () => {
    test('Deve gravar a aba fiscal, recarregar na edição e não perder ao editar outro campo', async ({ page, produtosPage: { cadastro }, produtosApi, evidencia }) => {
        const nome = `Fraldinha fiscal ${sufixo(8)}`
        const fiscal = { ncm: '02013000', cest: '1700100', cfop: '5102', origem: '2', csosn: '102' }
        produtosApi.limparDepois(nome)

        const produto = await test.step('Cadastrar com a aba fiscal preenchida', async () => {
            await cadastro.abrir()
            await cadastro.preencher({ nome, ean13: eanAleatorio(), precoVenda: '5990', ...fiscal })
            await cadastro.salvar()
            await expect(page).toHaveURL(/\/produtos$/)
            const criado = await produtosApi.buscarPorNome(nome)
            expect(criado).toMatchObject(fiscal)
            return criado
        })

        await test.step('Na edição os campos voltam preenchidos', async () => {
            await cadastro.abrirEdicao(produto.id)
            await cadastro.abaFiscal.click()
            await expect(cadastro.ncm).toHaveValue(fiscal.ncm)
            await expect(cadastro.cest).toHaveValue(fiscal.cest)
            await expect(cadastro.cfop).toHaveValue(fiscal.cfop)
            await expect(cadastro.origem).toHaveValue(fiscal.origem)
            await expect(cadastro.csosn).toHaveValue(fiscal.csosn)
            await evidencia('01 - Aba fiscal na edição')
        })

        await test.step('Mudar só o preço mantém o fiscal', async () => {
            await cadastro.abaBasico.click()
            await cadastro.precoVenda.fill('6490')
            await cadastro.salvar()
            await expect(page).toHaveURL(/\/produtos$/)
            const editado = await produtosApi.buscarPorId(produto.id)
            expect(editado.precoVenda).toBeCloseTo(64.9, 2)
            expect(editado).toMatchObject(fiscal)
        })
    })

    test('Deve escrever a descrição em maiúsculas e pedir NCM e CSOSN antes de salvar', async ({ produtosPage: { cadastro }, evidencia }) => {
        await cadastro.abrir()
        await cadastro.preencher({ nome: 'picanha maturada', ean13: eanAleatorio(), precoVenda: '4990', semFiscal: true })
        await expect(cadastro.nome).toHaveValue('PICANHA MATURADA')

        await cadastro.salvar()
        await expect(cadastro.abaFiscal).toHaveAttribute('aria-selected', 'true')
        await expect(cadastro.erro('Informe o NCM.')).toBeVisible()
        await expect(cadastro.erro('Selecione o CSOSN.')).toBeVisible()
        await expect(cadastro.cfop).toHaveValue('5102')
        await evidencia('01 - Campos fiscais obrigatórios')
    })

    test('Deve gravar a descrição em maiúsculas e recusar produto sem NCM', async ({ produtosApi }) => {
        const nome = `biju de tapioca ${sufixo()}`
        const produto = await produtosApi.criar({ nome, tipoProduto: 'MERCEARIA', precoVenda: 17 })
        expect(produto.nome).toBe(nome.toUpperCase())

        const semNcm = await produtosApi.tentarCriar({ ncm: null })
        expect(semNcm.status()).toBe(422)
        expect((await semNcm.json()).message).toContain('NCM')
    })

    test('Deve gravar e devolver o estoque máximo, e recusar máximo menor que o mínimo', async ({ produtosApi }) => {
        const produto = await produtosApi.criar({ unidadeMedida: 'KG', tipoProduto: 'CORTE', estoqueMinimo: 5, estoqueMaximo: 40 })
        expect(produto.estoqueMaximo).toBe(40)
        expect(produto.origem).toBe('0')

        const menor = await produtosApi.tentarCriar({ unidadeMedida: 'KG', tipoProduto: 'CORTE', estoqueMinimo: 5, estoqueMaximo: 2 })
        expect(menor.status()).toBe(422)
        expect((await menor.json()).message).toContain('estoque máximo')
    })

    test('Não deve aceitar formatos fiscais inválidos, com uma mensagem por campo', async ({ produtosApi }) => {
        const resposta = await produtosApi.tentarCriar({ ncm: '123', cest: '12', cfop: '9999', origem: '9', csosn: '104' })
        expect(resposta.status()).toBe(400)
        expect(await resposta.json()).toMatchObject({
            ncm: 'O NCM deve ter 8 dígitos.',
            cest: 'O CEST deve ter 7 dígitos.',
            cfop: 'Informe um CFOP válido (4 dígitos).',
            origem: 'Origem da mercadoria inválida.',
            csosn: 'CSOSN inválido.',
        })
    })
})
