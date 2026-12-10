import assert from 'node:assert/strict'
import { ALERT_LEVELS, createAlertTracker, normalizeDetectionClass } from '../frontend/src/alertLogic.js'

const detection = (class_name, box = { x1: 45, y1: 45, x2: 55, y2: 55 }) => ({ class_name, bounding_box: box, confidence: 0.8 })
const person = detection('person')
const cigarette = detection('cigarette')
const smoke = detection('smoke')
const evaluate = (tracker, detections, timestamp) => tracker.evaluate(detections, 100, 100, timestamp)

{
  const tracker = createAlertTracker()
  assert.equal(evaluate(tracker, [person], 0).level, ALERT_LEVELS.NORMAL)
  assert.equal(evaluate(tracker, [person, cigarette], 1000).level, ALERT_LEVELS.NORMAL)
  assert.equal(evaluate(tracker, [person, cigarette], 3000).level, ALERT_LEVELS.CAUTION)
}
{
  assert.equal(normalizeDetectionClass({ class_name: 'smoking' }), 'smoke')
  assert.equal(normalizeDetectionClass({ display_name: 'Smoking', class_id: 2 }), 'smoke')
  const tracker = createAlertTracker()
  const smokingLabel = detection('smoking')
  const first = evaluate(tracker, [smokingLabel], 0)
  assert.equal(first.smokePending, true)
  assert.equal(first.smokeEvent.level, 'SMOKE TERDETEKSI')
  assert.equal(first.smokeEvent.detections[0].confidence, 0.8)
  assert.equal(evaluate(tracker, [smokingLabel], 1000).smokeEvent, null)
  assert.equal(evaluate(tracker, [smokingLabel], 3000).level, ALERT_LEVELS.REVIEW)
  evaluate(tracker, [], 4000)
  assert.ok(evaluate(tracker, [smokingLabel], 5000).smokeEvent)
}
{
  const tracker = createAlertTracker()
  assert.equal(evaluate(tracker, [smoke], 0).level, ALERT_LEVELS.NORMAL)
  assert.equal(evaluate(tracker, [], 1000).level, ALERT_LEVELS.NORMAL)
  assert.equal(evaluate(tracker, [smoke], 2000).level, ALERT_LEVELS.NORMAL)
  assert.equal(evaluate(tracker, [smoke], 5000).level, ALERT_LEVELS.REVIEW)
}
{
  const tracker = createAlertTracker()
  const detections = [person, cigarette, smoke]
  assert.equal(evaluate(tracker, detections, 0).level, ALERT_LEVELS.NORMAL)
  assert.equal(evaluate(tracker, detections, 2000).level, ALERT_LEVELS.CAUTION)
  const active = evaluate(tracker, detections, 3000)
  assert.equal(active.level, ALERT_LEVELS.WARNING)
  assert.ok(active.event)
  assert.deepEqual(active.relatedDetectionIndexes, [0, 1, 2])
  assert.equal(evaluate(tracker, detections, 4000).event, null)
}
{
  const tracker = createAlertTracker()
  const farSmoke = detection('smoke', { x1: 90, y1: 90, x2: 99, y2: 99 })
  evaluate(tracker, [person, cigarette, smoke], 0)
  assert.notEqual(evaluate(tracker, [person, cigarette, farSmoke], 4000).level, ALERT_LEVELS.WARNING)
  assert.equal(evaluate(tracker, [], 5000).level, ALERT_LEVELS.NORMAL)
}

console.log('Alert logic tests passed: 5 scenarios')
