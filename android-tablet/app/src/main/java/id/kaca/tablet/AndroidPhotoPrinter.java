package id.kaca.tablet;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.List;

/**
 * Android's print spooler discovers printers through installed Print Services.
 * Custom 4R and 2R media sizes are hints; the printer/driver must support them.
 * Never claim a print job completed until the system print service confirms it.
 */
final class AndroidPhotoPrinter {
    private AndroidPhotoPrinter(){}

    static JSONObject services(Activity activity){
        JSONObject result=new JSONObject();
        try {
            PrintManager pm=(PrintManager)activity.getSystemService(Context.PRINT_SERVICE);
            result.put("available",pm!=null);
            JSONArray names=new JSONArray();
            Intent intent=new Intent("android.printservice.PrintService");
            List<ResolveInfo> services=activity.getPackageManager().queryIntentServices(intent,0);
            for(ResolveInfo service:services){
                CharSequence label=service.loadLabel(activity.getPackageManager());
                names.put(label==null?service.serviceInfo.packageName:label.toString());
            }
            result.put("services",names);
            // USB enumeration identifies hardware only, not a working print driver.
            // Actual output still uses Android PrintManager / installed PrintService.
            JSONArray attached=new JSONArray();
            android.hardware.usb.UsbManager usb=(android.hardware.usb.UsbManager)
                activity.getSystemService(Context.USB_SERVICE);
            if(usb!=null)for(android.hardware.usb.UsbDevice d:usb.getDeviceList().values()){
                boolean printer=d.getDeviceClass()==android.hardware.usb.UsbConstants.USB_CLASS_PRINTER;
                for(int i=0;i<d.getInterfaceCount();i++){
                    printer|=d.getInterface(i).getInterfaceClass()==android.hardware.usb.UsbConstants.USB_CLASS_PRINTER;
                }
                if(!printer)continue;
                JSONObject row=new JSONObject();
                row.put("name",d.getProductName()==null?"Printer USB":d.getProductName());
                row.put("vendorId",String.format(java.util.Locale.ROOT,"%04X",d.getVendorId()));
                row.put("productId",String.format(java.util.Locale.ROOT,"%04X",d.getProductId()));
                row.put("permission",usb.hasPermission(d));
                attached.put(row);
            }
            result.put("usbPrinters",attached);
            result.put("note","Printer fisik dipilih/ditemukan melalui dialog Cetak Android; daftar ini hanya layanan cetak terpasang, bukan konfirmasi koneksi printer.");
        }catch(Exception e){try{result.put("available",false);result.put("error",e.getMessage());}catch(Exception ignored){}}
        return result;
    }

