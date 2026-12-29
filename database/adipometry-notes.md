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

## 29/12/2026 — modelos anatômicos 3D masculino e feminino
- Objetivo: trocar automaticamente a ilustração da adipometria ao selecionar o sexo de referência (inclusive o valor preenchido pelo vínculo do aluno). As três vistas foram recortadas das pranchas 3D aprovadas por André; WebP de 600 × 1000, sem redimensionamento desproporcional. Mantida figura neutra anterior se o sexo não for informado.
- Marcadores continuam interativos e independentes da imagem. As coordenadas de cada vista foram adaptadas aos novos modelos; são guias esquemáticos, não pontos de palpação verificados em pessoa. Preservados valores digitados, protocolos, fórmulas, permissões e acesso BodyScan.
- Validação local: escolha de seis imagens, limites das coordenadas, quatro cálculos e peso de referência passaram. Execução automatizada de navegador local indisponível porque o executável Chromium não está instalado. O teste com dados fictícios no navegador publicado permite conferir a troca, as vistas e os marcadores.

## 29/12/2026 — correção de sexo de referência ausente
- Detectado em produção: havia perfil sem sexo cadastrado com BodyScan anterior contendo sexo de referência. A avaliação antes exibia o desenho neutro quando faltava sexo no perfil, apesar das duas pranchas 3D publicadas. Nenhum cadastro pessoal foi modificado.
- O componente compartilhado entre coach e atendimento utiliza, na falta do sexo cadastrado, o último valor registrado na adipometria ou no histórico BodyScan da mesma pessoa, com indicação da origem. Escolha manual prevalece, inclusive durante busca assíncrona. Os dois controles de sexo se sincronizam com o formulário de atendimento; sem uma referência válida, é solicitada seleção explícita, sem exibir o desenho antigo.
- Mantidas as seis imagens aprovadas, coordenadas interativas, histórico, cálculos, contraste e BodyScan independente. Versões e URLs das imagens renovadas para evitar reaproveitamento de cache antigo; respostas HTTP de erro não entram no novo cache. Teste isolado agora reproduz cadastro feminino sem sexo informado, com BodyScan feminino anterior.
