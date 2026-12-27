import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveAvatarSrc } from '../src/utils/avatar.js'

test('resolveAvatarSrc keeps valid raster data URLs and HTTPS URLs', () => {
  const pngData = 'data:image/png;base64,iVBORw0KGgo='
  const jpegData = 'data:image/jpeg;base64,/9j/4AAQ='
  const webpData = 'data:image/webp;base64,UklGRh4='
  const extUrl = 'https://cdn.example.com/avatar.jpg'

  assert.equal(resolveAvatarSrc(pngData, 'https://api.example.com'), pngData)
  assert.equal(resolveAvatarSrc(jpegData, 'https://api.example.com'), jpegData)
  assert.equal(resolveAvatarSrc(webpData, 'https://api.example.com'), webpData)
  assert.equal(resolveAvatarSrc(extUrl, 'https://api.example.com'), extUrl)
})

test('resolveAvatarSrc drops retired /avatars/ paths and unrenderable formats', () => {
  assert.equal(resolveAvatarSrc('/avatars/avatar_1.jpg', 'https://api.example.com'), null)
  assert.equal(resolveAvatarSrc('data:image/heic;base64,AAAA', 'https://api.example.com'), null)
  assert.equal(resolveAvatarSrc('data:image/heif;base64,AAAA', 'https://api.example.com'), null)
  assert.equal(resolveAvatarSrc('data:image/svg+xml;base64,PHN2Zz4=', 'https://api.example.com'), null)
  assert.equal(resolveAvatarSrc('   ', 'https://api.example.com'), null)
  assert.equal(resolveAvatarSrc(null, 'https://api.example.com'), null)
})
