import test from 'node:test'
import assert from 'node:assert/strict'
import { getEventTimeISTandEST, getEventTimestamp } from '../src/components/journal/utils/calendarTime.js'

test('getEventTimeISTandEST converts winter EST (+10.5h) and summer EDT (+9.5h) accurately', () => {
  const winter = getEventTimeISTandEST('8:30am', '2026-12-18')
  assert.equal(winter.est, '08:30 AM')
  assert.equal(winter.ist, '07:00 PM')

  const summer = getEventTimeISTandEST('8:30am', '2026-07-15')
  assert.equal(summer.est, '08:30 AM')
  assert.equal(summer.ist, '06:00 PM')
})

test('getEventTimeISTandEST handles All Day events', () => {
  assert.deepEqual(getEventTimeISTandEST('All Day', '2026-12-18'), {
    ist: 'All Day',
    est: 'All Day',
  })
})

test('getEventTimestamp sorts events chronologically rather than alphabetically', () => {
  const events = [
    { date: '2026-12-18', time: '2:00pm' },
    { date: '2026-12-18', time: '10:00am' },
    { date: '2026-12-18', time: '8:30am' },
    { date: '2026-12-18', time: 'All Day' },
  ]
  const sorted = [...events].sort((a, b) => getEventTimestamp(a) - getEventTimestamp(b))
  assert.deepEqual(
    sorted.map((e) => e.time),
    ['All Day', '8:30am', '10:00am', '2:00pm']
  )
})
