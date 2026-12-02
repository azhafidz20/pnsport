# PNS — Pegawai Negeri Strava

Mengabdi untuk Pace dan Speed.

Website dengan frontend statis dan backend Node.js terpisah, mencakup halaman beranda, pilihan Lari/Jalan Kaki/Sepeda, dan generator simulasi aktivitas berbasis GPX. Tersedia 31 profil ekspor Garmin/Amazfit/COROS, dengan Amazfit Active Edge sebagai pilihan awal dan opsi tanpa perangkat.

## Menjalankan dan mengaktifkan backend

Kode backend kini ada di folder terpisah `backend/` dalam repo ini. Panduan lengkap Supabase, login Google, Midtrans QRIS, environment, admin, voucher dan retensi file: **[backend/README.md](backend/README.md)**.

Akun layanan belum disiapkan. Default tetap mode demo tanpa transaksi uang. Sandbox/production memakai autentikasi dan penyimpanan server; tidak memakai otorisasi demo untuk pembayaran nyata.

```sh
npm ci
cp backend/.env.example backend/.env
npm run dev
```

Buka http://127.0.0.1:4173. Node.js 24 diperlukan. Preview dapat dicoba tanpa login. TCX dibuat oleh API; server statis saja tidak cukup untuk mengunduh. Peta online membutuhkan internet dan memiliki fallback rute.

### Vercel

Gunakan root repo, Framework Other, Node.js 24. `vercel.json` menetapkan instalasi dependensi produksi, build check, output statis `dist`, fungsi `api/index.js`, rewrite khusus `/api/*`, serta cron harian. Tidak ada rewrite semua halaman ke index. Push main memicu deployment bila integrasi Git aktif. Pasang environment sesuai panduan backend sebelum mengaktifkan akun/pembayaran live.

## Pilihan aktivitas di Ruang Pelayanan

`pelayanan.html` kini membuka pilihan aktivitas, tanpa login. Tautan langsung: `pelayanan.html?olahraga=lari`, `?olahraga=jalan`, atau `?olahraga=sepeda`. Tombol Ganti aktivitas kembali ke pilihan awal.

| Mode | Input utama | Cadence di preview | Ekspor TCX | Contoh awal |
|---|---|---|---|---|
| Lari | Pace 3:00–20:59 /km | Total langkah/menit | Running; cadence dibagi dua | 7:25 /km, HR 158, 165 spm |
| Jalan Kaki | Pace 7:00–35:59 /km | Total langkah/menit | Walking; cadence dibagi dua | 14:00 /km, HR 110, 105 spm |
| Sepeda | Kecepatan 3–80 km/jam | Putaran pedal/menit (rpm) | Biking; cadence penuh, tanpa RunCadence | 20 km/jam, HR 135, cadence awalnya mati |

Angka awal hanya preset simulasi yang bisa diubah. Sepeda memakai kecepatan untuk statistik, grafik, tooltip, split, checkout dan riwayat; durasi tetap dihitung dari jarak/kecepatan target. Tren kecepatan positif makin cepat, negatif makin pelan. Opsi pengaruh elevasi dan HR tetap tersedia. Nilai awal lari dan hasil simulasi tanpa parameter jenis aktivitas tetap kompatibel.

