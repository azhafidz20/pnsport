# Backend PNS Sport — panduan aktivasi

Kode tersedia dalam repo yang sama: frontend `dist/`, API dan database `backend/`, adapter Vercel `api/index.js`. Akun Supabase/Midtrans belum dibuat dan kunci belum dipasang. Karena itu deployment default tetap **demo**. Kode ini sudah diuji lokal dengan PostgreSQL dan simulator; transaksi merchant, pengiriman email, login Google asli dan storage cloud tetap perlu diuji setelah akun tersedia.

## Yang sudah disiapkan

- Akun PNS (nama, username, email, password), verifikasi email, login Google OAuth, logout, ubah nama/password, lupa password.
- Preview publik tanpa login; login hanya untuk arsip dan unduhan. Draf GPX/pengaturan dipertahankan sementara saat redirect Google.
- QRIS dinamis Midtrans Core API Rp5.000 per pesanan, notifikasi bertanda tangan, pengecekan Get Status, serta pencocokan nomor pesanan/nominal/mata uang/transaksi. Tidak membutuhkan tambahan angka unik pada harga.
- Voucher diterbitkan admin; kode acak hanya ditampilkan sekali. Database menyimpan hash, kuota, masa aktif, penggunaan per akun dan pencabutan.
- TCX dibuat di server sebelum pembayaran untuk membekukan hasil, disimpan privat, dan baru dapat diambil setelah pembayaran/voucher sah. Unduh ulang gratis sampai 24 jam sejak pembayaran pertama; notifikasi ulang tidak memperpanjang batas.
- GPX privat dapat digunakan ulang selama satu bulan kalender sejak unggah selesai. Setelah kedaluwarsa, file tidak dapat diakses dan hanya ringkasan tersisa.
- Hapus riwayat/file, panel admin transaksi/voucher, sinkronisasi status dan pembersihan terjadwal. Catatan pembayaran/audit tetap disimpan terpisah untuk administrasi; penghapusan riwayat bukan refund.

## 1. Menjalankan kode tanpa akun layanan

Gunakan Node.js 24 dan npm. Dari root repo:

```sh
npm ci
cp backend/.env.example backend/.env
npm run dev
```

Buka `http://127.0.0.1:4173`. Default `APP_MODE=demo`: akun/voucher/QR contoh tidak memindahkan uang. Ekspor demo menggunakan API lokal, sehingga membuka `dist` dengan server statis biasa tidak lagi cukup untuk mengunduh. Preview tetap bekerja di browser.

Pengujian backend lengkap tanpa akun cloud:

```sh
npm run dev:fixtures
```

Server memakai database PostgreSQL sementara (PGlite), dua akun uji, arsip memori, serta simulator pembayaran lokal. Data hilang ketika server berhenti. Login melalui `http://127.0.0.1:4173/__fixtures/login`; konfirmasi pembayaran uji melalui `/__fixtures/checkout`. Ini bukan Google/Midtrans asli. Endpoint fixture tidak diimpor oleh fungsi Vercel dan dilarang pada lingkungan Vercel.

```sh
npm test
npm run build
```

Tes mencakup tiga jenis aktivitas, HR/cadence/elevasi, ekspor TCX, arsip demo, SQL/RLS, akses antar akun, CSRF, harga server, idempotensi, notifikasi palsu/ulang, benturan voucher/QR, kegagalan storage dan batas kedaluwarsa. Pengujian lokal tidak menggantikan acceptance test akun cloud.

## 2. Buat proyek Supabase

1. Buat proyek Supabase baru; pilih region dekat pengguna. Simpan password database di pengelola password, bukan kode/chat.
2. Jalankan **sekali** `backend/migrations/001_initial.sql` melalui SQL Editor sebagai pemilik database. Migrasi bersifat transactional, bukan skrip yang diulang pada database terisi.
3. Pastikan tabel profiles, routes, orders, payments, vouchers, voucher_redemptions, admin_users, audit_events, api_rate_limits ada. Bucket `pns-gpx` dan `pns-tcx` harus **private**.
4. Ambil Project URL, anon key (atau publishable key yang kompatibel), dan server-only service_role key dari pengaturan proyek. Service role hanya untuk environment server. Jangan memakai prefix publik/framework untuk kunci server.
5. Di Authentication, aktifkan Email dan **Confirm email**. Atur password minimal 10 karakter, pengiriman SMTP produksi dan batas pengiriman yang sesuai. Gunakan email aktif; tidak ada akun demo yang otomatis menjadi akun cloud.
6. URL Configuration: Site URL `https://pnsport.web.id`; allowlist `https://pnsport.web.id/api/v1/auth/callback` dan callback recovery bila diperlukan. Untuk sandbox gunakan domain staging dan proyek terpisah. Hindari wildcard domain produksi.

