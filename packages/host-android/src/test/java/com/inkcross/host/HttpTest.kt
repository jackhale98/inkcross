package com.inkcross.host

import java.net.InetAddress
import java.net.ServerSocket
import java.net.SocketTimeoutException
import java.net.URL
import kotlin.concurrent.thread
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** Against a tiny web server on this machine. The module itself only lets https through. */
class HttpTest {
  private val asked = mutableListOf<String>()

  /** Sends these bytes to whoever connects, with a wait before each. */
  private fun serving(pauseMs: Long, vararg parts: String, use: (URL) -> Unit) {
    ServerSocket(0, 5, InetAddress.getLoopbackAddress()).use { server ->
      thread(isDaemon = true) {
        try {
          while (true) server.accept().use { socket ->
            val lines = socket.getInputStream().bufferedReader()
            while (true) asked += lines.readLine()?.ifEmpty { null } ?: break
            for (part in parts) {
              Thread.sleep(pauseMs)
              socket.getOutputStream().apply { write(part.toByteArray()); flush() }
            }
          }
        } catch (_: Exception) {
          // The test is over, or the client hung up.
        }
      }
      use(URL("http://127.0.0.1:${server.localPort}/a.puz"))
    }
  }

  @Test
  fun anAnswerComesWithTheHeadersThatMatter() =
      serving(0, "HTTP/1.1 200 OK\r\nETag: \"a1\"\r\nX-Other: no\r\nLast-Modified: Thu, 24 Dec 2026 13:00:44 GMT\r\nContent-Length: 5\r\n\r\nhello") {
        val a = Http.get(it, mapOf("User-Agent" to "InkCross/0.1 (personal crossword app)", "If-None-Match" to "x"), 2000, 5)
        assertEquals(200, a.status)
        assertEquals("hello", String(a.body))
        assertEquals(mapOf("etag" to "\"a1\"", "last-modified" to "Thu, 24 Dec 2026 13:00:44 GMT"), a.headers)
        assertEquals(it.toString(), a.finalUrl)
        assertTrue(asked.contains("User-Agent: InkCross/0.1 (personal crossword app)"))
        assertTrue(asked.contains("If-None-Match: x"))
      }

  @Test
  fun refusalsAreAnswersToo() {
    serving(0, "HTTP/1.1 429 Slow down\r\nRetry-After: 120\r\nContent-Length: 2\r\n\r\nno") {
      val a = Http.get(it, emptyMap(), 2000, 100)
      assertEquals(429, a.status)
      assertEquals("120", a.headers["retry-after"])
    }
    serving(0, "HTTP/1.1 304 Not Modified\r\n\r\n") {
      val a = Http.get(it, emptyMap(), 2000, 100)
      assertEquals(304, a.status)
      assertEquals(0, a.body.size)
      assertNull(a.headers["etag"])
    }
    serving(0, "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n") { assertEquals(404, Http.get(it, emptyMap(), 2000, 100).status) }
  }

  @Test
  fun tooMuchIsNotTaken() =
      serving(0, "HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n", "x".repeat(200)) {
        assertThrows(IllegalArgumentException::class.java) { Http.get(it, emptyMap(), 2000, 100) }
      }

  @Test
  fun aSiteThatDripsRunsOutOfTime() =
      serving(60, "HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n", *Array(60) { "x" }) {
        assertThrows(SocketTimeoutException::class.java) { Http.get(it, emptyMap(), 200, 1000) }
      }
}
