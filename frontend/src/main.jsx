import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, LoaderCircle, X } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ALERT_LEVELS, createAlertTracker, loadAlertHistory, normalizeDetectionClass, saveAlertHistory } from './alertLogic'
import './styles.css'

const API_URL = import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:8000`
const displayClass = (name) => name === 'person' ? 'Person' : ['smoke', 'smoking'].includes(String(name).toLowerCase()) ? 'Smoke' : name === 'cigarette' ? 'Cigarette' : name
const evaluatedCameraColor = (alert, className, index, relatedIndexes, smokePending = false) => {
  const normalizedClass = normalizeDetectionClass({ class_name: className })
  if (!alert) return ''
  if (alert === ALERT_LEVELS.WARNING) return alert.color
  if (smokePending && normalizedClass === 'smoke') return ALERT_LEVELS.REVIEW.color
  if (alert === ALERT_LEVELS.REVIEW && normalizedClass === 'smoke') return alert.color
  if (alert === ALERT_LEVELS.CAUTION && normalizedClass === 'cigarette') return alert.color
  return ALERT_LEVELS.NORMAL.color
}
gsap.registerPlugin(ScrollTrigger)

function App() {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [imageExpanded, setImageExpanded] = useState(false)
  const [inputMode, setInputMode] = useState('camera')
  const [cameraActive, setCameraActive] = useState(false)
  const [streamResult, setStreamResult] = useState(null)
  const [streamStatus, setStreamStatus] = useState('Menunggu video stream dari PC server.')
  const [cameraError, setCameraError] = useState('')
  const [cameraResult, setCameraResult] = useState(null)
  const [cameraStatus, setCameraStatus] = useState('Menunggu kamera.')
  const [cameraDimensions, setCameraDimensions] = useState({ width: 16, height: 9 })
  const [cameraAlert, setCameraAlert] = useState(ALERT_LEVELS.NORMAL)
  const [cameraRelatedIndexes, setCameraRelatedIndexes] = useState([])
  const [smokePending, setSmokePending] = useState(false)
  const [alertHistory, setAlertHistory] = useState(loadAlertHistory)
  const [alertHistoryOpen, setAlertHistoryOpen] = useState(false)
  const inputRef = useRef(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const canvasRef = useRef(null)
  const alertTrackerRef = useRef(createAlertTracker())
  const reduceMotion = useReducedMotion()
  const homeRef = useRef(null)
  const heroItems = {
    hidden: {},
    visible: { transition: reduceMotion ? { duration: 0 } : { staggerChildren: 0.14, delayChildren: 0.12 } },
  }
  const heroItem = {
    hidden: reduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 },
    visible: { opacity: 1, y: 0, transition: reduceMotion ? { duration: 0 } : { duration: 1, ease: [0.16, 1, 0.3, 1] } },
  }

  const detectionStatus = result
    ? result.counts.person && (result.counts.smoke || result.counts.cigarette)
      ? 'Indikasi Aktivitas Merokok Terdeteksi'
      : result.counts.person
        ? 'Manusia Terdeteksi'
        : result.counts.cigarette
          ? 'Rokok Terdeteksi'
        : result.counts.smoke
          ? 'Asap Terdeteksi'
          : 'Tidak Ada Objek Terdeteksi'
    : ''

  const selectFile = useCallback((next) => {
    setError('')
    if (!next) return
    if (!['image/jpeg', 'image/png'].includes(next.type)) {
      setError('Format file tidak didukung. Pilih gambar JPG, JPEG, atau PNG.')
      return
    }
    if (next.size > 12 * 1024 * 1024) {
      setError('Ukuran gambar maksimal 12 MB.')
      return
    }
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current)
      return URL.createObjectURL(next)
    })
    setFile(next)
    setResult(null)
  }, [])

  const clearFile = () => {
    if (preview) URL.revokeObjectURL(preview)
    setFile(null)
    setPreview('')
    setResult(null)
    setError('')
  }

  const analyze = async () => {
    if (!file || busy) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const body = new FormData()
      body.append('file', file)
      const response = await fetch(`${API_URL}/api/detect`, { method: 'POST', body })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail || 'Terjadi kesalahan saat melakukan deteksi.')
      setResult(data)
    } catch (err) {
      setError(err instanceof TypeError ? 'Tidak dapat terhubung ke backend. Pastikan backend sedang berjalan.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  const goDetect = () => {
    const target = document.querySelector('#deteksi')
    if (!target) return
    const top = target.getBoundingClientRect().top + window.scrollY - 78
    window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' })
  }
  const goAbout = () => {
    const target = document.querySelector('#tentang')
    if (!target) return
    const top = target.getBoundingClientRect().top + window.scrollY - 78
    window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' })
  }
  const onDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    selectFile(event.dataTransfer.files?.[0])
  }

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraResult(null)
    setCameraAlert(ALERT_LEVELS.NORMAL)
    setCameraRelatedIndexes([])
    alertTrackerRef.current = createAlertTracker()
    setCameraStatus('Kamera belum dimulai.')
    setCameraActive(false)
  }, [])

  const startCamera = async () => {
    setCameraError('')
    setCameraResult(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Kamera tidak tersedia. Buka aplikasi melalui localhost atau koneksi aman (HTTPS).')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        setCameraDimensions({ width: videoRef.current.videoWidth || 16, height: videoRef.current.videoHeight || 9 })
      }
      setCameraStatus('Kamera aktif · menunggu hasil analisis pertama.')
      setCameraActive(true)
    } catch {
      setCameraError('Kamera tidak dapat diakses. Izinkan akses kamera pada browser, lalu coba lagi.')
    }
  }

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  useEffect(() => {
    if (!cameraActive) return undefined
    let stopped = false
    let timer
    let inFlight = false
    const analyzeFrame = async () => {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth || inFlight) {
        timer = window.setTimeout(analyzeFrame, 120)
        return
      }
      inFlight = true
      const scale = Math.min(1, 512 / Math.max(video.videoWidth, video.videoHeight))
      canvas.width = Math.round(video.videoWidth * scale)
      canvas.height = Math.round(video.videoHeight * scale)
      const context = canvas.getContext('2d', { alpha: false })
      context.translate(canvas.width, 0)
      context.scale(-1, 1)
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      const frame = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.58))
      if (!frame || stopped) {
        inFlight = false
        if (!stopped) timer = window.setTimeout(analyzeFrame, 120)
        return
      }
      try {
        const body = new FormData()
        body.append('file', frame, 'camera-frame.jpg')
        const response = await fetch(`${API_URL}/api/detect`, { method: 'POST', body })
        const data = await response.json()
        if (!response.ok) throw new Error(data.detail || 'Analisis frame kamera gagal.')
        if (!stopped) {
          const evaluated = alertTrackerRef.current.evaluate(data.detections, data.image.width, data.image.height)
          setCameraResult(data)
          setCameraAlert(evaluated.level)
          setCameraRelatedIndexes(evaluated.relatedDetectionIndexes)
          setSmokePending(evaluated.smokePending)
          const newEvents = [evaluated.smokeEvent, evaluated.event].filter(Boolean)
          if (newEvents.length) {
            setAlertHistory((previous) => {
              const updated = [...newEvents, ...previous].slice(0, 200)
              saveAlertHistory(updated)
              return updated
            })
          }
          setCameraStatus('Kamera aktif · hasil diperbarui berkala.')
        }
      } catch (err) {
        if (!stopped) {
          setCameraError(err instanceof TypeError ? 'Tidak dapat terhubung ke backend. Pastikan backend sedang berjalan.' : err.message)
          setCameraStatus('Analisis kamera mengalami kendala.')
        }
      } finally {
        inFlight = false
      }
      if (!stopped) timer = window.setTimeout(analyzeFrame, 120)
    }
    analyzeFrame()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [cameraActive])

  useEffect(() => {
    if (inputMode !== 'stream') return undefined
    let stopped = false
    let timer
    const poll = async () => {
      try {
        const response = await fetch(`${API_URL}/api/stream/latest`)
        const data = await response.json()
        if (!stopped && data.status === 'live') {
          setStreamResult(data)
          setStreamStatus(`Stream aktif · ${data.processing_time_ms} ms · diperbarui ${new Date(data.updated_at * 1000).toLocaleTimeString()}`)
        } else if (!stopped) setStreamStatus('Menunggu video stream dari PC server.')
      } catch {
        if (!stopped) setStreamStatus('Tidak dapat terhubung ke backend stream.')
      }
      if (!stopped) timer = window.setTimeout(poll, 500)
    }
    poll()
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [inputMode])

  useEffect(() => {
    if (!imageExpanded) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setImageExpanded(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [imageExpanded])

  useEffect(() => {
    if (reduceMotion || !homeRef.current) return undefined
    const context = gsap.context(() => {
      const revealSections = (selector) => {
        gsap.utils.toArray(selector).forEach((section) => {
          const lines = section.querySelectorAll('.section-topline, .detection-status, .stats-table, .detection-table, .empty-state, .no-detections, .dropzone, .preview-shell, .analysis-actions, .about-block')
          if (!lines.length) return
          gsap.to(lines, {
            y: (index) => (index % 2 === 0 ? -18 : 18),
            ease: 'none',
            scrollTrigger: {
              trigger: section,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 1.1,
              invalidateOnRefresh: true,
            },
          })
        })
      }

      gsap.to('.hero-parallax', {
        yPercent: -12,
        opacity: 0.5,
        ease: 'none',
        scrollTrigger: {
          trigger: '.hero-parallax',
          start: 'top top',
          end: 'bottom top',
          scrub: 0.8,
        },
      })
      revealSections('.page-intro, .upload-area, .results-area, .about-page')
    }, homeRef)
    return () => context.revert()
  }, [reduceMotion])

  return <>
    <header className="topbar">
      <a className="brand" href="#beranda" aria-label="Smoking Detection, Beranda">Smoking Detection</a>
      <nav aria-label="Navigasi utama">
        <a className="nav-link" href="#beranda">Beranda</a>
        <a className="nav-link" href="#deteksi" onClick={(event) => { event.preventDefault(); goDetect() }}>Deteksi</a>
        <a className="nav-link" href="#tentang" onClick={(event) => { event.preventDefault(); goAbout() }}>Tentang</a>
      </nav>
      <button className="nav-cta" onClick={goDetect}>Mulai Deteksi <ArrowRight size={14}/></button>
    </header>

    <main>
      <motion.div ref={homeRef}>
        <motion.section className="hero hero-parallax" id="beranda">
          <motion.div className="hero-content" variants={heroItems} initial="hidden" animate="visible">
            <motion.h1 variants={heroItem}>Detect Smoking<br/>Activity Indoors.</motion.h1>
            <motion.p className="hero-subtitle" variants={heroItem}>Sistem berbasis Deep Learning untuk mendeteksi keberadaan manusia dan asap yang terlihat sebagai indikator pendukung dalam mengidentifikasi indikasi aktivitas merokok di dalam ruangan.</motion.p>
            <motion.div className="hero-actions" variants={heroItem}>
              <button className="button-primary" onClick={goDetect}>Mulai Deteksi <ArrowRight size={15}/></button>
              <button className="button-secondary" onClick={goAbout}>Pelajari Lebih Lanjut</button>
            </motion.div>
          </motion.div>
        </motion.section>

      <section className="detect-page" id="deteksi">
        <div className="page-intro">
          <div className="eyebrow">LIVE CAMERA · IMAGE ANALYSIS</div>
          <h1>Deteksi langsung &amp; analisis gambar.</h1>
          <p>Gunakan kamera langsung atau unggah gambar untuk mendeteksi Person, Cigarette, dan Smoke sebagai indikator visual aktivitas merokok di dalam ruangan.</p>
        </div>

        <div className="input-mode-tabs" role="tablist" aria-label="Metode analisis">
          <button role="tab" aria-selected={inputMode === 'camera'} className={inputMode === 'camera' ? 'mode-tab active' : 'mode-tab'} onClick={() => { setInputMode('camera'); clearFile(); setCameraError('') }}>Kamera Langsung</button>
          <button role="tab" aria-selected={inputMode === 'stream'} className={inputMode === 'stream' ? 'mode-tab active' : 'mode-tab'} onClick={() => { stopCamera(); setInputMode('stream'); clearFile() }}>Video Stream</button>
          <button role="tab" aria-selected={inputMode === 'upload'} className={inputMode === 'upload' ? 'mode-tab active' : 'mode-tab'} onClick={() => { stopCamera(); setInputMode('upload'); setCameraError('') }}>Unggah Gambar</button>
        </div>

        {inputMode === 'stream' ? <div className="upload-area camera-area">
          <div className="section-topline"><div><span className="mono-label">01</span><h2>Video Stream</h2></div><span>{streamResult ? 'STREAM AKTIF' : 'MENUNGGU'}</span></div>
          <div className="camera-card"><div className="camera-stage">
            {streamResult?.annotated_image ? <img className="stream-preview" src={`data:image/jpeg;base64,${streamResult.annotated_image}`} alt="Frame video stream dengan hasil deteksi"/> : <p>Video akan tampil saat streamer lokal mengirim frame.</p>}
          </div><aside className="camera-alert-panel"><div className="camera-alert-panel-heading"><span className="eyebrow">VIDEO STREAM</span><span className={`camera-live-indicator ${streamResult ? 'active' : ''}`}>{streamResult ? 'LIVE' : 'STANDBY'}</span></div><p role="status" aria-live="polite">{streamStatus}</p><div className="camera-alert-counts"><div><span>PERSON</span><strong>{streamResult?.counts.person ?? 0}</strong></div><div><span>CIGARETTE</span><strong>{streamResult?.counts.cigarette ?? 0}</strong></div><div><span>SMOKE</span><strong>{streamResult?.counts.smoke ?? 0}</strong></div></div></aside></div>
          <p>Streamer di PC Ubuntu membaca video yang sudah disiapkan dan mengirim frame otomatis ke backend. Tidak perlu memilih atau mengunggah video dari halaman ini.</p>
        </div> : inputMode === 'upload' ? <div className="upload-area">
          <div className="section-topline"><div><span className="mono-label">01</span><h2>Unggah Gambar</h2></div><span>JPG · JPEG · PNG · Maks. 12 MB</span></div>
          {!preview ? <div className={`dropzone ${dragging ? 'dragging' : ''}`} onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={onDrop} onClick={() => inputRef.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => selectFile(e.target.files?.[0])}/>
            <strong>Seret gambar ke sini atau klik untuk memilih file.</strong>
            <span>Format yang didukung: JPG, JPEG, PNG.</span>
          </div> : <div className="preview-shell">
            <div className="image-stage">
              <img className="preview-image" src={result?.annotated_image ? `data:image/jpeg;base64,${result.annotated_image}` : preview} alt={result ? 'Gambar hasil deteksi dengan Bounding Box' : 'Pratinjau gambar utuh'}/>
            </div>
            <div className="preview-controls"><span className="filename">{file?.name} <small>{(file?.size / (1024 * 1024)).toFixed(2)} MB</small></span><button className="text-button" onClick={() => setImageExpanded(true)}>Perbesar</button><button className="text-button" onClick={() => inputRef.current?.click()}>Ganti Gambar</button><button className="text-button muted-button" onClick={clearFile}>Hapus Gambar</button><input ref={inputRef} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => selectFile(e.target.files?.[0])}/></div>
          </div>}
          {error && <p className="error-message" role="alert">{error}</p>}
          <div className="analysis-actions"><button className="button-primary" onClick={analyze} disabled={!file || busy}>{busy ? <><LoaderCircle size={15} className="spin"/> Sedang menganalisis gambar...</> : <>Analisis Gambar <ArrowRight size={15}/></>}</button>{busy && <span>Mohon tunggu, sistem sedang memproses gambar.</span>}</div>
          </div> : <div className="upload-area camera-area">
          <div className="section-topline"><div><span className="mono-label">01</span><h2>Kamera Langsung</h2></div><span>{cameraActive ? 'ANALISIS AKTIF' : 'SIAP'}</span></div>
          <div className="camera-card">
          <div className="camera-stage">
            <div className="camera-frame" style={{ aspectRatio: `${cameraDimensions.width} / ${cameraDimensions.height}`, '--camera-aspect': cameraDimensions.width / cameraDimensions.height }}>
              <video className="camera-video" ref={videoRef} autoPlay playsInline muted aria-label="Pratinjau kamera langsung" onLoadedMetadata={(event) => setCameraDimensions({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })}/>
              {cameraResult?.detections?.map((d, i) => <div className={`camera-box ${d.class_name}`} key={`camera-box-${i}`} style={{ left: `${(d.bounding_box.x1 / cameraResult.image.width) * 100}%`, top: `${(d.bounding_box.y1 / cameraResult.image.height) * 100}%`, width: `${((d.bounding_box.x2 - d.bounding_box.x1) / cameraResult.image.width) * 100}%`, height: `${((d.bounding_box.y2 - d.bounding_box.y1) / cameraResult.image.height) * 100}%`, '--alert-box-color': evaluatedCameraColor(cameraAlert, d.class_name, i, cameraRelatedIndexes, smokePending) }}><span>{displayClass(d.class_name)} · {(d.confidence * 100).toFixed(1)}%</span></div>)}
            </div>
            {!cameraActive && <p>Kamera belum dimulai.</p>}
          </div>
          <aside className="camera-alert-panel" style={{ '--alert-color': smokePending ? ALERT_LEVELS.REVIEW.color : cameraAlert.color }} aria-label="Status peringatan kamera">
            <div className="camera-alert-panel-heading"><span className="eyebrow">LIVE MONITOR</span><span className={`camera-live-indicator ${cameraActive ? 'active' : ''}`}>{cameraActive ? 'LIVE' : 'STANDBY'}</span></div>
            <div className="camera-alert-banner" role={cameraAlert === ALERT_LEVELS.WARNING ? 'alert' : 'status'} aria-live="polite">
              <div><strong>{smokePending ? 'SMOKE TERDETEKSI · VALIDASI' : cameraAlert.label}</strong><span>{cameraAlert === ALERT_LEVELS.WARNING ? 'Person, cigarette, dan smoke terdeteksi konsisten dan berdekatan.' : smokePending ? 'Memastikan smoke tetap terdeteksi sebelum menaikkan status.' : cameraAlert === ALERT_LEVELS.REVIEW ? 'Smoke terdeteksi konsisten · perlu ditinjau.' : cameraAlert === ALERT_LEVELS.CAUTION ? 'Cigarette terdeteksi konsisten.' : cameraActive && !cameraResult ? 'Menunggu hasil deteksi kamera…' : 'Tidak ada indikasi yang tervalidasi.'}</span></div>
            </div>
            <div className="camera-alert-counts"><div><span>PERSON</span><strong>{cameraResult?.counts.person ?? 0}</strong></div><div><span>CIGARETTE</span><strong>{cameraResult?.counts.cigarette ?? 0}</strong></div><div><span>SMOKE</span><strong>{cameraResult?.counts.smoke ?? 0}</strong></div></div>
            <p className="camera-alert-footnote">{cameraResult ? `Frame terakhir · ${cameraResult.processing_time_ms} ms` : 'Hasil deteksi live akan muncul di sini.'}</p>
          </aside>
          </div>
          {cameraError && <p className="error-message" role="alert">{cameraError}</p>}
          <div className="analysis-actions"><button className="button-primary" onClick={cameraActive ? stopCamera : startCamera}>{cameraActive ? 'Hentikan Kamera' : 'Mulai Kamera'}</button><span>{cameraActive ? cameraStatus : 'Izinkan akses kamera untuk memulai analisis.'}</span></div>
            <canvas ref={canvasRef} className="capture-canvas"/>
          </div>}
          {inputMode === 'camera' && <div className="alert-history-outside">
            <button className="alert-history-toggle" type="button" aria-expanded={alertHistoryOpen} onClick={() => setAlertHistoryOpen((open) => !open)}>{alertHistoryOpen ? 'Tutup pencatatan alert' : `Lihat pencatatan alert (${alertHistory.length})`}</button>
            {alertHistoryOpen && <div className="alert-history"><strong>SEMUA PENCATATAN ALERT</strong>{alertHistory.length ? alertHistory.map((event) => <div className="alert-history-entry" key={event.id}><div className="alert-history-entry-meta"><time dateTime={new Date(event.timestamp).toISOString()}>{new Date(event.timestamp).toLocaleString()}</time><span>{event.camera}{event.location ? ` · ${event.location}` : ''}</span></div><div className="alert-history-entry-classes"><strong>{event.level || 'PERINGATAN'}</strong><span>{(event.detections || event.classes.map((className) => ({ className, confidence: event.confidence?.[className] }))).map((item) => `${item.className}${item.confidence != null ? ` ${(item.confidence * 100).toFixed(1)}%` : ''}`).join(' · ')}</span></div><select aria-label={`Status penanganan peringatan ${new Date(event.timestamp).toLocaleString()}`} value={event.handling} onChange={(change) => setAlertHistory((previous) => { const updated = previous.map((item) => item.id === event.id ? { ...item, handling: change.target.value } : item); saveAlertHistory(updated); return updated })}><option>Belum Ditinjau</option><option>Sedang Diperiksa</option><option>Selesai Ditangani</option></select></div>) : <p className="alert-history-empty">Belum ada smoke terdeteksi.</p>}</div>}
          </div>}

        {inputMode === 'upload' && <section className="results-area" aria-live="polite">
          <div className="section-topline"><div><span className="mono-label">02</span><h2>Hasil Deteksi</h2></div><span className="result-state">{busy ? 'MEMPROSES' : result ? 'SELESAI' : 'MENUNGGU'}</span></div>
          {!result && !busy && <p className="empty-state">Belum ada gambar yang dianalisis.</p>}
          {busy && <p className="empty-state">Sedang menganalisis gambar. Mohon tunggu.</p>}
          {result && <>
            <div className="detection-status"><span className="mono-label">STATUS</span><div><strong>{detectionStatus}</strong><p>{result.counts.person > 0 && (result.counts.smoke > 0 || result.counts.cigarette > 0) ? 'Person dan objek terkait merokok terlihat pada gambar. Hasil ini merupakan indikasi visual, bukan konfirmasi perilaku merokok.' : result.counts.person > 0 || result.counts.smoke > 0 || result.counts.cigarette > 0 ? 'Sistem mendeteksi objek visual, bukan memverifikasi aktivitas merokok.' : 'Tidak ditemukan indikasi visual yang relevan pada gambar.'}</p></div></div>
            <div className="stats-table">
              <div><span>Jumlah Cigarette</span><strong>{result.display_counts?.Cigarette ?? result.counts.cigarette ?? 0}</strong></div>
              <div><span>Jumlah Person</span><strong>{result.display_counts?.Person ?? result.counts.person}</strong></div>
               <div><span>Jumlah Smoke</span><strong>{result.display_counts?.Smoke ?? result.counts.smoke}</strong></div>
              <div><span>Objek Terdeteksi</span><strong>{result.detections.length}</strong></div>
              <div><span>Waktu Pemrosesan</span><strong>{result.processing_time_ms} ms</strong></div>
            </div>
            {result.detections.length > 0 ? <div className="detection-table"><div className="table-head"><span>KELAS</span><span>CONFIDENCE SCORE</span><span>BOUNDING BOX</span></div>{result.detections.map((d, i) => <div className="table-row" key={`${d.class_id}-${i}`}><strong>{d.display_name || displayClass(d.class_name)}</strong><span>{(d.confidence * 100).toFixed(1)}%</span><span>{Math.round(d.bounding_box.x1)}, {Math.round(d.bounding_box.y1)} — {Math.round(d.bounding_box.x2)}, {Math.round(d.bounding_box.y2)}</span></div>)}</div> : <p className="no-detections">Tidak ada objek yang terdeteksi pada gambar ini.</p>}
          </>}
        </section>}
      </section>

      <section className="about-page" id="tentang">
        <div className="eyebrow">SMART INDOOR SMOKING DETECTION</div>
        <h1>Sistem Deteksi Aktivitas Merokok di Dalam Ruangan Berbasis Deep Learning</h1>
        <p>Smoking Detection adalah sistem analisis gambar yang mendeteksi manusia dan asap rokok atau uap vape yang terlihat sebagai indikator pendukung dalam mengidentifikasi indikasi aktivitas merokok di dalam ruangan.</p>
        <div className="about-block"><h2>Latar Belakang dan Tujuan</h2><p>Sistem ini menyajikan informasi visual dari gambar untuk membantu mengenali keberadaan Person dan Smoking dalam satu adegan. Hasil deteksi dapat menjadi bahan pengamatan, bukan keputusan otomatis tentang perilaku seseorang.</p></div>
        <div className="about-block"><h2>Teknologi dan Cara Kerja</h2><p>YOLOv8n menganalisis gambar dan menghasilkan kelas objek, Confidence Score, serta koordinat Bounding Box. Aplikasi kemudian menampilkan label Person untuk kelas internal <code>person</code> dan Smoking untuk kelas internal <code>smoke</code>.</p></div>
        <div className="about-block"><h2>Batasan Sistem</h2><p>Model mendeteksi objek manusia dan asap yang terlihat, bukan aktivitas merokok secara langsung. Jika Person dan Smoking muncul bersamaan, hasilnya disebut indikasi aktivitas merokok dan tidak memastikan seseorang sedang merokok.</p></div>
        <button className="button-primary" onClick={goDetect}>Mulai Deteksi <ArrowRight size={15}/></button>
      </section>
      </motion.div>
    </main>

    {imageExpanded && preview && <div className="image-lightbox" role="dialog" aria-modal="true" aria-label="Pratinjau gambar layar penuh" onClick={() => setImageExpanded(false)}><button className="lightbox-close" onClick={() => setImageExpanded(false)} aria-label="Tutup pratinjau">Tutup <span>Esc</span></button><img src={result?.annotated_image ? `data:image/jpeg;base64,${result.annotated_image}` : preview} alt="Gambar pratinjau layar penuh" onClick={(event) => event.stopPropagation()}/></div>}

    <footer><a className="brand footer-brand" href="#beranda">Smoking Detection</a><span>Smart Indoor Smoking Detection · YOLOv8n</span><span>AI-POWERED COMPUTER VISION</span></footer>
  </>
}

createRoot(document.getElementById('root')).render(<App />)
