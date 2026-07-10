export interface CreateUserDTO {
  githubId: string;
  githubLogin: string;
  email: string | null;
  avatarUrl: string | null;
  organizationId: string;
}

export interface FindOrCreateOrgDTO {
  githubOrgId: string;
  githubOrgName: string;
}
