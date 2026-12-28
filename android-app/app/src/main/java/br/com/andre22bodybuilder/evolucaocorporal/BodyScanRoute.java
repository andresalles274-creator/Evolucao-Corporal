package br.com.andre22bodybuilder.evolucaocorporal;

import java.net.URI;
import java.util.regex.Pattern;
import java.util.regex.Matcher;

/** Whitelist only this application's exact BodyScan route; never launch arbitrary intents. */
public final class BodyScanRoute {
    private static final Pattern ROUTE = Pattern.compile(
        "^intent://scan#Intent;scheme=ecbodyscan;package=com\\.evolucaocorporal\\.bodyscan\\.premium\\.integration;S\\.ec_pair=([A-Za-z0-9_-]{40,4096});end$");
    private static final Pattern RESULT = Pattern.compile(
        "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\.[A-Za-z0-9_-]{16}\\.[A-Za-z0-9_-]{22,34900}$");
    private BodyScanRoute() {}
    public static boolean trustedPage(String page) {
        if (page == null) return false;
        try {
            URI uri = new URI(page).normalize();
            return "https".equals(uri.getScheme()) &&
                "andresalles274-creator.github.io".equals(uri.getHost()) &&
                uri.getPort() == -1 && uri.getUserInfo() == null &&
                uri.getRawPath() != null && uri.getRawPath().startsWith("/Evolucao-Corporal/") &&
                !uri.getRawPath().contains("%");
        } catch (Exception error) { return false; }
    }
    public static String extractPair(String page, String url) {
        if (!trustedPage(page) || url == null || url.length() > 4300) return null;
        Matcher match = ROUTE.matcher(url);
        return match.matches() ? match.group(1) : null;
    }
    public static boolean validResult(String payload) {
        return payload != null && payload.length() <= 35000 && RESULT.matcher(payload).matches();
    }
}
