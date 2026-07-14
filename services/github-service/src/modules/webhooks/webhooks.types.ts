export interface GitHubWebhookPayload {
  action?: string;
  pull_request?: {
    id: number;
    number: number;
    state: string;
    merged: boolean;
    title: string;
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
  };
  [key: string]: any; // Allow other GitHub fields
}
