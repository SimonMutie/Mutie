package com.afrilens.vigilens;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Phone-to-phone mesh and LoRa radio links (VigilensMeshPlugin), registered before the bridge starts.
        registerPlugin(VigilensMeshPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
