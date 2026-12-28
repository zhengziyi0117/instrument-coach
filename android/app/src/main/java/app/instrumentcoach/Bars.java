package app.instrumentcoach;

import android.graphics.Color;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** 应用里可以自己选深浅色，和手机不一样时，状态栏、导航栏要跟着页面走。颜色和 colors.xml 里的一样 */
@CapacitorPlugin(name = "Bars")
public class Bars extends Plugin {
    @PluginMethod
    public void set(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark"));
        int page = Color.parseColor(dark ? "#0b1211" : "#eef3f1");
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
            w.getDecorView().setBackgroundColor(page);
            w.setStatusBarColor(page);
            w.setNavigationBarColor(page);
            WindowInsetsControllerCompat icons = WindowCompat.getInsetsController(w, w.getDecorView());
            icons.setAppearanceLightStatusBars(!dark);
            icons.setAppearanceLightNavigationBars(!dark);
            call.resolve();
        });
    }
}
