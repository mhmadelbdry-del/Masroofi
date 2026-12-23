import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSql, type Sql } from "@/lib/db";
import { sendHouseholdPush } from "./push.server";
import { authMiddleware } from "@/lib/auth/middleware";
import { DEFAULT_CATEGORIES, DEFAULT_GROUPS } from "./defaults";
import { matchRecordedKeys } from "./bank-sms-match";
import { cairoParts, formatMonthName } from "./format";
import type { Category, CategoryGroup, CategoryKind, Expense, HomeRequest, JoinRequest, JoinRequestDetail, Member, MonthSnapshot, RecurringExpense } from "./types";

/** One CSV cell: quoted when it holds a comma, a quote or a line break. */
function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

function shiftAccountingMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

function joinCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

type MembershipRow = {
  household_id: string;
  member_id: string;
  member_name: string;
  member_gender: string | null;
  monthly_income: string | number;
  savings_goal: string | number;
  join_code: string;
  owner_user_id: string | null;
};

async function membership(
  sql: Sql,
  userId: string,
  period?: { year: number; month: number },
): Promise<MembershipRow | null> {
  // The income and the savings goal are read as they stood in that month: a
  // change made today must not rewrite a month that is already spent.
  const { year, month } = period ?? cairoParts();
  const stamp = year * 12 + month;
  const rows = await sql<MembershipRow>`
    select
      hu.household_id,
      hu.member_id,
      m.name as member_name,
      m.gender as member_gender,
      coalesce(bh.monthly_income, h.monthly_income) as monthly_income,
      coalesce(bh.savings_goal, h.savings_goal) as savings_goal,
      h.join_code,
      h.owner_user_id
    from household_users hu
    join households h on h.id = hu.household_id
    join household_members m on m.id = hu.member_id
    left join lateral (
      select monthly_income, savings_goal
      from household_budget_history
      where household_id = h.id
        and effective_year * 12 + effective_month <= ${stamp}
      order by effective_year desc, effective_month desc
      limit 1
    ) bh on true
    where hu.user_id = ${userId}
    limit 1
  `;
  return rows[0] ?? null;
}

/** The month a change takes effect from: the one on screen, or the current one. */
function periodOf(year?: number, month?: number): { year: number; month: number } {
  if (year && month) return { year, month };
  const now = cairoParts();
  return { year: now.year, month: now.month };
}

/** What a category's limit was in the given month, history first. */
async function categoryLimitIn(
  sql: Sql,
  categoryId: string,
  year: number,
  month: number,
): Promise<number | null> {
  const rows = await sql<{ monthly_limit: string | number }>`
    select coalesce(lim.monthly_limit, c.monthly_limit) as monthly_limit
    from categories c
    left join lateral (
      select monthly_limit from category_limit_history
      where category_id = c.id
        and effective_year * 12 + effective_month <= ${year * 12 + month}
      order by effective_year desc, effective_month desc
      limit 1
    ) lim on true
    where c.id = ${categoryId}
    limit 1
  `;
  return rows.length ? num(rows[0].monthly_limit) : null;
}

/**
 * Remember a category's limit from the given month onward, and keep the months
 * before it as they were: if nothing was ever recorded for them, the value they
 * read today is pinned to the month before the change.
 */
async function recordCategoryLimit(
  sql: Sql,
  householdId: string,
  categoryId: string,
  monthlyLimit: number,
  year: number | undefined,
  month: number | undefined,
  /** What the month before the change read, captured before the row moved. */
  oldLimit: number | null,
): Promise<void> {
  const period = periodOf(year, month);
  const stamp = period.year * 12 + period.month;
  const earlier = await sql<{ one: number }>`
    select 1 as one from category_limit_history
    where category_id = ${categoryId} and effective_year * 12 + effective_month < ${stamp}
    limit 1
  `;
  if (!earlier.length) {
    const before = shiftAccountingMonth(period.year, period.month, -1);
    const old = oldLimit;
    if (old !== null) {
      await sql`
        insert into category_limit_history
          (household_id, category_id, effective_year, effective_month, monthly_limit)
        values (${householdId}, ${categoryId}, ${before.year}, ${before.month}, ${old})
        on conflict (category_id, effective_year, effective_month) do nothing
      `;
    }
  }
  await sql`
    insert into category_limit_history
      (household_id, category_id, effective_year, effective_month, monthly_limit)
    values (${householdId}, ${categoryId}, ${period.year}, ${period.month}, ${monthlyLimit})
    on conflict (category_id, effective_year, effective_month)
    do update set monthly_limit = excluded.monthly_limit
  `;
}

function asGender(value: string | null | undefined): "male" | "female" | null {
  return value === "male" || value === "female" ? value : null;
}

async function loadMembers(sql: Sql, householdId: string): Promise<Member[]> {
  const rows = await sql<{
    id: string;
    name: string;
    gender: string | null;
    sort_order: number;
    claimed: boolean | string | number;
  }>`
    select
      m.id,
      m.name,
      m.gender,
      m.sort_order,
      exists(select 1 from household_users u where u.member_id = m.id) as claimed
    from household_members m
    where m.household_id = ${householdId}
    order by m.sort_order asc
  `;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    gender: asGender(r.gender),
    sortOrder: num(r.sort_order),
    claimed: r.claimed === true || r.claimed === "t" || r.claimed === "true",
  }));
}

