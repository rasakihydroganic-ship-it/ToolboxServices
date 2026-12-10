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
        const headers = {
            'Cookie': `.ROBLOSECURITY=${cookie}`,
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Origin': 'https://create.roblox.com',
            'Referer': 'https://create.roblox.com/'
        };

        // 1. Dapetin Universe ID (Pake try-catch biar ga crash)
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

        // FIX: field asli yang diterima PATCH itu TOP-LEVEL camelCase,
        // bukan nested di dalam "permissions" (itu cuma bentuk response GET).
        // Kirim dua-duanya biar ke-cover kalau ternyata backend masih nerima salah satu bentuk lama.
        const payload = {
            isThirdPartyAssetAllowed: true,
            permissions: { IsThirdPartyAssetAllowed: true }
        };
        let logs = [];

        // 2. Pancing Token (Pake validateStatus biar ga error 403)
        let csrfToken = "";
        try {
            const probe = await axios.patch(targetUrl, payload, {
                headers,
                validateStatus: () => true // JANGAN CRASH KALAU 403
            });

            if (probe.headers['x-csrf-token']) {
                csrfToken = probe.headers['x-csrf-token'];
                headers['X-CSRF-TOKEN'] = csrfToken;
                logs.push(`[✓] Token didapat: ${csrfToken.substring(0, 8)}...`);
            } else {
                logs.push(`[!] Roblox ga ngasih token. Mungkin IP Proxy dicurigai.`);
            }
        } catch (e) {
            logs.push(`[!] Gagal nembak pancingan: ${e.message}`);
        }

        // 3. Tembak Beneran
        try {
            const response = await axios.patch(targetUrl, payload, {
                headers,
                validateStatus: () => true
            });

            logs.push(`[INFO] Status Tembakan: ${response.status}`);
            logs.push(`[INFO] Payload dikirim: ${JSON.stringify(payload)}`);

            if (response.status === 200) {
                logs.push(`[✓] PATCH 200 OK via Proxy.`);

                // 4. Cek Status
                const cek = await axios.get(targetUrl, { headers, validateStatus: () => true });
                const data = cek.data;
                const isAktif =
                    data?.permissions?.IsThirdPartyAssetAllowed ||
                    data?.permissions?.isThirdPartyAssetAllowed ||
                    data?.IsThirdPartyAssetAllowed ||
                    data?.isThirdPartyAssetAllowed;

                logs.push(`[INFO] Response GET mentah: ${JSON.stringify(data)}`);

                if (isAktif) {
                    return res.json({ success: true, message: `🔥 NYALA (True)`, statusSekarang: "✅ NYALA (True)", logs });
                } else {
                    return res.status(400).json({ success: false, message: `200 OK tapi False (PHP Roblox).`, statusSekarang: "❌ MATI (False)", logs });
                }
            } else {
                // Kalo 403 lagi, kita kasih tau pesannya
                let errMsg = response.data?.errors?.[0]?.message || "Forbidden";
                return res.status(400).json({ success: false, message: `Ditolak Roblox (${response.status}): ${errMsg}`, statusSekarang: "❌ MATI (False)", logs });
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
