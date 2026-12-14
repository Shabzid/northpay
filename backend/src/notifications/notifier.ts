/**
 * Outbound notifications (SMS / WhatsApp / Email). Providers are adapters:
 *   ConsoleNotifier   — sandbox: prints to the server log (this is where sandbox OTPs appear)
 *   InMemoryNotifier  — tests
 *   production: a BD SMS aggregator (e.g. via BTRC-approved gateway), WhatsApp Business Cloud API, SES/SMTP.
 * Message bodies are NOT persisted (they may contain OTPs); only a masked recipient and status are.
 */
export type Channel = 'SMS' | 'WHATSAPP' | 'EMAIL';

export interface OutboundMessage {
  channel: Channel;
  to: string;
  subject?: string;
  body: string;
  template: string;
}

export interface Notifier {
  readonly name: string;
  send(msg: OutboundMessage): Promise<{ providerRef: string }>;
}

export class ConsoleNotifier implements Notifier {
  readonly name = 'console';
  constructor(private readonly log: (line: string) => void = (l) => console.log(l)) {}
  async send(msg: OutboundMessage) {
    const ref = `console-${Date.now()}`;
    this.log(`[notify:${msg.channel}] to=${msg.to} template=${msg.template}\n${msg.body}`);
    return { providerRef: ref };
  }
}

export class InMemoryNotifier implements Notifier {
  readonly name = 'memory';
  readonly outbox: OutboundMessage[] = [];
  async send(msg: OutboundMessage) {
    this.outbox.push(msg);
    return { providerRef: `mem-${this.outbox.length}` };
  }
  last(template?: string) {
    return [...this.outbox].reverse().find((m) => !template || m.template === template);
  }
}

export function maskRecipient(to: string): string {
  if (to.includes('@')) {
    const [u, d] = to.split('@');
    return `${u!.slice(0, 2)}***@${d}`;
  }
  return `${to.slice(0, 6)}****${to.slice(-2)}`;
}
