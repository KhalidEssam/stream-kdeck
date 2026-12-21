package com.khalid.kdeck

import com.facebook.react.modules.websocket.WebSocketModule
import java.io.IOException
import java.net.InetAddress
import java.net.Proxy
import java.net.UnknownHostException
import okhttp3.Dns

// Android network security XML cannot express a private subnet. Give each validated
// address a reserved, non-public name and resolve it only inside this WebSocket client.
internal object KDeckLan {
  private const val suffix = ".lan.kdeck.invalid"

  private fun local(address: InetAddress): Boolean {
    val bytes = address.address
    return !address.isLoopbackAddress && (address.isSiteLocalAddress || address.isLinkLocalAddress ||
      (bytes.size == 16 && (bytes[0].toInt() and 0xfe) == 0xfc))
  }

  private fun alias(host: String): String {
    if (!host.endsWith(".local") && !host.matches(Regex("[0-9.]+")) && ':' !in host)
      throw UnknownHostException("Expected a local desktop")
    val address = Dns.SYSTEM.lookup(host).firstOrNull(::local)
      ?: throw UnknownHostException("Expected a private network address")
    return address.address.joinToString("") { "%02x".format(it) } + suffix
  }

  private val resolver = object : Dns {
    override fun lookup(hostname: String): List<InetAddress> {
      if (!hostname.endsWith(suffix)) return Dns.SYSTEM.lookup(hostname)
      val value = hostname.removeSuffix(suffix)
      if (!value.matches(Regex("[0-9a-f]{8}|[0-9a-f]{32}"))) throw UnknownHostException()
      val address = InetAddress.getByAddress(value.chunked(2).map { it.toInt(16).toByte() }.toByteArray())
      if (!local(address)) throw UnknownHostException()
      return listOf(address)
    }
  }

  fun install() {
    WebSocketModule.setCustomClientBuilder { builder ->
      builder.followRedirects(false).followSslRedirects(false).proxy(Proxy.NO_PROXY).dns(resolver)
      builder.addInterceptor { chain ->
        val request = chain.request()
        val url = request.url
        if (url.isHttps) return@addInterceptor chain.proceed(request)
        if (url.encodedPath != "/" || url.query != null || url.username.isNotEmpty() ||
            url.password.isNotEmpty() || request.header("Authorization") != null)
          throw IOException("Invalid local pairing request")
        val localUrl = url.newBuilder().host(alias(url.host)).build()
        chain.proceed(request.newBuilder().url(localUrl).removeHeader("Cookie").build())
      }
    }
  }
}
