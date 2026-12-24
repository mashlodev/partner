import { createPrivateKey, createPublicKey } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { makeSecrets, senderSettings, timerSettings } from './reminders';

describe('setting up reminders', () => {
  it('makes a new matching pair of keys each time', () => {
    const { publicKey, privateKey, password } = makeSecrets();
    const point = Buffer.from(publicKey, 'base64url');
    expect([point.length, point[0]]).toEqual([65, 4]);
    const [x, y] = [point.subarray(1, 33), point.subarray(33)].map((b) => b.toString('base64url'));
    const key = { kty: 'EC', crv: 'P-256', x: x ?? '', y: y ?? '' };
    const derived = createPublicKey(
      createPrivateKey({ key: { ...key, d: privateKey }, format: 'jwk' }),
    ).export({ format: 'jwk' });
    expect(derived).toMatchObject(key);
    expect(password).toHaveLength(64);
    expect(makeSecrets().privateKey).not.toBe(privateKey);
  });

  it('sends the private key only to the sender, and the password to both sides', () => {
    const secrets = makeSecrets();
    const sender = senderSettings(secrets, 'https://example.com/');
    const timer = timerSettings("https://example.com/it's", secrets.password);
    expect(sender).toContain(secrets.privateKey);
    expect(sender).toContain(secrets.password);
    expect(timer).toContain(secrets.password);
    expect(timer).not.toContain(secrets.privateKey);
    expect(timer).toContain("'https://example.com/it''s'");
  });
});
