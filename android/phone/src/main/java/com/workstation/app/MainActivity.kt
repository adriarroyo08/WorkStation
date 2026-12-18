package com.workstation.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.EditText
import android.widget.FrameLayout
import androidx.appcompat.app.AlertDialog
import androidx.activity.addCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * Contenedor de la web de Workstation. La PWA va empaquetada en assets/www y se sirve desde
 * https://appassets.androidplatform.net para que IndexedDB, el service worker y las APIs web
 * funcionen como en Chrome. El objeto JS `WorkstationNative` conecta la web con el reloj.
 */
class MainActivity : AppCompatActivity(), WatchBus.Receiver {

    private lateinit var webView: WebView
    private lateinit var root: FrameLayout
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pageReady = false
    private var darkUi = true
    private val pending = ArrayDeque<String>()

    private val pickFiles = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res.resultCode, res.data))
        fileCallback = null
    }

    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        sendToWeb(JSONObject().put("kind", "notif_result").put("granted", granted))
    }

    val healthConnect = HealthConnectUi(this)

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Notifications.ensureChannels(this)

        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this)
        // Android 15 dibuja de borde a borde. Los insets (barras, recorte y teclado) van como padding de un contenedor:
        // en el propio WebView el padding no desplazaría su contenido.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        root = FrameLayout(this).apply {
            setBackgroundColor(ContextCompat.getColor(context, R.color.bg))
            addView(webView, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        }
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assets.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == WebViewAssetLoader.DEFAULT_DOMAIN) return false
                // Enlaces externos (p. ej. para sacar la API key) en el navegador.
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                pageReady = true
                while (pending.isNotEmpty()) deliver(pending.removeFirst())
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    // createIntent() usa el primer accept tal cual: con ".csv" el selector no deja elegir nada (y un CSV
                    // puede venir como text/comma-separated-values). Si hay extensiones, se abre sin filtro.
                    val intent = if (params.acceptTypes.all { '/' in it }) params.createIntent()
                    else Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    pickFiles.launch(intent)
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }

            // Diálogos nativos de JS (confirm/alert/prompt) en español y sin el título en inglés del WebView.
            override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult): Boolean {
                AlertDialog.Builder(this@MainActivity, dialogTheme()).setMessage(message)
                    .setPositiveButton("Aceptar") { _, _ -> result.confirm() }
                    .setOnCancelListener { result.confirm() }
                    .show()
                return true
            }

            override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
                AlertDialog.Builder(this@MainActivity, dialogTheme()).setMessage(message)
                    .setPositiveButton("Aceptar") { _, _ -> result.confirm() }
                    .setNegativeButton("Cancelar") { _, _ -> result.cancel() }
                    .setOnCancelListener { result.cancel() }
                    .show()
                return true
            }

            override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String?, result: JsPromptResult): Boolean {
                val input = EditText(this@MainActivity).apply { setText(defaultValue) }
                AlertDialog.Builder(this@MainActivity, dialogTheme()).setMessage(message).setView(input)
                    .setPositiveButton("Aceptar") { _, _ -> result.confirm(input.text.toString()) }
                    .setNegativeButton("Cancelar") { _, _ -> result.cancel() }
                    .setOnCancelListener { result.cancel() }
                    .show()
                return true
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)) {
            ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(object : ServiceWorkerClientCompat() {
                override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? =
                    assets.shouldInterceptRequest(request.url)
            })
        }
        webView.addJavascriptInterface(NativeBridge(this), "WorkstationNative")

        // Tras cerrarse el proceso, restoreState puede no devolver nada: entonces se carga de nuevo la app.
        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) webView.loadUrl(appUrl(intent))

        // "Atrás" cierra primero lo que haya abierto en la web (hojas, pantallas); si no hay nada, la app pasa a
        // segundo plano en vez de cerrarse (así no se pierde el entrenamiento en curso).
        onBackPressedDispatcher.addCallback(this) {
            if (!pageReady) {
                moveTaskToBack(true)
                return@addCallback
            }
            webView.evaluateJavascript("window.__workstationBack ? window.__workstationBack() : false") { handled ->
                if (handled != "true") moveTaskToBack(true)
            }
        }

        WatchBus.attach(this)
    }

    /** "granted" | "denied" (rechazado antes) | "ask". Antes de Android 13 no hay permiso en tiempo de ejecución. */
    fun notificationsState(): String = when {
        Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED -> "granted"
        shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) -> "denied"
        else -> "ask"
    }

    /** Lanza el diálogo del sistema; el resultado vuelve a la web como notif_result. */
    fun requestNotifications() = runOnUiThread {
        if (Build.VERSION.SDK_INT < 33) sendToWeb(JSONObject().put("kind", "notif_result").put("granted", true))
        else askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    /** Enlaces de rutinas compartidas (https://…/WorkStation/#rutina=…) se abren dentro de la app. */
    private fun appUrl(i: Intent?): String {
        val base = "https://${WebViewAssetLoader.DEFAULT_DOMAIN}/assets/www/index.html"
        val fragment = i?.data?.fragment
        return if (fragment != null && fragment.startsWith("rutina=")) "$base#$fragment" else base
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val fragment = intent.data?.fragment ?: return
        if (fragment.startsWith("rutina=") && pageReady) webView.evaluateJavascript("location.hash = ${JSONObject.quote("#$fragment")}", null)
        else if (fragment.startsWith("rutina=")) webView.loadUrl(appUrl(intent))
    }

    // Al volver de Health Connect el permiso puede haber cambiado.
    override fun onResume() {
        super.onResume()
        healthConnect.refresh()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        WatchBus.detach(this)
        webView.destroy()
        super.onDestroy()
    }

    private fun dialogTheme() = if (darkUi) R.style.WsDialog_Dark else R.style.WsDialog_Light

    /** Fondo bajo las barras del sistema e iconos de estado/navegación legibles según el tema efectivo de la app. */
    fun setSystemBars(dark: Boolean) = runOnUiThread {
        darkUi = dark
        root.setBackgroundColor(Color.parseColor(if (dark) "#141414" else "#ffffff"))
        WindowInsetsControllerCompat(window, root).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    /** Envía un mensaje a la web: window.__workstationFromNative('<json>'). Seguro desde cualquier hilo. */
    override fun sendToWeb(message: JSONObject) {
        val raw = message.toString()
        runOnUiThread { if (pageReady) deliver(raw) else pending.addLast(raw) }
    }

    private fun deliver(raw: String) {
        webView.evaluateJavascript("window.__workstationFromNative && window.__workstationFromNative(${JSONObject.quote(raw)})", null)
    }
}