### Template verifikasi dan pemulihan email — wajib

Auth memakai cookie HttpOnly pada server. Ubah tautan email bawaan supaya token ditukar oleh server, termasuk ketika email dibuka pada perangkat berbeda.

Confirm signup:

```html
<a href="{{ .SiteURL }}/api/v1/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email">Verifikasi akun PNS</a>
```

Reset password:

```html
<a href="{{ .SiteURL }}/api/v1/auth/confirm?token_hash={{ .TokenHash }}&amp;type=recovery">Atur ulang password PNS</a>
```

Jangan mengganti template recovery dengan redirect biasa `?recovery=1`: parameter URL saja tidak memberi hak mengganti password. Server baru memberi bukti recovery bertanda tangan setelah `verifyOtp` berhasil; berlaku 15 menit. Pengguna Google yang belum mempunyai password dapat memakai lupa password untuk membuatnya. Uji email verifikasi, tautan kedaluwarsa dan pemulihan pada browser berbeda. Ketersediaan SMTP/email bergantung pada konfigurasi Supabase.

## 3. Aktifkan login Google

1. Buat proyek di Google Cloud; isi OAuth consent screen, nama PNS Sport, domain, email dukungan, dan status publikasi aplikasi. Tambahkan akun penguji saat masih Testing.
2. Buat OAuth Client ID jenis Web application. Masukkan `https://pnsport.web.id` sebagai authorized origin bila diminta.
3. **Authorized redirect URI Google adalah callback Supabase**, misalnya `https://PROJECT_REF.supabase.co/auth/v1/callback`, bukan callback PNS. Salin alamat persis yang ditampilkan provider Google di Supabase.
4. Di Supabase Authentication > Providers > Google, aktifkan provider dan simpan Client ID/Client Secret. Secret Google tidak diperlukan di frontend atau repo.
5. Supabase kemudian mengembalikan pengguna ke `https://pnsport.web.id/api/v1/auth/callback`. Server menukar PKCE code dan membuat cookie HttpOnly, Secure, SameSite=Lax.
6. Uji login baru, login ulang, logout dan Google saat mengunduh sebagai tamu. Draf lokal berlaku 15 menit pada browser/tab yang sama; jika penyimpanan browser diblokir, gunakan login akun PNS tanpa redirect atau unggah ulang GPX.

## 4. Midtrans sandbox dan QRIS

1. Daftar akun merchant Midtrans. Mulai di **Sandbox**, ambil Server Key untuk Core API, dan pastikan metode QRIS tersedia untuk akun tersebut.
2. Notification URL: `https://DOMAIN-STAGING/api/v1/payments/midtrans`. Endpoint harus publik HTTPS dan tidak diblokir password deployment/firewall. Tidak membutuhkan login pengguna.
3. Masukkan kunci sandbox ke environment server. `MIDTRANS_SIGNATURE_KEY` boleh dikosongkan untuk konfigurasi yang menandatangani notifikasi dengan Server Key. Jika akun memakai kunci akses baru dengan kunci tanda tangan terpisah, isi kunci signing yang diberikan Midtrans; jangan menebaknya.
4. Aktifkan `APP_MODE=sandbox`, pasang origin dan Supabase yang sesuai, redeploy. Client Key/Snap tidak diperlukan karena integrasi menggunakan Core API server.
5. Buat pesanan di PNS, pindai/bayar **melalui simulator sandbox resmi Midtrans**, lalu pastikan status menjadi paid dan TCX terunduh. Jangan memakai uang sungguhan untuk pengujian sandbox.
6. Uji pending, settlement, expire/cancel, notifikasi berulang, halaman ditutup lalu dibuka dari profil, serta voucher ketika QRIS sudah dibayar. Panel admin dapat meminta sinkronisasi Get Status.

Setiap pesanan memiliki referensi `PNS-YYYYMMDD-UUID`. Harga tetap Rp5.000. Midtrans mengembalikan referensi dan transaction ID sehingga pembayaran banyak pelanggan dapat dicocokkan ke akun yang benar. Notifikasi tidak cukup hanya dipercaya: server memeriksa signature SHA-512 **dan** meminta status transaksi langsung ke Midtrans. Nominal harus persis 5.000 IDR. Status paid tidak berasal dari tombol browser atau unggahan bukti transfer.

QR berlaku sekitar 15 menit (mengikuti expiry penyedia). QR yang masih aktif harus ditutup/diperiksa terlebih dahulu sebelum voucher digunakan. Jika status penyedia tidak pasti, transaksi tidak dianggap lunas dan voucher tidak dikonsumsi. Pembayaran QR yang terlambat setelah voucher atau kehilangan arsip ditandai untuk pemeriksaan admin, tanpa memberi masa simpan baru berulang kali.

