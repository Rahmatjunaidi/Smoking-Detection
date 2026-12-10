# Smoking Detection

Smart Indoor Smoking Detection: sistem deteksi indikasi aktivitas merokok di dalam ruangan berbasis Deep Learning menggunakan YOLOv8n. Sistem mendeteksi person dan smoke sebagai indikator visual, bukan memverifikasi perilaku merokok secara langsung.

## Menjalankan aplikasi

Prasyarat: Python 3.10+ dan Node.js 18+.

1. Pasang backend: `python -m pip install -r backend/requirements.txt`
2. Jalankan API dari folder proyek: `python -m uvicorn backend.app:app --reload --port 8000`
3. Jalankan antarmuka: `cd frontend; npm install; npm run dev`
4. Buka alamat Vite yang ditampilkan di terminal.

API tersedia di `http://localhost:8000`; dokumentasi interaktif di `/docs`.

## Model

Checkpoint terbaik Experiment 3 disediakan di `backend/models/best.pt`. Kelas asli model tetap `0: person`, `1: smoke`; aplikasi hanya memetakan nama tampilan menjadi `Person` dan `Smoking`. Backend memvalidasi pemetaan kelas model saat dimulai. Label `Smoking` adalah nama tampilan untuk objek `smoke` yang terdeteksi secara visual, bukan konfirmasi aktivitas merokok.
