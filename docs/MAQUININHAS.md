# Maquininhas de cartão: guia de configuração

Este guia mostra como ligar as maquininhas **Stone**, **Mercado Pago** e **Sicredi** ao PDV do SysFlex.
Toda a configuração é feita **por empresa** na tela **Administração → Maquininhas** (`/acesso/maquininhas`).
O acesso a essa tela é controlado pela permissão `MAQUININHAS`: SUPER_ADMIN e ADMIN têm acesso por padrão.

---

## 1. Antes de tudo: chave de criptografia (uma vez, no servidor)

Os tokens e chaves das adquirentes ficam criptografados no banco de dados (AES-256-GCM).
Defina esta variável de ambiente no backend (no Railway: *Variables*):

```
PAGAMENTO_CRIPTO_CHAVE=<texto longo e aleatório>
```

Para gerar um valor: `openssl rand -base64 32`

- Sem essa variável, o sistema funciona normalmente, mas **não deixa salvar credenciais**. A tela mostra um aviso vermelho.
- **Não troque a chave depois de cadastrar credenciais.** As credenciais já salvas ficariam ilegíveis e seria preciso cadastrá-las de novo.
- Guarde a chave num cofre de senhas. Ela vale para todas as empresas.

---

## 2. Os três modos de integração

Cada maquininha é cadastrada com um modo de integração:

| Modo | Como funciona | Precisa instalar algo no caixa? | Disponível para |
|---|---|---|---|
| **API em nuvem** | O servidor envia a cobrança pela internet e a maquininha "acorda" pedindo o cartão. O PDV acompanha até aprovar ou negar. | Não | Mercado Pago (Point), Stone (Stone Connect), Veloce Smart TEF (ex.: Máquina Smart Sicredi) |
| **Agente local (TEF)** | O navegador do caixa chama um programa TEF instalado no computador, ligado à maquininha. | Sim, o agente TEF (ver seção 6) | Stone, Sicredi, Mercado Pago |
| **Manual** | Maquininha não integrada: o operador digita o valor nela e informa NSU e autorização no PDV. | Não | Todas |

Em todos os modos, a cobrança fica registrada na tabela `transacao_terminal`. A venda só fecha com cartão "integrado" se a transação estiver **APROVADA** e bater com a venda, o tipo (débito/crédito) e o valor.

---

## 3. Mercado Pago (Point Smart / Point Pro), API em nuvem

1. **Credenciais.** Entre em <https://www.mercadopago.com.br/developers/panel/app>, crie ou abra a aplicação e vá em *Credenciais de produção*. Copie o **Access Token** (`APP_USR-...`). Para testes, use o de teste (`TEST-...`).
2. No SysFlex, abra **Maquininhas → Mercado Pago → Configurar**:
   - marque **Adquirente ativa**;
   - escolha o ambiente (Sandbox ou Produção);
   - cole o **Access Token**;
   - salve e clique em **Testar conexão**. O teste mostra o apelido da conta.
3. **Vincule a Point à conta.** Pelo app do Mercado Pago, a maquininha precisa estar na mesma conta do token.
4. Clique em **Dispositivos**. As Points da conta aparecem na lista.
   - Se uma Point não estiver em **Modo PDV**, clique em **Ativar modo PDV**. Reinicie a maquininha se ela não mudar sozinha.
   - Clique em **Cadastrar** na Point desejada. O formulário abre com o `device_id` preenchido (ex.: `PAX_A910__SMARTPOS1234567`). Dê um nome, como "Caixa 1 — Mercado Pago", e salve.
5. **Webhook (recomendado).** No painel do Mercado Pago, em *Suas integrações → Webhooks*:
   - cole a URL que aparece no fim da tela de Maquininhas: `https://<seu-domínio>/api/pagamento/webhook/mercadopago?tenant=<código>`;
   - marque os eventos **Pagamentos** e **Integrações Point**;
   - copie a **Assinatura secreta**, volte ao SysFlex e cole no campo *Assinatura secreta do webhook*. A partir daí, notificações sem assinatura válida são recusadas.

O mesmo Access Token passa a ser usado pelo **PIX** do PDV dessa empresa. A variável `MP_ACCESS_TOKEN` do servidor continua valendo como reserva para empresas sem token cadastrado.

---

## 4. Stone

A Stone tem dois caminhos. Qual deles vale para você depende do que for contratado com a Stone.

### 4a. Stone Connect, API em nuvem (POS Android)