## 5. Environment Vercel dan deployment

Root Directory harus **root repo**, Framework Other, Node.js 24. Konfigurasi repo memasang `npm ci --omit=dev`, menjalankan `npm run build`, menyajikan `dist/` dan merutekan `/api/*` ke fungsi Node. Jangan mengunggah hanya folder `dist`. Jangan membuat rewrite semua halaman ke index.html.

Pasang nilai berikut di **Vercel > Project > Settings > Environment Variables**, lalu redeploy:

| Nama | Isi |
|---|---|
| APP_MODE | `sandbox` untuk tes, `production` setelah merchant live siap; default `demo` |
| APP_ORIGIN | Origin kanonis tepat, misalnya `https://pnsport.web.id`, tanpa slash akhir |
| SUPABASE_URL | `https://PROJECT_REF.supabase.co` |
| SUPABASE_ANON_KEY | anon/publishable key proyek |
| SUPABASE_SERVICE_ROLE_KEY | service_role server-only |
| MIDTRANS_SERVER_KEY | Server Key sesuai mode |
| MIDTRANS_SIGNATURE_KEY | Opsional, hanya bila signing key notifikasi terpisah |
| RATE_LIMIT_SECRET | String acak minimal 32 karakter |
| CRON_SECRET | String acak berbeda minimal 32 karakter |
| SUPPORT_EMAIL | Email dukungan nyata milik pengelola |

Buat masing-masing secret dengan `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` di komputer pribadi. Jangan commit `backend/.env`; contoh yang boleh dibagikan hanya `.env.example` tanpa nilai. Domain www harus redirect ke origin kanonis agar cookie dan pemeriksaan Origin konsisten. Untuk preview Vercel, gunakan environment staging yang origin-nya tepat; jangan memakai kunci live pada deploy preview.

`GET /api/v1/config` hanya memuat mode, configured, paymentsReady, harga dan origin storage publik, tanpa kunci. Mode sandbox/production yang belum lengkap menampilkan layanan belum siap dan **tidak pernah** kembali diam-diam ke QR/login demo. Menonaktifkan Midtrans tetap memungkinkan voucher jika Supabase aktif.

## 6. Admin dan voucher

Daftar/verifikasi akun PNS milik pengelola dahulu, lalu ambil UUID di Supabase Authentication. Berikan peran dari SQL Editor dengan UUID akun yang benar:

```sql
insert into public.admin_users(user_id) values ('GANTI-DENGAN-UUID-AKUN-ADMIN') on conflict do nothing;
```

Buka `/admin.html`. Halaman ini dapat mencari referensi pesanan, melihat status/indikasi masalah, menyinkronkan status Midtrans, membuat voucher, mencabut voucher dan menjalankan cleanup. Peran admin tidak dapat dibuat lewat form daftar, profile metadata atau localStorage. Tidak ada tombol untuk menganggap pembayaran lunas tanpa verifikasi.

Kode voucher ditampilkan sekali saat diterbitkan; simpan dan bagikan melalui saluran milikmu. Pilih kuota total, batas per akun, dan tanggal kedaluwarsa. Dua voucher lama `PNSCOBA5000`/`PNSSAHABAT` hanya berlaku pada mode demo; tidak otomatis diterbitkan di produksi.

## 7. Masa simpan dan pembersihan file

| Data | Akses file | Ringkasan |
|---|---|---|
| TCX lunas | Sampai tepat 24 jam dari paid_at pertama | Tetap ada sampai riwayat dihapus |
| GPX | Sampai satu bulan kalender dari uploaded_at | Tetap ada sampai riwayat dihapus |
| GPX belum selesai | Batas unggah 2 jam | Reservasi dapat dibersihkan |
| TCX belum lunas | Tidak pernah dapat diunduh; arsip dibersihkan setelah 24 jam | Pesanan tersisa untuk penelusuran |

Batas akses ditegakkan setiap permintaan server, tidak menunggu cron. URL unduh bertanda tangan berlaku maksimal 60 detik dan dipotong agar tidak melewati masa simpan. Unduhan/riwayat tidak memperpanjang TTL. Penghapusan fisik dilakukan batch dan diulang jika storage gagal. Tautan signed upload Supabase berlaku 2 jam; tombstone rute dipertahankan selama jendela tersebut agar unggahan yang terlambat tetap dibersihkan.

