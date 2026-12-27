package com.inkcross.host

import java.io.File

/** Looking for files. Kept apart from the React module so that it can be tested on a computer. */
object HostFiles {
  data class Found(val path: String, val name: String, val size: Long, val modified: Long)

  /** Files under `root` whose names end in one of `endings`, at most `depth` folders down. Hidden ones are skipped. */
  fun list(root: File, depth: Int, endings: List<String>, limit: Int): List<Found> {
    val out = ArrayList<Found>()
    fun walk(dir: File, left: Int) {
      val children = dir.listFiles()?.sortedBy { it.name } ?: return
      for (f in children) {
        if (out.size >= limit) return
        if (f.name.startsWith(".")) continue
        if (f.isDirectory) {
          if (left > 0) walk(f, left - 1)
        } else if (f.isFile && endings.any { f.name.endsWith(it, ignoreCase = true) }) {
          out.add(Found(f.path, f.name, f.length(), f.lastModified()))
        }
      }
    }
    walk(root, depth)
    return out
  }

  /** The names of the folders directly in `root`, for choosing one. Hidden ones are skipped. */
  fun folders(root: File, limit: Int): List<String> =
      (root.listFiles() ?: emptyArray())
          .filter { it.isDirectory && !it.name.startsWith(".") }
          .map { it.name }
          .sortedWith(String.CASE_INSENSITIVE_ORDER)
          .take(limit)

  /** Reads a whole file, unless it is larger than `maxBytes`. */
  fun read(file: File, maxBytes: Long): ByteArray {
    require(file.isFile) { "there is no such file" }
    require(file.length() <= maxBytes) { "larger than the limit of $maxBytes bytes" }
    return file.readBytes()
  }

  /**
   * Removes page pictures that notes have already taken in. This is the only thing in the app that deletes,
   * so it is strict: only `.png` files directly inside `<private>/plugins/<id>/print`.
   */
  fun clearPrints(dir: File, privateFiles: File): Int {
    val real = dir.canonicalFile
    val plugins = File(privateFiles, "plugins").canonicalFile
    require(real.name == "print" && real.parentFile?.parentFile == plugins) { "not our folder" }
    return real.listFiles()?.count { it.isFile && it.name.endsWith(".png") && it.delete() } ?: 0
  }
}