async function loadSnapshot(
  sql: Sql,
  userId: string,
  year: number,
  month: number,
): Promise<MonthSnapshot> {
  const mine = await membership(sql, userId, { year, month });
  if (!mine) {
    return {
      household: null,
      members: [],
      me: null,
      isOwner: false,
      joinRequests: [],
      pendingJoinRequest: null,
      groups: [],
      categories: [],
      expenses: [],
      homeRequests: [],
      reflection: "",
      year,
      month,
    };
  }

  const hid = mine.household_id;

  const [members, catRows, expRows, requestRows, refRows, joinRequestRows, pendingJoinRows, groupRows] = await Promise.all([
    loadMembers(sql, hid),
    sql<{
      id: string;
      name: string;
      group_id: string;
      group_name: string;
      monthly_limit: string | number;
      sort_order: number;
      spent: string | number;
      usage_count: string | number;
      icon: string | null;
    }>`
      select
        c.id,
        c.name,
        c.group_id,
        g.name as group_name,
        coalesce(lim.monthly_limit, c.monthly_limit) as monthly_limit,
        c.sort_order,
        c.icon,
        coalesce(usage.usage_count, 0) as usage_count,
        coalesce(usage.spent, 0) as spent
      from categories c
      join category_groups g on g.id = c.group_id
      left join lateral (
        select monthly_limit
        from category_limit_history
        where category_id = c.id
          and effective_year * 12 + effective_month <= ${year * 12 + month}
        order by effective_year desc, effective_month desc
        limit 1
      ) lim on true
      left join (
        select category_id, count(*) as usage_count,
          sum(amount) filter (where accounting_year = ${year} and accounting_month = ${month}) as spent
        from expenses where household_id = ${hid} and deleted_at is null
        group by category_id
      ) usage on usage.category_id = c.id
      where c.household_id = ${hid} and c.archived = false
      order by c.sort_order asc
    `,
    sql<{
      id: string;
      category_id: string;
      category_name: string;
      category_group_name: string;
      description: string;
      amount: string | number;
      occurred_at: unknown;
      accounting_year: number;
      accounting_month: number;
      created_by_member_id: string;
      created_by_name: string;
      updated_by_member_id: string;
      updated_by_name: string;
    }>`
      select
        e.id,
        e.category_id,
        c.name as category_name,
        g.name as category_group_name,
        e.description,
        e.amount,
        e.occurred_at,
        e.accounting_year,
        e.accounting_month,
        e.created_by_member_id,
        cm.name as created_by_name,
        e.updated_by_member_id,
        um.name as updated_by_name
      from expenses e
      join categories c on c.id = e.category_id
      left join category_groups g on g.id = c.group_id
      join household_members cm on cm.id = e.created_by_member_id
      join household_members um on um.id = e.updated_by_member_id
      join household_users hu on hu.household_id = e.household_id
      where hu.user_id = ${userId}
        and e.deleted_at is null
        and e.accounting_year = ${year}
        and e.accounting_month = ${month}
      order by e.occurred_at desc
    `,
    sql<{
      id: string;
      title: string;
      quantity: string;
      completed: boolean | string | number;
      completed_at: unknown;
      created_at: unknown;
      created_by_member_id: string;
      created_by_name: string;
      completed_by_member_id: string | null;
      completed_by_name: string | null;
    }>`
      select
        r.id,
        r.title,
        r.quantity,
        r.completed,
        r.completed_at,
        r.created_at,
        r.created_by_member_id,
        cm.name as created_by_name,
        r.completed_by_member_id,
        xm.name as completed_by_name
      from home_requests r
      join household_members cm on cm.id = r.created_by_member_id
      left join household_members xm on xm.id = r.completed_by_member_id
      where r.household_id = ${hid} and r.deleted_at is null
      order by r.completed asc, r.created_at desc
    `,
    sql<{ note: string }>`
      select note from reflections
      where household_id = ${hid} and year = ${year} and month = ${month}
      limit 1
    `,
    sql<{
      id: string;
      requester_name: string;
      target_member_id: string;
      target_member_name: string;
      requested_at: unknown;
      source_member_name: string | null;
      source_expense_count: string | number;
      source_expense_total: string | number;
      source_request_count: string | number;
    }>`
      select
        jr.id,
        jr.requester_name,
        jr.target_member_id,
        tm.name as target_member_name,
        jr.created_at as requested_at,
        sm.name as source_member_name,
        (select count(*) from expenses e where e.created_by_member_id = jr.source_member_id and e.deleted_at is null) as source_expense_count,
        coalesce((select sum(e.amount) from expenses e where e.created_by_member_id = jr.source_member_id and e.deleted_at is null), 0) as source_expense_total,
        (select count(*) from home_requests r where r.created_by_member_id = jr.source_member_id) as source_request_count
      from household_join_requests jr
      join household_members tm on tm.id = jr.target_member_id
      left join household_members sm on sm.id = jr.source_member_id
      where jr.target_household_id = ${hid} and jr.status = 'pending'
      order by jr.created_at desc
    `,
    sql<{
      id: string;
      requester_name: string;
      target_member_id: string;
      target_member_name: string;
      requested_at: unknown;
      source_member_name: string | null;
      source_expense_count: string | number;
      source_expense_total: string | number;
      source_request_count: string | number;
    }>`
      select
        jr.id,
        jr.requester_name,
        jr.target_member_id,
        tm.name as target_member_name,
        jr.created_at as requested_at,
        sm.name as source_member_name,
        (select count(*) from expenses e where e.created_by_member_id = jr.source_member_id and e.deleted_at is null) as source_expense_count,
        coalesce((select sum(e.amount) from expenses e where e.created_by_member_id = jr.source_member_id and e.deleted_at is null), 0) as source_expense_total,
        (select count(*) from home_requests r where r.created_by_member_id = jr.source_member_id) as source_request_count
      from household_join_requests jr
      join household_members tm on tm.id = jr.target_member_id
      left join household_members sm on sm.id = jr.source_member_id
      where jr.requester_user_id = ${userId} and jr.status = 'pending'
      order by jr.created_at desc
      limit 1
    `,
    sql<{ id: string; name: string; sort_order: number }>`
      select id, name, sort_order
      from category_groups
      where household_id = ${hid} and archived = false
      order by sort_order asc, name asc
    `,
  ]);

  const groups: CategoryGroup[] = groupRows.map((g) => ({
    id: g.id,
    name: g.name,
    sortOrder: num(g.sort_order),
  }));

  const categories: Category[] = catRows.map((c) => ({
    id: c.id,
    name: c.name,
    groupId: c.group_id,
    groupName: c.group_name,
    monthlyLimit: num(c.monthly_limit),
    sortOrder: num(c.sort_order),
    spent: num(c.spent),
    usageCount: num(c.usage_count),
    icon: c.icon ?? null,
  }));

  const expenses: Expense[] = expRows.map((e) => ({
    id: e.id,
    categoryId: e.category_id,
    categoryName: e.category_name,
    categoryGroupName: e.category_group_name,
    description: e.description,
    amount: num(e.amount),
    occurredAt: iso(e.occurred_at),
    accountingYear: num(e.accounting_year),
    accountingMonth: num(e.accounting_month),
    createdByMemberId: e.created_by_member_id,
    createdByName: e.created_by_name,
    updatedByMemberId: e.updated_by_member_id,
    updatedByName: e.updated_by_name,
  }));

  const toJoinRequest = (r: (typeof joinRequestRows)[number]): JoinRequest => ({
    id: r.id,
    requesterName: r.requester_name,
    targetMemberId: r.target_member_id,
    targetMemberName: r.target_member_name,
    requestedAt: iso(r.requested_at),
    sourceMemberName: r.source_member_name,
    sourceExpenseCount: num(r.source_expense_count),
    sourceExpenseTotal: num(r.source_expense_total),
    sourceRequestCount: num(r.source_request_count),
    status: "pending",
  });
  const joinRequests = joinRequestRows.map(toJoinRequest);
  const pendingJoinRequest = pendingJoinRows[0] ? toJoinRequest(pendingJoinRows[0]) : null;

  const homeRequests: HomeRequest[] = requestRows.map((r) => ({
    id: r.id,
    title: r.title,
    quantity: r.quantity,
    completed: r.completed === true || r.completed === "t" || r.completed === "true" || r.completed === 1,
    createdAt: iso(r.created_at),
    createdByMemberId: r.created_by_member_id,
    createdByName: r.created_by_name,
    completedAt: r.completed_at == null ? null : iso(r.completed_at),
    completedByMemberId: r.completed_by_member_id,
    completedByName: r.completed_by_name,
  }));

  return {
    household: {
      id: hid,
      monthlyIncome: num(mine.monthly_income),
      savingsGoal: num(mine.savings_goal),
      joinCode: mine.join_code,
    },
    members,
    me: { memberId: mine.member_id, name: mine.member_name, gender: asGender(mine.member_gender) },
    isOwner: mine.owner_user_id === userId,
  joinRequests,
  pendingJoinRequest,
    groups,
    categories,
    expenses,
    homeRequests,
    reflection: refRows[0]?.note ?? "",
    year,
    month,
  };
}

const monthInput = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
});

export const getMonthSnapshot = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((d: unknown) => monthInput.parse(d))
  .handler(async ({ context, data }): Promise<MonthSnapshot> => {
    const sql = await getSql();
    return loadSnapshot(sql, context.userId, data.year, data.month);
  });

const createHouseholdInput = z.object({
  selfName: z.string().trim().min(1).max(40),
  partnerName: z.string().trim().min(1).max(40),
  /** Asked in the form, because the avatar beside each name shows it. */
  selfGender: z.enum(["male", "female"]).nullish(),
  partnerGender: z.enum(["male", "female"]).nullish(),
  monthlyIncome: z.number().min(0).max(10_000_000),
  savingsGoal: z.number().min(0).max(10_000_000),
});

const expenseRangeInput = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
  months: z.number().int().min(1).max(240),
});

/**
 * The expenses of the chosen month and the months before it, in one query.
 * The search screen asks for this when its range is wider than a month, so a
 * wider search costs exactly one round trip, not one per month.
 */
export const getExpenseRange = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((d: unknown) => expenseRangeInput.parse(d))
  .handler(async ({ context, data }): Promise<Expense[]> => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) return [];
    // Year * 12 + month orders months across a year boundary without any date math.
    const end = data.year * 12 + data.month;
    const start = end - (data.months - 1);
    const rows = await sql<{
      id: string;
      category_id: string;
      category_name: string;
      category_group_name: string | null;
      description: string;
      amount: string | number;
      occurred_at: unknown;
      accounting_year: number;
      accounting_month: number;
      created_by_member_id: string;
      created_by_name: string;
      updated_by_member_id: string;
      updated_by_name: string;
    }>`
      select
        e.id,
        e.category_id,
        c.name as category_name,
        g.name as category_group_name,
        e.description,
        e.amount,
        e.occurred_at,
        e.accounting_year,
        e.accounting_month,
        e.created_by_member_id,
        cm.name as created_by_name,
        e.updated_by_member_id,
        um.name as updated_by_name
      from expenses e
      join categories c on c.id = e.category_id
      left join category_groups g on g.id = c.group_id
      join household_members cm on cm.id = e.created_by_member_id
      join household_members um on um.id = e.updated_by_member_id
      where e.household_id = ${mine.household_id}
        and e.deleted_at is null
        and (e.accounting_year * 12 + e.accounting_month) between ${start} and ${end}
      order by e.occurred_at desc
    `;
    return rows.map((e) => ({
      id: e.id,
      categoryId: e.category_id,
      categoryName: e.category_name,
      categoryGroupName: e.category_group_name ?? "",
      description: e.description,
      amount: num(e.amount),
      occurredAt: iso(e.occurred_at),
      accountingYear: num(e.accounting_year),
      accountingMonth: num(e.accounting_month),
      createdByMemberId: e.created_by_member_id,
      createdByName: e.created_by_name,
      updatedByMemberId: e.updated_by_member_id,
      updatedByName: e.updated_by_name,
    }));
  });

