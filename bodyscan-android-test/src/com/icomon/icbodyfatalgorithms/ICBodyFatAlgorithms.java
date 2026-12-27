package com.icomon.icbodyfatalgorithms;

import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Local JNI host interface; no vendor algorithm or binary is included. */
public final class ICBodyFatAlgorithms {
    private ICBodyFatAlgorithms() {}
    private static final List<Class<?>> TYPES=Arrays.asList(
        Integer.class, Double.class, String.class, List.class, Map.class,
        byte[].class, Long.class, Float.class, Byte.class, Short.class);
    public static final AtomicInteger keyCalls=new AtomicInteger(), typeCalls=new AtomicInteger();
    // JNI requests a snapshot of string keys and a one-based supported type tag.
    public static List<String> getKeysFromMap(Map<String,?> map) {
        keyCalls.incrementAndGet();
        return new ArrayList<>(map.keySet());
    }
    public static int getObjectType(Object value) {
        typeCalls.incrementAndGet();
        for (int i=0; i<TYPES.size(); i++) if(TYPES.get(i).isInstance(value)) return i+1;
        return 0;
    }
    public static native HashMap<String, Object> native_calc(HashMap<String, Object> data);
}
