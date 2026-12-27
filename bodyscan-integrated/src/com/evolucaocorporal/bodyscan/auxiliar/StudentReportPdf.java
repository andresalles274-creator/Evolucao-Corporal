package com.evolucaocorporal.bodyscan.auxiliar;

import android.content.Context;
import android.graphics.*;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import java.io.*;
import java.text.NumberFormat;
import java.util.*;
import org.json.*;

/** PDF de uma única avaliação local. Não calcula novos indicadores nem classificações. */
final class StudentReportPdf {
    static final String[][] FIELDS={
    {"weight","Peso corporal","kg"},
    {"fat_percent","Gordura corporal","%"},
    {"muscle_kg","Massa muscular","kg"},
    {"lean_percent","Massa magra","%"},
    {"skeletal_muscle_percent","Músculo esquelético","%"},
    {"water_percent","Água corporal","%"},
    {"bmi","IMC","kg/m²"},
    {"fat_mass","Massa de gordura","kg"},
    {"bone_kg","Massa óssea","kg"},
    {"visceral_fat_index","Gordura visceral","índice"},
    {"subcutaneous_fat_percent","Gordura subcutânea","%"},
    {"protein_percent","Proteína","%"},
    {"bmr_kcal","Metabolismo basal","kcal/dia"},
    {"body_age","Idade corporal","anos"}
    };
    static final String[][] SEGMENTS={
    {"Braço direito","right_arm_kg","right_arm_fat_kg"},
    {"Braço esquerdo","left_arm_kg","left_arm_fat_kg"},
    {"Tronco","trunk_kg","trunk_fat_kg"},
    {"Perna direita","right_leg_kg","right_leg_fat_kg"},
    {"Perna esquerda","left_leg_kg","left_leg_fat_kg"}
    };
    static final int NAVY=0xff132b39,INK=0xff183443,MUTED=0xff54707f,TEAL=0xff24788b,GOLD=0xffc5a268,LINE=0xffdbe5e9,BG=0xfff2f6f8;
    static final int WIDTH=595,HEIGHT=842;
    private final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final JSONObject metrics;
    private final Canvas c;
    private StudentReportPdf(Canvas c,JSONObject metrics){this.c=c;this.metrics=metrics;}

