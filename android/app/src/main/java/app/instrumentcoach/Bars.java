package app.instrumentcoach;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** 状态栏、导航栏跟着页面走：应用里自己选的深浅色，还有练习页的全屏。颜色和 colors.xml 里的一样 */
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

    /** 全屏：横过来（两个方向都行），收起状态栏、导航栏，从边上划一下会临时出来 */
    @PluginMethod
    public void full(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on"));
        getActivity().runOnUiThread(() -> {
            Window w = getActivity().getWindow();
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(w, w.getDecorView());
            bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (on) bars.hide(WindowInsetsCompat.Type.systemBars());
            else bars.show(WindowInsetsCompat.Type.systemBars());
            if (on) getActivity().setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            else upright(getActivity());
            call.resolve();
        });
    }

    /** 平时手机锁竖屏，平板可以横过来 */
    static void upright(Activity a) {
        boolean tablet = a.getResources().getConfiguration().smallestScreenWidthDp >= 600;
        a.setRequestedOrientation(tablet ? ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
    }
}
