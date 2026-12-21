package id.kaca.tablet;

import android.Manifest;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.hardware.usb.UsbManager;
import android.hardware.usb.UsbDevice;
import android.content.ContentResolver;
import java.io.OutputStream;
import java.io.IOException;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.content.ContentValues;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.util.Arrays;

/**
 * Runs the exact Windows sidebar, palette and responsive HTML/CSS shell.
 * Camera capture, signed offline license and sync reuse MainActivity's native Android code.
 * Does NOT claim DSLR, desktop print, Live Photo or full desktop backend support.
 */
public final class TabletActivity extends MainActivity {
    private static final String ASSET_ORIGIN="https://appassets.androidplatform.net";
    private static final int FILE_PICKER_REQUEST=230;
    private static final int VIDEO_CAPTURE_REQUEST=231;
    private static final int CAMERA_PERMISSION_REQUEST=232;
    private WebView web;
    private WebViewAssetLoader assetLoader;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest webCameraRequest;
    private Uri lastVideoUri,arResultUri;
    private static final String PTP_PERMISSION_ACTION="id.kaca.tablet.USB_CAMERA_PERMISSION";
    private int pendingUsbId=-1;
    private boolean pendingUsbCapture=false;
    private boolean usbReceiverRegistered=false;
    private final BroadcastReceiver ptpUsbPermissionReceiver=new BroadcastReceiver(){
        @Override public void onReceive(Context context, Intent intent){
            if(!PTP_PERMISSION_ACTION.equals(intent.getAction())||pendingUsbId<0)return;
            int id=pendingUsbId;boolean capture=pendingUsbCapture;
            pendingUsbId=-1;
            UsbManager manager=(UsbManager)getSystemService(USB_SERVICE);
            UsbDevice device=findPtpDevice(id);
            if(device==null){notice("Kamera USB dilepas sebelum izin diberikan.");return;}
            if(manager==null||!intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED,false)||!manager.hasPermission(device)){
                notice("Izin kamera USB tidak diberikan. Pilih Izinkan untuk uji PTP.");return;
            }
            launchUsbWork(device,capture);
        }
    };

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        registerReceiver(ptpUsbPermissionReceiver,new IntentFilter(PTP_PERMISSION_ACTION),Context.RECEIVER_NOT_EXPORTED);
        usbReceiverRegistered=true;
    }


    @Override void draw() {
        // MainActivity uses these for native session processing callbacks.
        state=new TextView(this);
        preview=new ImageView(this);
        assetLoader=new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web=new WebView(this);
        WebSettings cfg=web.getSettings();
        cfg.setJavaScriptEnabled(true);
        cfg.setDomStorageEnabled(true);
        cfg.setAllowFileAccess(false);
        cfg.setAllowContentAccess(false);
        cfg.setAllowFileAccessFromFileURLs(false);
        cfg.setAllowUniversalAccessFromFileURLs(false);
        cfg.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new Bridge(),"AndroidBooth");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return assetLoader.shouldInterceptRequest(req.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String url=req.getUrl().toString();
                if(url.startsWith(ASSET_ORIGIN+"/assets/"))return false;
                safeOpen(url);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(fileCallback!=null)fileCallback.onReceiveValue(null);
                fileCallback=callback;
                try{startActivityForResult(params.createIntent(), FILE_PICKER_REQUEST);}
                catch(Exception e){fileCallback.onReceiveValue(null);fileCallback=null;return false;}
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest req){
                runOnUiThread(()->{
                    Uri origin=req.getOrigin();
                    if(origin==null || !"https".equals(origin.getScheme()) || !"appassets.androidplatform.net".equals(origin.getHost()) || !Arrays.asList(req.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                        req.deny();return;
                    }
                    webCameraRequest=req;
                    if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED){
                        req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});webCameraRequest=null;
                    } else requestPermissions(new String[]{Manifest.permission.CAMERA},CAMERA_PERMISSION_REQUEST);
                });
            }
        });
        setContentView(web);
        web.loadUrl(ASSET_ORIGIN+"/assets/www/index.html");
    }

    private void safeOpen(String raw){
        try{
            Uri uri=Uri.parse(raw);
            String host=uri.getHost();
            if(!"https".equalsIgnoreCase(uri.getScheme()))return;
            String path=uri.getPath();
            boolean arPage="injulyh-maker.github.io".equalsIgnoreCase(host)&&path!=null&&path.startsWith("/KACA.ID/");
            if(!"kacastudio.id".equalsIgnoreCase(host) && !"wa.me".equalsIgnoreCase(host) && !arPage)return;
            startActivity(new Intent(Intent.ACTION_VIEW,uri));
        }catch(Exception ignored){}
    }
    private void js(String expr){runOnUiThread(()->{if(web!=null)web.evaluateJavascript(expr,null);});}
    private void notice(String message){js("window.kacaAndroid?.notice("+JSONObject.quote(message)+")");}
    @Override void message(String m){notice(m);}
    @Override void updateStatus(){super.updateStatus();js("window.kacaAndroid?.statusChanged()");}

    @Override void combine(Uri source){
        Bitmap previous=lastResult;
        super.combine(source);
        if(lastResult==null||lastResult==previous)return;
        Bitmap bitmap=lastResult;
        int width=bitmap.getWidth();
        if(width<=0)return;
        int maxWidth=960;
        Bitmap scaled=width>maxWidth?Bitmap.createScaledBitmap(bitmap,maxWidth,Math.max(1,(int)((double)bitmap.getHeight()*maxWidth/width)),true):bitmap;
        ByteArrayOutputStream stream=new ByteArrayOutputStream();
        if(scaled.compress(Bitmap.CompressFormat.JPEG,75,stream)){
            String encoded=Base64.encodeToString(stream.toByteArray(),Base64.NO_WRAP);
            js("window.kacaAndroid?.onPhotoReady("+JSONObject.quote(encoded)+")");
        }
        if(scaled!=bitmap)scaled.recycle();
    }

    private void recordVideo(){
        try{
            verifiedLicense();
            ContentValues values=new ContentValues();
            values.put(MediaStore.Video.Media.DISPLAY_NAME,"KACA-VIDEO-"+System.currentTimeMillis()+".mp4");
            values.put(MediaStore.Video.Media.MIME_TYPE,"video/mp4");
            values.put(MediaStore.Video.Media.RELATIVE_PATH,"Movies/KACA-ID");
            lastVideoUri=getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI,values);
            Intent intent=new Intent(MediaStore.ACTION_VIDEO_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT,lastVideoUri);
            intent.putExtra(MediaStore.EXTRA_DURATION_LIMIT,prefs.getInt("video_duration_seconds",30));
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent,VIDEO_CAPTURE_REQUEST);
        }catch(Exception e){lastVideoUri=null;notice("Video tidak dapat dimulai: "+e.getMessage());}
    }

    private JSONObject uploadCloudARAsset(String arId,String assetName,InputStream source)throws Exception{
        String route="/api/agent/ar/v1/drafts/"+Uri.encode(arId)+"/assets/"+Uri.encode(assetName);
        URL url=new URL(MainActivity.CLOUD+route);
        MainActivity.HttpsURLConnectionFix.verifyHttps(url);
        HttpURLConnection connection=(HttpURLConnection)url.openConnection();
        connection.setConnectTimeout(20000);connection.setReadTimeout(180000);
        connection.setRequestMethod("PUT");connection.setDoOutput(true);
        connection.setChunkedStreamingMode(1024*1024);
        connection.setRequestProperty("Content-Type","application/octet-stream");
        connection.setRequestProperty("Accept","application/json");
        connection.setRequestProperty("X-Booth-Id",prefs.getString("booth_id",""));
        connection.setRequestProperty("X-Booth-Key",prefs.getString("booth_key",""));
        try(InputStream input=source;OutputStream output=connection.getOutputStream()){
            byte[] buffer=new byte[64*1024];int count;
            while((count=input.read(buffer))!=-1)output.write(buffer,0,count);
            output.flush();
        }
        int status=connection.getResponseCode();
        InputStream response=status>=200&&status<300?connection.getInputStream():connection.getErrorStream();
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        if(response!=null)try(InputStream input=response){byte[] buffer=new byte[4096];int count;while((count=input.read(buffer))!=-1)bytes.write(buffer,0,count);}
        connection.disconnect();
        JSONObject result=new JSONObject(bytes.toString("UTF-8"));
        if(status<200||status>=300)throw new Exception(result.optString("detail","Upload aset AR gagal (HTTP "+status+")"));
        return result;
    }

    private void deleteCloudARDraft(String arId){
        HttpURLConnection connection=null;
        try{
            URL url=new URL(MainActivity.CLOUD+"/api/agent/ar/v1/drafts/"+Uri.encode(arId));
            MainActivity.HttpsURLConnectionFix.verifyHttps(url);
            connection=(HttpURLConnection)url.openConnection();
            connection.setConnectTimeout(10000);connection.setReadTimeout(15000);
            connection.setRequestMethod("DELETE");
            connection.setRequestProperty("X-Booth-Id",prefs.getString("booth_id",""));
            connection.setRequestProperty("X-Booth-Key",prefs.getString("booth_key",""));
            connection.getResponseCode();
        }catch(Exception ignored){}finally{if(connection!=null)connection.disconnect();}
    }

    private void saveARQR(String dataUrl){
        if(lastResult==null||dataUrl==null||!dataUrl.startsWith("data:image/png;base64,")||dataUrl.length()>2200000){
            js("window.kacaAndroid?.onARPrintFailed('Data QR tidak valid atau terlalu besar.')");return;
        }
        worker.execute(()->{
            Bitmap qr=null,result=null;
            try{
                byte[] encoded=Base64.decode(dataUrl.substring("data:image/png;base64,".length()),Base64.DEFAULT);
                if(encoded.length<8||encoded.length>1536*1024||encoded[0]!=(byte)0x89||encoded[1]!=0x50||encoded[2]!=0x4e||encoded[3]!=0x47)
                    throw new IOException("PNG QR tidak valid.");
                qr=BitmapFactory.decodeByteArray(encoded,0,encoded.length);
                if(qr==null)throw new IOException("QR tidak dapat dibaca.");
                result=lastResult.copy(Bitmap.Config.ARGB_8888,true);
                Canvas canvas=new Canvas(result);
                int size=Math.max(96,Math.round(Math.min(result.getWidth(),result.getHeight())*.18f));
                int margin=Math.max(12,Math.round(size*.08f));
                int left=Math.max(0,Math.round(result.getWidth()*.035f));
                int top=Math.max(0,result.getHeight()-size-margin);
                Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
                paint.setColor(Color.WHITE);
                canvas.drawRect(left-margin,top-margin,left+size+margin,top+size+margin,paint);
                canvas.drawBitmap(qr,null,new Rect(left,top,left+size,top+size),paint);
                ContentValues values=new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME,"KACA-AR-QR-"+System.currentTimeMillis()+".jpg");
                values.put(MediaStore.Images.Media.MIME_TYPE,"image/jpeg");
                values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/KACA-ID/Results");
                Uri destination=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
                if(destination==null)throw new IOException("Tidak dapat menyimpan foto QR AR.");
                try(OutputStream output=getContentResolver().openOutputStream(destination)){
                    if(output==null||!result.compress(Bitmap.CompressFormat.JPEG,prefs.getInt("jpeg_quality",95),output))
                        throw new IOException("Foto dengan QR AR gagal disimpan.");
                }
                arResultUri=destination;
                js("window.kacaAndroid?.onARPrintReady()");
            }catch(Exception e){
                String message=e.getMessage()==null?"Gagal menyiapkan foto QR AR.":e.getMessage();
                js("window.kacaAndroid?.onARPrintFailed("+JSONObject.quote(message)+")");
            }finally{if(qr!=null)qr.recycle();if(result!=null)result.recycle();}
        });
    }

    private void printARPhotoWithQR(String media,String fitting){
        runOnUiThread(()->{
            try{
                if(arResultUri==null)throw new IllegalStateException("Foto dengan QR AR belum disiapkan.");
                if(!"4R".equals(media)&&!"2R".equals(media)&&!"2R_STRIP".equals(media))throw new IllegalArgumentException("Ukuran cetak tidak valid.");
                if(!"fit".equals(fitting)&&!"fill".equals(fitting))throw new IllegalArgumentException("Mode gambar tidak valid.");
                boolean landscape=lastResult!=null&&lastResult.getWidth()>lastResult.getHeight();
                AndroidPhotoPrinter.print(TabletActivity.this,arResultUri,media,fitting,landscape);
            }catch(Exception e){notice("Gagal mencetak foto dengan QR AR: "+e.getMessage());}
        });
    }

    private void publishARPhoto(String targetMindBase64,double targetAspectRatio){
        if(lastResult==null||lastVideoUri==null){notice("Ambil foto dan rekam video AR terlebih dahulu.");return;}
        if(!Double.isFinite(targetAspectRatio)||targetAspectRatio<=0.1||targetAspectRatio>10){notice("Rasio foto target AR tidak valid.");return;}
        if(targetMindBase64==null||targetMindBase64.length()>33554440){notice("Target MindAR melebihi batas 24 MiB.");return;}
        worker.execute(()->{
            String arId=null;File targetFile=null;
            try{
                verifiedLicense();
                if(prefs.getString("booth_id","").isEmpty()||prefs.getString("booth_key","").isEmpty())
                    throw new Exception("Aktifkan lisensi KACA Cloud pada tablet terlebih dahulu.");
                byte[] mind=Base64.decode(targetMindBase64,Base64.DEFAULT);
                if(mind.length==0||mind.length>24*1024*1024)throw new Exception("Target MindAR kosong atau lebih dari 24 MiB.");
                targetFile=new File(getCacheDir(),"kaca-ar-target-"+System.currentTimeMillis()+".jpg");
                try(FileOutputStream output=new FileOutputStream(targetFile)){
                    if(!lastResult.compress(Bitmap.CompressFormat.JPEG,95,output))throw new IOException("Foto target gagal dikompresi.");
                }
                String boothId=prefs.getString("booth_id",""),boothKey=prefs.getString("booth_key","");
                JSONObject draft=request("/api/agent/ar/v1/drafts",
                    new JSONObject().put("target_aspect_ratio",targetAspectRatio),null,boothId,boothKey);
                arId=draft.getString("ar_id");
                try(InputStream photo=new FileInputStream(targetFile)){
                    uploadCloudARAsset(arId,"target.jpg",photo);
                }
                uploadCloudARAsset(arId,"target.mind",new ByteArrayInputStream(mind));
                InputStream video=getContentResolver().openInputStream(lastVideoUri);
                if(video==null)throw new IOException("Video AR tidak dapat dibaca dari penyimpanan tablet.");
                uploadCloudARAsset(arId,"live-photo.mp4",video);
                JSONObject published=request("/api/agent/ar/v1/drafts/"+Uri.encode(arId)+"/publish",
                    new JSONObject(),null,boothId,boothKey);
                if(!"published".equals(published.optString("status"))||published.optString("url").isEmpty())
                    throw new Exception("KACA Cloud belum mengonfirmasi publikasi AR.");
                String finalUrl=published.getString("url");
                js("window.kacaAndroid?.onARPublished("+JSONObject.quote(finalUrl)+")");
            }catch(Exception e){
                if(arId!=null)deleteCloudARDraft(arId);
                String message=e.getMessage()==null?"Publikasi AR gagal.":e.getMessage();
                js("window.kacaAndroid?.onARPublishFailed("+JSONObject.quote(message)+")");
            }finally{if(targetFile!=null)targetFile.delete();}
        });
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        if(requestCode==FILE_PICKER_REQUEST){
            if(fileCallback!=null){fileCallback.onReceiveValue(resultCode==Activity.RESULT_OK?WebChromeClient.FileChooserParams.parseResult(resultCode,data):null);fileCallback=null;}
            return;
        }
        if(requestCode==VIDEO_CAPTURE_REQUEST){
            if(resultCode==Activity.RESULT_OK&&lastVideoUri!=null){
                notice("Video tersimpan di Movies/KACA-ID.");
                js("window.kacaAndroid?.onVideoReady()");
            }else{
                lastVideoUri=null;
                notice("Perekaman video dibatalkan.");
                js("window.kacaAndroid?.onVideoCancelled()");
            }
            return;
        }
        super.onActivityResult(requestCode,resultCode,data);
    }
    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] grantResults){
        super.onRequestPermissionsResult(requestCode,permissions,grantResults);
        if(requestCode==CAMERA_PERMISSION_REQUEST&&webCameraRequest!=null){
            PermissionRequest pending=webCameraRequest;webCameraRequest=null;
            if(grantResults.length>0&&grantResults[0]==PackageManager.PERMISSION_GRANTED)pending.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pending.deny();
        }
    }

    /**
     * Discovery only: Camera2 device identities and USB host class interfaces.
     * PTP recognition does NOT imply Canon/Nikon remote shutter/live view support.
     */
    private JSONObject scanCameraHardware(){
        JSONObject result=new JSONObject();
        try{
            org.json.JSONArray cameras=new org.json.JSONArray();
            android.hardware.camera2.CameraManager manager=(android.hardware.camera2.CameraManager)getSystemService(CAMERA_SERVICE);
            if(manager!=null)for(String id:manager.getCameraIdList()){
                org.json.JSONObject obj=new org.json.JSONObject();obj.put("id",id);
                android.hardware.camera2.CameraCharacteristics ch=manager.getCameraCharacteristics(id);
                Integer facing=ch.get(android.hardware.camera2.CameraCharacteristics.LENS_FACING);
                String kind=(facing!=null&&facing==android.hardware.camera2.CameraCharacteristics.LENS_FACING_EXTERNAL)?"USB / eksternal":
                            (facing!=null&&facing==android.hardware.camera2.CameraCharacteristics.LENS_FACING_FRONT)?"Depan":
                            (facing!=null&&facing==android.hardware.camera2.CameraCharacteristics.LENS_FACING_BACK)?"Belakang":"Tidak diketahui";
                obj.put("type",kind);cameras.put(obj);
            }
            result.put("cameras",cameras);
        }catch(Exception e){try{result.put("cameraError",e.getMessage());}catch(Exception ignored){}}
        try{
            org.json.JSONArray devices=new org.json.JSONArray();
            android.hardware.usb.UsbManager usb=(android.hardware.usb.UsbManager)getSystemService(USB_SERVICE);
            if(usb!=null){
                for(android.hardware.usb.UsbDevice d:usb.getDeviceList().values()){
                    boolean ptp=d.getDeviceClass()==android.hardware.usb.UsbConstants.USB_CLASS_STILL_IMAGE;
                    boolean uvc=d.getDeviceClass()==android.hardware.usb.UsbConstants.USB_CLASS_VIDEO;
                    for(int i=0;i<d.getInterfaceCount();i++){
                        int clazz=d.getInterface(i).getInterfaceClass();
                        ptp|=clazz==android.hardware.usb.UsbConstants.USB_CLASS_STILL_IMAGE;
                        uvc|=clazz==android.hardware.usb.UsbConstants.USB_CLASS_VIDEO;
                    }
                    if(!ptp&&!uvc)continue;
                    org.json.JSONObject row=new org.json.JSONObject();
                    row.put("deviceId",d.getDeviceId());
                    row.put("ptpCompatible",UsbPtpCamera.supports(d));
                    row.put("vendorId",String.format(java.util.Locale.ROOT,"%04X",d.getVendorId()));
                    row.put("productId",String.format(java.util.Locale.ROOT,"%04X",d.getProductId()));
                    row.put("name",d.getProductName()==null?"Perangkat USB":d.getProductName());
                    row.put("type",ptp?"Kamera foto USB/PTP (uji pemotretan standar tersedia)":"USB Video Class (UVC)");
                    row.put("permission",usb.hasPermission(d));devices.put(row);
                }
            }
            result.put("usb",devices);
        }catch(Exception e){try{result.put("usbError",e.getMessage());}catch(Exception ignored){}}
        return result;
    }


    private UsbDevice findPtpDevice(int id){
        UsbManager mgr=(UsbManager)getSystemService(USB_SERVICE);
        if(mgr==null)return null;
        UsbDevice found=null;
        for(UsbDevice candidate:mgr.getDeviceList().values()){
            if(!UsbPtpCamera.supports(candidate))continue;
            if(id>=0&&candidate.getDeviceId()!=id)continue;
            if(found!=null&&id<0)return null; // Multiple cameras: select one explicitly.
            found=candidate;
        }
        return found;
    }
    private void requestPtpOperation(int deviceId,boolean capture){
        if(capture)try{verifiedLicense();}catch(Exception e){notice("Lisensi belum aktif: "+e.getMessage());return;}
        UsbManager usb=(UsbManager)getSystemService(USB_SERVICE);
        UsbDevice selected=findPtpDevice(deviceId);
        if(usb==null||selected==null){
            notice("Tidak ada kamera PTP USB terpilih. Sambungkan kamera dalam mode PTP melalui kabel OTG lalu pilih perangkat.");return;
        }
        if(usb.hasPermission(selected)){launchUsbWork(selected,capture);return;}
        if(pendingUsbId>=0){notice("Selesaikan permintaan izin USB yang sebelumnya.");return;}
        if(!usbReceiverRegistered){notice("Layanan izin USB belum siap.");return;}
        pendingUsbId=selected.getDeviceId();pendingUsbCapture=capture;
        Intent permission=new Intent(PTP_PERMISSION_ACTION).setPackage(getPackageName());
        PendingIntent result=PendingIntent.getBroadcast(this,selected.getDeviceId(),
                permission,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        try{
            usb.requestPermission(selected,result);
            notice("Android meminta izin akses kamera USB. Pilih Izinkan.");
        }catch(Exception e){pendingUsbId=-1;notice("Izin USB gagal diminta: "+e.getMessage());}
    }
    private void launchUsbWork(UsbDevice device,boolean capture){
        worker.execute(()->{
            Uri raw=null;
            try{
                UsbManager usb=(UsbManager)getSystemService(USB_SERVICE);
                if(usb==null||!usb.hasPermission(device))throw new IOException("Izin kamera USB tidak tersedia.");
                if(capture)verifiedLicense();
                notice("Menghubungkan kamera USB/PTP...");
                try(UsbPtpCamera camera=new UsbPtpCamera(usb,device)){
                    if(!capture){
                        JSONObject report=camera.probe();
                        js("window.kacaAndroid?.onPtpReport("+JSONObject.quote(report.toString())+")");
                        return;
                    }
                    notice("Memotret dengan PTP, menunggu JPEG dari kamera...");
                    byte[] jpeg=camera.captureJpeg();
                    android.content.ContentValues values=new android.content.ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME,"KACA-PTP-RAW-"+System.currentTimeMillis()+".jpg");
                    values.put(MediaStore.Images.Media.MIME_TYPE,"image/jpeg");
                    values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/KACA-ID/Originals");
                    values.put(MediaStore.Images.Media.IS_PENDING,1);
                    raw=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
                    if(raw==null)throw new IOException("Tidak dapat menyimpan JPEG kamera DSLR.");
                    try(OutputStream out=getContentResolver().openOutputStream(raw)){
                        if(out==null)throw new IOException("Penyimpanan foto USB tidak dapat dibuka.");
                        out.write(jpeg);
                    }
                    android.content.ContentValues ready=new android.content.ContentValues();
                    ready.put(MediaStore.Images.Media.IS_PENDING,0);
                    getContentResolver().update(raw,ready,null,null);
                }
                notice("Foto DSLR diterima. Menerapkan frame KACA.ID...");
                combine(raw); // Existing photo-frame composition, archive and Cloud metadata path.
            }catch(Exception e){
                notice((capture?"Pemotretan USB/PTP":"Pengujian PTP")+" gagal: "+e.getMessage());
                if(raw!=null)try{
                    // Retain successfully-written originals; remove only pending/incomplete images.
                    android.database.Cursor c=getContentResolver().query(raw,new String[]{MediaStore.Images.Media.IS_PENDING},null,null,null);
                    if(c!=null)try{if(c.moveToFirst()&&c.getInt(0)==1)getContentResolver().delete(raw,null,null);}finally{c.close();}
                }catch(Exception ignored){}
            }
        });
    }

    @Override public void onDestroy(){
        if(usbReceiverRegistered){try{unregisterReceiver(ptpUsbPermissionReceiver);}catch(Exception ignored){}usbReceiverRegistered=false;}

        if(webCameraRequest!=null){webCameraRequest.deny();webCameraRequest=null;}
        if(fileCallback!=null){fileCallback.onReceiveValue(null);fileCallback=null;}
        if(web!=null){web.removeJavascriptInterface("AndroidBooth");web.destroy();web=null;}
        super.onDestroy();
    }

    /** Interface exposed ONLY to bundled appassets UI, never third party sites. */
    public final class Bridge {
        @JavascriptInterface public void configure(String raw){
            try{
                if(raw==null||raw.length()>300)throw new Exception("Input pengaturan tidak valid");
                JSONObject opts=new JSONObject(raw);
                int quality=opts.optInt("jpegQuality",95);
                int duration=opts.optInt("videoDuration",30);
                if(quality<65||quality>100||duration<5||duration>180)throw new Exception("Nilai pengaturan di luar batas");
                prefs.edit().putInt("jpeg_quality",quality).putInt("video_duration_seconds",duration).apply();
            }catch(Exception e){notice("Pengaturan Android gagal: "+e.getMessage());}
        }
        @JavascriptInterface public String status(){
            JSONObject obj=new JSONObject();
            try{
                JSONObject p=verifiedLicense();
                obj.put("active",true);obj.put("expiresAt",p.optLong("exp"));
                obj.put("message","Lisensi aktif sampai "+new java.text.SimpleDateFormat("dd MMM yyyy",java.util.Locale.forLanguageTag("id-ID")).format(new java.util.Date(p.getLong("exp")*1000)));
            }catch(Exception e){try{obj.put("active",false);obj.put("message",e.getMessage());}catch(Exception ignored){}}
            try{obj.put("boothName",prefs.getString("booth_name",""));obj.put("pending",queue.size());}catch(Exception ignored){}
            return obj.toString();
        }
        @JavascriptInterface public void activate(String email,String password,String code,String booth){
            if(email.length()>180||password.length()>256||code.length()>100||booth.length()>100){notice("Input terlalu panjang");return;}
            TabletActivity.this.activate(email,password,code,booth);
        }

        @JavascriptInterface public String scanDevices(){return scanCameraHardware().toString();}
        @JavascriptInterface public String printerServices(){return AndroidPhotoPrinter.services(TabletActivity.this).toString();}
        @JavascriptInterface public void openPrintSettings(){runOnUiThread(()->{
            try{startActivity(new Intent("android.settings.ACTION_PRINT_SETTINGS"));}
            catch(Exception e){notice("Pengaturan Print Service tidak ditemukan. Instal layanan cetak sesuai merek printer.");}
        });}
        @JavascriptInterface public void printLastPhoto(String media,String fitting){
            runOnUiThread(()->{
                try{
                    if(!"4R".equals(media)&&!"2R".equals(media)&&!"2R_STRIP".equals(media))throw new IllegalArgumentException("Ukuran cetak tidak valid.");
                    if(!"fit".equals(fitting)&&!"fill".equals(fitting))throw new IllegalArgumentException("Mode gambar tidak valid.");
                    boolean landscape=lastResult!=null&&lastResult.getWidth()>lastResult.getHeight();
                    AndroidPhotoPrinter.print(TabletActivity.this,lastResultUri,media,fitting,landscape);
                }catch(Exception e){notice("Gagal membuka cetak: "+e.getMessage());}
            });
        }
        @JavascriptInterface public void probeUsbPtp(int id){runOnUiThread(()->requestPtpOperation(id,false));}
        @JavascriptInterface public void captureUsbPtp(int id){runOnUiThread(()->requestPtpOperation(id,true));}
        @JavascriptInterface public void capture(){runOnUiThread(()->TabletActivity.this.capture());}
        @JavascriptInterface public void recordVideo(){runOnUiThread(()->TabletActivity.this.recordVideo());}
        @JavascriptInterface public void saveARQR(String dataUrl){TabletActivity.this.saveARQR(dataUrl);}
        @JavascriptInterface public void printARPhotoWithQR(String media,String fitting){TabletActivity.this.printARPhotoWithQR(media,fitting);}
        @JavascriptInterface public void publishARPhoto(String targetMindBase64,String ratio){
            double aspect;
            try{aspect=Double.parseDouble(ratio);}catch(Exception e){notice("Rasio foto target AR tidak valid.");return;}
            TabletActivity.this.publishARPhoto(targetMindBase64,aspect);
        }
        @JavascriptInterface public void sync(){runOnUiThread(()->TabletActivity.this.sync());}
        @JavascriptInterface public void setFrame(String dataUrl){
            worker.execute(()->{
                try{
                    if(dataUrl==null||!dataUrl.startsWith("data:image/png;base64,")||dataUrl.length()>8500000)throw new Exception("PNG harus di bawah 6 MB");
                    byte[] bytes=Base64.decode(dataUrl.substring("data:image/png;base64,".length()),Base64.DEFAULT);
                    if(bytes.length>6*1024*1024||bytes.length<8||bytes[0]!=(byte)0x89||bytes[1]!=0x50||bytes[2]!=0x4e||bytes[3]!=0x47)throw new Exception("File harus PNG yang valid");
                    File file=new File(getFilesDir(),"customer-frame.png");
                    try(FileOutputStream output=new FileOutputStream(file)){output.write(bytes);}
                    frameUri=Uri.fromFile(file);
                    prefs.edit().putString("frame_uri",frameUri.toString()).apply();
                    notice("Frame PNG disimpan dan siap digunakan.");
                }catch(Exception e){notice("Gagal menyimpan frame: "+e.getMessage());}
            });
        }
        @JavascriptInterface public void shareLastPhoto(){runOnUiThread(()->{
            if(lastResultUri==null){notice("Belum ada foto untuk dibagikan.");return;}
            Intent i=new Intent(Intent.ACTION_SEND);i.setType("image/jpeg");i.putExtra(Intent.EXTRA_STREAM,lastResultUri);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(i,"Bagikan hasil KACA.ID"));
        });}
        @JavascriptInterface public void openGallery(){runOnUiThread(()->{
            Intent i=new Intent(Intent.ACTION_VIEW);i.setType("image/*");
            try{startActivity(i);}catch(Exception e){notice("Galeri Android tidak tersedia.");}
        });}
        @JavascriptInterface public void openUrl(String url){runOnUiThread(()->safeOpen(url));}
        @JavascriptInterface public void toggleFullscreen(){runOnUiThread(()->{
            View decor=getWindow().getDecorView();int next=decor.getSystemUiVisibility() ^ View.SYSTEM_UI_FLAG_FULLSCREEN;decor.setSystemUiVisibility(next);
        });}
    }
}
