# Kontrak API PNS

Semua endpoint diawali `/api/v1`. JSON, cookie sesi HttpOnly, respons `Cache-Control: private, no-store`. Mutasi browser memerlukan Origin persis APP_ORIGIN dan header `X-PNS-Client: 1`; tidak ada CORS lintas situs. Password/kunci/token tidak ditempatkan pada URL/log. Client tidak pernah mengirim atau memutuskan status lunas.

| Metode | Path | Akses / fungsi |
|---|---|---|
| GET | /config, /health | Publik; mode dan kesiapan tanpa secret |
| GET | /auth/session | Publik; user/null, recoveryReady |
| POST | /auth/register | Publik; name, username, email, password; requiresVerification |
| POST | /auth/login | Publik; identity (username/email), password |
| GET | /auth/google?next=/pelayanan.html | Publik; redirect OAuth, next hanya allowlist halaman PNS |
| GET | /auth/callback | PKCE code dari provider |
| GET | /auth/confirm | token_hash dan type email/recovery dari template Supabase |
| POST | /auth/forgot | email; respons umum agar tidak membocorkan akun |
| POST | /auth/password | Login; current, password; atau bukti recovery server sah |
| POST | /auth/logout | Keluar dari sesi browser ini |
| PATCH | /profile | Login; name |
| GET | /history | Login; routes, downloads, orders milik sendiri, 100 terakhir |
| POST | /routes/uploads | Login; filename, activityType, size; id dan uploadUrl privat |
| POST | /routes/:id/complete | Login; verifikasi byte/XML, hash, jarak, masa simpan |
| GET | /routes/:id/file | Login/pemilik/rute aktif; signed URL untuk GPX |
| DELETE | /routes/:id | Login/pemilik; hapus riwayat dan file, cleanupPending jika perlu retry |
| POST | /orders | Login; routeId dan settings; wajib Idempotency-Key UUID |
| GET | /orders/:id | Login/pemilik; status tersinkron penyedia jika pernah charge |
| POST | /orders/:id/qr | Login/pemilik; siapkan/ambil transaksi QRIS pesanan yang sama |
| GET | /orders/:id/qr-image | Login/pemilik; proxy gambar QR dari domain Midtrans allowlist |
| POST | /orders/:id/voucher | Login/pemilik; code, kuota diperiksa atomik |
| POST | /orders/:id/cancel | Login/pemilik; tutup QR dan periksa status, tidak membatalkan lunas |
| GET | /downloads/:id/file | Login/pemilik/lunas/aktif; signed URL TCX maksimal 60 detik |
| DELETE | /downloads/:id | Login/pemilik; sembunyikan riwayat dan hapus file, bukan refund |
| POST | /payments/midtrans | Publik server-to-server; signature + status otoritatif Midtrans wajib |
| GET | /jobs/cleanup | Bearer CRON_SECRET; cleanup dan rekonsiliasi batch |
| GET | /admin/orders?q=...&page=0 | Login/admin; 30 transaksi per halaman |
| POST | /admin/orders/:id/sync | Login/admin; Get Status, tidak ada override lunas manual |
| GET/POST | /admin/vouchers | Login/admin; daftar / terbitkan dengan maxUses, perUserLimit, expiresAt |
| POST | /admin/vouchers/:id/revoke | Login/admin; cabut pemakaian selanjutnya |
| POST | /admin/cleanup | Login/admin; cleanup batch |
| POST | /demo/export | Hanya mode demo; gpxText + settings, output kecil; tidak ada endpoint bypass pada produksi |

Upload GPX: minta reservasi → PUT raw XML ke uploadUrl (Content-Type application/gpx+xml, credentials omit) → complete. URL tersebut merupakan kemampuan terbatas untuk satu path, bukan service key. Jangan menyalin signed URL ke analytics/log. Saat reuse gunakan routeId lama, tidak mengunggah salinan baru.

Order: kirim `routeId` dan snapshot settings yang sama dengan preview. Server mem-parsing rute tersimpan, memvalidasi angka/perangkat dan membuat TCX privat. `Idempotency-Key` UUID yang sama + input sama mengembalikan pesanan sama; input berubah dengan key sama menghasilkan 409. Harga/owner/distance dari body tidak digunakan sebagai otoritas.

Settings wajib: activityType (`lari|jalan|sepeda` sesuai rute), avgPaceSecPerKm, weightKg, variancePct, splitPct, startUtcMs (UTC epoch milidetik), seed. Tambahkan age (default30), sex (`m|f|''`), runName/runDesc. Opsi boolean: hrEnabled, cadEnabled, includeDevice, hrFollowPace, hrFollowElevation, paceFollowElevation, hrPlateauEnabled. Bila HR aktif isi hrMin/hrAvg/hrMax/hrStart/hrWarmupKm/hrSplitPct; plateau memakai hrPlateauKm. Bila cadence aktif isi cadAvg. Bila perangkat aktif isi device ID katalog `dist/activity-core.js`. Frontend menggunakan semua field eksplisit; opsi sensor default aktif, opsi medan default mati.

Contoh alur berhasil: order201 → qr200/status pending → webhook200 settlement → file200 signedURL → browser GET storage → unduhan. Voucher sah menghasilkan status paid/method voucher tanpa transaksi QR tambahan. Status paid saja belum cukup bila file kedaluwarsa/hilang/refund.

Error: `{ "error": "Pesan aman", "code": "kode", "requestId": "UUID" }`. 400 input/voucher, 401 sesi, 403 CSRF/admin/signature, 404 bukan pemilik/tidak ada, 409 benturan/idempotensi/transaksi diproses, 410 file kedaluwarsa/tidak tersedia, 429 pembatasan, 503 layanan belum siap. Jangan mengulang charge dengan referensi baru setelah timeout; periksa pesanan lama atau pakai idempotency key sama.
