# Evolução Corporal Oficial — assinatura permanente Android

Identidade instalada: br.com.andre22bodybuilder.evolucaocorporal.oficial.
Certificado SHA-256 fixo: 2f4aeeee160a84b33359ec4d332f2092eddfa838186cda2a0e59ab7d972ce43f.
O ambiente GitHub Actions android-signing contém os segredos EC_ANDROID_KEYSTORE_B64, EC_ANDROID_KEYSTORE_PASSWORD e EC_ANDROID_GOOGLE_SERVICES_JSON. A regra permite exclusivamente feature/android-native-push. Não substituir essas credenciais nem gerar chaves novas para atualizações. A chave anterior de debug da variante .integrado não está disponível; não desinstalar a versão oficial para atualizar.

## Versão oficial 1.4.2 (versionCode 7)
Atualização das versões oficiais 1.4.0 (5) e 1.4.1 (6), usando exatamente a mesma identidade e assinatura. O pedido de código de teste na abertura foi removido. O aplicativo usa o mesmo site de produção e mantém o acesso e permissões existentes. BodyScan e o bridge nativo continuam presentes. A configuração de produção dos avisos nativos para todos os alunos não foi liberada por esta alteração; a entrega real aos alunos precisa de validação e credencial de produção de privilégio mínimo.

Para próximas atualizações, incrementar versionCode, manter applicationId e certificado, gerar no workflow android-native-check.yml e verificar a assinatura antes de distribuir. Nunca gerar outra chave para a mesma identidade.
