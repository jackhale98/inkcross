package com.inkcross.host

import android.content.Context
import android.os.Environment
import android.os.Process
import android.os.storage.StorageManager
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.StorageVolumeBuilder

/** On Android's own storage classes. Whether the Nomad fills them in the same way is for its owner to see. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], manifest = Config.NONE)
class CardsTest {
  private val context: Context = RuntimeEnvironment.getApplication()

  private fun put(path: String, name: String, state: String = Environment.MEDIA_MOUNTED, removable: Boolean = true) {
    val volume = StorageVolumeBuilder(path, File(path), name, Process.myUserHandle(), state).setIsRemovable(removable).build()
    shadowOf(context.getSystemService(Context.STORAGE_SERVICE) as StorageManager).addStorageVolume(volume)
  }

  @Test
  fun findsWhatCanBeUsedNow() {
    put("/storage/emulated/0", "Internal shared storage", removable = false)
    put("/storage/1A2B-3C4D", "SD card")
    put("/storage/5E6F-7A8B", "Being checked", state = Environment.MEDIA_CHECKING)
    put("/mnt/elsewhere/9999-0000", "Odd")
    assertEquals(listOf(Cards.Card("1A2B-3C4D", "SD card")), Cards.find(context))
  }

  @Test
  fun withoutACardThereIsNothing() = assertEquals(emptyList<Cards.Card>(), Cards.find(context))
}
