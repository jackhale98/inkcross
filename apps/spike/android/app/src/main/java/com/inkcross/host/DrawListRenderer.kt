package com.inkcross.host

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import java.io.File
import org.json.JSONObject

/** The four faces of the bundled font. A missing file falls back to the system face, and says so. */
class FontSet(paths: JSONObject) {
  private val faces = HashMap<String, Typeface>()
  val problems = ArrayList<String>()

  init {
    for (key in listOf("regular", "bold", "italic", "boldItalic")) {
      val path = paths.optString(key, "")
      val file = File(path)
      val face =
          try {
            if (path.isNotEmpty() && file.isFile) Typeface.createFromFile(file) else null
          } catch (e: Exception) {
            null
          }
      if (face == null || face == Typeface.DEFAULT) problems.add("$key: could not load '$path'")
      if (face != null) faces[key] = face
    }
  }

  fun face(bold: Boolean, italic: Boolean): Typeface {
    val key = if (bold && italic) "boldItalic" else if (bold) "bold" else if (italic) "italic" else "regular"
    val style =
        if (bold && italic) Typeface.BOLD_ITALIC
        else if (bold) Typeface.BOLD
        else if (italic) Typeface.ITALIC
        else Typeface.NORMAL
    return faces[key] ?: Typeface.create(Typeface.SANS_SERIF, style)
  }
}

/** Draws the page description made by packages/core/src/layout/drawList.ts. */
object DrawListRenderer {

  /** Same settings for measuring and drawing, so a line that was measured to fit does fit. */
  fun textPaint(size: Float, face: Typeface): Paint =
      Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG or Paint.LINEAR_TEXT_FLAG).apply {
        textSize = size
        typeface = face
        hinting = Paint.HINTING_OFF
        fontFeatureSettings = "'kern' 0, 'liga' 0"
        color = Color.BLACK
      }

  fun render(page: JSONObject, fonts: FontSet): Bitmap {
    val width = page.getInt("width")
    val height = page.getInt("height")
    require(width in 1..4000 && height in 1..4000) { "unreasonable page size $width x $height" }
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(Color.WHITE)
    // Straight edges stay on whole pixels, so they are drawn without smoothing.
    val shape = Paint()
    val round = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    val items = page.getJSONArray("items")
    for (i in 0 until items.length()) {
      val it = items.getJSONObject(i)
      val gray = it.optInt("gray", 0).coerceIn(0, 255)
      val color = Color.rgb(gray, gray, gray)
      when (val kind = it.getString("kind")) {
        "rect" -> {
          shape.color = color
          val x = it.f("x")
          val y = it.f("y")
          canvas.drawRect(x, y, x + it.f("w"), y + it.f("h"), shape)
        }
        "line" -> drawLine(canvas, it, shape.apply { this.color = color }, round.apply { this.color = color })
        "circle" -> {
          round.color = color
          round.strokeWidth = it.f("width")
          canvas.drawCircle(it.f("cx"), it.f("cy"), it.f("r"), round)
        }
        "text" -> {
          val face = fonts.face(it.optBoolean("bold"), it.optBoolean("italic"))
          val paint = textPaint(it.f("size"), face).apply { this.color = color }
          canvas.drawText(it.getString("text"), it.f("x"), it.f("y"), paint)
        }
        else -> throw IllegalArgumentException("unknown draw item '$kind'")
      }
    }
    return bitmap
  }

  /** A straight line covers exactly `width` whole pixels, centred on its coordinates. */
  private fun drawLine(canvas: Canvas, it: JSONObject, flat: Paint, smooth: Paint) {
    val x1 = it.f("x1")
    val y1 = it.f("y1")
    val x2 = it.f("x2")
    val y2 = it.f("y2")
    val w = it.f("width")
    val before = Math.floor(w / 2.0).toFloat()
    if (x1 == x2) {
      canvas.drawRect(x1 - before, minOf(y1, y2), x1 - before + w, maxOf(y1, y2), flat)
    } else if (y1 == y2) {
      canvas.drawRect(minOf(x1, x2), y1 - before, maxOf(x1, x2), y1 - before + w, flat)
    } else {
      smooth.strokeWidth = w
      canvas.drawLine(x1, y1, x2, y2, smooth)
    }
  }

  private fun JSONObject.f(key: String) = getDouble(key).toFloat()
}
