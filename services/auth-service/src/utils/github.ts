import { GitHub } from "arctic";
import { config } from "../config";
import { InternalServerError } from "../errors";

export const githubProvider = new GitHub(
  config.GITHUB_CLIENT_ID,
  config.GITHUB_CLIENT_SECRET,
  config.GITHUB_CALLBACK_URL
);

export interface GitHubUserProfile {
  id: string;
  login: string;
  email: string | null;
  avatarUrl: string;
}

/**
 * Fetches the user profile and primary email from GitHub's REST API.
 */
export const getGitHubUser = async (accessToken: string): Promise<GitHubUserProfile> => {
  try {
    // 2. Fetch primary user profile details
    const profileResponse = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": "cortex-auth-service", // GitHub requires a User-Agent header
      },
    });

    if (!profileResponse.ok) {
      throw new Error(`Failed to fetch GitHub profile: ${profileResponse.statusText}`);
    }

    const profileData: any = await profileResponse.json();

    // 3. Fetch user email (often private and not returned in the basic profile)
    const emailsResponse = await fetch("https://api.github.com/user/emails", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": "cortex-auth-service",
      },
    });

    let primaryEmail: string | null = null;

    if (emailsResponse.ok) {
      const emailsData: any = await emailsResponse.json();
      // Find the email marked as primary and verified
      const primaryEmailObj = emailsData.find((email: any) => email.primary && email.verified);
      primaryEmail = primaryEmailObj ? primaryEmailObj.email : null;
    }

    return {
      id: String(profileData.id),
      login: profileData.login,
      email: primaryEmail || profileData.email || null,
      avatarUrl: profileData.avatar_url,
    };
  } catch (error: any) {
    throw new InternalServerError(
      `GitHub API communication failure: ${error.message}`,
      "GITHUB_API_ERROR"
    );
  }
};
