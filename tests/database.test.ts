import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { planPrice, type PlanSelection } from "../src/lib/plans.ts";
import { PGlite } from "@electric-sql/pglite";
const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const newUser = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const project = "33333333-3333-4333-8333-333333333333";
const taskId = "44444444-4444-4444-8444-444444444444";
const migrations = new URL("../supabase/migrations/", import.meta.url);
const advancedMigration = "20261106143612_orbi_ultra_advanced.sql";
async function createDatabase({ beforeAdvanced = false } = {}) {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;insert into auth.users values('${userA}'),('${userB}');`,
    );
    for (const name of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
      if (beforeAdvanced && name === advancedMigration) break;
      if (name.endsWith("_orbi_account_plans.sql")) {
        for (const id of [userA, userB]) {
          await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${id}',false);insert into public.orbi_tasks(user_id,title) values('${id}','Existing workspace');reset role;`);
        }
      }
      await db.exec(await readFile(new URL(name, migrations), "utf8"));
    }
    await db.exec(`select set_config('request.jwt.claim.sub','',false);delete from public.orbi_tasks where title='Existing workspace';insert into auth.users values('${newUser}');`);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
test("migration: grants, RLS, ownership, recurrence and atomic import", async () => {
  const db = await createDatabase();
  try {
    await db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${userA}',false);insert into public.orbi_projects(id,user_id,name) values('${project}','${userA}','Projeto A');insert into public.orbi_tasks(id,user_id,title,project_id,recurrence,due_date) values('${taskId}','${userA}','Tarefa A','${project}','weekly','2026-10-23');`,
    );
    await db.query("select public.orbi_complete_task($1)", [taskId]);
    // An editor opened at revision 0 cannot undo a completion or reset recurrence.
    const stale = await db.query("update public.orbi_tasks set notes='Old editor' where id=$1 and user_id=$2 and revision=0 returning id", [taskId, userA]);
    assert.equal(stale.rows.length, 0);
    const afterCompletion = await db.query<{ revision: number; status: string; recurrence_spawned: boolean }>("select revision,status,recurrence_spawned from public.orbi_tasks where id=$1", [taskId]);
    assert.deepEqual(afterCompletion.rows[0], { revision: 1, status: "done", recurrence_spawned: true });
    const fresh = await db.query("update public.orbi_tasks set notes='Fresh editor' where id=$1 and revision=1 returning id", [taskId]);
    assert.equal(fresh.rows.length, 1);
    assert.equal((await db.query("update public.orbi_tasks set notes='Stale again' where id=$1 and revision=1 returning id", [taskId])).rows.length, 0);

    await db.query("select public.orbi_complete_task($1)", [taskId]);
    let result = await db.query<{ count: number }>(
      "select count(*)::int as count from public.orbi_tasks",
    );
    assert.equal(result.rows[0].count, 2);
    await db.query(
      "update public.orbi_tasks set status='todo',completed_at=null where id=$1",
      [taskId],
    );
    await db.query("select public.orbi_complete_task($1)", [taskId]);
    result = await db.query(
      "select count(*)::int as count from public.orbi_tasks",
    );
    assert.equal(result.rows[0].count, 2);
    await db.exec(
      `select set_config('request.jwt.claim.sub','${userB}',false);`,
    );
    result = await db.query(
      "select count(*)::int as count from public.orbi_tasks",
    );
    assert.equal(result.rows[0].count, 0);
    const changed = await db.query(
      "update public.orbi_tasks set title=$1 where id=$2 returning id",
      ["hacked", taskId],
    );
    assert.equal(changed.rows.length, 0);
    const own = await db.query<{ id: string }>(
      "insert into public.orbi_tasks(user_id,title) values($1,'Own task') returning id",
      [userB],
    );
    await assert.rejects(
      db.query("update public.orbi_tasks set user_id=$1 where id=$2", [
        userA,
        own.rows[0].id,
      ]),
      /row-level security/,
    );
    await db.query("delete from public.orbi_tasks where id=$1", [
      own.rows[0].id,
    ]);
    await assert.rejects(
      db.query("select public.orbi_complete_task($1)", [taskId]),
      /Task unavailable/,
    );
    await assert.rejects(
      db.query("insert into public.orbi_tasks(user_id,title) values($1,$2)", [
        userA,
        "Wrong owner",
      ]),
      /Authentication required|row-level security/,
    );
    await assert.rejects(
      db.query(
        "insert into public.orbi_tasks(user_id,title,project_id) values($1,$2,$3)",
        [userB, "Wrong project", project],
      ),
      /foreign key/,
    );
    const invalidBackup = {
      version: 1,
      categories: [],
      projects: [
        { id: "55555555-5555-4555-8555-555555555555", name: "Must roll back" },
      ],
      tasks: [
        {
          id: "66666666-6666-4666-8666-666666666666",
          title: "",
          category: "Pessoal",
          priority: "medium",
          status: "todo",
          recurrence: "none",
          checklist: [],
          created_at: "2026-10-23T12:00:00Z",
          completed_at: null,
        },
      ],
    };
    await assert.rejects(
      db.query("select public.orbi_import_backup($1)", [
        JSON.stringify(invalidBackup),
      ]),
      /check constraint/,
    );
    result = await db.query(
      "select count(*)::int as count from public.orbi_projects",
    );
    assert.equal(result.rows[0].count, 0);
    // Same source task and project IDs in another account must be remapped together.
    const importedBackup = {
      version: 1, categories: ["Pessoal"],
      projects: [{ id: project, name: "Projeto B importado" }],
      tasks: [{ id: taskId, title: "Conteúdo de B", notes: "Privado B", category: "Pessoal", priority: "medium", status: "todo", due_date: null, project_id: project, recurrence: "none", recurrence_spawned: false, checklist: [], created_at: "2026-10-23T12:00:00Z", completed_at: null }],
    };
    const imported = await db.query<{ result: { tasks_imported: number; tasks_skipped: number; projects_imported: number; projects_skipped: number } }>("select public.orbi_import_backup($1) as result", [JSON.stringify(importedBackup)]);
    assert.equal(imported.rows[0].result.tasks_imported, 1);
    assert.equal(imported.rows[0].result.projects_imported, 1);
    const importedTask = (await db.query<{ id: string; project_id: string; title: string; revision: number }>("select id,project_id,title,revision from public.orbi_tasks")).rows[0];
    assert.notEqual(importedTask.id, taskId);
    assert.notEqual(importedTask.project_id, project);
    assert.equal(importedTask.title, "Conteúdo de B");
    assert.equal(importedTask.revision, 0);
    assert.equal((await db.query<{ name: string }>("select name from public.orbi_projects where id=$1", [importedTask.project_id])).rows[0].name, "Projeto B importado");
    const repeated = await db.query<{ result: { tasks_imported: number; tasks_skipped: number; projects_imported: number; projects_skipped: number } }>("select public.orbi_import_backup($1) as result", [JSON.stringify(importedBackup)]);
    assert.equal(repeated.rows[0].result.tasks_imported, 0);
    assert.equal(repeated.rows[0].result.tasks_skipped, 1);
    assert.equal(repeated.rows[0].result.projects_imported, 0);
    assert.equal(repeated.rows[0].result.projects_skipped, 1);
    // Exported destination IDs are recognized too; imported items are not duplicated.
    const exported = { ...importedBackup, projects: [{ id: importedTask.project_id, name: "Projeto B importado" }], tasks: [{ ...importedBackup.tasks[0], id: importedTask.id, project_id: importedTask.project_id }] };
    const reexported = await db.query<{ result: { tasks_skipped: number } }>("select public.orbi_import_backup($1) as result", [JSON.stringify(exported)]);
    assert.equal(reexported.rows[0].result.tasks_skipped, 1);
    await db.exec(`select set_config('request.jwt.claim.sub','${userA}',false);`);
    assert.equal((await db.query<{ title: string }>("select title from public.orbi_tasks where id=$1", [taskId])).rows[0].title, "Tarefa A");
    assert.equal((await db.query("select id from public.orbi_tasks where id=$1", [importedTask.id])).rows.length, 0);
    await db.exec("set role anon;");
    await assert.rejects(db.query("select public.orbi_import_backup($1)", [JSON.stringify(importedBackup)]), /permission denied/);

    await assert.rejects(
      db.query("select * from public.orbi_tasks"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select public.orbi_complete_task($1)", [taskId]),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});

test("category deletion is enforced by RPC and direct DELETE, with ownership and cascade safety", async () => {
  const db = await createDatabase();
  try {
    await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${userA}',false);`);
    await db.query("insert into public.orbi_categories(user_id,name) values(auth.uid(),'Saúde'),(auth.uid(),'Lazer'),(auth.uid(),'Pessoal')");
    const deleted = await db.query<{ deleted: boolean }>("select public.orbi_delete_category('Lazer') as deleted");
    assert.equal(deleted.rows[0].deleted, true);
    await assert.rejects(db.query("select public.orbi_delete_category('Lazer')"), /Category unavailable/);
    await assert.rejects(db.query("select public.orbi_delete_category('Pessoal')"), /Invalid custom category/);
    await assert.rejects(db.query("delete from public.orbi_categories where name='Pessoal'"), /Built-in category/);
    await assert.rejects(db.query("select public.orbi_delete_category(null)"), /Invalid custom category/);
    for (const status of ["todo", "doing", "done"]) {
      const completed = status === "done" ? "now()" : "null";
      await db.exec(`insert into public.orbi_tasks(user_id,title,category,status,completed_at) values(auth.uid(),'Consulta','Saúde','${status}',${completed})`);
      await assert.rejects(db.query("select public.orbi_delete_category('Saúde')"), /Category has tasks/);
      await assert.rejects(db.query("delete from public.orbi_categories where name='Saúde'"), /Category has tasks/);
      assert.equal((await db.query("select name from public.orbi_categories where name='Saúde'")).rows.length, 1);
      await db.query("update public.orbi_tasks set category='Pessoal' where category='Saúde'");
    }
    // An empty category can be removed after its last task is reassigned.
    await db.query("select public.orbi_delete_category('Saúde')");
    await db.exec(`select set_config('request.jwt.claim.sub','${userB}',false);`);
    await db.query("insert into public.orbi_categories(user_id,name) values(auth.uid(),'Saúde'),(auth.uid(),'Só B')");
    await db.query("insert into public.orbi_tasks(user_id,title,category) values(auth.uid(),'Tarefa de B','Saúde')");
    await db.exec(`select set_config('request.jwt.claim.sub','${userA}',false);`);
    await assert.rejects(db.query("select public.orbi_delete_category('Só B')"), /Category unavailable/);
    assert.equal((await db.query("delete from public.orbi_categories where name='Só B' returning name")).rows.length, 0);
    await db.query("insert into public.orbi_categories(user_id,name) values(auth.uid(),'Saúde')");
    await db.query("select public.orbi_delete_category('Saúde')");
    // Functions remain invoker-only with a fixed search path and restricted access.
    const functions = await db.query<{ prosecdef: boolean; proconfig: string[]; can_call: boolean }>(
      "select prosecdef,proconfig,has_function_privilege('anon',oid,'EXECUTE') as can_call from pg_proc where proname in ('orbi_delete_category','orbi_lock_category_changes','orbi_guard_category_delete')",
    );
    assert.equal(functions.rows.length, 3);
    for (const fn of functions.rows) {
      assert.equal(fn.prosecdef, false);
      assert.ok(fn.proconfig.some((item) => item.startsWith("search_path=")));
      assert.equal(fn.can_call, false);
    }
    // Guards must not prevent removal of an auth user and their own data.
    await db.exec(`reset role;delete from auth.users where id='${userA}';`);
    assert.equal((await db.query("select id from public.orbi_categories where user_id=$1", [userA])).rows.length, 0);
    assert.equal((await db.query("select id from public.orbi_tasks where user_id=$1", [userA])).rows.length, 0);
    assert.equal((await db.query("select id from public.orbi_categories where user_id=$1", [userB])).rows.length, 2);
    await db.exec("set role anon;");
    await assert.rejects(db.query("select public.orbi_delete_category('Saúde')"), /permission denied/);
  } finally {
    await db.close();
  }
});

test("plan transitions preserve the archive and enforce workspace permissions", async () => {
  const db = await createDatabase();
  const plan = async (selection: PlanSelection, version: number, key: string) =>
    (await db.query<{ result: string }>(
      "select public.orbi_change_plan($1,$2,$3,$4) as result",
      [selection.plan, selection.period, version, key],
    )).rows[0].result;
  const subscription = () => db.query<{ plan: string; courtesy: boolean; amount_cents: number; version: number }>(
    "select plan, courtesy, amount_cents, version from public.orbi_subscriptions",
  );
  const basic = { plan: "basic", period: "free" } as const;
  const pro = { plan: "pro", period: "annual" } as const;
  const ultra = { plan: "ultra", period: "monthly" } as const;
  const annualUltra = { plan: "ultra", period: "annual" } as const;
  const monthlyPro = { plan: "pro", period: "monthly" } as const;

  try {
    const prices = await db.query<{ plan: string; period: string; amount_cents: number }>(
      "select plan,period,amount_cents from orbi_private.plan_prices",
    );
    assert.equal(prices.rows.length, 5);
    for (const selection of [basic, pro, ultra, annualUltra, monthlyPro]) {
      assert.equal(prices.rows.find(({ plan, period }) => plan === selection.plan && period === selection.period)?.amount_cents,
        planPrice(selection));
    }
    await db.exec("set role anon;");
    await assert.rejects(plan(pro, 0, project), /permission denied/);
    await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${userA}',false);`);
    assert.deepEqual((await subscription()).rows, [{ plan: "pro", courtesy: true, amount_cents: 0, version: 0 }]);

    await db.exec(`insert into public.orbi_tasks(id,user_id,title,recurrence) values('${taskId}','${userA}','Arquivo privado','weekly');`);
    assert.equal(await plan(basic, 0, project), "changed");
    assert.equal(await plan(basic, 0, project), "replayed");
    assert.equal(await plan(ultra, 0, taskId), "conflict");
    assert.equal(await plan(ultra, 1, project), "conflict");
    assert.deepEqual((await subscription()).rows, [{ plan: "basic", courtesy: false, amount_cents: 0, version: 1 }]);
    assert.equal((await db.query("select title from public.orbi_tasks")).rows.length, 1);
    for (const statement of [
      `update public.orbi_tasks set title='Blocked' where id='${taskId}'`,
      `delete from public.orbi_tasks where id='${taskId}'`,
      `insert into public.orbi_projects(user_id,name) values('${userA}','Blocked')`,
      `insert into public.orbi_categories(user_id,name) values('${userA}','Blocked')`,
      `select public.orbi_complete_task('${taskId}')`,
    ]) await assert.rejects(db.query(statement), /ORBI_CLOUD_PLAN_REQUIRED/);
    await assert.rejects(db.query("update public.orbi_subscriptions set plan='ultra'"), /permission denied/);
    await assert.rejects(db.query("delete from public.orbi_plan_changes"), /permission denied/);
    await assert.rejects(db.query("select * from orbi_private.plan_prices"), /permission denied/);
    assert.equal((await db.query("select version from public.orbi_plan_changes")).rows.length, 1);

    assert.equal(await plan(pro, 1, taskId), "changed");
    assert.equal(await plan(pro, 1, taskId), "replayed");
    assert.equal(await plan(ultra, 2, newUser), "changed");
    assert.equal(await plan(pro, 1, taskId), "replayed");
    assert.deepEqual((await subscription()).rows, [{ plan: "ultra", courtesy: false, amount_cents: 1000, version: 3 }]);
    await db.query("select public.orbi_complete_task($1)", [taskId]);
    assert.equal((await db.query("select title from public.orbi_tasks")).rows.length, 2);

    await db.exec(`select set_config('request.jwt.claim.sub','${newUser}',false);`);
    assert.deepEqual((await subscription()).rows, []);
    assert.deepEqual((await db.query("select version from public.orbi_plan_changes")).rows, []);
    assert.deepEqual((await db.query("select title from public.orbi_tasks")).rows, []);
    await assert.rejects(db.query("insert into public.orbi_tasks(user_id,title) values($1,'Blocked')", [newUser]), /ORBI_CLOUD_PLAN_REQUIRED/);
    assert.equal(await plan(basic, 0, project), "unchanged");
    assert.equal(await plan(pro, 0, project), "changed");
    assert.deepEqual((await subscription()).rows, [{ plan: "pro", courtesy: false, amount_cents: 4788, version: 1 }]);
    await db.query("insert into public.orbi_tasks(user_id,title) values($1,'Synced')", [newUser]);
  } finally {
    await db.close();
  }
});

test("administration roles are enforced by RPC and expose only enrolled accounts", async () => {
  const db = await createDatabase();
  const read = async (section: string, filters = {}) =>
    (await db.query<{ result: unknown }>("select public.orbi_admin_read($1,$2) as result",
      [section, JSON.stringify(filters)])).rows[0].result;
  try {
    await db.exec(`update auth.users set email='orbi@example.invalid',email_confirmed_at=now() where id='${userA}';
      insert into orbi_private.admin_roles values ('${userB}', 'support');
      set role anon;`);
    await assert.rejects(read("roles"), /permission denied/);
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${userA}',false);`);
    assert.deepEqual(await read("roles"), []);
    await assert.rejects(read("users"), /insufficient_privilege|permission denied/i);
    await assert.rejects(db.query("select * from orbi_private.admin_accounts"), /permission denied/);
    await assert.rejects(db.query("select public.orbi_admin_action('probe',null,null,null,$1)", [project]), /insufficient_privilege|permission denied/i);
    await db.exec(`select set_config('request.jwt.claim.sub','${userB}',false);`);
    assert.deepEqual(await read("roles"), ["support"]);
    const list = await read("users", { q: "ORBI@example.invalid", confirmed: "true" }) as { id: string; email: string }[];
    assert.deepEqual(list.map(({ id, email }) => ({ id, email })), [{ id: userA, email: "orbi@example.invalid" }]);
    assert.equal(await read("user", { id: newUser }), null);
    await assert.rejects(read("subscriptions"), /insufficient_privilege|permission denied/i);
    await assert.rejects(read("audit"), /insufficient_privilege|permission denied/i);
    await db.exec(`select set_config('request.jwt.claim.sub','${newUser}',false); select public.orbi_enrol();`);
    await db.exec(`select set_config('request.jwt.claim.sub','${userB}',false);`);
    const enrolled = await read("user", { id: newUser }) as { account: { plan: string }; quota: object };
    assert.equal(enrolled.account.plan, "basic");
    assert.deepEqual(enrolled.quota, { tasks: 0, projects: 0, categories: 0 });
  } finally {
    await db.close();
  }
});

test("simulated documents reconcile plan changes, renewals, retries, refunds and admin audit", async () => {
  const db = await createDatabase();
  type Result = { result: string; id: string | null; reference: string };
  const key = (n: number) => `6d62798e-2026-4000-8000-${String(n).padStart(12, "0")}`;
  const action = async (operation: string, n: number, subject?: string, invoice?: string, input?: string) =>
    (await db.query<{ result: Result }>("select public.orbi_admin_action($1,$2,$3,$4,$5) as result",
      [operation, subject ?? null, invoice ?? null, input ?? null, key(n)])).rows[0].result;
  const read = async <T>(section: string, filters = {}) =>
    (await db.query<{ result: T }>("select public.orbi_admin_read($1,$2) as result",
      [section, JSON.stringify(filters)])).rows[0].result;
  const current = async () => (await db.query<{ result: { invoices: { id: string; credit_cents: number; amount_cents: number }[] } }>(
    "select public.orbi_my_billing() as result")).rows[0].result;
  try {
    const dates = (await db.query<{ feb: string; mar: string; annual: string }>(
      "select orbi_private.cycle_date('2027-01-31 12:00Z','monthly',1)::text as feb, orbi_private.cycle_date('2027-01-31 12:00Z','monthly',2)::text as mar, orbi_private.cycle_date('2028-02-29 12:00Z','annual',1)::text as annual",
    )).rows[0];
    assert.match(dates.feb, /^2027-02-28 12:00/);
    assert.match(dates.mar, /^2027-03-31 12:00/);
    assert.match(dates.annual, /^2029-02-28 12:00/);
    await db.exec(`insert into orbi_private.admin_roles values ('${userA}','owner');
      set role authenticated; select set_config('request.jwt.claim.sub','${userB}',false);`);
    await db.query("select public.orbi_change_plan('pro','monthly',0,$1)", [key(1)]);
    assert.equal((await current()).invoices[0].amount_cents, 500);
    // Fix the billing clock halfway through the first cycle without changing the UI clock.
    await db.exec(`reset role; update orbi_private.invoices set period_start=now()-interval '15 days',
      period_end=now()+interval '15 days' where account_id='${userB}'; set role authenticated;`);
    const quote = (await db.query<{ result: object }>(
      "select public.orbi_my_billing('ultra','monthly') as result")).rows[0].result;
    assert.deepEqual(quote, { credit_added: 250, credit_used: 250, charge: 750, balance: 0 });
    await db.query("select public.orbi_change_plan('ultra','monthly',1,$1)", [key(2)]);
    await db.query("select public.orbi_change_plan('ultra','monthly',1,$1)", [key(2)]);
    assert.deepEqual((await current()).invoices.map((invoice) => [invoice.amount_cents, invoice.credit_cents]),
      [[1000, 250], [500, 0]]);

    await db.exec(`select set_config('request.jwt.claim.sub','${userA}',false);`);
    assert.equal((await current()).invoices.length, 0);
    const created = await action("create", 3);
    assert.equal(created.id, key(3));
    assert.deepEqual(await action("create", 3), created);
    assert.equal((await action("decline", 4, key(3))).result, "done");
    assert.equal((await action("advance", 5, key(3))).result, "rejected");
    type Detail = { account: { state: string; synthetic: boolean }; invoices: {
      id: string; status: string; refundable: number; movements: { kind: string; amount_cents: number }[];
    }[] };
    const details = () => read<Detail>("subscription", { id: key(3) });
    let demo = await details();
    assert.equal(demo.account.state, "overdue");
    const invoice = demo.invoices.find((i) => i.status === "open");
    assert.ok(invoice);
    assert.deepEqual(invoice.movements.map(({ kind, amount_cents }) => ({ kind, amount_cents })),
      [{ kind: "failure", amount_cents: 500 }]);
    assert.equal((await action("retry", 6, key(3), invoice.id)).result, "done");
    assert.equal((await action("refund", 7, key(3), invoice.id, "200")).result, "done");
    assert.equal((await action("refund", 8, key(3), invoice.id, "301")).result, "rejected");
    assert.equal((await action("refund", 9, userB, invoice.id, "100")).result, "rejected");
    assert.equal((await action("probe", 10)).result, "done");
    demo = await details();
    assert.equal(demo.account.state, "active");
    assert.equal(demo.invoices.find((i) => i.id === invoice.id)?.refundable, 300);
    const audit = await read<{ request_id: string; reason: string }[]>("audit", { reference: key(8) });
    assert.deepEqual(audit.map(({ request_id, reason }) => [request_id, reason]), [[key(8), "refund_limit"]]);
    assert.equal((await read<unknown[]>("operations")).length, 1);
    assert.equal((await read<unknown[]>("subscriptions", { cohort: "sandbox" })).length, 1);
    const metrics = await read<{ mrr: number; billed: number; received: number; failures: number }>("overview");
    assert.deepEqual([metrics.mrr, metrics.billed, metrics.received, metrics.failures], [1000, 1250, 1250, 0]);
    const testMetrics = await read<{ mrr: number; failures: number }>("overview", { cohort: "sandbox" });
    assert.equal(testMetrics.mrr, 500);
    assert.equal(testMetrics.failures, 1);
    assert.equal((await action("change", 11, key(3), undefined, "basic/free")).result, "done");
    const downgrade = await read<{ changes: { previous_plan: string; plan: string }[]; account: { credit_cents: number; next_at: null } }>("subscription", { id: key(3) });
    assert.deepEqual(downgrade.changes.map(({ previous_plan, plan }) => [previous_plan, plan]), [["pro", "basic"]]);
    assert.deepEqual([downgrade.account.credit_cents, downgrade.account.next_at], [300, null]);

    await db.exec(`reset role; update orbi_private.billing_accounts
      set anchor_at=clock_timestamp()-interval '2 months', next_at=clock_timestamp()-interval '1 month'
      where id='${userB}'; set role authenticated;`);
    assert.equal((await action("renew_due", 12)).result, "done");
    assert.deepEqual(await action("renew_due", 12), { result: "done", id: null, reference: key(12) });
    assert.equal((await read<Detail>("subscription", { id: userB })).invoices.length, 3);
  } finally {
    await db.close();
  }
});

test("Ultra collaboration enforces membership, plan changes and private downloads", async () => {
  const db = await createDatabase();
  const key = (n: number) => `ca654376-2026-4000-8000-${String(n).padStart(12, "0")}`;
  const signIn = async (id: string) => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  };
  const plan = async (value: "ultra" | "pro" | "basic", version: number, request: number) =>
    (await db.query<{ value: string }>("select public.orbi_change_plan($1,$2,$3,$4) as value",
      [value, value === "basic" ? "free" : "monthly", version, key(request)])).rows[0].value;
  const write = async (operation: string, id: string, fields: object = {}) =>
    (await db.query<{ value: string }>("select public.orbi_team_write($1,$2,$3) as value",
      [operation, id, JSON.stringify(fields)])).rows[0].value;
  const read = async <T>(id?: string, task?: string) =>
    (await db.query<{ value: T }>("select public.orbi_team_read($1,$2) as value",
      [id ?? null, task ?? null])).rows[0].value;
  const download = async (id: string) =>
    (await db.query<{ value: { filename: string; data: string } | null }>(
      "select public.orbi_team_download($1) as value", [id])).rows[0].value;
  const denied = /insufficient_privilege|permission denied/i;

  try {
    await db.exec(`update auth.users set email='dono@example.invalid', email_confirmed_at=now(), raw_user_meta_data='{"name":"Dono"}' where id='${userA}';
      update auth.users set email='equipa@example.invalid', email_confirmed_at=now(), raw_user_meta_data='{"name":"Equipa"}' where id='${userB}';
      update auth.users set email='terceiro@example.invalid', email_confirmed_at=now() where id='${newUser}';
      set role anon;`);
    await assert.rejects(read(), denied);
    await assert.rejects(download(key(30)), denied);
    await db.exec("set role authenticated");
    await signIn(userA);
    await assert.rejects(write("create_project", key(10), { name: "Só Ultra" }), denied);
    assert.equal(await plan("ultra", 0, 1), "changed");
    assert.equal(await write("create_project", key(10), { name: "Equipa de teste" }), key(10));
    assert.equal(await write("create_project", key(10), { name: "Equipa de teste" }), key(10));
    await write("invite", key(10), { id: key(11), email: "EQUIPA@example.invalid", role: "editor" });
    await write("invite", key(10), { id: key(12), email: "terceiro@example.invalid", role: "viewer" });
    await write("revoke_invite", key(10), { id: key(12) });

    await signIn(newUser);
    assert.equal(await plan("ultra", 0, 2), "changed");
    assert.deepEqual((await read<{ invites: unknown[] }>()).invites, []);
    assert.equal(await read(key(10)), null);
    await assert.rejects(write("accept", key(11)), denied);
    await assert.rejects(write("accept", key(12)), denied);
    await assert.rejects(db.query("select * from orbi_private.team_tasks"), denied);

    await signIn(userB);
    assert.deepEqual((await read<{ invites: { id: string; can_accept: boolean }[] }>()).invites
      .map(({ id, can_accept }) => [id, can_accept]), [[key(11), false]]);
    await assert.rejects(write("accept", key(11)), denied);
    assert.equal(await plan("ultra", 0, 3), "changed");
    assert.equal(await write("accept", key(11)), key(10));
    assert.equal(await write("accept", key(11)), key(10));
    await assert.rejects(write("invite", key(10), { id: key(13), email: "terceiro@example.invalid", role: "editor" }), denied);
    await assert.rejects(write("create_task", key(10), { id: key(20), title: "Atribuição externa", member: newUser }), denied);
    assert.equal(await write("create_task", key(10), { id: key(20), title: "Tarefa partilhada", member: userB }), key(20));
    await write("update_task", key(20), { revision: 0, status: "done", due_date: "2026-11-30" });
    await assert.rejects(write("update_task", key(20), { revision: 0, status: "doing" }), /Task changed/);
    await assert.rejects(write("update_task", key(20), { revision: 1, due_date: "infinity" }), /invalid_parameter_value/);
    await write("comment", key(20), { id: key(21), body: "Pronto para rever", member: userA });
    await write("attach", key(20), { id: key(30), filename: "notas.txt", data: "T3JiaQ==" });

    await signIn(newUser);
    assert.equal(await read(key(10), key(20)), null);
    assert.equal(await download(key(30)), null);
    await assert.rejects(write("comment", key(20), { id: key(22), body: "Sem acesso" }), denied);

    await signIn(userA);
    type Detail = { can_edit: boolean; role: string; members: { id: string; done: number }[]; tasks: { status: string; assignee_id: string }[] };
    const board = await read<Detail>(key(10));
    assert.equal(board.tasks[0].status, "done");
    assert.equal(board.members.find(member => member.id === userB)?.done, 1);
    assert.equal((await read<{ mentions: { task_id: string }[] }>()).mentions[0].task_id, key(20));
    assert.deepEqual(await download(key(30)), { filename: "notas.txt", data: "T3JiaQ==" });

    await write("change_role", key(10), { member: userB, role: "viewer" });
    await signIn(userB);
    assert.equal((await read<Detail>(key(10))).can_edit, false);
    await assert.rejects(write("update_task", key(20), { revision: 1, status: "doing" }), denied);
    await signIn(userA);
    await write("change_role", key(10), { member: userB, role: "editor" });

    assert.equal(await plan("basic", 1, 4), "changed");
    assert.equal((await read<Detail>(key(10))).can_edit, false);
    await assert.rejects(write("invite", key(10), { id: key(13), email: "terceiro@example.invalid", role: "editor" }), denied);
    await signIn(userB);
    assert.equal((await read<Detail>(key(10))).can_edit, false);
    await assert.rejects(write("update_task", key(20), { revision: 1, status: "doing" }), denied);
    await signIn(userA);
    await write("transfer", key(10), { id: key(14), member: userB });
    await signIn(userB);
    assert.equal(await write("accept", key(14)), key(10));
    assert.equal((await read<Detail>(key(10))).role, "owner");
    await write("update_task", key(20), { revision: 1, member: userA });
    assert.equal(await plan("pro", 1, 5), "changed");
    await write("remove_member", key(10), { member: userA });
    const finalBoard = await read<Detail>(key(10));
    assert.equal(finalBoard.tasks[0].assignee_id, null);
    await signIn(userA);
    assert.equal(await read(key(10), key(20)), null);
    assert.equal(await download(key(30)), null);
    assert.deepEqual((await read<{ mentions: unknown[] }>()).mentions, []);
  } finally {
    await db.close();
  }
});

test("Ultra dependencies and automations are project-scoped, atomic and safe to retry", async () => {
  const db = await createDatabase({ beforeAdvanced: true });
  const id = (n: number) => `ba454376-2026-4000-8000-${String(n).padStart(12, "0")}`;
  const [shared, other, first, second, third, external, rule, blockedRule] =
    [10, 11, 20, 21, 22, 23, 30, 31].map(id);
  const signIn = (actor: string) => db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
  const changePlan = (plan: string, version: number, request: number) =>
    db.query("select public.orbi_change_plan($1,'monthly',$2,$3)", [plan, version, id(request)]);
  const write = (op: string, target: string, fields: object) =>
    db.query("select public.orbi_team_write($1,$2,$3)", [op, target, JSON.stringify(fields)]);
  const move = (target: string, status: string, revision: number) => write("update_task", target, { status, revision });
  const depend = (task: string, prerequisite: string, revision: number, op = "add_dependency") =>
    write(op, task, { related: prerequisite, revision });
  const configure = (op: string, revision: number, fields: object) => write(op, shared, { revision, ...fields });
  type Status = { id: string; status: string; revision: number };
  type Board = { blocked_tasks: string[]; can_edit: boolean; automation_revision: number; tasks: Status[];
    rules: { id: string; enabled: boolean }[]; runs: { target_id: string; outcome: string }[] };
  type Detail = { task: Status; dependencies: Status[]; candidates: Status[] };
  const read = async <T>(project: string, task?: string) => (await db.query<{ result: T }>(
    "select public.orbi_team_read($1,$2) as result", [project, task ?? null])).rows[0].result;
  const denied = /insufficient_privilege|permission denied/i;

  try {
    await db.exec(`update auth.users set email='editor@example.invalid', email_confirmed_at=now() where id='${userB}'; set role anon`);
    await assert.rejects(write("create_rule", shared, {}), denied);
    await db.exec("set role authenticated");
    await signIn(userA);
    await changePlan("ultra", 0, 1);
    await write("create_project", shared, { name: "Equipa" });
    await write("create_project", other, { name: "Outro projeto" });
    for (const [task, title] of [[first, "Preparar"], [second, "Rever"], [third, "Publicar"]]) {
      await write("create_task", shared, { id: task, title });
    }
    await write("create_task", other, { id: external, title: "Outra tarefa" });
    await write("invite", shared, { id: id(14), role: "editor", email: "editor@example.invalid" });
    await db.exec("reset role");
    await db.exec(await readFile(new URL(advancedMigration, migrations), "utf8"));
    await db.exec("set role authenticated");
    assert.deepEqual(new Set((await read<Board>(shared)).tasks.map(t => t.id)), new Set([first, second, third]));

    await assert.rejects(depend(first, first, 0), { code: "P0410" });
    await assert.rejects(depend(first, external, 0), /invalid_parameter_value/);
    await depend(second, first, 0);
    await assert.rejects(depend(second, first, 0), /Task changed/);
    await depend(second, first, 1);
    await depend(third, second, 0);
    await assert.rejects(depend(first, third, 0), { code: "P0410" });
    await assert.rejects(move(second, "done", 1), { code: "P0411" });
    assert.deepEqual(new Set((await read<Board>(shared)).blocked_tasks), new Set([second, third]));
    assert.deepEqual((await read<Detail>(shared, second)).dependencies.map(t => t.id), [first]);

    await configure("create_rule", 0, { id: rule, source: first, related: second });
    await assert.rejects(configure("create_rule", 0, { id: rule, source: first, related: second }), { code: "P0414" });
    await assert.rejects(configure("create_rule", 1, { id: id(33), source: first, related: second }), { code: "P0413" });
    await assert.rejects(configure("create_rule", 1, { id: id(33), source: first, related: external }), /invalid_parameter_value/);
    await configure("create_rule", 1, { id: blockedRule, source: first, related: third });

    await signIn(newUser);
    await changePlan("ultra", 0, 2);
    assert.equal(await read(shared), null);
    await assert.rejects(depend(second, first, 1), denied);
    await assert.rejects(db.query("select * from orbi_private.team_automation_runs"), denied);

    await signIn(userB);
    await changePlan("ultra", 0, 3);
    await write("accept", id(14), {});
    await assert.rejects(configure("pause_rule", 2, { id: rule }), denied);
    await move(first, "done", 0);
    await assert.rejects(move(first, "done", 0), /Task changed/);
    await move(first, "done", 1);
    const board = await read<Board>(shared);
    assert.deepEqual(board.blocked_tasks, [third]);
    const started = board.tasks.find(t => t.id === second);
    assert.equal(started?.status, "doing");
    assert.equal(started?.revision, 2);
    assert.deepEqual(board.runs.map(({ target_id, outcome }) => [target_id, outcome]),
      [[third, "blocked"], [second, "started"]]);
    await assert.rejects(move(second, "done", 1), /Task changed/);
    await move(second, "done", 2);
    await assert.rejects(move(first, "todo", 2), { code: "P0412" });
    await depend(second, first, 3, "remove_dependency");
    await move(first, "todo", 2);

    await signIn(userA);
    await configure("pause_rule", 2, { id: blockedRule });
    await changePlan("pro", 1, 4);
    await signIn(userB);
    assert.equal((await read<Board>(shared)).can_edit, false);
    assert.deepEqual((await read<Detail>(shared, second)).candidates, []);
    await assert.rejects(move(first, "done", 3), denied);
    await assert.rejects(depend(second, first, 4), denied);

    await signIn(userA);
    await changePlan("ultra", 2, 5);
    assert.equal((await read<Board>(shared)).runs.length, 2);
    await move(first, "done", 3);
    const resumed = await read<Board>(shared);
    assert.equal(resumed.rules.find(r => r.id === blockedRule)?.enabled, false);
    assert.deepEqual(resumed.runs.map(r => r.outcome), ["unchanged", "blocked", "started"]);
    await configure("resume_rule", 3, { id: blockedRule });
    await configure("remove_rule", 4, { id: blockedRule });
    await assert.rejects(configure("resume_rule", 4, { id: blockedRule }), { code: "P0414" });
    assert.equal((await read<Board>(shared)).runs.length, 3);
  } finally {
    await db.close();
  }
});

test("campaigns enforce role, schedule, segments, safe destinations and synthetic tests", async () => {
  const db = await createDatabase();
  const id = (n: number) => `ca191c71-2026-4000-8000-${String(n).padStart(12, "0")}`;
  const signIn = (actor: string) => db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
  const rpc = async <T>(query: string, params: unknown[] = []) =>
    (await db.query<{ value: T }>(`select ${query} as value`, params)).rows[0].value;
  const write = (operation: string, target: number, version: number, request: number, fields = {}) =>
    rpc<string>("public.orbi_campaign_write($1,$2,$3,$4,$5)",
      [operation,id(target),version,id(request),JSON.stringify(fields)]);
  const active = () => rpc<{ id: string; segment?: string; status?: string }[]>("public.orbi_active_campaigns()");
  const content = { kind: "banner", title: "Campanha", body: "Experimente o espaço de trabalho",
    cta: "Ver planos", destination: "/planos", segment: "ultra",
    starts_at: "2000-01-01T00:00:00Z", ends_at: "2099-01-01T00:00:00Z" };
  const denied = /insufficient_privilege|permission denied/i;
  try {
    await db.exec(`insert into orbi_private.admin_roles values('${userA}','campaigns'),('${userB}','privacy'); set role anon`);
    await assert.rejects(active(), denied);
    await db.exec("set role authenticated");
    await signIn(userB);
    await assert.rejects(write("create", 10, 0, 100, content), denied);
    await signIn(userA);
    await assert.rejects(rpc("public.orbi_privacy_read('queue')"), denied);
    await assert.rejects(write("create", 10, 0, 100, { ...content, destination: "//outside.invalid" }), /check constraint/);
    await assert.rejects(write("create", 10, 0, 100, { ...content, starts_at: "today" }), /invalid_parameter_value/);
    assert.equal(await write("create", 10, 0, 100, content), "done");
    assert.equal(await write("create", 10, 0, 100, content), "done");
    assert.deepEqual(await active(), []);
    assert.equal(await write("publish", 10, 0, 101), "done");
    assert.equal(await write("save", 10, 1, 102, content), "state");
    assert.equal(await write("pause", 10, 0, 103), "conflict");
    await write("create", 11, 0, 104, { ...content, segment: "all", kind: "popup", starts_at: "2098-01-01T00:00:00Z" });
    await write("publish", 11, 0, 105);
    await write("create", 12, 0, 106, { ...content, segment: "all", kind: "popup", ends_at: "2001-01-01T00:00:00Z" });
    assert.equal(await write("publish", 12, 0, 107), "state");
    await write("create", 13, 0, 108, { ...content, kind: "newsletter" });
    assert.equal(await write("publish", 13, 0, 109), "state");
    assert.equal(await write("test", 13, 0, 110, { recipient: "somebody@example.invalid" }), "segment");
    assert.equal(await write("test", 13, 0, 110, { recipient: "pro@orbi.invalid" }), "segment");
    assert.equal(await write("test", 13, 0, 110, { recipient: "ultra@orbi.invalid" }), "done");
    assert.equal(await write("test", 13, 0, 110, { recipient: "ultra@orbi.invalid" }), "done");
    const newsletter = await rpc<{ tests: { recipient: string }[] }>("public.orbi_campaign_read($1)", [id(13)]);
    assert.deepEqual(newsletter.tests.map(t => t.recipient), ["ultra@orbi.invalid"]);
    await signIn(newUser);
    assert.deepEqual(await active(), []);
    assert.equal(await rpc("public.orbi_change_plan('ultra','monthly',0,$1)", [id(111)]), "changed");
    const visible = await active();
    assert.deepEqual(visible.map(c => c.id), [id(10)]);
    assert.equal(visible[0].segment, undefined);
    assert.equal(visible[0].status, undefined);
    await assert.rejects(rpc("public.orbi_campaign_read($1)", [id(10)]), denied);
    await signIn(userA);
    assert.equal(await write("pause", 10, 1, 112), "done");
    await signIn(newUser);
    assert.deepEqual(await active(), []);
  } finally {
    await db.close();
  }
});

test("privacy gates verified exports and retries atomic Orbi-only deletion after ownership transfer", async () => {
  const db = await createDatabase();
  const id = (n: number) => `da191c71-2026-4000-8000-${String(n).padStart(12, "0")}`;
  const signIn = (actor: string) => db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
  const rpc = async <T>(query: string, params: unknown[] = []) =>
    (await db.query<{ value: T }>(`select ${query} as value`, params)).rows[0].value;
  const write = (op: string, target: number, version: number, action: number, fields = {}) =>
    rpc<string>("public.orbi_privacy_write($1,$2,$3,$4,$5)", [op,id(target),version,id(action),JSON.stringify(fields)]);
  const read = (request: number) => rpc<{ status: string; failure: string | null; note: string; subject: string | null }>(
    "public.orbi_privacy_read('detail',$1)", [id(request)]);
  const submit = (target: number, type: string) => rpc<string>("public.orbi_privacy_submit($1,$2)", [id(target),type]);
  const extract = <T>(target: number, part = "core", file?: string) =>
    rpc<T>("public.orbi_privacy_export($1,$2,0,$3)", [id(target),part,file ?? null]);
  const team = (operation: string, target: number, fields = {}) => rpc(
    "public.orbi_team_write($1,$2,$3)", [operation,id(target),JSON.stringify(fields)]);
  const confirmed = { confirmed: true };
  const denied = /insufficient_privilege|permission denied/i;
  try {
    await db.exec(`update auth.users set email = case id when '${userA}' then 'privacy@example.invalid'
      when '${userB}' then 'subject@example.invalid' else 'other@example.invalid' end, email_confirmed_at = now();
      insert into orbi_private.admin_roles values('${userA}','privacy'),('${newUser}','privacy');
      set role anon`);
    await assert.rejects(submit(10,"export"), denied);
    await db.exec("set role authenticated");
    await signIn(userB);
    await rpc("public.orbi_change_plan('ultra','monthly',0,$1)", [id(100)]);
    await db.query("insert into public.orbi_tasks(id,user_id,title) values($1,$2,'My task')", [id(50),userB]);
    await team("create_project", 60, { name: "Projetos da equipa" });
    await team("create_task", 60, { id: id(61), title: "Trabalho partilhado", member: userB });
    await team("comment", 61, { id: id(62), body: "O meu comentário" });
    await team("attach", 61, { id: id(63), filename: "orbi.txt", data: "T3JiaQ==" });
    await team("invite", 60, { id: id(64), email: "other@example.invalid", role: "editor" });
    assert.equal(await submit(10,"export"), id(10));
    assert.equal(await submit(11,"export"), id(10));
    assert.equal(await submit(20,"delete"), id(20));
    assert.equal(await extract(10), null);
    await assert.rejects(read(10), denied);
    await assert.rejects(write("claim",10,0,110), denied);

    await signIn(userA);
    assert.equal(await write("claim",10,0,110), "done");
    assert.equal(await write("prepare",10,1,111), "done");
    assert.equal((await read(10)).status, "failed");
    assert.equal((await read(10)).failure, "identity");
    await signIn(newUser);
    assert.equal(await write("claim",10,2,112), "claimed");
    await assert.rejects(write("verify",10,2,112,confirmed), denied);
    await rpc("public.orbi_change_plan('ultra','monthly',0,$1)", [id(101)]);
    await team("accept",64);

    await signIn(userA);
    await write("verify",10,2,113,confirmed);
    await write("prepare",10,3,114);
    assert.equal(await write("complete",10,4,115), "state");
    await write("complete",10,4,115,confirmed);
    assert.equal((await read(10)).status, "completed");
    assert.equal(await extract(10), null);
    await signIn(userB);
    const core = await extract<{ account: { email: string }; personal_tasks: { title: string }[] }>(10);
    assert.equal(core.account.email, "subject@example.invalid");
    assert.deepEqual(core.personal_tasks.map(t => t.title), ["My task"]);
    assert.equal((await extract<{ title: string }[]>(10,"tasks"))[0].title, "Trabalho partilhado");
    assert.equal((await extract<{ body: string }[]>(10,"comments"))[0].body, "O meu comentário");
    assert.deepEqual(await extract(10,"file",id(63)), { filename: "orbi.txt", data: "T3JiaQ==" });
    await db.exec(`reset role; update auth.users set email = 'changed@example.invalid' where id = '${userB}'; set role authenticated`);
    assert.equal(await extract(10), null);
    await db.exec(`reset role; update auth.users set email = 'subject@example.invalid' where id = '${userB}';
      update orbi_private.privacy_requests set export_until = now() - interval '1 minute' where id = '${id(10)}';
      set role authenticated`);
    assert.equal(await extract(10), null);

    await signIn(userA);
    await write("claim",20,0,120);
    await write("verify",20,1,121,confirmed);
    await write("prepare",20,2,122);
    assert.equal((await read(20)).failure, "disabled");
    await db.exec("reset role; update orbi_private.privacy_settings set deletion_enabled = true; set role authenticated");
    await write("prepare",20,3,123);
    assert.equal((await read(20)).failure, "owned_projects");
    await signIn(userB);
    await team("transfer",60,{ id: id(65), member: newUser });
    await signIn(newUser);
    await team("accept",65);
    await signIn(userA);
    await write("prepare",20,4,124);
    assert.equal((await read(20)).status, "running");
    await db.exec(`reset role;
      create function orbi_private.simulate_cleanup_failure() returns trigger language plpgsql as
      $$begin raise foreign_key_violation; end;$$;
      create trigger test_cleanup_failure before delete on orbi_private.team_attachments
      for each row execute function orbi_private.simulate_cleanup_failure();
      set role authenticated`);
    await write("complete",20,5,125,confirmed);
    assert.equal((await read(20)).failure,"retry");
    await signIn(userB);
    assert.equal((await db.query("select id from public.orbi_tasks where id=$1", [id(50)])).rows.length,1);
    await db.exec("reset role; drop trigger test_cleanup_failure on orbi_private.team_attachments; set role authenticated");
    await signIn(userA);
    await write("prepare",20,6,126);
    assert.equal(await write("complete",20,7,127,confirmed), "done");
    assert.equal(await write("complete",20,7,127,confirmed), "done");
    assert.equal((await read(20)).status,"completed");
    assert.equal((await read(20)).subject,null);
    await signIn(userB);
    assert.deepEqual(await rpc("public.orbi_privacy_read('own')"), { closed: true, requests: [] });
    await assert.rejects(rpc("public.orbi_enrol()"), denied);
    await assert.rejects(rpc("public.orbi_change_plan('pro','monthly',0,$1)", [id(128)]), denied);
    assert.equal((await db.query("select id from public.orbi_tasks where id=$1", [id(50)])).rows.length,0);
    await signIn(newUser);
    const remaining = await rpc<{ task: { title: string; assignee_id: string | null }; comments: unknown[]; attachments: unknown[] }>(
      "public.orbi_team_read($1,$2)",[id(60),id(61)]);
    assert.equal(remaining.task.title, "Trabalho partilhado");
    assert.equal(remaining.task.assignee_id,null);
    assert.deepEqual(remaining.comments,[]);
    assert.deepEqual(remaining.attachments,[]);
    await db.exec("reset role");
    assert.equal((await db.query("select id from auth.users where id=$1", [userB])).rows.length,1);
    assert.equal((await db.query("select 1 from orbi_private.billing_accounts where member_id=$1", [userB])).rows.length,0);
  } finally {
    await db.close();
  }
});
