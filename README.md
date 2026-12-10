# Smoking Detection

Smart Indoor Smoking Detection: sistem deteksi indikasi aktivitas merokok di dalam ruangan berbasis Deep Learning menggunakan YOLOv8n. Sistem mendeteksi person dan smoke sebagai indikator visual, bukan memverifikasi perilaku merokok secara langsung.

## Menjalankan aplikasi

Prasyarat: Python 3.10+ dan Node.js 18+.

1. Pasang backend: `python -m pip install -r backend/requirements.txt`
2. Jalankan API dari folder proyek: `python -m uvicorn backend.app:app --reload --port 8000`
3. Jalankan antarmuka: `cd frontend; npm install; npm run dev`
4. Buka alamat Vite yang ditampilkan di terminal.

API tersedia di `http://localhost:8000`; dokumentasi interaktif di `/docs`.

## Demo video stream dari file lokal

Streamer berjalan di PC yang menyimpan video (misalnya PC Ubuntu server). Halaman web tidak menerima upload video; streamer mengirim frame video otomatis ke backend dan halaman **Video Stream** menampilkan hasil deteksi terbaru.

```bash
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
# Terminal lain, dari root project:
python tools/video_streamer.py /path/ke/video.mp4 --api http://127.0.0.1:8000 --fps 5 --loop
# Jalankan frontend dengan akses jaringan lokal:
cd frontend && npm install && npm run dev -- --host 0.0.0.0
```

Buka Vite pada alamat IP server Ubuntu dari browser, lalu pilih **Video Stream**. Untuk streamer pada PC terpisah, ganti `127.0.0.1` pada opsi `--api` dengan alamat IP server. Batasi akses port sesuai aturan jaringan lab.

## Model

Checkpoint terbaik Experiment 3 disediakan di `backend/models/best.pt`. Kelas asli model tetap `0: person`, `1: smoke`; aplikasi hanya memetakan nama tampilan menjadi `Person` dan `Smoking`. Backend memvalidasi pemetaan kelas model saat dimulai. Label `Smoking` adalah nama tampilan untuk objek `smoke` yang terdeteksi secara visual, bukan konfirmasi aktivitas merokok.
