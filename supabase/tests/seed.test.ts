import { afterAll, expect, it } from 'vitest';
import { demoServer } from '../../src/shell/demo';
import { closeDatabase, seedDemo, seeded } from './seed';

afterAll(closeDatabase);

/** Instants are written with and without milliseconds. */
const sameInstants = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value).replace(/(T\d\d:\d\d:\d\d)Z/g, '$1.000Z'));

it('loads the sample partners exactly as the demo has them', async () => {
  const demo = demoServer();
  const codes = await seedDemo(demo);
  for (const [demoCode, { partner }] of Object.entries(demo.partners))
    expect(sameInstants(await seeded(codes.get(demoCode) ?? '')), demoCode).toEqual(
      sameInstants(partner),
    );
});
