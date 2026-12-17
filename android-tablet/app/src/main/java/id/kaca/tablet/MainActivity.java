package id.kaca.tablet;

import android.app.*;
import android.os.*;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.provider.MediaStore;
import android.view.*;
import android.widget.*;
import android.text.InputType;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;
import android.util.Base64;
import org.json.*;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.common.BitMatrix;

/** Offline-first basic Android booth. Does not imitate DSLR/live-photo/printing parity. */
public class MainActivity extends Activity {
 static final String CLOUD="https://kacastudio.id";
 static final int PICK_FRAME=101, TAKE_PHOTO=102;
 final ExecutorService worker=Executors.newSingleThreadExecutor();
 final ExecutorService mediaWorker=Executors.newSingleThreadExecutor();
 final ExecutorService galleryWorker=Executors.newSingleThreadExecutor();
 android.content.SharedPreferences prefs;
 TextView state; ImageView preview; EditText email, password, code, name;
 Uri pendingCameraUri,frameUri,lastResultUri,pendingLiveVideoUri; Bitmap lastResult;
 final ArrayList<JSONObject> queue=new ArrayList<>();
 final ArrayList<JSONObject> galleryQueue=new ArrayList<>();

 @Override public void onCreate(Bundle b){super.onCreate(b);
  prefs=getSharedPreferences("kaca_tablet",MODE_PRIVATE);
  if(prefs.getString("device_id","").isEmpty())prefs.edit().putString("device_id",UUID.randomUUID().toString()).apply();
  try{JSONArray a=new JSONArray(prefs.getString("pending","[]"));for(int i=0;i<a.length();i++)queue.add(a.getJSONObject(i));}catch(Exception ignored){}
  try{JSONArray a=new JSONArray(prefs.getString("gallery_pending","[]"));for(int i=0;i<a.length();i++)galleryQueue.add(a.getJSONObject(i));}catch(Exception ignored){}
  try{String saved=prefs.getString("frame_uri","");if(!saved.isEmpty())frameUri=Uri.parse(saved);}catch(Exception ignored){}
  draw();updateStatus();resumePendingGifs();
 }
 TextView text(String msg,int size){TextView v=new TextView(this);v.setText(msg);v.setTextColor(Color.WHITE);v.setTextSize(size);v.setPadding(0,9,0,9);return v;}
 EditText entry(String hint,boolean secret){EditText e=new EditText(this);e.setSingleLine(true);e.setHint(hint);e.setTextColor(Color.WHITE);e.setHintTextColor(Color.LTGRAY);if(secret)e.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);return e;}
 Button btn(String label,Runnable cb){Button b=new Button(this);b.setText(label);b.setOnClickListener(v->cb.run());return b;}
 void message(String m){runOnUiThread(()->new AlertDialog.Builder(this).setMessage(m).setPositiveButton("OK",null).show());}
 void draw(){ScrollView sc=new ScrollView(this);LinearLayout col=new LinearLayout(this);col.setPadding(24,24,24,24);col.setOrientation(LinearLayout.VERTICAL);col.setBackgroundColor(Color.rgb(11,25,49));sc.addView(col);
  col.addView(text("KACA.ID • TABLET",25));col.addView(text("Studio foto Android • Frame sendiri • Lisensi digital offline",14));
  state=text("Memeriksa lisensi…",15);col.addView(state);
  col.addView(btn("1. Aktivasi Akun & Lisensi",this::activationDialog));
  col.addView(btn("2. Upload Frame PNG",()->{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("image/png");i.addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(i,PICK_FRAME);}));
  col.addView(btn("3. Mulai Sesi Foto",this::capture));
  col.addView(btn("Sinkronkan Sesi ke Cloud",this::sync));
  col.addView(btn("QR & Tautan Hasil Web",this::showGalleryLinks));
  col.addView(btn("Lihat Paket & Harga",()->{Intent browser=new Intent(Intent.ACTION_VIEW,Uri.parse(CLOUD+"/paket"));startActivity(browser);}));
  col.addView(text("Foto disimpan ke Pictures/KACA-ID. Pilihan frame lokal hanya berlaku di tablet ini. Mode offline tetap aktif sampai lisensi berakhir.",13));
  preview=new ImageView(this);preview.setAdjustViewBounds(true);preview.setMinimumHeight(200);preview.setBackgroundColor(Color.rgb(32,54,89));col.addView(preview);setContentView(sc);
 }
 void updateStatus(){String result;
  try{JSONObject v=verifiedLicense();long exp=v.getLong("exp");result="LISENSI AKTIF sampai "+new SimpleDateFormat("dd MMM yyyy HH:mm",Locale.forLanguageTag("id-ID")).format(new Date(exp*1000));}
  catch(Exception ex){result="SESI FOTO TERKUNCI • "+ex.getMessage();}
  result+="\nAntrean metadata Cloud: "+queue.size()+" • media Web tertunda: "+galleryQueue.size();String r=result;runOnUiThread(()->state.setText(r));
 }
 String sha256(String value)throws Exception{byte[] d=MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));StringBuilder h=new StringBuilder();for(byte b:d)h.append(String.format(Locale.ROOT,"%02x",b&255));return h.toString();}
 byte[] un64(String s){return Base64.decode(s,Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);}
 JSONObject verifiedLicense()throws Exception{
   String offline=prefs.getString("license","");String pem=prefs.getString("public_key","");if(offline.isEmpty()||pem.isEmpty())throw new Exception("Aktivasi diperlukan");
   String[] parts=offline.split("\\.");if(parts.length!=2)throw new Exception("Format lisensi salah");
   byte[] keyBytes=Base64.decode(pem.replace("-----BEGIN PUBLIC KEY-----","").replace("-----END PUBLIC KEY-----","").replaceAll("\\s",""),Base64.DEFAULT);
   // Explicit BC provider avoids AndroidKeyStore rejecting X509EncodedKeySpec for a public Ed25519 key.
   Provider ed25519Provider=new BouncyCastleProvider();
   PublicKey pub=KeyFactory.getInstance("Ed25519",ed25519Provider).generatePublic(new X509EncodedKeySpec(keyBytes));
   Signature verifier=Signature.getInstance("Ed25519",ed25519Provider);verifier.initVerify(pub);verifier.update(parts[0].getBytes(StandardCharsets.UTF_8));
   if(!verifier.verify(un64(parts[1])))throw new Exception("Tanda tangan lisensi tidak sah");
   JSONObject payload=new JSONObject(new String(un64(parts[0]),StandardCharsets.UTF_8));
   if(!sha256(prefs.getString("device_id","")).equals(payload.optString("device_hash")))throw new Exception("Lisensi bukan untuk perangkat ini");
   long now=System.currentTimeMillis()/1000,max=prefs.getLong("max_clock",0);
   if(now+300<max)throw new Exception("Jam tablet mundur. Perbaiki tanggal/jam.");
   if(now>payload.getLong("exp"))throw new Exception("Lisensi kedaluwarsa");
   if(now>max+300)prefs.edit().putLong("max_clock",now).apply();
   return payload;
 }
 void activationDialog(){LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);layout.setPadding(20,0,20,0);
  email=entry("Email akun KACA.ID",false);password=entry("Password akun",true);code=entry("Kode lisensi",false);name=entry("Nama booth/tablet",false);
  name.setText(prefs.getString("booth_name","") );
  for(EditText e:new EditText[]{email,password,code,name})layout.addView(e);
  new AlertDialog.Builder(this).setTitle("Aktivasi lisensi tablet").setView(layout).setNegativeButton("Batal",null).setPositiveButton("Aktifkan",(d,w)->activate(email.getText().toString().trim(),password.getText().toString(),code.getText().toString().trim(),name.getText().toString().trim())).show();
 }
 JSONObject request(String route,JSONObject data,String bearer,String boothId,String boothKey)throws Exception{
   URL url=new URL(CLOUD+route);HttpsURLConnectionFix.verifyHttps(url);
   HttpURLConnection c=(HttpURLConnection)url.openConnection();c.setConnectTimeout(12000);c.setReadTimeout(12000);c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json; charset=utf-8");
   if(bearer!=null)c.setRequestProperty("Authorization","Bearer "+bearer);
   if(boothId!=null){c.setRequestProperty("X-Booth-Id",boothId);c.setRequestProperty("X-Booth-Key",boothKey);}
   try(OutputStream os=c.getOutputStream()){os.write(data.toString().getBytes(StandardCharsets.UTF_8));}
   int status=c.getResponseCode();InputStream stream=status>=200&&status<300?c.getInputStream():c.getErrorStream();ByteArrayOutputStream buf=new ByteArrayOutputStream();if(stream!=null)try(stream){byte[] bytes=new byte[4096];int n;while((n=stream.read(bytes))!=-1)buf.write(bytes,0,n);}
   JSONObject response=new JSONObject(buf.toString("UTF-8"));c.disconnect();if(status<200||status>=300)throw new Exception(response.optString("detail","HTTP "+status));return response;
 }
 static final class HttpsURLConnectionFix{static void verifyHttps(URL u)throws Exception{if(!"https".equals(u.getProtocol()))throw new Exception("Hanya HTTPS diizinkan");}}
 void activationResult(boolean ok,String detail){message(detail);}
 void activate(String em,String pw,String license,String booth){if(em.isEmpty()||pw.isEmpty()||license.isEmpty()||booth.isEmpty()){activationResult(false,"Lengkapi semua kolom.");return;}
  worker.execute(()->{String stage="login akun Cloud";try{
   JSONObject login=request("/api/auth/login",new JSONObject().put("email",em).put("password",pw),null,null,null);
   stage="aktivasi booth dan penerbitan lisensi";
   JSONObject activation=request("/api/booths/activate",new JSONObject().put("license_code",license).put("device_id",prefs.getString("device_id","")).put("name",booth),login.getString("token"),null,null);
   // Cloud signs the offline Ed25519 license. Android only verifies this public signature;
   // no AndroidKeyStore key pair is required or generated by this activation flow.
   stage="validasi tanda tangan lisensi offline";
   String oldLic=prefs.getString("license","");String oldKey=prefs.getString("public_key","");
   if(!oldKey.isEmpty()&&!oldKey.equals(activation.getString("license_public_key")))throw new Exception("Kunci Cloud berbeda dari aktivasi sebelumnya. Hubungi admin.");
   prefs.edit().putString("license",activation.getString("offline_license")).putString("public_key",activation.getString("license_public_key")).apply();
   try{verifiedLicense();}catch(Exception e){prefs.edit().putString("license",oldLic).putString("public_key",oldKey).apply();throw e;}
   stage="menyimpan identitas booth";
   prefs.edit().putString("booth_id",activation.getString("booth_id")).putString("booth_key",activation.getString("booth_key")).putString("booth_name",booth).apply();
   runOnUiThread(()->{updateStatus();activationResult(true,"Lisensi aktif. Foto bisa diambil offline.");});
  }catch(Exception ex){String failedStage=stage;StringBuilder cause=new StringBuilder();Throwable current=ex;int depth=0;while(current!=null&&depth++<5){if(cause.length()>0)cause.append(" <- ");cause.append(current.getClass().getSimpleName());if(current.getMessage()!=null&&!current.getMessage().isEmpty())cause.append(": ").append(current.getMessage());current=current.getCause();}String detail="Aktivasi gagal pada tahap "+failedStage+" ["+cause+"]";runOnUiThread(()->activationResult(false,detail));}});
 }
 void capture(){try{verifiedLicense();}catch(Exception e){message("Sesi terkunci: "+e.getMessage());updateStatus();return;}
  try{
   android.content.ContentValues values=new android.content.ContentValues();values.put(MediaStore.Images.Media.DISPLAY_NAME,"KACA-RAW-"+System.currentTimeMillis()+".jpg");values.put(MediaStore.Images.Media.MIME_TYPE,"image/jpeg");values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/KACA-ID/Originals");
   pendingCameraUri=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
   if(pendingCameraUri==null)throw new IOException("Tidak dapat menyiapkan file kamera");
   Intent take=new Intent(MediaStore.ACTION_IMAGE_CAPTURE);take.putExtra(MediaStore.EXTRA_OUTPUT,pendingCameraUri);take.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);startActivityForResult(take,TAKE_PHOTO);
  }catch(Exception ex){message("Kamera gagal dibuka: "+ex.getMessage());}
 }
 @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){super.onActivityResult(requestCode,resultCode,data);
  if(requestCode==PICK_FRAME&&resultCode==RESULT_OK&&data!=null){frameUri=data.getData();try{getContentResolver().takePersistableUriPermission(frameUri,Intent.FLAG_GRANT_READ_URI_PERMISSION);prefs.edit().putString("frame_uri",frameUri.toString()).apply();message("Frame PNG disimpan sebagai pilihan sesi berikutnya.");}catch(Exception e){message("Frame tidak dapat dibaca: "+e.getMessage());}return;}
  if(requestCode==TAKE_PHOTO&&resultCode==RESULT_OK&&pendingCameraUri!=null){final Uri source=pendingCameraUri;worker.execute(()->combine(source));}
 }
 void drawCustomerText(Canvas canvas,int width,int height){
  String value=prefs.getString("photo_text","").trim();if(value.isEmpty())return;
  Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);paint.setTextAlign(Paint.Align.CENTER);
  float scale=Math.max(0.35f,Math.min(2.5f,prefs.getInt("photo_text_size",48)/48f));
  paint.setTextSize(Math.max(18f,width*0.045f)*scale);paint.setColor(Color.parseColor(prefs.getString("photo_text_color","#FFFFFF")));
  paint.setShadowLayer(Math.max(2f,width*0.004f),0,Math.max(1f,width*0.002f),Color.BLACK);
  String[] lines=value.split("\n",3);float lineHeight=paint.getTextSize()*1.18f;
  float y=height-Math.max(24f,height*0.055f)-(lines.length-1)*lineHeight;
  for(String line:lines){String trimmed=line.trim();if(!trimmed.isEmpty()){String shown=trimmed;while(paint.measureText(shown)>width*0.88f&&shown.length()>3)shown=shown.substring(0,shown.length()-2)+"…";canvas.drawText(shown,width/2f,y,paint);}y+=lineHeight;}
 }
 Bitmap applyPhotoFilter(Bitmap source,String filter){
  if(source==null||filter==null||"none".equals(filter))return source;
  ColorMatrix matrix=new ColorMatrix();
  switch(filter){
   case "mono": matrix.setSaturation(0f); break;
   case "sepia": matrix.set(new float[]{0.393f,0.769f,0.189f,0,0,0.349f,0.686f,0.168f,0,0,0.272f,0.534f,0.131f,0,0,0,0,0,1,0}); break;
   case "warm": matrix.set(new float[]{1.08f,0,0,0,8,0,1.01f,0,0,2,0,0,0.90f,0,0,0,0,0,1,0}); break;
   case "cool": matrix.set(new float[]{0.92f,0,0,0,0,0,1.01f,0,0,0,0,0,1.10f,0,8,0,0,0,1,0}); break;
   case "vivid": matrix.setSaturation(1.28f); break;
   default:return source;
  }
  Bitmap result=Bitmap.createBitmap(source.getWidth(),source.getHeight(),Bitmap.Config.ARGB_8888);
  Canvas c=new Canvas(result);Paint p=new Paint(Paint.FILTER_BITMAP_FLAG);p.setColorFilter(new android.graphics.ColorMatrixColorFilter(matrix));c.drawBitmap(source,0,0,p);return result;
 }
 void combine(Uri source){try{
   // Decode a bounded bitmap to avoid OOM on 50MP cameras.
   BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;
   try(InputStream is=getContentResolver().openInputStream(source)){BitmapFactory.decodeStream(is,null,o);}
   int sample=1;while(o.outWidth/sample>2400||o.outHeight/sample>2400)sample*=2;
   o.inJustDecodeBounds=false;o.inSampleSize=sample;
   Bitmap photo;try(InputStream is=getContentResolver().openInputStream(source)){photo=BitmapFactory.decodeStream(is,null,o);}
   if(photo==null)throw new IOException("Foto kosong");
   Bitmap filtered=applyPhotoFilter(photo,prefs.getString("photo_filter","none"));if(filtered!=photo){photo.recycle();photo=filtered;}
   // Result orientation follows the captured JPEG metadata; do not stretch aspect ratio.
   int width=photo.getWidth(),height=photo.getHeight();Bitmap result=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);Canvas canvas=new Canvas(result);
   // Phase 3: transform the customer photo beneath the transparent frame overlay.
   int frameScale=Math.max(50,Math.min(200,prefs.getInt("frame_photo_scale",100)));
   int frameX=Math.max(-50,Math.min(50,prefs.getInt("frame_photo_x",0)));
   int frameY=Math.max(-50,Math.min(50,prefs.getInt("frame_photo_y",0)));
   canvas.save();
   float scale=frameScale/100f;
   float drawW=width*scale,drawH=height*scale;
   float dx=(width-drawW)/2f+(width*frameX/100f);
   float dy=(height-drawH)/2f+(height*frameY/100f);
   RectF photoRect=new RectF(dx,dy,dx+drawW,dy+drawH);
   canvas.clipRect(0,0,width,height);
   canvas.drawBitmap(photo,null,photoRect,new Paint(Paint.FILTER_BITMAP_FLAG|Paint.ANTI_ALIAS_FLAG));
   canvas.restore();
   if(frameUri!=null){
     BitmapFactory.Options frameBounds=new BitmapFactory.Options();frameBounds.inJustDecodeBounds=true;
     try(InputStream f=getContentResolver().openInputStream(frameUri)){BitmapFactory.decodeStream(f,null,frameBounds);}
     if(frameBounds.outWidth<=0||frameBounds.outHeight<=0)throw new IOException("Frame PNG tidak dapat dibaca.");
     int frameSample=1;while(frameBounds.outWidth/frameSample>2400||frameBounds.outHeight/frameSample>2400)frameSample*=2;
     BitmapFactory.Options frameOptions=new BitmapFactory.Options();frameOptions.inSampleSize=frameSample;
     Bitmap frame;try(InputStream f=getContentResolver().openInputStream(frameUri)){frame=BitmapFactory.decodeStream(f,null,frameOptions);}
     if(frame==null)throw new IOException("Frame PNG gagal didekode.");
     try{canvas.drawBitmap(frame,null,new Rect(0,0,width,height),new Paint(Paint.FILTER_BITMAP_FLAG|Paint.ANTI_ALIAS_FLAG));}
     finally{frame.recycle();}
   }
   drawCustomerText(canvas,width,height);
   android.content.ContentValues values=new android.content.ContentValues();values.put(MediaStore.Images.Media.DISPLAY_NAME,"KACA-RESULT-"+System.currentTimeMillis()+".jpg");values.put(MediaStore.Images.Media.MIME_TYPE,"image/jpeg");values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/KACA-ID/Results");
   Uri dest=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);if(dest==null)throw new IOException("Tidak dapat menyimpan hasil");
   try(OutputStream out=getContentResolver().openOutputStream(dest)){if(out==null||!result.compress(Bitmap.CompressFormat.JPEG,prefs.getInt("jpeg_quality",95),out))throw new IOException("JPEG gagal disimpan");}
   lastResultUri=dest;
   lastResult=result;JSONObject item=new JSONObject().put("id",UUID.randomUUID().toString()).put("finished_at",new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss",Locale.ROOT).format(new Date())).put("event_name",prefs.getString("capture_event_name","")).put("mode","PHOTO").put("payment_method","").put("amount_idr",0).put("verified_paid",false).put("photo_count",1).put("thumb_b64",thumbnailBase64(result)).put("original_uri",source.toString()).put("framed_uri",dest.toString());
   if(pendingLiveVideoUri!=null){item.put("live_video_uri",pendingLiveVideoUri.toString()).put("live_video_mime_type","video/mp4");pendingLiveVideoUri=null;}
   queue.add(item);persistQueue();runOnUiThread(()->{preview.setImageBitmap(lastResult);updateStatus();message("Foto dan frame tersimpan di galeri. Sesi dapat disinkronkan nanti.");});
  }catch(Exception e){message("Gagal memproses foto: "+e.getMessage());}
 }
 void onCompositeReady(Uri uri,Bitmap bitmap){}
 void composePhotoSlots(String raw){
  worker.execute(()->{
   try{
    verifiedLicense();
    if(raw==null||raw.length()>12000)throw new IOException("Data komposisi tidak valid.");
    JSONObject request=new JSONObject(raw);JSONArray slots=request.getJSONArray("slots");
    if(slots.length()<2||slots.length()>12)throw new IOException("Komposisi membutuhkan 2 sampai 12 foto.");
    String layout=request.optString("layout","grid2");
    if(!Arrays.asList("grid2","grid3","stripV","stripH").contains(layout))throw new IOException("Layout komposisi tidak dikenal.");
    int cols=layout.equals("grid3")?3:layout.equals("stripV")?1:layout.equals("stripH")?slots.length():2;
    int rows=(int)Math.ceil((double)slots.length()/cols);
    String ratio=request.optString("canvasRatio","3:4");
    int canvasW=1800,canvasH;
    if("3:4".equals(ratio))canvasH=2400;
    else if("4:3".equals(ratio))canvasH=1350;
    else if("1:1".equals(ratio))canvasH=1800;
    else if("9:16".equals(ratio))canvasH=3200;
    else throw new IOException("Rasio kanvas tidak didukung.");
    int gap=Math.max(0,Math.min(60,request.optInt("gap",24)));
    String background=request.optString("backgroundColor","#FFFFFF");
    int backgroundColor;
    if("#FFFFFF".equals(background))backgroundColor=Color.WHITE;
    else if("#000000".equals(background))backgroundColor=Color.BLACK;
    else if("#F2F2F2".equals(background))backgroundColor=Color.rgb(242,242,242);
    else if("#DCEBFF".equals(background))backgroundColor=Color.rgb(220,235,255);
    else throw new IOException("Warna latar tidak diizinkan.");
    int cellW=(canvasW-gap*(cols+1))/cols,cellH=(canvasH-gap*(rows+1))/rows;
    if(cellW<1||cellH<1)throw new IOException("Jarak terlalu besar untuk layout ini.");
    Bitmap collage=Bitmap.createBitmap(canvasW,canvasH,Bitmap.Config.ARGB_8888);Canvas canvas=new Canvas(collage);canvas.drawColor(backgroundColor);
    Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    for(int i=0;i<slots.length();i++){
     JSONObject slot=slots.getJSONObject(i);Uri uri=Uri.parse(slot.getString("uri"));
     if(!"content".equals(uri.getScheme()))throw new IOException("Sumber foto harus berupa media lokal Android.");
     BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;
     try(InputStream in=getContentResolver().openInputStream(uri)){BitmapFactory.decodeStream(in,null,bounds);}
     int sample=1;while(bounds.outWidth/sample>1600||bounds.outHeight/sample>1600)sample*=2;
     BitmapFactory.Options opts=new BitmapFactory.Options();opts.inSampleSize=sample;
     Bitmap photo;try(InputStream in=getContentResolver().openInputStream(uri)){photo=BitmapFactory.decodeStream(in,null,opts);}
     if(photo==null)throw new IOException("Salah satu foto slot tidak dapat dibaca.");
     int col=i%cols,row=i/cols,left=gap+col*(cellW+gap),top=gap+row*(cellH+gap);
     float zoom=Math.max(100,Math.min(180,slot.optInt("zoom",100)))/100f;
     float offsetX=Math.max(-50,Math.min(50,slot.optInt("offsetX",0)))/100f;
     float offsetY=Math.max(-50,Math.min(50,slot.optInt("offsetY",0)))/100f;
     float scale=Math.max((float)cellW/photo.getWidth(),(float)cellH/photo.getHeight())*zoom;
     float sw=photo.getWidth()*scale,sh=photo.getHeight()*scale;
     float cx=left+cellW/2f+offsetX*cellW,cy=top+cellH/2f+offsetY*cellH;
     RectF dst=new RectF(cx-sw/2f,cy-sh/2f,cx+sw/2f,cy+sh/2f);
     int save=canvas.save();canvas.clipRect(left,top,left+cellW,top+cellH);canvas.drawBitmap(photo,null,dst,paint);canvas.restoreToCount(save);photo.recycle();
    }
    android.content.ContentValues values=new android.content.ContentValues();values.put(MediaStore.Images.Media.DISPLAY_NAME,"KACA-COMPOSITE-"+System.currentTimeMillis()+".jpg");values.put(MediaStore.Images.Media.MIME_TYPE,"image/jpeg");values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/KACA-ID/Results");
    Uri dest=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);if(dest==null)throw new IOException("Tidak dapat membuat file komposit.");
    try(OutputStream out=getContentResolver().openOutputStream(dest)){if(out==null||!collage.compress(Bitmap.CompressFormat.JPEG,prefs.getInt("jpeg_quality",95),out))throw new IOException("Komposit gagal disimpan.");}
    Bitmap previous=lastResult;lastResult=collage;lastResultUri=dest;if(previous!=null&&previous!=collage&&!previous.isRecycled())previous.recycle();
    JSONArray originalUris=new JSONArray();
    java.util.HashSet<String> composedFramedUris=new java.util.HashSet<>();
    for(int i=0;i<slots.length();i++){
     JSONObject slot=slots.getJSONObject(i);
     String originalUri=slot.optString("originalUri",slot.optString("uri",""));
     originalUris.put(originalUri);
     composedFramedUris.add(slot.optString("uri",""));
    }
    // A composed session replaces its still-pending per-shot metadata rows.
    java.util.Iterator<JSONObject> pendingShots=queue.iterator();
    while(pendingShots.hasNext()){
     JSONObject pending=pendingShots.next();
     if(composedFramedUris.contains(pending.optString("framed_uri","")))pendingShots.remove();
    }
    persistQueue();
    JSONObject item=new JSONObject().put("id",UUID.randomUUID().toString()).put("finished_at",new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss",Locale.ROOT).format(new Date())).put("event_name",request.optString("eventName","")).put("mode","PHOTO_COMPOSITE").put("payment_method","").put("amount_idr",0).put("verified_paid",false).put("photo_count",slots.length()).put("thumb_b64",thumbnailBase64(collage)).put("original_uris",originalUris.toString()).put("framed_uri",dest.toString());
    if(originalUris.length()>=2)item.put("gif_status","pending");
    queue.add(item);persistQueue();
    if(originalUris.length()>=2)scheduleSessionGif(item.optString("id"),originalUris);
    runOnUiThread(()->{if(preview!=null)preview.setImageBitmap(lastResult);updateStatus();onCompositeReady(dest,lastResult);message("Kolase "+slots.length()+" foto berhasil dibuat dan disimpan ke galeri. GIF sedang diproses di latar belakang.");});
   }catch(Exception e){message("Gagal membuat komposisi: "+e.getMessage());}
  });
 }
 String thumbnailBase64(Bitmap source){
  if(source==null||source.isRecycled())return "";
  Bitmap scaled=null;
  try{
   int max=320;float ratio=Math.min(1f,(float)max/Math.max(source.getWidth(),source.getHeight()));
   scaled=Bitmap.createScaledBitmap(source,Math.max(1,Math.round(source.getWidth()*ratio)),Math.max(1,Math.round(source.getHeight()*ratio)),true);
   ByteArrayOutputStream out=new ByteArrayOutputStream();
   if(!scaled.compress(Bitmap.CompressFormat.JPEG,62,out)||out.size()>100000)return "";
   return Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP);
  }catch(Exception ignored){return "";}
  finally{if(scaled!=null&&scaled!=source&&!scaled.isRecycled())scaled.recycle();}
 }
 void persistQueue(){JSONArray a=new JSONArray();for(JSONObject q:queue)a.put(q);prefs.edit().putString("pending",a.toString()).apply();}
 void persistGalleryQueue(){synchronized(galleryQueue){JSONArray a=new JSONArray();for(JSONObject q:galleryQueue)a.put(q);prefs.edit().putString("gallery_pending",a.toString()).apply();}}
 void updateGifQueueItem(String id,String uri,String status){
  try{
   for(JSONObject item:queue)if(id.equals(item.optString("id"))){item.put("gif_status",status);if(!uri.isEmpty())item.put("gif_uri",uri);}
   synchronized(galleryQueue){for(JSONObject item:galleryQueue)if(id.equals(item.optString("id"))){item.put("gif_status",status);if(!uri.isEmpty())item.put("gif_uri",uri);}}
   persistQueue();persistGalleryQueue();
  }catch(Exception ignored){}
 }
 void scheduleSessionGif(String id,JSONArray originals){
  if(id==null||id.isEmpty())return;
  if(originals==null||originals.length()<2||originals.length()>12){updateGifQueueItem(id,"","failed");return;}
  JSONArray stableSources=originals; // Immutable for the lifetime of this queued media task.
  mediaWorker.execute(()->{
   File folder=new File(getFilesDir(),"gallery-media");
   File target=new File(folder,id+".gif");
   File temp=new File(folder,id+".gif.tmp");
   String generatedUri="";
   String resultStatus="ready";
   String resultMessage="GIF sesi berhasil dibuat dan disimpan. Upload akan mengikuti antrean Cloud.";
   try{
    AndroidGifEncoder.write(getContentResolver(),stableSources,temp);
    if(!temp.isFile()||temp.length()<32)throw new IOException("GIF hasil render kosong.");
    if(target.exists()&&!target.delete())throw new IOException("GIF lama tidak dapat diganti.");
    if(!temp.renameTo(target))throw new IOException("GIF hasil render tidak dapat disimpan.");
    generatedUri=Uri.fromFile(target).toString();
   }catch(Exception e){
    if(temp.exists())temp.delete();
    resultStatus="failed";
    resultMessage="GIF sesi tidak berhasil dibuat; foto asli dan hasil frame tetap aman. "+e.getMessage();
   }
   final String completedUri=generatedUri,completedStatus=resultStatus,completedMessage=resultMessage;
   // Queue mutation and Cloud sync remain serialized on the primary worker.
   worker.execute(()->{
    updateGifQueueItem(id,completedUri,completedStatus);
    runOnUiThread(()->message(completedMessage));
    sync();
   });
  });
 }
 void resumePendingGifs(){
  ArrayList<JSONObject> pending=new ArrayList<>();
  for(JSONObject item:queue)if("pending".equals(item.optString("gif_status","")))pending.add(item);
  synchronized(galleryQueue){for(JSONObject item:galleryQueue)if("pending".equals(item.optString("gif_status","")))pending.add(item);}
  for(JSONObject item:pending){
   try{
    JSONArray sources=new JSONArray(item.optString("original_uris","[]"));
    if(sources.length()<2||sources.length()>12)updateGifQueueItem(item.optString("id"),"","failed");
    else scheduleSessionGif(item.optString("id"),sources);
   }catch(Exception e){updateGifQueueItem(item.optString("id"),"","failed");}
  }
 }
 // Stable operation IDs make retries safe; never discard a local session on an ambiguous/partial acknowledgement.
 void preparePendingOperations()throws Exception{
  for(JSONObject item:queue){
   String id=item.optString("id","");
   if(id.isEmpty())throw new Exception("Sesi lokal tidak memiliki ID stabil; antrean dipertahankan.");
   if(item.optString("operation_id","").isEmpty())item.put("operation_id","android-session:"+id);
   item.put("entity_type","session");
   item.put("entity_id",id);
   if(item.optString("created_at","").isEmpty())item.put("created_at",item.optString("finished_at",new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss",Locale.ROOT).format(new Date())));
   item.put("attempt",Math.max(0,item.optInt("attempt",0))+1);
  }
  persistQueue();
 }
 void sync(){
  try{verifiedLicense();}catch(Exception e){message(e.getMessage());return;}
  if(queue.isEmpty()&&galleryQueue.isEmpty()){message("Tidak ada sesi atau media yang menunggu sinkronisasi.");return;}
  // Metadata and large media uploads use different executors. A slow ZIP/MP4
  // transfer can no longer hold up the next metadata sync or camera work.
  if(!queue.isEmpty())worker.execute(this::syncMetadataQueue);
  if(!galleryQueue.isEmpty())galleryWorker.execute(this::syncGalleryQueue);
 }

 private void syncMetadataQueue(){
  try{
   if(queue.isEmpty())return;
   java.util.HashSet<String> acknowledged=new java.util.HashSet<>();
   preparePendingOperations();
   JSONArray batch=new JSONArray(queue);
   JSONObject payload=new JSONObject().put("version",getPackageManager().getPackageInfo(getPackageName(),0).versionName).put("remote_until",0).put("sessions",batch);
   JSONObject response=request("/api/agent/sync",payload,null,prefs.getString("booth_id",""),prefs.getString("booth_key",""));
   if(!response.optBoolean("ok"))throw new Exception("Cloud tidak mengonfirmasi sync");
   JSONArray ackOps=response.optJSONArray("accepted_operation_ids");
   if(ackOps==null)ackOps=response.optJSONArray("accepted_ids");
   JSONArray ackSessions=response.optJSONArray("accepted_session_ids");
   if(ackOps!=null)for(int i=0;i<ackOps.length();i++)acknowledged.add(ackOps.optString(i));
   if(ackSessions!=null)for(int i=0;i<ackSessions.length();i++)acknowledged.add("android-session:"+ackSessions.optString(i));
   int acceptedCount=response.optInt("accepted_sessions",-1);
   if(ackOps==null&&ackSessions==null&&acceptedCount==queue.size())for(JSONObject item:queue)acknowledged.add(item.optString("operation_id"));
   if(!acknowledged.isEmpty()){
    java.util.Iterator<JSONObject> it=queue.iterator();
    while(it.hasNext()){
     JSONObject item=it.next();
     if(acknowledged.contains(item.optString("operation_id"))){
      synchronized(galleryQueue){galleryQueue.add(new JSONObject(item.toString()));}
      it.remove();
     }
    }
    persistQueue();persistGalleryQueue();
   }
   final int synced=acknowledged.size(),remaining=queue.size();
   runOnUiThread(()->{updateStatus();message("Cloud mengonfirmasi "+synced+" metadata sesi. Sisa antrean metadata: "+remaining+". Media diproses melalui antrean terpisah.");});
   if(!galleryQueue.isEmpty())galleryWorker.execute(this::syncGalleryQueue);
  }catch(Exception e){message("Sinkronisasi metadata gagal; antrean lokal tetap aman: "+e.getMessage());}
 }

 private void syncGalleryQueue(){
  ArrayList<JSONObject> snapshot=new ArrayList<>();
  synchronized(galleryQueue){
   for(JSONObject item:galleryQueue)try{snapshot.add(new JSONObject(item.toString()));}catch(Exception ignored){}
  }
  if(snapshot.isEmpty())return;
  StringBuilder mediaNotice=new StringBuilder();
  for(JSONObject item:snapshot){
   String id=item.optString("id","");
   if(!"VIDEO".equals(item.optString("mode","PHOTO"))&&!item.optBoolean("preview_uploaded",false)){
    try{
     String previewUrl=CloudGalleryUploader.uploadPreview(this,item,prefs);
     if(previewUrl!=null){
      item.put("preview_uploaded",true).put("gallery_reserved",true).put("gallery_reserved_url",previewUrl);
      if(!previewUrl.isEmpty())prefs.edit().putString("gallery_url_"+id,previewUrl).apply();
      synchronized(galleryQueue){
       for(JSONObject queued:galleryQueue)if(id.equals(queued.optString("id",""))){
        queued.put("preview_uploaded",true).put("gallery_reserved",true).put("gallery_reserved_url",previewUrl);
        break;
       }
      }
      persistGalleryQueue();
      mediaNotice.append("Preview sesi ").append(id).append(previewUrl.isEmpty()?" sudah diunggah; tautan menyusul setelah arsip selesai.\n":" sudah tersedia di Cloud.\n");
     }
    }catch(Exception previewError){
     mediaNotice.append("Preview sesi ").append(id).append(" tertunda: ").append(previewError.getMessage()).append("\n");
    }
   }
   if("pending".equals(item.optString("gif_status",""))){
    mediaNotice.append("GIF sesi ").append(id).append(" masih diproses; arsip menunggu GIF selesai.\n");
    continue;
   }
   try{
    String galleryUrl=CloudGalleryUploader.upload(this,item,prefs);
    if(galleryUrl!=null){
     mediaNotice.append(galleryUrl).append("\n");
     synchronized(galleryQueue){
      java.util.Iterator<JSONObject> it=galleryQueue.iterator();
      while(it.hasNext())if(id.equals(it.next().optString("id",""))){it.remove();break;}
     }
     persistGalleryQueue();
    }
   }catch(Exception mediaError){
    mediaNotice.append("Upload media ").append(id).append(" tertunda: ").append(mediaError.getMessage()).append("\n");
   }
  }
  persistGalleryQueue();
  final int remaining=queue.size(),pendingMedia=galleryQueue.size();final String galleryMessage=mediaNotice.toString();
  runOnUiThread(()->{updateStatus();message("Antrean metadata lokal: "+remaining+", media Web: "+pendingMedia+".\n"+(galleryMessage.isEmpty()?"Tidak ada tautan media baru; antrean media tetap tersimpan bila Cloud belum siap.":galleryMessage));});
 }
 void showGalleryLinks(){
  TreeMap<String,String> links=new TreeMap<>(Collections.reverseOrder());
  for(Map.Entry<String,?> entry:prefs.getAll().entrySet()){
   if(entry.getKey().startsWith("gallery_url_")&&entry.getValue() instanceof String){
    String url=(String)entry.getValue();if(url.startsWith("https://"))links.put(entry.getKey().substring("gallery_url_".length()),url);
   }
  }
  if(links.isEmpty()){message("Belum ada tautan Web. Sinkronkan sesi setelah penyimpanan Web diaktifkan pada pengaturan booth.");return;}
  String[] labels=new String[links.size()];String[] urls=new String[links.size()];int i=0;
  for(Map.Entry<String,String> e:links.entrySet()){labels[i]="Sesi "+e.getKey();urls[i]=e.getValue();i++;}
  new AlertDialog.Builder(this).setTitle("Tautan hasil Cloud Gallery")
    .setItems(labels,(dialog,which)->showGalleryQr(urls[which]))
    .setNegativeButton("Tutup",null).show();
 }
 void showGalleryQr(String url){
  try{
   java.util.Map<EncodeHintType,Object> hints=new java.util.EnumMap<>(EncodeHintType.class);
   hints.put(EncodeHintType.MARGIN,1);
   BitMatrix matrix=new MultiFormatWriter().encode(url,BarcodeFormat.QR_CODE,720,720,hints);
   Bitmap qr=Bitmap.createBitmap(matrix.getWidth(),matrix.getHeight(),Bitmap.Config.RGB_565);
   for(int y=0;y<matrix.getHeight();y++)for(int x=0;x<matrix.getWidth();x++)qr.setPixel(x,y,matrix.get(x,y)?Color.BLACK:Color.WHITE);
   LinearLayout content=new LinearLayout(this);content.setPadding(20,12,20,12);content.setOrientation(LinearLayout.VERTICAL);
   ImageView image=new ImageView(this);image.setImageBitmap(qr);image.setAdjustViewBounds(true);content.addView(image,new LinearLayout.LayoutParams(-1,720));
   TextView link=text(url,12);link.setTextColor(Color.WHITE);content.addView(link);
   AlertDialog dialog=new AlertDialog.Builder(this).setTitle("QR hasil sesi")
    .setView(content).setPositiveButton("Bagikan",null).setNeutralButton("Salin Link",null).setNegativeButton("Tutup",null).create();
   dialog.setOnShowListener(v->{
    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(b->{
     try{
      Uri qrUri=saveGalleryQr(qr);
      Intent share=new Intent(Intent.ACTION_SEND);
      share.setType("image/png");
      share.putExtra(Intent.EXTRA_STREAM,qrUri);
      share.putExtra(Intent.EXTRA_TEXT,url);
      share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      share.setClipData(ClipData.newUri(getContentResolver(),"KACA.ID QR hasil",qrUri));
      startActivity(Intent.createChooser(share,"Bagikan QR dan tautan hasil"));
     }catch(Exception shareError){message("QR gagal disiapkan untuk dibagikan: "+shareError.getMessage());}
    });
    dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(b->{
     android.content.ClipboardManager clipboard=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
     clipboard.setPrimaryClip(ClipData.newPlainText("KACA.ID Gallery URL",url));
     Toast.makeText(this,"Tautan berhasil disalin.",Toast.LENGTH_SHORT).show();
    });
   });
   dialog.show();
  }catch(Exception e){message("QR tidak dapat dibuat: "+e.getMessage());}
 }
 private Uri saveGalleryQr(Bitmap qr)throws Exception{
  ContentValues values=new ContentValues();
  values.put(MediaStore.Images.Media.DISPLAY_NAME,"KACA-QR-"+System.currentTimeMillis()+".png");
  values.put(MediaStore.Images.Media.MIME_TYPE,"image/png");
  values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/KACA-ID/QR");
  values.put(MediaStore.Images.Media.IS_PENDING,1);
  Uri saved=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,values);
  if(saved==null)throw new IOException("Penyimpanan QR tidak tersedia.");
  boolean complete=false;
  try{
   try(OutputStream out=getContentResolver().openOutputStream(saved,"w")){
    if(out==null||!qr.compress(Bitmap.CompressFormat.PNG,100,out))throw new IOException("File QR PNG gagal ditulis.");
   }
   ContentValues ready=new ContentValues();ready.put(MediaStore.Images.Media.IS_PENDING,0);
   getContentResolver().update(saved,ready,null,null);
   complete=true;
   return saved;
  }finally{if(!complete)try{getContentResolver().delete(saved,null,null);}catch(Exception ignored){}}
 }
 @Override public void onDestroy(){worker.shutdown();super.onDestroy();}
}
