package com.evolucaocorporal.bodyscan.auxiliar;

import android.app.Activity;
import android.content.*;
import android.graphics.Color;
import android.os.*;
import android.net.Uri;
import android.view.*;
import android.widget.*;

public final class MainActivity extends Activity {
    private static final int PICK=12;
    private final Handler main=new Handler(Looper.getMainLooper());
    private TextView status;
    private Button auto,pick,copy;
    private Messenger engine;
    private boolean bound=false,running=false;
    private String pending="";
    private final Runnable timeout=()->finishTest("TESTE NÃO CONCLUÍDO\nO motor não respondeu. Não repita a pesagem.");
    private final Messenger client=new Messenger(new Handler(Looper.getMainLooper(),m->{
        if(m.what==2 && running)finishTest(m.getData().getString("report","Sem resposta."));
        return true;
    }));
    private final ServiceConnection connection=new ServiceConnection(){
        public void onServiceConnected(ComponentName n,IBinder b){
            engine=new Messenger(b);
            if(!running)return;
            try{
                Message m=Message.obtain(null,1);m.replyTo=client;
                Bundle data=new Bundle();data.putString("uri",pending);m.setData(data);engine.send(m);
            }catch(RemoteException e){finishTest("Falha de comunicação com o motor.");}
        }
        public void onServiceDisconnected(ComponentName n){if(running)finishTest("TESTE NÃO CONCLUÍDO\nO motor encerrou durante a execução.");}
        @Override public void onBindingDied(ComponentName n){onServiceDisconnected(n);}
        @Override public void onNullBinding(ComponentName n){onServiceDisconnected(n);}
    };
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private TextView text(String s,int size,int color){
        TextView v=new TextView(this);v.setText(s);v.setTextSize(size);v.setTextColor(color);v.setPadding(0,dp(8),0,dp(8));return v;
    }
    private Button button(String s, Runnable action,int bg,int fg){
        Button b=new Button(this);b.setText(s);b.setAllCaps(false);b.setTextSize(16);b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(bg));b.setTextColor(fg);b.setMinHeight(dp(56));b.setOnClickListener(v->action.run());return b;
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        int gold=0xffffcf55,white=0xffeff7ff,muted=0xffb7cbd8;
        getWindow().setStatusBarColor(0xff09131d);getWindow().setNavigationBarColor(0xff09131d);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(0xff09131d);
        LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);l.setPadding(dp(24),dp(42),dp(24),dp(26));scroll.addView(l);setContentView(scroll);
        l.addView(text("EVOLUÇÃO CORPORAL",15,gold));
        l.addView(text("BodyScan 360",30,white));
        l.addView(text("Auxiliar • Teste local 0.1",17,muted));
        l.addView(text("Verifique a compatibilidade do módulo de cálculo. Não é necessário subir na balança.",18,white));
        auto=button("Testar RelaxFit instalado",()->startTest(""),gold,0xff1e1c12);l.addView(auto);
        pick=button("Selecionar ZIP do backup",()->{
            Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("*/*");i.addCategory(Intent.CATEGORY_OPENABLE);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);startActivityForResult(i,PICK);
        },0xff173b51,white);l.addView(pick);
        status=text("Pronto para iniciar.",17,white);status.setBackgroundColor(0xff122635);status.setPadding(dp(16),dp(16),dp(16),dp(16));
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(20);l.addView(status,p);
        copy=button("Copiar resultado técnico",()->{
            ClipboardManager cb=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);cb.setPrimaryClip(ClipData.newPlainText("BodyScan diagnóstico",status.getText()));Toast.makeText(this,"Resultado copiado",Toast.LENGTH_SHORT).show();
        },0xff173b51,white);l.addView(copy);copy.setEnabled(false);
        l.addView(text("Sem internet, sem Bluetooth e sem dados de avaliação. O resultado é técnico e não valida a precisão dos cálculos da balança.",14,muted));
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==PICK && result==RESULT_OK && data!=null && data.getData()!=null)startTest(data.getData().toString());
    }
    private void startTest(String uri){
        if(running)return;
        pending=uri;running=true;auto.setEnabled(false);pick.setEnabled(false);copy.setEnabled(false);status.setText("Verificando o motor local…");
        try{bound=bindService(new Intent(this,EngineService.class),connection,BIND_AUTO_CREATE);if(!bound){finishTest("Não foi possível iniciar o serviço.");return;}}
        catch(Exception e){finishTest("Não foi possível iniciar o serviço.");return;}
        main.postDelayed(timeout,35000);
    }
    private void finishTest(String s){
        main.removeCallbacks(timeout);running=false;
        if(bound){try{unbindService(connection);}catch(IllegalArgumentException ignored){}bound=false;}
        status.setText(s);auto.setEnabled(true);pick.setEnabled(true);copy.setEnabled(true);
    }
    @Override protected void onDestroy(){main.removeCallbacks(timeout);if(bound){try{unbindService(connection);}catch(IllegalArgumentException ignored){}bound=false;}super.onDestroy();}
}
