# Integração BodyScan 360 0.7 — teste de aceite
- Base: BodyScan Premium v0.6, motor local, protocolo BLE e animação preservados. APK de teste separado com nova assinatura de teste; mantenha v0.6 e RelaxFit instalados.
- Coach autenticado seleciona aluno em Medidas/Ficha do aluno e escolhe modo e peso de referência. O perfil registrado (idade, altura, sexo) é enviado ao APK específico via Android Intent; não são enviados tokens de login.
- A medição completa com confirmação de perfil, recibo e cálculo local habilita “Salvar avaliação no aluno”. O Android retorna resultado cifrado AES-GCM com chave efêmera ao Chrome, que valida perfil, vínculo, tempo e usuário e grava somente no aluno originalmente selecionado. O Chrome precisa estar na mesma conta/origem usada no lançamento. Em falha de rede, pode reenviar sem duplicar. Não limpe dados do navegador durante a leitura.
- Banco: tabela histórica separada `bodyscan_assessments`, RLS restringe leitura ao coach e aluno ativo dono, inserção somente ao coach, sem UPDATE ou DELETE via cliente. Não altera medidas manuais. Migração aplicada e verificada no projeto EC; teste transacional com rollback não deixou linhas fictícias.
- Relatórios do aluno: padrão e simples gerados dos mesmos dados, acessíveis via histórico. O navegador gera PDF local nos dois layouts, com download direto, compartilhamento nativo quando disponível e impressão como alternativa. Gráficos exibem apenas dados disponíveis das últimas avaliações.
- Estimativas experimentais, não validação clínica. Publicação piloto: não realizar avaliações de alunos reais até testar em tablet com conta e cadastro de teste, com consentimento.
## Aceite
1. Instalar 0.7 em paralelo à versão 0.6. Abrir painel de coach no Chrome, selecionar cadastro de teste com perfil completo (adulto), autorizar.
2. Realizar leitura, confirmar todos os passos BLE, aguardar cálculo, tocar em salvar.
3. Confirmar gravação, recarregar no mesmo aluno e abrir os dois relatórios. Verificar que registros incompletos não são enviados. Testar retorno com rede desligada e retomada, e dupla tentativa sem duplicação.
4. Entrar com conta do aluno teste e verificar marcadores, histórico e ambos os relatórios. Conferir um segundo aluno: nenhum registro do primeiro deve aparecer. Testar acesso suspenso.
5. Verificar modo normal/atleta e comparação com RelaxFit. Após aceite, iniciar uso com alunos reais.
