export interface WebFetchResult {
  url: string;
  title: string;
  text: string;
  truncated: boolean;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTitle(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m?.[1] ? stripHtml(m[1]).slice(0, 200) : '';
}

export async function fetchPublicPage(url: string, maxChars = 8000): Promise<WebFetchResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Некорректный URL');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Разрешены только http/https');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'PREPROMO-Bot/1.0 (+personal-assistant; research)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const contentType = response.headers.get('content-type') ?? '';
    const raw = await response.text();
    let text: string;
    let title = '';
    if (contentType.includes('html') || raw.trimStart().startsWith('<')) {
      title = extractTitle(raw);
      text = stripHtml(raw);
    } else {
      text = raw.trim();
    }
    const truncated = text.length > maxChars;
    return {
      url: parsed.toString(),
      title,
      text: text.slice(0, maxChars),
      truncated,
    };
  } finally {
    clearTimeout(timeout);
  }
}
