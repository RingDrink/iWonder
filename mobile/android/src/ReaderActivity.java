package app.iwonder.reader;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.content.Intent;
import android.graphics.Color;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.speech.tts.TextToSpeech;
import java.util.Locale;
import android.widget.FrameLayout;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/** A fixed local origin. No navigation to untrusted pages inside the reader. */
public final class ReaderActivity extends Activity {
    static final String HOME="https://appassets.androidplatform.net/";
    final ExecutorService tasks=Executors.newFixedThreadPool(3);
    FrameLayout root;
    int navigationHeight;
    boolean night;
    WebView web;
    TextToSpeech voice;
    boolean speechReady;
    final android.os.Handler speechHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    String pendingSpeech;
    boolean ready;
    String shared,saveId,saveText;
    ValueCallback<Uri[]> picker;

    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        root=new FrameLayout(this);
        setContentView(root);
        web=new WebView(this);
        root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        android.content.SharedPreferences prefs=getSharedPreferences("appearance",MODE_PRIVATE);
        applyAppearance(prefs.getBoolean("automatic",true)?systemDark():prefs.getBoolean("night",false));
        if (Build.VERSION.SDK_INT>=30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,win)->{
                android.graphics.Insets inset=win.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime()|WindowInsets.Type.displayCutout());
                int bottom=win.getInsets(WindowInsets.Type.navigationBars()).bottom;
                if(bottom!=navigationHeight){
                    navigationHeight=bottom;
                    drawBarBackground();
                }
                v.setPadding(inset.left,inset.top,inset.right,inset.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                return !request.getUrl().toString().equals(HOME+"index.html");
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                String url=request.getUrl().toString();
                if(!url.startsWith(HOME))return null;
                String name=url.substring(HOME.length());
                if(name.matches("(assets/)?[A-Za-z0-9_.-]+")&&!name.contains("..")){
                    String mime=name.endsWith(".js")?"application/javascript":name.endsWith(".css")?"text/css":name.endsWith(".webp")?"image/webp":name.endsWith(".png")?"image/png":name.endsWith(".webmanifest")?"application/manifest+json":"text/html";
                    try{return new WebResourceResponse(mime,"UTF-8",getAssets().open(name));}catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Missing",null,new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> result,FileChooserParams p){
                if(picker!=null)picker.onReceiveValue(null);
                picker=result;
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try{startActivityForResult(i,10);}catch(Exception e){picker.onReceiveValue(null);picker=null;}
                return true;
            }
        });
        web.addJavascriptInterface(new Device(),"IWAndroid");
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::handleBack);
        web.loadUrl(HOME+"index.html");
        if(state==null)receive(getIntent());
    }
    private boolean systemDark(){
        return (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)==android.content.res.Configuration.UI_MODE_NIGHT_YES;
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration next){
        super.onConfigurationChanged(next);
        if(web!=null){
            drawBarBackground();
            web.evaluateJavascript("window.dispatchEvent(new Event('iwonder-system-theme'))",null);
        }
    }
    private void drawBarBackground(){
        int color=night?Color.rgb(30,30,30):Color.WHITE;
        // Some Android 15 three-button taskbars keep the system icon tint
        // even when the app has selected a different theme. Give both
        // light and dark icons contrast only in that strip.
        if(Build.VERSION.SDK_INT==35 && night!=systemDark()
                && navigationHeight>=40*getResources().getDisplayMetrics().density){
            android.graphics.drawable.LayerDrawable layers=new android.graphics.drawable.LayerDrawable(
                new android.graphics.drawable.Drawable[]{
                    new android.graphics.drawable.ColorDrawable(color),
                    new android.graphics.drawable.ColorDrawable(Color.rgb(148,148,148))
                });
            layers.setLayerHeight(1,navigationHeight);
            layers.setLayerGravity(1,android.view.Gravity.BOTTOM|android.view.Gravity.FILL_HORIZONTAL);
            root.setBackground(layers);
        }else root.setBackgroundColor(color);
    }
    private void applyAppearance(boolean dark){
        night=dark;
        drawBarBackground();
        int color=dark?Color.rgb(30,30,30):Color.WHITE;
        web.setBackgroundColor(color);
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(Build.VERSION.SDK_INT>=30?Color.TRANSPARENT:color);
        if(Build.VERSION.SDK_INT>=29){
            getWindow().setNavigationBarContrastEnforced(false);
            getWindow().setStatusBarContrastEnforced(false);
        }
        if(Build.VERSION.SDK_INT>=30){
            android.view.WindowInsetsController controller=getWindow().getInsetsController();
            if(controller!=null){
                int mask=android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(dark?0:mask,mask);
                return;
            }
        }
        getWindow().getDecorView().setSystemUiVisibility(dark?0:View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }
    @Override public void onNewIntent(Intent i){super.onNewIntent(i);receive(i);}
    private void receive(Intent i){
        if(i!=null&&Intent.ACTION_SEND.equals(i.getAction())&&"text/plain".equals(i.getType())){
            CharSequence s=i.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if(s!=null){shared=s.subSequence(0,Math.min(40000,s.length())).toString();flush();}
        }
    }
    private void flush(){
        if(ready&&shared!=null&&web!=null){web.evaluateJavascript("window.iWonderShare("+JSONObject.quote(shared)+")",null);shared=null;}
    }
    void handleBack(){
        if(web==null){finish();return;}
        web.evaluateJavascript("!!(window.iWonderBack && window.iWonderBack())",handled->{if(!"true".equals(handled))finish();});
    }
    @Override public void onBackPressed(){handleBack();}
    @Override public void onDestroy(){
        tasks.shutdownNow();
        pendingSpeech=null;
        speechHandler.removeCallbacksAndMessages(null);
        if(voice!=null){voice.stop();voice.shutdown();voice=null;}
        if(web!=null){web.removeJavascriptInterface("IWAndroid");web.destroy();web=null;}
        super.onDestroy();
    }
    private void reply(String id,int status,String text){
        runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.iWonderReceive("+JSONObject.quote(id)+","+status+","+JSONObject.quote(text)+")",null);});
    }
    private void request(JSONObject data,String id){
        HttpsURLConnection conn=null;
        try{
            URL url=new URL(data.getString("url"));
            if(!"https".equals(url.getProtocol())||url.getUserInfo()!=null||url.getHost().isEmpty())throw new IOException();
            conn=(HttpsURLConnection)url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(90000);
            conn.setUseCaches(false);
            String auth=data.getJSONObject("headers").optString("Authorization");
            if(auth.startsWith("Bearer "))conn.setRequestProperty("Authorization",auth);
            if(data.getString("verb").equals("POST")){
                conn.setRequestMethod("POST");conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type","application/json");
                try(OutputStream out=conn.getOutputStream()){out.write(data.getString("body").getBytes(StandardCharsets.UTF_8));}
            }
            int code=conn.getResponseCode();
            if(code<200||code>=300){reply(id,code,"");return;}
            try(InputStream in=conn.getInputStream();ByteArrayOutputStream buf=new ByteArrayOutputStream()){
                byte[] chunk=new byte[8192];int n;
                while((n=in.read(chunk))!=-1){
                    if(buf.size()+n>4*1024*1024)throw new IOException();
                    buf.write(chunk,0,n);
                }
                reply(id,code,buf.toString("UTF-8"));
            }
        }catch(Exception e){reply(id,0,"网络请求失败，请检查服务地址");}
        finally{if(conn!=null)conn.disconnect();}
    }
    private void readWord(String id,String text){
        if(text.length()>120||text.isEmpty()){reply(id,0,"请选择英文单词或短语");return;}
        if(voice==null){
            if(getPackageManager().queryIntentServices(new Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE),0).isEmpty()){
                reply(id,0,"设备没有语音引擎，请先安装支持英语的语音服务");return;
            }
            pendingSpeech=id;
            // Initialization can fail before the constructor returns. Always queue
            // the callback so the engine field has been assigned when it runs.
            voice=new TextToSpeech(this,status->speechHandler.post(()->{
                if(!id.equals(pendingSpeech)||voice==null)return;
                pendingSpeech=null;
                speechReady=status==TextToSpeech.SUCCESS&&voice.setLanguage(Locale.US)>=0;
                if(!speechReady){
                    voice.shutdown();voice=null;
                    reply(id,0,"请检查语音引擎并安装英语语音包");return;
                }
                voice.setSpeechRate(.88f);
                readWord(id,text);
            }));
            speechHandler.postDelayed(()->{
                if(!id.equals(pendingSpeech))return;
                pendingSpeech=null;
                if(voice!=null){voice.shutdown();voice=null;}
                reply(id,0,"语音引擎启动超时，请检查英语语音包");
            },10000);
            return;
        }
        if(!speechReady){reply(id,0,"语音引擎正在准备，请稍后再试");return;}
        int result=voice.speak(text,TextToSpeech.QUEUE_FLUSH,null,id);
        reply(id,result==TextToSpeech.SUCCESS?200:0,result==TextToSpeech.SUCCESS?"ok":"请检查语音引擎");
    }
    final class Device{
        @JavascriptInterface public boolean systemDark(){return ReaderActivity.this.systemDark();}
        @JavascriptInterface public void ready(){runOnUiThread(()->{ready=true;flush();});}
        @JavascriptInterface public void post(String raw){
            try{
                JSONObject data=new JSONObject(raw);
                String id=data.getString("id"),method=data.getString("method");
                if("fetch".equals(method)){tasks.execute(()->request(data,id));return;}
                runOnUiThread(()->{
                    try{
                        if("appearance".equals(method)){
                            boolean dark=data.getBoolean("dark");
                            getSharedPreferences("appearance",MODE_PRIVATE).edit()
                                .putBoolean("automatic",data.optBoolean("automatic",true))
                                .putBoolean("night",dark).apply();
                            applyAppearance(dark);
                            reply(id,200,"ok");return;
                        }
                        if("speak".equals(method)){readWord(id,data.getString("text"));return;}
                        if("export".equals(method)){
                            if(saveId!=null)throw new IOException();
                            saveId=id;saveText=data.getString("text");
                            Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                            i.setType(data.getString("name").endsWith(".json")?"application/json":"text/markdown");
                            i.putExtra(Intent.EXTRA_TITLE,data.getString("name"));
                            startActivityForResult(i,11);
                        }else if("open".equals(method)){
                            Uri uri=Uri.parse(data.getString("url"));
                            if(!"https".equals(uri.getScheme())&&!"http".equals(uri.getScheme()))throw new IOException();
                            startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));
                            reply(id,200,"ok");
                        }
                    }catch(Exception e){if(id.equals(saveId)){saveId=null;saveText=null;}reply(id,0,"没有可处理此操作的应用");}
                });
            }catch(Exception ignored){}
        }
    }
    @Override protected void onActivityResult(int code,int result,Intent intent){
        super.onActivityResult(code,result,intent);
        Uri uri=result==RESULT_OK&&intent!=null?intent.getData():null;
        if(code==10&&picker!=null){
            picker.onReceiveValue(uri!=null&&"content".equals(uri.getScheme())?new Uri[]{uri}:null);
            picker=null;
        }
        if(code==11&&saveId!=null){
            final String id=saveId,value=saveText;
            saveId=null;saveText=null;
            if(uri==null){reply(id,0,"已取消");return;}
            tasks.execute(()->{
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    out.write(value.getBytes(StandardCharsets.UTF_8));reply(id,200,"ok");
                }catch(Exception e){reply(id,0,"文件导出失败");}
            });
        }
    }
}
