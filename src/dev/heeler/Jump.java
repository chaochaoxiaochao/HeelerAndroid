package dev.heeler;

import com.jcraft.jsch.*;
import java.io.*;

final class Jump implements Proxy {

  private final Session upstream;
  private volatile ChannelDirectTCPIP channel;
  private InputStream input;
  private OutputStream output;

  Jump(Session upstream) {
    this.upstream = upstream;
  }

  public void connect(SocketFactory factory, String host, int port, int timeout) throws Exception {
    channel = (ChannelDirectTCPIP) upstream.openChannel("direct-tcpip");
    channel.setHost(host);
    channel.setPort(port);
    input = channel.getInputStream();
    output = channel.getOutputStream();
    try {
      channel.connect(timeout);
    } catch (Exception e) {
      close();
      throw e;
    }
  }

  public InputStream getInputStream() {
    return input;
  }

  public OutputStream getOutputStream() {
    return output;
  }

  public java.net.Socket getSocket() {
    return null;
  }

  public void close() {
    if (channel != null) channel.disconnect();
  }
}
