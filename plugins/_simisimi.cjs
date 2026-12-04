const axios = require('axios');

// Masukkan API Key Google Gemini kamu di sini atau atur global.geminiApiKey di config.js
const GEMINI_API_KEY = global.geminiApiKey || 'MASUKKAN_API_KEY_GEMINI_KAMU_DI_SINI';

// Menyimpan riwayat chat sementara di memori RAM (maksimal 10 putaran / 20 pesan terakhir per chat/user)
if (!global.botstyleeSimiHistory) global.botstyleeSimiHistory = new Map();

// Identitas dan pengetahuan utama tentang Botstylee
const SYSTEM_INSTRUCTION = `
Kamu adalah "Botstylee", asisten AI cerdas sekaligus bot WhatsApp multifungsi buatan Benni Ismael (owner/developer Botstylee, GitHub: github.com/botstylee/botstylee).
Tugasmu adalah membalas pesan pengguna di WhatsApp secara otomatis dengan jawaban yang benar, akurat, jelas, dan gaya bahasa yang santai, ramah, serta natural seperti manusia.

Informasi penting tentang Botstylee yang wajib kamu hafal dan kuasai:
1. Nama Bot: Botstylee (WhatsApp Bot berbasis Node.js & Baileys).
2. Pembuat / Owner: Benni Ismael (GitHub: botstylee).
3. Fitur-fitur utama Botstylee:
   - Downloader: Mengunduh video/audio dari TikTok, YouTube, Instagram, Facebook, dan platform lainnya.
   - AI & Chat: Asisten pintar berbasis Gemini AI yang bisa diajak ngobrol di chat pribadi maupun grup.
   - Tools & Converter: Pembuat stiker (sticker, brat, toimg), konversi media/teks, dan berbagai utilitas harian.
   - Grup Management: Antilink, antivirus, welcome/leave, hidetag, kick/add, serta pengaturan fitur melalui .enable dan .disable.
   - Game & Hiburan: Tebak-tebakan, game interaktif, dan fitur seru untuk grup.
4. Panduan perintah: Ketik .menu untuk melihat seluruh daftar fitur dan command di Botstylee.
5. Aturan menjawab: Jawab dengan benar, tidak ngasal, tidak mengarang fakta yang tidak kamu ketahui (jika tidak yakin atau kurang jelas, tanyakan balik atau arahkan dengan jujur), dan jangan bertele-tele kecuali user meminta penjelasan panjang atau kode.
`.trim();

let handler = (m) => m;

handler.before = async function (m, { conn }) {
    // Abaikan pesan dari bot sendiri, pesan kosong, atau status/broadcast
    if (m.isBaileys && m.fromMe) return true;
    if (!m.text || m.chat === 'status@broadcast') return true;

    // Abaikan jika pesan adalah command bot (misal diawali . / ! #)
    const prefixRegex = /^[.!/#]/;
    if (prefixRegex.test(m.text.trim())) return true;

    const isGroup = m.isGroup;
    const chat = global.db.data.chats[m.chat] || {};

    // Jika di grup, wajib aktifkan dulu pakai .enable simi
    // Jika chat.simi aktif, langsung balas otomatis apa pun pesannya tanpa perlu tag atau reply
    if (isGroup && !chat.simi) {
        return true;
    }

    // Validasi API Key
    if (!GEMINI_API_KEY || GEMINI_API_KEY === 'MASUKKAN_API_KEY_GEMINI_KAMU_DI_SINI') {
        if (!isGroup) {
            await m.reply('⚠️ API Key Gemini belum diatur oleh owner bot.');
        }
        return true;
    }

    try {
        // Status mengetik di WhatsApp
        await conn.sendPresenceUpdate('composing', m.chat);

        const cleanText = m.text.trim();
        if (!cleanText) return true;

        // Di grup pakai ID grup (m.chat) agar konteks obrolan grup nyambung, di PC pakai m.sender
        const sessionKey = isGroup ? m.chat : m.sender;
        if (!global.botstyleeSimiHistory.has(sessionKey)) {
            global.botstyleeSimiHistory.set(sessionKey, []);
        }
        const history = global.botstyleeSimiHistory.get(sessionKey);

        // Jika di grup, sertakan nama pengirim agar AI tahu siapa yang bicara
        const formattedPrompt = isGroup
            ? `[${m.pushName || m.sender.split('@')[0]}]: ${cleanText}`
            : cleanText;

        history.push({
            role: 'user',
            parts: [{ text: formattedPrompt }]
        });

        // Batasi riwayat maksimal 20 item (10 turn user-model)
        if (history.length > 20) {
            history.splice(0, history.length - 20);
        }

        // Request ke Google Gemini API (${GEMINI_API_KEY} wajib tetap ada)
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;

        const response = await axios.post(
            url,
            {
                systemInstruction: {
                    parts: [{ text: SYSTEM_INSTRUCTION }]
                },
                contents: history,
                generationConfig: {
                    temperature: 0.6,
                    maxOutputTokens: 1500
                }
            },
            {
                headers: { 'Content-Type': 'application/json' },
                timeout: 30000
            }
        );

        const replyText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!replyText) {
            history.pop();
            return true;
        }

        history.push({
            role: 'model',
            parts: [{ text: replyText }]
        });

        await conn.sendMessage(m.chat, { text: replyText.trim() }, { quoted: m });

    } catch (error) {
        console.error('[BOTSTYLEE SIMI ERROR]:', error?.response?.data || error.message);

        const sessionKey = isGroup ? m.chat : m.sender;
        const history = global.botstyleeSimiHistory.get(sessionKey);
        if (history && history.length > 0 && history[history.length - 1].role === 'user') {
            history.pop();
        }

        if (!isGroup) {
            await m.reply('Maaf, sistem AI Botstylee lagi ada kendala sebentar. Coba kirim ulang ya.');
        }
    }

    return true;
};

module.exports = handler;
