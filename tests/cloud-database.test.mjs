import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { EMPTY_PROFILE } from "../lib/finance.ts";

const install = await readFile(new URL("../supabase/install.sql", import.meta.url), "utf8");

test("one-step installer creates missing tables, can run twice and isolates a saved watchlist", async () => {
  const db = new PGlite();
  const id = "11111111-1111-4111-8111-111111111111";
  try {
    await db.exec(`create schema auth; create role anon; create role authenticated;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub')::uuid $$;
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${id}');
      set request.jwt.claim.sub = '${id}';`);
    const ready = (await db.exec(install)).at(-1).rows[0];
    assert.deepEqual(ready, { status: "qinglan_ready", account_isolation: true, positions_enabled: true });
    const positions = [{ symbol: "MSFT", name: "微软", kind: "stock", currency: "USD", units: 1, cost: null, manualPrice: null, bucket: "equity" }];
    await db.exec("set role authenticated");
    await db.query("select public.qinglan_save_profile($1,0,$2)", [JSON.stringify({ ...EMPTY_PROFILE, positions }), id]);
    await db.exec("reset role");
    await db.exec(install);
    await db.exec("set role authenticated");
    assert.deepEqual((await db.query("select profile from public.qinglan_profiles")).rows[0].profile.positions, positions);
    await db.exec("set request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222'");
    assert.equal((await db.query("select * from public.qinglan_profile_versions")).rows.length, 0);
  } finally { await db.close(); }
});