export const createHousehold = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => createHouseholdInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const existing = await membership(sql, context.userId);
    if (existing) throw new Error("لديك بيت مسجّل بالفعل");

    const householdId = crypto.randomUUID();
    const selfId = crypto.randomUUID();
    const partnerId = crypto.randomUUID();
    let code = joinCode();
    for (let i = 0; i < 5; i += 1) {
      const clash = await sql<{ id: string }>`select id from households where join_code = ${code} limit 1`;
      if (clash.length === 0) break;
      code = joinCode();
    }

    await sql`
      insert into households (id, monthly_income, savings_goal, join_code, owner_user_id)
      values (${householdId}, ${data.monthlyIncome}, ${data.savingsGoal}, ${code}, ${context.userId})
    `;
    await sql`
      insert into household_members (id, household_id, name, gender, sort_order)
      values
        (${selfId}, ${householdId}, ${data.selfName}, ${data.selfGender ?? null}, 0),
        (${partnerId}, ${householdId}, ${data.partnerName}, ${data.partnerGender ?? null}, 1)
    `;
    await sql`
      insert into household_users (user_id, household_id, member_id)
      values (${context.userId}, ${householdId}, ${selfId})
    `;

    const groupIds: Partial<Record<CategoryKind, string>> = {};
    for (let i = 0; i < DEFAULT_GROUPS.length; i += 1) {
      const group = DEFAULT_GROUPS[i];
      const groupId = crypto.randomUUID();
      groupIds[group.kind] = groupId;
      await sql`
        insert into category_groups (id, household_id, name, sort_order)
        values (${groupId}, ${householdId}, ${group.name}, ${i})
      `;
    }

    for (let i = 0; i < DEFAULT_CATEGORIES.length; i += 1) {
      const c = DEFAULT_CATEGORIES[i];
      await sql`
        insert into categories (id, household_id, name, kind, monthly_limit, sort_order, icon, group_id)
        values (${crypto.randomUUID()}, ${householdId}, ${c.name}, ${c.kind}, ${c.monthlyLimit}, ${i}, ${c.icon}, ${groupIds[c.kind] ?? null})
      `;
    }

    return { householdId, joinCode: code };
  });

const joinInput = z.object({
  code: z.string().trim().min(4).max(12),
  memberId: z.string().uuid(),
  requesterName: z.string().trim().min(1).max(40),
});

export const requestJoinHousehold = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => joinInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const existing = await membership(sql, context.userId);
    // A code is six characters; ten wrong guesses an hour is plenty, and the
    // window keeps a shared line from locking the household out for good.
    await sql`delete from join_code_attempts where at < now() - interval '1 hour'`;
    const attempts = await sql<{ n: string | number }>`
      select count(*) as n from join_code_attempts where user_id = ${context.userId}
    `;
    if (num(attempts[0]?.n) >= 10) throw new Error("محاولات كتير، جرّب بعد شوية");
    await sql`insert into join_code_attempts (user_id) values (${context.userId})`;
    const code = data.code.trim().toUpperCase();
    const houses = await sql<{ id: string }>`
      select id from households where join_code = ${code} limit 1
    `;
    const house = houses[0];
    if (!house) throw new Error("رمز الانضمام غير صحيح");
    if (existing && existing.household_id === house.id) throw new Error("أنت بالفعل ضمن هذا البيت");

    const members = await sql<{ id: string }>`
      select id from household_members where household_id = ${house.id} and id = ${data.memberId}
    `;
    if (!members[0]) throw new Error("الاسم المختار غير موجود في هذا البيت");

    const taken = await sql<{ user_id: string }>`
      select user_id from household_users where member_id = ${data.memberId} limit 1
    `;
    if (taken[0] && taken[0].user_id !== context.userId) {
      throw new Error("هذا الاسم مرتبط بحساب آخر");
    }

    const pending = await sql<{ id: string }>`
      select id from household_join_requests
      where requester_user_id = ${context.userId}
        and target_household_id = ${house.id}
        and status = 'pending'
      limit 1
    `;
    if (pending[0]) return { requestId: pending[0].id, pending: true };

    const requestId = crypto.randomUUID();
    await sql`
      insert into household_join_requests (
        id, requester_user_id, requester_name, source_household_id, source_member_id,
        target_household_id, target_member_id
      ) values (
        ${requestId}, ${context.userId}, ${data.requesterName},
        ${existing?.household_id ?? null}, ${existing?.member_id ?? null},
        ${house.id}, ${data.memberId}
      )
    `;
    await sendHouseholdPush({
      householdId: house.id,
      actorUserId: context.userId,
      title: "طلب انضمام جديد",
      body: `${data.requesterName} يريد الانضمام إلى دفتر البيت`,
    });
    return { requestId, pending: true };
  });

const joinRequestIdInput = z.object({ id: z.string().uuid() });

export const getJoinRequestDetail = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((d: unknown) => joinRequestIdInput.parse(d))
  .handler(async ({ context, data }): Promise<JoinRequestDetail> => {
    const sql = await getSql();
    const owner = await membership(sql, context.userId);
    if (!owner || owner.owner_user_id !== context.userId) throw new Error("ليس لديك صلاحية مراجعة الطلب");
    const rows = await sql<{
      id: string;
      requester_name: string;
      source_member_id: string | null;
      source_member_name: string | null;
      created_at: unknown;
    }>`
      select
        jr.id,
        jr.requester_name,
        jr.source_member_id,
        sm.name as source_member_name,
        jr.created_at
      from household_join_requests jr
      left join household_members sm on sm.id = jr.source_member_id
      where jr.id = ${data.id}
        and jr.target_household_id = ${owner.household_id}
        and jr.status = 'pending'
      limit 1
    `;
    const request = rows[0];
    if (!request) throw new Error("طلب الانضمام غير موجود أو تمت معالجته");

    const [sourceExpenses, sourceRequests, targetSummary] = await Promise.all([
      request.source_member_id
        ? sql<{ description: string; amount: string | number; occurred_at: unknown }>`
            select description, amount, occurred_at
            from expenses
            where created_by_member_id = ${request.source_member_id} and deleted_at is null
            order by occurred_at desc
            limit 100
          `
        : Promise.resolve([] as { description: string; amount: string | number; occurred_at: unknown }[]),
      request.source_member_id
        ? sql<{ title: string; quantity: string; completed: boolean | string | number; created_at: unknown }>`
            select title, quantity, completed, created_at
            from home_requests
            where created_by_member_id = ${request.source_member_id} and deleted_at is null
            order by created_at desc
            limit 100
          `
        : Promise.resolve([] as { title: string; quantity: string; completed: boolean | string | number; created_at: unknown }[]),
      sql<{ expense_count: string | number; expense_total: string | number; request_count: string | number }>`
        select
          (select count(*) from expenses where created_by_member_id = ${owner.member_id} and deleted_at is null) as expense_count,
          coalesce((select sum(amount) from expenses where created_by_member_id = ${owner.member_id} and deleted_at is null), 0) as expense_total,
          (select count(*) from home_requests where created_by_member_id = ${owner.member_id} and deleted_at is null) as request_count
      `,
    ]);
    const target = targetSummary[0];
    return {
      id: request.id,
      requesterName: request.requester_name,
      sourceMemberName: request.source_member_name,
      requestedAt: iso(request.created_at),
      sourceExpenses: sourceExpenses.map((item) => ({
        description: item.description,
        amount: num(item.amount),
        occurredAt: iso(item.occurred_at),
      })),
      sourceRequests: sourceRequests.map((item) => ({
        title: item.title,
        quantity: item.quantity,
        completed: item.completed === true || item.completed === "t" || item.completed === "true" || item.completed === 1,
        createdAt: iso(item.created_at),
      })),
      targetExpenseCount: num(target?.expense_count),
      targetExpenseTotal: num(target?.expense_total),
      targetRequestCount: num(target?.request_count),
    };
  });

const resolveJoinInput = z.object({
  id: z.string().uuid(),
  decision: z.enum(["erase", "keep", "reject"]),
});

