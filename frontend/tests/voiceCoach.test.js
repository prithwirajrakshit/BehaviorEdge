import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanTextForSpeech,
  decodeBase64Audio,
  formatRecordingTime,
  getAudioFileExtension,
  normalizeSavedVoice,
  pickPreferredVoice,
} from '../src/hooks/voiceHelpers.js'

test('cleanTextForSpeech removes markdown syntax and collapses whitespace', () => {
  const input = '## Stay Disciplined\n- Check **risk** and `stop loss`\n```js\ncode\n```'
  assert.equal(cleanTextForSpeech(input), 'Stay Disciplined - Check risk and stop loss')
})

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

test('pickPreferredVoice prioritizes natural English voices', () => {
  const voices = [
    { name: 'French Standard', lang: 'fr-FR' },
    { name: 'English Basic', lang: 'en-IN' },
    { name: 'Microsoft Ryan Online (Natural)', lang: 'en-GB' },
  ]
  assert.equal(pickPreferredVoice(voices)?.name, 'Microsoft Ryan Online (Natural)')
  assert.equal(pickPreferredVoice([]), null)
})

test('decodeBase64Audio decodes WAV header bytes cleanly', () => {
  const bytes = decodeBase64Audio('UklGRg==')
  assert.equal(bytes?.length, 4)
  assert.equal(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]), 'RIFF')
  assert.equal(decodeBase64Audio(''), null)
})

test('normalizeSavedVoice migrates legacy voice ids and invalid entries', () => {
  assert.equal(normalizeSavedVoice('Charon'), 'jarvis')
  assert.equal(normalizeSavedVoice('in_prabhat'), 'in_prabhat')
  assert.equal(normalizeSavedVoice('unknown_voice'), 'jarvis')
})
