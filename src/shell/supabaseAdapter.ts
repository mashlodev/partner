import { PostgrestClient } from '@supabase/postgrest-js';
import type { Credential, DataPort, PortFailure } from './dataPort';

interface Options {
  /** The project's address, such as https://abc.supabase.co */
  readonly url: string;
  /** The publishable key. It is meant to be public: it only lets a phone call the functions below. */
  readonly key: string;
  readonly deviceId: string;
  readonly fetch?: typeof fetch;
}

/** A slow connection should end in a message, not an endless wait. */
const TIMEOUT_MS = 15_000;

const proof = (credential: Credential) => ({
  p_partner_code: credential.partnerCode,
  ...('bankerKey' in credential
    ? { p_banker_key: credential.bankerKey }
    : { p_member_code: credential.memberCode }),
});

/**
 * The shared data, reached only through the database functions in supabase/migrations. Refusals
 * come back as values. A dropped connection or a server fault throws, and the app says it couldn't
 * connect.
 */
export function createSupabaseAdapter({ url, key, deviceId, fetch }: Options): DataPort {
  const client = new PostgrestClient(`${url}/rest/v1`, {
    headers: { apikey: key },
    timeout: TIMEOUT_MS,
    ...(fetch && { fetch }),
  });

  async function call<T>(name: string, values: object): Promise<T | PortFailure> {
    const answer = await client.rpc(name, values);
    if (answer.error) throw new Error(`${name}: ${answer.error.message}`);
    return answer.data as T | PortFailure;
  }

  return {
    previewPartner: (partnerCode) => call('preview_partner', { p_partner_code: partnerCode }),
    identify: (partnerCode, memberCode) =>
      call('identify', {
        p_device: deviceId,
        p_partner_code: partnerCode,
        p_member_code: memberCode,
      }),
    getBoard: (credential) => call('get_board', { p_device: deviceId, ...proof(credential) }),
    createPartner: (id, terms, banker) =>
      call('create_partner', { p_device: deviceId, p_id: id, p_terms: terms, p_banker: banker }),
    requestJoin: (id, partnerCode, request) =>
      call('request_join', {
        p_device: deviceId,
        p_id: id,
        p_partner_code: partnerCode,
        p_request: request,
      }),
    send: (credential, id, event) =>
      call('send_event', { p_device: deviceId, p_id: id, p_event: event, ...proof(credential) }),
    resetMemberCode: (credential, id, memberId) =>
      call('reset_member_code', {
        p_device: deviceId,
        p_id: id,
        p_member_id: memberId,
        ...proof(credential),
      }),
    makeSpareKey: (credential, id) =>
      call('make_spare_key', { p_device: deviceId, p_id: id, ...proof(credential) }),
    useSpareKey: (id, partnerCode, spareKey) =>
      call('use_spare_key', {
        p_device: deviceId,
        p_id: id,
        p_partner_code: partnerCode,
        p_spare_key: spareKey,
      }),
    askForKey: (id, partnerCode) =>
      call('ask_for_key', { p_device: deviceId, p_id: id, p_partner_code: partnerCode }),
    collectKey: (id, partnerCode) =>
      call('collect_key', { p_device: deviceId, p_id: id, p_partner_code: partnerCode }),
    setPush: (credential, address) =>
      call('set_push', { p_device: deviceId, p_address: address, ...proof(credential) }),
    answerKeyRequest: (credential, number) =>
      call('answer_key_request', { p_device: deviceId, p_number: number, ...proof(credential) }),
  };
}
