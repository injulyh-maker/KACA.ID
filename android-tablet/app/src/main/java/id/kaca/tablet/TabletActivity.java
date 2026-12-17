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
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.content.ContentValues;
import android.content.SharedPreferences;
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

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Arrays;
import java.util.UUID;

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
    private static final int LIVE_PHOTO_REQUEST=233;
    private WebView web;
    private WebViewAssetLoader assetLoader;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest webCameraRequest;
    private Uri lastVideoUri;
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
        // Keep the Android system scrollbar visible and use the WebView document as
        // the single vertical scroll surface for every menu, not only dashboard/settings.
        web.setVerticalScrollBarEnabled(true);
        web.setVerticalScrollbarOverlay(false);
        web.setScrollBarStyle(View.SCROLLBARS_INSIDE_INSET);
        web.setScrollbarFadingEnabled(false);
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
            if(!"kacastudio.id".equalsIgnoreCase(host) && !"wa.me".equalsIgnoreCase(host))return;
            startActivity(new Intent(Intent.ACTION_VIEW,uri));
        }catch(Exception ignored){}
    }
    private void js(String expr){runOnUiThread(()->{if(web!=null)web.evaluateJavascript(expr,null);});}
    private void notice(String message){js("window.kacaAndroid?.notice("+JSONObject.quote(message)+")");}
    @Override void message(String m){notice(m);}
    @Override void activationResult(boolean ok,String detail){js("window.kacaAndroid?.onActivation("+ok+","+JSONObject.quote(detail)+")");}
    @Override void updateStatus(){super.updateStatus();js("window.kacaAndroid?.statusChanged()");}

    @Override void combine(Uri source){
        boolean livePhotoAvailable=pendingLiveVideoUri!=null;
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
            js("window.kacaAndroid?.onPhotoReady("+JSONObject.quote(encoded)+","+JSONObject.quote(source.toString())+","+JSONObject.quote(lastResultUri==null?"":lastResultUri.toString())+","+livePhotoAvailable+")");
        }
        if(scaled!=bitmap)scaled.recycle();
    }

    @Override void onCompositeReady(Uri uri,Bitmap bitmap){
        try{
            int width=bitmap.getWidth(),maxWidth=960;
            Bitmap scaled=width>maxWidth?Bitmap.createScaledBitmap(bitmap,maxWidth,Math.max(1,(int)((double)bitmap.getHeight()*maxWidth/width)),true):bitmap;
            ByteArrayOutputStream stream=new ByteArrayOutputStream();
            if(scaled.compress(Bitmap.CompressFormat.JPEG,78,stream)){
                String encoded=Base64.encodeToString(stream.toByteArray(),Base64.NO_WRAP);
                js("window.kacaAndroid?.onCompositeReady("+JSONObject.quote(encoded)+","+JSONObject.quote(uri.toString())+")");
            }
            if(scaled!=bitmap)scaled.recycle();
        }catch(Exception e){notice("Preview kolase tidak dapat ditampilkan: "+e.getMessage());}
    }

    @Override void capture(){
        try{
            verifiedLicense();
            Intent intent=new Intent(this,AndroidLivePhotoActivity.class);
            intent.putExtra("camera_facing",prefs.getString("camera_facing","back"));
            startActivityForResult(intent,LIVE_PHOTO_REQUEST);
        }catch(Exception e){notice("Lisensi atau kamera belum siap: "+e.getMessage());}
    }

    private void recordVideo(){
        try{
            verifiedLicense();
            ContentValues values=new ContentValues();
            values.put(MediaStore.Video.Media.DISPLAY_NAME,"KACA-VIDEO-"+System.currentTimeMillis()+".mp4");
            values.put(MediaStore.Video.Media.MIME_TYPE,"video/mp4");
            values.put(MediaStore.Video.Media.RELATIVE_PATH,"Movies/KACA-ID");
            values.put(MediaStore.Video.Media.IS_PENDING,1);
            lastVideoUri=getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI,values);
            if(lastVideoUri==null)throw new IOException("Tidak dapat menyiapkan file video.");
            Intent intent=new Intent(MediaStore.ACTION_VIDEO_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT,lastVideoUri);
            intent.putExtra(MediaStore.EXTRA_DURATION_LIMIT,prefs.getInt("video_duration_seconds",30));
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try{startActivityForResult(intent,VIDEO_CAPTURE_REQUEST);}
            catch(Exception launchError){
                try{getContentResolver().delete(lastVideoUri,null,null);}catch(Exception ignored){}
                lastVideoUri=null;throw launchError;
            }
        }catch(Exception e){notice("Video tidak dapat dimulai: "+e.getMessage());}
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        if(requestCode==LIVE_PHOTO_REQUEST){
            if(resultCode==RESULT_OK&&data!=null){
                try{
                    String still=data.getStringExtra(AndroidLivePhotoActivity.EXTRA_IMAGE_URI);
                    String live=data.getStringExtra(AndroidLivePhotoActivity.EXTRA_VIDEO_URI);
                    if(still==null||still.isEmpty())throw new IOException("Kamera tidak menghasilkan foto.");
                    pendingLiveVideoUri=(live==null||live.isEmpty())?null:Uri.parse(live);
                    Uri source=Uri.parse(still);
                    worker.execute(()->combine(source));
                    notice(live==null||live.isEmpty()
                            ?"Perangkat ini hanya mendukung foto pada jalur kamera yang dipilih. Foto tetap diproses tanpa Live Photo."
                            :"Live Photo berhasil direkam. Memproses foto ber-frame dan menyiapkan media Cloud secara terpisah.");
                }catch(Exception e){notice("Hasil Live Photo tidak dapat diproses: "+e.getMessage());}
            }else notice("Pengambilan Live Photo dibatalkan.");
            return;
        }
        if(requestCode==FILE_PICKER_REQUEST){
            if(fileCallback!=null){fileCallback.onReceiveValue(resultCode==Activity.RESULT_OK?WebChromeClient.FileChooserParams.parseResult(resultCode,data):null);fileCallback=null;}
            return;
        }
        if(requestCode==VIDEO_CAPTURE_REQUEST){
            if(resultCode==Activity.RESULT_OK&&lastVideoUri!=null){
                try{
                    android.content.ContentValues ready=new android.content.ContentValues();
                    ready.put(MediaStore.Video.Media.IS_PENDING,0);
                    int published=getContentResolver().update(lastVideoUri,ready,null,null);
                    if(published<1)throw new IOException("Video belum dapat dipublikasikan ke galeri.");
                    long videoSize=0;
                    try(android.database.Cursor cursor=getContentResolver().query(lastVideoUri,new String[]{MediaStore.Video.Media.SIZE},null,null,null)){
                        if(cursor!=null&&cursor.moveToFirst())videoSize=cursor.getLong(0);
                    }
                    if(videoSize<32)throw new IOException("Kamera tidak menghasilkan file video yang valid.");
                    JSONObject videoJob=new JSONObject()
                        .put("id",UUID.randomUUID().toString())
                        .put("finished_at",new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss",java.util.Locale.ROOT).format(new java.util.Date()))
                        .put("event_name",prefs.getString("capture_event_name",""))
                        .put("mode","VIDEO")
                        .put("video_uri",lastVideoUri.toString())
                        .put("mime_type","video/mp4");
                    synchronized(galleryQueue){galleryQueue.add(videoJob);}
                    persistGalleryQueue();
                    updateStatus();
                    notice("Video tersimpan di Movies/KACA-ID. Upload Cloud berjalan di antrean latar belakang jika penyimpanan Web diaktifkan.");
                    sync();
                }catch(Exception e){notice("Video tersimpan lokal, tetapi antrean Cloud gagal dibuat: "+e.getMessage());}
            }else{
                if(lastVideoUri!=null){
                    try{getContentResolver().delete(lastVideoUri,null,null);}catch(Exception ignored){}
                    lastVideoUri=null;
                }
                notice("Perekaman video dibatalkan.");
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
                if(raw==null||raw.length()>600)throw new Exception("Input pengaturan tidak valid");
                JSONObject opts=new JSONObject(raw);
                int quality=opts.optInt("jpegQuality",95);
                int duration=opts.optInt("videoDuration",30);
                String filter=opts.optString("photoFilter","none");String cameraFacing=opts.optString("cameraFacing","user");boolean mirrorPreview=opts.optBoolean("mirrorPreview",false);
                String photoText=opts.optString("photoText","");String textColor=opts.optString("photoTextColor","#FFFFFF");int textSize=opts.optInt("photoTextSize",48);
                int frameScale=opts.optInt("framePhotoScale",100),frameX=opts.optInt("framePhotoX",0),frameY=opts.optInt("framePhotoY",0);
                if(quality<65||quality>100||duration<5||duration>180||textSize<24||textSize>96||frameScale<50||frameScale>200||frameX< -50||frameX>50||frameY< -50||frameY>50)throw new Exception("Nilai pengaturan di luar batas");
                if(!Arrays.asList("none","mono","sepia","warm","cool","vivid").contains(filter))throw new Exception("Filter foto tidak dikenal");
                if(!Arrays.asList("user","environment").contains(cameraFacing))throw new Exception("Arah kamera tidak dikenal");
                if(photoText.length()>100||!textColor.matches("#[0-9A-Fa-f]{6}"))throw new Exception("Pengaturan teks tidak valid");
                prefs.edit().putInt("jpeg_quality",quality).putInt("video_duration_seconds",duration).putString("photo_filter",filter).putString("photo_text",photoText).putString("photo_text_color",textColor).putInt("photo_text_size",textSize).putInt("frame_photo_scale",frameScale).putInt("frame_photo_x",frameX).putInt("frame_photo_y",frameY).putString("camera_facing",cameraFacing).putBoolean("mirror_preview",mirrorPreview).apply();
            }catch(Exception e){notice("Pengaturan Android gagal: "+e.getMessage());}
        }
        @JavascriptInterface public String appVersion(){
            try{
                android.content.pm.PackageInfo info=getPackageManager().getPackageInfo(getPackageName(),0);
                return info.versionName==null?"":info.versionName;
            }catch(Exception ignored){return "";}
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
        @JavascriptInterface public void captureUsbPtp(int id){captureUsbPtp(id,"");}
        @JavascriptInterface public void captureUsbPtp(int id,String eventName){if(eventName==null||eventName.length()>120){notice("Nama event tidak valid.");return;}prefs.edit().putString("capture_event_name",eventName.trim()).apply();runOnUiThread(()->requestPtpOperation(id,true));}
        @JavascriptInterface public void composeSession(String raw){TabletActivity.this.composePhotoSlots(raw);}
        @JavascriptInterface public void capture(String eventName){if(eventName==null||eventName.length()>120){notice("Nama event tidak valid.");return;}prefs.edit().putString("capture_event_name",eventName.trim()).apply();runOnUiThread(()->TabletActivity.this.capture());}
        @JavascriptInterface public void recordVideo(String eventName){if(eventName==null||eventName.length()>120){notice("Nama event tidak valid.");return;}prefs.edit().putString("capture_event_name",eventName.trim()).apply();runOnUiThread(()->TabletActivity.this.recordVideo());}
        @JavascriptInterface public void sync(){runOnUiThread(()->TabletActivity.this.sync());}
        @JavascriptInterface public void showGalleryLinks(){runOnUiThread(()->TabletActivity.this.showGalleryLinks());}
        @JavascriptInterface public String listFrames(){
            try{
                JSONArray saved=new JSONArray(prefs.getString("frame_library","[]"));
                JSONArray visible=new JSONArray();
                for(int i=0;i<saved.length();i++){
                    JSONObject item=saved.optJSONObject(i);if(item==null)continue;
                    File file=new File(item.optString("file",""));
                    if(!file.isFile())continue;
                    visible.put(new JSONObject().put("id",item.optString("id")).put("name",item.optString("name","Frame")).put("active",item.optString("id").equals(prefs.getString("active_frame_id",""))));
                }
                if(visible.length()==0&&!prefs.getString("frame_uri","").isEmpty()){
                    visible.put(new JSONObject().put("id","legacy").put("name","Frame aktif sebelumnya").put("active",true));
                }
                return new JSONObject().put("frames",visible).put("activeFrameId",prefs.getString("active_frame_id",visible.length()>0&&"legacy".equals(visible.optJSONObject(0).optString("id"))?"legacy":"")).toString();
            }catch(Exception e){return "{\"frames\":[],\"activeFrameId\":\"\"}";}
        }
        @JavascriptInterface public String eventFrameId(String eventId){
            if(eventId==null||eventId.length()>120)return "";
            try{return new JSONObject(prefs.getString("event_frame_assignments","{}")).optString(eventId,prefs.getString("active_frame_id",""));}catch(Exception e){return prefs.getString("active_frame_id","");}
        }
        @JavascriptInterface public void assignEventFrame(String eventId,String frameId){
            if(eventId==null||eventId.trim().isEmpty()||eventId.length()>120||frameId==null||frameId.length()>80){notice("Event atau frame tidak valid.");return;}
            try{
                JSONArray frames=new JSONArray(prefs.getString("frame_library","[]"));boolean found="".equals(frameId)||"legacy".equals(frameId)&&!prefs.getString("frame_uri","").isEmpty();
                for(int i=0;i<frames.length();i++){JSONObject item=frames.optJSONObject(i);if(item!=null&&frameId.equals(item.optString("id"))){File root=new File(getFilesDir(),"frame-library").getCanonicalFile();File file=new File(item.optString("file","")).getCanonicalFile();found=file.getPath().startsWith(root.getPath()+File.separator)&&file.isFile();break;}}
                if(!found){notice("Frame yang dipilih tidak tersedia.");return;}
                JSONObject assignments=new JSONObject(prefs.getString("event_frame_assignments","{}"));
                if(frameId.isEmpty())assignments.remove(eventId);else assignments.put(eventId,frameId);
                prefs.edit().putString("event_frame_assignments",assignments.toString()).apply();
                js("window.kacaAndroid?.frameLibraryChanged()");
                notice(frameId.isEmpty()?"Event kembali menggunakan frame default.":"Frame khusus event berhasil disimpan.");
            }catch(Exception e){notice("Gagal menyimpan frame event: "+e.getMessage());}
        }
        @JavascriptInterface public void activateEventFrame(String eventId){
            if(eventId==null||eventId.length()>120)return;
            try{
                String id=eventFrameId(eventId);
                if(id.isEmpty())id=prefs.getString("active_frame_id","");
                if(id.isEmpty()){frameUri=null;return;}
                if("legacy".equals(id)){String saved=prefs.getString("frame_uri","");frameUri=saved.isEmpty()?null:Uri.parse(saved);return;}
                JSONArray frames=new JSONArray(prefs.getString("frame_library","[]"));
                for(int i=0;i<frames.length();i++){
                    JSONObject item=frames.optJSONObject(i);if(item==null||!id.equals(item.optString("id")))continue;
                    File root=new File(getFilesDir(),"frame-library").getCanonicalFile();File file=new File(item.optString("file","")).getCanonicalFile();
                    if(!file.getPath().startsWith(root.getPath()+File.separator)||!file.isFile())throw new IOException("File frame event tidak tersedia.");
                    frameUri=Uri.fromFile(file);return;
                }
                frameUri=null;notice("Frame khusus event tidak ditemukan; sesi dilanjutkan tanpa frame.");
            }catch(Exception e){frameUri=null;notice("Frame event gagal diaktifkan: "+e.getMessage());}
        }
        @JavascriptInterface public void saveFrame(String dataUrl,String name){
            worker.execute(()->{
                try{
                    if(dataUrl==null||!dataUrl.startsWith("data:image/png;base64,")||dataUrl.length()>8500000)throw new Exception("PNG harus di bawah 6 MB");
                    byte[] bytes=Base64.decode(dataUrl.substring("data:image/png;base64,".length()),Base64.DEFAULT);
                    if(bytes.length>6*1024*1024||bytes.length<24||bytes[0]!=(byte)0x89||bytes[1]!=0x50||bytes[2]!=0x4e||bytes[3]!=0x47)throw new Exception("File harus PNG yang valid");
                    File dir=new File(getFilesDir(),"frame-library");if(!dir.exists()&&!dir.mkdirs())throw new IOException("Folder frame tidak dapat dibuat");
                    String id=UUID.randomUUID().toString().replace("-","");
                    File target=new File(dir,id+".png"),temp=new File(dir,id+".tmp");
                    try(FileOutputStream output=new FileOutputStream(temp)){output.write(bytes);output.getFD().sync();}
                    if(!temp.renameTo(target)){temp.delete();throw new IOException("Frame tidak dapat disimpan");}
                    JSONArray frames=new JSONArray(prefs.getString("frame_library","[]"));
                    String safeName=name==null?"":name.trim();if(safeName.isEmpty())safeName="Frame "+(frames.length()+1);if(safeName.length()>60)safeName=safeName.substring(0,60);
                    frames.put(new JSONObject().put("id",id).put("name",safeName).put("file",target.getAbsolutePath()));
                    frameUri=Uri.fromFile(target);
                    prefs.edit().putString("frame_library",frames.toString()).putString("active_frame_id",id).putString("frame_uri",frameUri.toString()).apply();
                    js("window.kacaAndroid?.frameLibraryChanged()");
                    notice("Frame "+safeName+" tersimpan dan aktif.");
                }catch(Exception e){notice("Gagal menyimpan frame: "+e.getMessage());}
            });
        }
        @JavascriptInterface public void selectFrame(String id){
            worker.execute(()->{
                try{
                    if("legacy".equals(id)){String saved=prefs.getString("frame_uri","");if(saved.isEmpty())throw new Exception("Frame lama tidak ditemukan");frameUri=Uri.parse(saved);prefs.edit().putString("active_frame_id","legacy").apply();}
                    else{
                        JSONArray frames=new JSONArray(prefs.getString("frame_library","[]"));JSONObject found=null;
                        for(int i=0;i<frames.length();i++){JSONObject item=frames.optJSONObject(i);if(item!=null&&id.equals(item.optString("id"))){found=item;break;}}
                        if(found==null)throw new Exception("Frame tidak ditemukan");
                        File root=new File(getFilesDir(),"frame-library").getCanonicalFile();File file=new File(found.optString("file","")).getCanonicalFile();
                        if(!file.getPath().startsWith(root.getPath()+File.separator)||!file.isFile())throw new Exception("File frame tidak tersedia");
                        frameUri=Uri.fromFile(file);prefs.edit().putString("active_frame_id",id).putString("frame_uri",frameUri.toString()).apply();
                    }
                    js("window.kacaAndroid?.frameLibraryChanged()");notice("Frame aktif berhasil diganti.");
                }catch(Exception e){notice("Tidak dapat memilih frame: "+e.getMessage());}
            });
        }
        @JavascriptInterface public void deleteFrame(String id){
            worker.execute(()->{
                try{
                    JSONArray frames=new JSONArray(prefs.getString("frame_library","[]")),kept=new JSONArray();String active=prefs.getString("active_frame_id","");
                    if("legacy".equals(id)){
                        String saved=prefs.getString("frame_uri","");if(saved.startsWith("file:")){try{File old=new File(Uri.parse(saved).getPath());if(old.getCanonicalPath().startsWith(getFilesDir().getCanonicalPath()+File.separator))old.delete();}catch(Exception ignored){}}
                        frameUri=null;prefs.edit().remove("frame_uri").remove("active_frame_id").apply();
                    }else{
                        boolean removed=false;
                        for(int i=0;i<frames.length();i++){
                            JSONObject item=frames.optJSONObject(i);if(item==null)continue;
                            if(id.equals(item.optString("id"))){
                                File root=new File(getFilesDir(),"frame-library").getCanonicalFile();File file=new File(item.optString("file","")).getCanonicalFile();
                                if(file.getPath().startsWith(root.getPath()+File.separator))file.delete();
                                removed=true;continue;
                            }
                            kept.put(item);
                        }
                        if(!removed)throw new Exception("Frame tidak ditemukan");
                        JSONObject assignments=new JSONObject(prefs.getString("event_frame_assignments","{}"));
                        java.util.Iterator<String> assignedKeys=assignments.keys();
                        while(assignedKeys.hasNext()){String key=assignedKeys.next();if(id.equals(assignments.optString(key)))assignments.remove(key);}
                        SharedPreferences.Editor editor=prefs.edit().putString("frame_library",kept.toString()).putString("event_frame_assignments",assignments.toString());
                        if(id.equals(active)){
                            frameUri=null;editor.remove("frame_uri").remove("active_frame_id");
                            for(int i=kept.length()-1;i>=0;i--){JSONObject item=kept.optJSONObject(i);if(item==null)continue;File file=new File(item.optString("file",""));if(file.isFile()){frameUri=Uri.fromFile(file);editor.putString("frame_uri",frameUri.toString()).putString("active_frame_id",item.optString("id"));break;}}
                        }
                        editor.apply();
                    }
                    js("window.kacaAndroid?.frameLibraryChanged()");notice("Frame dihapus dari pustaka tablet.");
                }catch(Exception e){notice("Gagal menghapus frame: "+e.getMessage());}
            });
        }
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
