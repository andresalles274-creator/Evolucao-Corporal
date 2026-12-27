package com.icomon.icbodyfatalgorithms;

import java.util.HashMap;

/** JNI compatibility declaration only. No vendor code or binary is distributed. */
public final class ICBodyFatAlgorithms {
    private ICBodyFatAlgorithms() {}
    public static native HashMap<String, Object> native_calc(HashMap<String, Object> data);
}
