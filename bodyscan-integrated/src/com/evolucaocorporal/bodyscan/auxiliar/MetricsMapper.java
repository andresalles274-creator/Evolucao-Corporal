package com.evolucaocorporal.bodyscan.auxiliar;
import java.util.LinkedHashMap;
import java.util.Map;

final class MetricsMapper {
    // These are the SDK's native result names. A missing field or zero sentinel is
    // not an assessment; omit it and leave the corresponding visual marker blank.
    private static final String[][] KEYS={
        {"bfr","fat_percent"},{"water","water_percent"},{"sm","skeletal_muscle_percent"},
        {"bone","bone_kg"},{"vfal","visceral_fat_index"},{"bmr","bmr_kcal"},{"age","body_age"},
        {"leftArmMuscleMass","left_arm_kg"},{"rightArmMuscleMass","right_arm_kg"},
        {"trunkMuscleMass","trunk_kg"},{"leftLegMuscleMass","left_leg_kg"},{"rightLegMuscleMass","right_leg_kg"},
        {"subcutfat","subcutaneous_fat_percent"},{"protein","protein_percent"},
        {"leftArmBodyfatMass","left_arm_fat_kg"},{"rightArmBodyfatMass","right_arm_fat_kg"},
        {"trunkBodyfatMass","trunk_fat_kg"},{"leftLegBodyfatMass","left_leg_fat_kg"},{"rightLegBodyfatMass","right_leg_fat_kg"}
    };
    private static boolean positive(Object value){
        return value instanceof Number && Double.isFinite(((Number)value).doubleValue()) && ((Number)value).doubleValue()>0;
    }
    static Map<String,Double> map(Map<String,Object> raw,double weight){
        if(!Double.isFinite(weight)||weight<=0)throw new IllegalArgumentException("Peso inválido");
        Map<String,Double> metrics=new LinkedHashMap<>();
        for(String[] pair:KEYS){
            Object v=raw.get(pair[0]);if(!positive(v))continue;
            double n=((Number)v).doubleValue();
            if(pair[1].endsWith("_percent")&&n>100 || pair[1].endsWith("_kg")&&n>weight)continue;
            metrics.put(pair[1],n);
        }
        if(positive(raw.get("muscle"))){
            double n=((Number)raw.get("muscle")).doubleValue();
            if(n<=100)metrics.put("muscle_kg",weight*n/100);
        }
        Double fat=metrics.get("fat_percent");
        if(fat!=null){if(fat<100)metrics.put("lean_percent",100-fat);metrics.put("fat_mass",weight*fat/100);}
        return metrics;
    }
}