    static Uri create(Context context,JSONObject data)throws Exception{
        JSONObject metrics=data.getJSONObject("metrics");
        JSONObject w=metrics.optJSONObject("weight");
        if(w==null || !Double.isFinite(w.optDouble("value")) || w.optDouble("value")<=0 || w.optDouble("value")>300)throw new IllegalArgumentException("Peso indisponível");
        boolean simple="simple".equals(data.optString("layout"));
        File directory=new File(context.getCacheDir(),"shared-reports");
        if(!directory.isDirectory()&&!directory.mkdirs())throw new IOException("Pasta indisponível");
        File[] old=directory.listFiles();
        if(old!=null)for(File f:old)if(f.isFile()&&f.lastModified()<System.currentTimeMillis()-86400000L)f.delete();
        String filename=UUID.randomUUID().toString()+(simple?"-simples.pdf":"-padrao.pdf");
        File file=new File(directory,filename);
        PdfDocument pdf=new PdfDocument();
        try{
            PdfDocument.Page page=pdf.startPage(new PdfDocument.PageInfo.Builder(WIDTH,HEIGHT,1).create());
            StudentReportPdf renderer=new StudentReportPdf(page.getCanvas(),metrics);
            renderer.draw(context,data,simple);
            pdf.finishPage(page);
            try(FileOutputStream os=new FileOutputStream(file)){pdf.writeTo(os);}
        }catch(Exception e){file.delete();throw e;}finally{pdf.close();}
        return Uri.parse("content://"+context.getPackageName()+".reports/"+filename);
    }
    private void rect(float x,float y,float w,float h,int col){p.setColor(col);p.setStyle(Paint.Style.FILL);c.drawRect(x,y,x+w,y+h,p);}
    private void rounded(float x,float y,float w,float h,int col,float radius){p.setColor(col);p.setStyle(Paint.Style.FILL);c.drawRoundRect(x,y,x+w,y+h,radius,radius,p);}
    private static String clean(String s,int max){s=s.replaceAll("[\\p{Cc}\\p{Cf}]"," ").trim();return s.length()>max?s.substring(0,max):s;}
    private void text(String s,float x,float y,float max,float size,int color,boolean bold){
        p.setTypeface(Typeface.create("sans-serif",bold?Typeface.BOLD:Typeface.NORMAL));p.setTextSize(size);p.setColor(color);p.setStyle(Paint.Style.FILL);
        s=clean(s,160);if(p.measureText(s)>max){int n=p.breakText(s,true,Math.max(0,max-p.measureText("…")),null);s=s.substring(0,n)+"…";}
        c.drawText(s,x,y,p);
    }
    private String val(String key,String unit){
        JSONObject m=metrics.optJSONObject(key);if(m==null)return "—";
        double n=m.optDouble("value",Double.NaN);if(!Double.isFinite(n)||n<0||n>100000)return "—";
        int digits=key.equals("weight")||key.endsWith("_kg")||key.equals("fat_mass")?2:key.endsWith("_percent")||key.equals("bmi")?1:0;
        NumberFormat f=NumberFormat.getNumberInstance(new Locale("pt","BR"));f.setMinimumFractionDigits(digits);f.setMaximumFractionDigits(digits);
        return f.format(n)+(unit.isEmpty()?"":" "+unit);
    }
    private String source(String key){
        JSONObject m=metrics.optJSONObject(key);if(m==null||!Double.isFinite(m.optDouble("value",Double.NaN)))return "Não disponível";
        String s=m.optString("source");switch(s){case "Bluetooth":return "Bluetooth";case "Cálculo":return "Cálculo";case "Informado":return "Informado";default:return "Estimativa";}
    }
    private void title(String s,float y){text(s,28,y,539,15,NAVY,true);rect(28,y+6,539,1,LINE);}
    private void draw(Context context,JSONObject data,boolean simple){
        c.drawColor(Color.WHITE);rect(0,0,WIDTH,95,NAVY);rect(0,95,WIDTH,4,GOLD);
        text("EVOLUÇÃO CORPORAL",28,27,540,12,GOLD,true);
        text("BodyScan 360",28,56,540,26,Color.WHITE,true);
        text(simple?"Resumo de avaliação  •  Layout simples":"Relatório de composição corporal  •  Layout padrão",28,79,540,12,0xffd7e4e9,false);
        String name=clean(data.optString("name"),60);
        text(name.isEmpty()?"Avaliação individual":name,28,121,539,17,NAVY,true);
        text("Medição: "+clean(data.optString("date"),40),28,139,539,11,MUTED,false);
        JSONObject profile=data.optJSONObject("profile");
        if(profile!=null){String sex="female".equals(profile.optString("sex"))?"Feminino":"Masculino";
            String mode="athlete".equals(profile.optString("mode"))?"Atleta":"Normal";
            text(profile.optInt("age")+" anos  |  "+profile.optInt("height")+" cm  |  "+sex+"  |  Modo "+mode,28,155,539,11,MUTED,false);}
        title("Composição corporal",182);
        if(simple){
            for(int i=0;i<FIELDS.length;i++){
                String[] f=FIELDS[i];float x=28+(i%2)*273,y=195+(i/2)*33;
                text(f[1],x,y+10,132,10,MUTED,true);text(val(f[0],f[2]),x+136,y+10,126,12,INK,true);
                text(source(f[0]),x,y+23,262,8,MUTED,false);rect(x,y+29,263,0.65f,LINE);
            }
            title("Distribuição por segmento",447);drawSegments(28,460,539,37);
        } else {
            for(int i=0;i<FIELDS.length;i++){String[] f=FIELDS[i];float x=28+(i%3)*182,y=195+(i/3)*50;
                rounded(x,y,174,45,BG,5);rect(x,y+5,2,35,TEAL);
                text(f[1],x+8,y+12,158,9,MUTED,true);text(val(f[0],f[2]),x+8,y+29,158,15,INK,true);
                text(source(f[0]),x+8,y+40,158,8,MUTED,false);
            }
            title("Distribuição por segmento",465);rounded(28,478,104,177,NAVY,7);
            try(InputStream in=context.getAssets().open("bodyscan-assets/reference-hologram-idle.png")){
                BitmapFactory.Options o=new BitmapFactory.Options();o.inSampleSize=2;Bitmap b=BitmapFactory.decodeStream(in,null,o);
                if(b!=null){c.drawBitmap(b,null,new RectF(44,484,116,643),p);b.recycle();}
            }catch(IOException ignored){}
            drawSegments(144,478,423,35);
        }
        rect(28,702,539,1,LINE);
        text("RELATÓRIO EXPERIMENTAL • LEITURA LOCAL",28,723,539,10,TEAL,true);
        text("Peso recebido por Bluetooth. IMC calculado com o perfil informado.",28,742,539,10,MUTED,false);
        text("Estimativas de composição em validação; não constituem diagnóstico nem metas clínicas.",28,756,539,10,MUTED,false);
        text("— = sem dado disponível. Informado = valor inserido manualmente.",28,770,539,10,MUTED,false);
        text("Compartilhamento somente com autorização da pessoa avaliada.",28,784,539,10,MUTED,false);
        rect(28,801,539,1,LINE);text("Evolução Corporal  •  BodyScan 360 Premium",28,818,490,9,MUTED,true);text("1 / 1",532,818,40,9,MUTED,false);
    }
    private void drawSegments(float x,float y,float width,float row){
        float a=width*.40f,b=width*.30f;
        rounded(x,y,width,22,0xffdfedf0,4);
        text("Região",x+7,y+15,a-9,10,NAVY,true);text("Músculo (kg)",x+a+5,y+15,b-8,10,NAVY,true);text("Gordura (kg)",x+a+b+5,y+15,b-8,10,NAVY,true);
        for(int i=0;i<SEGMENTS.length;i++){String[] s=SEGMENTS[i];float top=y+23+i*row;
            if(i%2==0)rect(x,top,width,row-1,BG);
            text(s[0],x+7,top+14,a-10,10,INK,true);
            text(val(s[1],""),x+a+5,top+13,b-8,12,INK,true);text(source(s[1]),x+a+5,top+25,b-8,8,MUTED,false);
            text(val(s[2],""),x+a+b+5,top+13,b-8,12,INK,true);text(source(s[2]),x+a+b+5,top+25,b-8,8,MUTED,false);
        }
    }
}
