package id.kaca.tablet;

import android.content.ContentResolver;
import android.content.SharedPreferences;
import android.net.Uri;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.zip.*;
import org.json.*;

/** Uses the existing, booth-authenticated KACA Cloud Web Gallery API. */
final class CloudGalleryUploader {
 private static final String CLOUD="https://kacastudio.id";
 private CloudGalleryUploader(){}
 static String uploadPreview(MainActivity activity,JSONObject item,SharedPreferences prefs)throws Exception{
  JSONObject pref=call(prefs,"GET","/api/agent/gallery/preferences",null,null);
  String storage=pref.optString("mode","drive");
  if(!"web".equals(storage)&&!"both".equals(storage))return null;
  String sid=item.optString("id","");
  if(!sid.matches("[A-Za-z0-9_-]{6,100}"))throw new IOException("ID sesi tidak valid untuk Cloud Gallery.");
  String event=item.optString("event_name","");
  String base="/api/agent/gallery/"+URLEncoder.encode(sid,"UTF-8");
  String query="?mode=PHOTO&event_name="+URLEncoder.encode(event,"UTF-8");
  JSONObject reserved=call(prefs,"POST",base+"/reserve"+query,new byte[0],"application/json");
  Uri framed=Uri.parse(item.optString("framed_uri",""));
  if(framed.toString().isEmpty())throw new IOException("Hasil frame lokal tidak ditemukan.");
  File preview=File.createTempFile("kaca-preview-",".jpg",activity.getCacheDir());
  try{
   if(!item.optBoolean("preview_uploaded",false)){
    try(InputStream in=activity.getContentResolver().openInputStream(framed);OutputStream out=new FileOutputStream(preview)){
     if(in==null)throw new IOException("Hasil frame tidak dapat dibaca.");copy(in,out);
    }
    if(preview.length()<32||preview.length()>20L*1024*1024)throw new IOException("Preview harus JPEG maksimal 20 MB.");
    callFile(prefs,"POST",base+"/upload"+query+"&kind=preview",preview,"image/jpeg");
   }
   return reserved.optString("url","");
  }finally{preview.delete();}
 }

