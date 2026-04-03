/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Position = "Goleiro" | "Zagueiro" | "Lateral" | "Volante" | "Meia" | "Atacante";
export type BillingType = "mensalista" | "avulso" | "goleiro";
export type Team = "A" | "B" | "C" | "bench";

export type UserRole = "admin" | "treasurer" | "user";
export type MemberStatus = "pending" | "approved" | "rejected" | "banned";

export interface GroupMember {
  uid: string;
  name: string | null;
  email: string | null;
  photoURL: string | null;
  role: UserRole;
  groupId: string | null;
  status?: MemberStatus;
}

export interface Jogador {
  id: string;
  name: string;
  position: Position;
  billingType: BillingType;
  photoUrl: string;
  team: Team;
  present: boolean;
  x: number | null;
  y: number | null;
}

export interface Config {
  feeMonthly: number;
  feeSingle: number;
  feeGoalkeeper?: number;
  chargeGoalkeeperFee?: boolean;
  autoAvulso: boolean;
  name: string;
  logoUrl: string;
  themeId?: string;
  teamsCount?: number; // 2 or 3
  teamNameA?: string;
  teamNameB?: string;
  teamNameC?: string;
  youtubeUrl?: string;
  instagramUrl?: string;
}

export type GameEventType = "goal" | "assist" | "save" | "yellow" | "nutmeg" | "lob" | "own_goal" | "skill" | "start" | "pause" | "end";

export interface GameEvent {
  id: string;
  type: GameEventType;
  playerId?: string;
  targetPlayerId?: string; // For nutmeg, lob, skill
  team?: Team;
  minute: number;
  createdAt: number; // timestamp
}

export interface Sessao {
  date: string; // YYYY-MM-DD
  note: string;
  live?: boolean;
  status?: "waiting" | "in_progress" | "finished";
  startTime?: number | null;
  pausedAt?: number | null;
  elapsedTime?: number; // in milliseconds
  events?: GameEvent[];
  score: {
    A: number;
    B: number;
    C: number;
  };
  attendance: { [playerId: string]: boolean };
  teamSnapshot: { [playerId: string]: Team };
  statsConfirmedAt?: string;
  statsConfirmedBy?: string;
  viewerCount?: number;
  viewerCountUpdatedAt?: any;
  stats: {
    [playerId: string]: {
      goals: number;
      assists: number;
      saves: number;
      yellowCards: number;
      dribbles: number;
      rating: number;
      comment: string;
    };
  };
}

export type LedgerKind = "payment" | "expense" | "charge" | "adjustment";
export type LedgerCategory = "mensalidade" | "avulso" | "rateio" | "ajuste_caixa" | "bola" | "quadra" | "outros";

export interface LedgerEntry {
  id: string;
  kind: LedgerKind;
  category: LedgerCategory;
  playerId: string | null;
  amount: number;
  date: string; // YYYY-MM-DD
  note: string;
  refId: string | null;
  sessionRef: string | null;
  monthRef: string | null;
}

export interface AuditLog {
  id: string;
  type: string;
  details: string;
  at: string; // ISO string
  userId: string;
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write';
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}
