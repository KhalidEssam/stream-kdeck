package expo.modules.kdeckimmersive

import android.content.Context
import android.os.Build
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

class KDeckImmersiveModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KDeckImmersive")
    View(KDeckImmersiveView::class) {}
  }
}

// A React Native Modal has its own window. Apply immersive mode to the attached
// view's window so closing the trackpad never leaves the deck in immersive mode.
@Suppress("DEPRECATION")
class KDeckImmersiveView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var previousBehavior: Int? = null
  private var previousFlags: Int? = null
  private val hideBars = Runnable {
    if (!isAttachedToWindow || !hasWindowFocus()) return@Runnable
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val controller = windowInsetsController ?: return@Runnable
      if (previousBehavior == null) previousBehavior = controller.systemBarsBehavior
      controller.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      controller.hide(WindowInsets.Type.systemBars())
    } else {
      if (previousFlags == null) previousFlags = rootView.systemUiVisibility
      rootView.systemUiVisibility = rootView.systemUiVisibility or
        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
        View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
        View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    post(hideBars)
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    removeCallbacks(hideBars)
    if (hasWindowFocus) post(hideBars)
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(hideBars)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      previousBehavior?.let { behavior ->
        windowInsetsController?.let { controller ->
          controller.systemBarsBehavior = behavior
          controller.show(WindowInsets.Type.systemBars())
        }
      }
    } else {
      previousFlags?.let { rootView.systemUiVisibility = it }
    }
    previousBehavior = null
    previousFlags = null
    super.onDetachedFromWindow()
  }
}
