
import crypto from "crypto";

const GRAPH_API_VERSION = "v21.0";

function getEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variável de ambiente ausente: ${name}`);
  }
  return value;
}

function graphUrl(path: string) {
  return `https://graph.facebook.com/${GRAPH_API_VERSION}/${path}`;
}

/**
 * Envia uma mensagem de texto simples.
 */
export async function sendWhatsAppMessage(
  phoneNumberId: string,
  to: string,
  text: string
) {
  const token = getEnv("WHATSAPP_TOKEN");

  const res = await fetch(graphUrl(`${phoneNumberId}/messages`), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: text },
    }),
  });

  if (!res.ok) {
    const errorBody = await res.text();
    throw new Error(
      `Falha ao enviar mensagem WhatsApp: ${res.status} ${errorBody}`
    );
  }

  return res.json();
}

/**
 * Envia botões interativos de resposta.
 * A API do WhatsApp permite até 3 botões.
 */
export async function sendWhatsAppButtons(
  phoneNumberId: string,
  to: string,
  bodyText: string,
  buttons: { id: string; title: string }[]
) {
  const token = getEnv("WHATSAPP_TOKEN");

  const res = await fetch(graphUrl(`${phoneNumberId}/messages`), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: bodyText },
        action: {
          buttons: buttons.map((b) => ({
            type: "reply",
            reply: {
              id: b.id,
              title: b.title,
            },
          })),
        },
      },
    }),
  });

  if (!res.ok) {
    const errorBody = await res.text();
    throw new Error(
      `Falha ao enviar botões WhatsApp: ${res.status} ${errorBody}`
    );
  }

  return res.json();
}

/**
 * Envia uma lista interativa de opções.
 */
export async function sendWhatsAppList(
  phoneNumberId: string,
  to: string,
  bodyText: string,
  buttonText: string,
  rows: { id: string; title: string; description?: string }[],
  sectionTitle: string = "Opções"
) {
  const token = getEnv("WHATSAPP_TOKEN");

  const res = await fetch(graphUrl(`${phoneNumberId}/messages`), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "interactive",
      interactive: {
        type: "list",
        body: { text: bodyText },
        action: {
          button: buttonText,
          sections: [
            {
              title: sectionTitle,
              rows: rows.map((row) => ({
                id: row.id,
                title: row.title,
                ...(row.description
                  ? { description: row.description }
                  : {}),
              })),
            },
          ],
        },
      },
    }),
  });

  if (!res.ok) {
    const errorBody = await res.text();
    throw new Error(
      `Falha ao enviar lista WhatsApp: ${res.status} ${errorBody}`
    );
  }

  return res.json();
}

/**
 * Envia um template aprovado pela Meta.
 */
export async function sendWhatsAppTemplate(
  phoneNumberId: string,
  to: string,
  templateName: string,
  languageCode: string = "pt_BR",
  bodyParams: string[] = []
) {
  const token = getEnv("WHATSAPP_TOKEN");

  const res = await fetch(graphUrl(`${phoneNumberId}/messages`), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: templateName,
        language: { code: languageCode },
        components: bodyParams.length
          ? [
              {
                type: "body",
                parameters: bodyParams.map((text) => ({
                  type: "text",
                  text,
                })),
              },
            ]
          : undefined,
      },
    }),
  });

  if (!res.ok) {
    const errorBody = await res.text();
    throw new Error(
      `Falha ao enviar template WhatsApp: ${res.status} ${errorBody}`
    );
  }

  return res.json();
}

/**
 * Valida a assinatura X-Hub-Signature-256 enviada pela Meta.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  if (!signatureHeader) return false;

  const appSecret = getEnv("WHATSAPP_APP_SECRET");

  const expectedHash = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody, "utf-8")
    .digest("hex");

  const expectedSignature = `sha256=${expectedHash}`;

  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expectedSignature);

  if (a.length !== b.length) return false;

  return crypto.timingSafeEqual(a, b);
}

export type IncomingWhatsAppMessage = {
  phoneNumberId: string;
  from: string;
  name?: string;
  text: string;
  messageId: string;
  timestamp: string;
  interactiveId?: string;
};

/**
 * Extrai mensagens recebidas do webhook da Meta.
 */
export function parseIncomingMessages(
  payload: any
): IncomingWhatsAppMessage[] {
  const messages: IncomingWhatsAppMessage[] = [];

  const entries = payload?.entry ?? [];

  for (const entry of entries) {
    const changes = entry?.changes ?? [];

    for (const change of changes) {
      const value = change?.value;
      const phoneNumberId = value?.metadata?.phone_number_id;

      if (!phoneNumberId) continue;

      const contacts = value?.contacts ?? [];
      const incoming = value?.messages ?? [];

      for (const msg of incoming) {
        const contact = contacts.find(
          (c: any) => c.wa_id === msg.from
        );

        let text = "";
        let interactiveId: string | undefined;

        if (msg.type === "text") {
          text = msg.text?.body ?? "";
        } else if (msg.type === "interactive") {
          const reply =
            msg.interactive?.button_reply ??
            msg.interactive?.list_reply;

          if (!reply?.id) continue;

          interactiveId = reply.id;
          text = reply.title ?? "";
        } else {
          continue;
        }

        messages.push({
          phoneNumberId,
          from: msg.from,
          name: contact?.profile?.name,
          text,
          interactiveId,
          messageId: msg.id,
          timestamp: msg.timestamp,
        });
      }
    }
  }

  return messages;
}