 static String upload(MainActivity activity,JSONObject item,SharedPreferences prefs)throws Exception{
  JSONObject pref=call(prefs,"GET","/api/agent/gallery/preferences",null,null);
  String storage=pref.optString("mode","drive");
  if(!"web".equals(storage)&&!"both".equals(storage))return null;
  String sid=item.optString("id","");
  if(!sid.matches("[A-Za-z0-9_-]{6,100}"))throw new IOException("ID sesi tidak valid untuk Cloud Gallery.");
  String event=item.optString("event_name","");
  String mode=item.optString("mode","PHOTO").startsWith("VIDEO")?"VIDEO":"PHOTO";
  String base="/api/agent/gallery/"+URLEncoder.encode(sid,"UTF-8");
  String query="?mode="+mode+"&event_name="+URLEncoder.encode(event,"UTF-8");
  JSONObject reserved;
  if(item.optBoolean("gallery_reserved",false)){
   reserved=new JSONObject().put("url",item.optString("gallery_reserved_url",""));
  }else{
   reserved=call(prefs,"POST",base+"/reserve"+query,new byte[0],"application/json");
  }
  if("VIDEO".equals(mode)){
   String videoValue=item.optString("video_uri","");
   if(videoValue.isEmpty())throw new IOException("File video sesi tidak ditemukan.");
   Uri videoUri=Uri.parse(videoValue);
   File video=File.createTempFile("kaca-video-",".mp4",activity.getCacheDir());
   try{
    long bytes=0;
    try(InputStream in=activity.getContentResolver().openInputStream(videoUri);OutputStream out=new FileOutputStream(video)){
     if(in==null)throw new IOException("Video tidak dapat dibaca dari penyimpanan tablet.");
     byte[] buffer=new byte[65536];int n;
     while((n=in.read(buffer))!=-1){
      bytes+=n;
      if(bytes>150L*1024*1024)throw new IOException("Video melebihi batas Cloud 150 MB.");
      out.write(buffer,0,n);
     }
    }
    if(video.length()<32)throw new IOException("File video kosong atau tidak valid.");
    JSONObject uploaded=callFile(prefs,"POST",base+"/upload"+query+"&kind=video",video,"video/mp4");
    String url=uploaded.optString("url","");
    if(url.isEmpty())url=reserved.optString("url","");
    if(url.isEmpty())throw new IOException("Cloud tidak mengembalikan tautan video.");
    prefs.edit().putString("gallery_url_"+sid,url).apply();
    return url;
   }finally{video.delete();}
  }
  Uri framed=Uri.parse(item.optString("framed_uri",""));
  if(framed.toString().isEmpty())throw new IOException("Hasil frame lokal tidak ditemukan.");
  File preview=File.createTempFile("kaca-preview-",".jpg",activity.getCacheDir());
  File archive=File.createTempFile("kaca-archive-",".zip",activity.getCacheDir());
  try{
   if(!item.optBoolean("preview_uploaded",false)){
    try(InputStream in=activity.getContentResolver().openInputStream(framed);OutputStream out=new FileOutputStream(preview)){
     if(in==null)throw new IOException("Hasil frame tidak dapat dibaca.");copy(in,out);
    }
    if(preview.length()<32||preview.length()>20L*1024*1024)throw new IOException("Preview harus JPEG maksimal 20 MB.");
    callFile(prefs,"POST",base+"/upload"+query+"&kind=preview",preview,"image/jpeg");
   }
   try(ZipOutputStream zip=new ZipOutputStream(new FileOutputStream(archive))){
    zip.setLevel(Deflater.NO_COMPRESSION);
    String originals=item.optString("original_uris","");
    if(!originals.isEmpty()){
     JSONArray list=new JSONArray(originals);
     for(int i=0;i<list.length();i++)addUri(activity.getContentResolver(),zip,Uri.parse(list.getString(i)),String.format(Locale.ROOT,"Photos/Foto_%02d_Original.jpg",i+1));
    }else if(!item.optString("original_uri","").isEmpty()){
     addUri(activity.getContentResolver(),zip,Uri.parse(item.getString("original_uri")),"Photos/Foto_01_Original.jpg");
    }
    addUri(activity.getContentResolver(),zip,framed,"Final_Results/Hasil_Frame.jpg");
    // Optional deliverables use the exact paths recognized by Cloud Gallery.
    // They are included only when the session producer has completed and persisted them.
    String gifUri=item.optString("gif_uri","");
    if(!gifUri.isEmpty())addOptionalAsset(activity.getContentResolver(),zip,Uri.parse(gifUri),
      "Final_Results/GIF_Originals.gif", "image/gif");
    String liveUri=item.optString("live_video_uri","");
    if(!liveUri.isEmpty()){
     Uri live=Uri.parse(liveUri);
     String path=live.getLastPathSegment()==null?"":live.getLastPathSegment().toLowerCase(Locale.ROOT);
     String liveMime=item.optString("live_video_mime_type","");
     // MediaStore content:// URIs end in a numeric row ID, not a filename.
     // Prefer the producer's explicit MIME and keep extension fallback for legacy files.
     if("video/webm".equals(liveMime)||path.endsWith(".webm"))addOptionalAsset(activity.getContentResolver(),zip,live,
       "Live_Photos/Live_Photo_Frame.webm","video/webm");
     else if("video/mp4".equals(liveMime)||path.endsWith(".mp4"))addOptionalAsset(activity.getContentResolver(),zip,live,
       "Live_Photos/Live_Photo_Frame.mp4","video/mp4");
     else throw new IOException("Live Photo harus berupa MP4 atau WebM.");
    }
    JSONObject info=new JSONObject().put("session_id",sid).put("event_name",event).put("created_at",item.optString("finished_at","")).put("mode",mode);
    zip.putNextEntry(new ZipEntry("Session_Info.json"));zip.write(info.toString(2).getBytes(StandardCharsets.UTF_8));zip.closeEntry();
   }
   if(archive.length()<32||archive.length()>200L*1024*1024)throw new IOException("Arsip ZIP melebihi batas 200 MB.");
   JSONObject uploaded=callFile(prefs,"POST",base+"/upload"+query+"&kind=archive",archive,"application/zip");
   String url=uploaded.optString("url","");
   if(url.isEmpty())url=reserved.optString("url","");
   if(url.isEmpty())throw new IOException("Cloud tidak mengembalikan tautan sesi.");
   prefs.edit().putString("gallery_url_"+sid,url).apply();
   return url;
  }finally{preview.delete();archive.delete();}
 }
 private static void addUri(ContentResolver resolver,ZipOutputStream zip,Uri uri,String name)throws Exception{
  zip.putNextEntry(new ZipEntry(name));
  try(InputStream in=resolver.openInputStream(uri)){if(in==null)throw new IOException("Media tidak dapat dibaca: "+name);copy(in,zip);}
  zip.closeEntry();
 }
 private static void addOptionalAsset(ContentResolver resolver,ZipOutputStream zip,Uri uri,String name,String mime)throws Exception{
  // GIF is generated in the app-private files directory (file://); camera media
  // may be supplied by MediaStore (content://). Never open remote or unknown schemes.
  String scheme=uri.getScheme();
  if(!"content".equals(scheme)&&!"file".equals(scheme))
   throw new IOException("Media tambahan harus berupa file lokal: "+name);
  boolean validGif="image/gif".equals(mime)&&name.endsWith(".gif");
  boolean validVideo=("video/mp4".equals(mime)&&name.endsWith(".mp4"))||
                     ("video/webm".equals(mime)&&name.endsWith(".webm"));
  if(!validGif&&!validVideo)throw new IOException("Tipe media tambahan tidak cocok: "+name);
  zip.putNextEntry(new ZipEntry(name));
  long total=0;
  try(InputStream in=resolver.openInputStream(uri)){
   if(in==null)throw new IOException("Media tambahan tidak dapat dibaca: "+name);
   byte[] buffer=new byte[65536];int n;
   while((n=in.read(buffer))!=-1){
    total+=n;
    if(total>150L*1024*1024)throw new IOException("Media tambahan melebihi batas 150 MB: "+name);
    zip.write(buffer,0,n);
   }
  }
  zip.closeEntry();
  if(total<32)throw new IOException("Media tambahan kosong atau tidak valid: "+name);
 }
 private static void copy(InputStream in,OutputStream out)throws IOException{byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1)out.write(b,0,n);}
 private static byte[] read(File file)throws Exception{
  if(file.length()>200L*1024*1024)throw new IOException("File melebihi batas upload Cloud.");
  ByteArrayOutputStream out=new ByteArrayOutputStream((int)file.length());try(InputStream in=new FileInputStream(file)){copy(in,out);}return out.toByteArray();
 }
 private static JSONObject callFile(SharedPreferences prefs,String method,String route,File file,String mime)throws Exception{
  URL url=new URL(CLOUD+route);if(!"https".equals(url.getProtocol()))throw new IOException("Cloud wajib HTTPS.");
  HttpURLConnection c=(HttpURLConnection)url.openConnection();c.setConnectTimeout(20000);c.setReadTimeout(90000);c.setRequestMethod(method);c.setDoOutput(true);
  c.setRequestProperty("X-Booth-Id",prefs.getString("booth_id",""));c.setRequestProperty("X-Booth-Key",prefs.getString("booth_key",""));
  c.setRequestProperty("Content-Type",mime);c.setFixedLengthStreamingMode(file.length());
  try(InputStream in=new FileInputStream(file);OutputStream out=c.getOutputStream()){copy(in,out);}
  int status=c.getResponseCode();InputStream stream=status>=200&&status<300?c.getInputStream():c.getErrorStream();
  ByteArrayOutputStream bytes=new ByteArrayOutputStream();if(stream!=null)try(InputStream in=stream){copy(in,bytes);}
  c.disconnect();JSONObject result=new JSONObject(bytes.toString("UTF-8"));
  if(status<200||status>=300)throw new IOException(result.optString("detail","Cloud Gallery HTTP "+status));return result;
 }
 private static JSONObject call(SharedPreferences prefs,String method,String route,byte[] body,String mime)throws Exception{
  URL url=new URL(CLOUD+route);if(!"https".equals(url.getProtocol()))throw new IOException("Cloud wajib HTTPS.");
  HttpURLConnection c=(HttpURLConnection)url.openConnection();c.setConnectTimeout(20000);c.setReadTimeout(90000);c.setRequestMethod(method);
  c.setRequestProperty("X-Booth-Id",prefs.getString("booth_id",""));c.setRequestProperty("X-Booth-Key",prefs.getString("booth_key",""));
  if(body!=null){c.setDoOutput(true);c.setRequestProperty("Content-Type",mime);c.setFixedLengthStreamingMode(body.length);try(OutputStream out=c.getOutputStream()){out.write(body);}}
  int status=c.getResponseCode();InputStream stream=status>=200&&status<300?c.getInputStream():c.getErrorStream();
  ByteArrayOutputStream bytes=new ByteArrayOutputStream();if(stream!=null)try(InputStream in=stream){copy(in,bytes);}
  c.disconnect();JSONObject result=new JSONObject(bytes.toString("UTF-8"));
  if(status<200||status>=300)throw new IOException(result.optString("detail","Cloud Gallery HTTP "+status));return result;
 }
}
