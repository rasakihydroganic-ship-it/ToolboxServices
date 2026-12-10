const express = require('express');
const axios = require('axios');
const path = require('path');
const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const CLOUDFLARE_PROXY = "https://http.rasakihydroganic.workers.dev/?url=";

app.post('/api/custom-bypass', async (req, res) => {
    const { cookie, placeId } = req.body;

    if (!cookie || !placeId) {
        return res.status(400).json({ success: false, message: 'Cookie dan Place ID wajib diisi.' });
    }

    try {
        const baseHeaders = {
            'Cookie': `.ROBLOSECURITY=${cookie}`,
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Origin': 'https://create.roblox.com',
            'Referer': 'https://create.roblox.com/'
        };

        // 1. Dapetin Universe ID
        let universeId = "";
        try {
            const uniUrl = `${CLOUDFLARE_PROXY}https://apis.roblox.com/universes/v1/places/${placeId}/universe`;
            const uniRes = await axios.get(uniUrl, { validateStatus: () => true });

            if (uniRes.data && uniRes.data.universeId) {
                universeId = uniRes.data.universeId;
            } else {
                return res.status(400).json({ success: false, message: "Gagal dapet Universe ID. Cek Place ID." });
            }
        } catch (err) {
            return res.status(500).json({ success: false, message: "Koneksi ke Proxy putus.", details: err.message });
        }

        const targetUrl = `${CLOUDFLARE_PROXY}https://develop.roblox.com/v2/universes/${universeId}/configuration`;

        const TEST_MODE = false; // balik ke payload asli

        const payload = TEST_MODE
            ? { description: "test123" }
            : {
                isThirdPartyAssetAllowed: true,
                permissions: { IsThirdPartyAssetAllowed: true }
              };

        let logs = [];
        logs.push(`[INFO] TEST_MODE: ${TEST_MODE}`);

        // 2. Pancing Token (headers KHUSUS buat PATCH, terpisah dari GET)
        const patchHeaders = { ...baseHeaders };
        let csrfToken = "";
        try {
            const probe = await axios.patch(targetUrl, payload, {
                headers: patchHeaders,
                validateStatus: () => true
            });

            if (probe.headers['x-csrf-token']) {
                csrfToken = probe.headers['x-csrf-token'];
                patchHeaders['X-CSRF-TOKEN'] = csrfToken;
                logs.push(`[✓] Token didapat: ${csrfToken.substring(0, 8)}...`);
            } else {
                logs.push(`[!] Roblox ga ngasih token. Mungkin IP Proxy dicurigai.`);
            }
        } catch (e) {
            logs.push(`[!] Gagal nembak pancingan: ${e.message}`);
        }

        // 3. Tembak Beneran (PATCH)
        try {
            const response = await axios.patch(targetUrl, payload, {
                headers: patchHeaders,
                validateStatus: () => true
            });

            logs.push(`[INFO] Status Tembakan: ${response.status}`);
            logs.push(`[INFO] Payload dikirim: ${JSON.stringify(payload)}`);
            logs.push(`[INFO] Response PATCH mentah: ${JSON.stringify(response.data)}`);

            // Cek langsung dari response PATCH-nya sendiri dulu (ga usah GET lagi kalo udah ketauan)
            const dataFromPatch = response.data;
            const isAktifDariPatch =
                dataFromPatch?.IsThirdPartyAssetAllowed ||
                dataFromPatch?.isThirdPartyAssetAllowed ||
                dataFromPatch?.permissions?.IsThirdPartyAssetAllowed;

            if (response.status === 200 && isAktifDariPatch) {
                logs.push(`[✓] Konfirmasi langsung dari response PATCH: IsThirdPartyAssetAllowed = true`);
                return res.json({ success: true, message: `🔥 NYALA (True) - dikonfirmasi dari response PATCH langsung`, statusSekarang: "✅ NYALA (True)", logs });
            }

            // 4. Kalo ga ketauan dari PATCH, baru coba GET (headers BERSIH, tanpa CSRF token)
            const getHeaders = { ...baseHeaders }; // sengaja TANPA X-CSRF-TOKEN
            delete getHeaders['Content-Type']; // GET ga perlu Content-Type juga

            const cek = await axios.get(targetUrl, { headers: getHeaders, validateStatus: () => true });
            logs.push(`[INFO] Status GET: ${cek.status}`);
            logs.push(`[INFO] Response GET mentah: ${JSON.stringify(cek.data)}`);

            const data = cek.data;
            if (data?.errors) {
                return res.status(400).json({
                    success: false,
                    message: `PATCH status ${response.status} tapi GET verifikasi ditolak: ${data.errors[0]?.message}. Kemungkinan setting udah kesimpen (liat Response PATCH mentah di atas), GET-nya doang yang beda izin.`,
                    statusSekarang: "⚠️ TIDAK BISA DIVERIFIKASI (tapi PATCH sempat 200)",
                    logs
                });
            }

            const isAktif =
                data?.permissions?.IsThirdPartyAssetAllowed ||
                data?.permissions?.isThirdPartyAssetAllowed ||
                data?.IsThirdPartyAssetAllowed ||
                data?.isThirdPartyAssetAllowed;

            if (isAktif) {
                return res.json({ success: true, message: `🔥 NYALA (True)`, statusSekarang: "✅ NYALA (True)", logs });
            } else {
                return res.status(400).json({ success: false, message: `200 OK tapi False.`, statusSekarang: "❌ MATI (False)", logs });
            }
        } catch (err) {
             return res.status(500).json({ success: false, message: "Gagal nembak PATCH.", details: err.message, logs });
        }

    } catch (error) {
        res.status(500).json({ success: false, message: 'Sistem Error.', details: error.message });
    }
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`Server berjalan di port ${PORT}`));
