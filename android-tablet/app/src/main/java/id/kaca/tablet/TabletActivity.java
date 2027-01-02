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
import android.content.ContentUris;
import android.database.Cursor;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.Rect;
import android.graphics.RectF;
import android.util.Size;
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
import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Arrays;
import java.util.ArrayList;
import java.util.List;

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
    private Uri lastVideoUri;
    private final ArrayList<Uri> sessionSources=new ArrayList<>();
    private final ArrayList<Uri> sessionIntermediateResults=new ArrayList<>();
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
        if(state!=null){
            String pending=state.getString("kaca_pending_video_uri","");
            if(!pending.isEmpty())try{lastVideoUri=Uri.parse(pending);}catch(Exception ignored){}
        }
        registerReceiver(ptpUsbPermissionReceiver,new IntentFilter(PTP_PERMISSION_ACTION),Context.RECEIVER_NOT_EXPORTED);
        usbReceiverRegistered=true;
    }

    @Override protected void onSaveInstanceState(Bundle outState){
        if(lastVideoUri!=null)outState.putString("kaca_pending_video_uri",lastVideoUri.toString());
        super.onSaveInstanceState(outState);
    }

    private void discardPendingVideo(){
        Uri pending=lastVideoUri;
        lastVideoUri=null;
        if(pending!=null)try{getContentResolver().delete(pending,null,null);}catch(Exception ignored){}
    }

    private long videoBytes(Uri uri){
        if(uri==null)return 0L;
        try(Cursor cursor=getContentResolver().query(uri,new String[]{MediaStore.Video.Media.SIZE},null,null,null)){
            return cursor!=null&&cursor.moveToFirst()?cursor.getLong(0):0L;
        }catch(Exception ignored){return 0L;}
    }


    @Override protected void onPause(){
        // Release the WebView camera before Android suspends the Activity.
        if(web!=null)web.evaluateJavascript("window.kacaAndroid?.onHostPause?.()",null);
        super.onPause();
    }

    @Override protected void onResume(){
        super.onResume();
        // WebView camera streams can be revoked while the tablet sleeps or the app is backgrounded.
        // Ask the active Android UI to reacquire only its current preview after the Activity resumes.
        if(web!=null)web.postDelayed(()->{
            if(web!=null)web.evaluateJavascript("window.kacaAndroid?.onHostResume?.()",null);
        },350);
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
                    if(webCameraRequest!=null){try{webCameraRequest.deny();}catch(Exception ignored){}}
                    webCameraRequest=req;
                    if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED){
                        req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});webCameraRequest=null;
                    } else requestPermissions(new String[]{Manifest.permission.CAMERA},CAMERA_PERMISSION_REQUEST);
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest req){
                if(webCameraRequest==req)webCameraRequest=null;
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
    @Override void updateStatus(){super.updateStatus();js("window.kacaAndroid?.statusChanged()");}

    @Override void combine(Uri source){
        Bitmap previous=lastResult;
        super.combine(source);
        if(lastResult==null||lastResult==previous)return;
        synchronized(sessionSources){
            sessionSources.add(source);
            if(lastResultUri!=null)sessionIntermediateResults.add(lastResultUri);
        }
        if(previous!=null&&!previous.isRecycled())previous.recycle();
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

    private Bitmap decodeSessionPhoto(Uri uri)throws Exception{
        BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;
        try(java.io.InputStream in=getContentResolver().openInputStream(uri)){BitmapFactory.decodeStream(in,null,bounds);}
        if(bounds.outWidth<=0||bounds.outHeight<=0)throw new IOException("Foto sumber tidak valid.");
        int sample=1;while(bounds.outWidth/sample>1600||bounds.outHeight/sample>1600)sample*=2;
        BitmapFactory.Options opts=new BitmapFactory.Options();opts.inSampleSize=sample;
        Bitmap decoded;
        try(java.io.InputStream in=getContentResolver().openInputStream(uri)){decoded=BitmapFactory.decodeStream(in,null,opts);}
        if(decoded==null)throw new IOException("Foto sumber tidak dapat dibaca.");
        return orientFromExif(uri,decoded);
    }

    private static Rect centerCropRect(Bitmap bitmap,float targetRatio){
        int w=bitmap.getWidth(),h=bitmap.getHeight();float ratio=(float)w/h;
        if(ratio>targetRatio){int crop=Math.max(1,Math.round(h*targetRatio));int left=(w-crop)/2;return new Rect(left,0,left+crop,h);}
        int crop=Math.max(1,Math.round(w/targetRatio));int top=(h-crop)/2;return new Rect(0,top,w,top+crop);
    }

    private JSONArray defaultSessionLayout(int count){
        JSONArray slots=new JSONArray();int cols=count==1?1:2,rows=(int)Math.ceil(count/(double)cols);
        float gap=.025f,margin=.05f,w=(1f-margin*2-gap*(cols-1))/cols,h=(1f-margin*2-gap*(rows-1))/rows;
        for(int i=0;i<count;i++){
            int row=i/cols,col=i%cols;
            JSONObject slot=new JSONObject();
            try{slot.put("x",margin+col*(w+gap)).put("y",margin+row*(h+gap)).put("w",w).put("h",h).put("photo_index",i);slots.put(slot);}catch(Exception ignored){}
        }
        return slots;
    }

    private android.graphics.ColorFilter createSessionColorFilter(String id){
        if(id==null||"original".equals(id))return null;
        android.graphics.ColorMatrix matrix=new android.graphics.ColorMatrix();
        if("mono".equals(id)){matrix.setSaturation(0f);return new android.graphics.ColorMatrixColorFilter(matrix);}
        if("sepia".equals(id)){
            matrix.set(new float[]{0.393f,0.769f,0.189f,0,0,0.349f,0.686f,0.168f,0,0,0.272f,0.534f,0.131f,0,0,0,0,0,1,0});
            return new android.graphics.ColorMatrixColorFilter(matrix);
        }
        if("vintage".equals(id)){
            matrix.set(new float[]{0.393f,0.769f,0.189f,0,12,0.349f,0.686f,0.168f,0,8,0.272f,0.534f,0.131f,0,0,0,0,0,1,0});
            return new android.graphics.ColorMatrixColorFilter(matrix);
        }
        if("chrome".equals(id)){
            matrix.setSaturation(1.45f);
            android.graphics.ColorMatrix contrast=new android.graphics.ColorMatrix(new float[]{1.15f,0,0,0,-18,0,1.15f,0,0,-18,0,0,1.15f,0,-18,0,0,0,1,0});
            matrix.postConcat(contrast);
            return new android.graphics.ColorMatrixColorFilter(matrix);
        }
        if("cool".equals(id)){
            matrix.set(new float[]{1.03f,0,0,0,0,0,1.01f,0,0,0,0,0,1.08f,0,8,0,0,0,1,0});
            return new android.graphics.ColorMatrixColorFilter(matrix);
        }
        if("wedding-cold-wind".equals(id)){
            matrix.set(new float[]{0.91f,0.04f,0.02f,0,12,0.02f,0.94f,0.04f,0,13,0.03f,0.08f,0.98f,0,20,0,0,0,0.94f,8});
            matrix.setSaturation(0.78f);
            return new android.graphics.ColorMatrixColorFilter(matrix);
        }
        if("pencil".equals(id)){
            matrix.setSaturation(0f);
            android.graphics.ColorMatrix contrast=new android.graphics.ColorMatrix(new float[]{1.85f,0,0,0,-105,0,1.85f,0,0,-105,0,0,1.85f,0,-105,0,0,0,1,0});
            matrix.postConcat(contrast);
            return new android.graphics.ColorMatrixColorFilter(matrix);
        }
        if("cartoon".equals(id)){
            matrix.setSaturation(1.65f);
            android.graphics.ColorMatrix contrast=new android.graphics.ColorMatrix(new float[]{1.28f,0,0,0,-28,0,1.28f,0,0,-28,0,0,1.28f,0,-28,0,0,0,1,0});
            matrix.postConcat(contrast);
            return new android.graphics.ColorMatrixColorFilter(matrix);
        }
        return null;
    }

    private static boolean isArtisticSessionFilter(String id){
        return "pencil".equals(id)||"cartoon".equals(id);
    }

    // Android-native artistic effects. These use luminance edges and tonal
    // quantization rather than a simple global color tint, so the saved image
    // has a real sketch/cartoon treatment even without the Windows OpenCV service.
    private Bitmap createArtisticSessionBitmap(Bitmap source,String filterId)throws IOException{
        int width=source.getWidth(),height=source.getHeight();
        long count=(long)width*height;
        if(width<1||height<1||count>3_000_000L)throw new IOException("Resolusi foto terlalu besar untuk filter artistik Android.");
        int size=(int)count;
        int[] input=new int[size],output=new int[size];
        byte[] luminance=new byte[size];
        source.getPixels(input,0,width,0,0,width,height);
        for(int i=0;i<size;i++){
            int c=input[i],r=Color.red(c),g=Color.green(c),b=Color.blue(c);
            luminance[i]=(byte)((77*r+150*g+29*b)>>8);
        }
        boolean pencil="pencil".equals(filterId);
        for(int y=0;y<height;y++){
            int ym=Math.max(0,y-1),yp=Math.min(height-1,y+1);
            for(int x=0;x<width;x++){
                int xm=Math.max(0,x-1),xp=Math.min(width-1,x+1);
                int tl=luminance[ym*width+xm]&255,tc=luminance[ym*width+x]&255,tr=luminance[ym*width+xp]&255;
                int ml=luminance[y*width+xm]&255,mr=luminance[y*width+xp]&255;
                int bl=luminance[yp*width+xm]&255,bc=luminance[yp*width+x]&255,br=luminance[yp*width+xp]&255;
                int gx=-tl+tr-2*ml+2*mr-bl+br;
                int gy=-tl-2*tc-tr+bl+2*bc+br;
                int edge=Math.min(255,(int)(Math.sqrt((double)gx*gx+(double)gy*gy)*.9));
                int original=input[y*width+x],alpha=Color.alpha(original),value;
                if(pencil){
                    int tone=luminance[y*width+x]&255;
                    value=Math.max(0,Math.min(255,255-edge-(255-tone)/5));
                    output[y*width+x]=Color.argb(alpha,value,value,value);
                }else{
                    int r=Color.red(original),g=Color.green(original),b=Color.blue(original);
                    int qr=Math.min(255,Math.round(r/51f)*51),qg=Math.min(255,Math.round(g/51f)*51),qb=Math.min(255,Math.round(b/51f)*51);
                    if(edge>92){qr=(int)(qr*.28);qg=(int)(qg*.28);qb=(int)(qb*.28);}
                    output[y*width+x]=Color.argb(alpha,qr,qg,qb);
                }
            }
        }
        Bitmap filtered=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
        filtered.setPixels(output,0,width,0,0,width,height);
        return filtered;
    }

    private void composePhotoSession(String rawLayout,String filterId){
        worker.execute(()->{
            ArrayList<Uri> sources;
            ArrayList<Uri> oldResults;
            synchronized(sessionSources){sources=new ArrayList<>(sessionSources);oldResults=new ArrayList<>(sessionIntermediateResults);}
            Uri dest=null;boolean saved=false;Bitmap frame=null,result=null;ArrayList<Bitmap> decoded=new ArrayList<>();java.util.HashMap<Integer,Bitmap> artisticCache=new java.util.HashMap<>();
            try{
                if(sources.isEmpty())throw new IOException("Belum ada foto pada sesi.");
                JSONObject request=new JSONObject(rawLayout==null||rawLayout.isEmpty()?"{}":rawLayout);
                JSONArray slots=request.optJSONArray("slots");
                if(slots==null)slots=new JSONArray(rawLayout==null||rawLayout.isEmpty()?"[]":rawLayout);
                if(slots.length()==0)slots=defaultSessionLayout(sources.size());
                JSONObject textOverlay=request.optJSONObject("text");
                String overlayText=textOverlay==null?"":textOverlay.optString("value","").trim();
                if(overlayText.length()>100)throw new IOException("Teks frame maksimal 100 karakter.");
                float textX=(float)Math.max(.05,Math.min(.95,textOverlay==null?.5:textOverlay.optDouble("x",.5)));
                float textY=(float)Math.max(.05,Math.min(.95,textOverlay==null?.88:textOverlay.optDouble("y",.88)));
                float textSize=(float)Math.max(15,Math.min(150,textOverlay==null?50:textOverlay.optDouble("size",50)));
                int textColor;
                try{textColor=Color.parseColor(textOverlay==null?"#ffffff":textOverlay.optString("color","#ffffff"));}
                catch(IllegalArgumentException badColor){throw new IOException("Warna teks tidak valid.");}
                String textFont=textOverlay==null?"sans":textOverlay.optString("font","sans");
                if(!"sans".equals(textFont)&&!"serif".equals(textFont)&&!"mono".equals(textFont)&&!"script".equals(textFont))
                    throw new IOException("Font teks tidak didukung.");
                if(slots.length()>32)throw new IOException("Jumlah slot frame melebihi batas aman.");
                for(int i=0;i<slots.length();i++){
                    JSONObject slot=slots.optJSONObject(i);
                    if(slot==null)throw new IOException("Data slot frame ke-"+(i+1)+" tidak valid.");
                    int photoIndex=slot.optInt("photo_index",-1);
                    if(photoIndex<0||photoIndex>=sources.size())throw new IOException("Slot "+(i+1)+" memilih foto yang belum tersedia.");
                    double x=slot.optDouble("x",Double.NaN),y=slot.optDouble("y",Double.NaN);
                    double w=slot.optDouble("w",Double.NaN),h=slot.optDouble("h",Double.NaN);
                    if(!Double.isFinite(x)||!Double.isFinite(y)||!Double.isFinite(w)||!Double.isFinite(h)||w<=0||h<=0)
                        throw new IOException("Ukuran atau posisi slot "+(i+1)+" tidak valid.");
                }
                if(frameUri!=null){try(java.io.InputStream in=getContentResolver().openInputStream(frameUri)){frame=BitmapFactory.decodeStream(in);}}
                for(Uri source:sources)decoded.add(decodeSessionPhoto(source));
                int width=frame!=null?frame.getWidth():decoded.get(0).getWidth();
                int height=frame!=null?frame.getHeight():decoded.get(0).getHeight();
                float scale=Math.min(1f,2400f/Math.max(width,height));width=Math.max(1,Math.round(width*scale));height=Math.max(1,Math.round(height*scale));
                result=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
                Canvas canvas=new Canvas(result);canvas.drawColor(Color.WHITE);
                Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG|Paint.DITHER_FLAG);
                for(int i=0;i<slots.length();i++){
                    JSONObject slot=slots.getJSONObject(i);int photoIndex=slot.optInt("photo_index",i);
                    float x=clamp01(slot.optDouble("x",0)),y=clamp01(slot.optDouble("y",0));
                    float w=clampSize(slot.optDouble("w",1)),h=clampSize(slot.optDouble("h",1));
                    RectF target=new RectF(x*width,y*height,Math.min(width,(x+w)*width),Math.min(height,(y+h)*height));
                    if(target.width()<1||target.height()<1)continue;
                    Bitmap photo=decoded.get(photoIndex);
                    if(isArtisticSessionFilter(filterId)){
                        Bitmap filtered=artisticCache.get(photoIndex);
                        if(filtered==null){filtered=createArtisticSessionBitmap(photo,filterId);artisticCache.put(photoIndex,filtered);}
                        photo=filtered;
                    }
                    Rect crop=centerCropRect(photo,target.width()/target.height());
                    paint.setColorFilter(isArtisticSessionFilter(filterId)?null:createSessionColorFilter(filterId));
                    canvas.drawBitmap(photo,crop,target,paint);
                    paint.setColorFilter(null);
                }
                if(frame!=null)canvas.drawBitmap(frame,null,new Rect(0,0,width,height),paint);
                if(!overlayText.isEmpty()){
                    Paint textPaint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
                    textPaint.setColor(textColor);
                    textPaint.setTextSize(textSize*width/1000f);
                    int typefaceStyle="script".equals(textFont)?Typeface.ITALIC:Typeface.NORMAL;
                    Typeface typeface="serif".equals(textFont)?Typeface.SERIF:"mono".equals(textFont)?Typeface.MONOSPACE:Typeface.SANS_SERIF;
                    textPaint.setTypeface(Typeface.create(typeface,typefaceStyle));
                    textPaint.setTextAlign(Paint.Align.CENTER);
                    float measured=textPaint.measureText(overlayText);
                    float maxTextWidth=width*.9f;
                    if(measured>maxTextWidth&&measured>0){textPaint.setTextSize(textPaint.getTextSize()*(maxTextWidth/measured));measured=textPaint.measureText(overlayText);}
                    float drawX=Math.max(measured/2f,Math.min(width-measured/2f,textX*width));
                    Paint.FontMetrics metrics=textPaint.getFontMetrics();
                    float textHeight=metrics.descent-metrics.ascent;
                    float drawY=Math.max(-metrics.ascent,Math.min(height-metrics.descent,textY*height-(metrics.ascent+metrics.descent)/2f));
                    textPaint.setShadowLayer(Math.max(1f,width/900f),0,Math.max(1f,width/900f),Color.argb(150,0,0,0));
                    canvas.drawText(overlayText,drawX,drawY,textPaint);
                }
                // Build the WebView preview before publishing the MediaStore result.
                // If preview encoding fails, the pending output is never marked as complete.
                int maxPreviewWidth=960;
                Bitmap previewBitmap=result.getWidth()>maxPreviewWidth
                        ?Bitmap.createScaledBitmap(result,maxPreviewWidth,Math.max(1,(int)((double)result.getHeight()*maxPreviewWidth/result.getWidth())),true)
                        :result;
                String encodedPreview;
                try{
                    ByteArrayOutputStream previewBytes=new ByteArrayOutputStream();
                    if(!previewBitmap.compress(Bitmap.CompressFormat.JPEG,78,previewBytes))
                        throw new IOException("Preview komposisi gagal dibuat.");
                    encodedPreview=Base64.encodeToString(previewBytes.toByteArray(),Base64.NO_WRAP);
                }finally{
                    if(previewBitmap!=result&&!previewBitmap.isRecycled())previewBitmap.recycle();
                }

                ContentValues values=new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME,"KACA-SESSION-"+System.currentTimeMillis()+".jpg");
                values.put(MediaStore.Images.Media.MIME_TYPE,"image/jpeg");
                values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/KACA-ID/Results");
                values.put(MediaStore.Images.Media.IS_PENDING,1);
                dest=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
                if(dest==null)throw new IOException("Tidak dapat membuat file hasil komposisi.");
                try(OutputStream out=getContentResolver().openOutputStream(dest)){
                    if(out==null||!result.compress(Bitmap.CompressFormat.JPEG,prefs.getInt("jpeg_quality",95),out))throw new IOException("Hasil komposisi gagal disimpan.");
                }
                ContentValues ready=new ContentValues();
                ready.put(MediaStore.Images.Media.IS_PENDING,0);
                if(getContentResolver().update(dest,ready,null,null)!=1)throw new IOException("Hasil foto tidak dapat dipublikasikan ke galeri.");
                saved=true;
                Uri finalUri=dest;
                Bitmap previous=lastResult;lastResult=result;result=null;lastResultUri=finalUri;
                if(previous!=null&&!previous.isRecycled())previous.recycle();
                for(Uri old:oldResults)if(!old.equals(finalUri))try{getContentResolver().delete(old,null,null);}catch(Exception ignored){}
                synchronized(sessionSources){sessionIntermediateResults.clear();sessionIntermediateResults.add(finalUri);}
                js("window.kacaAndroid?.onSessionComposed("+JSONObject.quote(encodedPreview)+")");
            }catch(Exception e){
                if(dest!=null&&!saved)try{getContentResolver().delete(dest,null,null);}catch(Exception ignored){}
                notice("Komposisi multi-slot gagal: "+e.getMessage());
                js("window.kacaAndroid?.onSessionComposeFailed("+JSONObject.quote(e.getMessage()==null?"Kesalahan komposisi":e.getMessage())+")");
            }finally{
                for(Bitmap bitmap:decoded)if(bitmap!=null&&!bitmap.isRecycled())bitmap.recycle();
                for(Bitmap bitmap:artisticCache.values())if(bitmap!=null&&!bitmap.isRecycled())bitmap.recycle();
                if(frame!=null&&!frame.isRecycled())frame.recycle();
                if(result!=null&&!result.isRecycled())result.recycle();
            }
        });
    }
    private static float clamp01(double v){return (float)Math.max(0d,Math.min(.98d,v));}
    private static float clampSize(double v){return (float)Math.max(.02d,Math.min(1d,v));}

    private void recordVideo(){
        try{
            verifiedLicense();
            if(lastVideoUri!=null)discardPendingVideo();
            ContentValues values=new ContentValues();
            values.put(MediaStore.Video.Media.DISPLAY_NAME,"KACA-VIDEO-"+System.currentTimeMillis()+".mp4");
            values.put(MediaStore.Video.Media.MIME_TYPE,"video/mp4");
            values.put(MediaStore.Video.Media.RELATIVE_PATH,"Movies/KACA-ID");
            lastVideoUri=getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI,values);
            if(lastVideoUri==null)throw new IOException("MediaStore tidak dapat menyiapkan file video.");
            Intent intent=new Intent(MediaStore.ACTION_VIDEO_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT,lastVideoUri);
            intent.putExtra(MediaStore.EXTRA_DURATION_LIMIT,prefs.getInt("video_duration_seconds",30));
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent,VIDEO_CAPTURE_REQUEST);
        }catch(Exception e){
            discardPendingVideo();
            notice("Video tidak dapat dimulai: "+e.getMessage());
        }
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        if(requestCode==FILE_PICKER_REQUEST){
            if(fileCallback!=null){fileCallback.onReceiveValue(resultCode==Activity.RESULT_OK?WebChromeClient.FileChooserParams.parseResult(resultCode,data):null);fileCallback=null;}
            return;
        }
        if(requestCode==VIDEO_CAPTURE_REQUEST){
            Uri completed=lastVideoUri;
            lastVideoUri=null;
            if(resultCode==Activity.RESULT_OK&&videoBytes(completed)>0L){
                notice("Video berhasil disimpan di Movies/KACA-ID.");
            }else{
                if(completed!=null)try{getContentResolver().delete(completed,null,null);}catch(Exception ignored){}
                if(resultCode==Activity.RESULT_OK)notice("Kamera tidak menghasilkan file video yang valid. File sementara dibersihkan.");
                else notice("Perekaman video dibatalkan. File sementara dibersihkan.");
            }
            return;
        }
        super.onActivityResult(requestCode,resultCode,data);
    }
    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] grantResults){
        super.onRequestPermissionsResult(requestCode,permissions,grantResults);
        if(requestCode!=CAMERA_PERMISSION_REQUEST)return;
        PermissionRequest request=webCameraRequest;
        webCameraRequest=null;
        if(request==null)return;
        boolean granted=grantResults.length>0&&grantResults[0]==PackageManager.PERMISSION_GRANTED
                &&checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED;
        try{
            if(granted&&!isFinishing()&&web!=null){
                request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            }else{
                request.deny();
                notice("Izin kamera tidak diberikan. Aktifkan izin Kamera Android untuk menggunakan preview.");
            }
        }catch(Exception error){
            try{request.deny();}catch(Exception ignored){}
            notice("Izin kamera WebView gagal diterapkan: "+error.getMessage());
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
                if(capture)js("window.kacaAndroid?.onCaptureFailed("+JSONObject.quote("Pemotretan USB/PTP gagal: "+String.valueOf(e.getMessage()))+")");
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
        @JavascriptInterface public String readUiSettings(){
            try{return prefs.getString("ui_settings_json","{}");}
            catch(Exception e){return "{}";}
        }
        @JavascriptInterface public boolean saveUiSettings(String raw){
            try{
                if(raw==null||raw.length()>1000000)throw new Exception("Ukuran pengaturan terlalu besar");
                Object parsed=new org.json.JSONTokener(raw).nextValue();
                if(!(parsed instanceof JSONObject))throw new Exception("Format pengaturan tidak valid");
                if(!prefs.edit().putString("ui_settings_json",raw).commit())throw new Exception("Penyimpanan Android gagal");
                return true;
            }catch(Exception e){
                notice("Pengaturan tidak dapat disimpan: "+e.getMessage());
                return false;
            }
        }

        // Shared-renderer compatibility slice: keep settings/events in the same JSON
        // shape as Windows while storing them in Android's durable private preferences.
        @JavascriptInterface public String readSettings(){return readUiSettings();}
        @JavascriptInterface public boolean writeSettings(String raw){return saveUiSettings(raw);}
        @JavascriptInterface public String readEvents(){
            try{return prefs.getString("event_store_json","{\"activeEventId\":null,\"events\":[]}");}
            catch(Exception e){return "{\"activeEventId\":null,\"events\":[]}";}
        }
        @JavascriptInterface public boolean writeEvents(String raw){
            try{
                if(raw==null||raw.length()>2000000)throw new Exception("Ukuran data event terlalu besar");
                Object parsed=new org.json.JSONTokener(raw).nextValue();
                if(!(parsed instanceof JSONObject))throw new Exception("Format data event tidak valid");
                JSONObject data=(JSONObject)parsed;
                if(!(data.opt("events") instanceof org.json.JSONArray))throw new Exception("Daftar event tidak valid");
                if(!prefs.edit().putString("event_store_json",raw).commit())throw new Exception("Penyimpanan Android gagal");
                return true;
            }catch(Exception e){
                notice("Data event tidak dapat disimpan: "+e.getMessage());
                return false;
            }
        }
        @JavascriptInterface public String version(){try{return getPackageManager().getPackageInfo(getPackageName(),0).versionName;}catch(Exception e){return "0.9.93-beta";}}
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
        @JavascriptInterface public void beginPhotoSession(){
            synchronized(sessionSources){sessionSources.clear();sessionIntermediateResults.clear();}
        }
        @JavascriptInterface public void composeSession(String layoutJson,String filterId){
            if(layoutJson==null||layoutJson.length()>20000){notice("Layout sesi tidak valid.");return;}
            String safeFilter=("sepia".equals(filterId)||"chrome".equals(filterId)||"vintage".equals(filterId)||"mono".equals(filterId)||"cool".equals(filterId)||"wedding-cold-wind".equals(filterId)||"pencil".equals(filterId)||"cartoon".equals(filterId))?filterId:"original";
            composePhotoSession(layoutJson,safeFilter);
        }
        @JavascriptInterface public void recordVideo(){runOnUiThread(()->TabletActivity.this.recordVideo());}
        @JavascriptInterface public void sync(){runOnUiThread(()->TabletActivity.this.sync());}
        @JavascriptInterface public String getFramePreview(){
            try{
                Uri selected=frameUri;
                if(selected==null){File legacy=new File(getFilesDir(),"customer-frame.png");if(!legacy.isFile())return "";selected=Uri.fromFile(legacy);}
                byte[] bytes;
                try(java.io.InputStream input=getContentResolver().openInputStream(selected);ByteArrayOutputStream output=new ByteArrayOutputStream()){
                    if(input==null)return "";byte[] chunk=new byte[8192];int read,total=0;
                    while((read=input.read(chunk))!=-1){total+=read;if(total>6*1024*1024)return "";output.write(chunk,0,read);}
                    bytes=output.toByteArray();
                }
                if(bytes.length<8||bytes[0]!=(byte)0x89||bytes[1]!=0x50||bytes[2]!=0x4e||bytes[3]!=0x47)return "";
                return "data:image/png;base64,"+Base64.encodeToString(bytes,Base64.NO_WRAP);
            }catch(Exception e){return "";}
        }
        private File customerFramesDir(){File dir=new File(getFilesDir(),"customer-frames");if(!dir.exists())dir.mkdirs();return dir;}
        private String safeFrameName(String raw){if(raw==null)return "";String value=raw.trim();if(value.length()<1||value.length()>40||!value.matches("[A-Za-z0-9 _-]+"))return "";return value;}
        @JavascriptInterface public String listCustomerFrames(){JSONArray items=new JSONArray();File[] files=customerFramesDir().listFiles((d,n)->n.toLowerCase(java.util.Locale.ROOT).endsWith(".png"));String active=prefs.getString("customer_frame_active","");if(files!=null){java.util.Arrays.sort(files,(a,b)->a.getName().compareToIgnoreCase(b.getName()));for(File f:files){String name=f.getName().substring(0,f.getName().length()-4);try{items.put(new JSONObject().put("name",name).put("bytes",f.length()).put("active",name.equals(active)));}catch(Exception ignored){}}}return items.toString();}
        @JavascriptInterface public String getActiveCustomerFrame(){return prefs.getString("customer_frame_active","");}
        @JavascriptInterface public String getCustomerFramePreview(String rawName){String name=safeFrameName(rawName);if(name.isEmpty())return "";File f=new File(customerFramesDir(),name+".png");try{if(!f.isFile()||f.length()<8||f.length()>6L*1024*1024)return "";byte[] b=java.nio.file.Files.readAllBytes(f.toPath());if(b[0]!=(byte)0x89||b[1]!=0x50||b[2]!=0x4e||b[3]!=0x47)return "";return "data:image/png;base64,"+Base64.encodeToString(b,Base64.NO_WRAP);}catch(Exception e){return "";}}
        @JavascriptInterface public boolean addCustomerFrame(String rawName,String dataUrl){try{String name=safeFrameName(rawName);if(name.isEmpty()||dataUrl==null||!dataUrl.startsWith("data:image/png;base64,")||dataUrl.length()>8500000)return false;byte[] b=Base64.decode(dataUrl.substring(22),Base64.DEFAULT);if(b.length<8||b.length>6*1024*1024||b[0]!=(byte)0x89||b[1]!=0x50||b[2]!=0x4e||b[3]!=0x47)return false;File dir=customerFramesDir(),dest=new File(dir,name+".png");File[] files=dir.listFiles((d,n)->n.toLowerCase(java.util.Locale.ROOT).endsWith(".png"));int count=files==null?0:files.length;long total=0;if(files!=null)for(File f:files)total+=f.length();if(!dest.isFile()&&count>=12||total-(dest.isFile()?dest.length():0)+b.length>48L*1024*1024)return false;BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(b,0,b.length,o);if(o.outWidth<1||o.outHeight<1||o.outWidth>8000||o.outHeight>8000)return false;try(FileOutputStream out=new FileOutputStream(dest)){out.write(b);out.getFD().sync();}return true;}catch(Exception e){return false;}}
        @JavascriptInterface public boolean selectCustomerFrame(String rawName){String name=safeFrameName(rawName);File f=new File(customerFramesDir(),name+".png");if(name.isEmpty()||!f.isFile())return false;frameUri=Uri.fromFile(f);return prefs.edit().putString("frame_uri",frameUri.toString()).putString("customer_frame_active",name).commit();}
        @JavascriptInterface public boolean clearCustomerFrame(){frameUri=null;return prefs.edit().remove("frame_uri").putString("customer_frame_active","").commit();}
        @JavascriptInterface public boolean deleteCustomerFrame(String rawName){String name=safeFrameName(rawName);if(name.isEmpty()||name.equals(prefs.getString("customer_frame_active","")))return false;File f=new File(customerFramesDir(),name+".png");return f.isFile()&&f.delete();}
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
        @JavascriptInterface public void discardLastPhoto(){runOnUiThread(()->{
            Uri result=lastResultUri;
            try{
                if(result!=null)getContentResolver().delete(result,null,null);
                synchronized(sessionSources){
                    if(!sessionSources.isEmpty())sessionSources.remove(sessionSources.size()-1);
                    if(!sessionIntermediateResults.isEmpty())sessionIntermediateResults.remove(sessionIntermediateResults.size()-1);
                }
                lastResultUri=null;
                if(lastResult!=null&&!lastResult.isRecycled())lastResult.recycle();
                lastResult=null;
                js("window.kacaAndroid?.onLastPhotoDiscarded?.(true,"+JSONObject.quote("Foto terakhir siap diulang.")+")");
            }catch(Exception e){
                js("window.kacaAndroid?.onLastPhotoDiscarded?.(false,"+JSONObject.quote("Gagal menyiapkan retake: "+e.getMessage())+")");
            }
        });}
        @JavascriptInterface public void shareLastPhoto(){runOnUiThread(()->{
            if(lastResultUri==null){notice("Belum ada foto untuk dibagikan.");return;}
            Intent i=new Intent(Intent.ACTION_SEND);i.setType("image/jpeg");i.putExtra(Intent.EXTRA_STREAM,lastResultUri);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(i,"Bagikan hasil KACA.ID"));
        });}
        private void appendGalleryItems(java.util.ArrayList<JSONObject> collected,Uri collection,String[] columns,String selection,String[] args,String mediaType) throws org.json.JSONException{
            try(Cursor cursor=getContentResolver().query(collection,columns,selection,args,MediaStore.MediaColumns.DATE_ADDED+" DESC")){
                if(cursor==null)return;
                int idCol=cursor.getColumnIndexOrThrow(MediaStore.MediaColumns._ID);
                int nameCol=cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DISPLAY_NAME);
                int pathCol=cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.RELATIVE_PATH);
                int dateCol=cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DATE_ADDED);
                int sizeCol=cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.SIZE);
                while(cursor.moveToNext()&&collected.size()<120){
                    long id=cursor.getLong(idCol);
                    Uri uri=ContentUris.withAppendedId(collection,id);
                    JSONObject item=new JSONObject().put("uri",uri.toString()).put("name",cursor.getString(nameCol))
                            .put("folder",cursor.getString(pathCol)).put("date",cursor.getLong(dateCol))
                            .put("bytes",cursor.getLong(sizeCol)).put("mediaType",mediaType);
                    try{
                        Bitmap thumb=getContentResolver().loadThumbnail(uri,new Size(360,360),null);
                        ByteArrayOutputStream out=new ByteArrayOutputStream();
                        thumb.compress(Bitmap.CompressFormat.JPEG,68,out);
                        item.put("thumbnail","data:image/jpeg;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP));
                        thumb.recycle();
                    }catch(Exception ignored){}
                    collected.add(item);
                }
            }
        }
        @JavascriptInterface public String listGallery(String filter){
            JSONObject result=new JSONObject();
            org.json.JSONArray items=new org.json.JSONArray();
            String mode=("originals".equals(filter)||"results".equals(filter)||"videos".equals(filter))?filter:"all";
            java.util.ArrayList<JSONObject> collected=new java.util.ArrayList<>();
            try{
                if(!"videos".equals(mode)){
                    String imageSelection=MediaStore.Images.Media.RELATIVE_PATH+" LIKE ?";
                    String[] imageArgs=new String[]{"Pictures/KACA-ID/%"};
                    if("originals".equals(mode)){imageSelection+=" AND "+MediaStore.Images.Media.RELATIVE_PATH+"=?";imageArgs=new String[]{"Pictures/KACA-ID/%","Pictures/KACA-ID/Originals/"};}
                    if("results".equals(mode)){imageSelection+=" AND "+MediaStore.Images.Media.RELATIVE_PATH+"=?";imageArgs=new String[]{"Pictures/KACA-ID/%","Pictures/KACA-ID/Results/"};}
                    appendGalleryItems(collected,MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                            new String[]{MediaStore.Images.Media._ID,MediaStore.Images.Media.DISPLAY_NAME,MediaStore.Images.Media.RELATIVE_PATH,MediaStore.Images.Media.DATE_ADDED,MediaStore.Images.Media.SIZE},
                            imageSelection,imageArgs,"image");
                }
                if("all".equals(mode)||"videos".equals(mode)){
                    appendGalleryItems(collected,MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                            new String[]{MediaStore.Video.Media._ID,MediaStore.Video.Media.DISPLAY_NAME,MediaStore.Video.Media.RELATIVE_PATH,MediaStore.Video.Media.DATE_ADDED,MediaStore.Video.Media.SIZE},
                            MediaStore.Video.Media.RELATIVE_PATH+" LIKE ?",new String[]{"Movies/KACA-ID/%"},"video");
                }
                java.util.Collections.sort(collected,(a,b)->Long.compare(b.optLong("date"),a.optLong("date")));
                for(int i=0;i<collected.size()&&i<60;i++)items.put(collected.get(i));
                result.put("ok",true).put("filter",mode).put("items",items).put("count",items.length());
            }catch(Exception e){try{result.put("ok",false).put("error",e.getMessage()).put("items",items);}catch(Exception ignored){}}
            return result.toString();
        }
        @JavascriptInterface public void shareGalleryItem(String rawUri){
            runOnUiThread(()->{
                try{
                    Uri uri=Uri.parse(rawUri);
                    if(!"content".equals(uri.getScheme()))throw new IllegalArgumentException("Media galeri tidak valid.");
                    String authority=uri.getAuthority();
                    boolean isImage=MediaStore.Images.Media.EXTERNAL_CONTENT_URI.getAuthority().equals(authority);
                    boolean isVideo=MediaStore.Video.Media.EXTERNAL_CONTENT_URI.getAuthority().equals(authority);
                    if(!isImage&&!isVideo)throw new IllegalArgumentException("Sumber media bukan galeri KACA.ID.");
                    String folder=null;
                    try(Cursor c=getContentResolver().query(uri,new String[]{MediaStore.MediaColumns.RELATIVE_PATH},null,null,null)){
                        if(c!=null&&c.moveToFirst())folder=c.getString(0);
                    }
                    String expected=isVideo?"Movies/KACA-ID/":"Pictures/KACA-ID/";
                    if(folder==null||!folder.startsWith(expected))throw new IllegalArgumentException("Media bukan bagian dari arsip KACA.ID.");
                    Intent intent=new Intent(Intent.ACTION_SEND);intent.setType(isVideo?"video/mp4":"image/jpeg");intent.putExtra(Intent.EXTRA_STREAM,uri);
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(intent,isVideo?"Bagikan video KACA.ID":"Bagikan foto KACA.ID"));
                }catch(Exception e){notice("Media tidak dapat dibagikan: "+e.getMessage());}
            });
        }
        @JavascriptInterface public void printGalleryItem(String rawUri,String media,String fitting){
            runOnUiThread(()->{
                try{
                    if(!"4R".equals(media)&&!"2R".equals(media)&&!"2R_STRIP".equals(media))throw new IllegalArgumentException("Ukuran cetak tidak valid.");
                    if(!"fit".equals(fitting)&&!"fill".equals(fitting))throw new IllegalArgumentException("Mode gambar tidak valid.");
                    Uri uri=Uri.parse(rawUri);
                    if(!"content".equals(uri.getScheme())||!MediaStore.Images.Media.EXTERNAL_CONTENT_URI.getAuthority().equals(uri.getAuthority()))throw new IllegalArgumentException("Sumber cetak bukan foto.");
                    String folder=null;int width=0,height=0;
                    try(Cursor c=getContentResolver().query(uri,new String[]{MediaStore.MediaColumns.RELATIVE_PATH,MediaStore.Images.Media.WIDTH,MediaStore.Images.Media.HEIGHT},null,null,null)){
                        if(c!=null&&c.moveToFirst()){folder=c.getString(0);width=c.getInt(1);height=c.getInt(2);}
                    }
                    if(folder==null||!folder.startsWith("Pictures/KACA-ID/"))throw new IllegalArgumentException("Foto bukan bagian dari arsip KACA.ID.");
                    if(width<=0||height<=0){android.graphics.BitmapFactory.Options bounds=new android.graphics.BitmapFactory.Options();bounds.inJustDecodeBounds=true;try(java.io.InputStream in=getContentResolver().openInputStream(uri)){if(in!=null)android.graphics.BitmapFactory.decodeStream(in,null,bounds);}width=bounds.outWidth;height=bounds.outHeight;}
                    if(width<=0||height<=0)throw new IllegalArgumentException("Ukuran foto tidak dapat dibaca.");
                    AndroidPhotoPrinter.print(TabletActivity.this,uri,media,fitting,width>height);
                }catch(Exception e){notice("Gagal membuka cetak arsip: "+e.getMessage());}
            });
        }
        @JavascriptInterface public void openGalleryItem(String rawUri,boolean video){
            runOnUiThread(()->{
                try{
                    Uri uri=Uri.parse(rawUri);
                    String authority=uri.getAuthority();
                    String expected=video?MediaStore.Video.Media.EXTERNAL_CONTENT_URI.getAuthority():MediaStore.Images.Media.EXTERNAL_CONTENT_URI.getAuthority();
                    if(!"content".equals(uri.getScheme())||!expected.equals(authority))throw new IllegalArgumentException("Media tidak valid.");
                    Intent intent=new Intent(Intent.ACTION_VIEW);intent.setDataAndType(uri,video?"video/mp4":"image/jpeg");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(intent);
                }catch(Exception e){notice("Media tidak dapat dibuka: "+e.getMessage());}
            });
        }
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
