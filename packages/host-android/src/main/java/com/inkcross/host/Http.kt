package com.inkcross.host

import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.util.Locale

/** One GET request, with a limit on its size and on the time it takes in all. */
object Http {
  class Answer(val status: Int, val finalUrl: String, val headers: Map<String, String>, val body: ByteArray)

  /** What JavaScript gets to see of the answer's headers. */
  private val WANTED = listOf("content-type", "etag", "last-modified", "retry-after")

  /** A site that sends a byte now and then would never run into the time limit for one read. */
  private const val LIMITS_IN_ALL = 3

  fun get(url: URL, headers: Map<String, String>, timeoutMs: Int, maxBytes: Long): Answer {
    val until = System.nanoTime() + LIMITS_IN_ALL * timeoutMs * 1_000_000L
    val connection = url.openConnection() as HttpURLConnection
    try {
      connection.connectTimeout = timeoutMs
      connection.readTimeout = timeoutMs
      headers.forEach { (name, value) -> connection.setRequestProperty(name, value) }
      val status = connection.responseCode
      val body = ByteArrayOutputStream()
      (if (status >= 400) connection.errorStream else connection.inputStream)?.use {
        val buffer = ByteArray(16384)
        while (true) {
          val n = it.read(buffer)
          if (n < 0) break
          require(body.size() + n <= maxBytes) { "larger than the limit of $maxBytes bytes" }
          if (System.nanoTime() > until) throw SocketTimeoutException("too slow")
          body.write(buffer, 0, n)
        }
      }
      val seen =
          connection.headerFields.entries
              .mapNotNull { (name, values) -> name?.lowercase(Locale.ROOT)?.to(values.last()) }
              .filter { it.first in WANTED }
              .toMap()
      return Answer(status, connection.url.toString(), seen, body.toByteArray())
    } finally {
      connection.disconnect()
    }
  }
}
