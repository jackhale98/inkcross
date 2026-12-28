package com.inkcross.host

import android.app.ActivityManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.widget.Toast
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import org.json.JSONObject

/**
 * What sn-plugin-lib cannot do: read and write files, draw and measure a page, and wait without a
 * JavaScript timer. Shared by apps/supernote and apps/spike. Nothing here can delete a note, a puzzle or
 * anything else outside the plugin's private folder.
 */
class InkCrossNativeModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {

  private val worker = Executors.newSingleThreadExecutor()
  private val network = Executors.newFixedThreadPool(2)
  private val clock = Executors.newSingleThreadScheduledExecutor()

  override fun getName() = "InkCrossNative"

  /**
   * The tablet can keep the old native code in memory after an update. JavaScript compares this number with
   * the one it was written for. Raise it whenever a method is added or changed.
   */
  override fun getConstants(): Map<String, Any> = mapOf("API" to 6)

  override fun invalidate() {
    worker.shutdown()
    network.shutdown()
    clock.shutdownNow()
    super.invalidate()
  }

  private var letterNet: Pair<String, LetterNet>? = null

  /**
   * Runs the letter network on many letters. `net` is the network itself, in base64. Each letter is a list of
   * strokes, and each stroke is x, y, x, y, … The answer for each is its scores and then its features, or
   * null for a dot.
   */
  @ReactMethod
  fun readLetters(net: String, letters: ReadableArray, promise: Promise) =
      work(promise) {
        val reader =
            letterNet?.takeIf { it.first == net }?.second
                ?: LetterNet(Base64.decode(net, Base64.DEFAULT)).also { letterNet = net to it }
        Arguments.createArray().apply {
          for (i in 0 until letters.size()) {
            val strokes = letters.getArray(i)!!
            val ink =
                List(strokes.size()) { s ->
                  val points = strokes.getArray(s)!!
                  FloatArray(points.size()) { points.getDouble(it).toFloat() }
                }
            val answer = reader.read(ink)
            if (answer == null) pushNull()
            else pushArray(Arguments.createArray().apply { for (v in answer) pushDouble(v.toDouble()) })
          }
        }
      }

  private fun work(promise: Promise, on: java.util.concurrent.Executor = worker, block: () -> Any?) {
    try {
      on.execute {
        try {
          promise.resolve(block())
        } catch (e: Throwable) {
          promise.reject(e.javaClass.simpleName, e.message ?: e.toString(), e)
        }
      }
    } catch (e: Throwable) {
      promise.reject(e.javaClass.simpleName, e.message ?: e.toString(), e)
    }
  }

  /** Model and firmware only. Never a serial number or any other identifier. */
  @ReactMethod
  fun deviceInfo(promise: Promise) =
      work(promise) {
        val metrics = context.resources.displayMetrics
        Arguments.createMap().apply {
          putString("manufacturer", Build.MANUFACTURER)
          putString("model", Build.MODEL)
          putString("firmware", Build.DISPLAY)
          putString("incremental", Build.VERSION.INCREMENTAL)
          putInt("androidApi", Build.VERSION.SDK_INT)
          putString("abi", Build.SUPPORTED_ABIS.joinToString(","))
          putInt("screenWidth", metrics.widthPixels)
          putInt("screenHeight", metrics.heightPixels)
          putDouble("density", metrics.density.toDouble())
          putDouble("xdpi", metrics.xdpi.toDouble())
          putDouble("ydpi", metrics.ydpi.toDouble())
          putDouble("maxHeapMb", Runtime.getRuntime().maxMemory() / 1048576.0)
          // Several SDK calls assume there is one, and throw where nothing can catch it if there is not.
          putBoolean("hasActivity", context.currentActivity != null)
        }
      }

