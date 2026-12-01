export interface ProjectAssignee {
  id: string;
  name: string;
  email: string | null;
}

export interface TodoProjectUserRecord {
  id?: unknown;
  user_id?: unknown;
  email?: unknown;
  full_name?: unknown;
  name?: unknown;
}
