package com.inkcross.host

import android.graphics.Bitmap
import android.graphics.Color
import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Runs the real Android drawing code on a computer. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], manifest = Config.NONE)
class DrawListRendererTest {
  private val fontDir = File("../../assets/fonts").canonicalFile
  private val fonts =
      FontSet(
          JSONObject()
              .put("regular", "$fontDir/LiberationSans-Regular.ttf")
              .put("bold", "$fontDir/LiberationSans-Bold.ttf")
              .put("italic", "$fontDir/LiberationSans-Italic.ttf")
              .put("boldItalic", "$fontDir/LiberationSans-BoldItalic.ttf"))

  private fun draw(items: String) = DrawListRenderer.render(JSONObject("""{"width":60,"height":40,"items":[$items]}"""), fonts)

  private fun gray(b: Bitmap, x: Int, y: Int) = Color.red(b.getPixel(x, y))

  @Test
  fun bundledFontsLoad() = assertEquals(emptyList<String>(), fonts.problems)

  @Test
  fun missingFontsFallBackAndSaySo() {
    val none = FontSet(JSONObject().put("regular", "/nowhere.ttf"))
    assertEquals(4, none.problems.size)
    val b = DrawListRenderer.render(
        JSONObject("""{"width":60,"height":40,"items":[{"kind":"text","x":5,"y":30,"size":30,"text":"H","gray":0}]}"""), none)
    assertTrue((0 until 60).any { gray(b, it, 20) < 60 })
  }

  @Test
  fun straightLinesCoverWholePixels() {
    val b = draw("""{"kind":"line","x1":10,"y1":5,"x2":10,"y2":35,"width":2,"gray":0}""")
    assertEquals(listOf(255, 0, 0, 255), (8..11).map { gray(b, it, 20) })
    assertEquals(listOf(255, 0, 0, 255), listOf(4, 5, 34, 35).map { gray(b, 10, it) })
  }

  @Test
  fun fourPixelBorderIsFourPixels() {
    val b = draw("""{"kind":"line","x1":0,"y1":20,"x2":60,"y2":20,"width":4,"gray":0}""")
    assertEquals(listOf(255, 0, 0, 0, 0, 255), (17..22).map { gray(b, 30, it) })
  }

  @Test
  fun rectanglesAndCirclesUseTheirGray() {
    val b = draw("""{"kind":"rect","x":2,"y":3,"w":10,"h":8,"gray":200},{"kind":"circle","cx":40,"cy":20,"r":10,"width":3,"gray":120}""")
    assertEquals(listOf(255, 200, 200, 255), listOf(1, 2, 11, 12).map { gray(b, it, 5) })
    assertEquals(120, gray(b, 50, 20))
    assertEquals(255, gray(b, 40, 20))
  }

  @Test
  fun textSitsOnItsBaseline() {
    val b = draw("""{"kind":"text","x":10,"y":30,"size":28,"text":"H","gray":0}""")
    val inked = (0 until 40).filter { y -> (0 until 60).any { gray(b, it, y) < 128 } }
    assertEquals(29, inked.last())
    assertTrue("cap height was ${inked.size}", inked.size in 18..21)
  }

  @Test
  fun italicAndBoldAreDifferentFaces() {
    val width = { bold: Boolean, italic: Boolean ->
      DrawListRenderer.textPaint(40f, fonts.face(bold, italic)).measureText("Widening")
    }
    assertTrue(width(true, false) > width(false, false))
    assertTrue(fonts.face(false, true) != fonts.face(false, false))
  }

  /** Draws a real page made by the TypeScript side, for comparing with the desktop renderer. */
  @Test
  fun drawsPagesFromTheTypeScriptSide() {
    val folder = File(System.getProperty("inkcross.pages") ?: return)
    val pages = folder.listFiles { f -> f.name.endsWith(".json") }!!.sorted()
    assertTrue(pages.isNotEmpty())
    for (page in pages) {
      val bitmap = DrawListRenderer.render(JSONObject(page.readText()), fonts)
      File(folder, page.name.replace(".json", ".kotlin.png")).outputStream().use {
        assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
      }
    }
  }
}