1. Peça ao seu gerente Stone a **habilitação do Stone Connect** e a **Secret Key** da conta (`sk_...` em produção, `sk_test_...` em sandbox).
2. Em **Maquininhas → Stone → Configurar**: marque Ativa, cole a Secret Key, salve e use **Testar conexão**.
3. Cadastre a maquininha em modo **API em nuvem**, informando o **número de série** da POS (etiqueta atrás do aparelho).
4. Webhook (opcional): no painel da Stone/Pagar.me, cadastre `https://<seu-domínio>/api/pagamento/webhook/stone?tenant=<código>` com os eventos de pedido (`order.*`).

> ⚠️ **Homologação:** a integração usa a API de pedidos da Stone (core v5) com `poi_payment_settings`. Antes de usar em produção, faça uma venda de teste em sandbox com o time da Stone. Se o plano exigir algum campo a mais, todo o pedido é montado num único método: `StoneConnectProvedor.montarPedido()`.

### 4b. Stone via TEF no computador

Se a Stone fornecer um TEF instalado no computador (maquininha ligada por USB ou Bluetooth), cadastre a maquininha em modo **Agente local** e siga a seção 6.

---

## 5. Sicredi

A Sicredi **não oferece API em nuvem própria**. Há três caminhos:

- **Máquina Smart (Ingenico Axium DX8000) com o app Smart TEF da Veloce:** integração em nuvem, sem instalar nada no caixa. Veja a seção 5a.
- **Pinpad USB (ex.: Gertec PPC940) com SiTef:** o pinpad liga no computador do caixa e cobra pelo **SysFlex Agente TEF** + CliSiTef. Veja a seção 5b.
- **Manual:** cadastre em modo **Manual**. O operador passa o cartão na maquininha e informa NSU e autorização no PDV.

Em **Maquininhas → Sicredi → Configurar**, basta marcar como ativa e, se quiser, preencher o código do estabelecimento (campo informativo).

### 5a. Máquina Smart Sicredi via Veloce Smart TEF (API em nuvem)

O app **Smart TEF** (Cloudpar/Veloce) fica aberto na maquininha em "Aguardando pagamento". O SysFlex manda a cobrança para a API da Veloce, a maquininha pede o cartão e paga pelo **M-SiTef** da Sicredi.

**Na maquininha:**
1. Na loja de aplicativos da máquina, instale o **M-SiTef** e o **Smart TEF**.
2. Em **Informações do TEF**, faça o **Cadastro TEF** com o CNPJ da loja. Sem ele, o SiTef recusa as cobranças.

**No painel da Veloce (painel.veloce.tech, cadastro gratuito):**
1. **Configurações → Empresas:** a empresa com o CNPJ da loja.
2. **Configurações → Dispositivos → Novo:**

   | Campo | Valor |
   |---|---|
   | Identificador do Dispositivo | O **Id dispositivo** que o app Smart TEF mostra na maquininha |
   | Número lógico | O "Nº lógico do estabelecimento" da tela Informações do TEF |
   | Token | Botão **Gerar token** (ex.: `EOIVM`). É o token digitado no app da maquininha |
   | Adquirente | **Sitef** (a Sicredi não aparece na lista porque o painel lista o motor de pagamento) |
   | Habilitado | Marcado |

3. No app Smart TEF da maquininha, digite o token e confirme. A tela passa a mostrar "Aguardando pagamento..." com o token e o CNPJ.
4. **Configurações → Usuários → Novo:** um **administrador** só para a integração, com e-mail próprio (ex.: `integracao.sysflex@...`).

**No SysFlex:**
1. **Maquininhas → Veloce Smart TEF → Configurar:** marque como ativa e informe o e-mail e a senha do usuário de integração e o CNPJ da loja. Use **Testar conexão**.
2. **Nova maquininha:** adquirente **Veloce Smart TEF**, integração **API em nuvem** e, em **Token do dispositivo**, o token do painel (ex.: `EOIVM`).

O resultado volta de dois jeitos: a Veloce chama `…/api/pagamento/webhook/veloce?tenant=<código>`, endereço que vai em cada cobrança e não precisa ser cadastrado, e o PDV também consulta a lista de pagamentos enquanto espera. A URL de retorno usa o endereço pelo qual o PDV chamou a API; para fixar outro, defina `PAGAMENTO_WEBHOOK_BASE_URL` no backend.

---

