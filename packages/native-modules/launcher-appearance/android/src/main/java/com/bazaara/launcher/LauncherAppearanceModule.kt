package com.bazaara.launcher

import android.content.ComponentName
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LauncherAppearanceModule : Module() {
  private val names = listOf("Standard", "Gold", "Rose", "Violet", "Teal")

  override fun definition() = ModuleDefinition {
    Name("BazaaraLauncherAppearance")

    AsyncFunction("applyVariant") { variant: String ->
      val context = requireNotNull(appContext.reactContext)
      val index = names.indexOfFirst { it.equals(variant, ignoreCase = true) }
      require(index >= 0) { "Unknown launcher variant" }

      val manager = context.packageManager
      val flags = PackageManager.DONT_KILL_APP
      val components = names.map { ComponentName(context.packageName, "${context.packageName}.BazaaraLauncher$it") }

      // Verify the launcher entries exist before touching the active entry.
      components.forEach { manager.getActivityInfo(it, PackageManager.MATCH_DISABLED_COMPONENTS) }
      val changes = components.mapIndexedNotNull { entry, name ->
        val desired = if (entry == index) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
        val current = manager.getComponentEnabledSetting(name)
        val effective = when (current) {
          PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> entry == 0
          PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
          else -> false
        }
        if (effective == (entry == index)) null else name to desired
      }
      if (Build.VERSION.SDK_INT >= 33) {
        if (changes.isNotEmpty()) manager.setComponentEnabledSettings(changes.map {
          PackageManager.ComponentEnabledSetting(it.first, it.second, flags)
        })
      } else {
        // Enable the new entry first so a launcher remains available.
        changes.sortedByDescending { it.first == components[index] }.forEach {
          manager.setComponentEnabledSetting(it.first, it.second, flags)
        }
      }
    }
  }
}
