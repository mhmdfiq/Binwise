BINWISE | Smart Dustbin | BERV3415

Cara cuba tanpa ESP32
1. Extract semua kandungan ZIP ke dalam satu folder.
2. Buka index.html menggunakan Chrome atau Edge. Pastikan folder vendor kekal.
3. Label Demo data menandakan bacaan simulasi. Tukar threshold daripada 90
   kepada 60 dan tekan Apply untuk melihat amaran pada bacaan 68%.
   Pulihkan ke 90 untuk contoh keadaan normal. Tiada arahan dihantar.
4. Klik History untuk semak jadual, atau Export CSV untuk semua data mod aktif.
   Jangan gunakan bacaan demo sebagai keputusan ujian sebenar.

Cara guna dengan ESP32 dan EMQX Cloud
1. Gunakan firmware SmartBinCloud.ino yang disediakan sebelum ini.
2. Klik Connect MQTT. Masukkan Address dari Overview EMQX Serverless,
   contohnya abc.emqxsl.com tanpa https://, port atau /mqtt.
   Gunakan dashboard_dustbin dan kata laluan MQTT akaun dashboard.
   Jangan letak password, secrets.h atau fail firmware dalam laman web.
3. Tekan Connect. Tunggu bacaan dari ESP32. MQTT connected sahaja belum
   mengesahkan data diterima. Label Live muncul apabila data sensor sah masuk.
4. Untuk putuskan sambungan klik MQTT connected / MQTT settings, kemudian
   Use demo data. Setiap kali halaman dibuka semula, ia bermula dalam demo.
5. Jika tiada data, semak firmware, akaun, permission dan rangkaian.
   Broker perlu menyokong wss://HOST:8084/mqtt. Folder vendor mengandungi MQTT.js.
   Dashboard subscribe dustbin/data/sensors, dustbin/data/status, dustbin/data/alert.
   Keadaan amaran ditentukan dari JSON sensors untuk elak amaran lama.
   Jika tiada sampel baharu selama 16 saat, angka langsung dikosongkan.
   Threshold dihantar ke dustbin/cmd/threshold sebagai integer 10–100.
   Pengesahan berdasarkan limit dalam bacaan seterusnya. Tetapan kembali ke
   90% selepas ESP32 reset. Histeresis 5 mata peratusan.
   Lid command menunjukkan arahan servo, bukan pengesahan kedudukan fizikal.

Rekod
- History disimpan dalam localStorage mengikut host pada browser ini sahaja.
  Mod demo berasingan. Pembacaan ketika laman ditutup atau offline tidak direkod.
  Simpan sehingga 18,000 sampel tertakluk kepada ruang browser. Export CSV
  sebelum tukar browser, pindah ke GitHub Pages atau padam site data.
- CSV mengandungi masa terima UTC. Jadual menggunakan waktu tempatan.
  fill dan limit dalam %, kg dalam kilogram, cm dalam sentimeter.
  open, tilt dan full bernilai 1 jika aktif. Bacaan sensor gagal dibiarkan kosong.

GitHub Pages
Upload index.html, style.css, script.js dan folder vendor ke root repository.
Pastikan index.html tidak tersimpan di dalam subfolder ZIP.
Tetapkan Settings > Pages > Deploy from a branch > main > /(root) > Save.
Tiada Flask, Render atau server Python diperlukan.