`vercel.json` menyediakan fallback cron harian pada 01:00 UTC (08:00 WIB), kompatibel dengan jadwal harian Hobby. **Untuk pembersihan mendekati batas file, aktifkan Supabase Cron setiap 15 menit**: enable pg_cron/pg_net, simpan dua secret di Vault sesuai komentar, lalu jalankan `backend/ops/schedule-cleanup.sql`. Jangan menjalankan dua jadwal bernama sama. Job memanggil endpoint dengan Bearer CRON_SECRET; token tidak masuk ke frontend.

Setiap job menangani maksimal 30 GPX dan 30 TCX, serta rekonsiliasi 20 transaksi pending. Untuk beban tinggi, tingkatkan frekuensi/worker dan pantau backlog/biaya sebelum menjual ke banyak pengguna. Tanpa jadwal 15 menit, file bisa tetap menempati storage sampai cleanup harian meskipun sudah tidak dapat diakses. Job tidak menghapus arsip pembayaran yang belum pasti sebelum statusnya diperiksa. Kegagalan status provider akan dicoba lagi.

Ringkasan transaksi/audit dan autentikasi memiliki retensi terpisah dari file; tetapkan kebijakan bisnis, backup dan prosedur penghapusan akun sebelum operasional. Backup penyedia juga mengikuti retensi penyedia. Fitur hapus riwayat tidak menjanjikan menghapus seluruh salinan backup seketika.

## 8. Urutan aktivasi live

1. Selesaikan Supabase, SMTP, Google OAuth dan pengujian akun.
2. Selesaikan sandbox QRIS/voucher, kepemilikan file, unduh ulang dan cleanup.
3. Siapkan kontak dukungan, kebijakan privasi/ketentuan layanan/refund yang sesuai operasional nyata; placeholder footer lama bukan halaman hukum aktif. Copy mode live menjelaskan bahwa arsip diunggah/disimpan privat, berbeda dengan demo lokal.
4. Selesaikan verifikasi merchant dan aktivasi QRIS produksi di Midtrans; gunakan Server Key live dan notifikasi domain produksi.
5. Pasang `APP_MODE=production`, origin HTTPS, secret live, dan redeploy. Mode menentukan API Midtrans sehingga kunci sandbox tidak boleh dicampur live.
6. Lakukan satu transaksi nyata milik pengelola dengan nominal yang ditentukan, cek settlement di dashboard merchant, unduhan, riwayat dan rekonsiliasi. Ini langkah manual setelah akun siap; belum dilakukan dalam implementasi ini.
7. Pantau error aman dengan requestId, webhook, job cleanup, kuota email, storage dan rate limit. Kode tidak mencatat password/token/kunci; jangan menambahkan log body auth atau URL bertanda tangan.

Rollback UI ke demo dengan APP_MODE=demo hanya untuk demonstrasi, bukan solusi saat ada pesanan live pending. Rekonsiliasikan dan tangani transaksi live dahulu. Tidak ada migrasi otomatis akun/password/riwayat localStorage lama ke Supabase.

Kontrak endpoint dan alur request: [API.md](API.md).

## Arsitektur dan batas implementasi

Backend memakai Supabase Auth, PostgreSQL/RLS dan private Storage; Midtrans menangani pembayaran, sedangkan Vercel menjalankan API. GPX diunggah langsung melalui signed upload URL agar tidak melewati batas payload fungsi. API hanya menerima metadata/settings kecil. Harga, pemilik, validasi rute, snapshot TCX, kuota voucher dan TTL ditentukan server.

Akses tabel uang/arsip hanya melalui server; fungsi perubahan status SQL tidak dapat dipanggil pengguna biasa. Harga atau status yang dikirim browser diabaikan. CSRF memakai Origin kanonis + header khusus, cookie HttpOnly dan SameSite. Rate limit berbasis database, bukan hanya memori satu instance. Fitur subscription/paket bulanan, refund otomatis, email transaksi, penghapusan akun mandiri dan worker antrean massal **belum termasuk** implementasi ini.

File TCX tetap dilabeli sebagai data sintetis PNS. Generator bukan rekaman jam asli dan tidak meminta password/akses akun Strava. Walking menggunakan ekstensi Sport="Walking" yang didukung pengimpor Strava, di luar enum Garmin TCX ketat. Tidak ada klaim pengujian unggah langsung ke Strava atau jaminan label model perangkat.

Referensi resmi: [Supabase Auth email templates](https://supabase.com/docs/guides/auth/auth-email-templates), [Supabase Google OAuth](https://supabase.com/docs/guides/auth/social-login/auth-google), [Storage signed upload](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl), [Midtrans QRIS](https://docs.midtrans.com/reference/qris), [Midtrans notifikasi](https://docs.midtrans.com/docs/https-notification-webhooks), [Midtrans Get Status](https://docs.midtrans.com/docs/get-status-api-requests), [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-json).
