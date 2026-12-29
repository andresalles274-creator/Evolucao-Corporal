# Adipometria – 20/12/2026
Objetivo: registrar uma avaliação por adipômetro uma única vez, com histórico único no coach, aluno e atendimento presencial, preservando a versão de produção.

- A avaliação é salva em `public.skinfolds`, que já existia. O atendimento referencia o aluno explicitamente por ID em `coach_intake_visits.linked_student_id`; não copia avaliações ou associa pessoas pelo nome.
- Métodos: Jackson e Pollock (3 e 7 locais) e Siri, com faixa etária das amostras originais, resultados estimados. As medições antigas sem idade/peso/sexo não foram alteradas.
- A entrada profissional calcula a prévia no navegador e o PostgreSQL recalcula na gravação. Aluno com acesso autorizado consulta somente os próprios registros.
- Migração aplicada ao projeto Evolução Corporal; teste transacional de quatro equações, correção, vínculo e RLS passou e foi revertido sem gravar dados fictícios. Teste unitário JavaScript de quatro fórmulas e validação passou. Sintaxe dos módulos e service worker conferida. Teste de navegador com dados simulados preparado; não executado integralmente neste ambiente por ausência de binário Chromium.
- Fontes: https://pubmed.ncbi.nlm.nih.gov/718832/ ; https://pubmed.ncbi.nlm.nih.gov/7402053/ ; https://pmc.ncbi.nlm.nih.gov/articles/PMC10453806/ (tabela 1).


## 29/12/2026 — mapa de coleta
- Mantidos os quatro cálculos, o salvamento no mesmo registro e as permissões existentes. Sem migração, gravação fictícia no banco ou mudança de acesso.
- Mapa esquemático original desenhado com Python/Pillow (script em `scripts/draw-adipometry.py`), três vistas e marcadores numerados no lado direito. Os campos e pontos acompanham o protocolo e o sexo de referência. O verde sinaliza uma medida válida, não uma classificação corporal.
- Localizações e orientações de dobra conferidas com ACSM, Guidelines for Exercise Testing and Prescription, 10ª ed., quadro 4.2. O esquema é orientativo, não substitui identificação anatômica por profissional treinado.
- Teste isolado sem conexão ao banco: `tests/adipometry-preview.html`; teste automatizado ampliado em `tests/adipometry.cjs`. As quatro equações passaram no teste unitário; o Chromium local não possui o executável necessário para rodar Playwright.

## 29/12/2026 — vínculo no atendimento presencial
- Selecionar aluno agora preenche nome, idade, sexo, altura e objetivo disponíveis no perfil, consulta peso do histórico de medidas e BodyScan (mais recente válido), e monta o mapa sem exigir salvar primeiro. O peso anterior é identificado como referência; confirme na avaliação.
- OK pode salvar o atendimento ainda não registrado, seguido da avaliação por adipômetro, somente com consentimento marcado. Preserva o mapa e as dobras ao salvar a ficha. Atendimento já vinculado não muda para outra pessoa; crie novo atendimento para outro aluno.
- Sem migração, alteração de permissões ou escrita de dados reais para testes. Versões dos módulos e cache atualizadas. Teste unitário da escolha de peso mais recente e das quatro equações concluído; página de teste isolada em `tests/presential-link-preview.html` usa apenas registros fictícios.

## 29/12/2026 — contraste e BodyScan independente
- Regras de estilo restritas ao painel claro de adipometria presencial: texto escuro, campos brancos com valores escuros, botões de leitura legíveis, pontos amarelos/verde restaurados. O tema externo não foi alterado.
- Atalho Somente BodyScan 360 abre a leitura isolada sem salvar ou preencher a ficha presencial; mantém o rascunho ao voltar. O seletor independente define a ficha de destino e carrega o peso de referência do próprio aluno, sem transferir dados de outra pessoa. A confirmação de identidade e autorização continua no lançamento da leitura.
- Teste isolado atualizado para usar as mesmas folhas de estilo do aplicativo de produção. Sem alterações de banco, permissões, APK, cálculo ou protocolos.
