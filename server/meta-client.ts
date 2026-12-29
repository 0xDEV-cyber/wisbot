export interface MetaConfig {
  accessToken: string;
  phoneNumberId: string;
  verifyToken: string;
  appSecret: string;
  graphApiVersion: string;
}

export interface SendMessageResult {
  ok: boolean;
  waMessageId: string | null;
  error: string | null;
  httpStatus: number;
}

export interface VerifyConnectionResult {
  ok: boolean;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  error: string | null;
}

export function readMetaConfig(): MetaConfig {
  const versionRaw = (process.env.GRAPH_API_VERSION || 'v22.0').trim();
  const safeVersion = /^v\d+\.\d+$/.test(versionRaw) ? versionRaw : 'v22.0';
  return {
    accessToken: (process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    phoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    verifyToken: (process.env.WHATSAPP_VERIFY_TOKEN || '').trim(),
    appSecret: (process.env.META_APP_SECRET || '').trim(),
    graphApiVersion: safeVersion,
  };
}

export function isMetaApiConfigured(cfg: MetaConfig = readMetaConfig()): boolean {
  return Boolean(cfg.accessToken && cfg.phoneNumberId);
}

export async function sendWhatsAppTextMessage(
  to: string,
  body: string,
  cfg: MetaConfig = readMetaConfig()
): Promise<SendMessageResult> {
  if (!isMetaApiConfigured(cfg)) {
    return {
      ok: false,
      waMessageId: null,
      error: 'WhatsApp Cloud API credentials are not configured on the server.',
      httpStatus: 503,
    };
  }

  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: {
          preview_url: false,
          body: body.slice(0, 4096),
        },
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; code?: number };
    };

    if (!response.ok) {
      const msg = data.error?.message || `Meta Graph API returned HTTP ${response.status}.`;
      return {
        ok: false,
        waMessageId: null,
        error: msg,
        httpStatus: response.status,
      };
    }

    const waMessageId = data.messages?.[0]?.id || null;
    return {
      ok: true,
      waMessageId,
      error: null,
      httpStatus: response.status,
    };
  } catch (err) {
    return {
      ok: false,
      waMessageId: null,
      error: err instanceof Error ? err.message : 'Network error calling Meta Graph API.',
      httpStatus: 502,
    };
  }
}

export async function markWhatsAppMessageRead(
  waMessageId: string,
  cfg: MetaConfig = readMetaConfig()
): Promise<boolean> {
  if (!isMetaApiConfigured(cfg) || !waMessageId) {
    return false;
  }

  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: waMessageId,
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function verifyMetaApiConnection(
  cfg: MetaConfig = readMetaConfig()
): Promise<VerifyConnectionResult> {
  if (!isMetaApiConfigured(cfg)) {
    return {
      ok: false,
      displayPhoneNumber: null,
      verifiedName: null,
      error: 'Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in your server environment.',
    };
  }

  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}?fields=id,display_phone_number,verified_name`;
  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
      },
    });
    const data = (await response.json().catch(() => ({}))) as {
      display_phone_number?: string;
      verified_name?: string;
      error?: { message?: string };
    };
    if (!response.ok) {
      return {
        ok: false,
        displayPhoneNumber: null,
        verifiedName: null,
        error: data.error?.message || `Meta Graph API returned HTTP ${response.status}.`,
      };
    }
    return {
      ok: true,
      displayPhoneNumber: data.display_phone_number || null,
      verifiedName: data.verified_name || null,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      displayPhoneNumber: null,
      verifiedName: null,
      error: err instanceof Error ? err.message : 'Unable to reach Meta Graph API.',
    };
  }
}
