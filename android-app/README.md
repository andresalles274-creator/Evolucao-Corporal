# Evolução Corporal — Android APK

Aplicativo Android que abre o Evolução Corporal em uma WebView independente do Chrome. Utiliza o site oficial hospedado no GitHub Pages:

https://andresalles274-creator.github.io/Evolucao-Corporal/

Este projeto não duplica dados: autenticação, treinos, dietas, mensagens e fotos usam o Supabase já existente. A interface web é atualizada no servidor sem necessidade de recompilar o APK.

## Build

Requer Android SDK (API 35), JDK 17 e Gradle 8.10.2.

    gradle -p android-app assembleDebug

O APK de teste fica em \`android-app/app/build/outputs/apk/debug/app-debug.apk\`.

O workflow \`.github/workflows/android-apk.yml\` faz o build em GitHub Actions, envia um ZIP do APK nos artefatos e cria uma Release com o arquivo \`Evolucao-Corporal.apk\`.

## Recursos

- Login e cadastro pelo mesmo Supabase
- Perfis de coach e aluno
- Upload de fotos com galeria e câmera via seletor Android
- Arquivos enviados diretamente pelo formulário web, sem permissões excessivas
- Acesso seguro apenas por HTTPS
- Mensagem de erro e botão Tentar novamente quando offline
- Voltar com o botão do Android

## Observações importantes

Este é inicialmente um APK de TESTE (debug signing). Para distribuir publicamente com atualizações instaladas por cima, configurar assinatura de release com keystore privado em GitHub Actions Secrets. Não publicar a chave de assinatura no repositório. A funcionalidade de notificações push do navegador pode não funcionar na WebView; precisa ser implementada de forma nativa quando necessária. Requer conexão com internet para sincronização Supabase. Para publicação na Play Store, gerar AAB e verificar os requisitos de políticas da plataforma.


## v1.1.0 — Ícone preto/vermelho

O ícone Android agora usa uma camada adaptativa com fundo preto e símbolo A vermelho.
Código de versão Android: 2; nome da versão: 1.1.0.

A versão v1.0.0 foi assinada pelo Gradle com uma chave debug temporária gerada no GitHub Actions. Uma nova execução em outro runner usa outra chave, portanto o Android pode mostrar **App não instalado** quando você tenta atualizar por cima. Neste caso, desinstale a versão antiga e instale este APK. Os dados permanecem no Supabase, mas será necessário entrar novamente.

**Próximas versões:** para atualizar por cima de forma confiável, é preciso configurar uma keystore privada estável (por exemplo, em GitHub Actions Secrets); não coloque chaves privadas em commits ou Releases públicos.

## Evolução Corporal Integrado 1.2.0 (piloto)

O novo APK usa o pacote separado `br.com.andre22bodybuilder.evolucaocorporal.integrado`, para preservar a instalação e os dados locais do APK anterior. Android 12+; mantenha RelaxFit instalado. Entre com a conta de coach existente. BodyScan abre em uma Activity interna, com retorno AES-GCM à WebView de origem; a confirmação da ficha continua obrigatória. A ponte é limitada à rota BodyScan, não entrega credenciais ao módulo e conserva o resultado cifrado enquanto o recebimento estiver pendente. O fluxo Chrome + BodyScan 0.7 permanece disponível. O motor usa o módulo local do RelaxFit instalado, sem redistribuir o binário. APK piloto assinado com chave de desenvolvimento: a atualização futura exige a mesma chave ou uma estratégia de migração. Teste físico obrigatório antes do uso profissional; estimativas ainda em validação.
