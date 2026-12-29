export interface GitHubWebhookPayload {
  action?: string;
  pull_request?: {
    id: number;
    number: number;
    state: string;
    merged: boolean;
    merge_commit_sha?: string | null;
    title: string;
    body?: string | null;
    user: { login: string };
    head: { ref: string; sha: string };
    base: { ref: string; sha: string };
  };
  repository?: {
    id: number;
    full_name: string;
  };
  installation?: {
    id: number;
    account?: {
      id: number;
      login: string;
    };
  };
  repositories?: {
    id: number;
    name: string;
    full_name: string;
  }[];
  repositories_added?: {
    id: number;
    name: string;
    full_name: string;
  }[];
  repositories_removed?: {
    id: number;
    name: string;
    full_name: string;
  }[];
  [key: string]: any; // Allow other GitHub fields
}