### 5b. Pinpad Sicredi (Gertec PPC940 USB) via SiTef: SysFlex Agente TEF

> **Liga/desliga:** em `backend/src/main/resources/funcionalidades.yml`, item `tef-sitef` (`true` ligada,
> `false` desligada, que é o padrão). Também dá para ligar só num ambiente, sem mexer no arquivo, com a variável
> `FUNCIONALIDADE_TEF_SITEF=true` no Railway. Desligada, as maquininhas "Agente local" funcionam como antes (só
> o contrato simples da seção 6a) e a engrenagem de funções TEF não aparece.

O pinpad só lê o cartão e a senha. Quem fala com o banco é o **CliSiTef** (biblioteca da Fiserv/Software
Express) instalado no computador do caixa. O **SysFlex Agente TEF** (pasta `agente-tef/` do repositório) liga
o PDV, que roda no navegador, ao CliSiTef:

```
PDV (navegador) ⇄ SysFlex Agente TEF (127.0.0.1:17580) ⇄ CliSiTef ⇄ pinpad (USB/COM) ⇄ SiTef ⇄ Sicredi
```

**O que vem de fora (não está no repositório):**

| Item | Quem fornece |
|---|---|
| Kit do CliSiTef para Windows 64 bits (`CliSiTef64I.dll`, `CliSiTef.ini` e demais arquivos) e documentação | **GéRun** (grupo Gertec), parceira SiTef da JGP Tecnologia; habilitação junto à Fiserv e homologação pelo chamado GRN-23511 |
| SiTef de homologação e roteiro de homologação da automação comercial | Fiserv / Software Express |
| Endereço do SiTef (servidor da GéRun) e eventuais parâmetros extras | GéRun |
| Código da loja e código de terminal de cada caixa | Sicredi / GéRun (cada caixa tem o seu; o terminal acompanha o pinpad) |

Esses dados ficam só no arquivo de configuração do computador do caixa. Não vão para o SysFlex, para o
repositório nem para conversas.

**Gerar o pacote** (na máquina de desenvolvimento, com JDK 17+ e Maven):

```powershell
cd agente-tef
.\empacotar.ps1 -Mvn C:\caminho\mvn.cmd -Jdk "C:\Program Files\Eclipse Adoptium\jdk-21..."
# → agente-tef\target\SysFlexTEF-1.0.0.zip (programa com Java embutido + instalar.ps1 + LEIA-ME.txt)
```

**Instalar no caixa:**

1. Ligue o pinpad no USB. No Gerenciador de Dispositivos ele aparece em *Portas (COM e LPT)* como
   "Dispositivo Serial USB (COMx)".
2. Descompacte o zip e rode, no PowerShell como administrador: `powershell -ExecutionPolicy Bypass -File .\instalar.ps1`.
   O agente vai para `C:\Program Files\SysFlexTEF`, abre junto com o Windows e começa em modo **SIMULADO**
   (não cobra nada).
3. Teste o PDV em modo simulado. Valor terminado em **,05** é negado e em **,07** faz uma pergunta ao caixa.
4. Para cobrar de verdade:
   - copie o kit do CliSiTef para `C:\ProgramData\SysFlexTEF\clisitef` e configure a porta do pinpad no
     `CliSiTef.ini`, conforme o manual do kit;
   - em `C:\ProgramData\SysFlexTEF\agente-tef.properties` preencha `modo=SITEF`, `sitef.ip` (endereço do
     SiTef da GéRun: IP ou nome, `:porta` se houver, vários separados por `;`), `sitef.loja`, `sitef.terminal`
     e `cnpj.loja`. `cnpj.software-house` já vem com o CNPJ da JGP. Parâmetros extras que a GéRun pedir vão em
     `sitef.parametros-adicionais` (`[Nome=valor][Outro=valor]`); TLS e porta do pinpad ficam no `CliSiTef.ini`;
   - reinicie o computador.

**No SysFlex:** *Maquininhas → Nova maquininha*, adquirente **Sicredi**, integração **Agente local (TEF)**,
endereço `http://127.0.0.1:17580`. No primeiro uso, o Chrome pode pedir permissão para o site acessar a rede
local: responda **Permitir**.

**Como a cobrança corre:**

- O PDV manda a cobrança ao agente, que conduz o CliSiTef e repassa ao painel do cartão as mensagens
  ("Insira o cartão", "Digite a senha") e as perguntas do SiTef (menus, sim/não, campos). No menu, as teclas
  numéricas escolhem a opção; na pergunta sim/não, **S** e **N**.
