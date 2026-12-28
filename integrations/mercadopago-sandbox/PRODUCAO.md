# Evolução Corporal — passagem da homologação para produção
## Evidências verificadas em 28/12/2026
- Uma assinatura mensal fictícia de R$129,90 autorizada no Mercado Pago e um pagamento aprovado consultado no provedor. Não houve cobrança real.
- Simulador de webhook entregue e validado; a notificação do pagamento efetivo de teste não foi observada. A conferência direta e a execução do reconciliador a partir do banco retornaram sucesso; rotina de homologação a cada 15 minutos.
- A integração de homologação e a agenda ficam no projeto separado. Não apontar o ambiente real para as chaves, o comprador, o vendedor nem a URL de homologação.
## Pré-requisitos antes de liberar alunos
1. No projeto Supabase real, cadastrar exclusivamente no cofre de Edge Function Secrets a credencial real do titular: MP_LIVE_ACCESS_TOKEN. A Public Key não é necessária para o checkout hospedado. Nunca colocar segredo no GitHub, no navegador ou no chat.
2. Verificar a identidade do vendedor (/users/me) sem criar pagamentos. Fixar o ID do vendedor verificado; rejeitar conta fictícia.
3. Implementar e validar função e webhook de produção separados, com chave de assinatura própria MP_LIVE_WEBHOOK_SECRET; o webhook consultará dados no provedor, sem confiar no status enviado pelo corpo da notificação.
4. Implementar registro separado de assinaturas e faturas, com RLS, autorização explícita do aluno, exclusividade por aluno, tratamento de falhas ambíguas e conciliação agendada. Não apagar ou alterar pagamentos manuais, Pix, nem controles de acesso. Não iniciar assinatura se o ciclo já estiver pago sem resolver a transição.
5. Mapear pagamento confirmado ao ciclo atual da mensalidade existente no app; não considerar apenas assinatura autorizada como pagamento. Tratar estornos e recusas e manter o histórico.
6. Começar com mensalidade; trimestral/semestral dependem de definição explícita de frequência, valor, duração e renovação. Disponibilizar cancelamento.
7. Validar build e regressões no ambiente separado, verificar a assinatura do webhook com as credenciais reais sem disparar cobrança; liberar apenas mediante adesão do aluno. A main permanece intacta até a validação.
