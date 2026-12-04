# Aether Gesture

Pengalaman visual interaktif berbasis web dengan deteksi gestur dua tangan secara real-time melalui webcam, tanpa overlay rangka atau garis pelacakan di tampilan kamera. Aplikasi berjalan di desktop, tablet, dan ponsel melalui browser modern.

## Fitur Utama

- **Tampilan Kamera Bersih**: Feed kamera cermin (mirrored) tanpa garis landmark, kotak deteksi, atau titik pelacakan di layar.
- **Pelacakan AI Lokal di Browser**: Menggunakan MediaPipe Tasks Vision (`public/models/hand_landmarker.task` dan `public/wasm/`) sehingga deteksi berjalan langsung di perangkat tanpa mengirim video ke server.
- **Tiga Efek Visual Sinematik**:
  - **Double Thumbs Down (Dua Jempol ke Bawah)**: Hujan atmosferik multi-lapis dengan kabut lembut, percikan bawah layar, dan tetesan air di lensa.
  - **Heart Hands (Dua Tangan Membentuk Hati)**: Hati 3D reflektif (Three.js WebGL) yang muncul dari ruang tengah di antara kedua tangan dan memancarkan hati-hati kecil yang tumbuh menyebar.
  - **Double Rock-On (Dua Tangan Pose Rock-On)**: Sorot lampu disko lembut dengan partikel bokeh yang tetap menjaga wajah terlihat jelas di kamera.
- **Kontrol Responsif Mobile & Desktop**: Dock kontrol di bagian bawah yang dapat disembunyikan, tombol ganti kamera depan/belakang, serta pratinjau manual dan interaksi sentuh/geser untuk memposisikan hati 3D.

---

## Prasyarat

- **Node.js** versi `20` atau lebih baru
- **npm** (bawaan Node.js) atau `bun`
- **Browser modern** dengan dukungan WebGL dan WebRTC kamera (Chrome, Edge, Safari, atau Firefox terbaru)
- **Webcam / Kamera perangkat** (opsional; efek tetap bisa dicoba secara manual lewat kontrol dock tanpa kamera)

---

## Cara Menjalankan di Local

### 1. Masuk ke Direktori Proyek

```bash
cd nama-folder-proyek
```

### 2. Install Dependencies

```bash
npm install
```

*(Atau jika menggunakan Bun: `bun install`)*

### 3. Konfigurasi Environment (Opsional)

Seluruh pelacakan tangan MediaPipe dan efek visual Three.js/Canvas berjalan **100% secara lokal di browser**, sehingga tidak memerlukan API key eksternal untuk menjalankan fitur utama.

Jika ingin menyalin template environment yang tersedia:

```bash
cp .env.example .env.local
```

### 4. Jalankan Development Server

```bash
npm run dev
```

Buka browser dan kunjungi:

```text
http://localhost:3000
```

### 5. Jalankan Mode Produksi (Opsional)

```bash
npm run build
npm run start
```

Lalu buka `http://localhost:3000`.

---

## Pengujian & Pemeriksaan Kode

- **Jalankan unit test pengenalan gestur**:

  ```bash
  npx tsx --test lib/gestureRecognition.test.ts
  ```

- **Jalankan linter**:

  ```bash
  npm run lint
  ```

---

## Cara Menggunakan Gestur

1. Klik tombol **Enable Camera** / **Start Camera** dan izinkan akses kamera pada browser.
2. Pastikan kedua tangan terlihat cukup jelas di depan kamera:
   - **Double Thumbs Down**: Arahkan kedua jempol ke bawah secara bersamaan untuk memicu efek **Hujan**.
   - **Heart Hands**: Bentuk siluet hati menggunakan ibu jari dan jari telunjuk kedua tangan untuk memunculkan **Hati 3D** di tengah rongga tangan.
   - **Double Rock-On**: Angkat kedua tangan dengan jari telunjuk dan kelingking terangkat (jari tengah & manis terlipat) untuk mengaktifkan lampu **Disco**.
3. Anda juga dapat memilih **Rain**, **3D Heart**, **Disco**, atau **Reset** langsung dari dock kontrol di bagian bawah layar. Pada mode **3D Heart** manual, sentuh atau seret layar untuk memindahkan posisi hati.

---

## Mengakses dari HP / Tablet di Jaringan Lokal (LAN)

Browser mobile **mewajibkan HTTPS** agar akses kamera (`getUserMedia`) diizinkan saat membuka lewat IP lokal (selain `localhost`).

Jika ingin mencoba kamera langsung di HP lewat Wi-Fi lokal, gunakan salah satu cara berikut:
- Jalankan tunnel HTTPS (misalnya `ngrok http 3000` atau `cloudflared tunnel --url http://localhost:3000`) lalu buka URL `https://...` tersebut di HP.
- Atau gunakan fitur port-forwarding USB pada Chrome DevTools (`chrome://inspect/#devices`) agar HP dapat mengakses `http://localhost:3000` secara langsung.

---

## Pemecahan Masalah Umum

- **Kamera tidak muncul / ditolak**: Pastikan tidak ada aplikasi lain (Zoom, OBS, Google Meet) yang sedang memakai webcam, lalu periksa izin kamera di ikon gembok/pengaturan situs pada address bar browser.
- **Model pelacakan tangan gagal dimuat**: Pastikan folder `public/models/hand_landmarker.task` dan `public/wasm/` tersedia dan tidak terblokir oleh ekstensi browser.
- **Efek terasa berat di laptop lama**: Tutup tab browser berat lainnya dan pastikan akselerasi perangkat keras (Hardware Acceleration) aktif di pengaturan browser.