export const resolveJoinRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => resolveJoinInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const owner = await membership(sql, context.userId);
    if (!owner || owner.owner_user_id !== context.userId) throw new Error("ليس لديك صلاحية معالجة الطلب");
    const rows = await sql<{
      id: string;
      requester_user_id: string;
      source_household_id: string | null;
      source_member_id: string | null;
      target_household_id: string;
      target_member_id: string;
    }>`
      select id, requester_user_id, source_household_id, source_member_id, target_household_id, target_member_id
      from household_join_requests
      where id = ${data.id} and target_household_id = ${owner.household_id} and status = 'pending'
      limit 1
    `;
    const request = rows[0];
    if (!request) throw new Error("طلب الانضمام غير موجود أو تمت معالجته");
    if (data.decision === "reject") {
      await sql`
        update household_join_requests
        set status = 'rejected', resolved_at = now(), resolved_by_user_id = ${context.userId}
        where id = ${request.id}
      `;
      return { status: "rejected" as const };
    }

    const taken = await sql<{ user_id: string }>`
      select user_id from household_users where member_id = ${request.target_member_id} limit 1
    `;
    if (taken[0] && taken[0].user_id !== request.requester_user_id) {
      throw new Error("اسم العضو مرتبط بحساب آخر");
    }

    if (data.decision === "erase" && request.source_member_id) {
      await sql`delete from expenses where created_by_member_id = ${request.source_member_id}`;
      await sql`delete from home_requests where created_by_member_id = ${request.source_member_id}`;
    }
    await sql`delete from household_users where user_id = ${request.requester_user_id}`;
    await sql`
      insert into household_users (user_id, household_id, member_id)
      values (${request.requester_user_id}, ${request.target_household_id}, ${request.target_member_id})
    `;
    await sql`
      update household_join_requests
      set status = 'approved', resolution_mode = ${data.decision}, resolved_at = now(), resolved_by_user_id = ${context.userId}
      where id = ${request.id}
    `;
    await sql`
      update push_devices
      set household_id = ${request.target_household_id}, updated_at = now()
      where user_id = ${request.requester_user_id}
    `;
    await sendHouseholdPush({
      householdId: request.target_household_id,
      actorUserId: context.userId,
      title: "تم قبول الانضمام",
      body: data.decision === "erase" ? "تم قبولك بعد محو بياناتك القديمة" : "تم قبولك في دفتر البيت",
    });
    return { status: "approved" as const, mode: data.decision };
  });

export const leaveHousehold = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    if (mine.owner_user_id === context.userId) {
      const otherMembers = await sql<{ user_id: string }>`
        select user_id from household_users
        where household_id = ${mine.household_id} and user_id <> ${context.userId}
        limit 1
      `;
      if (otherMembers[0]) {
        throw new Error("لا يمكن لمالك البيت المغادرة بعد انضمام شريك آخر؛ انقل الملكية أولًا");
      }
    }
    await sql`delete from household_join_requests where requester_user_id = ${context.userId} and status = 'pending'`;
    await sql`delete from push_devices where user_id = ${context.userId}`;
    await sql`delete from household_users where user_id = ${context.userId}`;
    return { ok: true };
  });

export const lookupJoinCode = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ code: z.string().trim().min(4).max(12) }).parse(d))
  .handler(async ({ data }) => {
    const sql = await getSql();
    const code = data.code.trim().toUpperCase();
    const houses = await sql<{ id: string }>`
      select id from households where join_code = ${code} limit 1
    `;
    if (!houses[0]) return { found: false as const, members: [] as Member[] };
    const members = await loadMembers(sql, houses[0].id);
    return { found: true as const, members };
  });

const pushDeviceInput = z.object({
  token: z.string().trim().min(20).max(4096),
  platform: z.enum(["android", "ios", "web"]).default("android"),
});

export const registerPushDevice = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => pushDeviceInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    await sql`
      insert into push_devices (token, user_id, household_id, platform, updated_at)
      values (${data.token}, ${context.userId}, ${mine.household_id}, ${data.platform}, now())
      on conflict (token) do update set
        user_id = excluded.user_id,
        household_id = excluded.household_id,
        platform = excluded.platform,
        updated_at = now()
    `;
    return { ok: true };
  });

const pushStatusInput = z.object({
  token: z.string().trim().min(20).max(4096).optional(),
});

/** Is this phone actually registered for notifications? Asked by the settings row. */
export const pushStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => pushStatusInput.parse(d ?? {}))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) return { registered: false, devices: 0 };
    const rows = await sql<{ devices: string }>`
      select count(*)::text as devices from push_devices where user_id = ${context.userId}
    `;
    const devices = Number(rows[0]?.devices ?? 0);
    if (!data.token) return { registered: false, devices };
    const match = await sql<{ token: string }>`
      select token from push_devices
      where token = ${data.token} and user_id = ${context.userId}
      limit 1
    `;
    return { registered: Boolean(match[0]), devices };
  });

const homeRequestInput = z.object({
  title: z.string().trim().min(1).max(120),
  quantity: z.string().trim().min(1).max(40).default("1"),
});

export const addHomeRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => homeRequestInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    const id = crypto.randomUUID();
    await sql`
      insert into home_requests (id, household_id, title, quantity, created_by_member_id)
      values (${id}, ${mine.household_id}, ${data.title}, ${data.quantity}, ${mine.member_id})
    `;
    await sendHouseholdPush({
      householdId: mine.household_id,
      actorUserId: context.userId,
      title: "طلب منزلي جديد",
      body: `${mine.member_name} أضاف: ${data.title} (${data.quantity})`,
    });
    return { id };
  });

const toggleHomeRequestInput = z.object({
  id: z.string().uuid(),
  completed: z.boolean(),
});

export const toggleHomeRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => toggleHomeRequestInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    await sql`
      update home_requests
      set
        completed = ${data.completed},
        completed_at = ${data.completed ? new Date().toISOString() : null}::timestamptz,
        completed_by_member_id = ${data.completed ? mine.member_id : null},
        updated_at = now()
      where id = ${data.id} and household_id = ${mine.household_id}
    `;
    return { ok: true };
  });

export const deleteHomeRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    await sql`
      update home_requests
      set deleted_at = now()
      where id = ${data.id} and household_id = ${mine.household_id} and deleted_at is null
    `;
    return { ok: true };
  });

const addExpenseInput = z.object({
  description: z.string().trim().min(1).max(120),
  amount: z.number().positive().max(1_000_000),
  categoryId: z.string().uuid(),
  /** When the money was actually spent. The accounting month is read from this. */
  occurredAt: z.string().datetime(),
  // Kept for older clients: the server no longer trusts them to pick the month.
  accountingYear: z.number().int().min(2020).max(2100).optional(),
  accountingMonth: z.number().int().min(1).max(12).optional(),
});

/** The Cairo year and month of an instant, the way every screen counts months. */
function cairoYearMonth(iso: string): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "numeric",
  }).formatToParts(new Date(iso));
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return { year: pick("year"), month: pick("month") };
}

export const addExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => addExpenseInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    const cats = await sql<{ id: string }>`
      select id from categories
      where id = ${data.categoryId} and household_id = ${mine.household_id} and archived = false
    `;
    if (!cats[0]) throw new Error("الفئة غير موجودة");

    const id = crypto.randomUUID();
    const period = cairoYearMonth(data.occurredAt);
    await sql`
      insert into expenses (
        id, household_id, category_id, description, amount, occurred_at,
        accounting_year, accounting_month,
        created_by_member_id, updated_by_member_id
      ) values (
        ${id}, ${mine.household_id}, ${data.categoryId}, ${data.description},
        ${data.amount}, ${data.occurredAt}::timestamptz,
        ${period.year}, ${period.month},
        ${mine.member_id}, ${mine.member_id}
      )
    `;
    await sendHouseholdPush({
      householdId: mine.household_id,
      actorUserId: context.userId,
      title: "مصروف جديد",
      body: `${mine.member_name} سجّل: ${data.description} — ${data.amount}`,
    });
    return { id };
  });

const recurringPeriod = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
});

/** The templates that repeat every month, with whether this month has them yet. */
export const listRecurring = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((d: unknown) => recurringPeriod.parse(d))
  .handler(async ({ context, data }): Promise<RecurringExpense[]> => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) return [];
    const rows = await sql<{
      id: string;
      title: string;
      amount: string | number;
      category_id: string;
      category_name: string;
      day_of_month: number;
      recorded: boolean;
    }>`
      select
        r.id,
        r.title,
        r.amount,
        r.category_id,
        c.name as category_name,
        r.day_of_month,
        exists (
          select 1 from expenses e
          where e.recurring_expense_id = r.id
            and e.household_id = r.household_id
            and e.accounting_year = ${data.year}
            and e.accounting_month = ${data.month}
            and e.deleted_at is null
        ) as recorded
      from recurring_expenses r
      join categories c on c.id = r.category_id
      where r.household_id = ${mine.household_id} and r.active = true
      order by r.day_of_month asc, r.created_at asc
    `;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      amount: num(r.amount),
      categoryId: r.category_id,
      categoryName: r.category_name,
      dayOfMonth: num(r.day_of_month),
      recordedThisMonth: r.recorded === true,
    }));
  });

