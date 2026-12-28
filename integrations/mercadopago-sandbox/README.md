# Evolução Corporal — Mercado Pago (homologação)
Data: 28/12/2026. Objetivo: cartão cadastrado no checkout do Mercado Pago, cobrança futura mensal e validação automática. **Não implantar em produção nesta etapa.**

## Escopo e decisões
- Piloto apenas mensal de R$ 129,90 com vencimento entre 1 e 28, lido de student_billing_settings. Não altera os valores de planos atuais. Trimestral e semestral recorrentes exigem decisão explícita sobre valor mensal, duração, renovação e centavos.
- O checkout hospedado coleta os dados do cartão; nenhum PAN, CVV, senha ou token é persistido no app. O usuário consente na UI e novamente no checkout.
- O banco atual usa student_payments (paid/pending/overdue/waived, único user_id + due_date), student_billing_settings e student_access_controls. A UI coach usa paymentCycle e paymentSwitch em app.js. Neste piloto a integração guarda faturas em tabelas separadas, e mostra Pago/Não pago apenas no componente de teste. Não altera o indicador real nem suspende alunos.
- O ID de cobrança do provedor é a chave de deduplicação; eventos antigos não sobrescrevem versões novas. Webhook valida HMAC, janela temporal e consulta API antes de aceitar status; authorized não equivale a approved; estornos/recusas retornam não pago. Pagamento fora da competência não quita o mês corrente.
- Reserva única impede repetição automática do POST após falha ambígua. Para recuperar criação em estado creating, conciliar no Mercado Pago pelo external_reference antes de qualquer ação manual. Não excluir reserva sem confirmar que não existe cobrança.
- A UI oferece cancelar e atualizar situação. Mensagens push, sincronização com o indicador real, checkout do site público e conciliação periódica (além de webhooks) ficam para fase seguinte. O fluxo cancelado não reembolsa cobranças aprovadas.

## Implantação isolada (ainda não realizada)
1. Criar projeto Supabase de homologação separado, com schema/base do app e somente usuário fictício, plano mensal e coach fictício. Não clonar dados de alunos. Não utilizar projeto de produção.
2. Aplicar schema.sql somente nele. Copiar index.ts e core.mjs para supabase/functions/mercadopago-sandbox/. Na configuração da função definir verify_jwt=false (webhook externo; o código verifica assinatura e autentica chamadas da UI via Auth). Não desabilitar JWT de outras funções.
3. No painel Supabase de homologação (Edge Functions > Secrets), cadastrar: MP_TEST_ACCESS_TOKEN (TEST-...), MP_TEST_WEBHOOK_SECRET (assinatura secreta no painel Mercado Pago), MP_TEST_PROJECT_REF, MP_TEST_USER_ID (UUID fictício), MP_TEST_PAYER_EMAIL (conta de teste), MP_TEST_RETURN_URL (HTTPS da cópia de teste), MP_SANDBOX_ENABLED=true. SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são fornecidos pelo runtime. Nunca postar chaves no GitHub, chat, frontend, ou arquivo público. A função falha fechada sem as configurações, se token não começa por TEST- ou se o projeto é o de produção.
4. Antes de habilitar, verificar as regras atuais da conta de teste do Mercado Pago. Caso a API de Assinaturas exija credencial diferente de TEST-, interromper e revisar isolamento; não afrouxar a proteção nem usar credencial real da conta recebedora.
5. No Mercado Pago Developers > aplicação > Webhooks > Teste: apontar para https://<ref-homologacao>.supabase.co/functions/v1/mercadopago-sandbox; marcar eventos de assinatura, cobrança recorrente e pagamento; armazenar assinatura secreta como segredo. Não configurar webhook de produção.
6. Na cópia de teste da interface já existente, importar mountMercadoPagoSandbox de integrations/mercadopago-sandbox/ui.mjs e montar com o cliente supabase e um elemento contêiner separado em studentMore() e studentSettings(). Não montar em produção. A interface é um componente de teste, não um redesenho do app.
7. Testar consentimento, cartão fictício aprovado/recusado, renovação no dia escolhido, eventos duplicados e fora de ordem, estorno, cancelamento, acesso cruzado, falha de rede, reconciliação de reserva e retorno do checkout. Confirmar contrato real da API (billing_day, init_point, timestamp, live_mode e token) antes de qualquer liberação.
8. Só após aprovação expressa: desenhar migração aditiva para transações reais sem sobrescrever pagamentos manuais; conciliar vencimentos com paymentCycle, tratar divergência/reembolso e permitir desligar recorrência mantendo os acessos. Não publicar automaticamente.

## Testes locais
Rodar node --test integrations/mercadopago-sandbox/core.test.mjs. Quatro testes unitários cobrindo trava de produção, preço e checkout, assinatura HMAC, aprovação/recusa/estorno e dados incompatíveis. Não equivalem a teste de integração real; ainda faltam deploy de homologação, validação SQL e teste ponta a ponta.
Fontes oficiais:
- https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-configuration/subscription-no-associated-plan/pending-payments
- https://www.mercadopago.com.br/developers/pt/docs/subscriptions/subscription-notifications
- https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/get-authorized-payment/get
- https://supabase.com/docs/guides/functions/auth
