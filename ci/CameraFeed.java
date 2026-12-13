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
    // With the Pixel 6 AVD the 1280x720 camera samples a rotated 540x960
    // strip at the edge of the 1280x960 source. Center the same QR at each
    // possible edge for either sensor orientation. Only one appears in frame.
    var qr = new QRCodeWriter().encode(code, BarcodeFormat.QR_CODE, 456, 456);
    BufferedImage img = new BufferedImage(1280,960,BufferedImage.TYPE_INT_RGB);
    for (int y=0; y<960; y++) for (int x=0; x<1280; x++) {
      int dx = x - (x<640 ? 42 : 782), dy = y - 252;
      boolean dark = dx>=0 && dx<456 && dy>=0 && dy<456 && qr.get(dx,dy);
      img.setRGB(x,y,dark ? 0x000000 : 0xffffff);
    }
    if (!ImageIO.write(img,"png",new File(args[0]))) throw new IllegalStateException("No PNG codec");
  }
}
