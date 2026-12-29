package io.github.nannolo45.everyday;

import static org.junit.Assert.*;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.*;
import org.junit.Test;

public class WebBundleTest {

    private final File root = tmp();
    private final Map<String, byte[]> phone = new HashMap<>(), server = new HashMap<>();
    private final List<String> asked = new ArrayList<>();

    private static File tmp() {
        try { return Files.createTempDirectory("web").toFile(); } catch (IOException e) { throw new RuntimeException(e); }
    }

    private void build(Map<String, String> files) throws IOException {
        WebBundle.build(new File(root, "v2"), files, phone::get, (p) -> { asked.add(p); return server.get(p); });
    }

    private Map<String, String> wanted() throws IOException {
        Map<String, String> m = new LinkedHashMap<>();
        for (String p : server.keySet()) m.put(p, WebBundle.gitHash(server.get(p)));
        return m;
    }

    private void versions() {
        phone.put("index.html", "same".getBytes()); server.put("index.html", "same".getBytes());
        phone.put("js/app.js", "old".getBytes()); server.put("js/app.js", "new".getBytes());
        server.put("js/added.js", "added".getBytes());
    }

    @Test public void hashIsGits() throws IOException {
        assertEquals("ce013625030ba8dba906f756967f9e9ca394464a", WebBundle.gitHash("hello\n".getBytes()));
    }

    @Test public void downloadsOnlyWhatChanged() throws IOException {
        versions(); build(wanted());
        Collections.sort(asked);
        assertEquals(Arrays.asList("js/added.js", "js/app.js"), asked);
        assertArrayEquals("new".getBytes(), Files.readAllBytes(new File(root, "v2/js/app.js").toPath()));
        assertArrayEquals("same".getBytes(), Files.readAllBytes(new File(root, "v2/index.html").toPath()));
    }

    @Test public void aDamagedDownloadInstallsNothing() throws IOException {
        versions(); Map<String, String> w = wanted(); server.put("js/app.js", "half".getBytes());
        try { build(w); fail(); } catch (IOException expected) { /* right */ }
        assertEquals(0, root.list().length);
    }

    @Test public void pathsStayInside() {
        for (String p : new String[] { "../x", "/x", "a/../x", "a//b", "" }) assertFalse(p, WebBundle.safe(p));
        assertTrue(WebBundle.safe("js/views/today.js"));
    }
}
