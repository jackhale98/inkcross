package com.inkcross.host

import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class HostFilesTest {
  @get:Rule val temp = TemporaryFolder()

  private fun file(path: String, text: String = "x"): File =
      File(temp.root, path).apply {
        parentFile!!.mkdirs()
        writeText(text)
      }

  private fun names(depth: Int, limit: Int = 100) =
      HostFiles.list(temp.root, depth, listOf(".puz", ".ipuz"), limit).map { it.name }

  @Test
  fun findsPuzzlesDownToTheGivenDepth() {
    listOf("b.PUZ", "a.ipuz", "notes.txt", ".hidden.puz", "one/c.puz", "one/two/d.puz", ".secret/e.puz").forEach { file(it) }
    assertEquals(listOf("a.ipuz", "b.PUZ"), names(0))
    assertEquals(listOf("a.ipuz", "b.PUZ", "c.puz"), names(1))
    assertEquals(listOf("a.ipuz", "b.PUZ", "c.puz", "d.puz"), names(5))
    assertEquals(2, names(5, limit = 2).size)
  }

  private fun zip(path: String, charset: java.nio.charset.Charset = Charsets.UTF_8, vararg files: Pair<String, ByteArray>): File =
      File(temp.root, path).apply {
        parentFile!!.mkdirs()
        ZipOutputStream(outputStream(), charset).use { z ->
          for ((name, bytes) in files) {
            z.putNextEntry(ZipEntry(name))
            z.write(bytes)
            z.closeEntry()
          }
        }
      }

  @Test
  fun puzzlesInAZipAreFoundAndRead() {
    val x = "x".toByteArray()
    val pack = zip("one/Pack.ZIP", files = arrayOf("2025/a.puz" to "first".toByteArray(), "b.ipuz" to x, "read me.txt" to x, "__MACOSX/2025/._a.puz" to x, ".c.puz" to x)).apply { setLastModified(1_700_000_000_000) }
    val found = HostFiles.list(temp.root, 3, listOf(".puz", ".ipuz"), 100)
    assertEquals(listOf(HostFiles.Found("${pack.path}!/2025/a.puz", "a.puz", 5, 1_700_000_000_000), HostFiles.Found("${pack.path}!/b.ipuz", "b.ipuz", 1, 1_700_000_000_000)), found)
    // Choosing files in a folder goes one level at a time, and still has to show what is in its .zip files.
    assertEquals(found, HostFiles.list(File(temp.root, "one"), 0, listOf(".puz", ".ipuz"), 100))
    assertEquals(emptyList<HostFiles.Found>(), HostFiles.list(temp.root, 0, listOf(".puz", ".ipuz"), 100))
    assertArrayEquals("first".toByteArray(), HostFiles.read(File(found[0].path), 5))
    assertThrows(IllegalArgumentException::class.java) { HostFiles.read(File(found[0].path), 4) }
    assertThrows(IllegalArgumentException::class.java) { HostFiles.read(File("${pack.path}!/none.puz"), 5) }
    assertEquals(1, HostFiles.list(temp.root, 3, listOf(".puz", ".ipuz"), 1).size)
    assertEquals(listOf("Pack.ZIP"), File(temp.root, "one").list()!!.toList())
  }

  @Test
  fun oddZipsDoNoHarm() {
    file("broken.zip", "PK\u0003\u0004 and then nothing")
    file("empty.zip", "")
    val old = zip("old.zip", Charsets.ISO_8859_1, "caf\u00e9.puz" to "x".toByteArray())
    // A real folder can have such a name.
    file("odd.zip!/d.puz", "folder")
    val found = HostFiles.list(temp.root, 3, listOf(".puz"), 100)
    assertEquals(setOf("caf\u00e9.puz", "d.puz"), found.map { it.name }.toSet())
    assertArrayEquals("x".toByteArray(), HostFiles.read(File(found.single { it.path.startsWith(old.path) }.path), 9))
    assertArrayEquals("folder".toByteArray(), HostFiles.read(File(found.single { it.name == "d.puz" }.path), 9))
  }

  @Test
  fun aMissingFolderIsEmpty() = assertEquals(0, HostFiles.list(File(temp.root, "none"), 3, listOf(".puz"), 9).size)

  @Test
  fun foldersAreListedByNameWithoutHiddenOnesAndFiles() {
    listOf("beta/x/a.note", "Alpha/a.note", ".trash/a.note", "gamma/a.note", "file.note").forEach { file(it) }
    assertEquals(listOf("Alpha", "beta", "gamma"), HostFiles.folders(temp.root, 100))
    assertEquals(listOf("Alpha", "beta"), HostFiles.folders(temp.root, 2))
    assertEquals(emptyList<String>(), HostFiles.folders(File(temp.root, "none"), 100))
    assertEquals(emptyList<String>(), HostFiles.folders(File(temp.root, "file.note"), 100))
  }

  @Test
  fun sizeAndTimeAreReported() {
    val f = file("a.puz", "12345").apply { setLastModified(1_700_000_000_000) }
    val found = HostFiles.list(temp.root, 0, listOf(".puz"), 9).single()
    assertEquals(HostFiles.Found(f.path, "a.puz", 5, 1_700_000_000_000), found)
  }

  @Test
  fun largeAndMissingFilesAreNotRead() {
    val f = file("a.puz", "12345")
    assertArrayEquals("12345".toByteArray(), HostFiles.read(f, 5))
    assertThrows(IllegalArgumentException::class.java) { HostFiles.read(f, 4) }
    assertThrows(IllegalArgumentException::class.java) { HostFiles.read(File(temp.root, "none"), 4) }
    assertThrows(IllegalArgumentException::class.java) { HostFiles.read(temp.root, 4) }
  }

  @Test
  fun onlyOurOwnPagePicturesAreEverDeleted() {
    val png = file("files/plugins/abc/print/p.png")
    val kept = listOf(
        file("files/plugins/abc/print/keep.note"), file("files/plugins/abc/print/sub/q.png"), file("files/plugins/abc/r.png"),
        file("sdcard/Note/print/s.png"), file("files/print/t.png"))
    val files = File(temp.root, "files")
    assertEquals(1, HostFiles.clearPrints(File(files, "plugins/abc/print"), files))
    assertTrue(!png.exists())
    for (bad in listOf("files/plugins/abc", "sdcard/Note/print", "files/print", "files/plugins/abc/print/sub", "files/plugins/abc/print/../../../../sdcard/Note/print")) {
      assertThrows(bad, IllegalArgumentException::class.java) { HostFiles.clearPrints(File(temp.root, bad), files) }
    }
    kept.forEach { assertTrue(it.path, it.exists()) }
  }
}
