import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Layout from './shared/components/ui/Layout'
import PrivateRoute from './shared/components/ui/PrivateRoute'
import LoginPage from './modules/auth/LoginPage'
import PDVPage from './modules/pdv/PDVPage'
import SangriaPage from './modules/pdv/SangriaPage'
import ComandasFisicasPage from './modules/pdv/ComandasFisicasPage'
import ProdutosPage from './modules/produtos/ProdutosPage'
import ProdutoCadastroPage from './modules/produtos/ProdutoCadastroPage'
import FornecedoresPage from './modules/estoque/FornecedoresPage'
import DesossaPage from './modules/estoque/DesossaPage'
import InventarioPage from './modules/estoque/InventarioPage'
import PerdasPage from './modules/estoque/PerdasPage'
import ValidadePage from './modules/estoque/ValidadePage'
import FaturamentoPage from './modules/financeiro/FaturamentoPage'
import ClientesPage from './modules/financeiro/ClientesPage'
import ContasReceberPage from './modules/financeiro/ContasReceberPage'
import ContasPagarPage from './modules/financeiro/ContasPagarPage'
import DrePage from './modules/financeiro/DrePage'
import RelatoriosPage from './modules/financeiro/RelatoriosPage'
import ComissoesPage from './modules/comissao/ComissoesPage'
import CargaBalancaPage from './modules/balanca/CargaBalancaPage'
import RecebimentoPage from './modules/estoque/RecebimentoPage'
import FichasDesossaPage from './modules/estoque/FichasDesossaPage'
import NotaFiscalPage from './modules/fiscal/NotaFiscalPage'
import EmissaoFiscalPage from './modules/fiscal/EmissaoFiscalPage'
import EstruturaIndustrialPage from './modules/industrial/EstruturaIndustrialPage'
import EngenhariaPage from './modules/industrial/EngenhariaPage'
import OrdensProducaoPage from './modules/industrial/OrdensProducaoPage'
import ChaoDeFabricaPage from './modules/industrial/ChaoDeFabricaPage'
import ExtrusaoPage from './modules/industrial/ExtrusaoPage'
import QualidadePage from './modules/industrial/QualidadePage'
import ExpedicaoPage from './modules/industrial/ExpedicaoPage'
import GestaoPage from './modules/industrial/GestaoPage'
import UsuariosPage from './modules/acesso/UsuariosPage'
import IntegracoesPage from './modules/acesso/IntegracoesPage'
import AuditoriaPage from './modules/acesso/AuditoriaPage'
import PerfisPage from './modules/acesso/PerfisPage'
import TenantsPage from './modules/acesso/TenantsPage'
import MaquininhasPage from './modules/pagamento/MaquininhasPage'
import ComprovantePage from './modules/acesso/ComprovantePage'
import ManutencaoPage from './modules/acesso/ManutencaoPage'
import ConsultaSqlPage from './modules/acesso/ConsultaSqlPage'
import HomePage from './modules/home/HomePage'
import JarvisPage from './modules/jarvis/JarvisPage'

// Produtos saiu de /estoque/produtos: mantém favoritos e links antigos funcionando.
function RedirecionarProdutos() {
  const { pathname, search } = useLocation()
  return <Navigate to={pathname.replace(/^\/estoque\/produtos/, '/produtos') + search} replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Rota pública */}
        <Route path="/login" element={<LoginPage />} />

        {/* PDV sem sidebar (autenticado mas sem Layout) */}
        <Route element={<PrivateRoute />}>
          <Route path="/pdv" element={<PDVPage />} />
          <Route path="/jarvis" element={<JarvisPage />} />
        </Route>

        {/* Back-office: autenticado + Layout com sidebar */}
        <Route element={<PrivateRoute />}>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="/inicio" element={<HomePage />} />
            <Route path="/pdv/sangria"               element={<SangriaPage />} />
            <Route path="/pdv/comandas-fisicas"      element={<ComandasFisicasPage />} />
            <Route path="/produtos"                  element={<ProdutosPage />} />
            <Route path="/produtos/novo"             element={<ProdutoCadastroPage />} />
            <Route path="/produtos/:id/editar"       element={<ProdutoCadastroPage />} />
            <Route path="/estoque/produtos/*"        element={<RedirecionarProdutos />} />
            <Route path="/estoque/fornecedores"      element={<FornecedoresPage />} />
            <Route path="/estoque/desossa"           element={<DesossaPage />} />
            <Route path="/estoque/inventario"        element={<InventarioPage />} />
            <Route path="/estoque/perdas"            element={<PerdasPage />} />
            <Route path="/estoque/validade"          element={<ValidadePage />} />
            <Route path="/estoque/recebimento"         element={<RecebimentoPage />} />
            <Route path="/estoque/fichas-desossa"     element={<FichasDesossaPage />} />
            <Route path="/fiscal/notas"              element={<NotaFiscalPage />} />
            <Route path="/fiscal/emissao"            element={<EmissaoFiscalPage />} />
            <Route path="/industrial/estrutura"      element={<EstruturaIndustrialPage />} />
            <Route path="/industrial/engenharia"     element={<EngenhariaPage />} />
            <Route path="/industrial/ordens"         element={<OrdensProducaoPage />} />
            <Route path="/industrial/chao"           element={<ChaoDeFabricaPage />} />
            <Route path="/industrial/extrusao"       element={<ExtrusaoPage />} />
            <Route path="/industrial/qualidade"      element={<QualidadePage />} />
            <Route path="/industrial/expedicao"      element={<ExpedicaoPage />} />
            <Route path="/industrial/gestao"         element={<GestaoPage />} />
            <Route path="/financeiro/clientes"       element={<ClientesPage />} />
            <Route path="/financeiro/faturamento"    element={<FaturamentoPage />} />
            <Route path="/financeiro/contas-receber" element={<ContasReceberPage />} />
            <Route path="/financeiro/contas-pagar"   element={<ContasPagarPage />} />
            <Route path="/financeiro/dre"            element={<DrePage />} />
            <Route path="/financeiro/relatorios"     element={<RelatoriosPage />} />
            <Route path="/financeiro/comissoes"      element={<ComissoesPage />} />
            <Route path="/balanca"                   element={<CargaBalancaPage />} />
            <Route path="/acesso/usuarios"           element={<UsuariosPage />} />
            <Route path="/acesso/integracoes"        element={<IntegracoesPage />} />
            <Route path="/acesso/auditoria"          element={<AuditoriaPage />} />
            <Route path="/acesso/perfis"             element={<PerfisPage />} />
            <Route path="/acesso/empresas"           element={<TenantsPage />} />
            <Route path="/acesso/maquininhas"        element={<MaquininhasPage />} />
            <Route path="/acesso/comprovante"        element={<ComprovantePage />} />
            <Route path="/acesso/manutencao"         element={<ManutencaoPage />} />
            <Route path="/acesso/consulta-sql"       element={<ConsultaSqlPage />} />
          </Route>
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/inicio" replace />} />
      </Routes>
    </BrowserRouter>
  )
}