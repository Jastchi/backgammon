import assert from 'node:assert/strict';
import test from 'node:test';
import { encrypt, isPushService } from '../webpush.ts';
import { b64, bytes, CURVE } from './device.mts';

test('encryption gives exactly the example of RFC 8291, section 5', async () => {
  const pub = bytes('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const jwk = { kty: 'EC', crv: 'P-256', x: b64(pub.slice(1, 33)), y: b64(pub.slice(33)), ext: true };
  const sender = {
    publicKey: await crypto.subtle.importKey('jwk', jwk, CURVE, true, []),
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, CURVE, true, ['deriveBits']),
  };
  const to = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }; // gitleaks:allow, an example from the RFC
  const sent = await encrypt('When I grow up, I want to be a watermelon', to, sender as never, bytes('DGv6ra1nlYgDCS1FRnbzlw'));
  assert.equal(b64(sent), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('only real push services are called', () => {
  for (const url of ['https://web.push.apple.com/Qx', 'https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x']) assert.ok(isPushService(url), url);
  for (const url of ['https://push.apple.com.evil.example/x', 'https://evilpush.apple.com.example/', 'https://evil.example/https://fcm.googleapis.com/', 'https://fcm.googleapis.com@evil.example/']) assert.ok(!isPushService(url), url);
});
