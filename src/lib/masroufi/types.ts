/** Seed-only: which of the three default groups a catalog entry starts in. */
export type CategoryKind = "necessity" | "extra" | "unexpected";

/** A main category: a row the household owns, renamable and removable. */
export type CategoryGroup = {
  id: string;
  name: string;
  sortOrder: number;
};

export type Member = {
  id: string;
  name: string;
  /** Answered when the household was set up; null on an account from before that. */
  gender: "male" | "female" | null;
  sortOrder: number;
  claimed: boolean;
};

export type Household = {
  id: string;
  monthlyIncome: number;
  savingsGoal: number;
  joinCode: string;
};

export type Category = {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  monthlyLimit: number;
  sortOrder: number;
  spent: number;
  usageCount?: number;
  /** Key from CATEGORY_ICONS; stored per row so a rename keeps the icon. */
  icon?: string | null;
};

export type JoinRequest = {
  id: string;
  requesterName: string;
  targetMemberId: string;
  targetMemberName: string;
  requestedAt: string;
  sourceMemberName: string | null;
  sourceExpenseCount: number;
  sourceExpenseTotal: number;
  sourceRequestCount: number;
  status: "pending";
};

export type JoinRequestDetail = {
  id: string;
  requesterName: string;
  sourceMemberName: string | null;
  requestedAt: string;
  sourceExpenses: Array<{
    description: string;
    amount: number;
    occurredAt: string;
  }>;
  sourceRequests: Array<{
    title: string;
    quantity: string;
    completed: boolean;
    createdAt: string;
  }>;
  targetExpenseCount: number;
  targetExpenseTotal: number;
  targetRequestCount: number;
};

export type HomeRequest = {
  id: string;
  title: string;
  quantity: string;
  completed: boolean;
  createdAt: string;
  createdByMemberId: string;
  createdByName: string;
  completedAt: string | null;
  completedByMemberId: string | null;
  completedByName: string | null;
};

export type Expense = {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryGroupName: string;
  description: string;
  amount: number;
  occurredAt: string;
  accountingYear: number;
  accountingMonth: number;
  createdByMemberId: string;
  createdByName: string;
  updatedByMemberId: string;
  updatedByName: string;
  /** Saved on the phone and waiting for the network; not on the server yet. */
  pendingSync?: boolean;
  /** The server refused it: shown on the row instead of «هيتزامن». */
  queuedFailure?: string | null;
};

/** A bill that comes back every month, held as a template to record. */
export type RecurringExpense = {
  id: string;
  title: string;
  amount: number;
  categoryId: string;
  categoryName: string;
  dayOfMonth: number;
  /** Whether this month already has the expense the template makes. */
  recordedThisMonth: boolean;
};

export type MonthSnapshot = {
  household: Household | null;
  members: Member[];
  me: { memberId: string; name: string; gender: "male" | "female" | null } | null;
  isOwner: boolean;
  joinRequests: JoinRequest[];
  pendingJoinRequest: JoinRequest | null;
  groups: CategoryGroup[];
  categories: Category[];
  expenses: Expense[];
  homeRequests: HomeRequest[];
  reflection: string;
  year: number;
  month: number;
};
