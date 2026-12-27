import com.icomon.icbodyfatalgorithms.ICBodyFatAlgorithms;
import java.util.*;

public class BridgeTest {
    public static void main(String[] args) {
        Object[] fixtures={1,1d,"a",new ArrayList<>(),new HashMap<>(),new byte[]{1},1L,1f,(byte)1,(short)1};
        for(int i=0;i<fixtures.length;i++){
            if(ICBodyFatAlgorithms.getObjectType(fixtures[i])!=i+1)throw new AssertionError("Tag "+(i+1));
        }
        if(ICBodyFatAlgorithms.getObjectType(null)!=0 || ICBodyFatAlgorithms.getObjectType(true)!=0)throw new AssertionError("Unknown tag");
        Map<String,Object> map=new LinkedHashMap<>();map.put("weight",70d);map.put("height",170);
        if(!ICBodyFatAlgorithms.getKeysFromMap(map).equals(Arrays.asList("weight","height")))throw new AssertionError("Keys");
        if(ICBodyFatAlgorithms.keyCalls.get()!=1 || ICBodyFatAlgorithms.typeCalls.get()!=12)throw new AssertionError("Counters");
        System.out.println("JNI host callbacks passed 12 type checks and key extraction.");
    }
}
