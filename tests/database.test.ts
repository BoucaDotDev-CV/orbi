import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const project = "33333333-3333-4333-8333-333333333333";
const taskId = "44444444-4444-4444-8444-444444444444";
async function createDatabase() {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;insert into auth.users values('${userA}'),('${userB}');`,
    );
    const migrations = new URL("../supabase/migrations/", import.meta.url);
    for (const name of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
      await db.exec(await readFile(new URL(name, migrations), "utf8"));
    }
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
