package com.inkcross.host

import android.content.Context
import android.os.Build
import android.os.Environment
import android.os.storage.StorageManager

/**
 * SD cards and USB drives. The SDK has a call for this, but it needs an activity, and a plugin has none: it
 * would close the plugin host. Android itself answers the same question without one.
 */
object Cards {
  /** `id` is the name of its folder in /storage, and `name` is what the tablet calls it. */
  data class Card(val id: String, val name: String)

  fun find(context: Context): List<Card> {
    // Earlier versions of Android do not say where a card is. The Nomad has this one.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return emptyList()
    val storage = context.getSystemService(Context.STORAGE_SERVICE) as StorageManager
    return storage.storageVolumes.mapNotNull { volume ->
      val dir = volume.directory
      if (dir?.parent == "/storage" && volume.isRemovable && volume.state == Environment.MEDIA_MOUNTED)
          Card(dir.name, volume.getDescription(context) ?: "")
      else null
    }
  }
}
