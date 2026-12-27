import test from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeBase64Audio,
  formatRecordingTime,
  getAudioFileExtension,
  normalizeSavedVoice,
  parseMessageSegments,
} from '../src/hooks/voiceHelpers.js'

test('formatRecordingTime formats seconds cleanly as M:SS', () => {
  assert.equal(formatRecordingTime(0), '0:00')
  assert.equal(formatRecordingTime(7), '0:07')
  assert.equal(formatRecordingTime(75), '1:15')
})

test('getAudioFileExtension resolves MIME types including codec suffixes', () => {
  assert.equal(getAudioFileExtension('audio/webm;codecs=opus'), 'webm')
  assert.equal(getAudioFileExtension('audio/mp4'), 'mp4')
  assert.equal(getAudioFileExtension('audio/ogg;codecs=opus'), 'ogg')
  assert.equal(getAudioFileExtension(''), 'webm')
})

test('decodeBase64Audio decodes WAV header bytes cleanly', () => {
  const bytes = decodeBase64Audio('UklGRg==')
  assert.equal(bytes?.length, 4)
  assert.equal(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]), 'RIFF')
  assert.equal(decodeBase64Audio(''), null)
})

test('normalizeSavedVoice migrates legacy voice ids into male/female', () => {
  assert.equal(normalizeSavedVoice('Charon'), 'male')
  assert.equal(normalizeSavedVoice('in_prabhat'), 'male')
  assert.equal(normalizeSavedVoice('in_neerja'), 'female')
  assert.equal(normalizeSavedVoice('female'), 'female')
  assert.equal(normalizeSavedVoice('unknown_voice'), 'male')
})

test('parseMessageSegments converts **bold** spans cleanly', () => {
  assert.deepEqual(parseMessageSegments('Practice **risk rules** daily.'), [
    { text: 'Practice ', bold: false },
    { text: 'risk rules', bold: true },
    { text: ' daily.', bold: false },
  ])
})
