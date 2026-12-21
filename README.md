# Monitoring Pekerjaan PLN UP3 Kudus

Dashboard statis untuk mencatat dan memantau pekerjaan distribusi PLN UP3 Kudus.

## Fitur

- Tambah, ubah, hapus, dan cari pekerjaan berdasarkan ULP atau status.
- Dashboard dan rekap diperbarui otomatis dari data pekerjaan.
- Filter laporan berdasarkan periode, ULP, dan status, lalu unduh sebagai CSV.
- Ganti nama pengguna, unduh cadangan JSON, dan pulihkan data dari cadangan.

## Penyimpanan

Data disimpan di `localStorage` browser pada perangkat yang digunakan. Data tidak tersinkron otomatis ke perangkat lain atau server. Gunakan menu **Pengaturan → Unduh Cadangan** untuk menyimpan salinan data.

## Menjalankan

Buka `Index.html` di browser atau sajikan folder proyek melalui web server statis. `Index.html` akan mengarahkan ke halaman dashboard; menu lain tersedia di folder `pages/`.
