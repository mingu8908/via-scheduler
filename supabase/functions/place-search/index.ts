// @ts-nocheck  (Deno 코드라 앱 TypeScript 검사에서 제외)
// via-scheduler: 장소 검색 (Google Places API, Text Search)
// ---------------------------------------------------------------------
// 앱에서 supabase.functions.invoke('place-search', { body: { query, lat, lng, language } }) 로 부릅니다.
// Google API 키는 앱이 아니라 여기(서버)에만 있습니다: Supabase 대시보드 > Edge Functions > Secrets 에
//   GOOGLE_PLACES_KEY = (Google Cloud 에서 만든 키)
// 로그인한 사용자만 부를 수 있습니다 (기본 설정인 Verify JWT 를 켠 채로 두세요).

const FIELDS = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.primaryTypeDisplayName',
].join(',');

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  const key = Deno.env.get('GOOGLE_PLACES_KEY');
  if (!key) return json({ error: 'GOOGLE_PLACES_KEY is not set' }, 500);

  let input: { query?: string; lat?: number | null; lng?: number | null; language?: string };
  try {
    input = await req.json();
  } catch {
    return json({ error: 'Bad request' }, 400);
  }
  const query = (input.query ?? '').trim().slice(0, 100);
  if (!query) return json({ results: [] });

  const body: Record<string, unknown> = { textQuery: query, pageSize: 8, languageCode: input.language === 'ko' ? 'ko' : 'en' };
  if (typeof input.lat === 'number' && typeof input.lng === 'number') {
    // 가까운 곳 먼저 (반경 30km)
    body.locationBias = { circle: { center: { latitude: input.lat, longitude: input.lng }, radius: 30000 } };
  }

  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS },
    body: JSON.stringify(body),
  });
  if (!res.ok) return json({ error: `Google ${res.status}`, detail: await res.text() }, 502);

  const data = (await res.json()) as {
    places?: {
      id: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude: number; longitude: number };
      primaryTypeDisplayName?: { text?: string };
    }[];
  };
  const results = (data.places ?? [])
    .filter((p) => p.location)
    .map((p) => ({
      externalId: p.id,
      name: p.displayName?.text ?? query,
      address: p.formattedAddress ?? null,
      category: p.primaryTypeDisplayName?.text ?? null,
      lat: p.location!.latitude,
      lng: p.location!.longitude,
    }));
  return json({ results });
});
