import { FornecedoresApi } from '../api/estoque/fornecedores/FornecedoresApi'
import { InventarioApi } from '../api/estoque/inventario/InventarioApi'
import { ProdutosApi } from '../api/estoque/produtos/ProdutosApi'
import { FornecedoresPage } from '../pages/estoque/FornecedoresPage'
import { InventarioPage } from '../pages/estoque/InventarioPage'
import { ProdutosPage } from '../pages/produtos/ProdutosPage'
import { comLimpeza, test as base } from './comum'

type Fixtures = {
    produtosPage: ProdutosPage
    fornecedoresPage: FornecedoresPage
    inventarioPage: InventarioPage
    produtosApi: ProdutosApi
    fornecedoresApi: FornecedoresApi
    inventarioApi: InventarioApi
}

export const test = base.extend<Fixtures>({
    produtosPage: async ({ page }, use) => use(new ProdutosPage(page)),
    fornecedoresPage: async ({ page }, use) => use(new FornecedoresPage(page)),
    inventarioPage: async ({ page }, use) => use(new InventarioPage(page)),

    produtosApi: async ({ request }, use) => comLimpeza(new ProdutosApi(request), use),
    fornecedoresApi: async ({ request }, use) => comLimpeza(new FornecedoresApi(request), use),
    inventarioApi: async ({ request }, use) => comLimpeza(new InventarioApi(request), use),
})
