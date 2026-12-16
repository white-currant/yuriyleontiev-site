// ChatGuard сохраняет таблицы порциями. Курсор передаётся в URL без дополнительного кодирования.
type Query = (sql: string, args?: any[]) => Promise<any[][]>;
const catalog = `SELECT name, sql FROM sqlite_master WHERE type='table'
  AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name NOT GLOB 'd1_*'`;
const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';

function encode(value: any) {
  if (!Array.isArray(value) && !(value instanceof ArrayBuffer) && !ArrayBuffer.isView(value)) return value;
  const bytes = ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : new Uint8Array(value);
  let raw = "";
  for (let i=0; i<bytes.length; i+=8192) raw += String.fromCharCode(...bytes.subarray(i,i+8192));
  return { b64: btoa(raw) };
}

export async function backupPage(url: URL, q: Query, json: (body: unknown, status?: number) => Response) {
  const name = url.searchParams.get("table");
  if (name === null) {
    const tables = (await q(catalog + " ORDER BY name")).map(([name,sql]) => ({name,sql}));
    return json({tables});
  }
  if (!/^[a-zA-Z0-9_]+$/.test(name)) return json({error:"table"},400);
  const [entry] = await q(catalog + " AND name=?", [name]);
  if (!entry) return json({error:"table"},404);
  const table = quote(name);
  const info = await q(`PRAGMA table_info(${table})`);
  const cols = info.map(r => r[1]);
  const keys = /WITHOUT\s+ROWID/i.test(entry[1])
    ? info.filter(r => r[5]>0).sort((a,b)=>a[5]-b[5]).map(r=>quote(r[1]))
    : ["rowid"];
  const after = url.searchParams.get("after") || "0";
  let args: any[] = [];
  if (after !== "0") {
    try {
      args = JSON.parse(decodeURIComponent(atob(after.replaceAll("-", "+").replaceAll("_", "/"))));
      if (!Array.isArray(args) || args.length!==keys.length ||
          args.some(v => typeof v!=="string" && !Number.isSafeInteger(v))) throw Error();
    } catch { return json({error:"cursor"},400); }
  }
  const order = keys.join(",");
  const where = args.length ? `WHERE (${order}) > (${args.map(()=>"?").join(",")})` : "";
  const limit = name==="g_avatars" ? 20 : 500;
  const page = await q(`SELECT ${order}, * FROM ${table} ${where} ORDER BY ${order} LIMIT ${limit}`,args);
  const next = page.length===limit ? btoa(encodeURIComponent(JSON.stringify(page[limit-1].slice(0,keys.length)))).replaceAll("+","-").replaceAll("/","_") : null;
  return json({cols,rows:page.map(row=>row.slice(keys.length).map(encode)),next});
}