const saveRecurringInput = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(60),
  amount: z.number().positive().max(1_000_000),
  categoryId: z.string().uuid(),
  dayOfMonth: z.number().int().min(1).max(28),
});

export const saveRecurring = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => saveRecurringInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    const cats = await sql<{ id: string }>`
      select id from categories
      where id = ${data.categoryId} and household_id = ${mine.household_id} and archived = false
    `;
    if (!cats[0]) throw new Error("الفئة غير موجودة");

    if (data.id) {
      await sql`
        update recurring_expenses
        set title = ${data.title}, amount = ${data.amount}, category_id = ${data.categoryId},
          day_of_month = ${data.dayOfMonth}
        where id = ${data.id} and household_id = ${mine.household_id}
      `;
      return { id: data.id };
    }

    const id = crypto.randomUUID();
    await sql`
      insert into recurring_expenses
        (id, household_id, title, amount, category_id, day_of_month, created_by_member_id)
      values (${id}, ${mine.household_id}, ${data.title}, ${data.amount}, ${data.categoryId},
        ${data.dayOfMonth}, ${mine.member_id})
    `;
    return { id };
  });

export const archiveRecurring = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    await sql`
      update recurring_expenses set active = false
      where id = ${data.id} and household_id = ${mine.household_id}
    `;
    return { ok: true };
  });

/** Record the month's expense for each template that has not been recorded yet. */
export const recordRecurring = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) =>
    z
      .object({
        ids: z.array(z.string().uuid()).min(1).max(40),
        year: z.number().int().min(2020).max(2100),
        month: z.number().int().min(1).max(12),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    let created = 0;
    for (const id of data.ids) {
      const rows = await sql<{
        title: string;
        amount: string | number;
        category_id: string;
        day_of_month: number;
      }>`
        select title, amount, category_id, day_of_month
        from recurring_expenses
        where id = ${id} and household_id = ${mine.household_id} and active = true
        limit 1
      `;
      const template = rows[0];
      if (!template) continue;

      const already = await sql<{ one: number }>`
        select 1 as one from expenses
        where recurring_expense_id = ${id} and household_id = ${mine.household_id}
          and accounting_year = ${data.year} and accounting_month = ${data.month}
          and deleted_at is null
        limit 1
      `;
      if (already.length) continue;

      await sql`
        insert into expenses (
          id, household_id, category_id, description, amount, occurred_at,
          accounting_year, accounting_month,
          created_by_member_id, updated_by_member_id, recurring_expense_id
        ) values (
          ${crypto.randomUUID()}, ${mine.household_id}, ${template.category_id},
          ${template.title}, ${num(template.amount)},
          make_timestamptz(${data.year}, ${data.month}, ${num(template.day_of_month)}, 12, 0, 0, 'Africa/Cairo'),
          ${data.year}, ${data.month},
          ${mine.member_id}, ${mine.member_id}, ${id}
        )
      `;
      created += 1;
    }
    return { created };
  });

