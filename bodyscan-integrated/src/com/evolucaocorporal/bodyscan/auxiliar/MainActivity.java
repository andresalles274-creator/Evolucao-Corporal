package com.evolucaocorporal.bodyscan.auxiliar;
import android.Manifest;
import android.app.*;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import android.view.*;
import android.widget.FrameLayout;
import java.util.*;
import java.io.*;
import org.json.*;

public final class MainActivity extends Activity {
    private static final String HOST="bodyscan.local";
    private static final String RETURN_URL="https://andresalles274-creator.github.io/Evolucao-Corporal/#ec_bodyscan=";
    private JSONObject integrationPair;
    private static final int BASE64_FLAGS=android.util.Base64.URL_SAFE|android.util.Base64.NO_WRAP|android.util.Base64.NO_PADDING;
    private static String base64(byte[] bytes){return android.util.Base64.encodeToString(bytes,BASE64_FLAGS);}
    private void readIntegrationPair(){
        try{
            Intent intent=getIntent();Uri u=intent.getData();String encoded=intent.getStringExtra("ec_pair");
            if(u==null||!"ecbodyscan".equals(u.getScheme())||!"scan".equals(u.getHost())||encoded==null||encoded.length()>4096)return;
            JSONObject p=new JSONObject(new String(android.util.Base64.decode(encoded,BASE64_FLAGS),java.nio.charset.StandardCharsets.UTF_8));
            if(!p.getString("id").matches("[0-9a-fA-F-]{36}")||android.util.Base64.decode(p.getString("key"),BASE64_FLAGS).length!=32||p.getLong("expires")<=System.currentTimeMillis()||p.getLong("expires")>System.currentTimeMillis()+3700000L)return;
            integrationPair=p;
        }catch(Exception ignored){integrationPair=null;}
    }
    private JSONObject integrationContext()throws Exception{
        if(integrationPair==null||integrationPair.getLong("expires")<=System.currentTimeMillis())return new JSONObject().put("active",false);
        return new JSONObject().put("active",true).put("profile",integrationPair.getJSONObject("profile")).put("name",integrationPair.getString("name")).put("reference",integrationPair.getDouble("reference"));
    }
    private void returnIntegration(JSONObject payload)throws Exception{
        if(!integrationContext().getBoolean("active"))throw new IllegalStateException("Avaliação expirada");
        String data=payload.toString();if(data.length()>20000)throw new IllegalArgumentException("Resultado inválido");
        String id=integrationPair.getString("id");
        byte[] key=android.util.Base64.decode(integrationPair.getString("key"),BASE64_FLAGS);
        byte[] iv=new byte[12];new java.security.SecureRandom().nextBytes(iv);
        javax.crypto.Cipher cipher=javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(javax.crypto.Cipher.ENCRYPT_MODE,new javax.crypto.spec.SecretKeySpec(key,"AES"),new javax.crypto.spec.GCMParameterSpec(128,iv));
        cipher.updateAAD(id.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        String result=id+"."+base64(iv)+"."+base64(cipher.doFinal(data.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        if("activity".equals(getIntent().getStringExtra("ec_return"))){
            if(!getPackageName().equals(getCallingPackage()))throw new SecurityException("Retorno não autorizado");
            setResult(RESULT_OK,new Intent().putExtra("ec_bodyscan",result));
            main.post(this::finish);
            return;
        }
        String url=RETURN_URL+result;
        Intent out=new Intent(Intent.ACTION_VIEW,Uri.parse(url));out.addCategory(Intent.CATEGORY_BROWSABLE);out.setPackage("com.android.chrome");
        startActivity(out);
    }
    private static final UUID SERVICE=uuid("ffb0"),WRITE=uuid("ffb1"),LIVE=uuid("ffb2"),RESULT=uuid("ffb3"),CCCD=uuid("2902");
    private static UUID uuid(String s){return UUID.fromString("0000"+s+"-0000-1000-8000-00805f9b34fb");}
    private final Handler main=new Handler(Looper.getMainLooper());
    private WebView web;private FrameLayout root;private boolean immersive=false;private BluetoothAdapter adapter;private BluetoothLeScanner scanner;
    private BluetoothDevice chosen;private BluetoothGatt gatt;
    private long scanId=0,connectId=0,opId=0,calcId=0;private String opKind="";
    private final LinkedHashMap<String,BluetoothDevice> found=new LinkedHashMap<>();
    private boolean engineBound=false;private Messenger engine;
    private final Messenger engineClient=new Messenger(new Handler(Looper.getMainLooper(),m->{
        long id=calcId;if(id==0)return true;calcId=0;
        String raw=m.getData().getString("report","");
        try{send(id,true,new JSONObject(raw));}catch(Exception e){send(id,false,raw);}
        unbindEngine();return true;
    }));
    private String calcInput="";
    private final ServiceConnection engineConn=new ServiceConnection(){
        @Override public void onServiceConnected(ComponentName n,IBinder b){engine=new Messenger(b);if(calcId==0)return;try{
            Message m=Message.obtain(null,1);m.replyTo=engineClient;
            Bundle data=new Bundle();data.putString("input",calcInput);m.setData(data);engine.send(m);
        }catch(Exception e){calcFail("Falha de comunicação com o motor local.");}}
        @Override public void onServiceDisconnected(ComponentName n){calcFail("Motor local encerrou durante o cálculo.");}
        @Override public void onBindingDied(ComponentName n){calcFail("Motor local indisponível.");}
    };
    private void calcFail(String s){long id=calcId;calcId=0;if(id!=0)send(id,false,s);unbindEngine();}
    private void unbindEngine(){if(engineBound){try{unbindService(engineConn);}catch(Exception ignored){}engineBound=false;}engine=null;calcInput="";}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        readIntegrationPair();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // The window draws edge-to-edge on modern Android. Apply actual system-bar
        // insets to a parent layout rather than WebView padding (ignored by HTML).
        getWindow().setDecorFitsSystemWindows(false);
        getWindow().setStatusBarColor(0xff090e16);
        getWindow().setNavigationBarColor(0xff090e16);
        web=new WebView(this);web.setBackgroundColor(0xff080f19);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);
        web.getSettings().setBlockNetworkLoads(true);
        web.addJavascriptInterface(new Bridge(),"AndroidBridge");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri u=request.getUrl();String path=u.getPath();
                if(!"https".equals(u.getScheme())||!HOST.equals(u.getHost())||path==null)return denied();
                String mime;
                switch(path){
                    case "/bodyscan-sync/bodyscan-lab.html":mime="text/html";break;
                    case "/bodyscan-sync/bodyscan-lab.mjs":case "/bodyscan-sync/android-bridge.js":mime="application/javascript";break;
                    case "/bodyscan-sync/premium.css":mime="text/css";break;
                    case "/bodyscan-assets/reference-hologram-idle.png":case "/bodyscan-assets/reference-hologram-active.png":mime="image/png";break;
                    default:return denied();
                }
                try{return new WebResourceResponse(mime,mime.equals("image/png")?null:"UTF-8",getAssets().open(path.substring(1)));}
                catch(IOException e){return denied();}
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        root=new FrameLayout(this);
        root.setBackgroundColor(0xff090e16);
        root.addView(web,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
        root.setOnApplyWindowInsetsListener((v,i)->{
            android.graphics.Insets b=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            v.setPadding(b.left,b.top,b.right,b.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(root);
        root.requestApplyInsets();
        setBodyScanImmersive(false);
        web.loadUrl("https://"+HOST+"/bodyscan-sync/bodyscan-lab.html");
        BluetoothManager bm=(BluetoothManager)getSystemService(BLUETOOTH_SERVICE);adapter=bm==null?null:bm.getAdapter();
    }
    private boolean setBodyScanImmersive(boolean enable){
        WindowInsetsController c=getWindow().getInsetsController();
        if(c==null)return immersive;
        c.setSystemBarsAppearance(0,WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if(enable)c.hide(WindowInsets.Type.systemBars());else c.show(WindowInsets.Type.systemBars());
        immersive=enable;
        if(root!=null)root.requestApplyInsets();
        return immersive;
    }
    private WebResourceResponse denied(){return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
    private void send(long id,boolean ok,Object obj){if(id<=0||web==null)return;String value=obj instanceof JSONObject||obj instanceof JSONArray?obj.toString():JSONObject.quote(String.valueOf(obj));web.evaluateJavascript("window.BSNative&&window.BSNative.receive("+id+","+ok+","+value+")",null);}
    private void event(String type,JSONObject obj){if(web!=null)web.evaluateJavascript("window.BSNative&&window.BSNative.event("+JSONObject.quote(type)+","+obj.toString()+")",null);}
    public final class Bridge {
        @JavascriptInterface public void request(long id,String action,String params){main.post(()->{
            try{
                JSONObject j=new JSONObject(params);
                switch(action){
                    case "integrationContext":send(id,true,integrationContext());break;
                    case "returnIntegration":returnIntegration(j);send(id,true,new JSONObject());break;
                    case "scan": startScan(id);break;
                    case "connect": connect(id);break;
                    case "subscribe": subscribe(id,UUID.fromString(j.getString("uuid")));break;
                    case "write": write(id,j.getJSONArray("bytes"));break;
                    case "disconnect": closeGatt();send(id,true,new JSONObject());break;
                    case "calculate": calculate(id,params);break;
                    case "fullscreen": send(id,true,new JSONObject().put("active",setBodyScanImmersive(!immersive)));break;
                    case "sharePdf": {
                        Uri pdf=StudentReportPdf.create(MainActivity.this,j);
                        Intent share=new Intent(Intent.ACTION_SEND);
                        share.setType("application/pdf");share.putExtra(Intent.EXTRA_STREAM,pdf);
                        share.setClipData(ClipData.newUri(getContentResolver(),"Relatório BodyScan 360",pdf));
                        share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(share,"Compartilhar relatório"));send(id,true,new JSONObject());break;
                    }
                    case "copy": ((ClipboardManager)getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("BodyScan resultado local",j.getString("text")));send(id,true,new JSONObject());break;
                    default:send(id,false,"Ação não permitida.");
                }
            }catch(Throwable e){send(id,false,"Operação local não concluída: "+e.getClass().getSimpleName());}
        });}
    }
    private boolean hasPermissions(){return checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN)==PackageManager.PERMISSION_GRANTED&&checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)==PackageManager.PERMISSION_GRANTED;}
    private void startScan(long id){
        if(scanId!=0){send(id,false,"Busca já em andamento.");return;}
        chosen=null;scanId=id;
        if(!hasPermissions()){requestPermissions(new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT},50);return;}
        scanNow();
    }
    @Override public void onRequestPermissionsResult(int rc,String[] p,int[] g){super.onRequestPermissionsResult(rc,p,g);if(rc==50&&scanId!=0){if(hasPermissions())scanNow();else scanFail("Permita dispositivos próximos para conectar a balança.");}}
    private void scanFail(String reason){long id=scanId;scanId=0;stopScan();send(id,false,reason);}
    private void stopScan(){if(scanner!=null){try{scanner.stopScan(scanCallback);}catch(Exception ignored){}scanner=null;}}
    private final ScanCallback scanCallback=new ScanCallback(){
        @Override public void onScanResult(int type,ScanResult result){main.post(()->{
            if(scanId==0)return;ScanRecord rec=result.getScanRecord();
            if(rec==null||!"Relaxmedic".equalsIgnoreCase(rec.getDeviceName()))return;
            BluetoothDevice d=result.getDevice();found.put(d.getAddress(),d);
        });}
        @Override public void onScanFailed(int error){main.post(()->scanFail("Busca Bluetooth falhou: "+error));}
    };
    private void scanNow(){
        if(adapter==null||!adapter.isEnabled()){scanFail("Ative o Bluetooth do tablet.");return;}
        found.clear();scanner=adapter.getBluetoothLeScanner();
        if(scanner==null){scanFail("Bluetooth LE indisponível.");return;}
        try{
            ScanFilter filter=new ScanFilter.Builder().setDeviceName("Relaxmedic").build();
            scanner.startScan(Collections.singletonList(filter),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scanCallback);
        }catch(Exception e){scanFail("Não foi possível iniciar a busca.");return;}
        final long id=scanId;main.postDelayed(()->{
            if(scanId!=id)return;stopScan();
            if(found.isEmpty()){scanFail("Balança não encontrada. Ligue-a e feche RelaxFit/nRF Connect.");return;}
            ArrayList<BluetoothDevice> devices=new ArrayList<>(found.values());String[] labels=new String[devices.size()];
            for(int i=0;i<labels.length;i++){String address=devices.get(i).getAddress();labels[i]="Relaxmedic • "+address.substring(Math.max(0,address.length()-5));}
            AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Selecione a balança").setItems(labels,(d,index)->{if(scanId!=id)return;chosen=devices.get(index);scanId=0;send(id,true,new JSONObject());}).setNegativeButton("Cancelar",(d,w)->scanFail("Seleção cancelada.")).setOnCancelListener(d->scanFail("Seleção cancelada.")).create();
            dialog.show();main.postDelayed(()->{if(scanId==id){dialog.dismiss();scanFail("Tempo de seleção excedido.");}},9000);
        },4500);
    }
    private void connect(long id){
        if(chosen==null||!hasPermissions()){send(id,false,"Selecione uma balança.");return;}
        closeGatt();connectId=id;
        gatt=chosen.connectGatt(this,false,callback,BluetoothDevice.TRANSPORT_LE);
        if(gatt==null){connectId=0;send(id,false,"Conexão não iniciada.");return;}
        main.postDelayed(()->{if(connectId==id){closeGatt();}},10000);
    }
    private void closeGatt(){
        long ci=connectId,oi=opId;connectId=0;opId=0;opKind="";
        BluetoothGatt old=gatt;gatt=null;
        if(old!=null){try{old.disconnect();old.close();}catch(Exception ignored){}}
        send(ci,false,"Conexão encerrada.");send(oi,false,"Operação interrompida.");
    }
    private BluetoothGattCharacteristic characteristic(UUID id){
        BluetoothGattService s=gatt==null?null:gatt.getService(SERVICE);return s==null?null:s.getCharacteristic(id);
    }
    private void opStart(long id,String kind){opId=id;opKind=kind;main.postDelayed(()->{if(opId==id){opFinish(false,"Tempo da operação Bluetooth excedido.");closeGatt();event("disconnect",new JSONObject());}},8000);}
    private void opFinish(boolean ok,String reason){long id=opId;opId=0;opKind="";send(id,ok,ok?new JSONObject():reason);}
    private void subscribe(long id,UUID u){
        if(opId!=0||(!u.equals(LIVE)&&!u.equals(RESULT))){send(id,false,"Canal ocupado ou inválido.");return;}
        BluetoothGattCharacteristic c=characteristic(u);if(c==null){send(id,false,"Canal não encontrado.");return;}
        BluetoothGattDescriptor d=c.getDescriptor(CCCD);int props=c.getProperties();boolean indicate=u.equals(RESULT);
        if(d==null||(props&(indicate?BluetoothGattCharacteristic.PROPERTY_INDICATE:BluetoothGattCharacteristic.PROPERTY_NOTIFY))==0||!gatt.setCharacteristicNotification(c,true)){send(id,false,"Notificação indisponível.");return;}
        byte[] bytes=indicate?BluetoothGattDescriptor.ENABLE_INDICATION_VALUE:BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE;
        opStart(id,"subscribe");
        boolean ok;if(Build.VERSION.SDK_INT>=33)ok=gatt.writeDescriptor(d,bytes)==BluetoothStatusCodes.SUCCESS;else{d.setValue(bytes);ok=gatt.writeDescriptor(d);}
        if(!ok)opFinish(false,"Ativação do canal recusada.");
    }
    private void write(long id,JSONArray arr)throws JSONException{
        if(opId!=0||arr.length()!=20){send(id,false,"Pacote inválido ou canal ocupado.");return;}
        byte[] bytes=new byte[20];int sum=0;for(int i=0;i<20;i++){int n=arr.getInt(i);if(n<0||n>255)throw new JSONException("Byte inválido");bytes[i]=(byte)n;if(i>=3&&i<19)sum+=n;}
        int command=bytes[3]&255;
        if((sum&31)!=(bytes[19]&255)||bytes[2]!=0||(command!=0xb0&&command!=0xba)){send(id,false,"Comando bloqueado.");return;}
        BluetoothGattCharacteristic c=characteristic(WRITE);if(c==null||(c.getProperties()&BluetoothGattCharacteristic.PROPERTY_WRITE)==0){send(id,false,"Escrita indisponível.");return;}
        opStart(id,"write");boolean ok;if(Build.VERSION.SDK_INT>=33)ok=gatt.writeCharacteristic(c,bytes,BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT)==BluetoothStatusCodes.SUCCESS;else{c.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);c.setValue(bytes);ok=gatt.writeCharacteristic(c);}
        if(!ok)opFinish(false,"Escrita recusada.");
    }
    private void packet(BluetoothGatt g,BluetoothGattCharacteristic c,byte[] bytes){if(bytes==null)return;byte[] safe=bytes.clone();UUID u=c.getUuid();main.post(()->{if(gatt!=g||!(LIVE.equals(u)||RESULT.equals(u))||safe.length!=20)return;try{JSONArray a=new JSONArray();for(byte v:safe)a.put(v&255);event("frame",new JSONObject().put("channel",u.toString()).put("bytes",a));}catch(JSONException ignored){}});}
    private final BluetoothGattCallback callback=new BluetoothGattCallback(){
        @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state){main.post(()->{if(gatt!=g)return;if(status==BluetoothGatt.GATT_SUCCESS&&state==BluetoothProfile.STATE_CONNECTED){if(!g.discoverServices()){closeGatt();event("disconnect",new JSONObject());}}else{closeGatt();event("disconnect",new JSONObject());}});}
        @Override public void onServicesDiscovered(BluetoothGatt g,int status){main.post(()->{if(gatt!=g)return;if(status!=BluetoothGatt.GATT_SUCCESS||characteristic(WRITE)==null||characteristic(LIVE)==null||characteristic(RESULT)==null){closeGatt();event("disconnect",new JSONObject());return;}long id=connectId;connectId=0;send(id,true,new JSONObject());});}
        @Override public void onDescriptorWrite(BluetoothGatt g,BluetoothGattDescriptor d,int status){main.post(()->{if(gatt==g&&"subscribe".equals(opKind))opFinish(status==BluetoothGatt.GATT_SUCCESS,"Ativação do canal falhou.");});}
        @Override public void onCharacteristicWrite(BluetoothGatt g,BluetoothGattCharacteristic c,int status){main.post(()->{if(gatt==g&&"write".equals(opKind))opFinish(status==BluetoothGatt.GATT_SUCCESS,"Escrita não confirmada.");});}
        @Override public void onCharacteristicChanged(BluetoothGatt g,BluetoothGattCharacteristic c){if(Build.VERSION.SDK_INT<33)packet(g,c,c.getValue());}
        @Override public void onCharacteristicChanged(BluetoothGatt g,BluetoothGattCharacteristic c,byte[] v){packet(g,c,v);}
    };
    private void calculate(long id,String input){
        if(calcId!=0){send(id,false,"Motor local ocupado.");return;}
        calcId=id;calcInput=input;
        try{engineBound=bindService(new Intent(this,EngineService.class),engineConn,BIND_AUTO_CREATE);if(!engineBound){calcFail("Não foi possível iniciar o motor.");return;}}
        catch(Exception e){calcFail("Não foi possível iniciar o motor.");return;}
        main.postDelayed(()->{if(calcId==id)calcFail("Tempo de cálculo excedido.");},32000);
    }
    @Override protected void onDestroy(){stopScan();closeGatt();unbindEngine();if(web!=null){web.removeJavascriptInterface("AndroidBridge");web.destroy();web=null;}super.onDestroy();}
}
