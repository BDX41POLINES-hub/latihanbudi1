# Monitoring Pekerjaan PLN UP3 Kudus

Dashboard statis untuk mencatat dan memantau pekerjaan distribusi PLN UP3 Kudus.

## Fitur

- Tambah, ubah, hapus, dan cari pekerjaan berdasarkan ULP atau status.
- Dashboard dan rekap diperbarui otomatis dari data pekerjaan.
- Filter laporan berdasarkan periode, ULP, dan status, lalu unduh sebagai CSV.
- Ganti nama pengguna, unduh cadangan JSON, dan pulihkan data dari cadangan.

## Penyimpanan

Tanpa koneksi Google Sheets, data disimpan di `localStorage` browser dan hanya tersedia pada perangkat tersebut. Untuk berbagi data antar komputer, hubungkan aplikasi ke Google Sheets melalui **Pengaturan → Database Google Sheets**.

### Menyiapkan Google Sheets

1. Buat atau pilih Google Spreadsheet dan pastikan akun yang dipakai memiliki akses **Editor**.
2. Di [Google Cloud Console](https://console.cloud.google.com/), buat project dan aktifkan **Google Sheets API**.
3. Siapkan layar persetujuan OAuth. Jika aplikasi berstatus pengujian, tambahkan akun Google yang akan dipakai sebagai pengguna uji.
4. Buat OAuth Client ID bertipe **Web application**. Tambahkan origin GitHub Pages aplikasi pada **Authorized JavaScript origins** (contoh: `https://nama-akun.github.io`, tanpa path). Untuk pengujian lokal gunakan origin localhost; membuka `Index.html` langsung sebagai `file://` tidak mendukung OAuth.
5. Pada setiap komputer, buka **Pengaturan → Database Google Sheets**. ID spreadsheet yang diberikan pemilik aplikasi sudah terisi; masukkan OAuth Client ID, lalu pilih **Simpan Koneksi**. Jika memakai spreadsheet lain, ganti ID yang terisi.
6. Pilih **Sinkron** untuk memuat data spreadsheet. Jika tab `Pekerjaan` belum ada, aplikasi akan membuatnya dengan kolom `ID`, `Nama Pekerjaan`, `ULP`, `Tanggal`, dan `Status`. Ketika spreadsheet kosong tetapi browser memiliki data, aplikasi meminta konfirmasi sebelum mengirim data lokal.

Spreadsheet menjadi sumber data bersama. Tambah, ubah, dan hapus pekerjaan akan dikirim ke spreadsheet; tombol **Sinkron** memuat data terbaru ke browser. Tidak ada sinkronisasi otomatis di latar belakang, jadi sinkronkan sebelum mulai mengubah data di komputer lain. Jika dua orang mengubah pekerjaan yang sama pada waktu bersamaan, perubahan terakhir dapat menggantikan perubahan sebelumnya.

OAuth meminta izin untuk mengakses spreadsheet melalui akun Google. Token hanya disimpan sementara di memori halaman, sedangkan Client ID dan Spreadsheet ID disimpan di browser masing-masing. Gunakan menu **Pengaturan → Unduh Cadangan** untuk membuat salinan JSON secara berkala.

## Menjalankan

Buka `Index.html` di browser atau sajikan folder proyek melalui web server statis. `Index.html` akan mengarahkan ke halaman dashboard; menu lain tersedia di folder `pages/`.
