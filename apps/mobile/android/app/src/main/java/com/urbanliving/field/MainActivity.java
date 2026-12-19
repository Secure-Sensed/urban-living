package com.urbanliving.field;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.urbanliving.field.updater.UpdaterPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(UpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
