import com.google.zxing.BarcodeFormat;
import com.google.zxing.qrcode.QRCodeWriter;
import java.awt.image.BufferedImage;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import javax.imageio.ImageIO;

/** Host-side image for the Android emulator rear camera. No private pairing material. */
class CameraFeed {
  public static void main(String[] args) throws Exception {
    if (!args[1].matches("[a-f0-9]{8}")) throw new IllegalArgumentException("Missing test id");
    String json = "{\"addrs\":[\"192.0.2.35\"],\"port\":2218,\"user\":\"avd" + args[1] +
      "\",\"fp\":\"SHA256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\"}";
    String code = "HERDR-PAIR:3:" + Base64.getUrlEncoder().withoutPadding()
        .encodeToString(json.getBytes(StandardCharsets.UTF_8));
    var qr = new QRCodeWriter().encode(code, BarcodeFormat.QR_CODE, 640, 640);
    // The Pixel AVD rotates a portrait source to the 1280x720 sensor frame.
    BufferedImage img = new BufferedImage(720,1280,BufferedImage.TYPE_INT_RGB);
    for (int y=0; y<1280; y++) for (int x=0; x<720; x++) {
      boolean dark = x>=40 && x<680 && y>=320 && y<960 && qr.get(x-40,y-320);
      img.setRGB(x,y,dark ? 0x000000 : 0xffffff);
    }
    if (!ImageIO.write(img,"png",new File(args[0]))) throw new IllegalStateException("No PNG codec");
  }
}
