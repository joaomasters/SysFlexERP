import { test, expect } from '../../fixtures'
import { sufixo } from '../../support/dados/texto'

// Libera os módulos industriais da empresa inteira: por isso é um *.global.spec
test.describe('Estrutura industrial', () => {
    test('Não deve mostrar o menu nem liberar a API para empresa sem indústria', async ({ menu, empresasApi, estruturaApi, evidencia }) => {
        await empresasApi.definirIndustria(false)

        expect((await estruturaApi.listarUnidades()).status()).toBe(403)
        await menu.abrirInicio()
        await expect(menu.link('Estrutura industrial')).toHaveCount(0)
        await evidencia('01 - Menu sem a indústria')
    })

    test('Deve cadastrar unidade, setor e centro de trabalho pela tela', async ({ menu, estruturaIndustrialPage, estruturaApi, evidencia }) => {
        const id = sufixo()
        // O sistema grava os códigos em maiúsculas
        estruturaApi.limparDepois('unidades', `FAB-${id}`)
        estruturaApi.limparDepois('setores', `EXT-${id}`)
        estruturaApi.limparDepois('centros', `CT-${id}`)

        await test.step('Unidade', async () => {
            await menu.abrirInicio()
            await menu.ir('Estrutura industrial')
            await expect(estruturaIndustrialPage.titulo).toBeVisible()
            await estruturaIndustrialPage.cadastrarUnidade({ codigo: `fab-${id}`, nome: `Fábrica ${id}` })
            await estruturaIndustrialPage.buscar(id)
            await expect(estruturaIndustrialPage.cadastrado(`FAB-${id}`)).toBeVisible()
        })

        await test.step('Setor', async () => {
            await estruturaIndustrialPage.irPara('Setores')
            await estruturaIndustrialPage.cadastrarSetor({ unidade: `FAB-${id} · Fábrica ${id}`, codigo: `ext-${id}`, nome: `Extrusão ${id}` })
            await estruturaIndustrialPage.buscar(id)
            await expect(estruturaIndustrialPage.cadastrado(`Extrusão ${id}`)).toBeVisible()
        })

        await test.step('Centro de trabalho', async () => {
            await estruturaIndustrialPage.irPara('Centros de trabalho')
            await estruturaIndustrialPage.cadastrarCentro({
                setor: `Extrusão ${id} (Fábrica ${id})`, codigo: `ct-${id}`, nome: `Prensa ${id}`, custoHora: '180',
            })
            await estruturaIndustrialPage.buscar(id)
            await expect(estruturaIndustrialPage.cadastrado(`Prensa ${id}`)).toBeVisible()
            await evidencia('01 - Centro cadastrado')
        })
    })

    test('Deve pedir os parâmetros do tipo da máquina e recusar valor fora da faixa', async ({ estruturaIndustrialPage, fabrica, estruturaApi, evidencia }) => {
        const { id, unidade, setor, centro } = await fabrica.centro()
        await estruturaApi.criarTipoMaquina({
            codigo: `FORNO-${id}`, nome: `Forno ${id}`, categoria: 'FORNO',
            parametros: [{ codigo: 'TEMP_MAX', nome: 'Temperatura máxima', unidade: '°C', tipoValor: 'NUMERO', minimo: 0, maximo: 650, obrigatorio: true }],
        })
        estruturaApi.limparMaquinaDepois(`F-${id}`)
        const temperatura = estruturaIndustrialPage.campo('Temperatura máxima (°C) *')

        await test.step('Recusar temperatura acima da faixa', async () => {
            await estruturaIndustrialPage.abrirMaquinas()
            await estruturaIndustrialPage.preencherMaquina({
                codigo: `f-${id}`, descricao: `Forno de tarugos ${id}`, tipo: `Forno ${id}`,
                centro: `${centro.nome} (${setor.nome} · ${unidade.nome})`,
            })
            await expect(temperatura).toBeVisible()
            await temperatura.fill('700')
            await estruturaIndustrialPage.btnSalvar.click()
            await expect(estruturaIndustrialPage.aviso(/Temperatura máxima fora da faixa permitida/)).toBeVisible()
            await evidencia('01 - Fora da faixa')
        })

        await test.step('Aceitar dentro da faixa', async () => {
            await temperatura.fill('550')
            await estruturaIndustrialPage.btnSalvar.click()
            await estruturaIndustrialPage.buscar(`F-${id}`)
            await expect(estruturaIndustrialPage.linha(`F-${id}`)).toContainText('Disponível')
        })

        await test.step('Colocar em manutenção aparece no histórico', async () => {
            await estruturaIndustrialPage.abrirOperacao(`F-${id}`)
            await estruturaIndustrialPage.operacaoMaquina.mudarStatus('Em manutenção', 'Troca de resistência')
            await expect(estruturaIndustrialPage.operacaoMaquina.mudancaNoHistorico('Disponível', 'Em manutenção')).toBeVisible()
            await evidencia('02 - Máquina em manutenção')
        })
    })
})
