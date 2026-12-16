import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {backupPage} from "../src/backup.ts";

test("ChatGuard — все таблицы, составные ключи, двоичные данные и границы страниц", async t=>{
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec(readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
  db.exec("CREATE TABLE _cf_private(x); CREATE TABLE demo(k TEXT, v INTEGER, PRIMARY KEY(k,v)) WITHOUT ROWID; CREATE TABLE extra(id INTEGER PRIMARY KEY)");
  for(let i=0;i<1002;i++){
    db.prepare("INSERT INTO demo VALUES(?,?)").run("тест%20&+",i);
    db.prepare("INSERT INTO extra VALUES(?)").run(i-300);
  }
  db.exec("INSERT INTO g_avatars VALUES('key',X'00FF01')");
  const q=async(sql,args=[])=>{
    const st=db.prepare(sql);
    st.setReturnArrays(true);
    return st.all(...args);
  };
  const get=(path="")=>backupPage(new URL("https://example.org/bot/backup"+path),q,(data,status=200)=>({data,status}));
  const {tables}=(await get()).data;
  assert.ok(tables.length>=82);
  assert.ok(!tables.some(t=>t.name.startsWith("_cf_")||t.name.startsWith("sqlite_")));
  for(const {name} of tables){
    const rows=[];
    let after=0;
    do {
      const {data,status}=await get("?table="+name+"&after="+after);
      assert.equal(status,200);
      assert.ok(data.cols.length);
      rows.push(...data.rows);
      after=data.next;
    } while(after);
    assert.deepEqual(rows,await q('SELECT * FROM "' + name + '"').then(a=>name==="g_avatars"?[["key",{b64:"AP8B"}]]:a));
  }
  for(const table of ["_cf_private","sqlite_master","demo%20x","unknown"]) assert.ok((await get("?table="+table)).status>=400);
  assert.equal((await get("?table=demo&after=bad")).status,400);
});
