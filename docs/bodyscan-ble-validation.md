# BodyScan 360 — integração em validação

## Estado
- Teste físico em 26/12/2026 no Chrome de um tablet Android: peso consistente com o visor físico e pacote completo com 10 valores brutos. Nenhum dado pessoal, identificador do dispositivo ou valor individual é registrado neste documento.
- A tela de leitura real usa o protocolo BLE testado, sem comandos de escrita de aplicação ou alteração de firmware.
- O atendimento presencial do coach abre a leitura real em uma nova aba. A demonstração anterior continua separada e identificada.
- O peso estabilizado e o resultado recebido permanecem na tela após a desconexão; uma nova medição confirmada reinicia a leitura. Wake Lock mantém a tela do tablet ligada durante a conexão quando suportado pelo navegador; não altera o visor da balança.
- A animação representa atividade de leitura, não uma porcentagem medida; as etapas são guiadas pelos pacotes de dados. O relatório da demonstração não é utilizado como resultado real.
- Copiar dados técnicos é uma ação explícita. Os valores são os inteiros de impedância recebidos (escala e significado de cada canal ainda não confirmados). Nada é gravado no navegador, enviado a servidor, associado ao aluno ou salvo no histórico.
- A página é compatível com Web Bluetooth no ambiente fisicamente testado. Não se presume que o WebView do APK tenha o mesmo suporte. A ponte nativa ainda precisa ser implementada e validada se necessária.

## Perfil local — versão 2.1
- Perfil opcional para adultos (idade, altura, sexo e modo normal/atleta) confirmado apenas em memória. Não contém nome ou identificação, não é exportado nos dados técnicos e não é transmitido à balança.
- Nova sessão confirmada vincula uma cópia do perfil à leitura; mudar o perfil não altera o resultado anterior. IMC é calculado exclusivamente com peso estabilizado e altura informada; nenhuma estimativa de gordura, músculo, água ou composição segmentar é apresentada.
- As seis informações complementares no visor podem continuar vazias. A captura do protocolo real de sincronização do aplicativo oficial com a unidade é necessária antes de implementar qualquer operação de escrita FFB1. Não reproduzir comandos de outros modelos ou gravar firmware.

## Próxima validação
Comparar leituras de referência e os dados técnicos correspondentes, sem dados identificáveis, validar a escala, a ordem dos canais e os cálculos de composição corporal antes de permitir relatórios reais. Definir vínculo explícito, consentimento, sessão, armazenamento privado, políticas de acesso e histórico antes de habilitar persistência. Manter a referência original do fabricante para comparações onde a fórmula não puder ser verificada.

## Testes
Executar `node --test tests/bodyscan*.test.mjs`. Os testes exercitam frames sintéticos, checksum, fragmentos, leitura completa/parcial, perda de conexão, preservação e nova sessão, integração do launcher e isolamento da demonstração. O teste simulado não substitui a verificação da nova tela no hardware.