Kalori jalan/sepeda memakai interpolasi MET kecepatan dari [2024 Adult Compendium: Walking](https://pacompendium.com/walking/) dan [Bicycling](https://pacompendium.com/bicycling/), berat dan durasi. Ini pendekatan simulasi pada permukaan datar, bukan prediksi fisiologis. Usia dan jenis kelamin hanya digunakan di mode lari bila rumus HR dipakai.

**Kompatibilitas jalan kaki:** contoh Zepp yang diberikan menyimpan jalan kaki sebagai Running dan cadence sekitar separuh total langkah. Generator memakai `Sport="Walking"` sesuai [pemetaan pengimpor TCX Strava](https://developers.strava.com/docs/uploads/#tcx---training-center-database-xml). Nilai Walking merupakan perluasan yang didukung Strava, di luar enum dasar skema Garmin TCX v2 (Running, Biking, Other). Pembaca TCX yang menegakkan skema Garmin secara ketat dapat menolaknya. Tidak ada klaim sudah diuji unggah langsung ke Strava. Struktur lainnya tetap mengikuti TCX v2, dan label sintetis PNS dipertahankan. Contoh sepeda Zepp memakai Biking tanpa cadence, sehingga cadence sepeda opsional dan awalnya mati.

Riwayat menyimpan jenis aktivitas dan membuka mode yang sama saat GPX dipakai ulang. Riwayat lama tanpa jenis aktivitas dibaca sebagai Lari. TCX tetap 24 jam dan GPX satu bulan kalender. File contoh pengguna hanya diperiksa lokal; tidak disertakan dalam repo publik.

## Fitur

- Beranda PNS, panduan penggunaan, dan FAQ dengan tautan membuat rute di On The Go Map.
- Tema terang/gelap dan tata letak responsif.
- Unggah GPX; atur tanggal, waktu mulai WIB, pace, variasi, dan split.
- Estimasi kalori menggunakan berat badan, usia, dan pilihan jenis kelamin; tetap dihitung tanpa HR.
- HR dan cadence opsional, dengan variasi sintetis bertahap. Saat dimatikan, data tidak disertakan dalam TCX.
- Tiga opsi terpisah, semuanya nonaktif secara default: pace mengikuti elevasi, HR mengikuti pace, dan HR mengikuti elevasi.
- Unggah rute berukuran sekitar sepertiga halaman di desktop; melebar sesuai layar pada HP.
- Detail Aktivitas, Pace & Split, Profil & Estimasi Kalori, Detak Jantung & Cadence, serta Perangkat dapat ditutup/dibuka tanpa mengubah isian.
- Perangkat memiliki panel tersendiri tepat di bawah Rute Lari, terpisah dari Detail Aktivitas.
- Penjelasan rute, perangkat, pace/split, kalori, serta HR/cadence tertutup di awal dan dapat dibuka lewat judul penjelasan. Status ketersediaan elevasi dan umpan balik HR tetap terlihat.
- Peta, split, serta grafik pace, elevasi, HR, dan cadence dengan tooltip mengikuti kursor.
- Ekspor TCX dengan kalori dan elevasi dari GPX jika tersedia.

Kalori memakai MET berdasarkan pace, berat, dan durasi jika HR dimatikan atau jenis kelamin tidak dipilih. Jika HR aktif dan jenis kelamin dipilih, estimasi memakai formula HR Keytel dengan profil pengguna. Semua angka merupakan estimasi untuk data simulasi.

Elevasi mengikuti GPX; data yang hilang tidak dibuat-buat. Nilai di antara titik GPX diinterpolasi. Total tanjakan dan turunan tidak menjembatani segmen yang terpisah.

Saat **pace mengikuti elevasi** diaktifkan, tanjakan cenderung lebih pelan dan turunan lebih cepat; pace rata-rata serta total durasi tetap sesuai input. **HR mengikuti pace** memberi respons bertahap terhadap perubahan kecepatan. **HR mengikuti elevasi** memberi pengaruh tanjakan/turunan sehingga HR dapat naik saat menanjak meski pace melambat. Kedua pengaruh HR dapat dipakai bersama atau dimatikan untuk pola HR mandiri, dengan rentang dan rata-rata tetap mengikuti pengaturan. Ini model sintetis, bukan prediksi fisiologis pengguna.

Opsi yang memerlukan elevasi dinonaktifkan jika GPX tidak memiliki data elevasi yang dapat digunakan. Pada GPX dengan elevasi sebagian, pengaruh medan hanya dihitung dalam rangkaian titik yang memiliki elevasi, tanpa menjembatani data hilang atau pergantian segmen.

## Pola HR: awal, split, dan stabil

- **HR awal** menentukan titik pertama, contoh 120 bpm. Nilainya harus di dalam batas minimum/maksimum. Contoh minimum awal kini 110 bpm agar angka awal 120 bisa dipakai.
- **Pemanasan HR** mengatur jarak transisi dari angka awal. Contoh 1 km; pada rute pendek dibatasi maksimal 30% total jarak.
- **Split HR** −30% sampai +30% mengatur arah tren dasar setelah transisi awal. Positif menaikkan tren, negatif menurunkannya, 0% relatif stabil. Nilai awal +10%.
- **Stabilkan tren mulai kilometer tertentu** menghentikan kenaikan/penurunan tren dasar pada titik pilihan, setelah pemanasan dan sebelum akhir rute. Fluktuasi kecil dan pengaruh pace/elevasi yang diaktifkan tetap bekerja.

HR awal dipertahankan saat kalibrasi rata-rata. Rata-rata seluruh aktivitas ditargetkan sesuai input tanpa melewati batas HR. Bila kombinasi angka awal, rute pendek, dan batas HR membuat target rata-rata tidak mungkin dicapai, pratinjau menampilkan hasil aktual beserta penjelasan. Pola ini adalah simulasi, bukan aturan fisiologis atau prediksi HR pengguna. Cadence, jarak, dan durasi tidak diubah oleh split HR.

## Akun, pembayaran, dan profil demo

Tombol **Buat Aktivitas Sekarang** dan **Ruang Pelayanan** langsung membuka generator publik tanpa login. Login baru diminta ketika menekan **Lanjutkan Unduh TCX**, melalui dialog di halaman yang sama. GPX, parameter dan seed tetap berada di memori halaman; TCX dibuat melalui API demo; menutup dialog login tidak mengubah pengaturan atau memulai transaksi. `login.html` menyediakan akun PNS, pendaftaran empat isian (nama, username, email, password), serta pemilih identitas **Gmail demo**. Gmail demo tidak terhubung ke Google/OAuth dan tidak meminta password Gmail.

| Username | Password awal | Email contoh |
| --- | --- | --- |
| `pelari` | `PnsDemo123!` | `pelari@example.com` |
| `sahabat` | `PnsDemo456!` | `sahabat@example.com` |

Gunakan data contoh. Akun disimpan di `localStorage`, password berupa hash PBKDF2 dengan salt, dan sesi aktif di `sessionStorage`. Profil serta riwayat belum tersinkron antargawai. Ini prototipe browser, bukan autentikasi atau kontrol pembayaran yang aman untuk produksi. Menghapus data situs menghapus akun, profil, riwayat, dan pemakaian voucher lokal.

Setelah login, setiap klik **Lanjutkan Unduh TCX** membuka pesanan baru Rp5.000 untuk snapshot aktivitas saat tombol ditekan. Login/pendaftaran dari dialog melanjutkan snapshot tersebut ke pembayaran. Tidak ada unduhan sebelum konfirmasi pembayaran/voucher. Pengguna bisa:

- Melihat salah satu dari empat QR contoh acak, lalu menekan **Simulasikan Pembayaran Berhasil**. QR hanya memuat teks demo, tidak bisa menerima uang.
- Memasukkan `PNSCOBA5000` atau `PNSSAHABAT`. Masing-masing menggantikan biaya satu unduhan, satu kali per akun demo.

Konfirmasi berhasil langsung memulai unduhan TCX dan mencatat riwayat. Voucher salah/sudah dipakai serta pembatalan tidak memulai unduhan. Satu pesanan hanya bisa dikonfirmasi sekali. Dalam mode demo tidak ada transaksi atau verifikasi pembayaran sungguhan. Penerbitan voucher server tersedia saat backend sandbox/production diaktifkan.

Tombol **Keluar** tersedia di navigasi setiap halaman saat login (di HP, buka menu navigasi), serta di halaman profil. Logout menghapus sesi aktif dan kembali ke beranda; profil dan riwayat lokal tetap tersimpan.

`profil.html` menyediakan ubah nama, ganti password akun PNS demo, logout, serta maksimal 100 ringkasan rute dan 100 unduhan terakhir per akun. Saat sudah login, rute dicatat ketika GPX berhasil diunggah; rute tamu baru ditambahkan ke akun setelah login untuk melanjutkan unduhan. Unduhan dicatat saat pembayaran/voucher demo dikonfirmasi. File GPX/TCX diarsipkan sementara di IndexedDB browser ini, dipisahkan per akun. TCX dapat diunduh ulang tanpa pembayaran tambahan selama tepat 24 jam dari konfirmasi unduhan pertama. Mengunduh ulang tidak memperpanjang batas waktu. GPX dapat dipakai ulang selama satu bulan kalender sejak unggahan awal; penggunaan ulang tidak memperpanjangnya. Tanggal akhir bulan dibatasi ke hari terakhir bulan berikutnya (misalnya 31 Januari → 28/29 Februari).

Tombol Hapus pada tiap riwayat meminta konfirmasi, lalu menghapus ringkasan serta arsip file milik riwayat itu. Menghapus rute tidak menghapus unduhan TCX, dan sebaliknya. Setelah masa simpan berakhir, akses file ditolak dan isi file dibersihkan ketika situs dibuka/riwayat dilihat atau digunakan. Ringkasan tetap tersimpan sampai dihapus atau keluar dari batas 100 riwayat. Riwayat sebelum fitur arsip ini diberi status file belum tersedia.

Uraian akun/arsip lokal di atas berlaku khusus **mode demo**. Dalam mode sandbox/production, Supabase menyimpan akun dan file privat, backend memverifikasi pembayaran/voucher, serta jadwal server membersihkan file. Lihat panduan backend untuk aktivasi dan batas operasional.

## Metadata perangkat dan artikel

Opsi **Cantumkan profil perangkat** aktif secara default. Dropdown **Merek** dan **Model perangkat** memilih salah satu dari 31 profil. Model pilihan mengisi `Creator` di TCX, chip perangkat, dan preview; berpindah merek mengingat pilihan terakhir masing-masing selama halaman terbuka. Pilihan awal tetap Amazfit Active Edge. Jika dimatikan, seluruh elemen `Creator` perangkat dihilangkan dari TCX, sementara `Author` tetap menyebut PNS sebagai pembuat data sintetis. Preview menampilkan **Tanpa perangkat**. Tidak ada penyamaran sebagai rekaman aplikasi Strava; label sumber setelah impor ditentukan Strava dan tidak dijamin menjadi “Strava App”. Namespace Garmin tetap diperlukan oleh standar TCX.

Model Garmin: Forerunner 55, 165, 255, 265, 955, 965; fēnix 7, fēnix 8 AMOLED, dan Enduro 3. Profil non-Music/ukuran standar digunakan; ini bukan katalog seluruh varian perangkat.

Model Amazfit: Active Edge, Active, Active 2 (Round), Active 2 (Square), Active Max, Bip Max, Bip 6, Bip 5, Balance 2, T-Rex 3, dan Cheetah Pro.

Model COROS: PACE 2, PACE 3, PACE 4, PACE Pro, PACE 4 Pro, APEX 2, APEX 2 Pro, APEX 4, VERTIX 2, VERTIX 2S, dan NOMAD. Nama model mengacu pada [COROS Help Center](https://support.coros.com/hc/en-us/articles/360040531051-Advanced-Running-Metrics), diperiksa 30 November 2026. TCX ProductID COROS tetap 0 karena ID pemetaan belum diverifikasi.

Garmin `ProductID` memakai enum `garmin_product` dari [Garmin FIT Python SDK, Profile 21.222.0](https://github.com/garmin/fit-python-sdk/blob/main/garmin_fit_sdk/profile.py), diperiksa 30 November 2026. Nama Amazfit mengikuti [daftar perangkat Zepp OS](https://docs.zepp.com/docs/v2/reference/related-resources/device-list/). Angka Zepp `deviceSource` bukan TCX ProductID, sehingga nilai Amazfit tetap 0 (tidak diketahui), sama seperti profil Active Edge sebelumnya. `UnitId` tetap 0, dan `Author`/catatan sintetis PNS dipertahankan.

Pilihan model memengaruhi metadata saja, bukan HR, cadence, kalori, rute, jarak, atau durasi. Model tidak dikenal ditolak, bukan diam-diam diganti menjadi perangkat lain. Alias lama `amazfit` tetap menunjuk Active Edge. Belum ada pengujian impor langsung ke Strava untuk semua model; label hasil impor mengikuti database pemetaan Strava, sesuai [dokumentasi resminya](https://developers.strava.com/docs/uploads/#device-mapping).

Pusat Informasi memuat tiga artikel publik bertanggal 30 November 2026: Fake GPS Strava, panduan unggah TCX, dan Joki Strava. Artikel disertai daftar isi, tautan terkait, canonical/metadata Article, CTA generator publik, dan rujukan. Contoh harga joki Rp2.000/km diberi konteks laporan historis 4 Juli 2024, bukan harga saat ini. Panduan impor ditujukan untuk rekaman olahraga asli; data sintetis PNS untuk pengujian/simulasi sesuai ketentuan platform tujuan.

## Struktur

```text
dist/
  index.html          # Beranda
  pelayanan.html      # Pilihan aktivitas dan tiga mode generator publik
  services.css        # Menu Lari/Jalan Kaki/Sepeda
  login.html          # Login PNS/Gmail demo dan pendaftaran
  profil.html         # Pengaturan akun dan riwayat (memerlukan sesi)
  informasi.html      # Indeks tiga artikel
  artikel-*.html      # Artikel, daftar isi, referensi, dan tautan terkait
  articles.css        # Tata letak editorial responsif
  archive.js          # Arsip IndexedDB sementara: TCX 24 jam, GPX 1 bulan
  portal.js           # Pemilih mode akun/pembayaran dari konfigurasi server
  portal-demo.js      # Akun/arsip lokal untuk demonstrasi
  portal-live.js      # Login nyata, checkout dan arsip API
  activity-core.js    # Parser dan simulasi bersama frontend/backend
  portal.css          # Halaman akun dan dialog pembayaran
  app.js              # Formulir, preview dan grafik; ekspor melalui backend
  site.js             # Tema beranda dan navigasi
  site.css            # Identitas visual dan beranda
  tool.css            # Formulir generator
  preview.css         # Preview dan tooltip
  assets/             # Identitas visual PNS
backend/              # Auth, pembayaran, storage, SQL, cron, tes dan panduan
api/index.js          # Adapter Vercel
tests/                # Pengujian logika dan rute sintetis
```

## Pemeriksaan

```sh
node --check dist/app.js
node --check dist/site.js
node tests/smoke.cjs
node tests/portal.cjs
node tests/hr-pattern.cjs
node tests/device-profiles.cjs
node tests/activities.cjs
npm ci --ignore-scripts
node tests/archive.cjs
```

Pengujian mencakup semua kombinasi sensor, delapan kombinasi opsi hubungan pace/HR/elevasi, durasi dan jarak yang tetap, estimasi kalori, elevasi lengkap/hilang/sebagian, endpoint dan split parsial, variasi HR/cadence, serta metadata TCX. Fixture GPX bersifat sintetis. Ekspor lari/sepeda diperiksa terhadap skema resmi TrainingCenterDatabase v2. Walking memakai perluasan tipe yang didukung Strava seperti dijelaskan di atas; selain enum itu, strukturnya diperiksa terhadap skema yang sama. Ekstensi mengikuti ActivityExtension v2.

## Catatan

Preview dihitung di browser. Saat ekspor demo, GPX dan pengaturan dikirim sementara ke API untuk membuat TCX, tanpa diarsipkan ke cloud. Ringkasan rute dan unduhan disimpan lokal untuk riwayat akun demo. Leaflet dan OpenStreetMap digunakan untuk peta online. Hasil TCX berupa simulasi, bukan rekaman perangkat nyata. Tampilan dan perhitungan setelah diimpor ke layanan lain dapat berbeda; impor langsung ke Strava atau Zepp belum diuji. Namespace `garmin.com/xmlschemas` adalah bagian standar TCX, bukan pilihan perangkat Garmin.

## Referensi estimasi

- https://pacompendium.com/running/
- https://pubmed.ncbi.nlm.nih.gov/15966347/
