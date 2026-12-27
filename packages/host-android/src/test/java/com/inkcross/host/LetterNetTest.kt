package com.inkcross.host

import java.io.File
import java.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The same letters as packages/core/test/reader.test.ts, so the two versions cannot drift apart. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], manifest = Config.NONE)
class LetterNetTest {
  private val core = File("../../../../packages/core").canonicalFile
  private val net =
      LetterNet(
          Base64.getDecoder()
              .decode(
                  Regex("'([A-Za-z0-9+/=]+)'")
                      .findAll(File(core, "src/ink/letterNet.data.ts").readText())
                      .joinToString("") { it.groupValues[1] }))

  private fun JSONArray.floats() = FloatArray(length()) { getDouble(it).toFloat() }

  @Test
  fun givesTheScoresItGaveWhereItWasTrained() {
    val letters = JSONObject(File(core, "test/letters.json").readText()).getJSONArray("letters")
    assertEquals(52, letters.length())
    for (i in 0 until letters.length()) {
      val letter = letters.getJSONObject(i)
      val strokes = letter.getJSONArray("strokes")
      val answer = net.read(List(strokes.length()) { strokes.getJSONArray(it).floats() })!!
      val wanted = letter.getJSONArray("scores").floats()
      assertEquals(net.scores, wanted.size)
      assertEquals(net.scores + net.features, answer.size)
      assertArrayEquals(letter.getString("letter"), wanted, answer.copyOf(net.scores), 0.35f)
    }
  }

  @Test
  fun aDotHasNoShape() {
    assertNull(net.read(emptyList()))
    assertNull(net.read(listOf(floatArrayOf(4f, 4f))))
    assertNull(net.read(listOf(floatArrayOf(4f, 4f, 4f, 4f), floatArrayOf())))
    assertNull(net.read(listOf(floatArrayOf(4f, 4f, Float.NaN, 1f))))
  }

  @Test
  fun refusesAnythingElse() {
    assertThrows(IllegalArgumentException::class.java) { LetterNet(ByteArray(40)) }
  }
}
