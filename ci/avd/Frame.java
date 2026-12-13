import com.google.zxing.BarcodeFormat;
import com.google.zxing.qrcode.QRCodeWriter;
import java.awt.image.BufferedImage;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.io.File;
import javax.imageio.ImageIO;

class Frame {
  public static void main(String[] args) throws Exception {
    String code = "HERDR-PAIR:3:" + Base64.getUrlEncoder().withoutPadding().encodeToString(
      ("{\"addrs\":[\"192.0.2.27\"],\"port\":2227,\"user\":\"avdimage\"," +
       "\"fp\":\"SHA256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\"}").getBytes(StandardCharsets.UTF_8));
    var image = new BufferedImage(720, 720, BufferedImage.TYPE_INT_RGB);
    var qr = new QRCodeWriter().encode(code, BarcodeFormat.QR_CODE, 280, 280);
    for(int y=0;y<image.getHeight();y++)for(int x=0;x<image.getWidth();x++)
      image.setRGB(x,y,x>=220 && x<500 && y>=220 && y<500 && qr.get(x-220,y-220) ? 0x111111 : 0xffffff);
    ImageIO.write(image, "png", new File(args[0]));
  }
}
