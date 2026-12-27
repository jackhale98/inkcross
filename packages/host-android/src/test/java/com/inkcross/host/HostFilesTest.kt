package com.inkcross.host

import java.io.File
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
