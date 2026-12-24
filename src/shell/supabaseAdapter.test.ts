import { expect, it } from 'vitest';
import { createSupabaseAdapter } from './supabaseAdapter';

function answering(status: number, body: unknown) {
  const sent: { url: string; init: RequestInit | undefined }[] = [];
  const port = createSupabaseAdapter({
    url: 'https://example.supabase.co',
    key: 'public-key',
    deviceId: 'this-phone',
    fetch: (url, init) => {
      sent.push({ url: url instanceof Request ? url.url : String(url), init });
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    },
  });
  return { port, sent };
}

it('sends codes in the body, never in the address', async () => {
  const { port, sent } = answering(200, {});
  await port.getBoard({ partnerCode: 'OFC4M8T', memberCode: 'AACE77' });
  await port.getBoard({ partnerCode: 'OFC4M8T', bankerKey: 'MBPARTNER234' });
  expect(sent.map((s) => s.url)).toEqual(
    Array(2).fill('https://example.supabase.co/rest/v1/rpc/get_board'),
  );
  expect(sent.map((s) => JSON.parse(s.init?.body as string) as unknown)).toEqual([
    { p_device: 'this-phone', p_partner_code: 'OFC4M8T', p_member_code: 'AACE77' },
    { p_device: 'this-phone', p_partner_code: 'OFC4M8T', p_banker_key: 'MBPARTNER234' },
  ]);
});

it('returns a refusal as a value', async () => {
  const error = { code: 'PARTNER_NOT_FOUND', field: 'partnerCode' };
  const { port } = answering(200, { error });
  expect(await port.previewPartner('ZZZ2222')).toEqual({ error });
});

it('throws on a server fault, so the app says it couldn’t connect', async () => {
  const { port, sent } = answering(503, { message: 'paused' });
  await expect(port.previewPartner('OFC4M8T')).rejects.toThrow('preview_partner');
  // Sent once. The person decides whether to try again.
  expect(sent).toHaveLength(1);
});