- "À vista / parcelado pelo estabelecimento" e o número de parcelas são respondidos sozinhos, com o que o
  caixa escolheu no PDV.
- **Confirmação:** aprovada no SiTef, o PDV registra no SysFlex e só então confirma no SiTef. Se o SysFlex
  não registrar, ou se o navegador fechar antes da confirmação, a transação é **desfeita** no SiTef (antes
  da próxima cobrança, ou quando o agente reabrir). O cliente nunca fica cobrado sem a venda.
- Depois de aprovado, o painel oferece **Imprimir comprovante** (via do cliente e do estabelecimento). Os
  comprovantes também ficam guardados na transação (`resposta_bruta`).
- **Funções administrativas** (cancelamento de cartão, reimpressão e o que mais o menu do SiTef oferecer): em
  *Maquininhas*, botão de engrenagem na linha do pinpad. Precisa ser aberto no computador do pinpad. O
  cancelamento devolve o valor no cartão, mas não altera a venda no SysFlex.

**Antes de produção:** passe o roteiro de homologação da Fiserv com o SiTef de homologação. Os códigos de
campo e de retorno usados pelo agente estão em `MotorTef` (constantes `CAMPO_*`) e em `Mensagens`; ajuste-os
se o manual do kit indicar diferente. Logs: `C:\ProgramData\SysFlexTEF\logs`.

## 6. Contrato do agente local (TEF)

Há dois contratos. O PDV chama `GET {agenteUrl}/status`: se a resposta tiver `"protocolo": 2`, usa o
protocolo 2 do SysFlex Agente TEF (6b). Senão, usa o contrato simples (6a), para agentes de terceiros.

### 6a. Contrato simples

O PDV roda no navegador e chama um programa no próprio computador do caixa. Qualquer agente que siga este contrato funciona: uma ponte para o TEF da Stone, da Sicredi, PayGo, SiTef etc.

**Requisição** (feita pelo navegador do caixa):

```http
POST {agenteUrl}/transaction
Content-Type: application/json

{
  "amount": 4590,            // centavos
  "type": "CREDIT",          // "DEBIT" | "CREDIT"
  "installments": 3,         // 1 no débito
  "reference": "SYSFLEX-TT-123"  // id único da cobrança no SysFlex
}
```

**Resposta** (HTTP 200, assim que o cliente concluir na maquininha):

```json
{
  "status": "APPROVED",      // ou "DECLINED"
  "nsu": "000123456",
  "authorizationCode": "A1B2C3",
  "brand": "VISA",
  "message": "texto exibido quando negado"
}
```

Requisitos do agente:

- **Tempo:** o PDV espera até **120 segundos** pela resposta.
- **CORS:** o agente deve responder `Access-Control-Allow-Origin` com a origem do SysFlex (`https://sysflexerp.vercel.app` em produção e `https://sysflexerpdev.vercel.app` no desenvolvimento) e aceitar o preflight `OPTIONS` com `Content-Type`.
- **Rede privada (Chrome):** como o site é HTTPS público chamando `localhost`, o Chrome envia um preflight com `Access-Control-Request-Private-Network: true`. O agente deve responder `Access-Control-Allow-Private-Network: true`.
- **Idempotência:** se o mesmo `reference` chegar duas vezes, o agente deve devolver o resultado da primeira vez em vez de cobrar de novo.

Se o agente não responder, o PDV oferece **Tentar de novo**, **Concluir manualmente** (o operador digita o comprovante) ou **Cancelar**.

### 6b. Protocolo 2 (SysFlex Agente TEF)

Só em `127.0.0.1`. Requisições de origens fora da lista `origens` recebem 403.

| Rota | Corpo | Para quê |
|---|---|---|
| `GET /status` | | `{protocolo: 2, versao, modo: SIMULADO\|SITEF, ocupado, pinpad: 1\|0\|null}` |
| `POST /transacoes` | `{referencia, tipo: DEBITO\|CREDITO\|ADMINISTRATIVO, valorCentavos, parcelas, cupomFiscal}` | Inicia; a mesma referência devolve a transação existente. 409 se houver outra em andamento. |
| `GET /transacoes/{referencia}` | | Estado atual (o PDV consulta a cada 0,5 s) |
| `POST /transacoes/{referencia}/resposta` | `{perguntaId, valor}` | Responde à pergunta em aberto |
| `POST /transacoes/{referencia}/cancelar` | | Interrompe a transação |
| `POST /transacoes/{referencia}/confirmar` | `{confirmar: true\|false}` | Confirma ou desfaz uma aprovada |

