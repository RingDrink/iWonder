import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.nio.file.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.Collections;

public class SignApk {
  public static void main(String[] args) throws Exception {
    KeyStore store=KeyStore.getInstance("PKCS12");
    char[] pass=Files.readString(Path.of("test-key.local")).strip().toCharArray();
    try(var in=Files.newInputStream(Path.of("iwonder.p12"))){store.load(in,pass);}
    var signer=new ApkSigner.SignerConfig.Builder("iwonder",(PrivateKey)store.getKey("iwonder",pass),
        Collections.singletonList((X509Certificate)store.getCertificate("iwonder"))).build();
    File dest=new File(args[0]);
    new ApkSigner.Builder(Collections.singletonList(signer))
        .setInputApk(new File("unsigned.apk")).setOutputApk(dest)
        .setMinSdkVersion(26).setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true)
        .setV4SigningEnabled(false).build().sign();
    var result=new ApkVerifier.Builder(dest).build().verify();
    if(!result.isVerified()||!result.isVerifiedUsingV2Scheme()||!result.isVerifiedUsingV3Scheme())
        throw new SecurityException(result.getAllErrors().toString());
    System.out.println("APK v2 and v3 signatures verified");
  }
}
