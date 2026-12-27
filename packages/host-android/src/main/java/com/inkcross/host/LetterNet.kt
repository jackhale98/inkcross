package com.inkcross.host

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/**
 * The letter network. The Kotlin twin of packages/core/src/ink/letterNet.ts, which says what it is for. Any
 * change has to be made in both, and in tools/letter-model/ink.py. LetterNetTest compares them.
 */
class LetterNet(bytes: ByteArray) {
  private class Layer(val outputs: Int, val inputs: Int, val weights: FloatArray, val bias: FloatArray)

  private val layers: List<Layer>
  val scores: Int
  val features: Int

  init {
    val data = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    val magic = ByteArray(4).also { data.get(it) }
    require(String(magic, Charsets.US_ASCII) == "ICN1") { "not a letter network" }
    layers =
        List(data.get().toInt()) {
          val outputs = data.short.toInt()
          val inputs = data.short.toInt()
          val weights = FloatArray(outputs * inputs)
          val bias = FloatArray(outputs)
          for (o in 0 until outputs) {
            val scale = data.float
            bias[o] = data.float
            for (k in 0 until inputs) weights[o * inputs + k] = data.get() * scale
          }
          Layer(outputs, inputs, weights, bias)
        }
    scores = layers.last().outputs
    features = layers.last().inputs
  }

  /** The scores, then the features. Null for a dot. Each stroke is x, y, x, y, … */
  fun read(strokes: List<FloatArray>): FloatArray? {
    var image = picture(strokes) ?: return null
    var side = GRID
    for (layer in layers.dropLast(2)) {
      image = halve(convolve(image, side, layer), side, layer.outputs)
      side /= 2
    }
    val feature = dense(image, layers[layers.size - 2])
    for (i in feature.indices) if (feature[i] < 0) feature[i] = 0f
    return dense(feature, layers.last()) + feature
  }

  companion object {
    private const val POINTS = 64
    private const val GRID = 16
    private const val TIPS = 16
    private const val BLUR = 0.045
    private const val SPAN = 1.15

    fun picture(strokes: List<FloatArray>): FloatArray? {
      var total = 0.0
      for (s in strokes) for (i in 2 until s.size - 1 step 2) total += length(s, i)
      if (!(total > 0) || total.isInfinite()) return null

      val xs = DoubleArray(POINTS)
      val ys = DoubleArray(POINTS)
      val dx = DoubleArray(POINTS)
      val dy = DoubleArray(POINTS)
      val tips = ArrayList<Double>()
      var n = 0
      var before = 0.0
      for (s in strokes) {
        var moved = false
        for (i in 2 until s.size - 1 step 2) {
          val length = length(s, i)
          if (!(length > 0)) continue
          moved = true
          while (n < POINTS && (n + 0.5) * total / POINTS <= before + length) {
            val along = (n + 0.5) * total / POINTS - before
            dx[n] = (s[i].toDouble() - s[i - 2]) / length
            dy[n] = (s[i + 1].toDouble() - s[i - 1]) / length
            xs[n] = s[i - 2] + dx[n] * along
            ys[n] = s[i - 1] + dy[n] * along
            n++
          }
          before += length
        }
        if (moved && tips.size < TIPS * 2) {
          val end = s.size / 2 * 2
          tips += listOf(s[0].toDouble(), s[1].toDouble(), s[end - 2].toDouble(), s[end - 1].toDouble())
        }
      }
      // Rounding can leave the last point just past the end.
      while (n < POINTS) {
        for (list in arrayOf(xs, ys, dx, dy)) list[n] = list[n - 1]
        n++
      }

      val left = xs.minOf { it }
      val right = xs.maxOf { it }
      val top = ys.minOf { it }
      val bottom = ys.maxOf { it }
      val size = max(max(right - left, bottom - top), 1e-6)
      val midX = (left + right) / 2
      val midY = (top + bottom) / 2

      val plane = GRID * GRID
      val sum = DoubleArray(6 * plane)
      val cols = DoubleArray(GRID)
      val rows = DoubleArray(GRID)
      fun spot(px: Double, py: Double) {
        for (k in 0 until GRID) {
          val centre = (k + 0.5) / GRID * SPAN - SPAN / 2
          val x = (px - midX) / size - centre
          val y = (py - midY) / size - centre
          cols[k] = exp(-(x * x) / (2 * BLUR * BLUR))
          rows[k] = exp(-(y * y) / (2 * BLUR * BLUR))
        }
      }
      fun add(channel: Int, amount: Double) {
        if (amount <= 0) return
        for (r in 0 until GRID) {
          val inRow = amount * rows[r]
          if (inRow < 1e-9) continue
          val at = channel * plane + r * GRID
          for (c in 0 until GRID) sum[at + c] += inRow * cols[c]
        }
      }
      for (i in 0 until POINTS) {
        spot(xs[i], ys[i])
        val flat = dx[i] * dx[i] - dy[i] * dy[i]
        val rise = 2 * dx[i] * dy[i]
        add(0, 1.0)
        add(1, flat)
        add(2, -flat)
        add(3, rise)
        add(4, -rise)
      }
      for (t in 0 until tips.size step 2) {
        spot(tips[t], tips[t + 1])
        add(5, 1.0)
      }
      return FloatArray(sum.size) { (sum[it] / (1 + sum[it])).toFloat() }
    }

    private fun length(s: FloatArray, i: Int) = hypot(s[i].toDouble() - s[i - 2], s[i + 1].toDouble() - s[i - 1])

    /** 3×3, zeros around the edge, negative results cut to 0. */
    private fun convolve(image: FloatArray, side: Int, layer: Layer): FloatArray {
      val channels = layer.inputs / 9
      val plane = side * side
      val out = FloatArray(layer.outputs * plane)
      for (o in 0 until layer.outputs) {
        val to = o * plane
        out.fill(layer.bias[o], to, to + plane)
        for (c in 0 until channels) {
          for (ky in -1..1) {
            for (kx in -1..1) {
              val w = layer.weights[o * layer.inputs + c * 9 + (ky + 1) * 3 + kx + 1]
              val x0 = max(0, -kx)
              val x1 = min(side, side - kx)
              for (y in max(0, -ky) until min(side, side - ky)) {
                val from = c * plane + (y + ky) * side + kx
                val row = to + y * side
                for (x in x0 until x1) out[row + x] += w * image[from + x]
              }
            }
          }
        }
        for (i in to until to + plane) if (out[i] < 0) out[i] = 0f
      }
      return out
    }

    /** The largest of every 2×2. */
    private fun halve(image: FloatArray, side: Int, channels: Int): FloatArray {
      val half = side / 2
      val out = FloatArray(channels * half * half)
      for (c in 0 until channels) for (y in 0 until half) for (x in 0 until half) {
        val at = c * side * side + 2 * y * side + 2 * x
        out[(c * half + y) * half + x] =
            max(max(image[at], image[at + 1]), max(image[at + side], image[at + side + 1]))
      }
      return out
    }

    private fun dense(from: FloatArray, layer: Layer) =
        FloatArray(layer.outputs) { o ->
          var sum = layer.bias[o]
          for (k in 0 until layer.inputs) sum += layer.weights[o * layer.inputs + k] * from[k]
          sum
        }
  }
}
