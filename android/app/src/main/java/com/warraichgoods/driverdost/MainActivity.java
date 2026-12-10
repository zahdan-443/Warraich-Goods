package com.warraichgoods.driverdost;

import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import io.capawesome.capacitorjs.plugins.firebase.authentication.FirebaseAuthenticationPlugin;
import com.warraichgoods.driverdost.dashcam.DashcamPlugin;

public class MainActivity extends BridgeActivity {

    private static final int LIGHT_BAR_COLOR = 0xFFFDFBF7;
    private static final int DARK_BAR_COLOR = 0xFF121316;
    private volatile Boolean preferredDarkBars = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Guarantee FirebaseApp is initialized before any plugin starts
        try {
            if (FirebaseApp.getApps(this).isEmpty()) {
                FirebaseApp.initializeApp(this);
            }
        } catch (Exception e) {
            try {
                FirebaseOptions options = new FirebaseOptions.Builder()
                    .setApiKey(getString(R.string.google_api_key))
                    .setApplicationId(getString(R.string.google_app_id))
                    .setProjectId(getString(R.string.project_id))
                    .setGcmSenderId(getString(R.string.gcm_defaultSenderId))
                    .setStorageBucket(getString(R.string.google_storage_bucket))
                    .build();
                FirebaseApp.initializeApp(this, options);
            } catch (Exception ignored) {
            }
        }

        registerPlugin(FirebaseAuthenticationPlugin.class);
        registerPlugin(DashcamPlugin.class);
        super.onCreate(savedInstanceState);

        // Guarantee Android system status bar and navigation bar remain visible throughout the app
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
        }

        // Apply system bar & keyboard (IME) insets cleanly to root content view
        // so that the WebView fits precisely between system bars and open soft keyboard with ZERO cropping
        View rootContent = findViewById(android.R.id.content);
        if (rootContent != null) {
            rootContent.setBackgroundColor(resolveDarkBars() ? DARK_BAR_COLOR : LIGHT_BAR_COLOR);
            ViewCompat.setOnApplyWindowInsetsListener(rootContent, (v, windowInsets) -> {
                Insets systemInsets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomInset = Math.max(systemInsets.bottom, imeInsets.bottom);
                v.setPadding(systemInsets.left, systemInsets.top, systemInsets.right, bottomInset);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        ensureSystemBarsVisible();

        setupNativeBridge();
    }

    @Override
    public void onResume() {
        super.onResume();
        ensureSystemBarsVisible();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (preferredDarkBars == null) {
            ensureSystemBarsVisible();
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            ensureSystemBarsVisible();
        }
    }

    private boolean resolveDarkBars() {
        Boolean pref = preferredDarkBars;
        if (pref != null) {
            return pref;
        }
        int nightMode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return nightMode == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applySystemBarsAppearance(boolean isDark) {
        try {
            int barColor = isDark ? DARK_BAR_COLOR : LIGHT_BAR_COLOR;
            Window window = getWindow();
            if (window == null) {
                return;
            }

            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.clearFlags(
                WindowManager.LayoutParams.FLAG_FULLSCREEN |
                WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS |
                WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION
            );
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);

            View decorView = window.getDecorView();
            decorView.setBackgroundColor(barColor);

            View rootContent = findViewById(android.R.id.content);
            if (rootContent != null) {
                rootContent.setBackgroundColor(barColor);
            }

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                window.setStatusBarColor(barColor);
                window.setNavigationBarColor(barColor);
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                window.setStatusBarContrastEnforced(false);
                window.setNavigationBarContrastEnforced(false);
            }

            WindowInsetsControllerCompat insetsController =
                WindowCompat.getInsetsController(window, decorView);
            if (insetsController != null) {
                insetsController.show(WindowInsetsCompat.Type.statusBars());
                insetsController.show(WindowInsetsCompat.Type.navigationBars());
                insetsController.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
                );
                insetsController.setAppearanceLightStatusBars(!isDark);
                insetsController.setAppearanceLightNavigationBars(!isDark);
            }
        } catch (Exception ignored) {
            try {
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            } catch (Exception ignoredInner) {
            }
        }
    }

    private void ensureSystemBarsVisible() {
        runOnUiThread(() -> {
            applySystemBarsAppearance(resolveDarkBars());
            Window window = getWindow();
            if (window != null) {
                // Re-apply after Capacitor's SystemBars plugin init runnable executes on main thread
                window.getDecorView().post(() -> applySystemBarsAppearance(resolveDarkBars()));
            }
        });
    }

    private void setupNativeBridge() {
        if (getBridge() != null && getBridge().getWebView() != null) {
            Object bridgeInterface = new Object() {
                @JavascriptInterface
                public void print() {
                    runOnUiThread(() -> {
                        try {
                            PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                            if (printManager != null && getBridge() != null && getBridge().getWebView() != null) {
                                PrintDocumentAdapter printAdapter = getBridge().getWebView().createPrintDocumentAdapter("Warraich_Goods_Bilty");
                                printManager.print("Warraich_Goods_Bilty", printAdapter, new PrintAttributes.Builder().build());
                            }
                        } catch (Exception e) {
                            e.printStackTrace();
                        }
                    });
                }

                @JavascriptInterface
                public void setSystemBarsAppearance(final boolean isDark) {
                    preferredDarkBars = isDark;
                    ensureSystemBarsVisible();
                }
            };

            getBridge().getWebView().addJavascriptInterface(bridgeInterface, "AndroidBridge");
            getBridge().getWebView().addJavascriptInterface(bridgeInterface, "AndroidPrinter");
        }
    }
}