    private static final class Paper {
        final String id,name;
        final int widthMils,heightMils;
        Paper(String id,String name,int w,int h){this.id=id;this.name=name;this.widthMils=w;this.heightMils=h;}
    }
    static Paper paper(String selected){
        switch(selected){
            case "2R": return new Paper("KACA_2R","2R 2.5 x 3.5 inci",2500,3500);
            case "2R_STRIP": return new Paper("KACA_2R_STRIP","2R strip 2 x 6 inci",2000,6000);
            default: return new Paper("KACA_4R","4R 4 x 6 inci",4000,6000);
        }
    }
    static void print(Activity activity,Uri image,String selected,String fitting,boolean photoLandscape){
        if(image==null)throw new IllegalStateException("Belum ada foto hasil untuk dicetak.");
        PrintManager manager=(PrintManager)activity.getSystemService(Context.PRINT_SERVICE);
        if(manager==null)throw new IllegalStateException("Layanan Cetak Android tidak tersedia.");
        Paper chosen=paper(selected);
        boolean landscape=photoLandscape && !"2R_STRIP".equals(selected);
        PrintAttributes.MediaSize size=new PrintAttributes.MediaSize(chosen.id,chosen.name,chosen.widthMils,chosen.heightMils);
        if(landscape)size=size.asLandscape();
        final int pointsW=Math.round(size.getWidthMils()*72f/1000f),pointsH=Math.round(size.getHeightMils()*72f/1000f);
        final boolean crop="fill".equals(fitting);
        final PrintAttributes options=new PrintAttributes.Builder()
                .setMediaSize(size)
                .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                .setResolution(new PrintAttributes.Resolution("kaca300","300 DPI",300,300))
                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                .build();
        // Page size and printable margins negotiated by the installed Print Service, in PDF points.
        // The PDF remains full media size; photo content is constrained to the printable rectangle.
        final int[] pagePoints={pointsW,pointsH,0,0,0,0};
        PrintDocumentAdapter adapter=new PrintDocumentAdapter(){
            @Override public void onLayout(PrintAttributes oldAttributes,PrintAttributes newAttributes,
                                           CancellationSignal cancel,LayoutResultCallback callback,Bundle extras){
                if(cancel.isCanceled()){callback.onLayoutCancelled();return;}
                // Print Services may substitute a supported paper size in the system dialog.
                // Match the PDF page to the final negotiated media, not only our initial 2R/4R hint.
                PrintAttributes.MediaSize negotiated=newAttributes==null?null:newAttributes.getMediaSize();
                int negotiatedW=negotiated==null?pointsW:Math.round(negotiated.getWidthMils()*72f/1000f);
                int negotiatedH=negotiated==null?pointsH:Math.round(negotiated.getHeightMils()*72f/1000f);
                if(negotiatedW<1||negotiatedH<1){callback.onLayoutFailed("Ukuran kertas dari layanan printer tidak valid.");return;}
                PrintAttributes.Margins margins=newAttributes==null?null:newAttributes.getMinMargins();
                int left=margins==null?0:Math.max(0,Math.round(margins.getLeftMils()*72f/1000f));
                int top=margins==null?0:Math.max(0,Math.round(margins.getTopMils()*72f/1000f));
                int right=margins==null?0:Math.max(0,Math.round(margins.getRightMils()*72f/1000f));
                int bottom=margins==null?0:Math.max(0,Math.round(margins.getBottomMils()*72f/1000f));
                // Guard against malformed driver margins leaving no printable area.
                left=Math.min(left,negotiatedW-1);right=Math.min(right,negotiatedW-left-1);
                top=Math.min(top,negotiatedH-1);bottom=Math.min(bottom,negotiatedH-top-1);
                synchronized(pagePoints){pagePoints[0]=negotiatedW;pagePoints[1]=negotiatedH;
                    pagePoints[2]=left;pagePoints[3]=top;pagePoints[4]=right;pagePoints[5]=bottom;}
                PrintDocumentInfo info=new PrintDocumentInfo.Builder("KACA-ID-"+chosen.id+".pdf")
                        .setContentType(PrintDocumentInfo.CONTENT_TYPE_PHOTO).setPageCount(1).build();
                callback.onLayoutFinished(info,true);
            }
            @Override public void onWrite(android.print.PageRange[] pages,ParcelFileDescriptor destination,
                                          CancellationSignal cancel,WriteResultCallback callback){
                // This document contains exactly one page (index 0). Respect the
                // framework's requested ranges instead of writing an unrequested page.
                boolean includeOnlyPage=false;
                if(pages!=null)for(android.print.PageRange requested:pages){
                    if(requested!=null&&requested.getStart()<=0&&requested.getEnd()>=0){
                        includeOnlyPage=true;break;
                    }
                }
                if(!includeOnlyPage){callback.onWriteFinished(new android.print.PageRange[0]);return;}
                new Thread(()->{
                    PdfDocument doc=new PdfDocument();
                    try{
                        if(cancel.isCanceled()){callback.onWriteCancelled();return;}
                        BitmapFactory.Options bounds=new BitmapFactory.Options();
                        bounds.inJustDecodeBounds=true;
                        try(InputStream in=activity.getContentResolver().openInputStream(image)){
                            if(in==null)throw new IllegalStateException("Tidak dapat membaca foto.");
                            BitmapFactory.decodeStream(in,null,bounds);
                        }
                        if(bounds.outWidth<1||bounds.outHeight<1)throw new IllegalStateException("Foto kosong.");
                        int sampling=1;
                        while(bounds.outWidth/sampling>3600||bounds.outHeight/sampling>3600)sampling*=2;
                        BitmapFactory.Options decode=new BitmapFactory.Options();decode.inSampleSize=sampling;decode.inPreferredConfig=Bitmap.Config.ARGB_8888;
                        Bitmap photo;
                        try(InputStream in=activity.getContentResolver().openInputStream(image)){
                            photo=BitmapFactory.decodeStream(in,null,decode);
                        }
                        if(photo==null)throw new IllegalStateException("Tidak dapat mendekode foto.");
                        try{
                            final int outputW,outputH,marginLeft,marginTop,marginRight,marginBottom;
                            synchronized(pagePoints){outputW=pagePoints[0];outputH=pagePoints[1];
                                marginLeft=pagePoints[2];marginTop=pagePoints[3];
                                marginRight=pagePoints[4];marginBottom=pagePoints[5];}
                            PdfDocument.PageInfo pageInfo=new PdfDocument.PageInfo.Builder(outputW,outputH,1).create();
                            PdfDocument.Page page=doc.startPage(pageInfo);
                            Canvas canvas=page.getCanvas();
                            canvas.drawColor(Color.WHITE);
                            float printableLeft=marginLeft,printableTop=marginTop;
                            float printableW=Math.max(1,outputW-marginLeft-marginRight);
                            float printableH=Math.max(1,outputH-marginTop-marginBottom);
                            float scale=crop?Math.max(printableW/(float)photo.getWidth(),printableH/(float)photo.getHeight()):
                                               Math.min(printableW/(float)photo.getWidth(),printableH/(float)photo.getHeight());
                            float dw=photo.getWidth()*scale,dh=photo.getHeight()*scale;
                            float left=printableLeft+(printableW-dw)/2f,top=printableTop+(printableH-dh)/2f;
                            Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
                            if(crop){
                                canvas.save();canvas.clipRect(printableLeft,printableTop,printableLeft+printableW,printableTop+printableH);
                                canvas.drawBitmap(photo,null,new RectF(left,top,left+dw,top+dh),paint);
                                canvas.restore();
                            }else canvas.drawBitmap(photo,null,new RectF(left,top,left+dw,top+dh),paint);
                            doc.finishPage(page);
                        }finally{photo.recycle();}
                        if(cancel.isCanceled()){callback.onWriteCancelled();return;}
                        try(FileOutputStream out=new FileOutputStream(destination.getFileDescriptor())){doc.writeTo(out);}
                        callback.onWriteFinished(new android.print.PageRange[]{android.print.PageRange.ALL_PAGES});
                    }catch(Exception error){callback.onWriteFailed("Gagal membuat halaman cetak: "+error.getMessage());}
                    finally{doc.close();}
                },"KACA-Print-PDF").start();
            }
        };
        manager.print("KACA.ID - "+chosen.name,adapter,options);
    }
}
