package com.inkcross.host

import java.io.ByteArrayOutputStream
import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipFile

/** Looking for files. Kept apart from the React module so that it can be tested on a computer. */
object HostFiles {
  data class Found(val path: String, val name: String, val size: Long, val modified: Long)

  /** Between a .zip and the name of a file in it: "/storage/…/pack.zip!/one/a.puz". */
  private const val IN_ZIP = "!/"

  /**
   * Files under `root` whose names end in one of `endings`, at most `depth` folders down, also inside .zip
   * files. Hidden ones are skipped, and so is a .zip that cannot be read.
   */
  fun list(root: File, depth: Int, endings: List<String>, limit: Int): List<Found> {
    val out = ArrayList<Found>()
    fun walk(dir: File, left: Int) {
      val children = dir.listFiles()?.sortedBy { it.name } ?: return
      for (f in children) {
        if (out.size >= limit) return
        if (f.name.startsWith(".")) continue
        if (f.isDirectory) {
          if (left > 0) walk(f, left - 1)
        } else if (f.isFile && wanted(f.name, endings)) {
          out.add(Found(f.path, f.name, f.length(), f.lastModified()))
        } else if (f.isFile && f.name.endsWith(".zip", ignoreCase = true)) {
          out.addAll(inZip(f, endings, limit - out.size))
        }
      }
    }
    walk(root, depth)
    return out
  }

  private fun wanted(name: String, endings: List<String>) = endings.any { name.endsWith(it, ignoreCase = true) }

  /** Reads only the table of contents, so a large .zip takes no longer than a small one. */
  private fun inZip(zip: File, endings: List<String>, limit: Int): List<Found> =
      runCatching {
            open(zip).use { z ->
              z.entries()
                  .asSequence()
                  .filter { e -> !e.isDirectory && wanted(e.name, endings) && e.name.split('/').none { it.startsWith(".") || it == "__MACOSX" } }
                  .take(limit)
                  .map { Found(zip.path + IN_ZIP + it.name, it.name.substringAfterLast('/'), maxOf(it.size, 0), zip.lastModified()) }
                  .toList()
            }
          }
          .getOrDefault(emptyList())

  /** Names in old .zip files are not always UTF-8. */
  private fun open(zip: File): ZipFile =
      runCatching { ZipFile(zip).also { z -> z.entries().asSequence().forEach(ZipEntry::getName) } }.getOrElse { ZipFile(zip, Charsets.ISO_8859_1) }

  /** The names of the folders directly in `root`, for choosing one. Hidden ones are skipped. */
  fun folders(root: File, limit: Int): List<String> =
      (root.listFiles() ?: emptyArray())
          .filter { it.isDirectory && !it.name.startsWith(".") }
          .map { it.name }
          .sortedWith(String.CASE_INSENSITIVE_ORDER)
          .take(limit)

  /** Reads a whole file, unless it is larger than `maxBytes`. It can be one that `list` found in a .zip, which is never unpacked onto the tablet. */
  fun read(file: File, maxBytes: Long): ByteArray {
    val path = file.path
    val at = path.indexOf(".zip$IN_ZIP", ignoreCase = true)
    if (at >= 0 && !file.exists()) return readInZip(File(path.substring(0, at + 4)), path.substring(at + 4 + IN_ZIP.length), maxBytes)
    require(file.isFile) { "there is no such file" }
    require(file.length() <= maxBytes) { "larger than the limit of $maxBytes bytes" }
    return file.readBytes()
  }

  /** Counts what really comes out, because a .zip can say anything about its sizes. */
  private fun readInZip(zip: File, name: String, maxBytes: Long): ByteArray =
      open(zip).use { z ->
        val entry = requireNotNull(z.getEntry(name)) { "there is no such file in the .zip" }
        val out = ByteArrayOutputStream()
        val part = ByteArray(16 * 1024)
        z.getInputStream(entry).use { from ->
          while (true) {
            val n = from.read(part)
            if (n < 0) break
            require(out.size() + n <= maxBytes) { "larger than the limit of $maxBytes bytes" }
            out.write(part, 0, n)
          }
        }
        out.toByteArray()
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
