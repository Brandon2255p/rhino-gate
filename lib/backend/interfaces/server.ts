import type {
  BoardScreen,
  BusinessProfile,
  BusinessScreen,
  CodeSnapshot,
  ConnectScreen,
  CustomerRow,
  HomeScreen,
  KnowledgeKind,
  LineComment,
  Me,
  Plan,
  PullDetail,
  RepoFile,
  ReviewDecision,
  ReviewScreen,
  TaskKind,
  TaskStatus,
} from "@/lib/models";

/**
 * The contract between screens and data. Two implementations: the in-memory stub (USE_STUB_DATABASE=true) and
 * Supabase (services/real), where row-level security decides what each person sees. Staff methods check is_admin()
 * in the database too; the screens checking it is only for showing the right page.
 */
export interface ServerBackendService {
  // auth
  me(): Promise<Me | null>;
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
  updateName(name: string): Promise<void>;

  // customer
  home(): Promise<HomeScreen>;
  createAccount(name: string): Promise<string>;
  acceptNda(accountId: string, signerName: string): Promise<void>;
  business(id: string): Promise<BusinessScreen | null>;
  createBusiness(accountId: string, profile: BusinessProfile, finished: boolean): Promise<string>;
  updateBusiness(id: string, profile: Partial<BusinessProfile>, finished?: boolean): Promise<void>;
  deleteBusiness(id: string): Promise<void>;
  addKnowledge(businessId: string, accountId: string, entry: { kind: KnowledgeKind; title: string; body: string }): Promise<void>;
  updateKnowledge(id: string, entry: { kind: KnowledgeKind; title: string; body: string }): Promise<void>;
  deleteKnowledge(id: string): Promise<void>;
  assignRepo(repoId: string, businessId: string | null): Promise<void>;
  connect(): Promise<ConnectScreen>;
  linkInstallation(accountId: string, installationId: number): Promise<number>;
  pull(id: string): Promise<PullDetail | null>;

  // staff
  board(): Promise<BoardScreen>;
  reviewScreen(pullId: string): Promise<ReviewScreen | null>;
  decide(pullId: string, decision: ReviewDecision, body: string, minutes: number | null, lineComments: LineComment[]): Promise<void>;
  /** Staff: the code captured at the analysed commit (null if none); every call is in the customer's audit log. */
  codeSnapshot(pullId: string): Promise<CodeSnapshot | null>;
  /** Staff: any file at the snapshot's commit. "pending" until the worker has fetched it: call again. */
  openFile(pullId: string, path: string): Promise<RepoFile>;
  setTaskStatus(taskId: string, status: TaskStatus): Promise<void>;
  addTask(title: string, kind: TaskKind, businessId: string | null, dueAt: string | null, notes: string): Promise<void>;
  customers(): Promise<CustomerRow[]>;
  setPlan(businessId: string, plan: Plan): Promise<void>;
  dismissFinding(findingId: string): Promise<void>;
}

/** Errors the screens show as they are (bad input, not allowed). Anything else is logged and shown generically. */
export class UserFacingError extends Error {}
