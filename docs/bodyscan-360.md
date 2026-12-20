# BodyScan 360 — decisão e integração (20/12/2026)

Objetivo: apresentar o painel holográfico V4 aprovado pelo coach no atendimento presencial de Evolução Corporal, sem conexão física até a chegada da Relaxmedic BodyScan Pro RM-BD0015A.

- Entrada: Atendimento presencial → BodyScan 360 • Bioimpedância → Abrir BodyScan 360.
- A visualização é uma demonstração isolada, com ilustração 2D animada, sem câmera nem leitura real. Os dois PNGs são cópias idênticas aos ativos aprovados; os indicadores e a animação foram mantidos.
- O iframe tem origem isolada, não recebe identidade do aluno e não acessa Supabase. O retorno fecha a apresentação mantendo os campos da ficha. A seção requer a rota presencial autorizada do coach.
- Não houve migração, alteração de dados, mudança na lógica da adipometria ou implementação de Bluetooth.
- Validação local em navegador com ficha fictícia: card visível, abertura, imagem, varredura animada, resultados e retorno preservando campo preenchido. Testes unitários de adipometria, navegação e cache de vídeo passaram. O teste automatizado de browser fica disponível em `tests/bodyscan-presential.cjs` (requer Playwright e Chromium); neste ambiente, o binário Chromium local estava indisponível. O teste legado exercise-media-replacement falha também no commit-base por referência ausente a createAppNavigation; não relacionado à integração.
- Próximo passo: testar o Bluetooth e as métricas efetivamente recebidas da unidade física, confirmar equivalência com o Fitdays e só então implementar persistência real por aluno e apresentação no histórico. Não registrar valores fictícios.

## Leitura imersiva (v10.25.1)

Durante a varredura, o holograma preenche a área de apresentação, sem cabeçalho, legenda lateral ou toolbar externa. A barra inferior mantém somente DEMO, progresso, percentual e cancelamento discreto. Ao finalizar ou cancelar, a interface normal retorna. A comunicação entre iframe e aplicativo altera exclusivamente a classe de layout; não contém dados pessoais ou medições.
