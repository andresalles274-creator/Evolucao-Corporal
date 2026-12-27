package com.evolucaocorporal.bodyscan.auxiliar;

import android.content.*;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** Compartilha somente um PDF temporário por URI com permissão concedida pelo Android. */
public final class ReportShareProvider extends ContentProvider {
    @Override public boolean onCreate(){return true;}
    private File file(Uri uri)throws FileNotFoundException{
        if(uri==null||uri.getPathSegments().size()!=1||!uri.getPathSegments().get(0).matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-(padrao|simples)\\.pdf"))throw new FileNotFoundException();
        File f=new File(new File(getContext().getCacheDir(),"shared-reports"),uri.getPathSegments().get(0));
        if(!f.isFile())throw new FileNotFoundException();return f;
    }
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
        if(!"r".equals(mode))throw new FileNotFoundException("Somente leitura");
        return ParcelFileDescriptor.open(file(uri),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public String getType(Uri uri){return "application/pdf";}
    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sort){
        String[] columns=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
        MatrixCursor out=new MatrixCursor(columns);
        try{File f=file(uri);Object[] row=new Object[columns.length];
            for(int i=0;i<columns.length;i++){if(OpenableColumns.DISPLAY_NAME.equals(columns[i]))row[i]=f.getName().endsWith("-simples.pdf")?"BodyScan360-Resumo.pdf":"BodyScan360-Relatorio.pdf";else if(OpenableColumns.SIZE.equals(columns[i]))row[i]=f.length();}
            out.addRow(row);
        }catch(FileNotFoundException ignored){}return out;
    }
    @Override public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues values,String selection,String[] args){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String selection,String[] args){throw new UnsupportedOperationException();}
}
