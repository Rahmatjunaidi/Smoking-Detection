export const ALERT_LEVELS = {
  NORMAL: { label: 'NORMAL', color: '#22C55E' },
  CAUTION: { label: 'WASPADA', color: '#EAB308' },
  REVIEW: { label: 'PERLU DITINJAU', color: '#F97316' },
  WARNING: { label: 'PERINGATAN', color: '#EF4444' },
}

const CLASS_DURATION_MS = { cigarette: 2000, smoke: 3000 }
const WARNING_COOLDOWN_MS = 60_000
const ASSOCIATION_DISTANCE = 0.2
const HISTORY_KEY = 'smoke-detection-alert-history'

export function normalizeDetectionClass(detection) {
  const name = String(detection.class_name ?? detection.display_name ?? '').trim().toLowerCase()
  if (name === 'smoke' || name === 'smoking' || Number(detection.class_id) === 2) return 'smoke'
  if (name === 'person' || Number(detection.class_id) === 1) return 'person'
  if (name === 'cigarette' || Number(detection.class_id) === 0) return 'cigarette'
  return name
}

function center(box) {
  return { x: (box.x1 + box.x2) / 2, y: (box.y1 + box.y2) / 2 }
}

function nearby(left, right, width, height) {
  const a = center(left)
  const b = center(right)
  return Math.hypot((a.x - b.x) / width, (a.y - b.y) / height) <= ASSOCIATION_DISTANCE
}

export function createAlertTracker() {
  const firstSeen = new Map()
  let lastWarningAt = -Infinity
  let smokeWasPresent = false

  return {
    evaluate(detections, width, height, timestamp = Date.now()) {
      const byClass = Object.fromEntries(['person', 'cigarette', 'smoke'].map((name) => [
        name, detections.filter((detection) => normalizeDetectionClass(detection) === name),
      ]))
      const nearbyPerson = (item) => byClass.person.find((person) => nearby(
        person.bounding_box, item.bounding_box, width, height,
      ))
      const updateTracks = (name, detections, requiresPerson) => {
        const tracks = firstSeen.get(name) ?? new Map()
        const nextTracks = new Map()
        detections.forEach((item, index) => {
          const person = requiresPerson ? nearbyPerson(item) : null
          if (requiresPerson && !person) return
          const trackKey = `${index}:${person ? byClass.person.indexOf(person) : 'any'}`
          const prior = [...tracks.values()].find((track) => nearby(
            track.detection.bounding_box, item.bounding_box, width, height,
          ) && track.personIndex === (person ? byClass.person.indexOf(person) : -1))
          nextTracks.set(trackKey, { since: prior?.since ?? timestamp, detection: item,
            personIndex: person ? byClass.person.indexOf(person) : -1 })
        })
        firstSeen.set(name, nextTracks)
        return [...nextTracks.values()].filter((track) => timestamp - track.since >= CLASS_DURATION_MS[name])
      }
      const validCigarettes = updateTracks('cigarette', byClass.cigarette, false)
      const validSmokes = updateTracks('smoke', byClass.smoke, false)
      const linkedEvents = byClass.person.flatMap((person) => validCigarettes
        .filter((cigarette) => nearby(person.bounding_box, cigarette.detection.bounding_box, width, height))
        .flatMap((cigarette) => validSmokes
          .filter((smoke) => nearby(cigarette.detection.bounding_box, smoke.detection.bounding_box, width, height)
            && nearby(person.bounding_box, smoke.detection.bounding_box, width, height))
          .map((smoke) => [person, cigarette.detection, smoke.detection])))
      const cigaretteValid = validCigarettes.length > 0
      const smokeValid = validSmokes.length > 0
      const smokePending = byClass.smoke.length > 0 && !smokeValid
      const smokeEvent = byClass.smoke.length > 0 && !smokeWasPresent ? {
        id: `smoke-${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp,
        camera: 'Kamera Langsung',
        location: null,
        classes: [...new Set(detections.map(normalizeDetectionClass).filter(Boolean))],
        confidence: Object.fromEntries(detections.map((item) => [normalizeDetectionClass(item), item.confidence])),
        detections: detections.map((item) => ({ className: normalizeDetectionClass(item), confidence: item.confidence })),
        level: 'SMOKE TERDETEKSI',
        handling: 'Belum Ditinjau',
      } : null
      smokeWasPresent = byClass.smoke.length > 0
      const warningActive = cigaretteValid && smokeValid && linkedEvents.length > 0
      let level = ALERT_LEVELS.NORMAL
      if (warningActive) level = ALERT_LEVELS.WARNING
      else if (smokeValid) level = ALERT_LEVELS.REVIEW
      else if (cigaretteValid) level = ALERT_LEVELS.CAUTION

      let event = null
      if (warningActive && timestamp - lastWarningAt >= WARNING_COOLDOWN_MS) {
        lastWarningAt = timestamp
        event = {
          id: `${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp,
          camera: 'Kamera Langsung',
          location: null,
          classes: ['person', 'cigarette', 'smoke'],
          confidence: Object.fromEntries(linkedEvents[0].map((item) => [item.class_name, item.confidence])),
          handling: 'Belum Ditinjau',
        }
      }

      const related = warningActive ? new Set(linkedEvents.flat()) : new Set()
      return {
        level,
        smokePending,
        smokeEvent,
        event,
        relatedDetectionIndexes: detections.flatMap((item, index) => related.has(item) ? [index] : []),
      }
    },
  }
}

export function loadAlertHistory() {
  try {
    const entries = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
    return Array.isArray(entries) ? entries : []
  } catch {
    return []
  }
}

export function saveAlertHistory(entries) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 200)))
  } catch {
    // Keep live alerts functional when browser storage is unavailable.
  }
}
