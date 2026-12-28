# Android native notifications — staged, NOT production ready

Firebase project `evolucao-corporal-3dd5e`, Spark (free), app ID
`br.com.andre22bodybuilder.evolucaocorporal.integrado` is registered.

The bridge, native Firebase Messaging receiver, SQL queue, and FCM dispatch
are prepared on this development branch. Web Push remains supported separately.
The Android APK requires the project's client `google-services.json` (not yet
available locally). Do not ship an unsigned or ephemeral-debug-signed build.
The old APK's signing certificate is unavailable in the current project
records. Recover the old key or agree on a parallel, permanent-signed
installation before distributing an update. Keep the original application
installed in the meantime.

Before release:
1. Retrieve Android client configuration in Firebase; add to Android build via
   CI secret/file (do not commit private service account keys).
2. Create a least-privilege sender credential restricted to FCM messaging;
   configure service account JSON as `EC_FCM_SERVICE_ACCOUNT` in Supabase Edge
   Function Secrets. The server never exposes credentials, tokens or previews
   in response bodies.
3. Apply the native SQL migration to staging and bundle the FCM module with the
   existing push dispatcher. Verify registration, authentication, account
   isolation, notification preview privacy, settlement/retry, unsubscribing,
   and no duplicate billing notice. Do not dispatch to current students.
4. Build a permanently signed APK; verify signing cert, existing BodyScan
   behavior, QR/file/media navigation, student/coach pages. Test opted-in
   owner's device only: permission granted/denied, app closed, locked screen,
   logout, different account, refresh, and a mock billing notice. No sensitive
   contents on lockscreen by default; operating system settings, force-stop,
   and battery restrictions can prevent delivery.
5. After owner confirms device test, deploy reviewed migration and dispatcher
   to production and publish updated site/app only with cache versions bumped.
