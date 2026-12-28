import br.com.andre22bodybuilder.evolucaocorporal.BodyScanRoute;
public final class BodyScanRouteTest {
    static void check(boolean value) { if (!value) throw new AssertionError(); }
    public static void main(String[] args) {
        String home="https://andresalles274-creator.github.io/Evolucao-Corporal/";
        String token="A".repeat(100);
        String route="intent://scan#Intent;scheme=ecbodyscan;package=com.evolucaocorporal.bodyscan.premium.integration;S.ec_pair="+token+";end";
        check(token.equals(BodyScanRoute.extractPair(home,route)));
        check(BodyScanRoute.extractPair(home,route.replace(";end",";S.other=evil;end"))==null);
        check(BodyScanRoute.extractPair("https://evil.example/",route)==null);
        check(BodyScanRoute.extractPair(home+"../other",route)==null);
        check(BodyScanRoute.extractPair(home,route.replace("ecbodyscan;","http;"))==null);
        check(BodyScanRoute.validResult("12345678-1234-1234-1234-123456789abc."+"A".repeat(16)+"."+"B".repeat(100)));
        check(!BodyScanRoute.validResult("not-a-result"));
        System.out.println("Native route allowlist and encrypted return shape passed");
    }
}
