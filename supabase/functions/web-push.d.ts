// The parts used by send-reminders, for the type checker. Supabase fetches the real one itself.
declare module 'npm:web-push@4.0.0' {
  interface Address {
    readonly endpoint: string;
    readonly keys: { readonly p256dh: string; readonly auth: string };
  }
  export function generateRequestDetails(
    address: Address,
    payload: string,
    options: {
      readonly vapidDetails: {
        readonly subject: string;
        readonly publicKey: string;
        readonly privateKey: string;
      };
      readonly TTL: number;
      readonly urgency: string;
    },
  ): {
    readonly endpoint: string;
    readonly method: string;
    readonly headers: Record<string, string>;
    readonly body: BodyInit;
  };
}
