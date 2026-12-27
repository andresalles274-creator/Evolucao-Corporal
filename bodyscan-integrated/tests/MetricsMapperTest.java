package com.evolucaocorporal.bodyscan.auxiliar;
import java.util.*;
public final class MetricsMapperTest {
    public static void main(String[] args){
        Map<String,Object> fixture=new HashMap<>();
        fixture.put("bfr",25.0);fixture.put("muscle",60.0);fixture.put("water",55.0);
        fixture.put("leftArmBodyfatMass",0.8);fixture.put("rightArmBodyfatMass",0.9);
        fixture.put("trunkBodyfatMass",8.3);fixture.put("leftLegBodyfatMass",2.0);fixture.put("rightLegBodyfatMass",2.1);
        fixture.put("leftArmMuscleMass",2.4);fixture.put("rightArmMuscleMass",2.5);
        Map<String,Double> out=MetricsMapper.map(fixture,80);
        if(out.get("left_arm_fat_kg")!=.8||out.get("right_arm_fat_kg")!=.9||out.get("trunk_fat_kg")!=8.3
           ||out.get("left_leg_fat_kg")!=2.0||out.get("right_leg_fat_kg")!=2.1
           ||out.get("fat_mass")!=20||out.get("lean_percent")!=75||out.get("muscle_kg")!=48)
            throw new AssertionError("Mapping or derived fields wrong");
        fixture.put("leftArmBodyfatMass",0.0);fixture.put("rightArmBodyfatMass",Double.NaN);
        fixture.put("trunkBodyfatMass",81.0);fixture.put("leftLegBodyfatMass",-1.0);fixture.remove("rightLegBodyfatMass");fixture.put("water",101.0);
        out=MetricsMapper.map(fixture,80);
        for(String k:new String[]{"left_arm_fat_kg","right_arm_fat_kg","trunk_fat_kg","left_leg_fat_kg","right_leg_fat_kg","water_percent"})
            if(out.containsKey(k))throw new AssertionError("Invalid field escaped: "+k);
        System.out.println("Five segmental adipose fields, known unit conversion, and invalid value rejection passed.");
    }
}