A transação traz `estado` (`EM_ANDAMENTO`, `AGUARDANDO_RESPOSTA`, `APROVADA`, `NEGADA`, `CANCELADA`, `ERRO`),
`confirmacao` (`PENDENTE`, `CONFIRMADA`, `DESFEITA`), `mensagemOperador`, `mensagemCliente`, `titulo`,
`pergunta` (`{id, tipo: MENU|SIM_NAO|CAMPO|TECLA, texto, opcoes, tamanhoMinimo, tamanhoMaximo, mascarado}`),
`mensagem` (motivo de recusa ou erro) e `resultado` (`nsu`, `nsuSitef`, `autorizacao`, `bandeira`, `rede`,
`comprovanteCliente`, `comprovanteLoja`, `codigoRetorno`). A referência das vendas é `SYSFLEX-TT-<id da transação>`.

---

## 7. Como fica no PDV

1. No pagamento, escolha **Débito** ou **Crédito**.
2. A maquininha usada por último naquele computador já vem selecionada. Dá para trocar no seletor.
3. Clique em **Enviar para maquininha** e o cliente paga.
4. Aprovado: o pagamento entra na lista com bandeira e NSU. Negado: aparece o motivo e o botão **Tentar novamente**.
5. Enquanto há uma cobrança em andamento, o modal não deixa trocar a forma de pagamento nem fechar. Cancele a cobrança primeiro.
6. Para remover um cartão **já aprovado** da lista, o sistema pede confirmação: o estorno precisa ser feito **na própria maquininha**.
7. Sem nenhuma maquininha cadastrada, o PDV continua oferecendo o registro manual de cartão, como antes.

---

## 8. Checklist de implantação

- [ ] `PAGAMENTO_CRIPTO_CHAVE` definida no backend
- [ ] Adquirente ativa e credencial cadastrada, com **Testar conexão** OK
- [ ] Maquininha cadastrada (e, no Mercado Pago, em modo PDV)
- [ ] Webhook cadastrado no painel da adquirente (recomendado)
- [ ] Venda de teste aprovada no PDV, conferindo NSU e autorização
- [ ] Venda de teste negada ou cancelada, conferindo que o PDV permite tentar de novo
- [ ] Para Agente local: CORS e Private Network testados no Chrome do caixa

## 9. Para desenvolvedores

| Peça | Onde |
|---|---|
| Migration (tabelas, permissão, correção do CHECK de `CHEQUE`) | `backend/src/main/resources/db/migration/V24__maquininhas_cartao.sql` |
| Fluxo da transação (máquina de estados) | `modules/pagamento/TransacaoTerminalService.java` |
| Adquirentes em nuvem | `modules/pagamento/provedor/` (implemente `ProvedorTerminalNuvem` para adicionar uma nova) |
| Criptografia das credenciais | `modules/pagamento/CredencialCripto.java` |
| Webhooks | `modules/pagamento/WebhookPagamentoController.java` (empresa via `?tenant=`, ver `TenantResolvingFilter`) |
| Validação no fechamento da venda | `PdvService.fecharVenda` → `TransacaoTerminalService.validarParaPagamento` |
| Tela de configuração | `frontend/src/modules/pagamento/MaquininhasPage.tsx` |
| Painel de cartão no PDV | `frontend/src/modules/pdv/components/PainelCartao.tsx` |
| SysFlex Agente TEF (SiTef/pinpad) | `agente-tef/` (Java 17 + JNA; `MotorTef` conduz o CliSiTef, `SimuladorCliSiTef` imita o CliSiTef nos testes e no modo SIMULADO); no PDV, `modules/pagamento/agenteTef.ts` e `components/InteracaoTef.tsx`; e2e em `playwright/tests/pagamento/agente-tef.spec.ts` (`E2E_AGENTE_TEF`) |
| Veloce Smart TEF | `provedor/VeloceSmartTefProvedor.java`, migration `V32__provedor_veloce.sql`; testes com a Veloce falsa em `playwright/support/veloce-falso.mjs` (`PAGAMENTO_VELOCE_URL` no backend e `E2E_VELOCE_FALSO` no Playwright) |
