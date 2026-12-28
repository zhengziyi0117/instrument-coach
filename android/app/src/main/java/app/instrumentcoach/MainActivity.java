package app.instrumentcoach;

import android.content.pm.ActivityInfo;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(Bars.class);
        super.onCreate(savedInstanceState);
        if (getResources().getConfiguration().smallestScreenWidthDp >= 600) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED); // 手机锁竖屏，平板可以横过来
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // 练琴时手不碰屏幕，别熄屏
        getBridge().getWebView().getSettings().setSupportZoom(false);
        getBridge().getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER); // 拉到头不要像网页那样拉伸
        File dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        File[] old = dir == null ? null : dir.listFiles();
        if (old != null) for (File f : old) f.delete(); // 上次拍的谱已经认完了，别占地方
    }
}
