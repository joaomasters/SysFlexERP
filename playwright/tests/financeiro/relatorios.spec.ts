import { test, expect } from '../../fixtures'
import { dataISO, diasAtras } from '../../support/dados/datas'

// Os dados de demonstração têm vendas nos últimos 30 dias: o período as cobre
const periodo = { inicio: diasAtras(40), fim: dataISO() }

test.describe('Relatórios de indicadores', () => {
    const relatorios = [
        ['horarios', 'Vendas por horário e dia da semana'],
        ['curva-abc', 'Curva ABC de produtos'],
        ['margem-tipo', 'Margem por tipo de produto'],
        ['operadores', 'Vendas por operador'],
        ['fechamentos-caixa', 'Fechamentos de caixa (sobras e faltas)'],
        ['inadimplencia', 'Contas a receber — inadimplência'],
    ] as const

    for (const [relatorio, titulo] of relatorios) {
        test(`Deve abrir o relatório ${titulo}`, async ({ relatoriosPage, evidencia }) => {
            await relatoriosPage.abrir(relatorio)
            await expect(relatoriosPage.titulo(titulo)).toBeVisible()
            await expect(relatoriosPage.erro).toHaveCount(0)
            await evidencia('01 - Relatório aberto')
        })
    }

    test('Deve comparar o desempenho com o período anterior', async ({ relatoriosPage, evidencia }) => {
        await relatoriosPage.abrir('desempenho')
        await expect(relatoriosPage.comparacoes).not.toHaveCount(0)
        await evidencia('01 - Comparação com o período anterior')
    })

    test('Deve somar 100% na curva ABC e começar pela classe A', async ({ relatoriosApi }) => {
        const abc = await relatoriosApi.curvaAbc(periodo)
        expect(abc.length).toBeGreaterThan(0)
        expect(abc[0].classe).toBe('A')
        expect(Math.round(abc[abc.length - 1].acumulado)).toBe(100)
    })

    test('Deve trazer as 24 horas e os 7 dias no relatório de horários', async ({ relatoriosApi }) => {
        const { porHora, porDiaSemana } = await relatoriosApi.horarios(periodo)
        expect(porHora).toHaveLength(24)
        expect(porDiaSemana).toHaveLength(7)
    })
})