test("database enforces private accounts, optimistic versions, bounded history and durable restart", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "qinglan-database-test-"));
  let db = new PGlite(directory);
  const first = "11111111-1111-4111-8111-111111111111", second = "22222222-2222-4222-8222-222222222222";
  const personal = { ...EMPTY_PROFILE, cash: 12345, savedAt: "2026-11-20T00:00:00.000Z" };
  let activeId = null;
  const signIn = async id => { activeId = id; await db.exec("reset role"); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id || ""]); await db.exec(`set role ${id ? "authenticated" : "anon"}`); };
  const save = (value, revision, expectedUser = activeId) => db.query("select public.qinglan_save_profile($1::jsonb, $2::bigint, $3::uuid) as saved", [JSON.stringify(value), revision, expectedUser]);
  try {
    await db.exec(`create schema auth; create role anon; create role authenticated;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated;
      insert into auth.users values ('${first}'), ('${second}');`);
    await db.exec(await readFile(new URL("../supabase/migrations/202611200001_asset_profiles.sql", import.meta.url), "utf8"));
    const upgrade = await readFile(new URL("../supabase/migrations/202612080001_positions.sql", import.meta.url), "utf8");
    await db.exec(upgrade);
    await t.test("anonymous access and direct writes are denied", async () => {
      await signIn(null);
      await assert.rejects(db.query("select * from public.qinglan_profiles"), { code: "42501" });
      await assert.rejects(save(personal, 0), { code: "42501" });
      await signIn(first);
      await assert.rejects(db.query("insert into public.qinglan_profiles values ($1,$2,1,now())", [first, JSON.stringify(personal)]), { code: "42501" });
    });
    await t.test("users cannot read or overwrite another account", async () => {
      const saved = await save(personal, 0); assert.equal(saved.rows[0].saved.revision, 1);
      await signIn(second);
      await assert.rejects(save(personal, 0, first), { code: "QF401" });
      assert.equal((await db.query("select * from public.qinglan_profiles")).rows.length, 0);
      assert.equal((await db.query("select * from public.qinglan_profile_versions")).rows.length, 0);
      await save({ ...personal, cash: 500 }, 0);
      assert.equal((await db.query("select profile from public.qinglan_profiles")).rows[0].profile.cash, 500);
      await signIn(first);
      assert.equal((await db.query("select profile from public.qinglan_profiles")).rows[0].profile.cash, 12345);
    });
    await t.test("a stale device cannot overwrite a newly committed version", async () => {
      await save({ ...personal, cash: 13000 }, 1);
      await assert.rejects(save({ ...personal, cash: 9 }, 1), { code: "QF409" });
      assert.equal((await db.query("select profile, revision from public.qinglan_profiles")).rows[0].revision, 2);
      assert.equal((await db.query("select count(*)::int as count from public.qinglan_profile_versions")).rows[0].count, 2);
    });
    await t.test("invalid/demo records and undeclared fields are rejected transactionally", async () => {
      for (const value of [{ ...personal, mode: "demo" }, { ...personal, apiKey: "not-allowed" }, { ...personal, cash: -1 }, { ...personal, income: null }, { ...personal, emergencyMonths: 25 }, { ...personal, useGoldQuote: "true" }]) {
        await assert.rejects(save(value, 2), { code: "QF422" });
      }
      assert.equal((await db.query("select revision from public.qinglan_profiles")).rows[0].revision, 2);
    });
    await t.test("history retains twenty versions; recovery is an additional save", async () => {
      for (let revision = 2; revision < 23; revision++) await save({ ...personal, cash: revision }, revision);
      const history = await db.query("select revision from public.qinglan_profile_versions order by revision");
      assert.equal(history.rows.length, 20); assert.equal(history.rows[0].revision, 4);
      const saved = await save(personal, 23); assert.equal(saved.rows[0].saved.revision, 24);
    });
    await t.test("database restart preserves the latest profile and account isolation", async () => {
      await db.close(); db = new PGlite(directory); await signIn(first);
      const row = (await db.query("select profile,revision from public.qinglan_profiles")).rows[0];
      assert.equal(row.profile.cash, 12345); assert.equal(row.revision, 24);
      await signIn(second); assert.equal((await db.query("select profile from public.qinglan_profiles")).rows[0].profile.cash, 500);
    });
    await t.test("upgrade preserves existing rows and old clients keep positions unless explicitly cleared", async () => {
      await db.exec("reset role");
      await db.exec(install);
      await db.exec(upgrade);
      await signIn(first);
      const stock = { symbol: "sz000001", name: "平安银行", kind: "stock", currency: "CNY", units: 5, cost: 55, manualPrice: null, bucket: "equity" };
      const watch = { symbol: "BRK.B", name: "Berkshire", kind: "stock", currency: "USD", units: 0, cost: null, manualPrice: null, bucket: "equity" };
      const positions = [stock, watch];
      const result = await save({ ...personal, positions }, 24);
      assert.deepEqual(result.rows[0].saved.profile.positions, positions);
      await assert.rejects(save({ ...personal, positions: [] }, 24), { code: "QF409" });
      const legacy = await save({ ...personal, cash: 2 }, 25);
      assert.deepEqual(legacy.rows[0].saved.profile.positions, positions);
      const invalid = [{ token: "bad" }, { name: "" }, { units: -1 }, { units: null }, { manualPrice: 0 },
        { cost: "5" }, { currency: "USD" }, { kind: "index" }, { symbol: "fund019442", kind: "fund" }, { bucket: null }];
      for (const rows of [null, [stock, stock], Array(201).fill(stock), ...invalid.map(patch => [{ ...stock, ...patch }])]) {
        await assert.rejects(save({ ...personal, positions: rows }, 26), { code: "QF422" });
      }
      const cleared = await save({ ...personal, positions: [] }, 26);
      assert.deepEqual(cleared.rows[0].saved.profile.positions, []);
      const prior = await db.query("select profile from public.qinglan_profile_versions where revision = 26");
      assert.deepEqual(prior.rows[0].profile.positions, positions);
      await signIn(second);
      assert.equal((await db.query("select * from public.qinglan_profile_versions where revision = 26")).rows.length, 0);
    });
  } finally { await db.close(); await rm(directory, { recursive: true, force: true }); }
});
