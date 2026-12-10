const express = require('express');
const axios = require('axios');
const path = require('path');
const FormData = require('form-data'); 

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/custom-bypass', async (req, res) => {
    const { cookie, placeId } = req.body;

    if (!cookie || !placeId) {
        return res.status(400).json({ success: false, message: 'Cookie dan Place ID wajib diisi.' });
    }

    try {
        // 1. Dapetin Universe ID
        const uniRes = await axios.get(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`);
        const universeId = uniRes.data.universeId;
        const configUrl = `https://develop.roblox.com/v2/universes/${universeId}/configuration`;

        let logs = [];

        // 2. Headers Spoofing
        let headers = {
            'Cookie': `.ROBLOSECURITY=${cookie}`,
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Origin': 'https://create.roblox.com',
            'Referer': `https://create.roblox.com/dashboard/creations/experiences/${placeId}/configure`,
            'X-Forwarded-For': '127.0.0.1',
            'X-Real-IP': '127.0.0.1'
        };

        // 3. Pancing CSRF Token
        let csrfToken = "";
        try {
            const probe = await axios.patch(configUrl, {}, { headers, validateStatus: (s) => s === 403 || s === 200 });
            if (probe.headers['x-csrf-token']) {
                csrfToken = probe.headers['x-csrf-token'];
                headers['X-CSRF-TOKEN'] = csrfToken;
                logs.push(`[✓] Token didapat.`);
            }
        } catch (e) {
            logs.push(`[!] Gagal pancing token: ${e.message}`);
        }

        // 4. Tembak pakai Multipart Form-Data (Trik Terakhir)
        logs.push(`[COBA] Tembak pakai Multipart Form-Data...`);
        const form = new FormData();
        form.append('permissions[IsThirdPartyAssetAllowed]', 'true');
        form.append('IsThirdPartyAssetAllowed', 'true');

        const multipartHeaders = { ...headers, ...form.getHeaders() };
        const response = await axios.patch(configUrl, form, { headers: multipartHeaders, validateStatus: (s) => s < 500 });

        if (response.status === 200) {
            logs.push(`[✓] PATCH 200 OK.`);
            
            // 5. Cek Verifikasi
            const cek = await axios.get(configUrl, { headers });
            const isAktif = cek.data.permissions?.IsThirdPartyAssetAllowed || cek.data.IsThirdPartyAssetAllowed;
            
            if (isAktif) {
                return res.json({ success: true, message: `🔥 NYALA (True)`, statusSekarang: "✅ NYALA (True)", logs });
            } else {
                return res.status(400).json({ success: false, message: `200 OK tapi False (PHP Roblox).`, statusSekarang: "❌ MATI (False)", logs });
            }
        } else {
            return res.status(400).json({ success: false, message: `Gagal. Status: ${response.status}`, statusSekarang: "❌ MATI (False)", logs });
        }

    } catch (error) {
        res.status(500).json({ success: false, message: 'Sistem Error.', details: error.message });
    }
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`Server berjalan di port ${PORT}`));
