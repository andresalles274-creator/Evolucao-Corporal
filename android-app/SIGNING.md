# Evolução Corporal Oficial — assinatura permanente Android

Identidade instalada: br.com.andre22bodybuilder.evolucaocorporal.oficial.
Certificado SHA-256 fixo: 2f4aeeee160a84b33359ec4d332f2092eddfa838186cda2a0e59ab7d972ce43f.
O ambiente GitHub Actions android-signing contém os segredos EC_ANDROID_KEYSTORE_B64, EC_ANDROID_KEYSTORE_PASSWORD e EC_ANDROID_GOOGLE_SERVICES_JSON. A regra permite exclusivamente feature/android-native-push. Não substituir essas credenciais nem gerar chaves novas para atualizações. A chave anterior de debug da variante .integrado não está disponível; não se deve remover a instalação antiga até validar a nova. Esta branch é piloto, não publicação de produção.
 
O workflow android-native-check.yml compila 1.4.0 (5) e 1.4.1 (6), valida o pacote, certificado e presença de recursos BodyScan. Para versões futuras aumentar versionCode e manter applicationId e certificado, sem publicar sobre a release antiga. A instalação de 1.4.0 e atualização para 1.4.1 no dispositivo real são indispensáveis, assim como o teste FCM com tela bloqueada. O endpoint piloto é segregado da produção e não opera cobranças nem dados de alunos. A distribuição a alunos aguarda confirmação de entrega nativa e credencial de produção de privilégio mínimo.
