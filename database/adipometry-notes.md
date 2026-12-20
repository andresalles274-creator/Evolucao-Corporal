# Adipometria – 20/12/2026
Objetivo: registrar uma avaliação por adipômetro uma única vez, com histórico único no coach, aluno e atendimento presencial, preservando a versão de produção.

- A avaliação é salva em `public.skinfolds`, que já existia. O atendimento referencia o aluno explicitamente por ID em `coach_intake_visits.linked_student_id`; não copia avaliações ou associa pessoas pelo nome.
- Métodos: Jackson e Pollock (3 e 7 locais) e Siri, com faixa etária das amostras originais, resultados estimados. As medições antigas sem idade/peso/sexo não foram alteradas.
- A entrada profissional calcula a prévia no navegador e o PostgreSQL recalcula na gravação. Aluno com acesso autorizado consulta somente os próprios registros.
- Migração aplicada ao projeto Evolução Corporal; teste transacional de quatro equações, correção, vínculo e RLS passou e foi revertido sem gravar dados fictícios. Teste unitário JavaScript de quatro fórmulas e validação passou. Sintaxe dos módulos e service worker conferida. Teste de navegador com dados simulados preparado; não executado integralmente neste ambiente por ausência de binário Chromium.
- Fontes: https://pubmed.ncbi.nlm.nih.gov/718832/ ; https://pubmed.ncbi.nlm.nih.gov/7402053/ ; https://pmc.ncbi.nlm.nih.gov/articles/PMC10453806/ (tabela 1).