/** Every expense of the household as CSV text, for a backup he keeps himself. */
export const exportBackup = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<string> => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    const rows = await sql<{
      day: string;
      year: number;
      month: number;
      category: string;
      group_name: string | null;
      description: string;
      amount: string | number;
      created_by: string;
      updated_by: string;
    }>`
      select
        to_char(e.occurred_at at time zone 'Africa/Cairo', 'YYYY-MM-DD') as day,
        e.accounting_year as year,
        e.accounting_month as month,
        c.name as category,
        g.name as group_name,
        e.description,
        e.amount,
        cm.name as created_by,
        um.name as updated_by
      from expenses e
      join categories c on c.id = e.category_id
      left join category_groups g on g.id = c.group_id
      join household_members cm on cm.id = e.created_by_member_id
      join household_members um on um.id = e.updated_by_member_id
      where e.household_id = ${mine.household_id} and e.deleted_at is null
      order by e.occurred_at asc
    `;

    const header = [
      "التاريخ",
      "السنة المحاسبية",
      "الشهر المحاسبي",
      "الفئة",
      "الفئة الرئيسية",
      "البيان",
      "المبلغ",
      "سجّله",
      "عدّله",
    ];
    const lines = rows.map((row) =>
      [
        row.day,
        String(row.year),
        String(row.month),
        row.category,
        row.group_name ?? "",
        row.description,
        String(num(row.amount)),
        row.created_by,
        row.updated_by,
      ]
        .map(csvCell)
        .join(","),
    );
    // The BOM is what makes Excel read the Arabic as Arabic instead of mojibake.
    return `\uFEFF${[header.map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
  });

const moveExpenseInput = z.object({
  id: z.string().uuid(),
  direction: z.enum(["previous", "next"]),
});

export const moveExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => moveExpenseInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    const rows = await sql<{
      accounting_year: number;
      accounting_month: number;
      description: string;
    }>`
      select accounting_year, accounting_month, description
      from expenses
      where id = ${data.id} and household_id = ${mine.household_id} and deleted_at is null
      limit 1
    `;
    const expense = rows[0];
    if (!expense) throw new Error("المصروف غير موجود");

    const target = shiftAccountingMonth(
      num(expense.accounting_year),
      num(expense.accounting_month),
      data.direction === "next" ? 1 : -1,
    );
    await sql`
      update expenses
      set accounting_year = ${target.year},
          accounting_month = ${target.month},
          updated_by_member_id = ${mine.member_id},
          updated_at = now()
      where id = ${data.id} and household_id = ${mine.household_id}
    `;
    await sendHouseholdPush({
      householdId: mine.household_id,
      actorUserId: context.userId,
      title: "تم نقل مصروف",
      body: `${mine.member_name} نقل «${expense.description}» إلى ${target.month}/${target.year}`,
    });
    return target;
  });

const updateExpenseInput = z.object({
  id: z.string().uuid(),
  description: z.string().trim().min(1).max(120),
  amount: z.number().positive().max(1_000_000),
  categoryId: z.string().uuid(),
  occurredAt: z.string().datetime().optional(),
});

export const updateExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => updateExpenseInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    const period = data.occurredAt ? cairoYearMonth(data.occurredAt) : null;
    const result = await sql`
      update expenses e
      set
        description = ${data.description},
        amount = ${data.amount},
        category_id = ${data.categoryId},
        occurred_at = coalesce(${data.occurredAt ?? null}::timestamptz, e.occurred_at),
        accounting_year = coalesce(${period?.year ?? null}::int, e.accounting_year),
        accounting_month = coalesce(${period?.month ?? null}::int, e.accounting_month),
        updated_by_member_id = ${mine.member_id},
        updated_at = now()
      where e.id = ${data.id}
        and e.household_id = ${mine.household_id}
        and exists (
          select 1 from categories c
          where c.id = ${data.categoryId}
            and c.household_id = ${mine.household_id}
        )
    `;
    void result;
    return { ok: true };
  });

export const deleteExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    await sql`
      update expenses
      set deleted_at = now(), deleted_by_member_id = ${mine.member_id}
      where id = ${data.id} and household_id = ${mine.household_id} and deleted_at is null
    `;
    return { ok: true };
  });

const upsertCategoryInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(40),
  groupId: z.string().uuid(),
  monthlyLimit: z.number().min(0).max(10_000_000),
  icon: z.string().trim().max(40).nullable().optional(),
  /** The month on screen: the new limit applies from it onward. */
  year: z.number().int().min(2000).max(2200).optional(),
  month: z.number().int().min(1).max(12).optional(),
});

export const upsertCategory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => upsertCategoryInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    const group = await sql<{ id: string }>`
      select id from category_groups
      where id = ${data.groupId} and household_id = ${mine.household_id} and archived = false
      limit 1
    `;
    if (!group.length) throw new Error("الفئة الرئيسية غير متاحة");

    if (data.id) {
      const change = periodOf(data.year, data.month);
      const before = shiftAccountingMonth(change.year, change.month, -1);
      const oldLimit = await categoryLimitIn(sql, data.id, before.year, before.month);
      const updated = await sql<{ id: string }>`
        update categories
        set name = ${data.name}, group_id = ${data.groupId}, monthly_limit = ${data.monthlyLimit},
          icon = coalesce(${data.icon ?? null}, icon)
        where id = ${data.id} and household_id = ${mine.household_id}
        returning id
      `;
      if (!updated.length) throw new Error("الفئة غير موجودة");
      await recordCategoryLimit(
        sql,
        mine.household_id,
        data.id,
        data.monthlyLimit,
        data.year,
        data.month,
        oldLimit,
      );
      return { id: data.id };
    }

    const maxRows = await sql<{ m: number | string | null }>`
      select max(sort_order) as m from categories where household_id = ${mine.household_id}
    `;
    const next = num(maxRows[0]?.m) + 1;
    const id = crypto.randomUUID();
    await sql`
      insert into categories (id, household_id, name, monthly_limit, sort_order, icon, group_id)
      values (${id}, ${mine.household_id}, ${data.name}, ${data.monthlyLimit}, ${next}, ${data.icon ?? null}, ${data.groupId})
    `;
    await recordCategoryLimit(sql, mine.household_id, id, data.monthlyLimit, data.year, data.month, null);
    return { id };
  });

const saveCategoryGroupInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(40),
});

export const saveCategoryGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => saveCategoryGroupInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    if (data.id) {
      const updated = await sql<{ id: string }>`
        update category_groups
        set name = ${data.name}
        where id = ${data.id} and household_id = ${mine.household_id} and archived = false
        returning id
      `;
      if (!updated.length) throw new Error("الفئة الرئيسية غير موجودة");
      return { id: data.id };
    }

    const maxRows = await sql<{ m: number | string | null }>`
      select max(sort_order) as m from category_groups
      where household_id = ${mine.household_id} and archived = false
    `;
    const next = num(maxRows[0]?.m) + 1;
    const id = crypto.randomUUID();
    await sql`
      insert into category_groups (id, household_id, name, sort_order)
      values (${id}, ${mine.household_id}, ${data.name}, ${next})
    `;
    return { id };
  });

const archiveCategoryGroupInput = z.object({
  id: z.string().uuid(),
  moveToGroupId: z.string().uuid().optional(),
});

export const archiveCategoryGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => archiveCategoryGroupInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    const group = await sql<{ id: string }>`
      select id from category_groups
      where id = ${data.id} and household_id = ${mine.household_id} and archived = false
      limit 1
    `;
    if (!group.length) throw new Error("الفئة الرئيسية غير موجودة");

    const others = await sql<{ n: number | string }>`
      select count(*) as n from category_groups
      where household_id = ${mine.household_id} and archived = false and id <> ${data.id}
    `;
    if (num(others[0]?.n) === 0) throw new Error("لازم تفضل فئة رئيسية واحدة على الأقل");

    const held = await sql<{ n: number | string }>`
      select count(*) as n from categories
      where household_id = ${mine.household_id} and group_id = ${data.id} and archived = false
    `;
    const heldCount = num(held[0]?.n);

    if (heldCount > 0) {
      if (!data.moveToGroupId) {
        throw new Error("الفئة الرئيسية فيها فئات فرعية. اختر فئة رئيسية تنقلها إليها");
      }
      if (data.moveToGroupId === data.id) throw new Error("اختر فئة رئيسية أخرى للنقل");
      const target = await sql<{ id: string }>`
        select id from category_groups
        where id = ${data.moveToGroupId} and household_id = ${mine.household_id} and archived = false
        limit 1
      `;
      if (!target.length) throw new Error("الفئة الرئيسية البديلة غير متاحة");
      // Expenses follow their category, so they move with it; nothing is deleted.
      await sql`
        update categories set group_id = ${data.moveToGroupId}
        where household_id = ${mine.household_id} and group_id = ${data.id}
      `;
    }

    await sql`
      update category_groups set archived = true, archived_at = now(), archived_by = 'user'
      where id = ${data.id} and household_id = ${mine.household_id}
    `;
    return { ok: true, moved: heldCount };
  });

export const getCategoryUsage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    const rows = await sql<{ count: string | number; total: string | number }>`
      select count(e.id) as count, coalesce(sum(e.amount), 0) as total
      from categories c left join expenses e on e.category_id = c.id and e.household_id = c.household_id and e.deleted_at is null
      where c.id = ${data.id} and c.household_id = ${mine.household_id}
    `;
    return { count: num(rows[0]?.count), total: num(rows[0]?.total) };
  });

export const archiveCategory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ id: z.string().uuid(), replacementId: z.string().uuid().optional() }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    await sql`select archive_expense_category(${mine.household_id}, ${data.id}, ${data.replacementId ?? null})`;
    return { ok: true };
  });

const updateHouseholdInput = z.object({
  monthlyIncome: z.number().min(0).max(10_000_000),
  savingsGoal: z.number().min(0).max(10_000_000),
  /** The month on screen: the new figures apply from it onward. */
  year: z.number().int().min(2000).max(2200).optional(),
  month: z.number().int().min(1).max(12).optional(),
  members: z
    .array(z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(40) }))
    .min(2)
    .max(2),
});

export const updateHousehold = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => updateHouseholdInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    {
      // The month on screen takes the new figures; the months before it keep the
      // ones they read today, pinned to the month before if nothing was recorded.
      const period = periodOf(data.year, data.month);
      const stamp = period.year * 12 + period.month;
      const before = shiftAccountingMonth(period.year, period.month, -1);
      const oldRows = await sql<{ monthly_income: string | number; savings_goal: string | number }>`
        select coalesce(bh.monthly_income, h.monthly_income) as monthly_income,
          coalesce(bh.savings_goal, h.savings_goal) as savings_goal
        from households h
        left join lateral (
          select monthly_income, savings_goal from household_budget_history
          where household_id = h.id
            and effective_year * 12 + effective_month <= ${before.year * 12 + before.month}
          order by effective_year desc, effective_month desc
          limit 1
        ) bh on true
        where h.id = ${mine.household_id}
        limit 1
      `;
      const earlier = await sql<{ one: number }>`
        select 1 as one from household_budget_history
        where household_id = ${mine.household_id}
          and effective_year * 12 + effective_month < ${stamp}
        limit 1
      `;

      await sql`
        update households
        set monthly_income = ${data.monthlyIncome}, savings_goal = ${data.savingsGoal}
        where id = ${mine.household_id}
      `;

      if (!earlier.length && oldRows.length) {
        await sql`
          insert into household_budget_history
            (household_id, effective_year, effective_month, monthly_income, savings_goal)
          values (${mine.household_id}, ${before.year}, ${before.month},
            ${num(oldRows[0].monthly_income)}, ${num(oldRows[0].savings_goal)})
          on conflict (household_id, effective_year, effective_month) do nothing
        `;
      }
      await sql`
        insert into household_budget_history
          (household_id, effective_year, effective_month, monthly_income, savings_goal)
        values (${mine.household_id}, ${period.year}, ${period.month}, ${data.monthlyIncome}, ${data.savingsGoal})
        on conflict (household_id, effective_year, effective_month)
        do update set monthly_income = excluded.monthly_income, savings_goal = excluded.savings_goal
      `;
    }
    for (const m of data.members) {
      await sql`
        update household_members
        set name = ${m.name}
        where id = ${m.id} and household_id = ${mine.household_id}
      `;
    }
    return { ok: true };
  });

export const setActiveMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ memberId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    const ok = await sql<{ id: string }>`
      select id from household_members
      where id = ${data.memberId} and household_id = ${mine.household_id}
    `;
    if (!ok[0]) throw new Error("عضو غير موجود");
    await sql`
      update household_users
      set member_id = ${data.memberId}
      where user_id = ${context.userId} and household_id = ${mine.household_id}
    `;
    return { ok: true };
  });

const saveReflectionInput = z.object({
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  note: z.string().max(800),
});

export const saveReflection = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => saveReflectionInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    await sql`
      insert into reflections (household_id, year, month, note, updated_by_member_id, updated_at)
      values (${mine.household_id}, ${data.year}, ${data.month}, ${data.note}, ${mine.member_id}, now())
      on conflict (household_id, year, month)
      do update set
        note = excluded.note,
        updated_by_member_id = excluded.updated_by_member_id,
        updated_at = now()
    `;
    return { ok: true };
  });

// SMS text, sender ids, balances and account/card numbers never reach this endpoint.
// Membership and identity are rechecked at sync time, not trusted from the device.
export const importBankExpense = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({
    key: z.string().regex(/^[a-f0-9]{64}$/),
    amount: z.number().positive().max(1_000_000).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 0.00001),
    occurredAt: z.string().datetime(), categoryId: z.string().uuid(), ownerKey: z.string().min(1).max(300),
    description: z.string().trim().min(1).max(120).optional(),
  }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine || data.ownerKey !== JSON.stringify([context.userId, mine.household_id, mine.member_id])) throw new Error("تغير الحساب أو الأسرة. راجع إعدادات رسائل البنك");
    const occurredAt = new Date(data.occurredAt);
    if (occurredAt.getTime() > Date.now() + 300_000 || occurredAt.getUTCFullYear() < 2020) throw new Error("تاريخ العملية غير صالح");
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", year: "numeric", month: "numeric" }).formatToParts(occurredAt);
    const year = Number(parts.find(p => p.type === "year")?.value);
    const month = Number(parts.find(p => p.type === "month")?.value);
    const rows = await sql<{ id: string }>`
      with receipt as (
        insert into bank_sms_receipts (owner_user_id, sms_key, expense_id)
        select ${context.userId}, ${data.key}, ${crypto.randomUUID()}
        where exists (select 1 from categories c where c.id = ${data.categoryId} and c.household_id = ${mine.household_id} and c.archived = false)
        on conflict (owner_user_id, sms_key) do nothing returning expense_id
      )
      insert into expenses (id, household_id, category_id, description, amount, occurred_at,
        accounting_year, accounting_month, created_by_member_id, updated_by_member_id, bank_sms_key, bank_sms_owner)
      select r.expense_id, ${mine.household_id}, ${data.categoryId}, ${data.description ?? "مصروف تلقائي من رسالة"}, ${data.amount}, ${data.occurredAt}::timestamptz,
        ${year}, ${month}, ${mine.member_id}, ${mine.member_id}, ${data.key}, ${context.userId}
      from receipt r returning id
    `;
    if (rows[0]) return { id: rows[0].id, duplicate: false };
    const existing = await sql<{ id: string }>`select expense_id as id from bank_sms_receipts where owner_user_id = ${context.userId} and sms_key = ${data.key} limit 1`;
    if (existing[0]) return { id: existing[0].id, duplicate: true };
    throw new Error("الفئة المحفوظة لم تعد متاحة. أعد تفعيلها من إدارة الفئات ثم حاول المزامنة");
  });

// Money that came in from a bank message goes here, never into expenses: it is
// recorded as income, it adds nothing to spending or to the month's totals, and
// the same message can only be recorded once.
export const importBankIncome = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({
    key: z.string().regex(/^[a-f0-9]{64}$/),
    amount: z.number().positive().max(1_000_000).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 0.00001),
    occurredAt: z.string().datetime(), ownerKey: z.string().min(1).max(300),
    description: z.string().trim().min(1).max(120).optional(),
    sender: z.string().trim().max(40).optional(),
  }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine || data.ownerKey !== JSON.stringify([context.userId, mine.household_id, mine.member_id])) throw new Error("تغير الحساب أو الأسرة. راجع إعدادات رسائل البنك");
    const occurredAt = new Date(data.occurredAt);
    if (occurredAt.getTime() > Date.now() + 300_000 || occurredAt.getUTCFullYear() < 2020) throw new Error("تاريخ العملية غير صالح");
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", year: "numeric", month: "numeric" }).formatToParts(occurredAt);
    const year = Number(parts.find(p => p.type === "year")?.value);
    const month = Number(parts.find(p => p.type === "month")?.value);
    const rows = await sql<{ id: string }>`
      insert into bank_incomes (id, household_id, owner_user_id, created_by_member_id, amount, occurred_at,
        accounting_year, accounting_month, description, sender, bank_sms_key)
      values (${crypto.randomUUID()}, ${mine.household_id}, ${context.userId}, ${mine.member_id}, ${data.amount},
        ${data.occurredAt}::timestamptz, ${year}, ${month}, ${data.description ?? "وارد من رسالة بنك"},
        ${data.sender ?? null}, ${data.key})
      on conflict (owner_user_id, bank_sms_key) do nothing
      returning id
    `;
    if (rows[0]) return { id: rows[0].id, duplicate: false };
    const existing = await sql<{ id: string }>`select id from bank_incomes where owner_user_id = ${context.userId} and bank_sms_key = ${data.key} limit 1`;
    if (existing[0]) return { id: existing[0].id, duplicate: true };
    throw new Error("تعذر تسجيل الوارد");
  });

/**
 * Which of these bank messages are already recorded, as an expense or as income.
 * Matched on the message key, and — when the phone's key for a message differs by a
 * character — on the amount and the moment, so a recorded transaction is never offered twice.
 */
export const bankSmsRecordedKeys = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({
    ownerKey: z.string().min(1).max(300),
    entries: z.array(z.object({
      key: z.string().regex(/^[a-f0-9]{64}$/),
      amount: z.number().min(0).max(1_000_000).optional(),
      occurredAt: z.string().datetime().optional(),
    })).max(50),
  }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine || data.ownerKey !== JSON.stringify([context.userId, mine.household_id, mine.member_id])) throw new Error("تغير الحساب أو الأسرة");
    if (data.entries.length === 0) return { keys: [] as string[] };
    const rows = await sql<{ key: string | null; amount: string; at: string }>`
      select bank_sms_key as key, amount, occurred_at as at from expenses
        where bank_sms_owner = ${context.userId} and bank_sms_key is not null
          and occurred_at >= now() - interval '400 days'
      union all
      select bank_sms_key as key, amount, occurred_at as at from bank_incomes
        where owner_user_id = ${context.userId} and occurred_at >= now() - interval '400 days'
    `;
    const matched = matchRecordedKeys(
      data.entries,
      rows.map((row) => ({ key: row.key, amount: Number(row.amount), at: new Date(row.at).getTime() })),
    );
    return { keys: matched };
  });

/** Spending per category kind for each of the last months, newest month last. */
export type GroupTrendPoint = {
  year: number;
  month: number;
  label: string;
  /** One entry per category group that has money in this month. */
  totals: { groupId: string; name: string; amount: number }[];
};

export const getGroupTrend = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ months: z.number().int().min(2).max(24).default(6) }).parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) return { months: [] as GroupTrendPoint[], groups: [] as { id: string; name: string }[] };
    // The group is the row that owns the category today. The old `categories.kind`
    // column stopped being written when groups arrived, so a category made since
    // then had no kind and its money never reached the chart.
    const rows = await sql<{ y: number; m: number; group_id: string; name: string; total: string }>`
      select e.accounting_year as y, e.accounting_month as m,
             g.id as group_id, g.name as name,
             coalesce(sum(e.amount), 0) as total
      from expenses e
      join categories c on c.id = e.category_id
      join category_groups g on g.id = c.group_id
      where e.household_id = ${mine.household_id} and e.deleted_at is null
      group by 1, 2, 3, 4
    `;
    const byMonth = new Map<string, Map<string, { name: string; amount: number }>>();
    const totalsByGroup = new Map<string, { name: string; amount: number }>();
    for (const row of rows) {
      const key = `${row.y}-${row.m}`;
      const month = byMonth.get(key) ?? new Map();
      const current = month.get(row.group_id) ?? { name: row.name, amount: 0 };
      current.amount += Number(row.total);
      current.name = row.name;
      month.set(row.group_id, current);
      byMonth.set(key, month);

      const groupTotal = totalsByGroup.get(row.group_id) ?? { name: row.name, amount: 0 };
      groupTotal.amount += Number(row.total);
      totalsByGroup.set(row.group_id, groupTotal);
    }
    // Most spending first: the three biggest groups get their own line, the rest
    // are added up so the chart never turns into a rainbow.
    const groups = [...totalsByGroup.entries()]
      .sort((a, b) => b[1].amount - a[1].amount)
      .map(([id, value]) => ({ id, name: value.name }));

    const now = new Date();
    const months: GroupTrendPoint[] = [];
    for (let back = data.months - 1; back >= 0; back--) {
      const date = new Date(now.getFullYear(), now.getMonth() - back, 1);
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const bucket = byMonth.get(`${year}-${month}`);
      months.push({
        year,
        month,
        label: formatMonthName(year, month),
        // Every group on every month, zero included: a month that a group did not
        // spend in still has a value, and the point readout above the chart reads
        // this list, so leaving it out printed zeros for a line that was drawing fine.
        totals: groups.map((group) => ({
          groupId: group.id,
          name: group.name,
          amount: bucket?.get(group.id)?.amount ?? 0,
        })),
      });
    }
    return { months, groups };
  });

export type DeletionKind = "expense" | "category" | "group" | "request";

export type DeletionItem = {
  kind: DeletionKind;
  id: string;
  title: string;
  detail: string;
  amount: number | null;
  deletedAt: string;
};

const asIso = (value: unknown) =>
  value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();

// Everything removed in the household, newest first, so the undo screen can
// offer it back. Nothing is ever erased, so the list is the whole history.
export const listDeletions = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    const hid = mine.household_id;

    // A deleted home request is not offered back here: he does not want it in the
    // undo list at all. The row stays soft-deleted in the database as before.
    const [expenseRows, categoryRows, groupRows] = await Promise.all([
      sql<{ id: string; description: string; amount: string | number; category_name: string; deleted_at: unknown }>`
        select e.id, e.description, e.amount, c.name as category_name, e.deleted_at
        from expenses e
        join categories c on c.id = e.category_id
        where e.household_id = ${hid} and e.deleted_at is not null
          and not exists (select 1 from undo_dismissals d
            where d.household_id = ${hid} and d.kind = 'expense' and d.item_id = e.id)
        order by e.deleted_at desc
        limit 40
      `,
      sql<{ id: string; name: string; group_name: string; archived_at: unknown; expense_count: string | number }>`
        select c.id, c.name, g.name as group_name, c.archived_at,
          (select count(*) from expenses e where e.category_id = c.id and e.household_id = c.household_id and e.deleted_at is null) as expense_count
        from categories c
        join category_groups g on g.id = c.group_id
        where c.household_id = ${hid} and c.archived = true and c.archived_at is not null
          and coalesce(c.archived_by, 'user') = 'user'
          and not exists (select 1 from undo_dismissals d
            where d.household_id = ${hid} and d.kind = 'category' and d.item_id = c.id)
        order by c.archived_at desc
        limit 40
      `,
      sql<{ id: string; name: string; archived_at: unknown }>`
        select id, name, archived_at
        from category_groups
        where household_id = ${hid} and archived = true and archived_at is not null
          and coalesce(archived_by, 'user') = 'user'
          and not exists (select 1 from undo_dismissals d
            where d.household_id = ${hid} and d.kind = 'group' and d.item_id = category_groups.id)
        order by archived_at desc
        limit 40
      `,
    ]);

    const items: DeletionItem[] = [
      ...expenseRows.map((row) => ({
        kind: "expense" as const,
        id: row.id,
        title: row.description,
        detail: row.category_name,
        amount: num(row.amount),
        deletedAt: asIso(row.deleted_at),
      })),
      ...categoryRows.map((row) => ({
        kind: "category" as const,
        id: row.id,
        title: row.name,
        detail: `${row.group_name} · ${num(row.expense_count)} مصروف`,
        amount: null,
        deletedAt: asIso(row.archived_at),
      })),
      ...groupRows.map((row) => ({
        kind: "group" as const,
        id: row.id,
        title: row.name,
        detail: "",
        amount: null,
        deletedAt: asIso(row.archived_at),
      })),
    ].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));

    return { items: items.slice(0, 50) };
  });

const restoreDeletionInput = z.object({
  items: z
    .array(z.object({ kind: z.enum(["expense", "category", "group", "request"]), id: z.string().uuid() }))
    .min(1)
    .max(60),
});

export const restoreDeletion = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => restoreDeletionInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    const hid = mine.household_id;
    let restored = 0;

    for (const item of data.items) {
      if (item.kind === "expense") {
        const rows = await sql<{ id: string }>`
          update expenses set deleted_at = null, deleted_by_member_id = null
          where id = ${item.id} and household_id = ${hid} and deleted_at is not null
          returning id
        `;
        restored += rows.length;
      } else if (item.kind === "category") {
        const rows = await sql<{ id: string }>`
          select id from categories
          where id = ${item.id} and household_id = ${hid} and archived = true
          limit 1
        `;
        if (rows.length) {
          await sql`select restore_expense_category(${hid}, ${item.id})`;
          restored += 1;
        }
      } else if (item.kind === "group") {
        const rows = await sql<{ id: string }>`
          update category_groups set archived = false, archived_at = null
          where id = ${item.id} and household_id = ${hid} and archived = true
          returning id
        `;
        restored += rows.length;
      } else {
        const rows = await sql<{ id: string }>`
          update home_requests set deleted_at = null
          where id = ${item.id} and household_id = ${hid} and deleted_at is not null
          returning id
        `;
        restored += rows.length;
      }
    }

    return { restored };
  });

// Take an entry off the undo list for good. The soft-deleted row stays where it
// is, so nothing is destroyed and an accidental delete can still be recovered
// from the database; it just stops being offered back.
export const dismissDeletions = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => restoreDeletionInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    let cleared = 0;
    for (const item of data.items) {
      const rows = await sql<{ item_id: string }>`
        insert into undo_dismissals (household_id, kind, item_id)
        values (${mine.household_id}, ${item.kind}, ${item.id})
        on conflict (household_id, kind, item_id) do nothing
        returning item_id
      `;
      cleared += rows.length;
    }
    return { cleared };
  });

export type CategoryDetail = {
  category: { id: string; name: string; icon: string | null; groupName: string; monthlyLimit: number };
  spent: number;
  expenses: { id: string; description: string; amount: number; occurredAt: string }[];
};

const categoryDetailInput = z.object({
  id: z.string().uuid(),
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
});

export const getCategoryDetail = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => categoryDetailInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");

    const rows = await sql<{ id: string; name: string; icon: string | null; monthly_limit: string | number; group_name: string }>`
      select c.id, c.name, c.icon, c.monthly_limit, g.name as group_name
      from categories c
      join category_groups g on g.id = c.group_id
      where c.id = ${data.id} and c.household_id = ${mine.household_id} and c.archived = false
      limit 1
    `;
    const category = rows[0];
    if (!category) throw new Error("الفئة غير موجودة");

    const [totalRows, expenseRows] = await Promise.all([
      sql<{ spent: string | number }>`
        select coalesce(sum(amount), 0) as spent from expenses
        where household_id = ${mine.household_id} and category_id = ${data.id} and deleted_at is null
          and accounting_year = ${data.year} and accounting_month = ${data.month}
      `,
      sql<{ id: string; description: string; amount: string | number; occurred_at: unknown }>`
        select id, description, amount, occurred_at from expenses
        where household_id = ${mine.household_id} and category_id = ${data.id} and deleted_at is null
          and accounting_year = ${data.year} and accounting_month = ${data.month}
        order by occurred_at desc
        limit 200
      `,
    ]);

    return {
      category: {
        id: category.id,
        name: category.name,
        icon: category.icon,
        groupName: category.group_name,
        monthlyLimit: num(category.monthly_limit),
      },
      spent: num(totalRows[0]?.spent),
      expenses: expenseRows.map((row) => ({
        id: row.id,
        description: row.description,
        amount: num(row.amount),
        occurredAt: asIso(row.occurred_at),
      })),
    } satisfies CategoryDetail;
  });

const redeleteDeletionInput = z.object({
  items: z
    .array(z.object({ kind: z.enum(["expense", "category", "group", "request"]), id: z.string().uuid() }))
    .min(1)
    .max(60),
});

export const redeleteDeletion = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => redeleteDeletionInput.parse(d))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const mine = await membership(sql, context.userId);
    if (!mine) throw new Error("لا يوجد بيت مرتبط بحسابك");
    const hid = mine.household_id;
    let removed = 0;

    for (const item of data.items) {
      if (item.kind === "expense") {
        const rows = await sql<{ id: string }>`
          update expenses set deleted_at = now(), deleted_by_member_id = ${mine.member_id}
          where id = ${item.id} and household_id = ${hid} and deleted_at is null
          returning id
        `;
        removed += rows.length;
      } else if (item.kind === "category") {
        const rows = await sql<{ id: string }>`
          update categories set archived = true, archived_at = now(), archived_by = 'user'
          where id = ${item.id} and household_id = ${hid} and archived = false
          returning id
        `;
        removed += rows.length;
      } else if (item.kind === "group") {
        const rows = await sql<{ id: string }>`
          update category_groups set archived = true, archived_at = now(), archived_by = 'user'
          where id = ${item.id} and household_id = ${hid} and archived = false
          returning id
        `;
        removed += rows.length;
      } else {
        const rows = await sql<{ id: string }>`
          update home_requests set deleted_at = now()
          where id = ${item.id} and household_id = ${hid} and deleted_at is null
          returning id
        `;
        removed += rows.length;
      }
    }

    return { removed };
  });
