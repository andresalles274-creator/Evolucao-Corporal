package com.evolucaocorporal.bodyscan.auxiliar;

import android.app.Service;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.*;
import com.icomon.icbodyfatalgorithms.ICBodyFatAlgorithms;
import java.io.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.*;
import org.json.*;

public final class EngineService extends Service {
    private static final String SHA="7716bdb6ea794487ed4f89b2692adc3b0a765b0cf32f167548cdc6d7512123f6";
    private static final String LIB="libICBodyFatAlgorithms.so";
    private static final String ENTRY="lib/arm64-v8a/"+LIB;
    private static final long MAX_ZIP=100L*1024*1024, MAX_LIB=2L*1024*1024;
    private boolean loaded=false, busy=false;
    private final Messenger receiver=new Messenger(new Handler(Looper.getMainLooper(), m -> {
        if (m.what!=1 || m.replyTo==null || busy) return true;
        busy=true;
        Messenger reply=m.replyTo;
        String uri=m.getData().getString("uri","");
        String input=m.getData().getString("input","");
        new Thread(() -> {
            String report;
            try { report=input.isEmpty()?runTest(uri):calculate(input); }
            catch (Throwable e) { report="TESTE NÃO CONCLUÍDO\n"+e.getClass().getSimpleName()+": "+safe(e.getMessage()); }
            Message answer=Message.obtain(null,2);
            Bundle b=new Bundle();b.putString("report",report);answer.setData(b);
            try { reply.send(answer); } catch (RemoteException ignored) {}
            new Handler(Looper.getMainLooper()).post(() -> busy=false);
        },"engine-test").start();
        return true;
    }));
    @Override public IBinder onBind(Intent i){return receiver.getBinder();}
    private static String safe(String msg){if(msg==null)return "sem detalhes";return msg.replaceAll("/data/[^\\s]+","[arquivo privado]").substring(0,Math.min(500,msg.replaceAll("/data/[^\\s]+","[arquivo privado]").length()));}
    private static byte[] readBounded(InputStream in, long max) throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[32768];long n=0;int len;
        while((len=in.read(buf))!=-1){n+=len;if(n>max)throw new IOException("Arquivo acima do limite.");out.write(buf,0,len);}
        return out.toByteArray();
    }
    private static byte[] findLibrary(InputStream in) throws IOException {
        try (ZipInputStream z=new ZipInputStream(in)) {
            ZipEntry e;int entries=0;
            while((e=z.getNextEntry())!=null && ++entries<=20000) {
                if(ENTRY.equals(e.getName()))return readBounded(z,MAX_LIB);
                if("split_config.arm64_v8a.apk".equals(e.getName())) {
                    byte[] apk=readBounded(z,16L*1024*1024);
                    byte[] found=findLibrary(new ByteArrayInputStream(apk));
                    if(found!=null)return found;
                }
                z.closeEntry();
            }
        }
        return null;
    }
    private byte[] installed() throws IOException {
        try {
            ApplicationInfo a=getPackageManager().getApplicationInfo("com.relaxmade.relaxfit",0);
            File lib=new File(a.nativeLibraryDir,LIB);
            if(lib.isFile())try(InputStream in=new FileInputStream(lib)){return readBounded(in,MAX_LIB);}catch(IOException ignored){}
            ArrayList<String> paths=new ArrayList<>();
            if(a.splitSourceDirs!=null)Collections.addAll(paths,a.splitSourceDirs);
            paths.add(a.sourceDir);
            for(String path:paths)try(ZipFile z=new ZipFile(path)){
                ZipEntry entry=z.getEntry(ENTRY);
                if(entry!=null)try(InputStream in=z.getInputStream(entry)){return readBounded(in,MAX_LIB);}
            }catch(IOException ignored){}
        }catch(android.content.pm.PackageManager.NameNotFoundException ignored){}
        return null;
    }
    private static String sha(byte[] b)throws Exception{
        StringBuilder s=new StringBuilder();for(byte v:MessageDigest.getInstance("SHA-256").digest(b))s.append(String.format(Locale.ROOT,"%02x",v&255));return s.toString();
    }
    private void load(String uri)throws Exception{
        if(loaded)return;
        byte[] bytes=null;
        if(uri.isEmpty())bytes=installed();
        else try(InputStream in=getContentResolver().openInputStream(Uri.parse(uri))){
            if(in==null)throw new IOException("Não foi possível abrir o arquivo.");
            // Accept only ZIP backups or APK files selected through Android's document picker.
            byte[] backup=readBounded(in,MAX_ZIP);
            bytes=findLibrary(new ByteArrayInputStream(backup));
        }
        if(bytes==null)throw new IOException("Módulo não encontrado. Selecione o ZIP do backup RelaxFit 1.4.5.");
        if(!SHA.equals(sha(bytes)))throw new SecurityException("Versão não reconhecida. Use o backup original RelaxFit 1.4.5.");
        File dir=getDir("engine",MODE_PRIVATE);
        File f=new File(dir,LIB);
        if(f.exists()&&!f.delete())throw new IOException("Não foi possível renovar o módulo local.");
        try(FileOutputStream out=new FileOutputStream(f)){
            if(!f.setReadOnly())throw new IOException("Não foi possível proteger o módulo.");
            out.write(bytes);out.getFD().sync();
        }
        System.load(f.getAbsolutePath());
        loaded=true;
    }
    private String calculate(String input) throws Exception {
        JSONObject j=new JSONObject(input);
        int age=j.getInt("age"),height=j.getInt("height"),wire=j.getInt("wire");
        double weight=j.getDouble("weight");
        String sex=j.getString("sex"),mode=j.getString("mode");
        JSONArray raw=j.getJSONArray("raw");
        if(age<18||age>120||height<100||height>250||!Double.isFinite(weight)||weight<=0||weight>300||
           wire<1||wire>44||raw.length()!=10||!Arrays.asList("male","female").contains(sex)||
           !Arrays.asList("normal","athlete").contains(mode)) throw new IllegalArgumentException("Perfil ou algoritmo fora dos limites.");
        // The A3 family uses a one-based algorithm identifier. Never substitute a guessed identifier.
        int alg=wire-1;
        if(alg==8||alg==10||alg==20)throw new IllegalArgumentException("Algoritmo exige formato de impedância diferente; validação pendente.");
        load("");
        HashMap<String,Object> m=new HashMap<>();
        m.put("weight",weight);m.put("height",height);m.put("age",age);
        m.put("standard",0);m.put("sex",sex.equals("male")?1:0);m.put("peopleType",mode.equals("athlete")?1:0);
        m.put("algType",alg);m.put("enableGirth",0);
        ArrayList<Double> imps=new ArrayList<>();
        for(int i=0;i<10;i++){double v=raw.getDouble(i);if(!Double.isFinite(v)||v<=0||v>6553.5)throw new IllegalArgumentException("Impedância inválida.");imps.add(v);if(i<5)m.put("imp"+(i+1),v);}
        m.put("imps",imps);m.put("impCount",10);
        HashMap<String,Object> res=ICBodyFatAlgorithms.native_calc(m);
        if(res==null||!positive(res.get("bmi"))||Math.abs(((Number)res.get("bmi")).doubleValue()-weight/Math.pow(height/100.0,2))>.2)
            throw new IllegalStateException("IMC de controle divergente.");
        JSONObject out=new JSONObject(),metrics=new JSONObject();
        String[][] keys={{"bfr","fat_percent"},{"water","water_percent"},{"sm","skeletal_muscle_percent"},{"bone","bone_kg"},{"vfal","visceral_fat_index"},{"bmr","bmr_kcal"},{"age","body_age"},{"leftArmMuscleMass","left_arm_kg"},{"rightArmMuscleMass","right_arm_kg"},{"trunkMuscleMass","trunk_kg"},{"leftLegMuscleMass","left_leg_kg"},{"rightLegMuscleMass","right_leg_kg"},{"subcutfat","subcutaneous_fat_percent"},{"protein","protein_percent"}};
        for(String[] pair:keys)if(positive(res.get(pair[0]))) {
            double n=((Number)res.get(pair[0])).doubleValue();
            if((pair[1].endsWith("_percent")&&n>100)||(pair[1].endsWith("_kg")&&n>weight))continue;
            metrics.put(pair[1],n);
        }
        if(positive(res.get("muscle"))){double v=((Number)res.get("muscle")).doubleValue();if(v<=100)metrics.put("muscle_kg",weight*v/100);}
        if(metrics.has("fat_percent")){double v=metrics.getDouble("fat_percent");metrics.put("lean_percent",100-v);metrics.put("fat_mass",weight*v/100);}
        out.put("algorithm_wire",wire);out.put("algorithm",alg);out.put("standard",0);out.put("metrics",metrics);
        out.put("verified",false);out.put("validation","Motor local; comparar com RelaxFit antes de uso em avaliações.");
        return out.toString();
    }
    private static boolean positive(Object v){return v instanceof Number && Double.isFinite(((Number)v).doubleValue()) && ((Number)v).doubleValue()>0;}
    private String runTest(String uri)throws Exception{
        if(!Arrays.asList(Build.SUPPORTED_ABIS).contains("arm64-v8a"))throw new UnsupportedOperationException("É necessário um Android ARM64.");
        load(uri);
        // Synthetic fixture, not a patient profile; no clinical values displayed or stored.
        // WLA18 = algorithm 17, a segmental model, used for compatibility only.
        HashMap<String,Object> m=new HashMap<>();
        m.put("weight",70.0);m.put("height",170);m.put("age",30);
        m.put("standard",0);m.put("sex",1);m.put("peopleType",0);m.put("algType",17);m.put("enableGirth",0);
        double[] values={30,320,320,260,260,25,290,290,235,235};
        ArrayList<Double> imps=new ArrayList<>();
        for(int i=0;i<values.length;i++){imps.add(values[i]);if(i<5)m.put("imp"+(i+1),values[i]);}
        m.put("imps",imps);m.put("impCount",imps.size());
        ICBodyFatAlgorithms.keyCalls.set(0); ICBodyFatAlgorithms.typeCalls.set(0);
        HashMap<String,Object> result=ICBodyFatAlgorithms.native_calc(m);
        if(result==null)return "MÓDULO CARREGADO\nJNI retornou sem resultado.";
        String[] total={"bmi","bfr","muscle","subcutfat","vfal","bone","water","protein","sm","bmr","age"};
        String[] segment={"leftArmMuscleMass","rightArmMuscleMass","trunkMuscleMass","leftLegMuscleMass","rightLegMuscleMass","leftArmBodyfatMass","rightArmBodyfatMass","trunkBodyfatMass","leftLegBodyfatMass","rightLegBodyfatMass"};
        int count=0,seg=0;for(String k:total)if(positive(result.get(k)))count++;
        for(String k:segment)if(positive(result.get(k)))seg++;
        Object bmi=result.get("bmi");
        boolean bmiMatch=bmi instanceof Number && Math.abs(((Number)bmi).doubleValue()-70.0/1.7/1.7)<0.15;
        String status=(bmiMatch && count>=8 && seg>=5)?"TESTE SINTÉTICO RESPONDEU":"VALIDAÇÃO AINDA PENDENTE";
        return status+"\nMÓDULO CARREGADO • SHA-256 OK\nJNI executado: SIM\nCallbacks de chaves: "+ICBodyFatAlgorithms.keyCalls.get()+"\nCallbacks de tipos: "+ICBodyFatAlgorithms.typeCalls.get()+"\nIMC de controle correto: "+(bmiMatch?"SIM":"NÃO")+"\nCampos retornados: "+result.size()+"\nMarcadores totais positivos: "+count+"/"+total.length+"\nMarcadores segmentares positivos: "+seg+"/"+segment.length+"\nTeste sintético WLA18 (17)\nNão é uma avaliação corporal. O algoritmo da balança ainda precisa ser confirmado.";
    }
}
