package br.com.andre22bodybuilder.evolucaocorporal;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public final class EcMessagingService extends FirebaseMessagingService {
    static final String CHANNEL = "ec_student_notices";
    static void channel(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Avisos da Evolução Corporal", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Mensagens do coach e avisos de vencimento");
        channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        manager.createNotificationChannel(channel);
    }
    @Override public void onMessageReceived(RemoteMessage message) {
        Map<String,String> data = message.getData();
        SharedPreferences p = NativePushBridge.preferences(this);
        String user = p.getString("user", "");
        if (user.isEmpty() || !user.equals(data.get("user_id"))) return;
        String notice = data.get("notice_id");
        if (notice == null || !notice.matches("[0-9a-fA-F-]{36}")) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        channel(this);
        Intent intent = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent target = PendingIntent.getActivity(this, notice.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        String title = data.getOrDefault("title", "Evolução Corporal");
        String body = data.getOrDefault("body", "Abra o aplicativo para conferir.");
        Notification publicVersion = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("Evolução Corporal")
            .setContentText("Você recebeu um novo aviso.").build();
        Notification notification = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title).setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body)).setContentIntent(target)
            .setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publicVersion)
            .setCategory(Notification.CATEGORY_MESSAGE).build();
        manager.notify(notice, 1, notification);
    }
}
