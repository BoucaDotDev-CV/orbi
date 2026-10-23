import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const project = "33333333-3333-4333-8333-333333333333";
const taskId = "44444444-4444-4444-8444-444444444444";
test("migration: grants, RLS, ownership, recurrence and atomic import", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;insert into auth.users values('${userA}'),('${userB}');`,
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261023145020_initial_orbi.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec(
      `set role authenticated;select set_config('request.jwt.claim.sub','${userA}',false);insert into public.orbi_projects(id,user_id,name) values('${project}','${userA}','Projeto A');insert into public.orbi_tasks(id,user_id,title,project_id,recurrence,due_date) values('${taskId}','${userA}','Tarefa A','${project}','weekly','2026-10-23');`,
    );
    await db.query("select public.orbi_complete_task($1)", [taskId]);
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
    await db.exec("set role anon;");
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