  /** Android's own note of why the plugin host last stopped: a crash, too little memory, or a normal exit. */
  @ReactMethod
  fun lastExits(promise: Promise) =
      work(promise) {
        val list = Arguments.createArray()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
          for (exit in manager.getHistoricalProcessExitReasons(null, 0, 5)) {
            list.pushMap(
                Arguments.createMap().apply {
                  putDouble("at", exit.timestamp.toDouble())
                  putInt("reason", exit.reason)
                  putInt("status", exit.status)
                  putString("description", exit.description)
                })
          }
        }
        list
      }

  @ReactMethod
  fun readText(path: String, promise: Promise) =
      work(promise) { File(path).let { if (it.isFile) it.readText(Charsets.UTF_8) else null } }

  @ReactMethod
  fun readBase64(path: String, promise: Promise) =
      work(promise) {
        File(path).let { if (it.isFile) Base64.encodeToString(it.readBytes(), Base64.NO_WRAP) else null }
      }

  @ReactMethod
  fun exists(path: String, promise: Promise) = work(promise) { File(path).exists() }

  /** Puzzle files are read through this one, because it looks at the size first. */
  @ReactMethod
  fun readFile(path: String, maxBytes: Double, promise: Promise) =
      work(promise) { Base64.encodeToString(HostFiles.read(File(path), maxBytes.toLong()), Base64.NO_WRAP) }

  @ReactMethod
  fun listFiles(root: String, depth: Double, endings: ReadableArray, limit: Double, promise: Promise) =
      work(promise) {
        val wanted = (0 until endings.size()).mapNotNull { endings.getString(it) }
        Arguments.createArray().apply {
          for (f in HostFiles.list(File(root), depth.toInt(), wanted, limit.toInt())) {
            pushMap(
                Arguments.createMap().apply {
                  putString("path", f.path)
                  putString("name", f.name)
                  putDouble("size", f.size.toDouble())
                  putDouble("modified", f.modified.toDouble())
                })
          }
        }
      }

  @ReactMethod
  fun listFolders(root: String, limit: Double, promise: Promise) =
      work(promise) { Arguments.fromList(HostFiles.folders(File(root), limit.toInt())) }

  /** SD cards and USB drives that can be used now. */
  @ReactMethod
  fun listCards(promise: Promise) =
      work(promise) {
        Arguments.createArray().apply {
          for (card in Cards.find(context)) {
            pushMap(
                Arguments.createMap().apply {
                  putString("id", card.id)
                  putString("name", card.name)
                })
          }
        }
      }

  @ReactMethod
  fun clearPrints(dir: String, promise: Promise) =
      work(promise) { HostFiles.clearPrints(File(dir), context.filesDir) }

  @ReactMethod
  fun writeText(path: String, text: String, promise: Promise) =
      work(promise) { writeAtomically(File(path), text.toByteArray(Charsets.UTF_8)).toDouble() }

  /** For the journal. No sync to disk: the line only has to outlive the plugin, not a power cut. */
  @ReactMethod
  fun appendText(path: String, text: String, promise: Promise) =
      work(promise) {
        FileOutputStream(File(path), true).use { it.write(text.toByteArray(Charsets.UTF_8)) }
        text.length
      }

  @ReactMethod
  fun writeBase64(path: String, base64: String, promise: Promise) =
      work(promise) { writeAtomically(File(path), Base64.decode(base64, Base64.DEFAULT)).toDouble() }

  /** Through a temporary file and a rename, so a crash never leaves half a file behind. */
  private fun writeAtomically(target: File, bytes: ByteArray): Int {
    target.parentFile?.let { require(it.isDirectory || it.mkdirs()) { "cannot create folder $it" } }
    val temp = File(target.parentFile, "${target.name}.tmp")
    FileOutputStream(temp).use {
      it.write(bytes)
      it.fd.sync()
    }
    require(temp.renameTo(target)) { "cannot replace $target" }
    return bytes.size
  }

  @ReactMethod
  fun sha256Base64(base64: String, promise: Promise) =
      work(promise) { sha256(Base64.decode(base64, Base64.DEFAULT)) }

  private fun sha256(bytes: ByteArray): String =
      MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

  /** Draws a page description to PNG. `fonts` maps regular/bold/italic/boldItalic to file paths. */
  @ReactMethod
  fun renderPng(pageJson: String, fontsJson: String, path: String, promise: Promise) =
      work(promise) {
        val started = System.nanoTime()
        val fonts = FontSet(JSONObject(fontsJson))
        val bitmap = DrawListRenderer.render(JSONObject(pageJson), fonts)
        val drawn = System.nanoTime()
        val out = ByteArrayOutputStream()
        require(bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)) { "PNG encoding failed" }
        bitmap.recycle()
        val size = writeAtomically(File(path), out.toByteArray())
        Arguments.createMap().apply {
          putInt("bytes", size)
          putDouble("drawMs", (drawn - started) / 1e6)
          putDouble("totalMs", (System.nanoTime() - started) / 1e6)
          putString("fontProblems", fonts.problems.joinToString("; "))
        }
      }

  /** Advance widths of many strings at one size, for the layout engine. */
  @ReactMethod
  fun measureText(texts: ReadableArray, size: Double, bold: Boolean, italic: Boolean, fontsJson: String, promise: Promise) =
      work(promise) {
        val paint = DrawListRenderer.textPaint(size.toFloat(), FontSet(JSONObject(fontsJson)).face(bold, italic))
        Arguments.createArray().apply {
          for (i in 0 until texts.size()) pushDouble(paint.measureText(texts.getString(i) ?: "").toDouble())
        }
      }

  /** How closely two images match, pixel by pixel. Shows whether a page background is drawn 1:1. */
  @ReactMethod
  fun compareImages(pathA: String, pathB: String, promise: Promise) =
      work(promise) {
        val a = requireNotNull(BitmapFactory.decodeFile(pathA)) { "cannot decode $pathA" }
        val b = requireNotNull(BitmapFactory.decodeFile(pathB)) { "cannot decode $pathB" }
        val result = Arguments.createMap()
        result.putInt("widthA", a.width)
        result.putInt("heightA", a.height)
        result.putInt("widthB", b.width)
        result.putInt("heightB", b.height)
        val same = a.width == b.width && a.height == b.height
        result.putBoolean("sameSize", same)
        if (same) {
          val rowA = IntArray(a.width)
          val rowB = IntArray(a.width)
          var over8 = 0L
          var over64 = 0L
          var worst = 0
          for (y in 0 until a.height) {
            a.getPixels(rowA, 0, a.width, 0, y, a.width, 1)
            b.getPixels(rowB, 0, a.width, 0, y, a.width, 1)
            for (x in 0 until a.width) {
              val d = abs(grayOnWhite(rowA[x]) - grayOnWhite(rowB[x]))
              if (d > 8) over8++
              if (d > 64) over64++
              if (d > worst) worst = d
            }
          }
          val total = a.width.toDouble() * a.height
          result.putDouble("fractionOver8", over8 / total)
          result.putDouble("fractionOver64", over64 / total)
          result.putInt("worst", worst)
        }
        a.recycle()
        b.recycle()
        result
      }

  private fun grayOnWhite(argb: Int): Int {
    val alpha = Color.alpha(argb)
    val gray = (Color.red(argb) * 299 + Color.green(argb) * 587 + Color.blue(argb) * 114) / 1000
    return (gray * alpha + 255 * (255 - alpha)) / 255
  }

  /**
   * HTTPS GET, kept as bytes throughout. The answer is base64 plus the hash of what arrived. Any status is
   * an answer, also 404. Only no answer at all is an error.
   */
  @ReactMethod
  fun download(url: String, headers: ReadableMap, timeoutMs: Double, maxBytes: Double, promise: Promise) =
      work(promise, network) {
        val answer = fetch(url, headers, timeoutMs, maxBytes)
        Arguments.createMap().apply {
          putInt("status", answer.status)
          putString("finalUrl", answer.finalUrl)
          putMap("headers", Arguments.createMap().apply { answer.headers.forEach { (name, value) -> putString(name, value) } })
          putString("sha256", sha256(answer.body))
          putInt("size", answer.body.size)
          putString("base64", Base64.encodeToString(answer.body, Base64.NO_WRAP))
        }
      }

  private fun fetch(url: String, headers: ReadableMap, timeoutMs: Double, maxBytes: Double): Http.Answer {
    val target = URL(url)
    require(target.protocol == "https") { "only https is allowed" }
    val wanted = headers.entryIterator.asSequence().associate { it.key to it.value.toString() }
    return Http.get(target, wanted, timeoutMs.toInt(), maxBytes.toLong())
  }

  /** HTTPS GET into a file. The file only appears when all of it arrived and has the hash that was promised. */
  @ReactMethod
  fun downloadTo(url: String, headers: ReadableMap, timeoutMs: Double, maxBytes: Double, sha256: String, path: String, promise: Promise) =
      work(promise, network) {
        val answer = fetch(url, headers, timeoutMs, maxBytes)
        check(answer.status == 200) { "the site answered ${answer.status}" }
        check(sha256(answer.body) == sha256) { "this is not the file that was promised" }
        writeAtomically(File(path), answer.body).toDouble()
      }

  /** A wait that does not depend on JavaScript timers, which stall while the plugin view is closed. */
  @ReactMethod
  fun delay(ms: Double, promise: Promise) {
    try {
      clock.schedule({ promise.resolve(true) }, ms.toLong(), TimeUnit.MILLISECONDS)
    } catch (e: Throwable) {
      promise.reject(e.javaClass.simpleName, e.message ?: e.toString(), e)
    }
  }

  /** A short message that works with no plugin view open. */
  @ReactMethod
  fun toast(message: String, promise: Promise) {
    Handler(Looper.getMainLooper()).post {
      try {
        Toast.makeText(context.applicationContext, message, Toast.LENGTH_LONG).show()
        promise.resolve(true)
      } catch (e: Throwable) {
        promise.reject(e.javaClass.simpleName, e.message ?: e.toString(), e)
      }
    }
  }
}
