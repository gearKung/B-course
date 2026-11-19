import "server-only";

/** "Basic base64(아이디:비밀번호)"의 비밀번호가 비밀값과 같은지 (글자마다 같은 시간으로 비교) */
function isAdmin(header: string | null, adminKey: string) {
  if (!header?.startsWith("Basic ")) return false;
  let password = "";
  try {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    password = decoded.slice(decoded.indexOf(":") + 1);
  } catch {
    return false;
  }
  if (password.length !== adminKey.length) return false;
  let diff = 0;
  for (let i = 0; i < password.length; i++) diff |= password.charCodeAt(i) ^ adminKey.charCodeAt(i);
  return diff === 0;
}

/**
 * 운영자 확인용 주소(/api/trends, /api/usage) 잠금. 통과하면 null, 아니면 돌려줄 응답.
 * 비밀값(TRENDS_ADMIN_KEY, Vercel 환경변수)을 아는 사람만 본다.
 * 주소에 비밀값을 넣으면 방문 기록·서버 기록에 남아서, 브라우저 로그인 창으로 받는다 (아이디는 아무거나, 비밀번호 = 비밀값).
 * 비밀값을 정하지 않았으면 없는 주소처럼 404
 */
export function adminGate(req: Request): Response | null {
  const adminKey = process.env.TRENDS_ADMIN_KEY;
  if (!adminKey) return Response.json({ error: "Not found" }, { status: 404 });
  if (!isAdmin(req.headers.get("authorization"), adminKey)) {
    return new Response("로그인이 필요해요", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="bcourse-admin", charset="UTF-8"', "Cache-Control": "no-store" },
    });
  }
  return null;
}
